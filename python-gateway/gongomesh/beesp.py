"""BEESP MF: pinagem do soquete XBee e configuração remota do nó (AT remoto, frames 0x17/0x97).

Fonte da pinagem: "BEESP-MF IoT Pinout e Brochura V1.2". Os pinos 6, 7, 11 e 12 são compartilhados
entre LED, relé e botão; por isso cada um tem um único modo por vez. Onde as páginas da brochura
divergem (LED2/LED4), vale a serigrafia da placa, que concorda com a lista de jumpers.
Comandos AT: manual Digi XBee 3 Zigbee (90001539).
"""
import json
import logging
import os
import threading
import time
from typing import Callable, Dict, List, Optional

from . import config as C
from . import sensors
from . import xbee_api as xb

log = logging.getLogger("gongomesh.beesp")

DESLIGADO, SAIDA, ENTRADA, ANALOGICO, PWM = "desligado", "saida", "entrada", "analogico", "pwm"

# comando AT -> descrição do pino. "ic" = bit no IC; "pr" = bit no PR/PD (a ordem é outra no manual)
PINOS: Dict[str, dict] = {
    "P1": {"pino": 7, "dio": "DIO11", "ic": 11, "pr": 12, "led": "LED7", "rele": "HK1", "botao": "PB-1",
           "pwm": "M1", "jumper_saida": "b", "jumper_botao": "f", "modos": [DESLIGADO, SAIDA, ENTRADA, PWM]},
    "P0": {"pino": 6, "dio": "DIO10", "ic": 10, "pr": 11, "led": "LED1", "rele": "HK2", "botao": "PB-2",
           "pwm": "M0", "jumper_saida": "e", "jumper_botao": "g", "modos": [DESLIGADO, SAIDA, ENTRADA, PWM]},
    "D7": {"pino": 12, "dio": "DIO7", "ic": 7, "pr": 13, "led": "LED4", "rele": "HK3", "botao": "PB-4",
           "jumper_saida": "c", "jumper_botao": "h", "modos": [DESLIGADO, SAIDA, ENTRADA]},
    "D4": {"pino": 11, "dio": "DIO4", "ic": 4, "pr": 0, "led": "LED2", "rele": "HK4", "botao": "PB-3",
           "jumper_saida": "d", "jumper_botao": "i", "modos": [DESLIGADO, SAIDA, ENTRADA]},
    "D0": {"pino": 20, "dio": "AD0", "sensor": "Potenciômetro 2", "tipo": "pot", "jumper_sensor": "o",
           "modos": [DESLIGADO, ANALOGICO]},
    "D1": {"pino": 19, "dio": "AD1", "sensor": "Potenciômetro 1", "tipo": "pot", "jumper_sensor": "n",
           "modos": [DESLIGADO, ANALOGICO]},
    "D2": {"pino": 18, "dio": "AD2", "sensor": "Luminosidade (LDR)", "tipo": "luz", "jumper_sensor": "m",
           "modos": [DESLIGADO, ANALOGICO]},
    "D3": {"pino": 17, "dio": "AD3", "sensor": "Temperatura (TMP36)", "tipo": "temp", "jumper_sensor": "l",
           "modos": [DESLIGADO, ANALOGICO]},
}
DIGITAIS = [c for c, p in PINOS.items() if "ic" in p]
# nomes enviados à SiriNEO Things (config `telemetria_campos` troca sem mexer aqui)
CAMPO_ANALOGICO = {"D2": "luminosity_pct", "D1": "pot1_pct", "D0": "pot2_pct"}      # a temperatura sai em sensors.py
CAMPO_RELE = {"P1": "relay1", "P0": "relay2", "D7": "relay3", "D4": "relay4"}       # HK1 a HK4
CAMPO_BOTAO = {"P1": "button1", "P0": "button2", "D4": "button3", "D7": "button4"}  # PB-1 a PB-4
CAMPO_PWM = {"P0": "pwm0_pct", "P1": "pwm1_pct"}
CAMPO_MODO = {"P1": "io1_modo", "P0": "io2_modo", "D7": "io3_modo", "D4": "io4_modo"}
# LED RGB: dois pinos fora do soquete compartilhado, só saída. O azul não tem pino no XBee
RGB = {"D8": {"dio": "DIO8", "campo": "rgb_r"}, "P2": {"dio": "DIO12", "campo": "rgb_g"}}
# saídas que a plataforma aciona -> comando AT do pino
SAIDAS_NUVEM = {**{v: k for k, v in CAMPO_RELE.items()}, **{p["campo"]: c for c, p in RGB.items()}, "pwm0": "P0", "pwm1": "P1"}
VALOR = {DESLIGADO: 0, ANALOGICO: 2, PWM: 2, ENTRADA: 3, SAIDA: 4}

