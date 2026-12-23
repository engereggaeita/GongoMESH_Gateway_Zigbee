"""Coordenador e nós BEESP MF simulados: usados nos testes e em `gongomesh_gateway.py --demo`."""
import math
import os
import random
import tempfile
import threading
import time

from . import beesp
from . import config as C
from . import xbee_api as xb

S2, PRO_S2, XB3 = 0x19, 0x1A, 0x42


def _b(v: int, n: int) -> bytes:
    return v.to_bytes(n, "big")


def _fabrica(hv: int, ieee: str, nwk: int, nome: str, tipo: int) -> dict:
    """Os demais registros do módulo, com os padrões do catálogo."""
    from . import comandos_at as at
    fora = "s2" if hv == XB3 else "xb3"
    r = {}
    for c, d in at.CATALOGO.items():
        if d["tipo"] == at.ACAO or d.get("so") == fora or c in ("M0", "M1", "PD", "AV"):
            continue
        p = {**d, **(d.get("s2", {}) if hv != XB3 else {})}.get("padrao", 0)
        r[c] = p.encode() if isinstance(p, str) else _b(p, d["bytes"])
    r.update({"NI": nome.encode(), "SH": bytes.fromhex(ieee[:8]), "SL": bytes.fromhex(ieee[8:]), "MY": _b(nwk, 2), "ID": _b(0x1979, 8), "OP": _b(0x1979, 8),
              "OI": _b(0x5C21, 2), "CH": b"\x10", "VR": _b(0x1014 if hv == XB3 else 0x23A7, 2), "MP": _b(0 if tipo == 2 else 0xFFFE, 2), "NC": b"\x14",
              "NP": _b(0x54, 2), "%V": _b(3291 if hv == XB3 else 2810, 2), "TP": _b(27, 2), "DB": b"\x34", "PP": b"\x08"})
    if hv != XB3:
        r.pop("TP")
    return r


class NoSimulado:
    def __init__(self, ieee: str, nwk: int, nome: str, hv: int = XB3, tipo: int = 1):
        self.ieee, self.nwk, self.nome, self.tipo, self.mudo = ieee.upper(), nwk, nome, tipo, False
        self.r = {**{c: _b(0, 1) for c in ("D0", "D1", "D2", "D3", "D4", "P1", "SM")}, "D7": b"\x01", "P0": b"\x01",
                  "IR": _b(0, 2), "IC": _b(0, 2), "PR": _b(0x1FFF, 2), "DH": _b(0, 4), "DL": _b(0, 4),
                  "HV": bytes([hv, 0x44])}
        self.r.update({c: v for c, v in _fabrica(hv, ieee, nwk, nome, tipo).items() if c not in self.r})
        if hv == XB3:
            self.r.update({"M0": _b(0, 2), "M1": _b(0, 2), "PD": _b(0x1FFF, 2), "AV": b"\x00"})
        self.pendente, self.gravado = {}, {}
        self.pressionado = set()
        self.t0 = time.time()

    def val(self, c: str) -> int:
        return int.from_bytes(self.r[c], "big")

    def comando(self, cmd: str, param: bytes, aplicar: bool):
        """Devolve (status, valor), como o módulo real."""
        if cmd == "AC":
            self.r.update(self.pendente)
            self.pendente = {}
            return 0, b""
        if cmd == "WR":
            self.gravado = dict(self.r)
            return 0, b""
        if cmd == "IS":
            a = self.amostra()
            return (0, a) if a else (1, b"")
        if cmd in ("CB", "FR", "NR", "SI", "RE"):
            return 0, b""
        if cmd not in self.r:
            return 2, b""
        if cmd in ("KY", "NK") and not param:
            return 0, b""
        if not param:
            return 0, self.r[cmd]
        if cmd in ("P0", "P1") and param[-1] == 2 and "M0" not in self.r:
            return 3, b""
        self.pendente[cmd] = param
        if aplicar:
            self.r.update(self.pendente)
            self.pendente = {}
        return 0, b""

    def amostra(self) -> bytes:
        dm = dv = am = 0
        for c in beesp.DIGITAIS:
            v, bit = self.val(c), 1 << beesp.PINOS[c]["ic"]
            if v in (3, 4, 5):
                dm |= bit
                if v == 5 or (v == 3 and c not in self.pressionado):    # botão solto = 1 (pull-up)
                    dv |= bit
        for c, bit in (("D8", 1 << 8), ("P2", 1 << 12)):
            if self.val(c) in (3, 4, 5):
                dm |= bit
                dv |= bit if self.val(c) != 4 else 0
        vals, t = b"", time.time() - self.t0
        ref = {0: 1250, 1: 2500, 2: self.val("%V")}[self.val("AV")] if "AV" in self.r else 1200
        sinal = [mv / ref * 1023 for mv in (625 + 490 * math.sin(t / 9), 367 + 244 * math.sin(t / 14), 513 + 110 * math.sin(t / 6),
                                            740 + 12 * math.sin(t / 20))]
        for i in range(4):
            if self.val(f"D{i}") == 2:
                am |= 1 << i
                vals += _b(int(sinal[i] + random.uniform(-2, 2)), 2)
        if not dm and not am:
            return b""
        return b"\x01" + _b(dm, 2) + bytes([am]) + (_b(dv, 2) if dm else b"") + vals


