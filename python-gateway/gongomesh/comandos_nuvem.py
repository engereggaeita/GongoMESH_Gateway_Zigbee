"""Comandos que vêm da SiriNEO Things (contrato v1.2): buscar, executar um por vez e confirmar.

Três threads independentes da fila de telemetria: uma consulta a plataforma, uma aciona o rádio e uma entrega as
confirmações, que ficam em disco. Desligado por padrão (`comandos_ativo` na configuração).
"""
import collections
import email.utils
import http.client
import json
import logging
import os
import sqlite3
import threading
import time
import urllib.parse
from typing import Optional, Tuple

from . import __version__
from . import beesp
from . import config as C
from .sirineo import motivo_rede

log = logging.getLogger("gongomesh.comandos")

ROTA = "/api/gateway/comandos"
SEM_ACESSO = {401, 403}
ESPERA_SEM_ACESSO_S = 300
GUARDA_S = 7 * 24 * 3600          # por quanto tempo lembrar dos comandos já resolvidos


class Relogio:
    """Hora em epoch ms UTC. O Raspberry não tem relógio com bateria: a hora da plataforma corrige a dele."""
    FOLGA_MS = 2000               # diferença menor que isto é atraso da rede, não erro de relógio

    def __init__(self):
        self.diferenca = 0

    def agora_ms(self) -> int:
        return int(time.time() * 1000) + self.diferenca

    def ajustar(self, agora_ms) -> None:
        if isinstance(agora_ms, bool) or not isinstance(agora_ms, (int, float)) or agora_ms <= 0:
            return
        erro = int(agora_ms) - self.agora_ms()
        if abs(erro) > self.FOLGA_MS:
            self.diferenca += erro
            log.warning("Relógio corrigido pela plataforma: %+d ms", self.diferenca)


class Cliente:
    """HTTP com a conexão mantida aberta: uma consulta por segundo não refaz o TLS a cada vez."""

    def __init__(self, gw):
        self.gw = gw
        self._con: Optional[http.client.HTTPConnection] = None
        self._base = None

    def fechar(self) -> None:
        if self._con:
            self._con.close()
        self._con = None

    def pedir(self, metodo: str, rota: str, corpo: Optional[dict] = None) -> Tuple[int, dict, dict]:
        """Devolve (código, cabeçalhos em minúsculas, JSON). Código 0 = sem rede."""
        u = urllib.parse.urlsplit(self.gw.cfg["sirineo_url"])
        if (u.scheme, u.netloc) != self._base:
            self.fechar()
            self._base = (u.scheme, u.netloc)
        cab = {"Authorization": "Bearer " + self.gw.cfg["token"], "Accept": "application/json",
               "User-Agent": f"GongoMESH-Gateway/{__version__}"}
        dados = None
        if corpo is not None:
            dados = json.dumps(corpo).encode()
            cab["Content-Type"] = "application/json"
        while True:
            reaproveitada = self._con is not None
            try:
                if not self._con:
                    tipo = http.client.HTTPSConnection if u.scheme == "https" else http.client.HTTPConnection
                    self._con = tipo(u.netloc, timeout=self.gw.cfg["http_timeout"])
                self._con.request(metodo, rota, dados, cab)
                r = self._con.getresponse()
                texto = r.read().decode(errors="replace")
                break
            except (OSError, http.client.HTTPException, ValueError) as e:
                self.fechar()
                if reaproveitada and isinstance(e, (ConnectionError, http.client.RemoteDisconnected)):
                    continue              # o servidor tinha fechado a conexão parada: abre outra
                return 0, {}, {"erro": motivo_rede(e, self.gw.cfg["sirineo_url"])}
        try:
            obj = json.loads(texto)
        except ValueError:
            obj = {}
        return r.status, {k.lower(): v for k, v in r.getheaders()}, obj if isinstance(obj, dict) else {}


