"""Cliente SiriNEO Things com fila persistente (SQLite) e reenvio com backoff."""
import json
import logging
import os
import socket
import sqlite3
import ssl
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Callable, Optional, Tuple

log = logging.getLogger("gongomesh.sirineo")

# Códigos HTTP em que reenviar não adianta (token inválido etc.) -> descarta da fila
PERMANENT_ERRORS = {400, 401}
# 404 pode ser token desconhecido OU servidor fora do lugar: tenta por um dia antes de descartar
NOT_FOUND_TTL_S = 24 * 3600
# Após tantas falhas seguidas, o item deixa de segurar os seguintes do mesmo dispositivo
MAX_BLOCKING_ATTEMPTS = 10
# Leituras entregues com atraso maior que isto levam a hora da medição em `medido_em`
LATE_S = 30


def motivo_rede(e: BaseException, url: str) -> str:
    """Erro de conexão em uma frase que a pessoa entende no painel."""
    e = getattr(e, "reason", None) if isinstance(e, urllib.error.URLError) and isinstance(e.reason, BaseException) else e
    onde = urllib.parse.urlsplit(url).hostname or url
    if isinstance(e, socket.gaierror):
        return f"não foi possível resolver {onde} (falha de DNS ou sem internet)"
    if isinstance(e, TimeoutError):
        return f"{onde} não respondeu a tempo"
    if isinstance(e, ssl.SSLError):
        return f"a conexão segura com {onde} falhou ({e})"
    if isinstance(e, ConnectionRefusedError):
        return f"{onde} recusou a conexão"
    return f"falha na conexão com {onde} ({e})"


