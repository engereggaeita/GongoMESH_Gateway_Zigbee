import json
import json
import os
import sys
import tempfile
import threading
import time
import unittest
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from gongomesh import config as C
from gongomesh import sensors
from gongomesh import xbee_api as xb
from gongomesh.service import Gateway
from gongomesh.sirineo import Outbox


def io_sample_frame(ieee="0013A2004058 1A1E".replace(" ", ""), nwk=0x3C56, analog=((1, 600), (2, 400), (7, 3000)), dio=None):
    mask = 0
    vals = b""
    for ch, v in analog:
        mask |= 1 << ch
        vals += v.to_bytes(2, "big")
    dmask = 0
    dbytes = b""
    if dio:
        dval = 0
        for bit, v in dio.items():
            dmask |= 1 << bit
            dval |= v << bit
        dbytes = dval.to_bytes(2, "big")
    payload = (bytes([xb.IO_SAMPLE]) + bytes.fromhex(ieee) + nwk.to_bytes(2, "big") + b"\x01\x01"
               + dmask.to_bytes(2, "big") + bytes([mask]) + dbytes + vals)
    return xb.build_frame(payload)


class FrameTests(unittest.TestCase):
    def test_at_frame_checksum(self):
        f = xb.at_command("NJ", frame_id=1)
        self.assertEqual(f.hex().upper(), "7E000408014E4A5E")

    def test_roundtrip_and_fragmentation(self):
        r = xb.FrameReader()
        raw = io_sample_frame()
        out = []
        for i in range(0, len(raw), 3):
            out += r.feed(raw[i:i + 3])
        self.assertEqual(len(out), 1)
        self.assertEqual(out[0].type, xb.IO_SAMPLE)

    def test_escaped_mode(self):
        payload = bytes([xb.AT_RESPONSE, 1]) + b"NI" + b"\x00" + b"\x7E\x7D\x11\x13"
        raw = xb.build_frame(payload, escaped=True)
        self.assertNotIn(b"\x7E", raw[1:])
        frames = xb.FrameReader(escaped=True).feed(raw)
        self.assertEqual(frames[0].data[-4:], b"\x7E\x7D\x11\x13")

    def test_bad_checksum_resync(self):
        good = io_sample_frame()
        bad = bytearray(good)
        bad[-1] ^= 0xFF
        r = xb.FrameReader()
        frames = r.feed(bytes(bad) + good)
        self.assertEqual(len(frames), 1)
        self.assertEqual(r.bad_checksums, 1)

    def test_io_sample_parse(self):
        fr = xb.FrameReader().feed(io_sample_frame(dio={1: 1}))[0]
        s = xb.parse_io_sample(fr)
        self.assertEqual(s.ieee, "0013A20040581A1E")
        self.assertEqual(s.analog, {"AD1": 600, "AD2": 400, "SUPPLY": 3000})
        self.assertEqual(s.digital, {"DIO1": 1})

    def test_nd_response(self):
        val = (0x3C56).to_bytes(2, "big") + bytes.fromhex("0013A20040581A1E") + b"NODE1\x00" + b"\xFF\xFE\x01"
        r = xb.AtResponse(1, "ND", 0, val)
        n = xb.parse_nd_response(r)
        self.assertEqual((n.ieee, n.name, n.nwk), ("0013A20040581A1E", "NODE1", 0x3C56))


class DefaultsTests(unittest.TestCase):
    def test_default_adc_mapping_matches_engebot_board(self):
        self.assertEqual((C.DEFAULT_DEVICE["adc_temp"], C.DEFAULT_DEVICE["adc_hum"]), ("AD3", ""))


class SensorTests(unittest.TestCase):
    def test_temperature(self):
        # 600 contagens -> 703.7 mV -> 20.4 C
        self.assertEqual(sensors.temperature_c(600), 20.4)

    def test_humidity_bounds(self):
        self.assertTrue(0 <= sensors.humidity_pct(0) <= 100)
        self.assertTrue(0 <= sensors.humidity_pct(1023) <= 100)

    def test_battery(self):
        self.assertEqual(sensors.battery_pct(3.3), 100)
        self.assertEqual(sensors.battery_pct(1.0), 0)


class OutboxTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()

    def make(self, poster, **kw):
        return Outbox(os.path.join(self.tmp, "o.db"), lambda: "http://x", lambda: 1, poster=poster, **kw)

    def test_ok_flow_and_order(self):
        sent = []
        ob = self.make(lambda u, p, t: (sent.append(p["n"]) or (200, "ok")))
        for i in range(3):
            ob.enqueue({"n": i})
        self.assertEqual(ob.flush_once(), 3)
        self.assertEqual(sent, [0, 1, 2])
        self.assertEqual(ob.pending(), 0)

    def test_network_failure_keeps_item_and_backoff(self):
        ob = self.make(lambda u, p, t: (0, "sem rede"))
        ob.enqueue({"n": 1})
        self.assertEqual(ob.flush_once(), 0)
        self.assertEqual(ob.pending(), 1)
        self.assertEqual(ob.flush_once(), 0)  # ainda em backoff: não reenvia imediatamente

    def test_permanent_error_dropped(self):
        ob = self.make(lambda u, p, t: (401, "token"))
        ob.enqueue({"n": 1})
        ob.flush_once()
        self.assertEqual(ob.pending(), 0)
        self.assertEqual(ob.dropped, 1)

    def test_queue_cap(self):
        ob = self.make(lambda u, p, t: (0, ""), max_items_getter=lambda: 3)
        for i in range(5):
            ob.enqueue({"n": i})
        self.assertEqual(ob.pending(), 3)
        self.assertEqual(ob.dropped, 2)

    def test_survives_restart(self):
        ob = self.make(lambda u, p, t: (0, ""))
        ob.enqueue({"n": 1})
        ob2 = self.make(lambda u, p, t: (200, "ok"))
        self.assertEqual(ob2.flush_once(), 1)


class FakeLink:
    connected = True
    last_error = ""
    frames_rx = 0
    last_frame_ts = 0

    def start(self): pass
    def stop(self): pass
    def responde(self): return True
    def info(self): return {"nome": "CoordTeste", "coordenador": "01"}

    def reabrir(self, port, baud):
        self.port, self.last_error = port, "não existe" if port == "/dev/nada" else ""
        return not self.last_error


class LinkReopenTests(unittest.TestCase):
    def test_reopen_changes_port_and_reports_failure(self):
        from gongomesh.link import XBeeLink
        abertas = []

        class Ser:
            def read(self, n):
                time.sleep(0.005)
                return b""
            def write(self, d): pass
            def close(self): abertas.append("fechou")

        def abrir():
            if lk.port == "/dev/nada":
                raise OSError("não existe")
            abertas.append((lk.port, lk.baud))
            return Ser()

        lk = XBeeLink("/dev/a", 9600, serial_factory=abrir)
        lk.start()
        try:
            self.assertTrue(lk.reabrir("/dev/b", 57600))
            self.assertEqual(abertas[-1], ("/dev/b", 57600))
            self.assertFalse(lk.reabrir("/dev/nada", 9600))
            self.assertEqual(lk.last_error, "não existe")
            self.assertTrue(lk.reabrir("/dev/b", 57600))
        finally:
            lk.stop()


class ServiceTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        C.CONFIG_PATH = os.path.join(self.tmp, "cfg.json")
        C.DEVICES_PATH = os.path.join(self.tmp, "dev.json")
        C.DATA_DIR = self.tmp
        C.save_config({**C.DEFAULT_CONFIG, "token": "sneo_gw_test", "web_port": 0})
        C.save_devices([{"ieee": "13A20040581A1E", "nome": "Sala1", "tipo": "temperature",
                         "token": "sneo_dev_abc", "adc_temp": "AD1", "adc_hum": "AD2"}])
        self.posted = []
        self.gw = Gateway(link_factory=FakeLink,
                          outbox_factory=lambda: Outbox(os.path.join(self.tmp, "o.db"), lambda: "http://x", lambda: 1,
                                                        poster=lambda u, p, t: (self.posted.append(p) or (200, "ok"))))

    def feed(self, raw):
        for fr in xb.FrameReader().feed(raw):
            self.gw.on_frame(fr)

    def test_telemetry_pipeline(self):
        self.feed(io_sample_frame())
        self.gw.outbox.flush_once()
        p = self.posted[0]
        self.assertEqual(p["token"], "sneo_dev_abc")
        self.assertEqual(p["zigbee_ieee"], "0013A20040581A1E")
        self.assertEqual(p["temperature"], 20.4)
        self.assertIn("humidity", p)
        self.assertIn("battery_pct", p)
        self.assertNotIn("raw", p)

    def test_unknown_node_goes_to_discovered(self):
        self.feed(io_sample_frame(ieee="0013A20099999999"))
        self.assertEqual(self.posted, [])
        self.assertIn("0013A20099999999", self.gw.discovered)

    def test_min_interval(self):
        devs = C.load_devices()
        devs[0]["min_interval_s"] = 60
        C.save_devices(devs)
        self.feed(io_sample_frame())
        self.feed(io_sample_frame())
        self.assertEqual(self.gw.outbox.pending(), 1)

    def test_heartbeat_uses_gateway_token(self):
        self.gw.send_heartbeat()
        self.gw.outbox.flush_once()
        self.assertEqual(self.posted[0]["token"], "sneo_gw_test")
        self.assertEqual(self.posted[0]["origem"], "heartbeat")


class WebTests(unittest.TestCase):
    def setUp(self):
        ServiceTests.setUp(self)
        from gongomesh import web
        self.srv = web.serve(self.gw)
        self.base = f"http://127.0.0.1:{self.srv.server_address[1]}"

    def tearDown(self):
        self.srv.shutdown()

    def get(self, path):
        with urllib.request.urlopen(self.base + path) as r:
            return r.status, r.read().decode()

    def post(self, acao, data, ctype="application/json"):
        req = urllib.request.Request(self.base + "/api/admin/" + acao, data=json.dumps(data).encode(),
                                     headers={"Content-Type": ctype}, method="POST")
        with urllib.request.urlopen(req) as r:
            return json.loads(r.read())

    NOVO = {"ieee": "0013A200 11112222", "nome": "Sala 2", "tipo": "sensor", "token": "sneo_dev_novo", "adc_temp": "ad2", "min_interval_s": "1,5"}

    def test_admin_data_masks_tokens(self):
        _, js = self.get("/api/admin")
        self.assertIn("Sala1", js)
        self.assertNotIn("sneo_gw_test", js)
        self.assertNotIn("sneo_dev_abc", js)
        self.assertNotIn("web_password", js)
        self.assertNotIn("sneo_dev_abc", self.get("/api/devices")[1])
        self.assertEqual(self.get("/healthz")[0], 200)
        self.assertIn("painel/painel.js", self.get("/admin")[1])       # /admin leva às telas novas

    def test_admin_adds_and_removes_device(self):
        self.gw._seen("0013A20011112222")
        r = self.post("cadastrar", self.NOVO)
        self.assertTrue(r["ok"], r)
        self.assertEqual((len(r["admin"]["dispositivos"]), r["admin"]["descobertos"]), (2, []))
        d = C.find_device(C.load_devices(), "0013A20011112222")
        self.assertEqual((d["token"], d["adc_temp"], d["adc_hum"], d["min_interval_s"]), ("sneo_dev_novo", "AD2", "", 1.5))
        self.assertIn("já está cadastrado", self.post("cadastrar", self.NOVO)["erro"])
        self.assertTrue(self.post("excluir", {"ieee": "0013A20011112222"})["ok"])
        self.assertEqual([x["nome"] for x in C.load_devices()], ["Sala1"])

    def test_admin_rejects_bad_device(self):
        for ruim in ({"ieee": ""}, {"nome": " "}, {"token": ""}, {"min_interval_s": "x"}):
            self.assertFalse(self.post("cadastrar", {**self.NOVO, **ruim})["ok"], ruim)
        self.assertEqual(len(C.load_devices()), 1)

    def test_admin_saves_config(self):
        self.assertIn("Nome inválido", self.post("config", {"nome_no": "nome_invalido"})["erro"])
        r = self.post("config", {"nome_no": "Coord2", "pan_id": "ABCD", "token": ""})
        self.assertTrue(r["ok"], r)
        c = C.load_config()
        self.assertEqual((c["nome_no"], c["pan_id"], c["token"]), ("Coord2", "ABCD", "sneo_gw_test"))
        self.assertEqual(self.gw.cfg["nome_no"], "Coord2")

    def test_connects_to_another_port_without_restart(self):
        r = self.post("conectar", {"porta": "/dev/ttyUSB0", "baudrate": 115200})
        self.assertEqual((r["ok"], r["respondeu"]), (True, True))
        self.assertEqual((C.load_config()["serial_port"], self.gw.cfg["baudrate"]), ("/dev/ttyUSB0", 115200))
        self.assertEqual(json.loads(self.get("/api/status")[1])["xbee"]["nome"], "CoordTeste")

    def test_port_that_does_not_open_keeps_the_previous(self):
        antes = self.gw.cfg["serial_port"]
        r = self.post("conectar", {"porta": "/dev/nada", "baudrate": 9600})
        self.assertFalse(r["ok"])
        self.assertIn("anterior foi mantida", r["erro"])
        self.assertEqual((C.load_config()["serial_port"], self.gw.link.port), (antes, antes))
        self.assertFalse(self.post("conectar", {"porta": "", "baudrate": 0})["ok"])

    def test_admin_actions(self):
        self.assertTrue(self.post("acao", {"nome": "heartbeat"})["ok"])
        self.assertEqual(self.gw.outbox.pending(), 1)
        self.gw.cfg["token"] = ""
        self.assertIn("token do gateway", self.post("acao", {"nome": "heartbeat"})["erro"])
        self.assertFalse(self.post("acao", {"nome": "nada"})["ok"])

    def test_admin_requires_json(self):
        with self.assertRaises(urllib.error.HTTPError) as cm:
            self.post("excluir", {"ieee": "13A20040581A1E"}, "text/plain")
        self.assertEqual(cm.exception.code, 415)
        self.assertEqual(len(C.load_devices()), 1)


