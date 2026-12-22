import http.client
import json
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from gongomesh import acesso, web
import test_core

JS = {"Content-Type": "application/json"}


class LoginTests(unittest.TestCase):
    def setUp(self):
        test_core.WebTests.setUp(self)
        self.gw.cfg["web_user"], self.gw.cfg["web_password"] = "josé", "ação"
        self.agora = 1000.0
        web.Handler.acesso = acesso.Acesso(lambda: self.gw.cfg, agora=lambda: self.agora)
        web.Handler.acesso._sessoes = {}

    tearDown = test_core.WebTests.tearDown

    def pedir(self, metodo, caminho, corpo=None, **h):
        c = http.client.HTTPConnection("127.0.0.1", self.srv.server_address[1], timeout=5)
        c.request(metodo, caminho, corpo, {k.replace("_", "-"): v for k, v in h.items()})
        r = c.getresponse()
        dados = r.read().decode("utf-8", "replace")
        c.close()
        return r.status, r.headers, dados

    def entrar(self, senha="ação", lembrar=False, usuario="josé"):
        return self.pedir("POST", "/api/entrar", json.dumps({"usuario": usuario, "senha": senha, "lembrar": lembrar}), **{"Content-Type": "application/json"})

    def cookie(self, **k):
        return self.entrar(**k)[1]["Set-Cookie"].split(";")[0]

    def test_everything_but_login_needs_session(self):
        for p in ("/", "/home.html", "/admin", "/home-classico.html", "/Login.HTML", "/painel/../home.html"):
            st, h, _ = self.pedir("GET", p)
            self.assertEqual((st, h["Location"].split("?")[0]), (303, "/login.html"), p)
        for p in ("/api/painel", "/api/admin", "/api/status", "/api/devices", "/events", "/portas", "/healthz", "/painel/painel.js", "/logo.png"):
            st, h, _ = self.pedir("GET", p)
            self.assertEqual((st, h["WWW-Authenticate"]), (401, None), p)
        for p in ("/api/no/ler", "/socket/emit"):
            self.assertEqual(self.pedir("POST", p, "{}", **JS)[0], 401, p)
        for p in ("config", "cadastrar", "excluir", "acao"):
            self.assertEqual(self.pedir("POST", "/api/admin/" + p, "{}", **JS)[0], 401, p)

    def test_login_page_assets_are_public(self):
        for p in web.PUBLICOS:
            self.assertEqual(self.pedir("GET", p)[0], 200, p)

    def test_login_opens_panel_and_admin(self):
        ck = self.cookie()
        for p in ("/home.html", "/api/admin", "/api/painel"):
            self.assertEqual(self.pedir("GET", p, Cookie=ck)[0], 200, p)
        self.assertEqual(self.pedir("GET", "/admin", Cookie=ck)[1]["Location"], "/home.html#admin")

    def test_wrong_password_and_old_logins_are_refused(self):
        self.assertEqual(self.entrar("acao")[0], 401)
        self.assertEqual(self.entrar("engebot", usuario="engebot")[0], 401)
        self.assertIsNone(self.entrar("acao")[1]["Set-Cookie"])
        import base64
        b = "Basic " + base64.b64encode("josé:ação".encode()).decode()
        self.assertEqual(self.pedir("GET", "/api/status", Authorization=b)[0], 401)

    def test_login_requires_json(self):
        self.assertEqual(self.pedir("POST", "/api/entrar", "usuario=a", **{"Content-Type": "text/plain"})[0], 415)
        self.assertEqual(self.pedir("POST", "/api/entrar", "[]", **JS)[0], 400)

    def test_waits_after_five_errors(self):
        for _ in range(5):
            self.entrar("x")
        self.assertEqual(self.entrar()[0], 429)
        self.agora += 31
        self.assertEqual(self.entrar()[0], 200)

    def test_logout_expiry_and_password_change_end_session(self):
        ck = self.cookie()
        self.pedir("POST", "/sair", Cookie=ck)
        self.assertEqual(self.pedir("GET", "/api/status", Cookie=ck)[0], 401)
        curta, longa = self.cookie(), self.cookie(lembrar=True)
        self.agora += 13 * 3600
        self.assertEqual([self.pedir("GET", "/api/status", Cookie=c)[0] for c in (curta, longa)], [401, 200])
        self.gw.cfg["web_password"] = "outra"
        self.assertEqual(self.pedir("GET", "/api/status", Cookie=longa)[0], 401)

    def test_session_survives_restart_without_storing_the_code(self):
        ck = self.cookie()
        with open(web.Handler.acesso._arquivo, encoding="utf-8") as f:
            self.assertNotIn(ck.split("=")[1], f.read())
        web.Handler.acesso = acesso.Acesso(lambda: self.gw.cfg, agora=lambda: self.agora)
        self.assertEqual(self.pedir("GET", "/api/status", Cookie=ck)[0], 200)

    def test_open_when_no_user_configured(self):
        self.gw.cfg["web_user"] = ""
        self.assertEqual(self.pedir("GET", "/api/admin")[0], 200)


if __name__ == "__main__":
    unittest.main()
