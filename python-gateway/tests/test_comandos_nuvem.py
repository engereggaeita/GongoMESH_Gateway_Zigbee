"""Contrato v1.2 com a SiriNEO Things, contra uma plataforma simulada em HTTP e nós simulados na serial."""
import json
import os
import sys
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from gongomesh import __version__, comandos_nuvem, web
from gongomesh import config as C
from gongomesh.link import XBeeLink
from gongomesh.service import Gateway
from gongomesh.simulador import S2, NoSimulado, SerialSimulada
from gongomesh.sirineo import Outbox

A, B = "0013A20041000001", "0013A20040000002"
TOKEN = "sneo_gw_teste"


class Plataforma:
    """Entrega os comandos até serem confirmados, como o contrato prevê."""

    def __init__(self):
        self.comandos, self.confirmados, self.telemetria, self.pedidos = [], [], [], []
        self.codigo_busca, self.codigo_conf, self.cab, self.adianta, self.intervalo = 200, [], {}, 0, 1
        self.conexoes = set()
        p = self

        class H(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def responde(self, cod, obj):
                d = json.dumps(obj).encode()
                self.send_response(cod)
                for k, v in {**p.cab, "Content-Length": str(len(d))}.items():
                    self.send_header(k, v)
                self.end_headers()
                self.wfile.write(d)

            def do_GET(self):
                p.conexoes.add(self.client_address)
                p.pedidos.append((time.monotonic(), self.path, self.headers.get("Authorization")))
                self.responde(p.codigo_busca, {"agora_ms": p.agora(), "intervalo_s": p.intervalo, "comandos": p.comandos[:10]})

            def do_POST(self):
                corpo = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                if self.path == "/api/telemetria":
                    p.telemetria.append(corpo)
                    return self.responde(200, {})
                cid = int(self.path.split("/")[-2])
                cod = p.codigo_conf.pop(0) if p.codigo_conf else 200
                p.confirmados.append((cid, cod, corpo, self.headers.get("Authorization")))
                if cod == 200:
                    p.comandos = [c for c in p.comandos if c["id"] != cid]
                self.responde(cod, {"agora_ms": p.agora(), "estado": "confirmado", "ja_registrado": False})

            def log_message(self, *a):
                pass

        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
        self.srv.daemon_threads = True
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.srv.server_address[1]}/api/telemetria"

    def agora(self):
        return int(time.time() * 1000) + self.adianta

    def comando(self, cid, saida, valor, no=A, prazo=60000, **k):
        c = {"id": cid, "zigbee_ieee": no, "saida": saida, "valor": valor, "criado_em": 1000 + cid, "expira_em": self.agora() + prazo, **k}
        self.comandos.append(c)
        return c

    def resultado(self, cid):
        return [c for i, cod, c, _ in self.confirmados if i == cid and cod == 200]


def espera(f, s=6.0):
    fim = time.monotonic() + s
    while time.monotonic() < fim:
        if f():
            return True
        time.sleep(0.01)
    return False


class Base(unittest.TestCase):
    ligado = True

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        C.CONFIG_PATH, C.DEVICES_PATH, C.DATA_DIR = (os.path.join(self.tmp, x) for x in ("c.json", "d.json", "dados"))
        self.p = Plataforma()
        C.save_config({**C.DEFAULT_CONFIG, "token": TOKEN, "sirineo_url": self.p.url, "comandos_ativo": self.ligado, "telemetria_v11": self.ligado})
        C.save_devices([{"ieee": A, "nome": "NO3", "token": "sneo_dev_a", "tipo": "sensor"}, {"ieee": B, "nome": "NO2", "token": "sneo_dev_b"}])
        self.no, self.s2 = NoSimulado(A, 0x1A2B, "NO3"), NoSimulado(B, 0x574A, "NO2", hv=S2, tipo=2)
        self.no.r.update({"P1": b"\x04", "P0": b"\x02", "D7": b"\x03", "D4": b"\x03", "D3": b"\x02", "D8": b"\x04", "P2": b"\x04"})
        self.escritas = []
        self.serial = SerialSimulada([self.no, self.s2])
        self.abrir()

    def abrir(self):
        self.gw = Gateway()
        self.gw.link = XBeeLink("sim", 9600, on_frame=self.gw.on_frame, serial_factory=lambda: self.serial)
        self.gw.bridge.config.timeout = 0.3
        original = self.no.comando
        if not self.escritas:
            def anota(cmd, param, aplicar):
                if param:
                    self.escritas.append((cmd, param[-1]))
                return original(cmd, param, aplicar)
            self.no.comando = anota
        self.gw.link.start()
        self.assertTrue(espera(lambda: self.gw.link.connected))

    def tearDown(self):
        self.gw.stop()
        self.p.srv.shutdown()
        self.p.srv.server_close()

    def ligar(self):
        self.gw.outbox.start()
        self.gw.nuvem.start()

    def confirma(self, cid, ok, estado, motivo):
        self.assertTrue(espera(lambda: self.p.resultado(cid)), f"comando {cid} sem confirmação")
        r = self.p.resultado(cid)[0]
        self.assertEqual((r["ok"], r["estado_lido"], r["motivo"]), (ok, estado, motivo))
        self.assertAlmostEqual(r["executado_em"], self.p.agora(), delta=8000)


