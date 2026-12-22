"""Reiniciar pelo painel: o programa inteiro (processo real, sem XBee) e só o rádio do coordenador."""
import http.client
import json
import os
import signal
import socket
import subprocess
import sys
import tempfile
import time
import unittest

from test_beesp import Base
from gongomesh import web

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JS = {"Content-Type": "application/json"}


class ProgramaTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            self.porta = s.getsockname()[1]
        env = {**os.environ, "GONGOMESH_DATA": self.tmp, "GONGOMESH_LOG": self.tmp, "GONGOMESH_CONFIG": os.path.join(self.tmp, "c.json"),
               "GONGOMESH_DEVICES": os.path.join(self.tmp, "d.json")}
        with open(env["GONGOMESH_CONFIG"], "w", encoding="utf-8") as f:
            json.dump({"web_port": self.porta, "web_host": "127.0.0.1", "web_user": "ana", "web_password": "x",
                       "serial_port": os.path.join(self.tmp, "sem-xbee")}, f)
        self.p = subprocess.Popen([sys.executable, os.path.join(RAIZ, "gongomesh_gateway.py")], env=env,
                                  stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    def tearDown(self):
        self.p.kill()
        self.p.wait()

    def pedir(self, metodo, caminho, corpo=None, **h):
        c = http.client.HTTPConnection("127.0.0.1", self.porta, timeout=3)
        try:
            c.request(metodo, caminho, corpo, h)
            r = c.getresponse()
            return r.status, r.headers, json.loads(r.read() or b"{}")
        finally:
            c.close()

    def no_ar(self, diferente=None):
        fim = time.time() + 20
        while time.time() < fim:
            try:
                i = self.pedir("GET", "/api/acesso")[2]["instancia"]
                if i != diferente:
                    return i
            except (OSError, ValueError, http.client.HTTPException):
                pass
            time.sleep(0.1)
        self.fail("o gateway não abriu")

    def test_reabre_com_o_mesmo_login_e_fecha_normalmente(self):
        antes = self.no_ar()
        self.assertEqual(self.pedir("POST", "/api/admin/reiniciar", "{}", **JS)[0], 401)
        ck = self.pedir("POST", "/api/entrar", json.dumps({"usuario": "ana", "senha": "x", "lembrar": False}), **JS)[1]["Set-Cookie"].split(";")[0]
        eventos = http.client.HTTPConnection("127.0.0.1", self.porta, timeout=3)       # painel aberto não pode segurar o reinício
        eventos.request("GET", "/events", headers={"Cookie": ck})
        for _ in range(2):
            r = self.pedir("POST", "/api/admin/reiniciar", "{}", Cookie=ck, **JS)[2]
            self.assertEqual(r, {"ok": True, "instancia": antes})
            antes = self.no_ar(diferente=antes)
        self.assertIsNone(self.p.poll())
        self.assertTrue(self.pedir("GET", "/api/acesso", Cookie=ck)[2]["dentro"])
        eventos.close()
        self.p.send_signal(signal.SIGTERM)                 # systemctl stop continua parando de verdade
        self.assertEqual(self.p.wait(timeout=15), 0)


class RadioTests(Base):
    def test_volta_com_a_rede(self):
        self.assertEqual(web.executar(self.gw, "reiniciar_radio"), {"ok": True, "voltou": True, "rede": True})

    def test_volta_sem_rede(self):
        self.serial.coordenador["AI"] = b"\x21"
        self.assertEqual(self.gw.reiniciar_radio(espera=1), {"ok": True, "voltou": True, "rede": False})

    def test_sem_quem_reabra_avisa(self):
        with self.assertRaises(ValueError):
            self.gw.reiniciar()


if __name__ == "__main__":
    unittest.main()