class SerialSimulada:
    """Mesma interface usada do pyserial: read(), write(), close()."""

    def __init__(self, nos, atraso: float = 0.0):
        self.nos = {n.ieee: n for n in nos}
        self.atraso = atraso
        self._out = bytearray()
        self.coordenador = {"SH": _b(0x0013A200, 4), "SL": _b(0x41C00D00, 4), "NI": b"CoordGongoMESH1", "ID": _b(0x1979, 8), "CH": b"\x10",
                            "AI": b"\x00", "VR": _b(0x1014, 2), "AP": b"\x01", "CE": b"\x01", "NJ": b"\xFF", "SC": b"\xFF\xFF", "MY": b"\x00\x00"}
        self.coordenador = {**_fabrica(XB3, "0013A20041C00D00", 0, "", 0), "AV": b"\x00", "M0": _b(0, 2), "M1": _b(0, 2), "PD": _b(0xFFFF, 2), "HV": _b(0x4244, 2), **self.coordenador}
        self.fila = {}
        self._cv = threading.Condition()
        self._leitor = xb.FrameReader()

    def _emite(self, payload: bytes) -> None:
        with self._cv:
            self._out += xb.build_frame(payload)
            self._cv.notify()

    def read(self, n: int) -> bytes:
        with self._cv:
            if not self._out:
                self._cv.wait(0.05)
            out = bytes(self._out[:n])
            del self._out[:n]
            return out

    def write(self, data: bytes) -> None:
        for fr in self._leitor.feed(data):
            if self.atraso:
                time.sleep(self.atraso)
            d = fr.data
            if fr.type == xb.AT_COMMAND and d[1:3] == b"ND":
                for n in self.nos.values():
                    self._emite(bytes([xb.AT_RESPONSE, d[0]]) + b"ND\x00" + _b(n.nwk, 2) + bytes.fromhex(n.ieee)
                                + n.nome.encode() + b"\x00\x00\x00" + bytes([n.tipo]) + b"\x00\xC1\x05\x10\x1E")
            elif fr.type in (xb.AT_COMMAND, xb.AT_COMMAND_QUEUE):
                cmd = d[1:3].decode()
                st, val = 0, b""
                if cmd == "AC":
                    self.coordenador.update(self.fila)
                    self.fila = {}
                elif cmd in ("WR", "RE", "CB", "FR", "NR", "SI", "IS"):
                    st = 1 if cmd == "IS" else 0
                elif len(d) > 3:
                    (self.fila if fr.type == xb.AT_COMMAND_QUEUE else self.coordenador)[cmd] = d[3:]
                elif cmd in self.coordenador:
                    val = b"" if cmd in ("KY", "NK") else self.coordenador[cmd]
                else:
                    st = 2
                self._emite(bytes([xb.AT_RESPONSE, d[0]]) + d[1:3] + bytes([st]) + val)
            elif fr.type == xb.TRANSMIT_REQUEST:           # confirma e, como um eco, devolve o texto
                no = self.nos.get(d[1:9].hex().upper())
                self._emite(bytes([xb.TRANSMIT_STATUS, d[0]]) + _b(no.nwk if no else 0xFFFD, 2) + b"\x00" + (b"\x00" if no else b"\x24") + b"\x00")
                if no:
                    self._emite(bytes([xb.RECEIVE_PACKET]) + bytes.fromhex(no.ieee) + _b(no.nwk, 2) + b"\x01" + d[13:])
            elif fr.type == xb.REMOTE_AT_COMMAND:
                no = self.nos.get(d[1:9].hex().upper())
                if no is None or no.mudo:
                    st, val, nwk = 4, b"", 0xFFFE
                else:
                    st, val = no.comando(d[12:14].decode(), d[14:], bool(d[11] & 2))
                    nwk = no.nwk
                self._emite(bytes([xb.REMOTE_AT_RESPONSE, d[0]]) + d[1:9] + _b(nwk, 2) + d[12:14] + bytes([st]) + val)

    def envia_amostra(self, no: NoSimulado) -> None:
        a = no.amostra()
        if a:
            self._emite(bytes([xb.IO_SAMPLE]) + bytes.fromhex(no.ieee) + _b(no.nwk, 2) + b"\x01" + a)

    def botao(self, no: NoSimulado, cmd: str, apertar: bool) -> None:
        (no.pressionado.add if apertar else no.pressionado.discard)(cmd)
        if no.val("IC") & (1 << beesp.PINOS[cmd]["ic"]) and no.val(cmd) == 3:
            self.envia_amostra(no)

    def close(self) -> None:
        pass


