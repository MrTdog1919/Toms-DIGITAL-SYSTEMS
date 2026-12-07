"""Geräte-Schlüssel, Rollen, Rate Limiting, Nutzungszähler, Rechenknoten (verteilte Shots)."""
import json
import os
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from unittest import mock

from centpilot_platform.infrastructure.resources import ResourceGuard
from centpilot_platform.nodes import NodeManager
from centpilot_platform.nodes.manager import split_shots
from centpilot_platform.nodes.worker import run_worker
from centpilot_platform.security import DeviceRegistry, RateLimiter, UsageMeter


class Tmp(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.env = mock.patch.dict(os.environ, {"CP_PLATTFORM_DATA": self.tmp.name})
        self.env.start()

    def tearDown(self):
        self.env.stop()
        self.tmp.cleanup()


class TestSecurity(Tmp):
    def test_device_tokens_are_hashed_and_revocable(self):
        reg = DeviceRegistry()
        tok = reg.add("iPhone", "steuerung")
        raw = reg.path.read_text(encoding="utf-8")
        self.assertNotIn(tok, raw)
        d = DeviceRegistry().verify(tok)
        self.assertEqual((d.name, d.role), ("iPhone", "steuerung"))
        self.assertIsNone(reg.verify(tok + "x"))
        self.assertIsNone(reg.verify("quatsch"))
        self.assertTrue(reg.revoke(d.id))
        self.assertIsNone(DeviceRegistry().verify(tok))
        with self.assertRaises(ValueError):
            reg.add("x", "chef")

    def test_roles(self):
        self.assertTrue(DeviceRegistry.allowed("steuerung", "run"))
        self.assertFalse(DeviceRegistry.allowed("knoten", "run"))
        self.assertFalse(DeviceRegistry.allowed("lesen", "ask"))

    def test_rate_limiter(self):
        t = [0.0]
        rl = RateLimiter({"run": (2, 60)}, clock=lambda: t[0])
        self.assertTrue(rl.allow("a", "run"))
        self.assertTrue(rl.allow("a", "run"))
        self.assertFalse(rl.allow("a", "run"))
        self.assertTrue(rl.allow("b", "run"))
        t[0] = 30.0
        self.assertTrue(rl.allow("a", "run"))

    def test_usage_plans(self):
        u = UsageMeter(plan="free")
        self.assertIsNotNone(u.check("x", qubits=40))
        self.assertIsNone(UsageMeter().check("x", qubits=40))   # Entwickler: ohne Grenzen
        u.add("x")
        self.assertEqual(UsageMeter(plan="free").count("x"), 1)


class TestNodes(unittest.TestCase):
    def test_split(self):
        self.assertEqual(sum(split_shots(1001, [1, 2, 0.5])), 1001)

    def test_push_validation_and_timeout(self):
        t = [0.0]
        nm = NodeManager(clock=lambda: t[0])
        nm.heartbeat("n1", "Laptop", {"kerne": 4, "max_qubits": 20})
        shards = nm.create_shards({"num_qubits": 2, "instructions": []}, 100, 1)
        node = [s for s in shards if s["ziel"] == "n1"][0]
        self.assertIsNone(nm.pull("fremd"))
        self.assertEqual(nm.pull("n1")["id"], node["id"])
        self.assertFalse(nm.push("n1", node["id"], {"00": 1}))                   # falsche Summe
        self.assertFalse(nm.push("n1", node["id"], {"0x": node["shots"]}))       # falscher Bitstring
        self.assertFalse(nm.push("fremd", node["id"], {"00": node["shots"]}))
        self.assertTrue(nm.push("n1", node["id"], {"00": node["shots"]}))
        t[0] = 100.0
        self.assertEqual(nm.active(), [])


class TestApiAuth(Tmp):
    def setUp(self):
        super().setUp()
        from centpilot_platform.api import make_server
        self.srv = make_server(0, ResourceGuard(available_bytes=1 << 30))
        self.port = self.srv.server_address[1]
        self.url = f"http://127.0.0.1:{self.port}"
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()

    def tearDown(self):
        self.srv.shutdown()
        self.srv.server_close()
        super().tearDown()

    def req(self, path, body=None, token=None):
        h = {"Content-Type": "application/json"}
        if token:
            h["Authorization"] = "Bearer " + token
        r = urllib.request.Request(self.url + path, data=json.dumps(body).encode() if body is not None else None, headers=h)
        try:
            with urllib.request.urlopen(r, timeout=60) as resp:
                return resp.status, json.loads(resp.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    def test_tokens_and_roles(self):
        self.assertEqual(self.req("/api/status", token="cp_falsch_x")[0], 401)
        knoten = self.srv.api.devices.add("Laptop", "knoten")
        self.assertEqual(self.req("/api/research", {"vorlage": "bell", "qubits": 2}, token=knoten)[0], 403)
        self.assertEqual(self.req("/api/status", token=knoten)[0], 200)
        self.assertEqual(self.req("/api/devices")[0], 403)   # „dieser PC“ ohne Schlüssel = steuerung, nicht admin

    def test_distributed_run_with_node(self):
        tok = self.srv.api.devices.add("Laptop", "knoten")
        stop = threading.Event()

        def worker():
            while not stop.is_set():
                run_worker(self.url, tok, "Laptop", once=True)
                stop.wait(0.05)
        th = threading.Thread(target=worker, daemon=True)
        th.start()
        try:
            for _ in range(50):
                if self.srv.api.nodes.active():
                    break
                stop.wait(0.05)
            code, d = self.req("/api/run-verteilt", {"vorlage": "ghz", "qubits": 3, "shots": 1000, "warten": 10})
        finally:
            stop.set()
            th.join(5)
        self.assertEqual(code, 200, d)
        self.assertEqual(d["shots"], 1000)
        self.assertEqual(set(d["counts"]), {"000", "111"})
        self.assertTrue(any(t["von"] not in ("lokal", "lokal (übernommen)") for t in d["teile"]), d["teile"])



class TestBadRequests(TestApiAuth):
    def test_negative_content_length(self):
        import http.client
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        c.putrequest("POST", "/api/ask")
        c.putheader("Content-Type", "application/json")
        c.putheader("Content-Length", "-1")
        c.endheaders()
        self.assertEqual(c.getresponse().status, 400)
        c.close()


class TestLoad(TestApiAuth):
    def test_parallel_requests_no_crash_and_rate_limit(self):
        from concurrent.futures import ThreadPoolExecutor
        body = {"vorlage": "ghz", "qubits": 3, "shots": 200}
        with ThreadPoolExecutor(12) as ex:
            codes = list(ex.map(lambda i: self.req("/api/research" if i % 3 == 0 else "/api/status",
                                                   body if i % 3 == 0 else None)[0], range(36)))
        self.assertTrue(set(codes) <= {200, 429, 503}, codes)
        self.assertIn(200, codes)
        self.assertIn(429, codes)                       # 12 Rechenaufträge > Limit 10/min
        self.assertEqual(self.req("/api/status")[0], 200)  # Server lebt noch


if __name__ == "__main__":
    unittest.main()