class ComandosTests(Base):
    def test_aciona_le_de_volta_e_confirma(self):
        self.p.comando(1, "relay1", 1)
        self.p.comando(2, "pwm0", 40)
        self.p.comando(3, "rgb_r", 1)
        self.p.comando(4, "rgb_g", 1)
        with mock.patch.object(self.gw.outbox, "enqueue"):
            self.gw.bridge.config.ler(A.lower())
        self.ligar()
        for cid, v in ((1, 1), (2, 40), (3, 1), (4, 1)):
            self.confirma(cid, True, v, None)
        self.assertEqual([self.no.val(c) for c in ("P1", "M0", "D8", "P2")], [5, 409, 5, 5])
        self.assertEqual([c for c, _ in self.escritas], ["P1", "M0", "D8", "P2"])            # na ordem
        self.assertEqual({a for *_, a in self.p.confirmados} | {a for *_, a in self.p.pedidos}, {"Bearer " + TOKEN})
        self.assertTrue(espera(lambda: len(self.p.telemetria) >= 4))
        t = [{k: x.get(k) for k in ("origem", "relay1", "pwm0_pct", "rgb_r", "rgb_g")} for x in self.p.telemetria]
        self.assertEqual(t, [{"origem": "comando", "relay1": 1, "pwm0_pct": p, "rgb_r": r, "rgb_g": g} for p, r, g in ((0, 0, 0), (40, 0, 0), (40, 1, 0), (40, 1, 1))])

    def test_depois_de_acionar_vao_todas_as_saidas(self):
        cfg, no = self.gw.bridge.config, A.lower()
        self.no.r.update({"D7": b"\x04", "P2": b"\x05"})
        cfg.ler(no)
        env = []
        self.gw.outbox.enqueue = lambda p, no="": env.append(p)
        todas = {"relay1": 1, "relay3": 0, "pwm0_pct": 0, "rgb_r": 0, "rgb_g": 1}

        def ultimo():
            self.assertEqual((env[-1]["origem"], env[-1]["io4_modo"]), ("comando", "entrada"))
            self.assertFalse([k for k in env[-1] if k.startswith(("button", "relay2", "relay4", "pwm1", "temp"))])
            return {k: env[-1].get(k) for k in todas}
        cfg.saida(no, "P1", True)                              # pelo painel
        self.assertEqual(ultimo(), todas)
        cfg.pwm(no, "P0", 25)
        self.assertEqual(ultimo(), {**todas, "pwm0_pct": 25})
        cfg.acionar(no, "rgb_r", 1)                            # pela plataforma
        self.assertEqual(ultimo(), {**todas, "pwm0_pct": 25, "rgb_r": 1})
        self.gw.bridge.at.gravar(no, {"P2": "4"}, False)       # pela tela Configurar XBee
        self.assertEqual(ultimo(), {**todas, "pwm0_pct": 25, "rgb_r": 1, "rgb_g": 0})
        self.gw.cfg["telemetria_v11"] = False                  # formato anterior: todos os relés, sem os campos novos
        self.gw.outbox.enqueue = env.append
        cfg.acionar(no, "relay3", 1)
        self.assertEqual({k: v for k, v in env[-1].items() if k not in ("token", "gateway", "zigbee_ieee", "nome", "pan_id")}, {"relay1": 1, "relay3": 1})

    def test_no_nunca_lido_manda_o_resto_em_seguida(self):
        env = []
        self.gw.outbox.enqueue = lambda p, no="": env.append(p)
        self.gw.bridge.config.saida(A.lower(), "P1", True)
        self.assertEqual((env[0]["relay1"], "rgb_r" in env[0]), (1, False))
        self.assertTrue(espera(lambda: env[-1].get("rgb_r") == 0 and env[-1]["relay1"] == 1))

    def test_sem_is_vai_ao_menos_o_que_mudou(self):
        self.gw.bridge.config.ler(A.lower())
        env, real = [], self.gw.link.remote_at_wait
        self.gw.outbox.enqueue = lambda p, no="": env.append(p)
        with mock.patch.object(self.gw.link, "remote_at_wait", side_effect=lambda i, c, *a, **k: None if c == "IS" else real(i, c, *a, **k)):
            self.assertEqual(self.gw.bridge.config.acionar(A.lower(), "relay1", 1), 1)
        self.assertEqual((env[-1]["relay1"], "rgb_r" in env[-1]), (1, False))

    def test_erro_de_dns_aparece_e_fica_guardado(self):
        import socket
        o, n = self.gw.outbox, self.gw.nuvem
        texto = "não foi possível resolver 127.0.0.1"
        o.enqueue({"token": "x"})
        cli = comandos_nuvem.Cliente(self.gw)
        with mock.patch("socket.getaddrinfo", side_effect=socket.gaierror(-3, "Temporary failure in name resolution")):
            o.flush_once()
            n.buscar(cli)
        s = self.gw.status()
        self.assertIn(texto, s["sirineo"]["erro"])
        self.assertIn(texto, s["comandos"]["erro"])
        o._offline_until = 0
        o.flush_once()
        n.buscar(cli)
        s = self.gw.status()
        self.assertEqual((s["sirineo"]["erro"], s["comandos"]["erro"]), ("", ""))
        self.assertIn(texto, s["sirineo"]["falha"][1])
        self.assertIn(texto, s["comandos"]["falha"][1])
        cli.fechar()

    def test_todo_percentual_volta_igual(self):
        for pct in range(101):
            self.assertEqual(self.gw.bridge.config.acionar(A.lower(), "pwm0", pct), pct)

    def test_recusas(self):
        self.no.r["SM"] = b"\x04"
        casos = [("relay2", 1, A, "pino_em_outro_modo"), ("pwm1", 10, A, "pino_em_outro_modo"), ("rgb_r", 1, A, "pino_em_outro_modo"),
                 ("rgb_b", 1, A, "saida_invalida"), ("led_red", 1, A, "saida_invalida"), ("relay1", 2, A, "valor_invalido"),
                 ("relay1", True, A, "valor_invalido"), ("pwm0", 40.5, A, "valor_invalido"), ("pwm0", 101, A, "valor_invalido"),
                 ("relay1", 1, "0013A200FFFFFFFF", "no_desconhecido")]
        for i, (saida, valor, no, motivo) in enumerate(casos, 1):
            with self.subTest(saida=saida, valor=valor):
                r = self.gw.nuvem.executar({**self.p.comando(i, saida, valor, no), "zigbee_ieee": no})
                self.assertEqual(r, (False, None, motivo))
        self.assertEqual(self.escritas, [])

    def test_no_mudo_e_timeout_com_uma_retentativa(self):
        self.no.mudo = True
        c = self.p.comando(1, "relay1", 1)
        with mock.patch.object(self.gw.link, "remote_at_wait", wraps=self.gw.link.remote_at_wait) as m:
            self.assertEqual(self.gw.nuvem.executar(c), (False, None, "erro_radio"))
            self.assertEqual(m.call_count, 2)
        with mock.patch.object(self.gw.link, "remote_at_wait", return_value=None) as m:
            self.assertEqual(self.gw.nuvem.executar(c), (False, None, "timeout_radio"))
            self.assertEqual(m.call_count, 2)

    def test_acionou_mas_nao_leu_de_volta(self):
        real, n = self.gw.link.remote_at_wait, []

        def falha_na_terceira(*a, **k):
            n.append(1)
            return None if len(n) == 3 else real(*a, **k)
        with mock.patch.object(self.gw.link, "remote_at_wait", side_effect=falha_na_terceira):
            self.assertEqual(self.gw.nuvem.executar(self.p.comando(1, "relay1", 1)), (True, None, None))
        self.assertEqual(self.no.val("P1"), 5)

    def test_ocupado(self):
        cfg = self.gw.bridge.config
        cfg._lock = mock.Mock(acquire=mock.Mock(return_value=False))
        self.assertEqual(self.gw.nuvem.executar(self.p.comando(1, "relay1", 1)), (False, None, "ocupado"))

    def test_vencido_pelo_relogio_da_plataforma(self):
        self.p.adianta = 3_600_000                             # o Raspberry está uma hora atrasado
        self.p.comando(1, "relay1", 1, prazo=-1)
        self.p.comando(2, "relay1", 0, prazo=60000)
        self.ligar()
        self.confirma(2, True, 0, None)
        self.assertTrue(self.p.resultado(1)[0]["motivo"] in ("expirado", "substituido"))
        self.assertEqual(self.escritas, [("P1", 4)])

    def test_vence_enquanto_espera_o_radio(self):
        c = self.p.comando(1, "relay1", 1)
        real = self.gw.link.remote_at_wait

        def demora(*a, **k):
            c["expira_em"] = 1
            return real(*a, **k)
        with mock.patch.object(self.gw.link, "remote_at_wait", side_effect=demora):
            self.assertEqual(self.gw.nuvem.executar(c), (False, None, "expirado"))
        self.assertEqual(self.escritas, [])

    def test_mesma_saida_so_o_ultimo(self):
        n = self.gw.nuvem
        for c in (self.p.comando(1, "relay1", 1), self.p.comando(2, "pwm0", 10), self.p.comando(3, "relay1", 0)):
            n.receber(c)
        self.assertEqual([c["id"] for c in n.fila], [2, 3])
        self.ligar()
        self.confirma(1, False, None, "substituido")
        self.confirma(3, True, 0, None)
        self.assertEqual(self.escritas, [("M0", 102), ("P1", 4)])

    def test_repetido_nao_aciona_nem_depois_de_reiniciar(self):
        self.p.codigo_conf = [503]                             # a confirmação se perde e o comando volta
        c = self.p.comando(1, "relay1", 1)
        self.ligar()
        self.confirma(1, True, 1, None)
        self.gw.stop()
        self.p.confirmados.clear()
        self.p.comandos = [c]
        self.abrir()
        self.ligar()
        self.confirma(1, True, 1, None)
        self.assertEqual(self.escritas, [("P1", 5)])

    def test_id_que_recomecou_na_plataforma_e_outro_comando(self):
        self.p.comando(1, "relay1", 1)
        self.ligar()
        self.confirma(1, True, 1, None)
        self.p.confirmados.clear()
        self.p.comando(1, "relay1", 0, criado_em=999999)
        self.confirma(1, True, 0, None)

    def test_confirmacao_sobrevive_sem_rede_e_descarta_404(self):
        n = self.gw.nuvem
        n._resolver({"id": 1, "chave": "1:1", "zigbee_ieee": A}, True, 1, None)
        n._resolver({"id": 2, "chave": "2:1", "zigbee_ieee": A}, True, 1, None)
        url = self.gw.cfg["sirineo_url"]
        self.gw.cfg["sirineo_url"] = "http://127.0.0.1:9/x"
        cli = comandos_nuvem.Cliente(self.gw)
        n.confirmar(cli)
        self.assertEqual(n.registro.pendentes(), 2)
        self.gw.cfg["sirineo_url"] = url
        n._pausa_conf = 0
        n.registro._db.execute("UPDATE confirmar SET proxima=0")
        self.p.codigo_conf = [404, 429]
        n.confirmar(cli)
        self.assertEqual(n.registro.pendentes(), 1)            # 404 descartada, 429 guardada
        n._pausa_conf = 0
        n.confirmar(cli)
        self.assertEqual((n.registro.pendentes(), len(self.p.resultado(2))), (0, 1))
        cli.fechar()

    def test_ritmo_e_erros_da_busca(self):
        cli = comandos_nuvem.Cliente(self.gw)
        n = self.gw.nuvem
        self.assertEqual(n.buscar(cli), 1)
        self.p.intervalo = 4
        self.assertEqual(n.buscar(cli), 4)
        for cod, cab, quanto in ((401, {}, 300), (403, {}, 300), (429, {"Retry-After": "7"}, 7), (500, {}, 1)):
            self.p.codigo_busca, self.p.cab = cod, cab
            self.assertEqual(n.buscar(cli), quanto)
            self.assertIn(str(cod), n.status()["erro"])
        self.assertEqual(len(self.p.conexoes), 1)              # a mesma conexão para todas
        cli.fechar()

    def test_desligar_esvazia_a_fila(self):
        self.gw.nuvem.receber(self.p.comando(1, "relay1", 1))
        web.salvar_config(self.gw, {"comandos_ativo": "0"})
        self.assertEqual(self.gw.nuvem.na_fila(), 0)
        with self.assertRaises(ValueError):
            web.salvar_config(self.gw, {"comandos_intervalo_s": "0"})


