"""Frames API do XBee 3 Zigbee: construção, leitura em stream e decodificação.

Suporta AP=1 (sem escape) e AP=2 (com escape 0x7D). Sem dependências externas.
"""
from dataclasses import dataclass, field
from typing import List, Optional

START = 0x7E
ESCAPE = 0x7D
XON = 0x11
XOFF = 0x13
NEEDS_ESCAPE = (START, ESCAPE, XON, XOFF)
MAX_FRAME_LEN = 512  # folga sobre o maior frame real; acima disso é ruído na serial

# Tipos de frame
AT_COMMAND = 0x08
AT_COMMAND_QUEUE = 0x09
TRANSMIT_REQUEST = 0x10
AT_RESPONSE = 0x88
MODEM_STATUS = 0x8A
TRANSMIT_STATUS = 0x8B
RECEIVE_PACKET = 0x90
IO_SAMPLE = 0x92
NODE_IDENT = 0x95
REMOTE_AT_RESPONSE = 0x97


def checksum(payload: bytes) -> int:
    return (0xFF - (sum(payload) & 0xFF)) & 0xFF


def _escape(data: bytes) -> bytes:
    out = bytearray()
    for b in data:
        if b in NEEDS_ESCAPE:
            out += bytes([ESCAPE, b ^ 0x20])
        else:
            out.append(b)
    return bytes(out)


def build_frame(payload: bytes, escaped: bool = False) -> bytes:
    """Monta um frame completo (0x7E + length + payload + checksum)."""
    body = len(payload).to_bytes(2, "big") + payload + bytes([checksum(payload)])
    if escaped:
        body = _escape(body)
    return bytes([START]) + body


def at_command(cmd: str, param: bytes = b"", frame_id: int = 1, escaped: bool = False, fila: bool = False) -> bytes:
    """Frame 0x08 (vale na hora) ou, com `fila`, 0x09 (só vale depois do AC)."""
    if len(cmd) != 2:
        raise ValueError("Comando AT deve ter 2 caracteres (ex.: 'NI').")
    return build_frame(bytes([AT_COMMAND_QUEUE if fila else AT_COMMAND, frame_id]) + cmd.upper().encode() + param, escaped)


REMOTE_AT_COMMAND = 0x17


def remote_at_command(dest64: str, cmd: str, param: bytes = b"", frame_id: int = 1,
                      dest16: int = 0xFFFE, apply: bool = True, escaped: bool = False) -> bytes:
    """Frame 0x17 (Remote AT Command Request) — usado para ligar/desligar pinos de um nó remoto."""
    if len(cmd) != 2:
        raise ValueError("Comando AT deve ter 2 caracteres.")
    addr = bytes.fromhex(dest64.replace("0x", "").zfill(16))
    if len(addr) != 8:
        raise ValueError("Endereço de 64 bits inválido.")
    opts = 0x02 if apply else 0x00  # 0x02 = aplicar mudanças imediatamente
    payload = (bytes([REMOTE_AT_COMMAND, frame_id]) + addr + dest16.to_bytes(2, "big")
               + bytes([opts]) + cmd.upper().encode() + param)
    return build_frame(payload, escaped)


@dataclass
class Frame:
    type: int
    data: bytes  # payload sem o byte de tipo

    def hex(self) -> str:
        return (bytes([self.type]) + self.data).hex().upper()


class FrameReader:
    """Parser incremental: alimente com bytes, receba frames válidos."""

    def __init__(self, escaped: bool = False):
        self.escaped = escaped
        self._buf = bytearray()
        self.bad_checksums = 0

    def feed(self, chunk: bytes) -> List[Frame]:
        self._buf += chunk
        frames: List[Frame] = []
        while True:
            if START not in self._buf:
                self._buf.clear()
                break
            if self._buf[0] != START:
                del self._buf[: self._buf.index(START)]
            raw = self._try_extract()
            if raw is None:
                break
            payload, ok = raw
            if not ok:
                self.bad_checksums += 1
                continue
            if payload:
                frames.append(Frame(payload[0], bytes(payload[1:])))
        return frames

    def flush_stale(self) -> List[Frame]:
        """Serial parada com um frame pela metade: descarta o 0x7E falso e recupera o que veio depois dele."""
        frames: List[Frame] = []
        while self._buf:
            self.bad_checksums += 1
            del self._buf[:1]
            frames += self.feed(b"")
        return frames

    @property
    def partial(self) -> bool:
        return bool(self._buf)

    def _unescaped_view(self):
        """Retorna (bytes_logicos, bytes_consumidos_por_indice) a partir do buffer."""
        if not self.escaped:
            return bytes(self._buf), list(range(1, len(self._buf) + 1))
        out = bytearray()
        ends = []
        i = 0
        while i < len(self._buf):
            b = self._buf[i]
            if b == ESCAPE:
                if i + 1 >= len(self._buf):
                    break
                out.append(self._buf[i + 1] ^ 0x20)
                i += 2
            else:
                out.append(b)
                i += 1
            ends.append(i)
        return bytes(out), ends

    def _try_extract(self):
        logical, ends = self._unescaped_view()
        if len(logical) < 3:
            return None
        length = int.from_bytes(logical[1:3], "big")
        if length > MAX_FRAME_LEN:
            del self._buf[:1]  # 0x7E falso: não espera bytes que nunca virão
            return b"", False
        total = 3 + length + 1
        if len(logical) < total:
            return None
        payload = logical[3:3 + length]
        ok = checksum(payload) == logical[3 + length]
        consumed = ends[total - 1]
        if ok:
            del self._buf[:consumed]
        else:
            del self._buf[:1]  # descarta o 0x7E e ressincroniza
        return payload, ok


