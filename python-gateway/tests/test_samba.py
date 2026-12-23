"""SAMBA BLACK: relés por AT remoto contra o simulador, com um XBee PRO S2 e um XBee 3."""
import json
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import test_beesp
from gongomesh import beesp, samba
from gongomesh import config as C
from gongomesh.simulador import PRO_S2

XB3, PRO = test_beesp.A, test_beesp.B
ONZE = [1, 2, 3, 4, 9, 10, 11, 12, 13, 15, 16]


class SambaTests(test_beesp.Base):
    def setUp(self):
        super().setUp()
        self.s2.r["HV"] = bytes([PRO_S2, 0x44])
        self.s2.r.pop("D9", None)                      # não existe no firmware do S2
        self.sb = self.gw.bridge.samba
        self.sb.pausa = 0

    def test_pinos_da_brochura(self):
        self.assertEqual({r: p[0] for r, p in samba.RELES.items()},
                         {1: 6, 2: 16, 3: 7, 4: 15, 5: 8, 6: 14, 7: 9, 8: 13, 9: 20, 10: 12, 11: 19, 12: 11, 13: 18, 14: 5, 15: 17, 16: 4})
        self.assertEqual(samba.disponiveis(PRO_S2), ONZE)
        self.assertEqual(len(samba.disponiveis(0x42)), 13)

    def test_preparar_deixa_tudo_desligado_e_gravado(self):
        for nivel, off in (("baixo", 5), ("alto", 4)):
            d = self.sb.preparar(PRO, nivel)
            self.assertEqual(sorted(map(int, d["estado"]["reles"])), ONZE)
            self.assertEqual(set(d["estado"]["reles"].values()), {"desligado"})
            self.assertEqual(d["estado"]["hardware"], "XBee PRO S2")
            for r in ONZE:
                self.assertEqual(self.s2.gravado[samba.RELES[r][2]], bytes([off]))
        self.sb.rele(PRO, 1, True)
        self.assertEqual(self.s2.gravado["P0"], b"\x04")          # ligar não muda o que volta ao religar
        self.assertEqual(self.s2.val("P0"), 5)

    def test_liga_desliga_e_todos(self):
        self.sb.preparar(PRO, "baixo")
        self.assertEqual(self.sb.rele(PRO, 4, True)["estado"]["reles"]["4"], "ligado")
        self.assertEqual(self.s2.val("D5"), 4)
        self.assertEqual(set(self.sb.todos(PRO, True)["estado"]["reles"].values()), {"ligado"})
        self.assertEqual(set(self.sb.todos(PRO, False)["estado"]["reles"].values()), {"desligado"})
        for r in (5, 6, 7, 8, 14, 17, True, "1", None):
            with self.assertRaises(beesp.ErroNo):
                self.sb.rele(PRO, r, True)

    def test_xbee3_tem_13(self):
        self.assertEqual(len(self.sb.preparar(XB3, "baixo")["estado"]["reles"]), 13)

    def test_sem_resposta_nao_afirma_estado(self):
        self.sb.preparar(PRO, "baixo")
        self.s2.mudo = True
        with self.assertRaises(beesp.ErroNo):
            self.sb.rele(PRO, 1, True)
        self.assertIsNone(self.sb.estados[PRO]["reles"]["1"])
        self.s2.mudo = False
        self.assertEqual(self.sb.ler(PRO)["estado"]["reles"]["1"], "desligado")

    def test_pino_que_deixou_de_ser_saida(self):
        self.sb.preparar(PRO, "baixo")
        self.s2.r["D5"] = b"\x01"
        with self.assertRaises(beesp.ErroNo):
            self.sb.rele(PRO, 4, True)
        self.assertEqual(self.s2.val("D5"), 1)
        self.assertEqual(self.sb.ler(PRO)["estado"]["reles"]["4"], "outra")

    def test_beesp_mf_nao_mexe_na_samba(self):
        self.cfg.configurar(PRO, {"pinos": test_beesp.SAIDAS, "ir_ms": 0})
        self.sb.preparar(PRO, "baixo")
        self.assertNotIn(PRO, self.cfg.configs)
        antes = dict(self.s2.r)
        for f in (lambda: self.cfg.saida(PRO, "P1", True), lambda: self.cfg.ler(PRO),
                  lambda: self.cfg.configurar(PRO, {"pinos": test_beesp.SAIDAS, "ir_ms": 0})):
            with self.assertRaises(beesp.ErroNo):
                f()
        with self.assertRaises(beesp.Recusado):
            self.cfg.acionar(PRO, "relay1", 1)
        self.assertEqual(antes, self.s2.r)
        self.sb.soltar(PRO)
        self.assertIn("pinos", self.cfg.ler(PRO))

    def test_http_nomes_e_reinicio(self):
        self.assertTrue(self.post("samba-preparar", {"no": PRO, "nivel": "baixo"})[1]["ok"])
        r = self.post("samba-nome", {"no": PRO, "rele": 1, "nome": " Bomba "})[1]
        self.assertEqual(r["placa"]["nomes"], {"1": "Bomba"})
        self.assertEqual(self.post("samba-rele", {"no": PRO, "rele": 1, "ligar": True})[1]["placa"]["estado"]["reles"]["1"], "ligado")
        self.assertEqual(self.post("samba-rele", {"no": PRO, "rele": 1})[0], 400)
        self.assertFalse(self.post("samba-preparar", {"no": PRO, "nivel": "x"})[1]["ok"])
        self.assertFalse(self.post("samba-rele", {"no": XB3, "rele": 1, "ligar": True})[1]["ok"])
        novo = samba.Samba(self.gw, self.cfg)
        self.assertEqual(novo.placas, {PRO: {"nivel": "baixo", "nomes": {"1": "Bomba"}}})
        self.assertIsNone(novo.dados(PRO)["estado"])
        with open(os.path.join(C.DATA_DIR, "samba.json"), encoding="utf-8") as f:
            json.load(f)


if __name__ == "__main__":
    unittest.main()
