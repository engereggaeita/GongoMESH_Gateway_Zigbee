"""Telas da BEESP MF: configuração remota do nó contra o simulador, passando pela serial e pelo HTTP."""
import json
import os
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from gongomesh import beesp, web
from gongomesh import config as C
from gongomesh import xbee_api as xb
from gongomesh.link import XBeeLink
from gongomesh.service import Gateway
from gongomesh.simulador import S2, NoSimulado, SerialSimulada
from gongomesh.sirineo import Outbox

A, B = "0013a20041000001", "0013a20040000002"
SAIDAS = {c: "saida" for c in beesp.DIGITAIS}


class Base(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.mkdtemp()
        C.CONFIG_PATH, C.DEVICES_PATH, C.DATA_DIR = os.path.join(tmp, "c.json"), os.path.join(tmp, "d.json"), tmp
        C.save_config({**C.DEFAULT_CONFIG, "web_port": 0, "web_host": "127.0.0.1"})
        self.xb3, self.s2 = NoSimulado(A, 0x1A2B, "NO3"), NoSimulado(B, 0x574A, "NO2", hv=S2, tipo=2)
        self.serial = SerialSimulada([self.xb3, self.s2])
        self.gw = Gateway(outbox_factory=lambda: Outbox(os.path.join(tmp, "o.db"), lambda: "", lambda: 1,
                                                        poster=lambda *a: (200, "")))
        self.gw.link = XBeeLink("sim", 9600, on_frame=self.gw.on_frame, serial_factory=lambda: self.serial)
        self.gw.link.start()
        fim = time.time() + 3
        while not self.gw.link.connected and time.time() < fim:
            time.sleep(0.01)
        self.cfg = self.gw.bridge.config
        self.cfg.timeout = 1
        self.srv = web.serve(self.gw)

    def tearDown(self):
        self.srv.shutdown()
        self.srv.server_close()
        self.gw.link.stop()
        self.gw.outbox.stop()

    def post(self, acao, corpo, tipo="application/json"):
        req = urllib.request.Request(f"http://127.0.0.1:{self.srv.server_address[1]}/api/no/{acao}",
                                     data=json.dumps(corpo).encode(), headers={"Content-Type": tipo})
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())


class PinagemTests(unittest.TestCase):
    def test_pinagem_da_brochura(self):
        self.assertEqual({p["dio"]: p["pino"] for p in beesp.PINOS.values()},
                         {"DIO11": 7, "DIO10": 6, "DIO7": 12, "DIO4": 11, "AD0": 20, "AD1": 19, "AD2": 18, "AD3": 17})
        self.assertEqual({c: beesp.PINOS[c]["rele"] for c in beesp.DIGITAIS},
                         {"P1": "HK1", "P0": "HK2", "D7": "HK3", "D4": "HK4"})

    def test_tmp36_no_ad3_com_referencia_do_modulo(self):
        self.assertEqual(beesp.leituras({"AD3": 639}, 1200)["D3"]["valor"], 25.0)   # 750 mV = 25 °C
        self.assertEqual(beesp.leituras({"AD3": 614}, 1250)["D3"]["valor"], 25.0)