class Registro:
    """Em disco: o resultado de cada comando já resolvido e as confirmações que faltam entregar."""

    def __init__(self, caminho: str):
        os.makedirs(os.path.dirname(caminho), exist_ok=True)
        self._db = sqlite3.connect(caminho, check_same_thread=False)
        self._trava = threading.Lock()
        with self._trava, self._db:
            self._db.execute("CREATE TABLE IF NOT EXISTS resolvidos(chave TEXT PRIMARY KEY, id INTEGER, corpo TEXT, ts REAL)")
            self._db.execute("CREATE TABLE IF NOT EXISTS confirmar(n INTEGER PRIMARY KEY AUTOINCREMENT, chave TEXT UNIQUE,"
                             " id INTEGER, corpo TEXT, tentativas INTEGER DEFAULT 0, proxima REAL DEFAULT 0, ts REAL)")

    def resolver(self, chave: str, cid: int, corpo: dict) -> None:
        agora, texto = time.time(), json.dumps(corpo)
        with self._trava, self._db:
            self._db.execute("INSERT OR REPLACE INTO resolvidos VALUES(?,?,?,?)", (chave, cid, texto, agora))
            self._db.execute("INSERT OR IGNORE INTO confirmar(chave,id,corpo,ts) VALUES(?,?,?,?)", (chave, cid, texto, agora))
            for t in ("resolvidos", "confirmar"):
                self._db.execute(f"DELETE FROM {t} WHERE ts<?", (agora - GUARDA_S,))

    def repetir(self, chave: str) -> bool:
        """Comando que já foi resolvido: recoloca na fila a confirmação guardada. False = nunca visto."""
        with self._trava, self._db:
            r = self._db.execute("SELECT id,corpo FROM resolvidos WHERE chave=?", (chave,)).fetchone()
            if r:
                self._db.execute("INSERT OR IGNORE INTO confirmar(chave,id,corpo,ts) VALUES(?,?,?,?)", (chave, *r, time.time()))
            return bool(r)

    def proxima(self, depois: int = 0):
        with self._trava:
            return self._db.execute("SELECT n,id,corpo,tentativas FROM confirmar WHERE n>? AND proxima<=? ORDER BY n LIMIT 1",
                                    (depois, time.time())).fetchone()

    def adiar(self, n: int, segundos: float) -> None:
        with self._trava, self._db:
            self._db.execute("UPDATE confirmar SET tentativas=tentativas+1, proxima=? WHERE n=?", (time.time() + segundos, n))

    def entregue(self, n: int) -> None:
        with self._trava, self._db:
            self._db.execute("DELETE FROM confirmar WHERE n=?", (n,))

    def pendentes(self) -> int:
        with self._trava:
            return self._db.execute("SELECT COUNT(*) FROM confirmar").fetchone()[0]

    def fechar(self) -> None:
        with self._trava:
            self._db.close()


def _retry_after(cab: dict, padrao: float) -> float:
    v = cab.get("retry-after", "")
    try:
        return max(padrao, float(v))
    except ValueError:
        pass
    try:
        return max(padrao, email.utils.parsedate_to_datetime(v).timestamp() - time.time())
    except (TypeError, ValueError):
        return padrao