# ---------------- Decodificação ----------------

@dataclass
class AtResponse:
    frame_id: int
    command: str
    status: int
    value: bytes

    @property
    def ok(self) -> bool:
        return self.status == 0


def parse_at_response(f: Frame) -> Optional[AtResponse]:
    if f.type != AT_RESPONSE or len(f.data) < 4:
        return None
    return AtResponse(f.data[0], f.data[1:3].decode(errors="replace"), f.data[3], f.data[4:])


@dataclass
class RemoteAtResponse(AtResponse):
    ieee: str = ""
    nwk: int = 0xFFFE


def parse_remote_at_response(f: Frame) -> Optional[RemoteAtResponse]:
    """Frame 0x97: id(1) IEEE(8) NWK(2) comando(2) status(1) valor."""
    d = f.data
    if f.type != REMOTE_AT_RESPONSE or len(d) < 14:
        return None
    return RemoteAtResponse(d[0], d[11:13].decode(errors="replace"), d[13], d[14:],
                            d[1:9].hex().upper(), int.from_bytes(d[9:11], "big"))


@dataclass
class IoSample:
    ieee: str
    nwk: int
    digital: dict = field(default_factory=dict)  # {"DIO0": 1, ...}
    analog: dict = field(default_factory=dict)   # {"AD1": 512, ...} (contagens ADC 0-1023)


@dataclass
class RxPacket:
    ieee: str
    nwk: int
    data: bytes


def parse_receive_packet(f: Frame) -> Optional[RxPacket]:
    if f.type != RECEIVE_PACKET or len(f.data) < 11:
        return None
    return RxPacket(f.data[0:8].hex().upper(), int.from_bytes(f.data[8:10], "big"), f.data[11:])


def parse_io_sample(f: Frame) -> Optional[IoSample]:
    """Frame 0x92: IO Data Sample Rx Indicator."""
    d = f.data
    if f.type != IO_SAMPLE or len(d) < 16:
        return None
    ieee = d[0:8].hex().upper()
    nwk = int.from_bytes(d[8:10], "big")
    # d[10] = receive options; a partir de d[11] vem o bloco de amostras
    return decode_samples(d[11:], IoSample(ieee, nwk))


def decode_samples(d: bytes, sample: IoSample) -> IoSample:
    """Bloco de amostras (nº, máscara digital, máscara analógica, valores): usado no 0x92 e na resposta do IS."""
    if len(d) < 4:
        return sample
    dig_mask = int.from_bytes(d[1:3], "big")
    ana_mask = d[3]
    pos = 4
    if dig_mask:
        dig_vals = int.from_bytes(d[pos:pos + 2], "big")
        pos += 2
        for bit in range(16):
            if dig_mask & (1 << bit):
                sample.digital[f"DIO{bit}"] = (dig_vals >> bit) & 1
    for bit in range(8):
        if ana_mask & (1 << bit):
            if pos + 2 > len(d):
                break
            name = "SUPPLY" if bit == 7 else f"AD{bit}"
            sample.analog[name] = int.from_bytes(d[pos:pos + 2], "big")
            pos += 2
    return sample


@dataclass
class NodeIdent:
    ieee: str
    nwk: int
    name: str
    parent: int = 0xFFFE
    device_type: int = -1   # 0 coordenador, 1 roteador, 2 end device


def parse_node_ident(f: Frame) -> Optional[NodeIdent]:
    """Frame 0x95: src64(8) src16(2) opções(1) nwk(2) ieee(8) NI(str\\0) parent(2) type(1)..."""
    d = f.data
    if f.type != NODE_IDENT or len(d) < 22:
        return None
    nwk = int.from_bytes(d[11:13], "big")
    ieee = d[13:21].hex().upper()
    raw_name = d[21:].split(b"\x00")[0]
    rest = d[21 + len(raw_name) + 1:]
    parent = int.from_bytes(rest[0:2], "big") if len(rest) >= 2 else 0xFFFE
    dtype = rest[2] if len(rest) >= 3 else -1
    return NodeIdent(ieee, nwk, raw_name.decode(errors="replace"), parent, dtype)


def parse_nd_response(r: AtResponse) -> Optional[NodeIdent]:
    """Resposta do comando ND: NWK(2) IEEE(8) NI(str\\0) parent(2) type(1)..."""
    v = r.value
    if r.command != "ND" or len(v) < 11:
        return None
    nwk = int.from_bytes(v[0:2], "big")
    ieee = v[2:10].hex().upper()
    raw_name = v[10:].split(b"\x00")[0]
    name = raw_name.decode(errors="replace")
    rest = v[10 + len(raw_name) + 1:]  # parent(2) type(1) status(1) profile(2) manuf(2)
    parent = int.from_bytes(rest[0:2], "big") if len(rest) >= 2 else 0xFFFE
    dtype = rest[2] if len(rest) >= 3 else -1
    return NodeIdent(ieee, nwk, name, parent, dtype)
