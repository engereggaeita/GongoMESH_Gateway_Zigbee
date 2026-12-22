"""Comandos AT (tela Configurar XBee) e console de frames, contra o simulador."""
import json
import re
import time
import unittest
import urllib.error
import urllib.request

from test_beesp import A, B, Base
from gongomesh import comandos_at as at
from gongomesh import xbee_api as xb
from gongomesh import config as C
from gongomesh.beesp import Configurador, ErroNo, referencia


class CatalogoTests(unittest.TestCase):
    def test_catalogo_coerente(self):
        cmds = [c["cmd"] for _, _, cs in at.GRUPOS for c in cs]
        self.assertEqual(len(cmds), len(set(cmds)))
        for c in at.CATALOGO.values():
            self.assertEqual(len(c["cmd"]), 2)
            self.assertTrue(c["desc"].endswith("."), c["cmd"])
            if "padrao" in c and c["tipo"] in (at.NUM, at.BITS, at.OPCOES):
                self.assertTrue(c["min"] <= c["padrao"] <= c["max"], c["cmd"])
                at.codificar(c["cmd"], f"{c['padrao']:X}")
            for b in c.get("bits", {}):
                self.assertLessEqual(1 << b, c["max"], c["cmd"])

    def test_catalogo_para_a_tela_sem_inteiros_grandes(self):
        texto = json.dumps(at.catalogo(), ensure_ascii=False)
        self.assertFalse(re.search(r"\d{17,}[,}]", texto))
        self.assertEqual(next(c for g in at.catalogo() for c in g["comandos"] if c["cmd"] == "ID")["max"], "F" * 16)

    def test_codificar(self):
        self.assertEqual(at.codificar("ID", "1979"), bytes.fromhex("0000000000001979"))
        self.assertEqual(at.codificar("IR", "3E8"), b"\x03\xE8")
        self.assertEqual(at.codificar("NI", " BEESP 1 "), b"BEESP 1")
        self.assertEqual(at.codificar("KY", "1"), bytes(15) + b"\x01")
        for cmd, v in (("IR", "31"), ("PL", "5"), ("SM", "2"), ("ID", "1" * 17), ("ID", ""), ("ID", "0x1"), ("NI", "a,b"), ("NI", "é"), ("NI", "x" * 21), ("SH", "1"), ("WR", "1"), ("XX", "1")):
            with self.assertRaises(ErroNo, msg=f"{cmd}={v}"):
                at.codificar(cmd, v)


