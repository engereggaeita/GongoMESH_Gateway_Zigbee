"""Ponte entre o gateway (Python) e o Dashboard original (Angular).

O Dashboard falava com o Node por socket.io. Aqui os mesmos eventos (update, updateTable,
updateSamples, updateAnalogSamples) são entregues por Server-Sent Events (/events) e os comandos
do navegador (conectar, atCommand, remote_at_command_req) chegam por POST (/socket/emit).
Um pequeno shim (assets/js/gm-socket.js) devolve ao Dashboard a API `io.connect()/on()/emit()`.
"""
import json
import logging
import os
import queue
import random
import threading
import time
from typing import Callable, Dict, Optional

from . import beesp
from . import comandos_at
from . import config as C
from . import nomes
from . import samba
from . import xbee_api as xb

log = logging.getLogger("gongomesh.dashboard")

DEVICE_TYPES = {0: "Coordenador", 1: "Roteador", 2: "End Device"}
VREF_MV = 1200.0


def now_str() -> str:
    return time.strftime("%d/%m/%Y %H:%M:%S")


class Hub:
    """Distribui eventos a todos os navegadores conectados (um Queue por navegador)."""

    def __init__(self, maxsize: int = 500):
        self._subs = set()
        self._lock = threading.Lock()
        self._maxsize = maxsize

    def subscribe(self) -> "queue.Queue":
        q: queue.Queue = queue.Queue(self._maxsize)
        with self._lock:
            self._subs.add(q)
        return q

    def unsubscribe(self, q) -> None:
        with self._lock:
            self._subs.discard(q)

    def clients(self) -> int:
        with self._lock:
            return len(self._subs)

    def emit(self, event: str, data: dict) -> None:
        with self._lock:
            subs = list(self._subs)
        for q in subs:
            try:
                q.put_nowait((event, data))
            except queue.Full:  # navegador lento: descarta o mais antigo
                try:
                    q.get_nowait()
                    q.put_nowait((event, data))
                except Exception:
                    pass


def hex_log(direction: str, raw: bytes) -> dict:
    """Linha do console do Dashboard. direction: 'tx' (azul) ou 'rx' (laranja)."""
    if direction == "tx":
        color, label, tp = "#22A7F0", "Frame enviando", "1"
    else:
        color, label, tp = "#F89406", "Frame recebido", "2"
    return {"frame": f'<span style="color: {color};">[{now_str()}] #{label}: Hexa: [ {raw.hex().upper()} ]</span>',
            "tpEvento": tp, "hora": now_str(), "texto": raw.hex().upper()}


def msg_log(text: str) -> dict:
    safe = text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    return {"frame": f'<span style="color: #2ecc71;">[{now_str()}] {safe}</span>', "tpEvento": "3",
            "hora": now_str(), "texto": text}


def node_row(ieee: str, nwk: int, name: str, parent: int = 0xFFFE, dtype: int = -1) -> dict:
    return {"ni": name or "", "my": f"{nwk:04x}", "endereco64": ieee.lower(), "endereco16": f"{nwk:04x}",
            "device_type": dtype, "device_type_text": DEVICE_TYPES.get(dtype, ""),
            "parent": f"{parent:04x}"}


def adc_mv(counts: int) -> int:
    return round(counts * VREF_MV / 1023.0)


def sample_frame(name: str, ieee: str, nwk: int, digital: dict, analog: dict, sensor_values: dict) -> dict:
    """Mesmo formato que o ZigBee.js emitia em updateSamples."""
    ports = {k: adc_mv(v) for k, v in analog.items() if k.startswith("AD")}
    sv = {**{k: v for k, v in ports.items()}, **sensor_values}
    if "AD1" in ports:                       # como no frame-parser.js: luz = |AD1(mV) - 1200|
        sv["light"] = abs(ports["AD1"] - 1200)
    return {"ni": name or "", "endereco64": ieee.lower(), "endereco16": f"{nwk:04x}", "numSamples": 1,
            "digitalPorts": dict(digital), "analogPorts": ports, "sensorValues": sv}


COORDENADOR = "coordenador"


def origem(fr: xb.Frame) -> str:
    """Endereço de quem mandou o frame. O que não traz endereço é do próprio coordenador."""
    i = {xb.IO_SAMPLE: 0, xb.RECEIVE_PACKET: 0, xb.NODE_IDENT: 0, xb.REMOTE_AT_RESPONSE: 1}.get(fr.type)
    ieee = "" if i is None else fr.data[i:i + 8].hex()
    return ieee if ieee.strip("0") else COORDENADOR


