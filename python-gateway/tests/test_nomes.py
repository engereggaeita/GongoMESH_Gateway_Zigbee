"""O nome de um dispositivo fica no banco e não some quando chega um pacote sem nome."""
import os
import time

from test_beesp import A, B, Base

from gongomesh import config as C
from gongomesh import xbee_api as xb
from gongomesh.dashboard import DashboardBridge, node_row
from gongomesh.nomes import CADASTRO, Nomes
from gongomesh.web import cadastrar, dados_admin

SEM = "0013a20040681fdd"               # este não existe no simulador: nunca responde


class NomesTests(Base):
    def setUp(self):
        super().setUp()
        self.b = self.gw.bridge

    def espera(self, cond):
        fim = time.time() + 4
        while not cond() and time.time() < fim:
            time.sleep(0.02)
        self.assertTrue(cond())

    def amostra(self, ieee):
        self.gw.on_frame(xb.Frame(xb.IO_SAMPLE, bytes.fromhex(ieee) + b"\x81\x60\x01\x01\x00\x00\x01\x01\x00"))

    def test_resposta_sem_nome_nao_apaga(self):
        self.b.publish_node(node_row(SEM, 0x8160, "Sala"))
        for vazio in ("", " ", "\x00"):
            self.b.publish_node(node_row(SEM, 0x8160, vazio))
        self.amostra(SEM)
        self.assertEqual(self.b.nodes[SEM]["ni"], "Sala")
        self.assertEqual(self.b.samples[SEM]["ni"], "Sala")
        self.assertEqual(self.gw.discovered[SEM.upper()]["nome"], "Sala")

    def test_vale_depois_de_reiniciar(self):
        self.b.publish_node(node_row(SEM, 0x8160, "Sala"))
        self.b.nomes.fechar()
        self.gw.bridge = self.b = DashboardBridge(self.gw)
        self.amostra(SEM)                                  # primeira notícia dele depois de reiniciar
        self.assertEqual(self.b.nodes[SEM]["ni"], "Sala")
        self.assertEqual(dados_admin(self.gw)["nomes"][SEM], "Sala")

    def test_pergunta_o_nome_de_quem_so_manda_amostra(self):
        self.amostra(A)
        self.amostra(B)
        self.espera(lambda: self.b.nodes[A]["ni"] == "NO3" and self.b.nodes[B]["ni"] == "NO2")
        self.assertEqual(self.gw.discovered[A.upper()]["nome"], "NO3")

    def test_gravar_ni_de_no_que_nunca_foi_pesquisado(self):
        self.b.at.gravar(A, {"NI": "Bomba"}, True)
        self.assertEqual(self.b.nomes.de(A), "Bomba")
        self.amostra(A)
        self.assertEqual(self.b.nodes[A]["ni"], "Bomba")

    def test_apagar_o_ni_pela_tela_volta_ao_cadastro(self):
        cadastrar(self.gw, {"ieee": A, "nome": "Do cadastro", "token": "t"})
        self.assertEqual(self.b.nomes.de(A), "Do cadastro")
        self.b.at.gravar(A, {"NI": "Bomba"}, True)
        self.assertEqual(self.b.nomes.de(A), "Bomba")
        self.b.trocar_nome(A, " ")
        self.assertEqual(self.b.nomes.de(A), "Do cadastro")

    def test_cadastro_nao_vira_nome_do_xbee(self):
        self.amostra(SEM)
        cadastrar(self.gw, {"ieee": SEM, "nome": "Um", "token": "t"})
        self.assertEqual(self.b.nodes[SEM]["ni"], "Um")
        C.save_devices([])
        cadastrar(self.gw, {"ieee": SEM, "nome": "Dois", "token": "t"})
        self.assertEqual(self.b.nodes[SEM]["ni"], "Dois")

    def test_banco_estragado_nao_derruba_o_gateway(self):
        p = os.path.join(C.DATA_DIR, "outro.db")
        with open(p, "wb") as f:
            f.write(b"isto nao e um banco" * 100)
        n = Nomes(p)
        self.assertTrue(n.guardar(A, "X", CADASTRO))
        n.fechar()
        self.assertEqual(Nomes(p).de(A), "X")
        self.assertTrue(os.path.exists(p + ".ruim"))
