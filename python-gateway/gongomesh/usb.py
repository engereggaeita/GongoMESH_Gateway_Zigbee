"""XBee em adaptador USB (TIBEE e parecidos), ligado ao Raspberry ao lado do coordenador.

Serve para a primeira configuração de um módulo. A serial do coordenador nunca é tocada aqui, e nada muda
no módulo sem um pedido da tela: a busca só pergunta. Um módulo fora do modo API é configurado pelo modo de
comando (+++), sem precisar trocar o modo dele.
"""
import os
import re
import threading
import time
from typing import Callable, Dict, List, Optional

from . import xbee_api as xb
from .beesp import ErroNo
from .comandos_at import ACAO, CATALOGO, TEXTO
from .link import XBeeLink

PREFIXO = "usb:"
# as velocidades mais comuns primeiro
BAUDS = (9600, 115200, 57600, 38400, 19200, 230400, 4800, 2400, 1200, 460800, 921600)
BD = {0: 1200, 1: 2400, 2: 4800, 3: 9600, 4: 19200, 5: 38400, 6: 57600, 7: 115200, 8: 230400, 9: 460800, 10: 921600}
API, API_ESCAPE, COMANDO = "api", "api2", "comando"
NOME_MODO = {API: "modo API", API_ESCAPE: "modo API com escape", COMANDO: "modo transparente"}
GUARDA = 1.1                      # silêncio exigido antes do +++ (GT de fábrica: 1 s)


def abrir_serial(porta: str, baud: int):
    import serial  # import tardio: testes não exigem pyserial
    return serial.Serial(porta, baud, timeout=0.1)


def varrer() -> List[dict]:
    """Adaptadores USB seriais ligados agora (ttyUSB e ttyACM), em qualquer entrada."""
    try:
        from serial.tools import list_ports
    except ImportError:
        return []
    achados = []
    for p in list_ports.comports():
        if p.vid is None:
            continue
        nome = " ".join(x for x in (p.manufacturer, p.product) if x) or (p.description if p.description != "n/a" else "")
        achados.append({"porta": p.device, "nome": nome or f"Adaptador {p.vid:04X}:{p.pid:04X}", "serie": p.serial_number or "",
                        "entrada": (p.location or "").split(":")[0]})
    return sorted(achados, key=lambda a: a["porta"])


FICHA = ("NI", "SH", "SL", "HV", "VR", "AP", "BD", "ID", "OP", "CH", "AI", "MY", "CE", "JV", "SM")


def resumo(v: Dict[str, bytes]) -> dict:
    """Leitura do módulo em linguagem clara: situação em uma frase e ficha [comando, nome, valor, hexadecimal]."""
    n = {c: int.from_bytes(x, "big") for c, x in v.items() if x and c != "NI"}
    nome = v.get("NI", b"").decode("ascii", "replace").strip()
    ieee = "".join(v[c].hex().upper().zfill(8) for c in ("SH", "SL"))
    modelo = "XBee 3" if v.get("HV", b"")[:1] in (b"\x41", b"\x42", b"\x43") else "XBee anterior ao 3"

    def opcao(c):
        return CATALOGO[c]["opcoes"].get(n[c], f"Valor {n[c]:X}")
    papel = "coordenador" if n.get("CE") == 1 else "end device" if n.get("SM") else "roteador"
    na_rede = n.get("AI") == 0
    if na_rede:
        situacao = f"Na rede {n.get('OP', 0):X}, como {papel}"
    else:
        situacao = "Fora da rede" + (f": {opcao('AI')[0].lower()}{opcao('AI')[1:]}" if "AI" in n else "")
    ficha = [["NI", "Nome", nome or "Sem nome", ""], ["HV", "Modelo", modelo, f"{n['HV']:X}" if "HV" in n else ""], ["SH", "Endereço 64 bits", ieee, ""]]
    ficha += [[c, rotulo, texto(n[c]), f"{n[c]:X}" if c == "CH" else ""] for c, rotulo, texto in (
        ("ID", "PAN ID configurado", lambda x: f"{x:X}" if x else "Qualquer rede"),
        ("OP", "PAN ID em uso", lambda x: f"{x:X}" if na_rede else "Nenhum"),
        ("CH", "Canal", lambda x: str(x) if x else "Nenhum"),
        ("MY", "Endereço de 16 bits", lambda x: f"{x:04X}" if x != 0xFFFE else "Nenhum"),
        ("AP", "Modo da serial", lambda x: opcao("AP")),
        ("BD", "Baud rate", lambda x: str(BD.get(x, x))),
        ("SM", "Sono", lambda x: opcao("SM")),
        ("JV", "Confere o coordenador ao entrar", lambda x: "Sim" if x else "Não"),
        ("VR", "Firmware", lambda x: f"{x:04X}"),
    ) if c in n]
    return {"ieee": ieee, "nome": nome, "modelo": modelo, "firmware": f"{n.get('VR', 0):04X}", "na_rede": na_rede, "pan": f"{n.get('OP', 0):X}",
            "situacao": situacao, "ficha": ficha}