class Cores:
    """Uma cor por dispositivo, sorteada quando ele aparece e guardada: é a mesma em todo navegador e depois de reiniciar."""

    # legíveis no fundo escuro do Terminal; fora o azul dos enviados e o verde das mensagens.
    # As primeiras são bem diferentes entre si, por isso saem antes.
    PALETA = ["#f5a742", "#ff6fc0", "#b69cff", "#fbe06d", "#2fe0c8", "#c8f04a",
              "#ff8f6b", "#d9b38c", "#ffc4dc", "#a9ece6", "#e08bff", "#b8c4d0", "#f0f0f0"]
    PRIMEIRAS = 6

    def __init__(self):
        self._arquivo = os.path.join(C.DATA_DIR, "cores.json")
        self._lock = threading.Lock()
        self._n: Dict[str, int] = {}
        try:
            with open(self._arquivo, encoding="utf-8") as f:
                self._n = {k: v for k, v in json.load(f).items() if isinstance(v, int) and 0 <= v < len(self.PALETA)}
        except FileNotFoundError:
            pass
        except (OSError, ValueError, AttributeError) as e:
            log.warning("cores.json não pôde ser lido (%s): as cores serão sorteadas de novo", e)

    def de(self, ieee: str) -> str:
        with self._lock:
            if ieee not in self._n:
                usos = [list(self._n.values()).count(i) for i in range(len(self.PALETA))]
                livres = [i for i, u in enumerate(usos) if u == min(usos)]
                self._n[ieee] = random.choice([i for i in livres if i < self.PRIMEIRAS] or livres)
                try:
                    C._atomic_write(self._arquivo, self._n)
                except OSError as e:
                    log.warning("cores.json não pôde ser gravado: %s", e)
            return self.PALETA[self._n[ieee]]

    def todas(self) -> Dict[str, str]:
        with self._lock:
            return {k: self.PALETA[i] for k, i in self._n.items()}