STATUS = {1: "o nó recusou o comando", 2: "este módulo não tem esse comando", 3: "este módulo não aceita esse valor",
          4: "o rádio não conseguiu entregar o comando ao nó"}
XBEE3 = {0x41, 0x42, 0x43}
VREF_AV = {0: 1250, 1: 2500, 2: 3300}   # comando AV (só XBee 3); AV=2 usa VDD, nominal 3,3 V
VREF_S2 = 1200
LEITURA = [*PINOS, *RGB, "M0", "M1", "IR", "IC", "PR", "PD", "AV", "HV", "SM", "DH", "DL"]
OPCIONAIS = {*RGB, "M0", "M1", "PD", "AV", "HV", "SM"}   # nem todo módulo tem


class ErroNo(Exception):
    """Falha com mensagem pronta para a tela."""


class Recusado(Exception):
    """Comando da plataforma que não foi executado: `motivo` é um dos nomes do contrato."""

    def __init__(self, motivo: str, estado: Optional[int] = None):
        super().__init__(motivo)
        self.motivo, self.estado = motivo, estado


def modo_do_valor(cmd: str, v: Optional[int]) -> str:
    if v in (4, 5):
        return SAIDA
    if v == 3:
        return ENTRADA
    if v == 2:
        return PWM if "pwm" in PINOS[cmd] else ANALOGICO if ANALOGICO in PINOS[cmd]["modos"] else "outro"
    return DESLIGADO if v == 0 else "outro"      # 1 = função especial de fábrica (RSSI, CTS…)


def referencia(av: Optional[bytes], vdd: Optional[bytes], xbee3: bool) -> int:
    """Tensão, em mV, que o conversor lê como 1023. Com AV=2 é a alimentação do módulo, medida por ele em %V."""
    if not av:
        return VREF_AV[0] if xbee3 else VREF_S2     # só o S2 tem 1,2 V fixos; no XBee 3, 1,25 V é o padrão
    n, mv = int.from_bytes(av, "big"), int.from_bytes(vdd or b"", "big")
    if n == 2 and 1700 <= mv <= 3900:
        return mv
    return VREF_AV.get(n, VREF_AV[0])


def leituras(analog: Dict[str, int], vref_mv: int = VREF_S2) -> dict:
    """Contagens do ADC -> valores para a tela, com a referência de tensão do módulo."""
    out = {}
    for cmd, p in PINOS.items():
        if "sensor" not in p or p["dio"] not in analog:
            continue
        n = analog[p["dio"]]
        mv = n * vref_mv / 1023.0
        r = {"mv": round(mv), "contagem": n, "umidade": sensors.humidity_pct(n, vref_mv)}
        if p["tipo"] == "temp":
            r["valor"], r["unidade"] = round((mv - 500.0) / 10.0, 1), "°C"
        else:
            pct = n / 1023.0 * 100
            r["valor"], r["unidade"] = round(100 - pct if p["tipo"] == "luz" else pct, 1), "%"
        out[cmd] = r
    return out


def telemetria(analog: Dict[str, int], digital: Dict[str, int], cfg: Optional[dict], ocupados=()) -> dict:
    """Campos da placa para a plataforma. Sem saber o modo do pino, relé e botão ficam de fora.

    `ocupados`: canais que o cadastro do nó usa para outro sensor.
    """
    livres = {a: n for a, n in analog.items() if a not in ocupados}
    out = {CAMPO_ANALOGICO[c]: r["valor"] for c, r in leituras(livres).items() if c in CAMPO_ANALOGICO}
    for c in DIGITAIS:
        v, modo = digital.get(PINOS[c]["dio"]), cfg["pinos"][c]["modo"] if cfg else None
        if v is not None and modo == SAIDA:
            out[CAMPO_RELE[c]] = int(v)
        elif v is not None and modo == ENTRADA:
            out[CAMPO_BOTAO[c]] = 1 - int(v)                  # o botão leva o pino a zero
    return out


