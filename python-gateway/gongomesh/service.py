"""Orquestração: frames -> telemetria -> fila SiriNEO; estado para o painel."""
import collections
import logging
import os
import secrets
import threading
import time
from typing import Optional

from . import __version__
from . import beesp
from . import config as C
from . import sensors
from . import xbee_api as xb
from .comandos_nuvem import Comandos, Relogio
from .dashboard import DashboardBridge, node_row, sample_frame
from .link import XBeeLink
from .nomes import limpar
from .sirineo import Outbox
from .usb import XBeesUsb

log = logging.getLogger("gongomesh.service")
DEBOUNCE_S = 0.03                  # um botão só muda depois de ficar este tempo parado no estado novo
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
        self._debounce = {}                               # ieee -> mudança de botão esperando estabilizar
        self._com_analogico = set()                       # nós que já mandaram leitura analógica
        self.relogio = Relogio()
        self._lock = threading.Lock()
        self._serial_lock = threading.Lock()
        self.xbee: Optional[dict] = None                  # dados do XBee encaixado no gateway
        self._stop = threading.Event()
        self._hb_thread: Optional[threading.Thread] = None
        self.bridge = DashboardBridge(self)
        self.usb = XBeesUsb(self)                         # XBee em adaptador USB, ao lado do coordenador
        self.nuvem = Comandos(self)                       # comandos vindos da SiriNEO Things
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
                      max_items_getter=lambda: self.cfg["queue_max"],
                      seq_inicial=lambda: self.relogio.agora_ms() // 1000)

    # ---------- ciclo de vida ----------
    def start(self) -> None:
        self.link.start()
        self.outbox.start()
        self.nuvem.start()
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
        self.nuvem.stop()
        self.link.stop()
        for ieee in list(self._debounce):                 # não perde a última mudança de botão
            self._estabilizar(ieee, forcar=True)
        self.usb.parar()
        self.outbox.stop()
        self.bridge.nomes.fechar()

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
        self.nuvem.acordar()

    def event(self, msg: str, level: str = "info") -> None:
        self.events.appendleft({"ts": time.strftime("%H:%M:%S"), "level": level, "msg": msg})
        getattr(log, "warning" if level == "warn" else level, log.info)(msg)

    # ---------- tratamento de frames ----------
    def on_frame(self, fr: xb.Frame) -> None:
        chegou = self.relogio.agora_ms()
        self.bridge.on_rx(fr)
        if fr.type == xb.IO_SAMPLE:
            s = xb.parse_io_sample(fr)
            if s:
                self.bridge.ouviu(s.ieee, s.nwk)
                self._publish_sample(s)
                self._handle_values(s.ieee, sensors_raw=s.analog, digital=s.digital, nwk=s.nwk, ts_ms=chegou)
        elif fr.type == xb.RECEIVE_PACKET:
            p = xb.parse_receive_packet(fr)
            if p:
                self.bridge.ouviu(p.ieee, p.nwk)
                self._handle_values(p.ieee, text=p.data.decode(errors="ignore").strip(), nwk=p.nwk, ts_ms=chegou)
        elif fr.type == xb.NODE_IDENT:
            n = xb.parse_node_ident(fr)
            if n:
                self._seen(n.ieee, n.name, n.nwk)
                self.bridge.publish_node(node_row(n.ieee, n.nwk, n.name, n.parent, n.device_type))
        elif fr.type == xb.REMOTE_AT_RESPONSE:
            r = xb.parse_remote_at_response(fr)
            if r and r.ok and r.command.upper() == "NI":
                self.bridge.nomear(r.ieee, r.value.decode("ascii", "replace"))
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
        frame = sample_frame(self.bridge.nomes.de(s.ieee), s.ieee, s.nwk, s.digital, s.analog, sv)
        ref = self.bridge.config.referencia(s.ieee) or (dev.get("vref_mv") if dev is not C.DEFAULT_DEVICE else None)
        frame["beesp"] = beesp.leituras(s.analog, ref or beesp.VREF_S2)
        frame["ts"] = int(time.time() * 1000)
        self.bridge.publish_sample(frame)

    def _seen(self, ieee: str, name: str = "", nwk: int = 0) -> None:
        if C.find_device(C.load_devices(), ieee) is None:
            with self._lock:
                self.discovered[ieee] = {"ieee": ieee, "nome": limpar(name) or self.bridge.nomes.de(ieee), "nwk": f"{nwk:04X}", "visto": time.strftime("%H:%M:%S")}

    def _handle_values(self, ieee, sensors_raw=None, digital=None, text=None, nwk=0, ts_ms=None) -> None:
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
        if self.v11(ieee):
            return self._enviar_v11(dev, fields, sensors_raw, digital, ts_ms or self.relogio.agora_ms())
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
        self._evento_leitura(dev, fields)

    def _evento_leitura(self, dev: dict, fields: dict) -> None:
        self.event(f"{dev['nome']}: " + ", ".join(f"{k}={v}" for k, v in fields.items() if k not in ("raw", "digital", "battery_v")))

    # ---------- telemetria do contrato v1.2 ----------
    def v11(self, ieee: str) -> bool:
        """Este nó já envia os campos novos? A chave vale para todos (True) ou para um nó de teste (o endereço dele)."""
        v = self.cfg.get("telemetria_v11")
        return v is True or bool(v) and v == C.normalize_ieee(ieee)

    def _enviar_v11(self, dev: dict, fields: dict, analog, digital, ts_ms: int) -> None:
        """O 0x92 não diz se veio do tempo (IR) ou de uma mudança (IC): isso é deduzido dos botões e do que veio na amostra.

        Enquanto um botão estabiliza, a amostra espera junto com ele. Assim nada sai com o estado velho do botão.
        """
        ieee, agora = dev["ieee"], time.monotonic()
        cfg = self.bridge.config.configs.get(ieee.lower())
        if analog is None:                                    # texto: não tem estado de botão para esperar
            with self._lock:
                self.last_reading[ieee] = {"nome": dev["nome"], "ts": time.strftime("%H:%M:%S"), **fields}
            return self._publicar_v11(dev, fields, None, ts_ms)
        fields.update(beesp.estados(digital or {}, cfg))
        botoes = {k: fields.pop(k) for k in beesp.CAMPO_BOTAO.values() if k in fields}
        with self._lock:
            self.last_reading[ieee] = {"nome": dev["nome"], "ts": time.strftime("%H:%M:%S"), **fields, **botoes}
            if analog:
                self._com_analogico.add(ieee)
            enviado = self._botoes.setdefault(ieee, {})
            for k, v in botoes.items():
                enviado.setdefault(k, v)                      # a primeira amostra é o ponto de partida
            d = self._debounce.get(ieee)
            novo = d["novo"] if d else {}
            for k, v in botoes.items():
                if v != novo.get(k, enviado[k]):
                    if d is None:
                        d = self._debounce[ieee] = {"dev": dev, "novo": novo, "prazo": {}, "ts": {}, "fields": {}, "analog": False}
                        self._agendar(ieee, DEBOUNCE_S)
                    novo[k], d["prazo"][k], d["ts"][k] = v, agora + DEBOUNCE_S, ts_ms
            if d:
                d["fields"].update(fields)
                d["analog"] = d["analog"] or bool(analog)
                return
        por_mudanca = bool(botoes) and not analog and ieee in self._com_analogico
        self._publicar_v11(dev, fields, "mudanca" if por_mudanca else "periodico", ts_ms)

    def _agendar(self, ieee: str, espera: float) -> None:
        t = threading.Timer(max(0.001, espera), self._estabilizar, (ieee,))
        t.daemon = True
        t.start()

    def _estabilizar(self, ieee: str, forcar: bool = False) -> None:
        with self._lock:
            d = self._debounce.get(ieee)
            if not d:
                return
            falta = max(d["prazo"].values()) - time.monotonic()
            if falta > 0 and not forcar:
                return self._agendar(ieee, falta)
            del self._debounce[ieee]
            enviado = self._botoes[ieee]
            mudou = [k for k, v in d["novo"].items() if enviado.get(k) != v]
            enviado.update(d["novo"])
        if mudou:
            self._publicar_v11(d["dev"], d["fields"], "mudanca", max(d["ts"][k] for k in mudou))
        elif d["analog"]:                                     # foi só ruído, mas a amostra trazia outras leituras
            self._publicar_v11(d["dev"], d["fields"], "periodico", max(d["ts"].values()))

    def _publicar_v11(self, dev: dict, fields: dict, origem: Optional[str], ts_ms: int) -> None:
        ieee, now = dev["ieee"], time.time()
        cfg = self.bridge.config.configs.get(ieee.lower())
        fields = dict(fields)
        with self._lock:
            if origem != "mudanca" and now - self._last_sent_ts.get(ieee, 0) < float(dev.get("min_interval_s", 0)):
                return
            self._last_sent_ts[ieee] = now
            if origem:
                entradas = {beesp.CAMPO_BOTAO[c] for c in beesp.DIGITAIS if cfg and cfg["pinos"][c]["modo"] == beesp.ENTRADA}
                fields.update({k: v for k, v in self._botoes.get(ieee, {}).items() if k in entradas})
        if origem:
            modos = beesp.modos(cfg)
            fields.update(modos if origem == "periodico" else {k: m for k, m in modos.items() if m == beesp.ENTRADA})
        self._enfileirar(dev, fields, origem, ts_ms)
        self._evento_leitura(dev, fields)

    def _enfileirar(self, dev: dict, fields: dict, origem: Optional[str], ts_ms: Optional[int] = None) -> None:
        p = self.build_payload(dev, fields)
        if origem:
            p["origem"] = origem
        p["ts_ms"] = ts_ms or self.relogio.agora_ms()
        self.outbox.enqueue(p, no=dev["ieee"])

    def envia_de(self, ieee: str) -> bool:
        dev = C.find_device(C.load_devices(), ieee)
        return bool(dev and dev["ativo"])

    def enviar_estado(self, ieee: str, campos: dict) -> None:
        """Estado de uma saída logo depois de acionada, pelo painel ou pela plataforma."""
        dev = C.find_device(C.load_devices(), ieee)
        if not dev or not dev["ativo"]:
            return
        if self.v11(ieee):
            return self._enfileirar(dev, campos, "comando")
        reles = {k: v for k, v in campos.items() if k in beesp.CAMPO_RELE.values()}      # formato anterior: só os relés
        if reles:
            self.outbox.enqueue(self.build_payload(dev, reles))

    def enviar_modos(self, ieee: str, modos: dict) -> None:
        """O modo dos pinos acabou de ser lido do nó."""
        dev = C.find_device(C.load_devices(), ieee)
        if self.v11(ieee) and dev and dev["ativo"]:
            self._enfileirar(dev, modos, "modo")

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
        extra = {}
        if self.cfg.get("telemetria_v11"):
            extra = {"versao": __version__, "comandos_na_fila": self.nuvem.na_fila()}
            if self.nuvem.ativo():
                extra["intervalo_comandos_s"] = int(self.nuvem.intervalo())
        self.outbox.enqueue({
            "token": self.cfg["token"], "gateway": self.cfg["gateway_id"],
            "nome": self.cfg["nome_no"], "pan_id": self.cfg["pan_id"],
            "origem": "heartbeat", "uptime_s": int(time.time() - self.started),
            "fila_pendente": self.outbox.pending(), **extra,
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
                        "ultimo_http": self.outbox.last_code, "erro": self.outbox.last_error,
                        "falha": self.outbox.last_fail, "ultimo_ok": self.outbox.last_ok_ts or None},
            "comandos": self.nuvem.status(),
        }
