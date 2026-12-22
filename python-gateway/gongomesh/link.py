"""Enlace serial com o coordenador XBee (modo API) — thread de leitura + comandos AT síncronos."""
import logging
import threading
import time
from typing import Callable, Dict, List, Optional

from . import xbee_api as xb

log = logging.getLogger("gongomesh.link")

STALE_S = 1.0  # serial parada por esse tempo no meio de um frame = frame falso ou cortado


class XBeeLink:
    def __init__(self, port: str, baud: int, escaped: bool = False,
                 on_frame: Optional[Callable[[xb.Frame], None]] = None, serial_factory=None,
                 on_tx: Optional[Callable[[bytes], None]] = None):
        self.port, self.baud, self.escaped = port, baud, escaped
        self.on_frame = on_frame
        self.on_tx = on_tx
        self._factory = serial_factory
        self._ser = None
        self._reader = xb.FrameReader(escaped)
        self._thread: Optional[threading.Thread] = None
        self._stop = threading.Event()
        self._write_lock = threading.Lock()
        self._fid = 0
        self._pending: Dict[object, dict] = {}      # id (AT local) ou ("r", id) (AT remoto)
        self._pending_lock = threading.Lock()
        self.connected = False
        self.last_error = ""
        self.last_frame_ts = 0.0
        self.frames_rx = 0

    # ---------- ciclo de vida ----------
    def start(self) -> None:
        self._stop.clear()
        self._thread = threading.Thread(target=self._run, name="xbee-link", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        if self._thread:
            self._thread.join(timeout=3)
        self._close()

    def reabrir(self, port: str, baud: int, espera: float = 3.0) -> bool:
        """Troca de porta ou velocidade sem reiniciar o serviço. Devolve True se a porta abriu."""
        self.stop()
        self.port, self.baud = port, baud
        self.last_error, self.frames_rx, self.last_frame_ts = "", 0, 0.0
        self.start()
        fim = time.monotonic() + espera
        while not self.connected and not self.last_error and time.monotonic() < fim:
            time.sleep(0.02)
        return self.connected

    def responde(self) -> bool:
        """Pergunta algo ao XBee: porta aberta não garante que ele esteja lá, nem na mesma velocidade."""
        try:
            return bool(self.at("AP", timeout=1.5))
        except Exception:
            return False

    def _open(self) -> None:
        if self._factory:
            self._ser = self._factory()
        else:
            import serial  # import tardio: testes não exigem pyserial
            self._ser = serial.Serial(self.port, self.baud, timeout=0.2)
        self.connected = True
        self.last_error = ""
        self._reader = xb.FrameReader(self.escaped)
        log.info("Serial aberta: %s @ %s bps (API%s)", self.port, self.baud, "2" if self.escaped else "1")

    def _close(self) -> None:
        self.connected = False
        if self._ser:
            try:
                self._ser.close()
            except Exception:
                pass
        self._ser = None

    def _run(self) -> None:
        backoff = 1.0
        last_rx = time.monotonic()
        while not self._stop.is_set():
            try:
                if not self._ser:
                    self._open()
                    backoff = 1.0
                chunk = self._ser.read(256)
                if chunk:
                    last_rx = time.monotonic()
                    for fr in self._reader.feed(chunk):
                        self._dispatch(fr)
                elif self._reader.partial and time.monotonic() - last_rx > STALE_S:
                    for fr in self._reader.flush_stale():
                        self._dispatch(fr)
            except Exception as e:  # porta sumiu, erro de leitura etc.
                self.last_error = str(e)
                log.warning("Erro serial: %s (nova tentativa em %.0fs)", e, backoff)
                self._close()
                self._stop.wait(backoff)
                backoff = min(backoff * 2, 30.0)

    def _dispatch(self, fr: xb.Frame) -> None:
        self.frames_rx += 1
        self.last_frame_ts = time.time()
        resp = xb.parse_at_response(fr)
        key = resp.frame_id if resp else None
        if resp is None:
            resp = xb.parse_remote_at_response(fr)
            key = ("r", resp.frame_id) if resp else None
        if resp:
            with self._pending_lock:
                slot = self._pending.get(key)
                # comando diferente = resposta a um frame do console que usou o mesmo número
                if slot is not None and slot["cmd"].upper() == resp.command.upper():
                    slot["responses"].append(resp)
                    slot["event"].set()
                    cb = slot.get("cb")
                else:
                    cb = None
            if cb:
                try:
                    cb(resp)
                except Exception:
                    log.exception("Falha no callback de resposta AT")
        if self.on_frame:
            try:
                self.on_frame(fr)
            except Exception:
                log.exception("Falha no tratamento do frame %s", fr.hex())

    # ---------- comandos AT ----------
    def _next_id(self) -> int:
        with self._pending_lock:
            self._fid = self._fid % 255 + 1
            return self._fid

    def at(self, cmd: str, param: bytes = b"", timeout: float = 2.0, collect: float = 0.0,
           on_response: Optional[Callable[[xb.AtResponse], None]] = None, fila: bool = False) -> List[xb.AtResponse]:
        """Envia um comando AT e aguarda resposta(s). `collect` > 0 aguarda mais tempo (ex.: ND)."""
        if not self._ser:
            raise ConnectionError("Serial não conectada.")
        fid = self._next_id()
        slot = {"event": threading.Event(), "cmd": cmd, "responses": [], "cb": on_response}
        with self._pending_lock:
            self._pending[fid] = slot
        try:
            self._write(xb.at_command(cmd, param, fid, self.escaped, fila))
            slot["event"].wait(timeout)
            if collect:
                time.sleep(collect)
            return list(slot["responses"])
        finally:
            with self._pending_lock:
                self._pending.pop(fid, None)

    def _write(self, data: bytes) -> None:
        if not self._ser:
            raise ConnectionError("Serial não conectada.")
        with self._write_lock:
            self._ser.write(data)
        if self.on_tx:
            try:
                self.on_tx(data)
            except Exception:
                log.exception("Falha no hook de TX")

    def enviar(self, payload: bytes) -> None:
        """Envia um frame já montado (sem 7E, tamanho e checksum), sem esperar resposta."""
        self._write(xb.build_frame(payload, self.escaped))

    def remote_at(self, dest64: str, cmd: str, param: bytes = b"") -> None:
        """Envia AT remoto (sem aguardar resposta; ela chega como frame 0x97)."""
        self._write(xb.remote_at_command(dest64, cmd, param, self._next_id(), escaped=self.escaped))

    def remote_at_wait(self, dest64: str, cmd: str, param: bytes = b"", apply: bool = True,
                       timeout: float = 5.0) -> Optional[xb.RemoteAtResponse]:
        """Envia AT remoto e aguarda a resposta (0x97) do nó. None = não respondeu a tempo."""
        fid = self._next_id()
        slot = {"event": threading.Event(), "cmd": cmd, "responses": []}
        with self._pending_lock:
            self._pending[("r", fid)] = slot
        try:
            self._write(xb.remote_at_command(dest64, cmd, param, fid, apply=apply, escaped=self.escaped))
            slot["event"].wait(timeout)
            return slot["responses"][0] if slot["responses"] else None
        finally:
            with self._pending_lock:
                self._pending.pop(("r", fid), None)

    def at_value(self, cmd: str, param: bytes = b"") -> Optional[bytes]:
        r = self.at(cmd, param)
        return r[0].value if r and r[0].ok else None

    # ---------- utilidades de alto nível ----------
    def info(self) -> dict:
        def hexv(c):
            v = self.at_value(c)
            return v.hex().upper() if v is not None else None

        def text(c):
            v = self.at_value(c)
            return v.decode(errors="replace") if v is not None else None

        sh, sl = hexv("SH"), hexv("SL")
        return {
            "ieee": (sh or "") + (sl or "") or None,
            "nome": text("NI"),
            "pan_id": hexv("ID"),
            "canal": hexv("CH"),
            "associacao": hexv("AI"),
            "firmware": hexv("VR"),
            "api_mode": hexv("AP"),
            "coordenador": hexv("CE"),
            "join_time": hexv("NJ"),
            "scan_channels": hexv("SC"),
            "my": hexv("MY"),
        }

    def discover_nodes(self, wait: Optional[float] = None, on_node: Optional[Callable[[dict], None]] = None) -> List[dict]:
        """ND via API: coleta as respostas durante `wait` s (sem ele, o NT do módulo mais 2 s de folga); `on_node` é chamado assim que cada nó responde."""
        nodes: List[dict] = []
        if wait is None:
            nt = self.at_value("NT")
            wait = max(8.0, int.from_bytes(nt, "big") / 10 + 2) if nt else 8.0

        def to_dict(r):
            n = xb.parse_nd_response(r)
            if not n:
                return None
            return {"ieee": n.ieee, "nwk": f"{n.nwk:04X}", "nome": n.name,
                    "parent": n.parent, "device_type": n.device_type}

        def cb(r):
            d = to_dict(r)
            if d and on_node:
                on_node(d)

        for r in self.at("ND", timeout=0.1, collect=wait, on_response=cb):
            d = to_dict(r)
            if d:
                nodes.append(d)
        return nodes