class ConfigTests(Base):
    def test_quatro_funcoes(self):
        r = self.cfg.configurar(A, {"pinos": {**SAIDAS, "D0": "analogico", "D3": "analogico"}, "ir_ms": 5000, "gravar": True})
        self.assertEqual([self.xb3.val(c) for c in ("P0", "P1", "D4", "D7", "D0", "D3")], [4, 4, 4, 4, 2, 2])
        self.assertEqual((self.xb3.val("IR"), self.xb3.val("IC")), (5000, 0))
        self.assertEqual(self.xb3.gravado["P0"], b"\x04")
        self.assertEqual(r["config"]["pinos"]["P0"]["modo"], "saida")
        self.cfg.configurar(A, {"pinos": {c: "entrada" for c in beesp.DIGITAIS}, "ir_ms": 0})
        self.assertEqual(self.xb3.val("IC"), 1 << 4 | 1 << 7 | 1 << 10 | 1 << 11)
        self.cfg.configurar(A, {"pinos": {"P0": "pwm", "P1": "pwm"}, "ir_ms": 0})
        self.assertEqual((self.xb3.val("P0"), self.xb3.val("P1"), self.xb3.val("IC")), (2, 2, 1 << 4 | 1 << 7))
        self.cfg.pwm(A, "P0", 50)
        self.assertEqual((self.xb3.val("M0"), self.xb3.val("M1")), (512, 0))

    def test_so_envia_o_que_muda_e_preserva_saida_ligada(self):
        self.cfg.configurar(A, {"pinos": SAIDAS, "ir_ms": 0})
        self.cfg.saida(A, "D4", True)
        r = self.cfg.configurar(A, {"pinos": SAIDAS, "ir_ms": 1000})
        self.assertEqual(r["comandos"], ["IR=03E8"])
        self.assertEqual(self.xb3.val("D4"), 5)

    def test_pull_up_ligado_sem_mexer_nos_outros_bits(self):
        self.xb3.r["PR"] = (1 << 9).to_bytes(2, "big")
        self.cfg.configurar(A, {"pinos": {"D7": "entrada"}, "ir_ms": 0})
        self.assertEqual(self.xb3.val("PR"), 1 << 9 | 1 << 13)      # DIO7 é o bit 13 no PR

    def test_pwm_recusado_no_modulo_antigo_sem_alterar_nada(self):
        antes = dict(self.s2.r)
        with self.assertRaisesRegex(beesp.ErroNo, "não tem saída PWM"):
            self.cfg.configurar(B, {"pinos": {"P0": "pwm", "D4": "saida"}, "ir_ms": 0})
        self.assertEqual(self.s2.r, antes)
        self.cfg.configurar(B, {"pinos": SAIDAS, "ir_ms": 0})        # as outras funções seguem valendo
        self.assertEqual(self.s2.val("P1"), 4)

    def test_falha_no_meio_nao_aplica_nada(self):
        original = self.xb3.comando
        self.xb3.comando = lambda c, p, a: (3, b"") if c == "D7" and p else original(c, p, a)
        with self.assertRaisesRegex(beesp.ErroNo, "não foi concluída"):
            self.cfg.configurar(A, {"pinos": SAIDAS, "ir_ms": 0})
        self.assertEqual(self.xb3.val("P1"), 0)

    def test_saida_so_no_pino_configurado(self):
        with self.assertRaisesRegex(beesp.ErroNo, "não está configurado"):
            self.cfg.saida(A, "D4", True)
        self.assertEqual(self.xb3.val("D4"), 0)

    def test_no_mudo(self):
        self.xb3.mudo = True
        with self.assertRaisesRegex(beesp.ErroNo, "não respondeu"):
            self.cfg.ler(A)

    def test_botao_chega_na_hora_e_leitura_sob_demanda(self):
        self.cfg.configurar(A, {"pinos": {"D4": "entrada", "D3": "analogico"}, "ir_ms": 0})
        self.serial.botao(self.xb3, "D4", True)
        fim = time.time() + 2
        while A not in self.gw.bridge.samples and time.time() < fim:
            time.sleep(0.01)
        self.assertEqual(self.gw.bridge.samples[A]["digitalPorts"]["DIO4"], 0)
        self.gw.bridge.samples.clear()
        self.cfg.amostrar(A)
        self.assertAlmostEqual(self.gw.bridge.samples[A]["beesp"]["D3"]["valor"], 24, delta=2)


class SinalTests(Base):
    def test_sinal_do_no(self):
        self.assertEqual(self.cfg.sinal(A), {"respondeu": True, "dbm": -52})
        self.xb3.r["DB"] = b"\x00"
        self.assertEqual(self.cfg.sinal(A), {"respondeu": True, "dbm": None})
        self.xb3.mudo = True
        self.assertEqual(self.cfg.sinal(A), {"respondeu": False, "dbm": None})

    def test_nao_atrapalha_uma_configuracao_em_andamento(self):
        with self.cfg._lock:
            antes = time.time()
            self.assertEqual(self.cfg.sinal(A), {"ocupado": True})
            self.assertLess(time.time() - antes, 0.5)


