"""Configuração do coordenador: entrada em modo API e ajustes de rede."""
import re
import time

from .link import XBeeLink

NAME_RE = re.compile(r"^[A-Za-z0-9]{1,20}$")  # firmware 1014 rejeita '_' e nomes longos


def validate_name(name: str) -> str:
    if not NAME_RE.match(name or ""):
        raise ValueError("Nome inválido: use 1–20 letras/números, sem '_' nem espaços (limitação do firmware 1014).")
    return name


def validate_pan(pan: str) -> bytes:
    p = str(pan).strip().upper()
    if not re.fullmatch(r"[0-9A-F]{1,16}", p):
        raise ValueError("PAN ID deve ser hexadecimal (ex.: 1979).")
    return bytes.fromhex(p.zfill(len(p) + len(p) % 2))


def enable_api_mode(port: str, baud: int, level: int = 1, serial_factory=None) -> dict:
    """Coloca o XBee em AP=1/2 usando o modo de comando transparente (+++).

    Necessário apenas quando o módulo ainda está em AP=0. Depois disso o gateway
    fala somente por frames API.
    """
    if serial_factory:
        ser = serial_factory()
    else:
        import serial
        ser = serial.Serial(port, baud, timeout=1)
    try:
        def cmd(c, wait=0.6):
            ser.write((c + "\r").encode())
            time.sleep(wait)
            return ser.read(ser.in_waiting or 1).decode(errors="ignore").strip()

        ser.reset_input_buffer()
        time.sleep(1.2)           # guard time antes do +++
        ser.write(b"+++")
        time.sleep(1.5)           # guard time depois
        resp = ser.read(ser.in_waiting or 1).decode(errors="ignore").strip()
        if "OK" not in resp:
            return {"ok": False, "erro": "Sem resposta ao '+++': módulo já em modo API (AP=1/2) ou chave "
                                         "do ZigBOT fora da posição Raspberry."}
        out = {"ATAP": cmd(f"ATAP{level}"), "ATWR": cmd("ATWR"), "ATCN": cmd("ATCN", 0.3)}
        out["ok"] = all(v == "OK" for v in out.values())
        return out
    finally:
        ser.close()


def apply_network(link: XBeeLink, cfg: dict) -> dict:
    """Aplica coordenador (CE=1), PAN, SC/NJ, nome e grava (WR). Requer modo API ativo."""
    pan = validate_pan(cfg.get("pan_id", "1979"))
    name = validate_name(cfg.get("nome_no", "CoordGongoMESH1"))
    steps = [("CE", b"\x01"), ("ID", pan), ("SC", b"\xFF\xFF"), ("NJ", b"\xFF"), ("NI", name.encode()), ("WR", b"")]
    result = {}
    for cmd, param in steps:
        r = link.at(cmd, param, timeout=3.0)
        result[cmd] = "OK" if r and r[0].ok else "ERRO/sem resposta"
    result["ok"] = all(v == "OK" for v in result.values())
    return result