class DesligadoTests(Base):
    ligado = False

    def test_de_fabrica_nao_consulta_nem_muda_a_telemetria(self):
        self.assertFalse(C.DEFAULT_CONFIG["comandos_ativo"] or C.DEFAULT_CONFIG["telemetria_v11"])
        self.p.comando(1, "relay1", 1)
        self.gw.bridge.config.ler(A.lower())
        self.ligar()
        self.serial.envia_amostra(self.no)
        self.gw.bridge.config.saida(A.lower(), "P1", True)
        self.gw.send_heartbeat()
        self.assertTrue(espera(lambda: len(self.p.telemetria) == 3))
        time.sleep(0.3)
        self.assertEqual((self.p.pedidos, len(self.p.telemetria)), ([], 3))
        novos = {"seq", "ts_ms", "io1_modo", "pwm0_pct", "rgb_r", "versao", "comandos_na_fila"}
        self.assertFalse([k for t in self.p.telemetria for k in t if k in novos])


class TelemetriaTests(Base):
    def setUp(self):
        super().setUp()
        self.enviados = []
        real = self.gw.outbox.enqueue

        def guarda(p, kind="", no=""):
            real(p, kind, no)
            self.enviados.append(json.loads(self.gw.outbox._db.execute("SELECT payload FROM outbox ORDER BY id DESC LIMIT 1").fetchone()[0]))
        self.gw.outbox.enqueue = guarda
        self.gw.bridge.config.ler(A.lower())
        self.enviados.clear()

    def amostra(self):
        n = len(self.enviados)
        self.serial.envia_amostra(self.no)
        self.assertTrue(espera(lambda: len(self.enviados) > n, 2))
        return self.enviados[-1]

    def test_periodico_completo(self):
        self.gw.bridge.config.pwm(A.lower(), "P0", 40)
        self.assertEqual((self.enviados[-1]["origem"], self.enviados[-1]["pwm0_pct"]), ("comando", 40))
        p = self.amostra()
        self.assertEqual({k: p.get(k) for k in ("origem", "io1_modo", "io2_modo", "io3_modo", "io4_modo", "relay1", "relay2", "pwm0_pct", "button4",
                                                "button3", "button1", "rgb_r", "rgb_g")},
                         {"origem": "periodico", "io1_modo": "saida", "io2_modo": "pwm", "io3_modo": "entrada", "io4_modo": "entrada", "relay1": 0,
                          "relay2": None, "pwm0_pct": 40, "button4": 0, "button3": 0, "button1": None, "rgb_r": 0, "rgb_g": 0})
        self.assertIn("temperature", p)
        self.assertAlmostEqual(p["ts_ms"], time.time() * 1000, delta=2000)

    def test_leitura_de_modo(self):
        self.no.r.update({"P0": b"\x01", "D7": b"\x00"})
        self.gw.bridge.config.ler(A.lower())
        self.assertEqual(self.enviados[-1]["origem"], "modo")
        self.assertEqual([self.enviados[-1][f"io{i}_modo"] for i in (1, 2, 3, 4)], ["saida", "desconhecido", "desligado", "entrada"])

    def test_botao_e_debounce(self):
        self.amostra()
        self.no.r["D3"] = b"\x00"                              # amostra só com pinos digitais, como a do IC
        self.enviados.clear()
        for aperta in (True, False, True):                    # ruído do contato: vale o último estado
            self.serial.botao(self.no, "D7", aperta)
            self.no.pressionado and self.serial.envia_amostra(self.no)
        self.assertTrue(espera(lambda: self.enviados))
        time.sleep(0.1)
        self.assertEqual(len(self.enviados), 1)
        p = self.enviados[0]
        self.assertEqual((p["origem"], p["button4"], p["button3"], p["io3_modo"], p["io4_modo"]), ("mudanca", 1, 0, "entrada", "entrada"))
        self.assertNotIn("io1_modo", p)
        self.no.pressionado.clear()
        self.assertEqual(self.amostra()["button4"], 0)

    def test_ruido_nao_perde_a_leitura_analogica(self):
        self.amostra()
        self.enviados.clear()
        self.no.pressionado.add("D4")
        self.serial.envia_amostra(self.no)
        self.no.pressionado.clear()
        self.serial.envia_amostra(self.no)
        self.assertTrue(espera(lambda: self.enviados))
        self.assertEqual((self.enviados[0]["origem"], self.enviados[0]["button3"]), ("periodico", 0))
        self.assertIn("temperature", self.enviados[0])

    def test_parar_nao_perde_o_botao(self):
        self.amostra()
        self.no.pressionado.add("D4")
        with mock.patch("gongomesh.service.DEBOUNCE_S", 30):
            self.serial.envia_amostra(self.no)
            self.assertTrue(espera(lambda: self.gw._debounce))
        self.gw.link.stop()
        self.gw._estabilizar(A, forcar=True)
        self.assertEqual((self.enviados[-1]["origem"], self.enviados[-1]["button3"]), ("mudanca", 1))

    def test_so_no_no_de_teste(self):
        web.salvar_config(self.gw, {"telemetria_v11": A.lower()})
        self.assertEqual(self.gw.cfg["telemetria_v11"], A)
        self.assertIn("seq", self.amostra())
        self.s2.r["D3"] = b"\x02"
        with mock.patch.object(self.gw.outbox, "enqueue") as m:      # formato antigo, sem número
            self.serial.envia_amostra(self.s2)
            self.assertTrue(espera(lambda: m.called))
        self.assertEqual((len(m.call_args.args), m.call_args.kwargs), (1, {}))
        self.assertFalse({"seq", "ts_ms", "origem", "io1_modo"} & set(m.call_args.args[0]))
        for v, quer in (("0", False), ("1", True)):
            web.salvar_config(self.gw, {"telemetria_v11": v})
            self.assertIs(self.gw.cfg["telemetria_v11"], quer)

    def test_heartbeat(self):
        self.gw.send_heartbeat()
        p = self.enviados[-1]
        self.assertEqual((p["versao"], p["intervalo_comandos_s"], p["comandos_na_fila"], "seq" in p), (__version__, 1, 0, False))