class XBeeUsbSimulado:
    """Módulo em um adaptador USB: só entende quem fala na velocidade e no modo dele. abrir() devolve a serial."""

    def __init__(self, no: NoSimulado, baud: int = 9600, ap: int = 0):
        self.no, self.escritas = no, []
        no.r.update({"BD": _b({9600: 3, 57600: 6, 115200: 7}[baud], 4), "AP": bytes([ap])})
        self.em_comando = False

    def baud(self) -> int:
        from .usb import BD
        return BD[self.no.val("BD")]

    def abrir(self, baud: int) -> "SerialUsbSimulada":
        return SerialUsbSimulada(self, baud)

    def desliga_e_liga(self) -> None:
        self.no.r.update(self.no.gravado)
        self.em_comando = False


class SerialUsbSimulada:
    def __init__(self, modulo: XBeeUsbSimulado, baud: int):
        self.m, self.velocidade = modulo, baud
        self._out, self._linha, self._cv = bytearray(), b"", threading.Condition()
        self._leitor = xb.FrameReader()
        self._ultima = time.monotonic()

    def _emite(self, dados: bytes) -> None:
        with self._cv:
            self._out += dados
            self._cv.notify()

    def read(self, n: int = 1) -> bytes:
        with self._cv:
            if not self._out:
                self._cv.wait(0.02)
            out = bytes(self._out[:n])
            del self._out[:n]
            return out

    def write(self, dados: bytes) -> None:
        silencio, self._ultima = time.monotonic() - self._ultima, time.monotonic()
        m, no = self.m, self.m.no
        m.escritas.append((self.velocidade, dados))
        if self.velocidade != m.baud():
            return
        if m.em_comando:
            self._linha += dados
            while b"\r" in self._linha and m.em_comando:
                txt, self._linha = self._linha.split(b"\r", 1)
                self._digitado(txt.decode("latin-1"))
        elif no.val("AP") in (1, 2):
            escape = no.val("AP") == 2
            if self._leitor.escaped != escape:
                self._leitor = xb.FrameReader(escape)
            for fr in self._leitor.feed(dados):
                if fr.type in (xb.AT_COMMAND, xb.AT_COMMAND_QUEUE):
                    cmd = fr.data[1:3].decode()
                    st, v = no.comando(cmd, fr.data[3:], fr.type == xb.AT_COMMAND)
                    self._emite(xb.build_frame(bytes([xb.AT_RESPONSE, fr.data[0]]) + fr.data[1:3] + bytes([st]) + v, escape))
        elif dados == b"+++" and silencio >= 1:
            m.em_comando = True
            self._emite(b"OK\r")

    def _digitado(self, txt: str) -> None:
        from . import comandos_at as at
        cmd, p = txt[2:4].upper(), txt[4:]
        if cmd == "CN":
            self.m.em_comando = False
            self._emite(b"OK\r")
            self.m.no.comando("AC", b"", True)
            return
        d = at.CATALOGO.get(cmd, {})
        texto = d.get("tipo") == at.TEXTO
        param = b"" if not p else p.encode() if texto else bytes.fromhex(p.zfill(2 * d.get("bytes", 1)))
        self._emite(b"" if cmd != "AC" else b"OK\r")
        st, v = self.m.no.comando(cmd, param, False)
        if cmd == "AC":
            return
        r = "ERROR" if st else "OK" if param or d.get("tipo") in (at.ACAO, at.CHAVE) else v.decode() if texto else v.hex().upper().lstrip("0") or "0"
        self._emite(r.encode() + b"\r")

    def close(self) -> None:
        pass


