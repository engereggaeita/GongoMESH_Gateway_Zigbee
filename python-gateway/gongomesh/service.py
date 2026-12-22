"""Orquestração: frames -> telemetria -> fila SiriNEO; estado para o painel."""
import collections
import logging
import os
import secrets
import threading
import time
from typing import Optional

from . import beesp
from . import config as C
from . import sensors
from . import xbee_api as xb
from .dashboard import DashboardBridge, node_row, sample_frame
from .link import XBeeLink
from .sirineo import Outbox
from .usb import XBeesUsb

log = logging.getLogger("gongomesh.service")
PLACA = "/dev/serial0"             # XBee encaixado na placa GongoMESH, nos pinos do Raspberry


class Gateway:
    def __init__(self, link_factory=None, outbox_factory=None):
        self.cfg = C.load_config()
        self.started = time.time()
        self.instancia = secrets.token_hex(4)             # muda a cada partida: a tela sabe quando reiniciou
        self.ao_reiniciar = None                          # quem abriu o programa diz como reabri-lo
        self.demo = False                                 # True só com --demo (nós simulados)
        self.events = collections.deque(maxlen=200)       # log de eventos para o painel
        self.last_reading = {}                            # ieee -> última leitura/telemetria
        self.discovered = {}                              # ieee -> info de nós não cadastrados
        self._last_sent_ts = {}
        self._botoes = {}                                 # ieee -> último estado enviado dos botões
        self._lock = threading.Lock()
        self._serial_lock = threading.Lock()
        self.xbee: Optional[dict] = None                  # dados do XBee encaixado no gateway
        self._stop = threading.Event()
        self._hb_thread: Optional[threading.Thread] = None
        self.bridge = DashboardBridge(self)
        self.usb = XBeesUsb(self)                         # XBee em adaptador USB, ao lado do coordenador
        self.link: XBeeLink = (link_factory or self._default_link)()
        self.outbox: Outbox = (outbox_factory or self._default_outbox)()

    # ---------- fábricas ----------
    def _default_link(self) -> XBeeLink:
        c = self.cfg
        return XBeeLink(c["serial_port"], c["baudrate"], c["api_escaped"],
                        on_frame=self.on_frame, on_tx=self.bridge.on_tx)

    def _default_outbox(self) -> Outbox:
        os.makedirs(C.DATA_DIR, exist_ok=True)
        return Outbox(os.path.join(C.DATA_DIR, "outbox.db"),
                      url_getter=lambda: self.cfg["sirineo_url"],
                      timeout_getter=lambda: self.cfg["http_timeout"],
                      max_items_getter=lambda: self.cfg["queue_max"])

    # ---------- ciclo de vida ----------
    def start(self) -> None:
        self.link.start()
        self.outbox.start()
        self._hb_thread = threading.Thread(target=self._heartbeat_loop, name="heartbeat", daemon=True)
        self._hb_thread.start()
        self.event("Gateway iniciado.")
        threading.Thread(target=self.primeiro_contato, name="contato", daemon=True).start()

    def primeiro_contato(self) -> None:
        for _ in range(20):                    # a porta abre em outra thread; a resposta aparece em frames_rx
            if self.link.connected:
                if self.identificar():
                    if self.cfg.get("serial_ok") != [self.link.port, self.link.baud]:
                        self._guarda_porta(self.link.port, self.link.baud)
                elif self.usb.eh_adaptador(self.cfg["serial_port"]):
                    with self._serial_lock:
                        self._volta_para_placa(so_se_responder=True)
                return
            if self._stop.wait(0.25):
                return

    def stop(self) -> None:
        self._stop.set()
        self.link.stop()
        self.usb.parar()
        self.outbox.stop()

    def reiniciar(self) -> None:
        """Reabre o programa inteiro. Espera um instante para a resposta chegar ao navegador."""
        if not self.ao_reiniciar:
            raise ValueError("Este gateway não pode ser reiniciado pela tela.")
        self.event("Reinício pedido pelo painel.")
        t = threading.Timer(0.5, self.ao_reiniciar)
        t.daemon = True
        t.start()

    def reiniciar_radio(self, espera: float = 12.0) -> dict:
        """FR no coordenador: religa só o rádio. `rede` diz se ele voltou com a rede formada (AI = 0)."""
        self.bridge.at.executar("local", "FR", None)
        fim = time.monotonic() + espera
        self._stop.wait(min(1.0, espera / 4))              # o módulo confirma e só depois reinicia
        voltou = rede = False
        while not rede and time.monotonic() < fim and not self._stop.is_set():
            voltou = self.link.responde() or voltou
            ai = self.link.at("AI") if voltou else []
            rede = bool(ai) and ai[0].status == 0 and not any(ai[0].value)
            if not rede:
                self._stop.wait(0.5)
        self.identificar()
        self.event("Rádio do coordenador reiniciado" + ("." if rede else ", mas a rede não voltou." if voltou else ", mas ele não respondeu."),
                   "info" if rede else "warn")
        return {"ok": True, "voltou": voltou, "rede": rede}

    def identificar(self) -> bool:
        """Confere se o XBee encaixado responde e guarda quem ele é (nome, endereço, função) para as telas."""
        respondeu = self.link.responde()
        self.xbee = self.link.info() if respondeu else None
        return respondeu

    def conectar(self, porta: str, baud: int) -> dict:
        """Abre a serial na porta e velocidade pedidas e grava a escolha. Se não abrir, volta à anterior."""
        porta = str(porta or "").strip()
        if not porta or not 1200 <= int(baud) <= 1_000_000:
            raise ValueError("Escolha a porta serial e a velocidade.")
        if self.usb.ocupada(porta):
            raise ValueError("Este adaptador está sendo testado. Espere terminar.")
        self.usb.soltar(porta)
        with self._serial_lock:
            antes = (self.cfg["serial_port"], self.cfg["baudrate"])
            if not self.link.reabrir(porta, int(baud)):
                erro = self.link.last_error or "a porta não respondeu a tempo"
                self.link.reabrir(*antes)
                raise ValueError(f"Não consegui abrir {porta} ({erro}). A conexão anterior foi mantida.")
            respondeu = self.identificar()
            if not respondeu and self.usb.eh_adaptador(porta) and self._placa(porta):
                # um adaptador mudo não pode ficar no lugar do coordenador
                if os.path.realpath(antes[0]) == os.path.realpath(porta):
                    self._volta_para_placa()
                else:
                    self.link.reabrir(*antes)
                    self.identificar()
                self.event(f"O XBee de {porta} não respondeu. O coordenador continua em {self.cfg['serial_port']}.", "warn")
                return {"ok": True, "respondeu": False, "manteve": self.cfg["serial_port"]}
            self._guarda_porta(porta, int(baud))
        self.event(f"Serial aberta em {porta}, {baud} bps" + ("." if respondeu else ", mas o XBee não respondeu."),
                   "info" if respondeu else "warn")
        return {"ok": True, "respondeu": respondeu}

    def _guarda_porta(self, porta: str, baud: int) -> None:
        cfg = C.load_config()
        cfg["serial_port"], cfg["baudrate"] = porta, baud
        if self.xbee:
            cfg["serial_ok"] = [porta, baud]              # última conexão em que o coordenador respondeu
        C.save_config(cfg)
        self.reload_config()

    def _placa(self, fora: str) -> Optional[tuple]:
        """Porta do coordenador quando `fora` não é dele: a última que respondeu, ou os pinos do Raspberry."""
        real, ok = os.path.realpath(fora), self.cfg.get("serial_ok")
        if ok and os.path.realpath(ok[0]) != real and (self.demo or os.path.exists(ok[0])):
            return ok[0], int(ok[1])
        if os.path.exists(PLACA) and os.path.realpath(PLACA) != real:
            return PLACA, 9600
        return None

    def _volta_para_placa(self, so_se_responder: bool = False) -> bool:
        """Tira o coordenador de um adaptador USB mudo. Só pergunta ao módulo da placa em que velocidade ele está."""
        placa = self._placa(self.cfg["serial_port"])
        if not placa:
            return False
        porta, baud = placa
        achado = self.usb.velocidade_api(porta, baud)
        if achado is None and so_se_responder:
            return False
        baud = achado or baud
        self.link.reabrir(porta, baud)
        self.identificar()
        self._guarda_porta(porta, baud)
        self.event(f"Coordenador de volta em {porta}, {baud} bps.")
        return True

    def liberar_usb(self, porta: str) -> None:
        """A tela quer configurar o XBee deste adaptador, e ele está salvo como coordenador sem nunca ter respondido."""
        with self._serial_lock:
            if os.path.realpath(self.cfg["serial_port"]) == os.path.realpath(porta) and not self._volta_para_placa():
                raise ValueError("Este gateway não tem outra porta para o coordenador.")

    def reload_config(self) -> None:
        self.cfg = C.load_config()

    def event(self, msg: str, level: str = "info") -> None:
        self.events.appendleft({"ts": time.strftime("%H:%M:%S"), "level": level, "msg": msg})
        getattr(log, "warning" if level == "warn" else level, log.info)(msg)

    # ---------- tratamento de frames ----------
    def on_frame(self, fr: xb.Frame) -> None:
        self.bridge.on_rx(fr)
        if fr.type == xb.IO_SAMPLE:
            s = xb.parse_io_sample(fr)
            if s:
                self._publish_sample(s)
                self._handle_values(s.ieee, sensors_raw=s.analog, digital=s.digital, nwk=s.nwk)
        elif fr.type == xb.RECEIVE_PACKET:
            p = xb.parse_receive_packet(fr)
            if p:
                self._handle_values(p.ieee, text=p.data.decode(errors="ignore").strip(), nwk=p.nwk)
        elif fr.type == xb.NODE_IDENT:
            n = xb.parse_node_ident(fr)
            if n:
                self._seen(n.ieee, n.name, n.nwk)
                self.bridge.publish_node(node_row(n.ieee, n.nwk, n.name, n.parent, n.device_type))
        elif fr.type == xb.MODEM_STATUS and fr.data:
            self.event(f"Modem status: 0x{fr.data[0]:02X}")

    def _publish_sample(self, s: xb.IoSample) -> None:
        """Entrega a amostra ao Dashboard no formato antigo (sensorValues.temperature etc.)."""
        dev = C.find_device(C.load_devices(), s.ieee) or C.DEFAULT_DEVICE
        vals = sensors.decode_io(s.analog, dev)
        sv = {}
        if "temperature" in vals:
            sv["temperature"] = vals["temperature"]
        if "humidity" in vals:
            sv["relativeHumidity"] = vals["humidity"]
        name = dev["nome"] if dev is not C.DEFAULT_DEVICE else ""
        frame = sample_frame(name, s.ieee, s.nwk, s.digital, s.analog, sv)
        ref = self.bridge.config.referencia(s.ieee) or (dev.get("vref_mv") if dev is not C.DEFAULT_DEVICE else None)
        frame["beesp"] = beesp.leituras(s.analog, ref or beesp.VREF_S2)
        frame["ts"] = int(time.time() * 1000)
        self.bridge.publish_sample(frame)

    def _seen(self, ieee: str, name: str = "", nwk: int = 0) -> None:
        if C.find_device(C.load_devices(), ieee) is None:
            with self._lock:
                self.discovered[ieee] = {"ieee": ieee, "nome": name, "nwk": f"{nwk:04X}", "visto": time.strftime("%H:%M:%S")}

    def _handle_values(self, ieee, sensors_raw=None, digital=None, text=None, nwk=0) -> None:
        dev = C.find_device(C.load_devices(), ieee)
        if dev is None:
            self._seen(ieee, nwk=nwk)
            self.event(f"Dados de nó não cadastrado {ieee} (veja 'Descobertos').", "warn")
            return
        if not dev["ativo"]:
            return
        fields = {}
        if sensors_raw is not None:
            fields.update(sensors.decode_io(sensors_raw, dev))
            if digital:
                fields["digital"] = digital
                if dev["tipo"] == "button" and "DIO1" in digital:
                    fields["button"] = int(digital["DIO1"])
            fields["raw"] = sensors_raw
            if digital:
                self.bridge.config.ler_se_faltar(ieee)
            fields.update(beesp.telemetria(sensors_raw, digital or {}, self.bridge.config.configs.get(ieee.lower()),
                                           (dev.get("adc_temp"), dev.get("adc_hum"))))
        if text:
            fields["texto"] = text
        now = time.time()
        with self._lock:
            self.last_reading[ieee] = {"nome": dev["nome"], "ts": time.strftime("%H:%M:%S"), **fields}
            last = self._last_sent_ts.get(ieee, 0)
            botoes = {k: v for k, v in fields.items() if k in beesp.CAMPO_BOTAO.values()}
            mudou = any(self._botoes.get(ieee, {}).get(k, v) != v for k, v in botoes.items())
            if not mudou and now - last < float(dev.get("min_interval_s", 0)):
                return
            self._last_sent_ts[ieee] = now
            self._botoes.setdefault(ieee, {}).update(botoes)
        self.outbox.enqueue(self.build_payload(dev, fields))
        self.event(f"{dev['nome']}: " + ", ".join(f"{k}={v}" for k, v in fields.items() if k not in ("raw", "digital", "battery_v")))

    def enviar_rele(self, ieee: str, campo: str, ligado: bool) -> None:
        """Um relé acionado pela tela é avisado na hora: o nó só o mostraria na próxima amostra, se houver."""
        dev = C.find_device(C.load_devices(), ieee)
        if dev and dev["ativo"]:
            self.outbox.enqueue(self.build_payload(dev, {campo: int(ligado)}))

    def build_payload(self, dev: dict, fields: dict) -> dict:
        p = {
            "token": dev["token"],
            "gateway": self.cfg["gateway_id"],
            "zigbee_ieee": dev["ieee"],
            "nome": dev["nome"],
            "pan_id": self.cfg["pan_id"],
        }
        nomes = self.cfg.get("telemetria_campos") or {}
        for k, v in fields.items():
            nome = nomes.get(k, k)
            if nome and k not in ("raw", "digital"):
                p[nome] = v
        return p

    # ---------- heartbeat do gateway ----------
    def _heartbeat_loop(self) -> None:
        while not self._stop.wait(max(10, int(self.cfg.get("heartbeat_s", 60)))):
            self.send_heartbeat()

    def send_heartbeat(self) -> None:
        token = self.cfg.get("token")
        if not token or token.startswith("COLE_AQUI"):  # vazio ou texto do arquivo de exemplo
            return
        self.outbox.enqueue({
            "token": self.cfg["token"], "gateway": self.cfg["gateway_id"],
            "nome": self.cfg["nome_no"], "pan_id": self.cfg["pan_id"],
            "origem": "heartbeat", "uptime_s": int(time.time() - self.started),
            "fila_pendente": self.outbox.pending(),
        }, kind="heartbeat")

    # ---------- estado para o painel ----------
    def status(self) -> dict:
        return {
            "uptime_s": int(time.time() - self.started), "xbee": self.xbee,
            "serial": {"porta": self.cfg["serial_port"], "baudrate": self.cfg["baudrate"], "conectada": self.link.connected,
                       "erro": self.link.last_error, "frames_rx": self.link.frames_rx,
                       "ultimo_frame_ha_s": int(time.time() - self.link.last_frame_ts) if self.link.last_frame_ts else None},
            "sirineo": {"pendentes": self.outbox.pending(), "enviados_ok": self.outbox.sent_ok,
                        "falhas": self.outbox.sent_fail, "descartados": self.outbox.dropped,
                        "ultimo_http": self.outbox.last_code, "erro": self.outbox.last_error},
        }
