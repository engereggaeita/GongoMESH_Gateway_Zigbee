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

    def post(self, path, data):
        body = "&".join(f"{k}={v}" for k, v in data.items()).encode()
        with urllib.request.urlopen(urllib.request.Request(self.base + path, data=body, method="POST")) as r:
            return r.status, r.read().decode()

    def test_pages_and_api(self):
        st, html = self.get("/")
        self.assertEqual(st, 200)
        self.assertIn("Sala1", html)
        self.assertNotIn("sneo_gw_test", html)           # token mascarado
        _, js = self.get("/api/devices")
        self.assertNotIn("sneo_dev_abc", js)
        self.assertEqual(self.get("/healthz")[0], 200)

    def test_xss_escaped(self):
        self.post("/device_add", {"ieee": "0013A20011112222", "nome": "%3Cscript%3Ex%3C%2Fscript%3E", "token": "t", "tipo": "sensor"})
        _, html = self.get("/")
        self.assertNotIn("<script>x", html)
        self.assertIn("&lt;script&gt;", html)

    def test_save_validates_name(self):
        _, html = self.post("/save", {"nome_no": "nome_invalido"})
        self.assertIn("Nome inválido", html)

    def test_basic_auth(self):
        self.gw.cfg["web_user"], self.gw.cfg["web_password"] = "u", "p"
        with self.assertRaises(urllib.error.HTTPError) as cm:
            self.get("/")
        self.assertEqual(cm.exception.code, 401)


if __name__ == "__main__":
    unittest.main()
