"""Cliente SiriNEO Things com fila persistente (SQLite) e reenvio com backoff."""
import json
import logging
import os
import sqlite3
import threading
import time
import urllib.error
import urllib.request
from typing import Callable, Optional, Tuple

log = logging.getLogger("gongomesh.sirineo")

# Códigos HTTP em que reenviar não adianta (token inválido etc.) -> descarta da fila
PERMANENT_ERRORS = {400, 401, 404}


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
        return 0, str(e)


class Outbox:
    """Fila store-and-forward: nada se perde se a internet cair ou o serviço reiniciar."""

    def __init__(self, db_path: str, url_getter: Callable[[], str], timeout_getter: Callable[[], float],
                 max_items_getter: Callable[[], int] = lambda: 5000, poster=http_post):
        os.makedirs(os.path.dirname(db_path), exist_ok=True)
        self._db = sqlite3.connect(db_path, check_same_thread=False)
        self._db_lock = threading.Lock()
        self._db.execute("""CREATE TABLE IF NOT EXISTS outbox(
            id INTEGER PRIMARY KEY AUTOINCREMENT, ts REAL, payload TEXT,
            attempts INTEGER DEFAULT 0, next_try REAL DEFAULT 0)""")
        self._db.commit()
        self._url, self._timeout, self._max = url_getter, timeout_getter, max_items_getter
        self._post = poster
        self._wake = threading.Event()
        self._stop = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self.sent_ok = 0
        self.sent_fail = 0
        self.dropped = 0
        self.last_code = None
        self.last_error = ""
        self.last_ok_ts = 0.0

    # ---------- API ----------
    def enqueue(self, payload: dict) -> None:
        with self._db_lock:
            self._db.execute("INSERT INTO outbox(ts,payload) VALUES(?,?)", (time.time(), json.dumps(payload)))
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
        """Processa os itens vencidos, na ordem. Retorna quantos foram enviados."""
        sent = 0
        while not self._stop.is_set():
            with self._db_lock:
                row = self._db.execute(
                    "SELECT id,payload,attempts FROM outbox WHERE next_try<=? ORDER BY id LIMIT 1",
                    (time.time(),)).fetchone()
            if not row:
                break
            rid, raw, attempts = row
            code, body = self._post(self._url(), json.loads(raw), self._timeout())
            self.last_code = code
            if code == 200:
                self._delete(rid)
                self.sent_ok += 1
                self.last_ok_ts = time.time()
                self.last_error = ""
                sent += 1
                continue
            self.sent_fail += 1
            self.last_error = f"HTTP {code}: {body[:200]}"
            if code in PERMANENT_ERRORS:
                log.error("Descartado (HTTP %s): %s", code, body[:200])
                self._delete(rid)
                self.dropped += 1
                continue
            # 0 (sem rede), 403 (cota), 5xx: reagenda com backoff exponencial (máx. 5 min)
            delay = min(300, 5 * (2 ** min(attempts, 6)))
            with self._db_lock:
                self._db.execute("UPDATE outbox SET attempts=attempts+1, next_try=? WHERE id=?",
                                 (time.time() + delay, rid))
                self._db.commit()
            log.warning("Falha no envio (%s); novo envio em %ss", self.last_error, delay)
            break  # preserva a ordem: não passa à frente do item que falhou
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