def criar_gateway():
    """Gateway de demonstração: dados numa pasta temporária, nada sai para a internet."""
    from .link import XBeeLink
    from .service import Gateway
    from .sirineo import Outbox

    tmp = tempfile.mkdtemp(prefix="gongomesh-demo-")
    C.CONFIG_PATH, C.DEVICES_PATH, C.DATA_DIR = (os.path.join(tmp, x) for x in ("cfg.json", "dev.json", ""))
    C.save_config({**C.DEFAULT_CONFIG, "serial_port": "simulada"})
    nos = [NoSimulado("0013A20041000001", 0x1A2B, "BEESPMF1", XB3, 1),
           NoSimulado("0013A20040000002", 0x574A, "BEESPMF2", S2, 2),
           NoSimulado("0013A20040000003", 0x3C10, "SAMBA1", PRO_S2, 1)]
    serial = SerialSimulada(nos, atraso=0.03)
    gw = Gateway(outbox_factory=lambda: Outbox(os.path.join(tmp, "o.db"), lambda: "", lambda: 1,
                                               poster=lambda *a: (200, "demo")))
    gw.link = XBeeLink("simulada", 9600, on_frame=gw.on_frame, on_tx=gw.bridge.on_tx, serial_factory=lambda: serial)
    gw.demo, gw.serial_sim = True, serial
    adaptadores = {"/dev/ttyUSB0": XBeeUsbSimulado(NoSimulado("0013A20041000077", 0xEF85, ""), 9600, 0),
                   "/dev/ttyUSB1": XBeeUsbSimulado(NoSimulado("0013A20040000088", 0xFFFE, "SENSOR8", S2), 115200, 2)}
    # como um XBee 3 de fábrica que já entrou na rede: sem nome e em modo transparente
    adaptadores["/dev/ttyUSB0"].no.r.update({"NI": b"", "HV": _b(0x414A, 2), "VR": _b(0x100B, 2), "CH": b"\x16", "MY": _b(0xEF85, 2)})
    gw.usb.abrir = lambda porta, baud: adaptadores[porta].abrir(baud) if porta in adaptadores else serial
    normal = gw.link.start

    def abre():                                       # a conexão do gateway também pode ir para um adaptador
        p, b = gw.link.port, gw.link.baud
        gw.link._factory = lambda: adaptadores[p].abrir(b) if p in adaptadores else serial
        normal()
    gw.link.start = abre
    gw.usb.varrer = lambda: [{"porta": p, "nome": "Adaptador USB simulado", "serie": f"DEMO000{i}", "entrada": f"1-1.{i}"} for i, p in enumerate(adaptadores, 1)]

    def vida():
        prox = {}
        while True:
            time.sleep(0.1)
            agora = time.time()
            for n in nos:
                if gw.bridge.samba.tem(n.ieee) or n.nome == "SAMBA1":
                    continue
                ir = n.val("IR") / 1000
                if ir and agora >= prox.get(n.ieee, 0):
                    prox[n.ieee] = agora + ir
                    serial.envia_amostra(n)
                if random.random() < 0.03:       # alguém aperta ou solta um botão
                    c = random.choice(beesp.DIGITAIS)
                    serial.botao(n, c, c not in n.pressionado)

    threading.Thread(target=vida, name="demo", daemon=True).start()
    return gw
