"""SAMBA BLACK: aciona os canais do módulo de 16 relés pelo XBee do soquete (AT remoto, frames 0x17/0x97).

Pinagem: brochura "SAMBA BLACK - Diagrama V 1.0", página 2. R5, R6 e R14 caem nos pinos 8, 14 e 5, que não são
saídas no XBee. No S2 e no PRO S2, DIO8 e DIO9 (R7 e R8) também não: o manual do XBee ZB diz que o D8 ainda não é
aceito e não lista o D9.
O nó só é tratado como SAMBA BLACK depois de preparado aqui. A partir daí as telas e os comandos da BEESP MF o
recusam, porque nas duas placas o mesmo pino aciona coisas diferentes.
"""
import json
import os
import threading
import time
from typing import Dict, Optional

from . import beesp
from . import config as C

# relé -> (pino do soquete, nome no XBee, comando AT ou None)
RELES: Dict[int, tuple] = {
    1: (6, "DIO10", "P0"), 2: (16, "DIO6", "D6"), 3: (7, "DIO11", "P1"), 4: (15, "DIO5", "D5"),
    5: (8, "reservado", None), 6: (14, "VREF", None), 7: (9, "DIO8", "D8"), 8: (13, "DIO9", "D9"),
    9: (20, "DIO0", "D0"), 10: (12, "DIO7", "D7"), 11: (19, "DIO1", "D1"), 12: (11, "DIO4", "D4"),
    13: (18, "DIO2", "D2"), 14: (5, "RESET", None), 15: (17, "DIO3", "D3"), 16: (4, "DIO12", "P2"),
}
SO_XBEE3 = {7, 8}
MODELOS = {0x19: "XBee S2", 0x1A: "XBee PRO S2"}
BAIXO, ALTO = "baixo", "alto"
PAUSA_S = 0.15                      # entre um relé e o próximo, para as bobinas não ligarem todas no mesmo instante


def disponiveis(hv: int) -> list:
    return [r for r, p in RELES.items() if p[2] and (hv in beesp.XBEE3 or r not in SO_XBEE3)]


def valor(ligar: bool, nivel: str) -> int:
    """4 = nível baixo, 5 = nível alto."""
    return 5 if ligar == (nivel == ALTO) else 4