class SeqTests(unittest.TestCase):
    def test_por_no_em_disco_e_sem_repetir_se_o_banco_sumir(self):
        d = tempfile.mkdtemp()

        def abre(nome, inicio):
            enviados = []
            o = Outbox(os.path.join(d, nome), lambda: "", lambda: 1, seq_inicial=lambda: inicio,
                       poster=lambda u, p, t: (enviados.append(p), (200, ""))[1])
            return o, enviados
        o, env = abre("a.db", 1000)
        for no in ("A", "A", "B"):
            o.enqueue({"token": no, "ts_ms": 1}, no=no)
        o.flush_once()
        self.assertEqual([p["seq"] for p in env], [1000, 1001, 1000])
        o.stop()
        o, env = abre("a.db", 5000)
        o.enqueue({"token": "A", "ts_ms": 1}, no="A")
        o._db.execute("UPDATE outbox SET ts=ts-100")
        o.flush_once()
        self.assertEqual((env[0]["seq"], "medido_em" in env[0]), (1002, False))
        o.stop()
        o, env = abre("novo.db", 5000)
        o.enqueue({"token": "A"}, no="A")
        o.flush_once()
        self.assertEqual(env[0]["seq"], 5000)
        o.stop()


if __name__ == "__main__":
    unittest.main()