def http_post(url: str, payload: dict, timeout: float = 10) -> Tuple[int, str]:
    req = urllib.request.Request(
        url, data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.getcode(), r.read().decode(errors="ignore")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode(errors="ignore")
    except Exception as e:
        return 0, motivo_rede(e, url)


class Outbox:
    """Fila store-and-forward: nada se perde se a internet cair ou o serviço reiniciar."""

    def __init__(self, db_path: str, url_getter: Callable[[], str], timeout_getter: Callable[[], float],
                 max_items_getter: Callable[[], int] = lambda: 5000, poster=http_post,
                 seq_inicial: Callable[[], int] = lambda: int(time.time())):
        os.makedirs(os.path.dirname(db_path), exist_ok=True)
        self._db = sqlite3.connect(db_path, check_same_thread=False)
        self._db_lock = threading.Lock()
        self._db.execute("""CREATE TABLE IF NOT EXISTS outbox(
            id INTEGER PRIMARY KEY AUTOINCREMENT, ts REAL, payload TEXT,
            attempts INTEGER DEFAULT 0, next_try REAL DEFAULT 0, kind TEXT DEFAULT '')""")
        self._db.execute("CREATE TABLE IF NOT EXISTS seq(no TEXT PRIMARY KEY, n INTEGER)")
        if "kind" not in {c[1] for c in self._db.execute("PRAGMA table_info(outbox)")}:  # banco da v2.1.0
            self._db.execute("ALTER TABLE outbox ADD COLUMN kind TEXT DEFAULT ''")
        self._db.commit()
        self._url, self._timeout, self._max = url_getter, timeout_getter, max_items_getter
        self._post = poster
        self._seq_inicial = seq_inicial
        self._wake = threading.Event()
        self._stop = threading.Event()
        self._offline_until = 0.0
        self._net_fails = 0
        self._thread: Optional[threading.Thread] = None
        self.sent_ok = 0
        self.sent_fail = 0
        self.dropped = 0
        self.last_code = None
        self.last_error = ""                       # do último envio; some quando um envio dá certo
        self.last_fail = None                      # (hora, texto) da última falha, guardada mesmo depois
        self.last_ok_ts = 0.0

    # ---------- API ----------
    def enqueue(self, payload: dict, kind: str = "", no: str = "") -> None:
        """`kind` preenchido (ex.: "heartbeat"): só o mais recente desse tipo fica na fila.

        `no` preenchido: numera o envio com o contador `seq` desse nó, gravado junto com a mensagem. Sem contador salvo
        (cartão trocado), começa pela hora em segundos: assim nunca repete um número que a plataforma já viu.
        """
        with self._db_lock:
            if no:
                r = self._db.execute("SELECT n FROM seq WHERE no=?", (no,)).fetchone()
                payload = {**payload, "seq": r[0] + 1 if r else self._seq_inicial()}
                self._db.execute("INSERT OR REPLACE INTO seq VALUES(?,?)", (no, payload["seq"]))
            if kind:
                self._db.execute("DELETE FROM outbox WHERE kind=?", (kind,))
            self._db.execute("INSERT INTO outbox(ts,payload,kind) VALUES(?,?,?)", (time.time(), json.dumps(payload), kind))
            n = self._db.execute("SELECT COUNT(*) FROM outbox").fetchone()[0]
            over = n - self._max()
            if over > 0:  # descarta os mais antigos
                self._db.execute("DELETE FROM outbox WHERE id IN (SELECT id FROM outbox ORDER BY id LIMIT ?)", (over,))
                self.dropped += over
            self._db.commit()
        self._wake.set()

    def pending(self) -> int:
        with self._db_lock:
            return self._db.execute("SELECT COUNT(*) FROM outbox").fetchone()[0]

    def start(self) -> None:
        self._stop.clear()
        self._thread = threading.Thread(target=self._run, name="outbox", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        self._wake.set()
        if self._thread:
            self._thread.join(timeout=3)
        with self._db_lock:
            self._db.close()

    # ---------- envio ----------
    def flush_once(self) -> int:
        """Processa a fila mantendo a ordem de cada dispositivo. Retorna quantos foram enviados.

        Sem rede, a fila inteira espera. Erro de um dispositivo (cota, 404, 5xx) segura só os itens dele.
        """
        sent = 0
        last_id = 0
        held = set()  # tokens com um item anterior ainda aguardando nova tentativa
        while not self._stop.is_set() and time.time() >= self._offline_until:
            with self._db_lock:
                row = self._db.execute(
                    "SELECT id,ts,payload,attempts,next_try,kind FROM outbox WHERE id>? ORDER BY id LIMIT 1",
                    (last_id,)).fetchone()
            if not row:
                break
            rid, ts, raw, attempts, next_try, kind = row
            last_id = rid
            payload = json.loads(raw)
            token = payload.get("token")
            if token in held:
                continue
            now = time.time()
            if next_try > now:
                if attempts < MAX_BLOCKING_ATTEMPTS:
                    held.add(token)
                continue
            if not kind and "ts_ms" not in payload and now - ts > LATE_S:
                payload["medido_em"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(ts))
            code, body = self._post(self._url(), payload, self._timeout())
            self.last_code = code
            if code == 0:  # sem rede: a culpa não é do item, então a fila toda espera sem marcá-lo
                delay = min(60, 5 * (2 ** min(self._net_fails, 4)))
                self._net_fails += 1
                self._offline_until = time.time() + delay
                self.sent_fail += 1
                self.last_error = f"Sem rede: {body[:200]}"
                self.last_fail = (time.time(), self.last_error)
                log.warning("%s; novo envio em %ss", self.last_error, delay)
                break
            self._net_fails = 0
            if 200 <= code < 300:
                self._delete(rid)
                self.sent_ok += 1
                self.last_ok_ts = time.time()
                self.last_error = ""
                sent += 1
                continue
            self.sent_fail += 1
            self.last_error = f"HTTP {code}: {body[:200]}"
            self.last_fail = (time.time(), self.last_error)
            if code in PERMANENT_ERRORS or (code == 404 and now - ts > NOT_FOUND_TTL_S):
                log.error("Descartado (HTTP %s): %s", code, body[:200])
                self._delete(rid)
                self.dropped += 1
                continue
            delay = min(300, 5 * (2 ** min(attempts, 6)))
            with self._db_lock:
                self._db.execute("UPDATE outbox SET attempts=attempts+1, next_try=? WHERE id=?",
                                 (time.time() + delay, rid))
                self._db.commit()
            log.warning("Falha no envio (%s); novo envio em %ss", self.last_error, delay)
            held.add(token)
        return sent

    def _delete(self, rid: int) -> None:
        with self._db_lock:
            self._db.execute("DELETE FROM outbox WHERE id=?", (rid,))
            self._db.commit()

    def _run(self) -> None:
        while not self._stop.is_set():
            try:
                self.flush_once()
            except Exception:
                log.exception("Erro no worker da fila")
            self._wake.wait(5)
            self._wake.clear()
