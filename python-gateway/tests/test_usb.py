"""XBee em adaptador USB: busca de velocidade e modo, e configuração sem tocar no coordenador."""
import json
import time
import urllib.request

from test_beesp import Base
from gongomesh import usb
from gongomesh.beesp import ErroNo
from gongomesh.simulador import S2, NoSimulado, XBeeUsbSimulado

IEEE = "0013A20041000077"
NO = "usb:" + IEEE.lower()
P0, P1 = "/dev/ttyUSB0", "/dev/ttyUSB1"


class UsbTests(Base):
    def setUp(self):
        super().setUp()
        self.at = self.gw.bridge.at
        self.at.pausa_reinicio, self.at.espera_rede = 0, 1
        self.mod = {}
        self.gw.usb.abrir = self.abre
        self.gw.usb.varrer = lambda: [{"porta": p, "nome": "FT232R", "serie": "A1", "entrada": "1-1.3"} for p in self.mod]

    def tearDown(self):
        self.gw.usb.parar()
        super().tearDown()

    def abre(self, porta, baud):
        if porta not in self.mod:
            raise OSError("sumiu")
        return self.mod[porta].abrir(baud)

    def poe(self, baud, ap, porta=P0, hv=0x42, ieee=IEEE):
        self.mod[porta] = XBeeUsbSimulado(NoSimulado(ieee, 0xFFFE, "NOVO", hv), baud, ap)
        return self.mod[porta]

    def procura(self, porta=P0, limite=20):
        self.gw.usb.testar(porta)
        return self.espera(porta, limite)

    def espera(self, porta=P0, limite=20):
        fim = time.time() + limite
        while time.time() < fim:
            e = next(p for p in self.gw.usb.lista() if p["porta"] == porta)
            if e["fase"] != "testando":
                return e
            time.sleep(0.05)
        self.fail("a busca não terminou")

    def test_modo_api_em_115200_e_nada_e_mudado(self):
        m = self.poe(115200, 1)
        antes = dict(m.no.r)
        e = self.procura()
        self.assertEqual((e["fase"], e["xbee"]["baud"], e["xbee"]["modo"], e["xbee"]["ieee"], e["xbee"]["nome"]), ("pronto", 115200, "modo API", IEEE, "NOVO"))
        self.assertEqual(m.no.r, antes)
        self.assertEqual(m.no.pendente, {})
        self.assertTrue(self.gw.link.connected)

    def test_transparente_le_e_grava_sem_mudar_o_modo(self):
        m = self.poe(9600, 0)
        self.assertEqual(self.procura()["xbee"]["modo"], "modo transparente")
        r = self.at.gravar(NO, {"ID": "1979", "NI": "SALA", "IR": "3E8"}, True)["valores"]
        self.assertEqual((int(r["ID"]["v"], 16), bytes.fromhex(r["NI"]["v"])), (0x1979, b"SALA"))
        self.assertEqual((m.no.gravado["NI"], m.no.val("IR"), m.no.val("AP")), (b"SALA", 1000, 0))
        self.assertEqual(self.gw.usb.lista()[0]["xbee"]["nome"], "SALA")
        self.assertIs(self.at.ler(NO, ["PM"])["valores"]["PM"]["existe"], False)      # XBee 3 não tem PM

    def test_troca_de_modo_e_de_velocidade_o_gateway_acompanha(self):
        m = self.poe(9600, 0)
        self.procura()
        self.at.gravar(NO, {"AP": "1", "BD": "7"}, True)
        self.assertEqual((m.no.val("AP"), m.no.val("BD"), m.no.gravado["AP"]), (1, 7, b"\x01"))
        x = self.gw.usb.lista()[0]["xbee"]
        self.assertEqual((x["baud"], x["modo"]), (115200, "modo API"))
        self.at.gravar(NO, {"AP": "0", "BD": "3"}, True)                    # e a volta
        self.assertEqual(self.gw.usb.lista()[0]["xbee"]["modo"], "modo transparente")
        self.assertEqual(m.no.gravado["AP"], b"\x00")

    def test_sem_resposta(self):
        self.poe(9600, 0)
        self.mod[P0].no.r["BD"] = (300000).to_bytes(4, "big")
        self.mod[P0].baud = lambda: 300000
        guarda, usb.BAUDS = usb.BAUDS, (9600, 115200)
        try:
            self.assertEqual(self.procura()["fase"], "mudo")
        finally:
            usb.BAUDS = guarda

    def test_porta_do_coordenador_e_porta_estranha_sao_recusadas(self):
        self.poe(9600, 0)
        self.gw.cfg["serial_port"] = P0
        with self.assertRaisesRegex(ErroNo, "coordenador"):
            self.gw.usb.testar(P0)
        with self.assertRaises(ErroNo):
            self.gw.usb.testar("/etc/passwd")
        self.assertTrue(self.gw.usb.lista()[0]["coordenador"])

    def test_adaptador_retirado_some(self):
        self.poe(9600, 1)
        self.procura()
        self.mod.clear()
        self.assertEqual(self.gw.usb.lista(), [])
        with self.assertRaisesRegex(ErroNo, "não está mais na USB"):
            self.at.ler(NO, ["ID"])

    def test_dois_adaptadores_e_o_coordenador_ao_mesmo_tempo(self):
        self.poe(9600, 1)
        self.poe(57600, 2, P1, S2, "0013A20040000088")
        self.gw.usb.testar(P0)
        self.gw.usb.testar(P1)
        self.espera(P0)
        self.espera(P1)
        self.at.gravar("usb:0013a20040000088", {"NI": "ESCAPE"}, False)
        self.assertEqual(self.mod[P1].no.r["NI"], b"ESCAPE")
        self.assertEqual(self.mod[P0].no.r["NI"], b"NOVO")
        self.assertEqual(self.at.ler("local", ["NI"])["valores"]["NI"]["v"], b"CoordGongoMESH1".hex().upper())

    def test_proibidos_e_padrao_de_fabrica(self):
        m = self.poe(115200, 1)
        self.procura()
        with self.assertRaisesRegex(ErroNo, "XCTU"):
            self.at.gravar(NO, {"NB": "1"}, False)
        original = m.no.comando

        def comando(cmd, param, aplicar):                       # RE + AC: volta a 9600 e transparente
            if cmd == "RE":
                m.no.r.update({"BD": b"\x00\x00\x00\x03", "AP": b"\x00"})
            return original(cmd, param, aplicar)
        m.no.comando = comando
        espera, self.gw.usb._espera = self.gw.usb._espera, lambda l, s=6.0: espera(l, 1.0)
        self.assertTrue(self.at.executar(NO, "RE", None)["procurando"])
        x = self.espera()["xbee"]
        self.assertEqual((x["baud"], x["modo"]), (9600, "modo transparente"))

    def test_http(self):
        self.poe(115200, 1)
        url = f"http://127.0.0.1:{self.srv.server_address[1]}"

        def post(caminho, corpo):
            q = urllib.request.Request(url + caminho, data=json.dumps(corpo).encode(), headers={"Content-Type": "application/json"})
            return json.loads(urllib.request.urlopen(q).read())
        self.assertTrue(post("/api/usb/testar", {"porta": P0})["ok"])
        self.espera()
        self.assertEqual(json.loads(urllib.request.urlopen(url + "/api/usb").read())["portas"][0]["xbee"]["no"], NO)
        self.assertTrue(post("/api/at/ler", {"no": NO, "cmds": ["ID"]})["ok"])
        self.assertEqual(json.loads(urllib.request.urlopen(url + "/api/status").read())["usb"], {P0: "FT232R"})
        self.assertIsNone(post("/api/usb/soltar", {"porta": P0})["portas"][0]["xbee"])
        self.assertFalse(post("/api/at/ler", {"no": NO, "cmds": ["ID"]})["ok"])