def modos(cfg: Optional[dict]) -> dict:
    """ioN_modo do contrato v1.2. Função de fábrica, ou pino ainda não lido, sai como desconhecido."""
    m = {c: cfg["pinos"][c]["modo"] if cfg else None for c in CAMPO_MODO}
    return {CAMPO_MODO[c]: v if v in (SAIDA, ENTRADA, PWM, DESLIGADO) else "desconhecido" for c, v in m.items()}


def estados(digital: Dict[str, int], cfg: Optional[dict]) -> dict:
    """PWM e RGB. O RGB vem na própria amostra, porque o XBee também amostra os pinos de saída."""
    if not cfg:
        return {}
    out = {CAMPO_PWM[c]: v for c, v in cfg["pwm"].items() if cfg["pinos"][c]["modo"] == PWM}
    out.update({p["campo"]: int(digital[p["dio"]]) for c, p in RGB.items() if p["dio"] in digital and cfg["rgb"][c] in (4, 5)})
    return out


class Configurador:
    """Lê e grava a configuração de um nó. Uma operação por vez, para não embaralhar a rede."""

    def __init__(self, gw, timeout: float = 5.0):
        self.gw = gw
        self.timeout = timeout
        self.configs: Dict[str, dict] = {}     # ieee(minúsculo) -> última configuração lida
        self._brutos: Dict[str, dict] = {}     # os bytes dela, para somar o que a tela Configurar XBee gravar
        self._arquivo = os.path.join(C.DATA_DIR, "referencias.json")
        try:
            with open(self._arquivo, encoding="utf-8") as f:
                self._refs = {str(k): int(v) for k, v in json.load(f).items()}      # ieee -> referência do ADC em mV
        except (OSError, ValueError, TypeError, AttributeError):
            self._refs = {}
        self._lock = threading.Lock()
        self._lendo_sozinho = threading.Lock()
        self._proxima: Dict[str, float] = {}   # ieee -> quando tentar de novo, se o nó não respondeu

    # ---------- base ----------
    def _cmd(self, ieee: str, cmd: str, param: bytes = b"", apply: bool = True, opcional: bool = False):
        r = self.gw.link.remote_at_wait(ieee, cmd, param, apply=apply, timeout=self.timeout)
        if r is None or r.status == 4:
            raise ErroNo(f"O nó não respondeu ao comando {cmd}. Confira se ele está ligado; se for um nó que dorme, "
                         "tente de novo quando ele acordar.")
        if not r.ok:
            if opcional:
                return None
            raise ErroNo(f"Comando {cmd}: {STATUS.get(r.status, f'erro {r.status}')}.")
        return r.value

    def _exclusivo(self):
        if not self.gw.link.connected:
            raise ErroNo("O gateway está sem comunicação com o coordenador XBee.")
        if not self._lock.acquire(timeout=5):
            raise ErroNo("Outra configuração está em andamento. Aguarde terminar.")
        return self._lock

    def _na_samba(self, ieee: str) -> bool:
        """Nó encaixado em uma SAMBA BLACK: os mesmos pinos acionam outros relés, então nada da BEESP MF vale para ele."""
        s = getattr(self.gw.bridge, "samba", None)
        return s is not None and s.tem(ieee)

    def _recusa_samba(self, ieee: str) -> None:
        if self._na_samba(ieee):
            raise ErroNo("Este nó está na SAMBA BLACK. Use a tela Relés (16 canais).")

    def _publica(self, ieee: str, cfg: dict) -> dict:
        self.configs[ieee] = cfg
        self.gw.bridge.hub.emit("nodeConfig", {"endereco64": ieee, "config": cfg})
        return cfg

    def referencia(self, ieee: str) -> Optional[int]:
        """Última referência do ADC conhecida deste nó. Vale também depois de reiniciar, antes de ler o nó."""
        return self._refs.get(ieee.lower())

    def _guarda_ref(self, ieee: str, mv: int) -> None:
        """Guarda também no cadastro, para a telemetria converter igual à tela."""
        if self._refs.get(ieee) != mv:
            self._refs[ieee] = mv
            C._atomic_write(self._arquivo, self._refs)
        devs = C.load_devices()
        dev = C.find_device(devs, ieee)
        if dev and dev.get("vref_mv") != mv:
            dev["vref_mv"] = mv
            C.save_devices(devs)

    def _lido(self, ieee: str, bruto: Dict[str, Optional[bytes]]) -> dict:
        cfg = self._resumo(bruto)
        self._brutos[ieee] = bruto
        self._guarda_ref(ieee, cfg["vref_mv"])
        self._publica(ieee, cfg)
        if not self._na_samba(ieee):
            self.gw.enviar_modos(ieee, modos(cfg))
        return cfg

    def _anota(self, ieee: str, valores: Dict[str, bytes]) -> None:
        """Registros lidos ou gravados um a um: mantém a cópia em dia, se houver uma."""
        bruto = self._brutos.get(ieee)
        if bruto and any(bruto.get(c) != v for c, v in valores.items()):
            bruto.update(valores)
            self._publica(ieee, self._resumo(bruto))

    def gravados(self, ieee: str, valores: Dict[str, bytes]) -> None:
        """A tela Configurar XBee mudou o nó: atualiza a cópia sem precisar ler tudo de novo."""
        novos = {c: v for c, v in valores.items() if c in LEITURA}
        if novos.get("AV") == b"\x02":
            try:
                novos["%V"] = self._cmd(ieee, "%V", opcional=True)
            except (ErroNo, ConnectionError):
                novos["%V"] = None
        if ieee in self._brutos:
            if novos:
                self._lido(ieee, {**self._brutos[ieee], **novos})
                if any(c in DIGITAIS or c in RGB or c in ("M0", "M1") for c in novos):
                    self._enviar_saidas(ieee, {})
        elif "AV" in novos:
            self._guarda_ref(ieee, referencia(novos["AV"], novos.get("%V"), True))

    def esquecer(self, ieee: str) -> None:
        """O nó pode ter mudado sem sabermos como: as telas leem de novo. A última referência continua valendo."""
        self._brutos.pop(ieee, None)
        if self.configs.pop(ieee, None):
            self.gw.bridge.hub.emit("nodeConfig", {"endereco64": ieee, "config": None})

    # ---------- leitura ----------
    def _ler(self, ieee: str) -> Dict[str, bytes]:
        bruto = {c: self._cmd(ieee, c, opcional=c in OPCIONAIS) for c in LEITURA}
        if bruto["AV"] == b"\x02":                 # a referência é a própria alimentação: mede em vez de supor 3,3 V
            bruto["%V"] = self._cmd(ieee, "%V", opcional=True)
        return bruto

    @staticmethod
    def _resumo(bruto: Dict[str, Optional[bytes]]) -> dict:
        n = {c: int.from_bytes(v, "big") if v else None for c, v in bruto.items()}
        hv = n["HV"] >> 8 if n["HV"] is not None else None
        vref = referencia(bruto["AV"], bruto.get("%V"), hv in XBEE3)
        return {
            "pinos": {c: {"modo": modo_do_valor(c, n[c]), "valor": n[c]} for c in PINOS},
            "pwm": {c: round((n[p["pwm"]] or 0) / 1023 * 100) for c, p in PINOS.items() if "pwm" in p},
            "rgb": {c: n[c] for c in RGB},
            "ir_ms": n["IR"], "ic": n["IC"], "vref_mv": vref, "av": n["AV"],
            "aceita_pwm": None if hv is None else hv in XBEE3,
            "hardware": None if hv is None else ("XBee 3" if hv in XBEE3 else f"XBee anterior ao 3 (HV {hv:02X})"),
            "dorme": bool(n["SM"]) if n["SM"] is not None else None,
            "destino_ok": not n["DH"] and not n["DL"],
        }

    def ler(self, ieee: str) -> dict:
        self._recusa_samba(ieee)
        lock = self._exclusivo()
        try:
            return self._lido(ieee, self._ler(ieee))
        finally:
            lock.release()

    def ler_se_faltar(self, ieee: str, depois: Optional[Callable[[str], None]] = None) -> None:
        """Lê em segundo plano o modo dos pinos de um nó que está enviando, para saber o que é relé e o que é botão."""
        ieee = ieee.lower()
        if self._na_samba(ieee) or ieee in self.configs or time.monotonic() < self._proxima.get(ieee, 0) or not self._lendo_sozinho.acquire(blocking=False):
            return
        self._proxima[ieee] = time.monotonic() + 600

        def ler():
            try:
                self.ler(ieee)
                self._proxima.pop(ieee, None)
                if depois:
                    depois(ieee)
            except Exception as e:
                log.info("Modo dos pinos de %s ainda desconhecido: %s", ieee.upper(), e)
            finally:
                self._lendo_sozinho.release()
        threading.Thread(target=ler, name="modo-pinos", daemon=True).start()

    # ---------- escrita ----------
    @staticmethod
    def validar(pedido: dict) -> dict:
        pinos = pedido.get("pinos")
        if not isinstance(pinos, dict) or not pinos:
            raise ErroNo("Nenhum pino informado.")
        for c, modo in pinos.items():
            if c not in PINOS or modo not in PINOS[c]["modos"]:
                raise ErroNo(f"Modo inválido para o pino {c}.")
        ir = pedido.get("ir_ms", 0)
        if isinstance(ir, bool) or not isinstance(ir, int) or not (ir == 0 or 50 <= ir <= 65535):
            raise ErroNo("Intervalo de leitura inválido: use 0 (desligado) ou de 50 a 65535 ms.")
        return {"pinos": pinos, "ir_ms": ir, "gravar": bool(pedido.get("gravar"))}

    @staticmethod
    def plano(bruto: Dict[str, Optional[bytes]], pedido: dict) -> List[tuple]:
        """Só o que muda em relação ao que está no nó: [(comando, parâmetro)]."""
        def num(c):
            return int.from_bytes(bruto.get(c) or b"", "big")

        def larg(c):
            return max(2, len(bruto.get(c) or b""))

        passos = []
        for c, modo in pedido["pinos"].items():
            if modo_do_valor(c, num(c)) != modo:
                if modo == PWM:                      # começa em 0 % para não acender no susto
                    passos.append((PINOS[c]["pwm"], b"\x00\x00"))
                passos.append((c, bytes([VALOR[modo]])))
        digitais = {c: m for c, m in pedido["pinos"].items() if c in DIGITAIS}
        ic = num("IC")
        pr = num("PR")
        pd = num("PD") if bruto.get("PD") is not None else None
        for c, modo in digitais.items():
            bit, prb = 1 << PINOS[c]["ic"], 1 << PINOS[c]["pr"]
            if modo == ENTRADA:                      # botão: avisa ao mudar e liga o pull-up
                ic, pr = ic | bit, pr | prb
                pd = pd | prb if pd is not None else None
            else:
                ic &= ~bit
        for c, v in (("PR", pr), ("PD", pd), ("IC", ic), ("IR", pedido["ir_ms"]), ("DH", 0), ("DL", 0)):
            if v is not None and v != num(c):
                passos.append((c, v.to_bytes(4 if c in ("DH", "DL") else larg(c), "big")))
        return passos

    def configurar(self, ieee: str, pedido: dict) -> dict:
        pedido = self.validar(pedido)
        self._recusa_samba(ieee)
        lock = self._exclusivo()
        try:
            bruto = self._ler(ieee)
            atual = self._resumo(bruto)
            if atual["aceita_pwm"] is False and PWM in pedido["pinos"].values():
                raise ErroNo(f"Este módulo ({atual['hardware']}) não tem saída PWM. Só o XBee 3 aceita. Nada foi alterado.")
            passos = self.plano(bruto, pedido)
            try:
                for cmd, param in passos:            # sem aplicar: o nó só muda no AC, tudo de uma vez
                    self._cmd(ieee, cmd, param, apply=False)
                if passos:
                    self._cmd(ieee, "AC")
            except ErroNo as e:
                raise ErroNo(f"{e} A configuração não foi concluída: leia o nó de novo antes de repetir.")
            novo = self._ler(ieee)
            cfg = self._lido(ieee, novo)
            if passos:
                self._enviar_saidas(ieee, {})
            if self.plano(novo, pedido):
                raise ErroNo("O nó respondeu, mas a leitura de conferência não bate com o pedido. Leia o nó de novo.")
            if pedido["gravar"]:
                try:
                    self._cmd(ieee, "WR")
                except ErroNo as e:
                    raise ErroNo(f"A configuração está valendo, mas não ficou gravada na memória do nó. {e}")
            return {"config": cfg, "comandos": [f"{c}={p.hex().upper()}" for c, p in passos], "gravado": pedido["gravar"]}
        finally:
            lock.release()

    def _enviar_saidas(self, ieee: str, campos: dict) -> None:
        """Depois de acionar: manda à plataforma o estado de todas as saídas do nó, para as duas telas ficarem iguais.

        Um IS só traz todos os pinos digitais, inclusive os de saída. Se ele falhar, vai ao menos o que mudou (`campos`).
        """
        if self._na_samba(ieee):
            return
        cfg = self.configs.get(ieee)
        if not cfg:                                           # sem os modos não dá para separar relé de botão
            self.ler_se_faltar(ieee, self._reenviar_saidas)
        elif self.gw.envia_de(ieee):
            campos = {**campos, **modos(cfg), **estados({}, cfg)}
            try:
                r = self.gw.link.remote_at_wait(ieee, "IS", timeout=self.timeout)
            except (ConnectionError, OSError):
                r = None
            if r is not None and r.ok:
                s = xb.decode_samples(r.value, xb.IoSample(ieee.upper(), r.nwk))
                campos.update(estados(s.digital, cfg))
                campos.update({k: v for k, v in telemetria({}, s.digital, cfg).items() if k in CAMPO_RELE.values()})
        if campos:
            self.gw.enviar_estado(ieee, campos)

    def _reenviar_saidas(self, ieee: str) -> None:
        lock = self._exclusivo()
        try:
            self._enviar_saidas(ieee, {})
        finally:
            lock.release()

    def _pino_no_modo(self, ieee: str, cmd: str, modo: str) -> None:
        if cmd not in PINOS or modo not in PINOS[cmd]["modos"]:
            raise ErroNo("Pino inválido.")
        self._recusa_samba(ieee)
        v = int.from_bytes(self._cmd(ieee, cmd), "big")
        if modo_do_valor(cmd, v) != modo:
            raise ErroNo(f"O pino {PINOS[cmd]['pino']} não está configurado para isso. Ajuste em Pinos da BEESP MF.")

    def saida(self, ieee: str, cmd: str, ligar: bool) -> dict:
        lock = self._exclusivo()
        try:
            self._pino_no_modo(ieee, cmd, SAIDA)
            valor = 5 if ligar else 4
            self._cmd(ieee, cmd, bytes([valor]))
            cfg = self.configs.get(ieee)
            if cfg:
                cfg["pinos"][cmd] = {"modo": SAIDA, "valor": valor}
                self._brutos[ieee][cmd] = bytes([valor])
                self._publica(ieee, cfg)
            self._enviar_saidas(ieee, {CAMPO_RELE[cmd]: int(ligar), CAMPO_MODO[cmd]: SAIDA})
            return {"ligado": ligar}
        finally:
            lock.release()

    def pwm(self, ieee: str, cmd: str, pct) -> dict:
        if isinstance(pct, bool) or not isinstance(pct, (int, float)) or not 0 <= pct <= 100:
            raise ErroNo("Use um valor de 0 a 100 %.")
        lock = self._exclusivo()
        try:
            self._pino_no_modo(ieee, cmd, PWM)
            valor = round(pct / 100 * 1023).to_bytes(2, "big")
            self._cmd(ieee, PINOS[cmd]["pwm"], valor)
            self._anota(ieee, {PINOS[cmd]["pwm"]: valor})
            self._enviar_saidas(ieee, {CAMPO_PWM[cmd]: round(pct), CAMPO_MODO[cmd]: PWM})
            return {"pct": round(pct)}
        finally:
            lock.release()

    def acionar(self, ieee: str, saida: str, valor: int, vencido: Callable[[], bool] = lambda: False) -> Optional[int]:
        """Comando da plataforma: confere o modo do pino, aciona e lê de volta. Devolve o estado lido (None = não deu para ler).

        Uma retentativa no total, só quando o nó não responde. O prazo é conferido de novo logo antes de acionar.
        """
        cmd, eh_pwm = SAIDAS_NUVEM[saida], saida.startswith("pwm")
        reg = PINOS[cmd]["pwm"] if eh_pwm else cmd            # registro que guarda o valor da saída
        sobra = [1]

        def at(c: str, param: bytes = b"") -> bytes:
            while True:
                try:
                    r = self.gw.link.remote_at_wait(ieee, c, param, timeout=self.timeout)
                except (ConnectionError, OSError):
                    raise Recusado("erro_radio") from None
                if r is not None and r.ok:
                    return r.value
                if r is not None and r.status != 4:           # o nó respondeu que não aceita
                    raise Recusado("erro_radio")
                if not sobra[0]:
                    raise Recusado("timeout_radio" if r is None else "erro_radio")
                sobra[0] -= 1

        def no_prazo() -> None:
            if vencido():
                raise Recusado("expirado")

        if not self.gw.link.connected:
            raise Recusado("erro_radio")
        if not self._lock.acquire(timeout=5):
            raise Recusado("ocupado")
        try:
            no_prazo()
            if self._na_samba(ieee):                          # relay1 da BEESP MF seria outro relé na SAMBA BLACK
                raise Recusado("pino_em_outro_modo")
            v = at(cmd)
            self._anota(ieee, {cmd: v})
            n = int.from_bytes(v, "big")
            if cmd in PINOS:
                modo = modo_do_valor(cmd, n)
                if modo != (PWM if eh_pwm else SAIDA):
                    self.gw.enviar_modos(ieee, {CAMPO_MODO[cmd]: modos({"pinos": {c: {"modo": modo} for c in CAMPO_MODO}})[CAMPO_MODO[cmd]]})
                    raise Recusado("pino_em_outro_modo")
            elif n not in (4, 5) or cmd == "D8" and any(at("SM")):
                raise Recusado("pino_em_outro_modo")
            no_prazo()
            at(reg, round(valor / 100 * 1023).to_bytes(2, "big") if eh_pwm else bytes([5 if valor else 4]))
            sobra[0] = 0                                      # já acionou: a conferência não insiste
            try:
                lido = at(reg)
            except Recusado:
                return None
            self._anota(ieee, {reg: lido})
            n = int.from_bytes(lido, "big")
            estado = round(n / 1023 * 100) if eh_pwm else {4: 0, 5: 1}.get(n)
            campos = {CAMPO_PWM[cmd] if eh_pwm else saida: estado}
            if cmd in CAMPO_MODO:
                campos[CAMPO_MODO[cmd]] = PWM if eh_pwm else SAIDA
            if estado is not None:
                self._enviar_saidas(ieee, campos)
            if estado != valor:
                raise Recusado("erro_radio", estado)
            return estado
        finally:
            self._lock.release()

    def sinal(self, ieee: str, espera: float = 3.0) -> dict:
        """DB: força, em dBm, com que o nó ouviu o último pacote (o nosso pedido). O manual da Digi avisa que vale só o último salto.

        Não entra na fila das configurações nem dos comandos: se houver um em andamento, a tela tenta depois.
        """
        if not self.gw.link.connected or not self._lock.acquire(blocking=False):
            return {"ocupado": True}
        try:
            r = self.gw.link.remote_at_wait(ieee, "DB", timeout=min(espera, self.timeout))
        finally:
            self._lock.release()
        respondeu = r is not None and r.status != 4
        n = int.from_bytes(r.value, "big") if respondeu and r.ok else 0
        return {"respondeu": respondeu, "dbm": -n if n else None}          # 0 = nada recebido desde que ligou

    def nome(self, ieee: str) -> Optional[bytes]:
        """NI do nó, ou None se não deu para ler agora. Como o sinal, não espera na fila."""
        if not self.gw.link.connected or not self._lock.acquire(blocking=False):
            return None
        try:
            r = self.gw.link.remote_at_wait(ieee, "NI", timeout=self.timeout)
        finally:
            self._lock.release()
        return r.value if r is not None and r.ok else None

    def amostrar(self, ieee: str) -> dict:
        """IS: pede uma leitura agora, sem esperar o intervalo."""
        lock = self._exclusivo()
        try:
            v = self._cmd(ieee, "IS")
        finally:
            lock.release()
        row = self.gw.bridge.nodes.get(ieee, {})
        s = xb.decode_samples(v, xb.IoSample(ieee.upper(), int(row.get("endereco16", "fffe"), 16)))
        self.gw._publish_sample(s)
        return {"ok": True}