class NoiseAndIdentTests(unittest.TestCase):
    def test_node_ident_layout(self):
        ieee, nwk = bytes.fromhex("0013A20040581A1E"), b"\x57\x4A"
        data = ieee + nwk + b"\x02" + nwk + ieee + b"END AT\x00" + b"\x00\x00\x02\x01\xC1\x05\x10\x1E"
        n = xb.parse_node_ident(xb.Frame(xb.NODE_IDENT, data))
        self.assertEqual((n.ieee, n.nwk, n.name, n.parent, n.device_type), ("0013A20040581A1E", 0x574A, "END AT", 0, 2))

    def test_false_start_with_huge_length(self):
        frames = xb.FrameReader().feed(b"\x7E\xF0\x00" + io_sample_frame())
        self.assertEqual([f.type for f in frames], [xb.IO_SAMPLE])

    def test_link_recovers_frame_after_false_start(self):
        from gongomesh import link as L
        chunks = [b"\x7E\x01\x00" + io_sample_frame()]   # tamanho plausível: só o silêncio denuncia o ruído
        got = threading.Event()

        class Ser:
            def read(self, n):
                time.sleep(0.005)
                return chunks.pop(0) if chunks else b""
            def close(self): pass

        old, L.STALE_S = L.STALE_S, 0.05
        lk = L.XBeeLink("x", 9600, on_frame=lambda f: got.set(), serial_factory=Ser)
        lk.start()
        try:
            self.assertTrue(got.wait(2))
        finally:
            lk.stop()
            L.STALE_S = old