class Comandos:
    def __init__(self, gw):
        self.gw = gw
        self.fila = collections.deque()            # comandos recebidos, esperando o rádio
        self._executando = None                    # chave do comando que está no rádio
        self._cv = threading.Condition()         # reentrante: receber() resolve com ela na mão
        self._reg: Optional[Registro] = None
        self._stop = threading.Event()
        self._acorda_busca, self._acorda_conf = threading.Event(), threading.Event()
        self._threads = []
        self._pausa_conf = 0.0
        self.situacao, self.erro = "", ""          # para o painel
        self.ultima_falha = None                   # (hora, texto) da última consulta ou confirmação que falhou
        self.executados = self.recusados = 0

    # ---------- estado ----------
    def ativo(self) -> bool:
        t = self.gw.cfg.get("token") or ""
        return bool(self.gw.cfg.get("comandos_ativo")) and not self.gw.demo and bool(t) and not t.startswith("COLE_AQUI")

    def intervalo(self) -> float:
        return max(1.0, float(self.gw.cfg.get("comandos_intervalo_s") or 1))

    @property
    def registro(self) -> Registro:
        with self._cv:
            if not self._reg:
                self._reg = Registro(os.path.join(C.DATA_DIR, "comandos.db"))
            return self._reg

    def na_fila(self) -> int:
        with self._cv:
            return len(self.fila) + bool(self._executando)

    def status(self) -> dict:
        ativo = self.ativo()
        return {"ativo": ativo, "situacao": self.situacao if ativo else "desligado", "erro": self.erro if ativo else "",
                "na_fila": self.na_fila(), "confirmar": self._reg.pendentes() if self._reg and not self._stop.is_set() else 0,
                "falha": self.ultima_falha, "executados": self.executados, "recusados": self.recusados}

    def _muda(self, situacao: str, erro: str = "") -> None:
        """O painel mostra sempre; o registro de eventos, só quando muda."""
        if erro:
            self.ultima_falha = (time.time(), "Consulta: " + erro)
        if (situacao, erro) != (self.situacao, self.erro):
            self.situacao, self.erro = situacao, erro
            self.gw.event(f"Comandos da SiriNEO: {erro or situacao}.", "warn" if erro else "info")

    # ---------- ciclo de vida ----------
    def start(self) -> None:
        for nome, alvo in (("busca", self._laco_busca), ("execucao", self._laco_execucao), ("confirmacao", self._laco_confirmacao)):
            t = threading.Thread(target=alvo, name="comandos-" + nome, daemon=True)
            t.start()
            self._threads.append(t)

    def stop(self) -> None:
        self._stop.set()
        self.acordar()
        for t in self._threads:
            t.join(timeout=3)
        if self._reg and not any(t.is_alive() for t in self._threads):
            self._reg.fechar()

    def acordar(self) -> None:
        """A configuração mudou (token novo, ligou, desligou): não espera o fim da pausa."""
        self._pausa_conf = 0.0
        with self._cv:
            if not self.ativo():
                self.fila.clear()                  # desligado não aciona mais nada; na plataforma eles vencem sozinhos
            self._cv.notify_all()
        self._acorda_busca.set()
        self._acorda_conf.set()

    def _dorme(self, evento: threading.Event, s: float) -> None:
        if not self._stop.is_set():
            evento.wait(s)
        evento.clear()

    # ---------- buscar ----------
    def _laco_busca(self) -> None:
        cli = Cliente(self.gw)
        while not self._stop.is_set():
            espera = 5.0
            if self.ativo():
                try:
                    espera = self.buscar(cli)
                except Exception:
                    log.exception("Falha ao buscar comandos")
            else:
                cli.fechar()
            self._dorme(self._acorda_busca, espera)
        cli.fechar()

    def buscar(self, cli: Cliente) -> float:
        """Uma consulta. Devolve quantos segundos esperar até a próxima."""
        cod, cab, r = cli.pedir("GET", ROTA + "/pendentes")
        espera = self.intervalo()
        if cod == 200:
            self.gw.relogio.ajustar(r.get("agora_ms"))
            self._muda("consultando")
            lista = r.get("comandos")
            for c in lista if isinstance(lista, list) else []:
                self.receber(c)
            pedido = r.get("intervalo_s")
            if isinstance(pedido, (int, float)) and not isinstance(pedido, bool):
                espera = max(espera, min(float(pedido), 3600))
        elif cod in SEM_ACESSO:
            self._muda("parado", "o token do gateway não foi aceito (HTTP 401)" if cod == 401
                       else "gateway arquivado ou empresa bloqueada (HTTP 403)")
            espera = ESPERA_SEM_ACESSO_S
        elif cod == 429:
            espera = _retry_after(cab, espera)
            self._muda("consultando", "a plataforma pediu para consultar mais devagar (HTTP 429)")
        else:
            self._muda("tentando", f"a plataforma respondeu HTTP {cod}" if cod else r["erro"])
        return espera

    def receber(self, c) -> None:
        cid = c.get("id") if isinstance(c, dict) else None
        if isinstance(cid, bool) or not isinstance(cid, int):
            log.error("Comando sem id válido, ignorado: %.200r", c)
            return
        # com a data de criação, um id que recomeçou do zero na plataforma não passa por comando antigo
        c = {**c, "chave": f"{cid}:{c.get('criado_em')}", "zigbee_ieee": C.normalize_ieee(c.get("zigbee_ieee") or "")}
        reg = self.registro
        with self._cv:
            if not self.ativo() or c["chave"] == self._executando or any(q["chave"] == c["chave"] for q in self.fila):
                return
            if reg.repetir(c["chave"]):
                self._acorda_conf.set()
                return
            for q in [q for q in self.fila if (q["zigbee_ieee"], q.get("saida")) == (c["zigbee_ieee"], c.get("saida"))]:
                self.fila.remove(q)
                self._resolver(q, False, None, "substituido")
            self.fila.append(c)
            self._cv.notify_all()

    # ---------- executar ----------
    def _laco_execucao(self) -> None:
        while not self._stop.is_set():
            with self._cv:
                if not self.fila:
                    self._cv.wait(5)
                    continue
                c = self.fila.popleft()
                self._executando = c["chave"]
            try:
                self._resolver(c, *self.executar(c))
            except Exception:
                log.exception("Falha ao resolver o comando %s", c["id"])
            finally:
                with self._cv:
                    self._executando = None

    def executar(self, c: dict) -> tuple:
        """Devolve (ok, estado_lido, motivo)."""
        def vencido() -> bool:
            return self.gw.relogio.agora_ms() > c["expira_em"]

        saida, valor, vence = c.get("saida"), c.get("valor"), c.get("expira_em")
        if isinstance(vence, bool) or not isinstance(vence, (int, float)):
            return False, None, "valor_invalido"               # sem prazo não dá para saber se ainda vale
        if vencido():
            return False, None, "expirado"
        if not isinstance(saida, str) or saida not in beesp.SAIDAS_NUVEM:
            return False, None, "saida_invalida"
        if isinstance(valor, bool) or not isinstance(valor, int) or not 0 <= valor <= (100 if saida.startswith("pwm") else 1):
            return False, None, "valor_invalido"
        dev = C.find_device(C.load_devices(), c["zigbee_ieee"])
        if not dev or not dev["ativo"]:
            return False, None, "no_desconhecido"
        try:
            return True, self.gw.bridge.config.acionar(dev["ieee"].lower(), saida, valor, vencido), None
        except beesp.Recusado as e:
            return False, e.estado, e.motivo
        except Exception:
            log.exception("Falha no comando %s", c["id"])
            return False, None, "erro_radio"

    def _resolver(self, c: dict, ok: bool, estado, motivo: Optional[str]) -> None:
        self.registro.resolver(c["chave"], c["id"], {"ok": ok, "estado_lido": estado, "motivo": motivo, "executado_em": self.gw.relogio.agora_ms()})
        self.executados += ok
        self.recusados += not ok
        self.gw.event(f"Comando {c['id']} da SiriNEO: {c.get('saida')} = {c.get('valor')} em {c['zigbee_ieee']}"
                      + (", executado." if ok else f", não executado ({motivo})."), "info" if ok else "warn")
        self._acorda_conf.set()

    # ---------- confirmar ----------
    def _laco_confirmacao(self) -> None:
        cli = Cliente(self.gw)
        while not self._stop.is_set():
            if self.ativo():
                try:
                    self.confirmar(cli)
                except Exception:
                    log.exception("Falha ao confirmar comandos")
            self._dorme(self._acorda_conf, 1.0 if self._reg and self._reg.pendentes() else 5.0)
        cli.fechar()

    def confirmar(self, cli: Cliente) -> None:
        """Entrega o que estiver na fila. Sem rede, 403 e 429 seguram a fila toda; 5xx, só o item."""
        reg, n = self.registro, 0
        while not self._stop.is_set() and time.time() >= self._pausa_conf:
            item = reg.proxima(n)
            if not item:
                return
            n, cid, corpo, tentativas = item
            cod, cab, r = cli.pedir("POST", f"{ROTA}/{cid}/confirmacao", json.loads(corpo))
            espera = min(60, 2 * 2 ** min(tentativas, 5))
            if 200 <= cod < 300:
                self.gw.relogio.ajustar(r.get("agora_ms"))
                reg.entregue(n)
            elif cod in (400, 401, 404):
                self.ultima_falha = (time.time(), f"Confirmação do comando {cid} recusada (HTTP {cod})")
                log.error("Confirmação do comando %s descartada (HTTP %s): %s", cid, cod, corpo)
                reg.entregue(n)
            else:
                self.ultima_falha = (time.time(), "Confirmação: " + (f"a plataforma respondeu HTTP {cod}" if cod else r["erro"]))
                reg.adiar(n, 0 if cod in (403, 429) else espera)
                if cod in (0, 403, 429):
                    self._pausa_conf = time.time() + (ESPERA_SEM_ACESSO_S if cod == 403 else _retry_after(cab, 1) if cod == 429 else espera)