class Samba:
    def __init__(self, gw, config, pausa: float = PAUSA_S):
        self.gw, self.config, self.pausa = gw, config, pausa
        self.estados: Dict[str, dict] = {}            # ieee -> último estado lido
        self._arquivo = os.path.join(C.DATA_DIR, "samba.json")
        self._trava = threading.Lock()
        try:
            with open(self._arquivo, encoding="utf-8") as f:
                self.placas = {str(k): {"nivel": ALTO if v.get("nivel") == ALTO else BAIXO,
                                        "nomes": {str(r): str(n) for r, n in v.get("nomes", {}).items()}}
                               for k, v in json.load(f).items()}
        except (OSError, ValueError, TypeError, AttributeError):
            self.placas = {}

    def tem(self, ieee: str) -> bool:
        return ieee.lower() in self.placas

    def _salvar(self) -> None:
        C._atomic_write(self._arquivo, self.placas)

    def _placa(self, ieee: str) -> dict:
        if ieee not in self.placas:
            raise beesp.ErroNo("Este nó ainda não foi preparado para a SAMBA BLACK.")
        return self.placas[ieee]

    def _publica(self, ieee: str) -> dict:
        d = self.dados(ieee)
        self.gw.bridge.hub.emit("samba", {"endereco64": ieee, "placa": d})
        return d

    def dados(self, ieee: str) -> Optional[dict]:
        if ieee not in self.placas:
            return None
        return {**self.placas[ieee], "estado": self.estados.get(ieee)}

    def todas(self) -> dict:
        return {i: self.dados(i) for i in self.placas}

    # ---------- leitura ----------
    def _hv(self, ieee: str) -> int:
        return self.config._cmd(ieee, "HV")[0]

    def _situacao(self, ieee: str, cmd: str, v: bytes) -> str:
        n = int.from_bytes(v, "big")
        if n not in (4, 5):
            return "outra"                            # o pino voltou a uma função que não é saída
        return "ligado" if n == valor(True, self.placas[ieee]["nivel"]) else "desligado"

    def _ler(self, ieee: str, hv: int) -> None:
        usar = disponiveis(hv)
        reles = {str(r): self._situacao(ieee, RELES[r][2], self.config._cmd(ieee, RELES[r][2])) for r in usar}
        self.estados[ieee] = {"hardware": MODELOS.get(hv, "XBee 3" if hv in beesp.XBEE3 else f"XBee (HV {hv:02X})"), "reles": reles}

    def ler(self, ieee: str) -> dict:
        lock = self.config._exclusivo()
        try:
            self._placa(ieee)
            self._ler(ieee, self._hv(ieee))
            return self._publica(ieee)
        finally:
            lock.release()

    # ---------- preparo ----------
    def preparar(self, ieee: str, nivel: str) -> dict:
        """Põe os pinos dos relés como saída, já no nível de desligado, e grava. Ao religar, o nó volta com tudo desligado."""
        if nivel not in (BAIXO, ALTO):
            raise beesp.ErroNo("Escolha se o relé liga com nível baixo ou alto.")
        lock = self.config._exclusivo()
        try:
            hv = self._hv(ieee)
            if hv in beesp.XBEE3 and any(self.config._cmd(ieee, "SM")):
                raise beesp.ErroNo("Este XBee está configurado para dormir. Mude o SM para 0 em Configurar XBee e tente de novo.")
            off = bytes([valor(False, nivel)])
            usar = disponiveis(hv)
            # sem amostras automáticas: o gateway as leria com a pinagem da BEESP MF
            passos = [(RELES[r][2], off) for r in usar] + [("IR", b"\x00\x00"), ("IC", b"\x00\x00")]
            try:
                for cmd, param in passos:             # sem aplicar: os pinos mudam juntos, no AC
                    self.config._cmd(ieee, cmd, param, apply=False)
                self.config._cmd(ieee, "AC")
            except beesp.ErroNo as e:
                raise beesp.ErroNo(f"{e} O preparo não terminou. Repita antes de usar os relés.")
            if any(self.config._cmd(ieee, RELES[r][2]) != off for r in usar):
                raise beesp.ErroNo("O nó respondeu, mas a conferência não bate com o pedido. Repita o preparo.")
            self.config._cmd(ieee, "WR")
            self.config.esquecer(ieee)
            with self._trava:
                self.placas[ieee] = {"nivel": nivel, "nomes": self.placas.get(ieee, {}).get("nomes", {})}
                self._salvar()
            self._ler(ieee, hv)
            return self._publica(ieee)
        finally:
            lock.release()

    def soltar(self, ieee: str) -> None:
        """O nó saiu da SAMBA BLACK. Os pinos ficam como estão; só o gateway deixa de tratá-lo como esta placa."""
        lock = self.config._exclusivo()
        try:
            with self._trava:
                self.placas.pop(ieee, None)
                self._salvar()
            self.estados.pop(ieee, None)
            self._publica(ieee)
        finally:
            lock.release()

    def nomear(self, ieee: str, rele, nome) -> dict:
        placa = self._placa(ieee)
        if rele not in RELES or not isinstance(nome, str):
            raise beesp.ErroNo("Relé inválido.")
        with self._trava:
            nome = nome.strip()[:40]
            if nome:
                placa["nomes"][str(rele)] = nome
            else:
                placa["nomes"].pop(str(rele), None)
            self._salvar()
        return self._publica(ieee)

    # ---------- acionamento ----------
    def _acionar(self, ieee: str, r: int, ligar: bool) -> None:
        """Confere se o pino é saída, aciona e lê de volta. O estado só muda na tela com a resposta do nó."""
        cmd, reles = RELES[r][2], self.estados[ieee]["reles"]
        try:
            antes = self._situacao(ieee, cmd, self.config._cmd(ieee, cmd))
            if antes == "outra":
                reles[str(r)] = antes
                raise beesp.ErroNo(f"O pino do relé {r} não está como saída. Prepare a placa de novo.")
            self.config._cmd(ieee, cmd, bytes([valor(ligar, self.placas[ieee]["nivel"])]))
            reles[str(r)] = None                      # daqui até a leitura, o estado é desconhecido
            reles[str(r)] = self._situacao(ieee, cmd, self.config._cmd(ieee, cmd))
            if reles[str(r)] != ("ligado" if ligar else "desligado"):
                raise beesp.ErroNo(f"O relé {r} não confirmou o comando.")
        except beesp.ErroNo:
            if reles[str(r)] in ("ligado", "desligado"):
                reles[str(r)] = None                  # sem confirmação, não dá para afirmar o estado
            raise
        finally:
            self._publica(ieee)

    def _pronto(self, ieee: str) -> list:
        self._placa(ieee)
        if ieee not in self.estados:
            self._ler(ieee, self._hv(ieee))
        return [int(r) for r in self.estados[ieee]["reles"]]

    def rele(self, ieee: str, rele, ligar: bool) -> dict:
        lock = self.config._exclusivo()
        try:
            if isinstance(rele, bool) or rele not in self._pronto(ieee):
                raise beesp.ErroNo("Este relé não pode ser acionado pelo XBee deste nó.")
            self._acionar(ieee, rele, ligar)
            return self.dados(ieee)
        finally:
            lock.release()

    def todos(self, ieee: str, ligar: bool) -> dict:
        """Um relé por vez. Ao desligar, uma falha não impede de tentar os outros."""
        lock = self.config._exclusivo()
        falhas = []
        try:
            for r in self._pronto(ieee):
                try:
                    self._acionar(ieee, r, ligar)
                except beesp.ErroNo:
                    falhas.append(r)
                    if ligar:
                        break
                time.sleep(self.pausa)
        finally:
            lock.release()
        if falhas:
            raise beesp.ErroNo(f"{'Parei: o' if ligar else 'O'} nó não confirmou "
                               + ("o relé " if len(falhas) == 1 else "os relés ") + ", ".join(map(str, falhas)) + ". Leia os relés de novo.")
        return self.dados(ieee)