class TelemetriaTests(Base):
    def test_temperatura_do_ad3_vai_certa_para_a_plataforma(self):
        C.save_devices([{"ieee": A, "nome": "NO3", "token": "t"}])
        enviados = []
        self.gw.outbox.enqueue = enviados.append
        self.cfg.configurar(A, {"pinos": {"D2": "analogico", "D3": "analogico"}, "ir_ms": 0})
        self.assertEqual(C.load_devices()[0]["vref_mv"], 1250)
        self.serial.envia_amostra(self.xb3)
        fim = time.time() + 2
        while not enviados and time.time() < fim:
            time.sleep(0.01)
        self.assertAlmostEqual(enviados[0]["temperature"], 24, delta=1.5)
        self.assertNotIn("humidity", enviados[0])

    def amostra(self, enviados, no=None):
        enviados.clear()
        self.serial.envia_amostra(no or self.xb3)
        fim = time.time() + 2
        while not enviados and time.time() < fim:
            time.sleep(0.01)
        return enviados[0] if enviados else None

    def cadastrar(self, **k):
        C.save_devices([{"ieee": A, "nome": "NO3", "token": "t", **k}])
        enviados = []
        self.gw.outbox.enqueue = enviados.append
        return enviados

    def test_todas_as_leituras_da_placa(self):
        enviados = self.cadastrar()
        self.cfg.configurar(A, {"pinos": {"D0": "analogico", "D1": "analogico", "D2": "analogico", "D3": "analogico",
                                          "P1": "saida", "P0": "entrada", "D7": "saida", "D4": "entrada"}, "ir_ms": 0})
        self.cfg.saida(A, "D7", True)
        self.assertEqual({k: v for k, v in enviados[-1].items() if k not in ("token", "gateway", "zigbee_ieee", "nome", "pan_id")}, {"relay1": 0, "relay3": 1})
        self.xb3.pressionado = {"D4"}
        p, tela = self.amostra(enviados), self.gw.bridge.samples[A]["beesp"]
        self.assertEqual([p.get(k) for k in ("relay1", "relay2", "relay3", "relay4", "button1", "button2", "button3", "button4")],
                         [0, None, 1, None, None, 0, 1, None])
        self.assertEqual((p["pot1_pct"], p["pot2_pct"], p["luminosity_pct"]), tuple(tela[c]["valor"] for c in ("D1", "D0", "D2")))

    def test_modo_desconhecido_fica_de_fora_ate_o_gateway_ler_o_no(self):
        enviados = self.cadastrar()
        self.xb3.r["D4"] = b"\x05"
        p = self.amostra(enviados)
        self.assertFalse([k for k in p if k.startswith(("relay", "button"))])
        fim = time.time() + 5
        while A not in self.cfg.configs and time.time() < fim:
            time.sleep(0.01)
        self.assertEqual(self.amostra(enviados)["relay4"], 1)

    def test_botao_nao_espera_o_intervalo_minimo(self):
        enviados = self.cadastrar(min_interval_s=60)
        self.cfg.configurar(A, {"pinos": {"D4": "entrada"}, "ir_ms": 0})
        self.assertEqual(self.amostra(enviados)["button3"], 0)
        self.xb3.pressionado = {"D4"}
        self.assertEqual(self.amostra(enviados)["button3"], 1)
        self.xb3.pressionado = set()
        self.assertEqual(self.amostra(enviados)["button3"], 0)
        self.assertIsNone(self.amostra(enviados))

    def test_canal_de_outro_sensor_e_troca_de_nomes(self):
        enviados = self.cadastrar(adc_hum="AD2")
        self.gw.cfg["telemetria_campos"] = {"pot1_pct": "nivel", "pot2_pct": ""}
        self.cfg.configurar(A, {"pinos": {"D0": "analogico", "D1": "analogico", "D2": "analogico"}, "ir_ms": 0})
        p = self.amostra(enviados)
        self.assertIn("humidity", p)
        self.assertIn("nivel", p)
        self.assertFalse({"luminosity_pct", "pot1_pct", "pot2_pct"} & set(p))


class HttpTests(Base):
    def test_fluxo_e_estado(self):
        self.assertTrue(self.post("configurar", {"no": A, "pinos": SAIDAS, "ir_ms": 0, "gravar": False})[1]["ok"])
        self.assertTrue(self.post("saida", {"no": A, "pino": "P1", "ligar": True})[1]["ok"])
        self.assertEqual(self.xb3.val("P1"), 5)
        with urllib.request.urlopen(f"http://127.0.0.1:{self.srv.server_address[1]}/api/painel") as r:
            p = json.loads(r.read())
        self.assertEqual(p["configs"][A]["pinos"]["P1"]["valor"], 5)

    def test_pedidos_invalidos(self):
        self.assertEqual(self.post("saida", {"no": A, "pino": "P1", "ligar": True}, "text/plain")[0], 415)
        self.assertEqual(self.post("ler", {})[0], 400)
        self.assertEqual(self.post("ler", [])[0], 400)
        for corpo in ({"no": "x"}, {"no": A, "pinos": {"D4": "pwm"}}, {"no": A, "pinos": {"BD": "saida"}},
                      {"no": A, "pinos": SAIDAS, "ir_ms": 10}, {"no": A, "pinos": SAIDAS, "ir_ms": "5"}):
            self.assertFalse(self.post("configurar", corpo)[1]["ok"], corpo)
        self.assertFalse(self.post("pwm", {"no": A, "pino": "P0", "pct": 150})[1]["ok"])

    def test_respostas_remotas_nao_se_misturam_com_as_locais(self):
        f = xb.Frame(xb.REMOTE_AT_RESPONSE, b"\x07" + bytes.fromhex(A) + b"\x1A\x2BIR\x00\x13\x88")
        r = xb.parse_remote_at_response(f)
        self.assertEqual((r.frame_id, r.ieee, r.command, r.status, r.value), (7, A.upper(), "IR", 0, b"\x13\x88"))
        self.assertIsNone(xb.parse_at_response(f))


if __name__ == "__main__":
    unittest.main()