class OutboxFixTests(unittest.TestCase):
    def setUp(self):
        from unittest import mock
        self.tmp = tempfile.mkdtemp()
        self.now = 1_000_000.0
        p = mock.patch("gongomesh.sirineo.time.time", lambda: self.now)
        p.start()
        self.addCleanup(p.stop)
        self.sent = []
        self.reply = lambda p: 200

    def make(self):
        def poster(u, p, t):
            code = self.reply(p)
            if code == 200:
                self.sent.append(p)
            return code, ""
        return Outbox(os.path.join(self.tmp, "o.db"), lambda: "http://x", lambda: 1, poster=poster)

    def test_order_kept_after_network_failure(self):
        ob = self.make()
        self.reply = lambda p: 0
        for i in (1, 2, 3):
            ob.enqueue({"token": "a", "n": i})
        ob.flush_once()
        self.reply = lambda p: 200
        ob.flush_once()
        self.assertEqual(self.sent, [])
        self.now += 6
        ob.flush_once()
        self.assertEqual([p["n"] for p in self.sent], [1, 2, 3])

    def test_device_error_does_not_block_others(self):
        ob = self.make()
        self.reply = lambda p: 403 if p["token"] == "a" else 200
        for tok, i in (("a", 1), ("a", 2), ("b", 3)):
            ob.enqueue({"token": tok, "n": i})
        ob.flush_once()
        self.assertEqual([p["n"] for p in self.sent], [3])
        self.assertEqual(ob.pending(), 2)

    def test_any_2xx_is_success(self):
        ob = self.make()
        self.reply = lambda p: 201
        ob.enqueue({"n": 1})
        self.assertEqual(ob.flush_once(), 1)
        self.assertEqual(ob.pending(), 0)

    def test_404_is_kept_for_a_day(self):
        ob = self.make()
        self.reply = lambda p: 404
        ob.enqueue({"n": 1})
        ob.flush_once()
        self.assertEqual(ob.pending(), 1)
        self.now += 24 * 3600 + 1
        ob.flush_once()
        self.assertEqual((ob.pending(), ob.dropped), (0, 1))

    def test_late_reading_carries_measurement_time(self):
        ob = self.make()
        ob.enqueue({"n": 1})
        ob.flush_once()
        ob.enqueue({"n": 2})
        self.now += 60
        ob.flush_once()
        self.assertNotIn("medido_em", self.sent[0])
        self.assertEqual(self.sent[1]["medido_em"], "1970-01-12T13:46:40Z")

    def test_only_latest_heartbeat_waits(self):
        ob = self.make()
        for i in range(3):
            ob.enqueue({"n": i}, kind="heartbeat")
        self.assertEqual(ob.pending(), 1)

    def test_opens_database_from_2_1_0(self):
        import sqlite3
        db = sqlite3.connect(os.path.join(self.tmp, "o.db"))
        db.execute("CREATE TABLE outbox(id INTEGER PRIMARY KEY AUTOINCREMENT, ts REAL, payload TEXT,"
                   " attempts INTEGER DEFAULT 0, next_try REAL DEFAULT 0)")
        db.execute("INSERT INTO outbox(ts,payload) VALUES(?,?)", (self.now, '{"n": 7}'))
        db.commit()
        db.close()
        self.assertEqual(self.make().flush_once(), 1)
        self.assertEqual(self.sent[0]["n"], 7)


class PanelFixTests(unittest.TestCase):
    setUp = WebTests.setUp
    tearDown = WebTests.tearDown

    def test_placeholder_token_sends_no_heartbeat(self):
        self.gw.cfg["token"] = "COLE_AQUI_O_TOKEN_sneo_gw_..."
        self.gw.send_heartbeat()
        self.assertEqual(self.gw.outbox.pending(), 0)


if __name__ == "__main__":
    unittest.main()


# ---------------------------------------------------------------------------
# Dashboard (ponte com a interface Angular original)
# ---------------------------------------------------------------------------
import http.client


class FakeLink2(FakeLink):
    def __init__(self):
        self.remote = []
        self.nd_calls = 0

    def remote_at(self, dest64, cmd, param=b""):
        self.remote.append((dest64, cmd, param))

    def discover_nodes(self, wait=8.0, on_node=None):
        self.nd_calls += 1
        nodes = [{"ieee": "0013A20040581A1E", "nwk": "3C56", "nome": "SalaTemp", "parent": 0x0000, "device_type": 2}]
        for n in nodes:
            if on_node:
                on_node(n)
        return nodes


class DashboardTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        C.CONFIG_PATH = os.path.join(self.tmp, "cfg.json")
        C.DEVICES_PATH = os.path.join(self.tmp, "dev.json")
        C.DATA_DIR = self.tmp
        C.save_config({**C.DEFAULT_CONFIG, "token": "sneo_gw_test", "web_port": 0, "serial_port": "/dev/ttyTEST"})
        C.save_devices([{"ieee": "13A20040581A1E", "nome": "Sala1", "tipo": "temperature",
                         "token": "sneo_dev_abc", "adc_temp": "AD1", "adc_hum": "AD2"}])
        self.gw = Gateway(link_factory=FakeLink2,
                          outbox_factory=lambda: Outbox(os.path.join(self.tmp, "o.db"), lambda: "http://x", lambda: 1,
                                                        poster=lambda u, p, t: (200, "ok")))
        from gongomesh import web
        self.srv = web.serve(self.gw)
        self.port = self.srv.server_address[1]
        self.base = f"http://127.0.0.1:{self.port}"

    def tearDown(self):
        self.srv.shutdown()
        self.gw.outbox.stop()

    def raw_get(self, path):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        c.request("GET", path)
        r = c.getresponse()
        return r.status, r.read()

    def emit(self, event, data=None):
        body = json.dumps({"event": event, "data": data}).encode()
        req = urllib.request.Request(self.base + "/socket/emit", data=body, method="POST")
        with urllib.request.urlopen(req) as r:
            return json.loads(r.read())

    def test_static_dashboard_files(self):
        st, body = self.raw_get("/home.html")
        self.assertEqual(st, 200)
        self.assertIn(b"painel/painel.js", body)
        self.assertIn(b"gm-socket.js", self.raw_get("/home-classico.html")[1])
        self.assertEqual(self.raw_get("/assets/js/gm-socket.js")[0], 200)
        self.assertEqual(self.raw_get("/")[0], 200)  # index.html

    def test_case_insensitive_assets(self):
        # o projeto foi feito no Windows: CSS/HTML pedem logo.png e o arquivo é logo.PNG
        self.assertEqual(self.raw_get("/assets/images/logo.png")[0], 200)
        self.assertEqual(self.raw_get("/ASSETS/images/LOGO.png")[0], 200)

    def test_no_path_traversal(self):
        for p in ("/%2e%2e/gongomesh/config.py", "/..%2fconfig/gateway_config.example.json",
                  "/assets/../../gongomesh/config.py", "/%2e%2e%2f%2e%2e%2fetc/passwd"):
            self.assertEqual(self.raw_get(p)[0], 404, p)

    def test_portas(self):
        st, body = self.raw_get("/portas")
        self.assertEqual(json.loads(body)["portas"][0], "/dev/ttyTEST")

    def test_sse_receives_sample_in_dashboard_format(self):
        resp = urllib.request.urlopen(self.base + "/events", timeout=5)
        self.assertTrue(resp.readline().startswith(b"retry"))      # já inscrito
        resp.readline()
        for fr in xb.FrameReader().feed(io_sample_frame()):
            self.gw.on_frame(fr)
        events = {}
        for _ in range(10):
            line = resp.readline().decode()
            if line.startswith("data:"):
                m = json.loads(line[5:])
                events[m["e"]] = m["d"]
            if "updateSamples" in events:
                break
        resp.close()
        f = events["updateSamples"]["frame"]
        self.assertEqual(f["ni"], "Sala1")
        self.assertEqual(f["endereco64"], "0013a20040581a1e")        # minúsculo, como o Dashboard compara
        self.assertEqual(f["sensorValues"]["temperature"], 20.4)
        self.assertIn("relativeHumidity", f["sensorValues"])
        self.assertEqual(f["sensorValues"]["AD1"], 704)             # mV (vref 1200)
        self.assertIn("update", events)                              # console de frames recebidos
        self.assertIn("#Frame recebido", events["update"]["frame"])

    def test_conectar_replays_state_and_ignores_port(self):
        for fr in xb.FrameReader().feed(io_sample_frame()):
            self.gw.on_frame(fr)
        q = self.gw.bridge.hub.subscribe()
        self.assertTrue(self.emit("conectar", {"porta": "COM9", "baudrate": "115200"})["ok"])
        got = []
        while not q.empty():
            got.append(q.get_nowait())
        names = [e for e, _ in got]
        self.assertIn("updateSamples", names)
        msg = next(d for e, d in got if e == "update")["frame"]
        self.assertIn("ignorada", msg)

    def test_atnd_updates_table(self):
        q = self.gw.bridge.hub.subscribe()
        self.assertTrue(self.emit("atCommand", {"comando": "ATND"})["ok"])
        deadline = time.time() + 3
        row = None
        while time.time() < deadline and row is None:
            try:
                e, d = q.get(timeout=0.5)
                if e == "updateTable":
                    row = d["row"]
            except Exception:
                pass
        self.assertIsNotNone(row)
        self.assertEqual(row["ni"], "SalaTemp")
        self.assertEqual(row["endereco64"], "0013a20040581a1e")
        self.assertEqual(row["device_type_text"], "End Device")

    def test_remote_at_from_dashboard(self):
        r = self.emit("remote_at_command_req", {"destination64": "0013a20040581a1e", "command": "D4", "parameter": [5]})
        self.assertTrue(r["ok"])
        self.assertEqual(self.gw.link.remote, [("0013a20040581a1e", "D4", b"\x05")])

    def test_unknown_event_and_bad_input(self):
        self.assertFalse(self.emit("nada")["ok"])
        self.assertFalse(self.emit("remote_at_command_req", {"command": "D4"})["ok"])


