"""Login do painel: confere usuário e senha no servidor e guarda a sessão em um cookie.

O cookie leva um código aleatório; em data/sessoes.json fica só o resumo dele (HMAC com usuário e senha), então
trocar a senha encerra todas as sessões e reiniciar o serviço não derruba quem está usando.
"""
import hashlib
import hmac
import json
import os
import secrets
import threading
import time

from . import config as C

COOKIE = "gm_sessao"
CURTA_S = 12 * 3600          # sem "Lembrar-me": até fechar o navegador, no máximo 12 h
LONGA_S = 30 * 24 * 3600     # com "Lembrar-me"
MAX_ERROS = 5                # senhas erradas seguidas, por endereço, antes da espera
ESPERA_S = 30
MAX_SESSOES = 200


class Acesso:
    def __init__(self, cfg, agora=time.time):
        self._cfg = cfg                       # função que devolve a configuração atual
        self._agora = agora
        self._lock = threading.Lock()
        self._erros = {}                      # ip -> (quantos, horário do último)
        self._arquivo = os.path.join(C.DATA_DIR, "sessoes.json")
        try:
            with open(self._arquivo, encoding="utf-8") as f:
                self._sessoes = {str(k): float(v) for k, v in json.load(f).items()}   # resumo -> validade
        except (OSError, ValueError, TypeError, AttributeError):
            self._sessoes = {}

    def exigido(self) -> bool:
        return bool(self._cfg().get("web_user"))

    def _resumo(self, codigo: str) -> str:
        cfg = self._cfg()
        chave = json.dumps([cfg.get("web_user", ""), cfg.get("web_password", "")]).encode()
        return hmac.new(chave, codigo.encode(), hashlib.sha256).hexdigest()

    def _salvar(self) -> None:
        C._atomic_write(self._arquivo, self._sessoes, private=True)

    def valida(self, codigo: str) -> bool:
        if not self.exigido():
            return True
        if not codigo:
            return False
        with self._lock:
            return self._sessoes.get(self._resumo(codigo), 0) > self._agora()

    def espera(self, ip: str) -> int:
        """Segundos que este endereço ainda precisa esperar antes de tentar de novo."""
        with self._lock:
            n, ultimo = self._erros.get(ip, (0, 0))
        return max(0, round(ultimo + ESPERA_S - self._agora())) if n >= MAX_ERROS else 0

    def entrar(self, usuario: str, senha: str, lembrar: bool, ip: str):
        """Devolve (código da sessão, duração em s) ou None se usuário ou senha não conferem."""
        cfg, agora = self._cfg(), self._agora()
        certo = hmac.compare_digest(usuario.encode(), cfg.get("web_user", "").encode())
        certo &= hmac.compare_digest(senha.encode(), cfg.get("web_password", "").encode())
        with self._lock:
            if not certo:
                self._erros = {k: v for k, v in self._erros.items() if v[1] + ESPERA_S > agora}
                self._erros[ip] = (self._erros.get(ip, (0, 0))[0] + 1, agora)
                return None
            self._erros.pop(ip, None)
            codigo, dura = secrets.token_urlsafe(32), LONGA_S if lembrar else CURTA_S
            vivas = sorted(((k, v) for k, v in self._sessoes.items() if v > agora), key=lambda x: x[1])
            self._sessoes = dict(vivas[-(MAX_SESSOES - 1):])
            self._sessoes[self._resumo(codigo)] = agora + dura
            self._salvar()
        return codigo, dura

    def sair(self, codigo: str) -> None:
        with self._lock:
            if codigo and self._sessoes.pop(self._resumo(codigo), None) is not None:
                self._salvar()