class LinkComando:
    """Mesma pergunta e resposta do XBeeLink.at(), só que digitando AT no modo de comando."""

    def __init__(self, porta: str, baud: int, abrir: Callable):
        self.port, self.baud, self._abrir = porta, baud, abrir
        self._ser = None
        self._trava = threading.Lock()
        self._dentro = False
        self._ultimo = 0.0
        self._ct = 10.0            # segundos até o módulo sair sozinho do modo de comando (CT)
        self.last_error = ""

    @property
    def connected(self) -> bool:
        return self._ser is not None

    def start(self) -> None:
        self._ser = self._abrir(self.port, self.baud)

    def stop(self) -> None:
        with self._trava:
            if self._ser and self._dentro:
                try:
                    self._linha("ATCN", 0.3)
                except Exception:
                    pass
            self._fecha()

    def _fecha(self) -> None:
        self._dentro = False
        if self._ser:
            try:
                self._ser.close()
            except Exception:
                pass
        self._ser = None

    def _le(self, espera: float) -> Optional[str]:
        buf, fim = b"", time.monotonic() + espera
        while time.monotonic() < fim:
            buf += self._ser.read(1)
            if buf.endswith(b"\r"):
                return buf[:-1].decode("latin-1").lstrip("\n")
        return None

    def _linha(self, txt: str, espera: float) -> Optional[str]:
        self._ser.write(txt.encode("latin-1") + b"\r")
        r = self._le(espera)
        if r is not None:
            self._ultimo = time.monotonic()
        return r

    def _entra(self) -> bool:
        parado = time.monotonic() - self._ultimo
        if self._dentro:
            if parado < self._ct * 0.6:
                return True
            time.sleep(max(0.0, self._ct + 0.5 - parado))     # perto do limite não dá para saber: espera ele sair
        self._dentro = False
        fim = time.monotonic() + GUARDA
        while time.monotonic() < fim:                         # silêncio nosso; descarta o que chegar
            self._ser.read(256)
        self._ser.write(b"+++")
        r = self._le(GUARDA + 1.0)
        if r is None or not r.endswith("OK"):                 # dados que chegavam do rádio podem vir colados antes
            return False
        self._dentro, self._ultimo = True, time.monotonic()
        ct = self._linha("ATCT", 1.0)
        if ct and re.fullmatch(r"[0-9A-Fa-f]+", ct):
            self._ct = int(ct, 16) / 10
        return True

    def at(self, cmd: str, param: bytes = b"", timeout: float = 2.0, fila: bool = False, **_) -> List[xb.AtResponse]:
        """`fila` não muda nada aqui: no modo de comando os valores sempre esperam o AC."""
        if cmd == "IS":
            raise ErroNo("Ler os pinos por aqui só funciona com o XBee em modo API.")
        d = CATALOGO.get(cmd, {})
        with self._trava:
            if not self._ser:
                raise ConnectionError("O XBee da USB foi desconectado.")
            try:
                if not self._entra():
                    return []
                p = param.decode("latin-1") if d.get("tipo") == TEXTO else (param.hex().upper().lstrip("0") or "0") if param else ""
                r = self._linha("AT" + cmd + p, timeout)
            except ErroNo:
                raise
            except Exception as e:                            # o adaptador saiu da USB
                self.last_error = str(e)
                self._fecha()
                raise ConnectionError("O XBee da USB foi desconectado.") from None
            if r is None:
                self._dentro = False
                return []
            if cmd == "CN" or cmd in ("FR", "RE", "R1"):
                self._dentro = cmd in ("RE", "R1")
            acao = bool(param) or cmd in ("AC", "CN") or d.get("tipo") == ACAO
            if r == "ERROR":
                return [xb.AtResponse(1, cmd, 1 if d.get("tipo") == ACAO else 3 if param else 2, b"")]
            if acao or r == "OK":
                return [xb.AtResponse(1, cmd, 0, b"")]
            if d.get("tipo") == TEXTO:
                return [xb.AtResponse(1, cmd, 0, r.encode("latin-1"))]
            h = re.sub(r"\s", "", r)
            if not re.fullmatch(r"[0-9A-Fa-f]+", h):
                return []
            return [xb.AtResponse(1, cmd, 0, bytes.fromhex(h.zfill(len(h) + len(h) % 2)))]

    def responde(self) -> bool:
        try:
            return bool(self.at("AP", timeout=1.5))
        except Exception:
            return False