class CoresTests(unittest.TestCase):
    def setUp(self):
        antes = C.DATA_DIR
        self.addCleanup(setattr, C, "DATA_DIR", antes)
        C.DATA_DIR = tempfile.mkdtemp()

    def test_cor_fixa_por_dispositivo_e_sem_repetir(self):
        from gongomesh.dashboard import Cores
        cores = Cores()
        nos = [f"0013a200400000{i:02x}" for i in range(len(Cores.PALETA))]
        dadas = [cores.de(n) for n in nos]
        self.assertEqual(sorted(dadas), sorted(Cores.PALETA))                     # nenhuma repete enquanto há cor livre
        self.assertEqual([cores.de(n) for n in nos], dadas)
        self.assertEqual([Cores().de(n) for n in nos], dadas)                     # e sobrevive a um reinício
        self.assertIn(cores.de("0013a20040999999"), Cores.PALETA)

    def test_arquivo_estragado_nao_derruba(self):
        from gongomesh.dashboard import Cores
        for ruim in ("{", "[]", '{"a": 99, "b": "x"}'):
            with open(os.path.join(C.DATA_DIR, "cores.json"), "w") as f:
                f.write(ruim)
            with self.subTest(ruim):
                self.assertIn(Cores().de("a"), Cores.PALETA)

    def test_origem_do_frame(self):
        from gongomesh.dashboard import COORDENADOR, origem
        ler = lambda h: origem(xb.FrameReader().feed(xb.build_frame(bytes.fromhex(h)))[0])
        no = "0013a20040581a1e"
        self.assertEqual(ler("92" + no + "9da301010c90000c90"), no)
        self.assertEqual(ler("9701" + no + "9da3443400"), no)
        self.assertEqual(ler("97010000000000000000" + "0000443400"), COORDENADOR)
        self.assertEqual(ler("88014e4900"), COORDENADOR)


class RemoteAtFrameTests(unittest.TestCase):
    def test_frame_layout_and_checksum(self):
        f = xb.remote_at_command("0013A20040581A1E", "D4", b"\x05", frame_id=7)
        fr = xb.FrameReader().feed(f)[0]
        self.assertEqual(fr.type, xb.REMOTE_AT_COMMAND)
        d = fr.data
        self.assertEqual(d[0], 7)
        self.assertEqual(d[1:9].hex().upper(), "0013A20040581A1E")
        self.assertEqual(d[9:11], b"\xFF\xFE")
        self.assertEqual(d[11], 0x02)
        self.assertEqual(d[12:14], b"D4")
        self.assertEqual(d[14:], b"\x05")

    def test_nd_response_has_parent_and_type(self):
        val = ((0x3C56).to_bytes(2, "big") + bytes.fromhex("0013A20040581A1E") + b"NODE1\x00"
               + (0x0000).to_bytes(2, "big") + b"\x02" + b"\x00" + b"\xC1\x05" + b"\x10\x1E")
        n = xb.parse_nd_response(xb.AtResponse(1, "ND", 0, val))
        self.assertEqual((n.name, n.parent, n.device_type), ("NODE1", 0, 2))
