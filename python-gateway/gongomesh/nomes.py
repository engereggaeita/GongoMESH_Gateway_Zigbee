"""Nomes dos dispositivos em banco de dados (SQLite, data/nomes.db).

O XBee nem sempre manda o nome: uma amostra traz só o endereço, e a resposta da pesquisa pode vir com o nome vazio.
Aqui fica o último nome conhecido de cada um, que vale até outro nome chegar e continua valendo depois de reiniciar.
O nome gravado no XBee (NI) vale mais que o digitado no cadastro.
"""
import logging
import os
import sqlite3
import threading
import time
from typing import Dict

log = logging.getLogger("gongomesh.nomes")
XBEE, CADASTRO = "xbee", "cadastro"


def limpar(nome) -> str:
    """Sem espaços nas pontas nem caracteres de controle. O XBee de fábrica responde um espaço: isso é não ter nome."""
    return "".join(c for c in str(nome or "") if c.isprintable()).strip()


class Nomes:
    def __init__(self, caminho: str):
        self._lock = threading.Lock()
        self._n: Dict[str, tuple] = {}                    # ieee(minúsculo) -> (nome, origem)
        self._db = None
        try:
            self._db = self._abrir(caminho)
        except sqlite3.DatabaseError as e:
            log.warning("nomes.db não pôde ser lido (%s): começo um novo e guardo o antigo como nomes.db.ruim", e)
            try:
                os.replace(caminho, caminho + ".ruim")
                self._db = self._abrir(caminho)
            except (OSError, sqlite3.Error) as e2:
                log.error("Os nomes só valem até reiniciar: %s", e2)
        except OSError as e:
            log.error("Os nomes só valem até reiniciar: %s", e)

    def _abrir(self, caminho: str):
        os.makedirs(os.path.dirname(caminho), exist_ok=True)
        db = sqlite3.connect(caminho, check_same_thread=False)
        try:
            with db:
                db.execute("CREATE TABLE IF NOT EXISTS dispositivos ("
                           "ieee TEXT PRIMARY KEY, nome TEXT NOT NULL, origem TEXT NOT NULL, atualizado_em INTEGER NOT NULL)")
            self._n = {i: (n, o) for i, n, o in db.execute("SELECT ieee, nome, origem FROM dispositivos")}
        except sqlite3.Error:
            db.close()
            raise
        return db

    def _grava(self, sql: str, dados: tuple) -> None:
        if self._db is None:
            return
        try:
            with self._db:
                self._db.execute(sql, dados)
        except sqlite3.Error as e:                        # disco cheio, por exemplo: o nome segue valendo na memória
            log.error("nomes.db não pôde ser gravado: %s", e)

    def de(self, ieee: str) -> str:
        with self._lock:
            return self._n.get(ieee.lower(), ("", ""))[0]

    def todos(self) -> Dict[str, str]:
        with self._lock:
            return {i: n for i, (n, _) in self._n.items()}

    def guardar(self, ieee: str, nome: str, origem: str = XBEE) -> bool:
        """Devolve True se o nome mudou. Nome vazio nunca apaga o que já se sabe."""
        ieee, nome = ieee.lower(), limpar(nome)
        with self._lock:
            antes = self._n.get(ieee)
            if not nome or antes == (nome, origem) or (antes and antes[1] == XBEE and origem != XBEE):
                return False
            self._n[ieee] = (nome, origem)
            self._grava("INSERT OR REPLACE INTO dispositivos VALUES (?, ?, ?, ?)", (ieee, nome, origem, int(time.time())))
            return not antes or antes[0] != nome

    def esquecer(self, ieee: str) -> None:
        """Só quando a pessoa apaga o nome pela tela."""
        with self._lock:
            if self._n.pop(ieee.lower(), None):
                self._grava("DELETE FROM dispositivos WHERE ieee = ?", (ieee.lower(),))

    def fechar(self) -> None:
        with self._lock:
            if self._db is not None:
                self._db.close()
                self._db = None