def perguntar_api(ser, espera: float = 0.6) -> Optional[int]:
    """Pergunta o AP por frame. O pedido não tem byte que precise de escape: serve para AP = 1 e AP = 2."""
    ser.write(xb.at_command("AP", b"", 1))
    leitor, fim = xb.FrameReader(), time.monotonic() + espera
    while time.monotonic() < fim:
        for fr in leitor.feed(ser.read(64)):
            r = xb.parse_at_response(fr)
            if r and r.command.upper() == "AP":
                return r.value[-1] if r.ok and r.value else 1   # módulo antigo pode não ter o comando AP
    return None


class XBeesUsb:
    def __init__(self, gw, abrir: Callable = abrir_serial, varredura: Callable[[], List[dict]] = varrer):
        self.gw, self.abrir, self.varrer = gw, abrir, varredura
        self.abertos: Dict[str, dict] = {}                 # "usb:<ieee>" -> {porta, link, baud, modo, xbee, trava}
        self.estado: Dict[str, dict] = {}                  # porta -> {fase, texto}
        self.cts: Dict[str, bool] = {}                     # porta -> o módulo sinaliza que pode receber (pista de que está ligado)
        self._trava = threading.Lock()

    # ---------- portas ----------
    def eh_adaptador(self, porta: str) -> bool:
        real = os.path.realpath(porta)
        return any(os.path.realpath(a["porta"]) == real for a in self.varrer())

    def _do_coordenador(self, porta: str) -> bool:
        """Só conta se alguém respondeu nela: um adaptador mudo salvo como coordenador pode ser procurado."""
        return bool(self.gw.xbee or self.gw.link.frames_rx) and self._salva(porta)

    def _salva(self, porta: str) -> bool:
        return os.path.realpath(porta) == os.path.realpath(self.gw.cfg["serial_port"])

    def lista(self) -> List[dict]:
        achadas = self.varrer()
        presentes = {a["porta"] for a in achadas}
        with self._trava:
            for no, x in list(self.abertos.items()):
                if x["porta"] not in presentes or (not x["link"].connected and x["link"].last_error):
                    self._fecha(no)
            for p in [p for p in self.estado if p not in presentes]:
                if self.estado[p]["fase"] != "testando":
                    del self.estado[p]
            donos = {x["porta"]: {"no": no, "baud": x["baud"], "modo": NOME_MODO[x["modo"]], **x["xbee"]} for no, x in self.abertos.items()}
            return [{**a, "coordenador": self._do_coordenador(a["porta"]), "xbee": donos.get(a["porta"]),
                     **self.estado.get(a["porta"], {"fase": "novo", "texto": ""})} for a in achadas]

    def _fecha(self, no: str) -> None:
        x = self.abertos.pop(no, None)
        if x:
            x["link"].stop()

    def soltar(self, porta: str) -> None:
        """Libera a porta, para outro programa ou para o gateway."""
        real = os.path.realpath(porta)
        with self._trava:
            for no in [n for n, x in self.abertos.items() if os.path.realpath(x["porta"]) == real]:
                self._fecha(no)
            self.estado = {p: e for p, e in self.estado.items() if os.path.realpath(p) != real or e["fase"] == "testando"}

    def ocupada(self, porta: str) -> bool:
        real = os.path.realpath(porta)
        return any(os.path.realpath(p) == real and e["fase"] == "testando" for p, e in list(self.estado.items()))

    def parar(self) -> None:
        with self._trava:
            for no in list(self.abertos):
                self._fecha(no)

    # ---------- busca ----------
    def testar(self, porta: str) -> None:
        if porta not in {a["porta"] for a in self.varrer()}:
            raise ErroNo("Este adaptador não está mais na USB.")
        if self._do_coordenador(porta):
            raise ErroNo("Este adaptador é o coordenador do gateway. Para usar outro, troque a porta na janela de conexão.")
        if self.ocupada(porta):
            raise ErroNo("Este adaptador já está sendo testado.")
        self.soltar(porta)
        self._fase(porta, "testando", "Começando…")
        threading.Thread(target=self._testa, args=(porta,), name="usb-teste", daemon=True).start()

    def _fase(self, porta: str, fase: str, texto: str = "") -> None:
        self.estado[porta] = {"fase": fase, "texto": texto}

    def _testa(self, porta: str) -> None:
        try:
            if self._salva(porta):
                self._fase(porta, "testando", "Voltando o coordenador para a placa…")
                self.gw.liberar_usb(porta)
            achado = self.procurar(porta)
            if achado:
                self._liga(porta, *achado)
                return
            sinal = ("O adaptador recebe o sinal CTS, sinal de que há um módulo ligado. Ele pode estar dormindo ou em uma velocidade fora do comum."
                     if self.cts.get(porta) else "O adaptador também não recebe o sinal CTS do módulo. Confira o encaixe, a posição do XBee e o LED de energia.")
            self._fase(porta, "mudo", "Nenhuma resposta em nenhuma velocidade, nem em modo API nem em modo transparente. " + sinal)
            self.gw.event(f"XBee na USB ({porta}): nenhuma resposta.", "warn")
        except Exception as e:
            self._fase(porta, "erro", f"Não consegui usar {porta}: {e}")

    def procurar(self, porta: str):
        """Devolve (baud, modo) sem mudar nada no módulo; None se ele não respondeu."""
        for i, baud in enumerate(BAUDS, 1):
            self._fase(porta, "testando", f"Testando {baud} bps ({i} de {len(BAUDS)})")
            try:
                ser = self.abrir(porta, baud)
            except Exception:
                if i == 1:
                    raise
                continue                                    # o adaptador não chega a esta velocidade
            try:
                ap = perguntar_api(ser)
                self.cts[porta] = bool(getattr(ser, "cts", False))
            finally:
                ser.close()
            if ap is not None:
                return baud, API_ESCAPE if ap == 2 else API
            link = LinkComando(porta, baud, self.abrir)
            link.start()
            try:
                if link.responde():
                    return baud, COMANDO
            finally:
                link.stop()
        return None

    def velocidade_api(self, porta: str, primeira: int) -> Optional[int]:
        """Velocidade em que um módulo em modo API responde nesta porta; None se nenhuma."""
        for baud in dict.fromkeys((primeira, *BAUDS)):
            try:
                ser = self.abrir(porta, baud)
            except Exception:
                continue
            try:
                if perguntar_api(ser) is not None:
                    return baud
            except Exception:
                return None
            finally:
                ser.close()
        return None

    def _novo_link(self, porta: str, baud: int, modo: str):
        if modo == COMANDO:
            return LinkComando(porta, baud, self.abrir)
        return XBeeLink(porta, baud, modo == API_ESCAPE, serial_factory=lambda: self.abrir(porta, baud))

    def _espera(self, link, segundos: float = 6.0) -> bool:
        fim = time.monotonic() + segundos
        while time.monotonic() < fim:
            if link.connected and link.responde():
                return True
            time.sleep(0.1)
        return False

    def _identifica(self, link) -> dict:
        v = {}
        for c in FICHA:
            r = link.at(c)
            if r and r[0].ok:
                v[c] = r[0].value
        if not v.get("SH") or not v.get("SL"):
            raise ErroNo("o XBee respondeu, mas não informou o endereço. Teste de novo")
        return resumo(v)

    def _liga(self, porta: str, baud: int, modo: str) -> str:
        link = self._novo_link(porta, baud, modo)
        try:
            link.start()
            if not self._espera(link):
                raise ErroNo("o XBee parou de responder. Teste de novo")
            q = self._identifica(link)
            self.gw.bridge.nomear(q["ieee"], q["nome"])
        except Exception:
            link.stop()
            raise
        no = PREFIXO + q["ieee"].lower()
        with self._trava:
            self._fecha(no)
            self.abertos[no] = {"porta": porta, "link": link, "baud": baud, "modo": modo, "xbee": q, "trava": threading.Lock()}
            self._fase(porta, "pronto", f"Respondeu a {baud} bps, em {NOME_MODO[modo]}.")
        self.gw.event(f"XBee {q['nome'] or q['ieee']} encontrado na USB ({porta}), {baud} bps, {NOME_MODO[modo]}.")
        return no

    # ---------- uso pelo Configurar XBee ----------
    def aberto(self, no: str) -> dict:
        x = self.abertos.get(no)
        if not x:
            raise ErroNo("Este XBee não está mais na USB. Escolha outro na lista ou teste o adaptador de novo.")
        return x

    def reler(self, no: str) -> None:
        """Atualiza a ficha. Quem chama segura a trava do módulo."""
        x = self.aberto(no)
        x["xbee"] = self._identifica(x["link"])

    def ler_ficha(self, no: str) -> None:
        trava = self.aberto(no)["trava"]
        if not trava.acquire(timeout=2):
            raise ErroNo("O XBee está sendo lido ou gravado. Aguarde terminar.")
        try:
            self.reler(no)
        finally:
            trava.release()

    def religar(self, no: str, bd: Optional[int], ap: Optional[int]) -> bool:
        """Depois de aplicar BD ou AP: volta a falar com o módulo do jeito novo, na mesma porta."""
        x = self.aberto(no)
        baud = x["baud"] if bd is None else BD.get(bd, bd)
        modo = x["modo"] if ap is None else {1: API, 2: API_ESCAPE}.get(ap, COMANDO)
        x["link"].stop()
        time.sleep(0.3)
        link = self._novo_link(x["porta"], baud, modo)
        try:
            link.start()
        except Exception:
            return False
        if not self._espera(link):
            link.stop()
            return False
        x.update(link=link, baud=baud, modo=modo)
        self._fase(x["porta"], "pronto", f"Respondeu a {baud} bps, em {NOME_MODO[modo]}.")
        return True

    def conferir(self, no: str) -> bool:
        """Depois de reiniciar ou restaurar o padrão: se o módulo mudou de velocidade ou de modo, procura de novo."""
        x = self.aberto(no)
        if self._espera(x["link"]):
            return True
        self.testar(x["porta"])
        return False