class ComandosTests(Base):
    def setUp(self):
        super().setUp()
        self.at = self.gw.bridge.at
        self.at.espera_rede = 1

    def pedir(self, acao, corpo):
        req = urllib.request.Request(f"http://127.0.0.1:{self.srv.server_address[1]}/api/at/{acao}", data=json.dumps(corpo).encode(), headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    def test_ler_local_e_remoto(self):
        self.assertEqual(self.at.ler("local", ["ID", "NI"])["valores"]["ID"]["v"], "0000000000001979")
        r = self.at.ler(B, ["NI", "AV"])["valores"]
        self.assertEqual(bytes.fromhex(r["NI"]["v"]), b"NO2")
        self.assertIs(r["AV"]["existe"], False)          # S2 não tem AV

    def test_gravar_remoto_confere_e_grava(self):
        r = self.at.gravar(A, {"IR": "3E8", "NI": "SALA"}, True)
        self.assertEqual(r["valores"]["IR"]["v"], "03E8")
        self.assertEqual((self.xb3.val("IR"), self.xb3.gravado["NI"]), (1000, b"SALA"))

    def test_gravar_local_usa_fila(self):
        self.at.gravar("local", {"NJ": "3C"}, False)
        self.assertEqual(self.serial.coordenador["NJ"], b"\x3C")

    def test_valor_recusado_nao_aplica_nada(self):
        with self.assertRaises(ErroNo):
            self.at.gravar(B, {"P0": "2", "IR": "3E8"}, True)      # S2 não tem PWM
        self.assertEqual(self.s2.val("IR"), 0)
        with self.assertRaises(ErroNo):
            self.at.gravar(A, {"IR": "3E8", "PL": "9"}, True)      # fora da faixa: nem envia
        self.assertEqual(self.xb3.pendente, {})

    def test_no_mudo_ao_trocar_de_rede(self):
        original = self.xb3.comando

        def comando(cmd, param, aplicar):
            r = original(cmd, param, aplicar)
            self.xb3.mudo = cmd == "AC"
            return r
        self.xb3.comando = comando
        with self.assertRaisesRegex(ErroNo, "trocado de rede"):
            self.at.gravar(A, {"ID": "1234"}, True)
        self.assertEqual(self.xb3.gravado, {})

    def test_no_que_volta_para_a_rede_e_gravado(self):
        import threading
        original = self.xb3.comando

        def comando(cmd, param, aplicar):
            r = original(cmd, param, aplicar)
            if cmd == "AC":
                self.xb3.mudo = True
                threading.Timer(0.3, lambda: setattr(self.xb3, "mudo", False)).start()
            return r
        self.xb3.comando = comando
        self.assertTrue(self.at.gravar(A, {"ID": "1234"}, True)["gravado"])
        self.assertIn("ID", self.xb3.gravado)

    def test_coordenador_protegido(self):
        for valores in ({"AP": "0"}, {"BD": "7"}, {"P3": "0"}, {"D6": "1"}, {"AO": "1"}):
            with self.assertRaisesRegex(ErroNo, "adaptador USB"):
                self.at.gravar("local", valores, False)
        for cmd, p in (("RE", None), ("R1", None), ("CB", 4)):
            with self.assertRaisesRegex(ErroNo, "adaptador USB"):
                self.at.executar("local", cmd, p)
        proprio = "0013A20041C00D00"
        self.gw.xbee = {"ieee": proprio}
        for h in ("08014150" + "00", "09014244" + "07", "08015245", "0801" + "6170" + "00", "1701" + "0" * 16 + "FFFE02" + "4150" + "00", "1701" + proprio + "FFFE02" + "5245"):
            with self.assertRaisesRegex(ErroNo, "adaptador USB", msg=h):
                self.at.frame(h)
        self.at.frame("08014150")                        # ler pode
        self.assertEqual(self.serial.coordenador["AP"], b"\x01")

    def test_acoes(self):
        self.at.executar(A, "WR", None)
        self.assertTrue(self.xb3.gravado)
        for cmd, p in (("CB", 3), ("CB", None), ("NR", True), ("ID", None)):
            with self.assertRaises(ErroNo):
                self.at.executar(A, cmd, p)

    def test_http(self):
        self.assertEqual(self.pedir("ler", {"no": "local", "cmds": ["ID"]})[1]["ok"], True)
        self.assertEqual(self.pedir("ler", {"no": "local", "cmds": "ID"})[1]["ok"], False)
        self.assertEqual(self.pedir("nada", {"no": A})[0], 404)
        self.assertEqual(self.pedir("frame", {})[0], 400)
        self.assertEqual(self.post("ler", {"no": "local"})[1]["ok"], False)      # só /api/at aceita "local"
        with urllib.request.urlopen(f"http://127.0.0.1:{self.srv.server_address[1]}/api/at") as r:
            self.assertEqual(len(json.loads(r.read())["grupos"]), len(at.GRUPOS))

    def test_console(self):
        linhas = []
        self.gw.bridge.hub.emit = lambda e, d: linhas.append((e, d))
        self.gw.link.on_tx = self.gw.bridge.on_tx
        self.at.frame("1001" + A.upper() + "FFFE0000" + "4F69")
        fim = time.time() + 2
        while time.time() < fim and sum(e == "update" for e, _ in linhas) < 3:
            time.sleep(0.02)
        textos = [d["texto"] for e, d in linhas if e == "update"]
        self.assertTrue(textos[0].startswith("7E001010") and textos[0].endswith("4F69" + textos[0][-2:]))
        self.assertTrue(any(t[6:8] == "8B" for t in textos))
        rx = next(t for t in textos if t[6:8] == "90")
        b = bytes.fromhex(rx)                            # a janela mostra o frame inteiro, com 7E, tamanho e checksum
        self.assertEqual((b[0], int.from_bytes(b[1:3], "big"), b[-1]), (0x7E, len(b) - 4, xb.checksum(b[3:-1])))
        for ruim in ("", "ZZ", "08", "2C0102", "1001" + A, "10" * 400):
            with self.assertRaises(ErroNo, msg=ruim):
                self.at.frame(ruim)

    def test_frame_do_console_nao_responde_a_outro_comando(self):
        """O console usa o mesmo número de frame que uma leitura em andamento: a leitura não pode aceitar a resposta errada."""
        self.gw.link._fid = 0
        envia = self.gw.link._write

        def intromete(dados):
            self.gw.link._write = envia
            envia(xb.at_command("CH", b"", 1))
            time.sleep(0.1)
            envia(dados)
        self.gw.link._write = intromete
        self.assertEqual(self.gw.link.at_value("NI"), b"CoordGongoMESH1")

    def temperatura(self, no=None):
        self.gw.bridge.samples.clear()
        self.serial.envia_amostra(no or self.xb3)
        fim = time.time() + 2
        while not self.gw.bridge.samples and time.time() < fim:
            time.sleep(0.01)
        return self.gw.bridge.samples[A]["beesp"]["D3"]["valor"]

    def test_mudar_a_referencia_nao_estraga_a_temperatura(self):
        C.save_devices([{"ieee": A, "nome": "NO3", "token": "t"}])
        self.cfg.configurar(A, {"pinos": {"D3": "analogico", "D4": "saida"}, "ir_ms": 0})
        self.cfg.saida(A, "D4", True)
        self.xb3.r["%V"] = b"\x0B\xB8"                       # alimentação real de 3,0 V, e não os 3,3 V nominais
        for av, ref in (("2", 3000), ("1", 2500), ("0", 1250), ("2", 3000)):
            self.at.gravar(A, {"AV": av}, False)
            self.assertEqual((self.cfg.configs[A]["vref_mv"], self.cfg.configs[A]["av"]), (ref, int(av)))
            self.assertEqual(C.load_devices()[0]["vref_mv"], ref)        # é a que a telemetria usa
            self.assertAlmostEqual(self.temperatura(), 24, delta=1.5)
        self.assertEqual(self.cfg.configs[A]["pinos"]["D4"]["valor"], 5)
        self.assertEqual(self.cfg.configs[A]["hardware"], "XBee 3")

    def test_referencia_sem_ter_lido_o_no_e_depois_de_reiniciar(self):
        self.xb3.r["D3"] = b"\x02"
        self.at.gravar(A, {"AV": "2"}, False)
        self.assertNotIn(A, self.cfg.configs)
        self.assertAlmostEqual(self.temperatura(), 24, delta=1.5)
        self.gw.bridge.config = Configurador(self.gw)
        self.assertAlmostEqual(self.temperatura(), 24, delta=1.5)

    def test_depois_de_uma_acao_a_tela_le_de_novo_e_a_referencia_fica(self):
        self.xb3.r["AV"], self.xb3.r["D3"] = b"\x01", b"\x02"
        self.cfg.ler(A)
        fila = self.gw.bridge.hub.subscribe()
        self.at.executar(A, "FR", None)
        self.assertNotIn(A, self.cfg.configs)
        self.assertIn(("nodeConfig", {"endereco64": A, "config": None}), [fila.get_nowait() for _ in range(fila.qsize())])
        self.assertAlmostEqual(self.temperatura(), 24, delta=1.5)

    def test_xbee3_nunca_cai_na_referencia_do_s2(self):
        self.assertEqual(referencia(None, None, True), 1250)
        self.assertEqual(referencia(b"\x02", None, True), 3300)
        self.assertEqual(referencia(b"\x02", b"\x0B\xB8", True), 3000)
        self.assertEqual(referencia(None, None, False), 1200)


del Base
if __name__ == "__main__":
    unittest.main()
