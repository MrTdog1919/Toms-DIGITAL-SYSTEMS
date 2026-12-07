"""Lokale Schnittstelle: Endpunkte, Grenzen, CORS, Host-Prüfung."""
import json
import threading
import unittest
import urllib.error
import urllib.request

from centpilot_platform.api import make_server
from centpilot_platform.api.server import origin_allowed
from centpilot_platform.infrastructure.resources import ResourceGuard


class TestApi(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = make_server(0, ResourceGuard(available_bytes=2 << 30))
        cls.port = cls.srv.server_address[1]
        cls.t = threading.Thread(target=cls.srv.serve_forever, daemon=True)
        cls.t.start()

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()

    def req(self, path, body=None, headers=None, method=None):
        data = json.dumps(body).encode() if body is not None else None
        r = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", data=data, method=method,
                                   headers={"Content-Type": "application/json", **(headers or {})})
        try:
            with urllib.request.urlopen(r, timeout=60) as resp:
                return resp.status, dict(resp.headers), json.loads(resp.read() or b"{}")
        except urllib.error.HTTPError as e:
            raw = e.read()
            return e.code, dict(e.headers), json.loads(raw) if raw else {}

    def test_status(self):
        code, _, d = self.req("/api/status")
        self.assertEqual(code, 200)
        self.assertTrue(d["ok"])
        self.assertIn("cp-statevector", [b["name"] for b in d["backends"]])

    def test_ask_finance_uses_demo_data(self):
        code, _, d = self.req("/api/ask", {"text": "Schuldenplan mit 50 € extra", "state": {"tx": [1]}})
        self.assertEqual(code, 200)
        self.assertIn("Schuldenfrei", d["ergebnisse"][0]["zusammenfassung"])

    def test_research(self):
        code, _, d = self.req("/api/research", {"vorlage": "bell", "qubits": 2, "shots": 500, "rauschen": True})
        self.assertEqual(code, 200)
        r = d["ergebnisse"][0]
        self.assertTrue(r["bestanden"], r["pruefungen"])
        self.assertTrue(any("counts" in x for x in r["laeufe"]))

    def test_limits(self):
        self.assertEqual(self.req("/api/research", {"qubits": 40})[0], 400)
        self.assertEqual(self.req("/api/research", {"shots": 10 ** 9})[0], 400)
        self.assertEqual(self.req("/api/ask", {"text": "Wetter morgen"})[0], 400)
        self.assertEqual(self.req("/api/nix")[0], 404)

    def test_cors(self):
        code, h, _ = self.req("/api/status", headers={"Origin": "https://mrtdog1919.github.io"})
        self.assertEqual(code, 200)
        self.assertEqual(h.get("Access-Control-Allow-Origin"), "https://mrtdog1919.github.io")
        code, _, _ = self.req("/api/status", headers={"Origin": "https://boese.example"})
        self.assertEqual(code, 403)
        code, h, _ = self.req("/api/ask", headers={"Origin": "http://localhost:8000"}, method="OPTIONS")
        self.assertEqual(code, 204)
        self.assertEqual(h.get("Access-Control-Allow-Private-Network"), "true")

    def test_host_check(self):
        self.assertEqual(self.req("/api/status", headers={"Host": "evil.example:8765"})[0], 403)

    def test_origin_rules(self):
        self.assertTrue(origin_allowed(None))
        self.assertTrue(origin_allowed("http://127.0.0.1:5500"))
        self.assertFalse(origin_allowed("http://localhost.evil.com"))
        self.assertFalse(origin_allowed("https://mrtdog1919.github.io.evil.com"))


if __name__ == "__main__":
    unittest.main()