class DashboardBridge:
    """Traduz comandos do navegador em ações no XBee e guarda o estado para repor ao reconectar."""

    def __init__(self, gw):
        self.gw = gw
        self.hub = Hub()
        self.nodes: Dict[str, dict] = {}      # ieee(lower) -> linha da tabela
        self.samples: Dict[str, dict] = {}    # ieee(lower) -> último frame de amostra
        self._nd_lock = threading.Lock()
        self.cores = Cores()
        self.nomes = nomes.Nomes(os.path.join(C.DATA_DIR, "nomes.db"))
        for d in C.load_devices():
            self.nomes.guardar(d["ieee"], d["nome"], nomes.CADASTRO)
        self._perguntar: Dict[str, None] = {}  # nós na fila para ler o nome, em ordem
        self._fila_nomes = threading.Lock()
        self._lendo_nomes = False
        self._proxima: Dict[str, float] = {}  # ieee(lower) -> quando perguntar o nome de novo
        self.config = beesp.Configurador(gw)
        self.at = comandos_at.ComandosAT(gw, self.config)
        self.samba = samba.Samba(gw, self.config)

    # ---------- do gateway para o navegador ----------
    def on_rx(self, fr: xb.Frame) -> None:
        quem = origem(fr)
        self.hub.emit("update", {**hex_log("rx", xb.build_frame(bytes([fr.type]) + fr.data)), "origem": quem, "cor": self.cores.de(quem)})

    def on_tx(self, raw: bytes) -> None:
        self.hub.emit("update", hex_log("tx", raw))

    def publish_node(self, row: dict) -> None:
        """Um nome novo vai para o banco; se o nó não mandou o nome, vale o que está lá."""
        ieee = row["endereco64"]
        self.nomes.guardar(ieee, row["ni"])
        self._publica_no({**row, "ni": self.nomes.de(ieee)})

    def _publica_no(self, row: dict) -> None:
        ieee = row["endereco64"]
        self.nodes[ieee] = row
        self._nome_nos_descobertos(ieee, row["ni"])
        self.hub.emit("updateTable", {"row": row})

    # ---------- nomes ----------
    def _nome_nos_descobertos(self, ieee: str, nome: str) -> None:
        d = self.gw.discovered.get(ieee.upper())
        if d:
            d["nome"] = nome

    def nomear(self, ieee: str, nome: str, origem: str = nomes.XBEE) -> None:
        """Guarda o nome e, se ele mudou, avisa todas as telas."""
        if self.nomes.guardar(ieee, nome, origem):
            self._avisa_nome(ieee.lower())

    def trocar_nome(self, ieee: str, nome: str) -> None:
        """A pessoa gravou o NI pela tela. Só aqui um nome vazio apaga o antigo; aí vale o do cadastro, se houver."""
        if nomes.limpar(nome):
            return self.nomear(ieee, nome)
        self.nomes.esquecer(ieee)
        dev = C.find_device(C.load_devices(), ieee)
        if dev:
            self.nomes.guardar(ieee, dev["nome"], nomes.CADASTRO)
        self._avisa_nome(ieee.lower())

    def _avisa_nome(self, ieee: str) -> None:
        nome = self.nomes.de(ieee)
        self._nome_nos_descobertos(ieee, nome)
        self.hub.emit("nome", {"endereco64": ieee, "nome": nome})
        if ieee in self.nodes:
            self._publica_no({**self.nodes[ieee], "ni": nome})

    def ouviu(self, ieee: str, nwk: int) -> None:
        """Chegou algo deste nó, sem o nome dele. Se ninguém sabe o nome, pergunta."""
        ieee = ieee.lower()
        if not ieee.strip("0"):                # é o próprio coordenador
            return
        if ieee not in self.nodes:
            self.publish_node(node_row(ieee, nwk, ""))
        if not self.nomes.de(ieee):
            self.perguntar_nome(ieee)

    def perguntar_nome(self, ieee: str, agora: bool = False) -> None:
        """Lê o NI em segundo plano, um nó por vez. A resposta entra por on_frame, como qualquer NI que chegar."""
        ieee = ieee.lower()
        with self._fila_nomes:
            if not agora and time.monotonic() < self._proxima.get(ieee, 0):
                return
            self._perguntar[ieee] = None
            if self._lendo_nomes:
                return
            self._lendo_nomes = True
        threading.Thread(target=self._ler_nomes, name="nomes", daemon=True).start()

    def _ler_nomes(self) -> None:
        while True:
            with self._fila_nomes:
                if not self._perguntar:
                    self._lendo_nomes = False
                    return
                ieee = next(iter(self._perguntar))
                del self._perguntar[ieee]
                self._proxima[ieee] = time.monotonic() + 30        # sem resposta (nó que dorme, rádio ocupado): tenta logo
            try:
                if self.config.nome(ieee) is not None:             # respondeu e não tem nome: não insiste
                    self._proxima[ieee] = time.monotonic() + 3600
            except Exception as e:
                log.info("Nome de %s ainda desconhecido: %s", ieee.upper(), e)

    def publish_sample(self, frame: dict) -> None:
        self.samples[frame["endereco64"]] = frame
        self.hub.emit("updateSamples", {"frame": frame})

    def estado(self) -> dict:
        """Tudo que a tela precisa ao abrir; depois ela se atualiza por /events."""
        return {"nos": list(self.nodes.values()), "amostras": self.samples, "configs": self.config.configs,
                "cores": self.cores.todas(), "samba": self.samba.todas()}

    # ---------- do navegador para o gateway ----------
    def handle(self, event: str, data: Optional[dict]) -> dict:
        data = data or {}
        if event == "conectar":
            return self._conectar(data)
        if event == "atCommand":
            return self._at_command(data)
        if event == "remote_at_command_req":
            return self._remote_at(data)
        if event == "getSerialPorts":
            return {"ok": True}
        return {"ok": False, "erro": f"evento desconhecido: {event}"}

    def _conectar(self, d: dict) -> dict:
        cfg = self.gw.cfg
        wanted = f"{d.get('porta')}@{d.get('baudrate')}"
        have = f"{cfg['serial_port']}@{cfg['baudrate']}"
        estado = "conectada" if self.gw.link.connected else "DESCONECTADA (veja o painel /admin)"
        txt = f"Gateway mantém a serial {have} ({estado})."
        if wanted != have:
            txt += f" A seleção {wanted} foi ignorada: porta e velocidade são definidas no /admin."
        self.hub.emit("update", msg_log(txt))
        for row in self.nodes.values():            # repõe o estado para quem acabou de abrir a tela
            self.hub.emit("updateTable", {"row": row})
        for fr in self.samples.values():
            self.hub.emit("updateSamples", {"frame": fr})
        return {"ok": True, "serial": self.gw.link.connected}

    def _at_command(self, d: dict) -> dict:
        if d.get("comando") != "ATND":
            return {"ok": False, "erro": "somente ATND é suportado"}
        if not self.gw.link.connected:
            self.hub.emit("update", msg_log("Serial desconectada: não foi possível pesquisar nós."))
            return {"ok": False, "erro": "serial desconectada"}
        threading.Thread(target=self._discover, name="nd", daemon=True).start()
        return {"ok": True}

    def _discover(self) -> None:
        if not self._nd_lock.acquire(blocking=False):
            return  # já há uma pesquisa em andamento
        try:
            self.hub.emit("update", msg_log("Pesquisando nós (ATND)… aguarde alguns segundos."))
            nodes = self.gw.link.discover_nodes(on_node=self.achou)
            self.hub.emit("update", msg_log(f"Pesquisa concluída: {len(nodes)} nó(s)."))
        except Exception as e:
            log.exception("Falha no ND")
            self.hub.emit("update", msg_log(f"Erro na pesquisa: {e}"))
        finally:
            self._nd_lock.release()

    def achou(self, n: dict) -> None:
        self.publish_node(node_row(n["ieee"], int(n["nwk"], 16), n["nome"], n["parent"], n["device_type"]))
        self.gw._seen(n["ieee"], n["nome"], int(n["nwk"], 16))
        if not self.nomes.de(n["ieee"]):
            self.perguntar_nome(n["ieee"])

    def _remote_at(self, d: dict) -> dict:
        try:
            dest = str(d["destination64"])
            cmd = str(d["command"])
            param = bytes(int(x) & 0xFF for x in (d.get("parameter") or []))
            self.gw.link.remote_at(dest, cmd, param)
            return {"ok": True}
        except Exception as e:
            self.hub.emit("update", msg_log(f"Erro no comando remoto: {e}"))
            return {"ok": False, "erro": str(e)}
