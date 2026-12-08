"""Quanten-Cloud: Kostenbremse, Freigaben, Routing, Adapter-Logik (ohne Netz), Kennzeichnung, Datenmodell."""
import json
import os
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest import mock

from centpilot_platform.cloud import labels, policy
from centpilot_platform.cloud.base import CostEstimate, DeviceInfo
from centpilot_platform.cloud.braket import AmazonBraketProvider
from centpilot_platform.cloud.ibm import IBMQuantumProvider
from centpilot_platform.cloud.jobs import JobStore, SCHEMA_VERSION, migrate
from centpilot_platform.cloud.mock import MockProvider
from centpilot_platform.cloud.qasm import braket_counts_to_centpilot, to_openqasm3
from centpilot_platform.cloud.service import QuantumService
from centpilot_platform.cloud.settings import QuantumSettings
from centpilot_platform.infrastructure.resources import ResourceGuard
from centpilot_platform.intelligence.agents import TEMPLATES
from centpilot_platform.quantum import Circuit

ENV_KEYS = ("QUANTUM_CLOUD_ENABLED", "QUANTUM_QPU_ENABLED", "QUANTUM_REQUIRE_APPROVAL", "QUANTUM_MONTHLY_BUDGET",
            "QUANTUM_MAX_JOB_COST", "QUANTUM_TEST_PROVIDER", "CP_IBM_QUANTUM_TOKEN")


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        env = {k: v for k, v in os.environ.items() if k not in ENV_KEYS}
        env["CP_PLATTFORM_DATA"] = self.tmp.name
        self.env = mock.patch.dict(os.environ, env, clear=True)
        self.env.start()
        self.guard = ResourceGuard(available_bytes=1 << 30)
        self.bell = TEMPLATES["bell"](2)

    def tearDown(self):
        self.env.stop()
        self.tmp.cleanup()

    def settings(self, **file_values) -> QuantumSettings:
        p = Path(self.tmp.name) / "quantum"
        p.mkdir(exist_ok=True)
        (p / "settings.json").write_text(json.dumps(file_values), encoding="utf-8")
        return QuantumSettings.load()

    def service(self, settings=None, price=0.0) -> QuantumService:
        s = settings or QuantumSettings.load()
        return QuantumService(s, JobStore(), self.guard, {"mock": MockProvider(s, price_eur=price)})


class TestSettings(Base):
    def test_defaults_are_locked(self):
        s = QuantumSettings.load()
        self.assertFalse(s.cloud_enabled)
        self.assertFalse(s.qpu_enabled)
        self.assertTrue(s.require_approval)
        self.assertEqual(s.monthly_budget_eur, 0.0)
        self.assertEqual(s.max_job_cost_eur, 0.0)
        self.assertEqual(s.quelle["QUANTUM_CLOUD_ENABLED"], "Standard")

    def test_env_overrides_file_and_invalid_values_fall_back(self):
        self.settings(QUANTUM_CLOUD_ENABLED=True, QUANTUM_MONTHLY_BUDGET="viel")
        os.environ["QUANTUM_CLOUD_ENABLED"] = "false"
        s = QuantumSettings.load()
        self.assertFalse(s.cloud_enabled)
        self.assertEqual(s.monthly_budget_eur, 0.0)
        os.environ["QUANTUM_MAX_JOB_COST"] = "-5"
        self.assertEqual(QuantumSettings.load().max_job_cost_eur, 0.0)


class TestPolicy(Base):
    qpu = DeviceInfo("x", "d", "d", "QPU")
    sim = DeviceInfo("x", "s", "s", "SIMULATOR")

    def s(self, **kw):
        base = dict(QUANTUM_CLOUD_ENABLED=True, QUANTUM_QPU_ENABLED=True, QUANTUM_REQUIRE_APPROVAL=True,
                    QUANTUM_MONTHLY_BUDGET=10, QUANTUM_MAX_JOB_COST=2)
        base.update(kw)
        return self.settings(**base)

    def test_order_of_checks(self):
        e = CostEstimate(1.0)
        self.assertEqual(policy.check(QuantumSettings.load(), self.sim, e, 0)[0], policy.BLOCKED)
        self.assertIn("QPU", policy.check(self.s(QUANTUM_QPU_ENABLED=False), self.qpu, e, 0)[1])
        self.assertIn("unbekannt", policy.check(self.s(), self.qpu, CostEstimate(None), 0)[1])
        self.assertIn("unbekannt", policy.check(self.s(), self.qpu, CostEstimate(1.0, "USD"), 0)[1])
        self.assertIn("Auftragslimit", policy.check(self.s(), self.qpu, CostEstimate(3.0), 0)[1])
        self.assertIn("Monatsbudget", policy.check(self.s(), self.qpu, CostEstimate(1.5), 9.0)[1])
        self.assertEqual(policy.check(self.s(), self.qpu, e, 0)[0], policy.NEEDS_APPROVAL)
        self.assertEqual(policy.check(self.s(), self.qpu, e, 0, approved_max_eur=1.0)[0], policy.ALLOWED)
        self.assertEqual(policy.check(self.s(), self.qpu, e, 0, approved_max_eur=0.5)[0], policy.BLOCKED)
        self.assertEqual(policy.check(self.s(QUANTUM_REQUIRE_APPROVAL=False), self.qpu, e, 0)[0], policy.ALLOWED)


class TestService(Base):
    def test_auto_runs_locally_and_is_labelled(self):
        j = self.service().create_job(self.bell, 200, "test")
        self.assertEqual((j.status, j.label, j.provider), ("DONE", labels.LOCAL_SIMULATION, "lokal"))
        self.assertEqual(sum(j.result["counts"].values()), 200)
        self.assertEqual(j.estimated_cost_eur, 0.0)

    def test_cloud_blocked_by_default(self):
        j = self.service().create_job(self.bell, 100, "test", target="mock", device="mock-sim")
        self.assertEqual(j.status, "BLOCKED")
        self.assertIn("QUANTUM_CLOUD_ENABLED", j.reason)
        self.assertFalse(j.provider_job_id)

    def test_approval_flow_and_mock_never_real_hardware(self):
        svc = self.service(self.settings(QUANTUM_CLOUD_ENABLED=True))
        j = svc.create_job(self.bell, 100, "handy", target="mock", device="mock-sim")
        self.assertEqual(j.status, "PENDING_APPROVAL")
        for key in ("anbieter", "geraet", "art", "kosten_eur", "zusatzkosten", "laufzeit", "datenschutz"):
            self.assertIn(key, j.preview)
        self.assertTrue(j.preview["testanbieter"])
        self.assertFalse(j.provider_job_id)
        j = svc.approve(j.id, max_eur=0.0)
        self.assertEqual(j.status, "SUBMITTED")
        j = svc.refresh(j.id)
        self.assertEqual(j.status, "DONE")
        self.assertEqual(j.label, labels.CLOUD_SIMULATION)
        self.assertNotEqual(j.label, labels.REAL_QUANTUM_HARDWARE)
        self.assertTrue(j.result["testanbieter"])
        with self.assertRaises(ValueError):
            svc.approve(j.id, 0.0)

    def test_price_above_budget_is_blocked_even_after_approval(self):
        svc = self.service(self.settings(QUANTUM_CLOUD_ENABLED=True, QUANTUM_MAX_JOB_COST=1, QUANTUM_MONTHLY_BUDGET=1),
                           price=0.5)
        a = svc.create_job(self.bell, 10, "t", target="mock", device="mock-sim")
        self.assertEqual(svc.approve(a.id, 1.0).status, "SUBMITTED")
        b = svc.create_job(self.bell, 10, "t", target="mock", device="mock-sim")
        c = svc.create_job(self.bell, 10, "t", target="mock", device="mock-sim")
        self.assertEqual(svc.approve(b.id, 1.0).status, "SUBMITTED")   # 0,5 + 0,5 = 1,0 ≤ 1,0
        c = svc.approve(c.id, 1.0)
        self.assertEqual(c.status, "BLOCKED")
        self.assertIn("Monatsbudget", c.reason)
        self.assertEqual(svc.usage()["monat_ausgegeben_eur_geschaetzt"], 1.0)

    def test_cancel(self):
        svc = self.service(self.settings(QUANTUM_CLOUD_ENABLED=True))
        j = svc.create_job(self.bell, 10, "t", target="mock", device="mock-sim")
        self.assertEqual(svc.cancel(j.id).status, "CANCELLED")
        with self.assertRaises(ValueError):
            svc.cancel(j.id)

    def test_missing_sdk_or_credentials_falls_back_to_local(self):
        s = QuantumSettings.load()
        svc = QuantumService(s, JobStore(), self.guard, {"ibm": IBMQuantumProvider(s)})
        j = svc.create_job(self.bell, 50, "t", target="ibm", device="ibm_x")
        self.assertEqual((j.status, j.label), ("DONE", labels.LOCAL_SIMULATION))
        self.assertIn("Rückfall", j.reason)
        st = svc.providers_status()[0]
        self.assertEqual(st["verification"], "implementiert, nicht live verifiziert")

    def test_free_unitary_not_sent_to_cloud(self):
        import numpy as np
        svc = self.service(self.settings(QUANTUM_CLOUD_ENABLED=True))
        c = Circuit(1).unitary(np.array([[0, 1], [1, 0]]), [0])
        svc.providers["mock"].name = "mock2"   # Prüfung gilt für alle echten Anbieter
        j = svc.create_job(c, 10, "t", target="mock", device="mock-sim")
        self.assertEqual(j.status, "BLOCKED")


class TestAdapters(Base):
    def test_openqasm3_export(self):
        q = to_openqasm3(TEMPLATES["ghz"](3))
        self.assertTrue(q.startswith("OPENQASM 3.0;"))
        self.assertIn("h q[0];", q)
        self.assertIn("cnot q[0], q[1];", q)
        self.assertIn("b = measure q;", q)
        self.assertEqual(braket_counts_to_centpilot({"100": 7}), {"001": 7})

    def test_braket_price_file_age(self):
        from datetime import date
        from centpilot_platform.cloud.braket import load_prices
        self.assertTrue(load_prices(today=date(2026, 12, 8))["gueltig"])
        self.assertFalse(load_prices(today=date(2027, 6, 1))["gueltig"])      # zu alt → unbekannt
        self.assertFalse(load_prices(Path(self.tmp.name) / "fehlt.json")["gueltig"])

    def test_braket_cost(self):
        from datetime import date
        from centpilot_platform.cloud import braket
        real = braket.load_prices
        patch = mock.patch.object(braket, "load_prices", lambda: real(today=date(2026, 12, 8)))
        patch.start()
        self.addCleanup(patch.stop)
        qpu = DeviceInfo("braket", "arn:x", "Garnet", "QPU")
        p = AmazonBraketProvider(QuantumSettings.load())
        self.assertIsNone(p.estimate_cost(self.bell, 1000, qpu).amount)            # kein Kurs → unbekannt
        p = AmazonBraketProvider(self.settings(USD_EUR=0.9))
        e = p.estimate_cost(self.bell, 1000, qpu)
        self.assertAlmostEqual(e.amount, round((0.30 + 1000 * 0.00145) * 0.9, 4))
        self.assertIn("aws.amazon.com", e.source)
        self.assertIsNone(p.estimate_cost(self.bell, 1000, DeviceInfo("braket", "sv1", "SV1", "SIMULATOR")).amount)

    def test_ibm_cost(self):
        dev = DeviceInfo("ibm", "ibm_x", "ibm_x", "QPU")
        self.assertIsNone(IBMQuantumProvider(QuantumSettings.load()).estimate_cost(self.bell, 100, dev).amount)
        p = IBMQuantumProvider(self.settings(providers={"ibm": {"plan": "open"}}))
        self.assertEqual(p.estimate_cost(self.bell, 100, dev).amount, 0.0)

    def test_ibm_adapter_with_fake_sdk_service(self):
        class St:
            def __init__(self, name): self.name = name

        class B:
            name, num_qubits, simulator = "ibm_test", 127, False
            def status(self):
                return type("S", (), {"operational": True, "pending_jobs": 3})()

        class Reg:
            def get_counts(self): return {"00": 6, "11": 4}

        class Job:
            cancelled = False
            def status(self): return St("DONE")
            def result(self): return [type("R", (), {"data": type("D", (), {"meas": Reg()})()})()]
            def cancel(self): Job.cancelled = True

        class Svc:
            def backends(self): return [B()]
            def job(self, jid): return Job()

        os.environ["CP_IBM_QUANTUM_TOKEN"] = "test-nicht-echt"
        p = IBMQuantumProvider(QuantumSettings.load())
        with mock.patch.object(IBMQuantumProvider, "_service", lambda self: Svc()):
            d = p.list_devices()[0]
            self.assertEqual((d.kind, d.qubits, d.online, d.queue, d.label), ("QPU", 127, True, 3,
                                                                              labels.REAL_QUANTUM_HARDWARE))
            self.assertEqual(p.get_job_status("j1"), "DONE")
            self.assertEqual(p.get_job_result("j1"), {"00": 6, "11": 4})
            self.assertTrue(p.cancel_job("j1"))
            self.assertTrue(Job.cancelled)


class TestJobStore(Base):
    def test_persist_and_migrate(self):
        s = JobStore()
        j = s.new(requested_by="t", target="local_simulation", label=labels.LOCAL_SIMULATION)
        self.assertEqual(JobStore().get(j.id).label, labels.LOCAL_SIMULATION)
        old = {"schema_version": 1, "jobs": [{"id": "a", "created": 1.0, "requested_by": "t", "target": "x", "label": ""}]}
        self.assertEqual(migrate(old)["schema_version"], SCHEMA_VERSION)
        with self.assertRaises(RuntimeError):
            migrate({"schema_version": SCHEMA_VERSION + 1})


class TestQuantumApi(Base):
    def setUp(self):
        super().setUp()
        from centpilot_platform.api import make_server
        self.srv = make_server(0, self.guard)
        self.port = self.srv.server_address[1]
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()

    def tearDown(self):
        self.srv.shutdown()
        self.srv.server_close()
        super().tearDown()

    def req(self, path, body=None):
        data = json.dumps(body).encode() if body is not None else None
        r = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", data=data,
                                   headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(r, timeout=60) as resp:
                return resp.status, json.loads(resp.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    def test_endpoints(self):
        code, d = self.req("/api/quantum/health")
        self.assertEqual((code, d["cloud_freigeschaltet"], d["qpu_freigeschaltet"]), (200, False, False))
        code, d = self.req("/api/quantum/providers")
        self.assertEqual({p["name"] for p in d["anbieter"]}, {"ibm", "braket", "azure"})
        code, d = self.req("/api/quantum/providers/ibm/devices")
        self.assertEqual((code, d["geraete"]), (200, []))
        self.assertEqual(self.req("/api/quantum/providers/nix/status")[0], 404)
        code, d = self.req("/api/quantum/algorithms")
        arten = {a["name"]: a["art"] for a in d["algorithmen"]}
        self.assertEqual(arten["annealing"], labels.QUANTUM_INSPIRED)
        code, d = self.req("/api/quantum/jobs", {"vorlage": "ghz", "qubits": 3, "shots": 300})
        self.assertEqual(code, 200, d)
        job = d["quantum_auftrag"]
        self.assertEqual((job["status"], job["label"]), ("DONE", labels.LOCAL_SIMULATION))
        code, d = self.req(f"/api/quantum/jobs/{job['id']}")
        self.assertEqual(d["auftrag"]["id"], job["id"])
        self.assertEqual(self.req(f"/api/quantum/jobs/{job['id']}/approve", {})[0], 403)
        self.assertEqual(self.req("/api/quantum/jobs/gibtsnicht")[0], 404)
        code, d = self.req("/api/quantum/usage")
        self.assertEqual(d["einstellungen"]["QUANTUM_MONTHLY_BUDGET"], 0.0)
        code, d = self.req("/api/quantum/metrics")
        self.assertGreaterEqual(d["auftraege"], 1)
        code, d = self.req("/api/quantum/simulations")
        self.assertEqual(d["art"], labels.LOCAL_SIMULATION)

    def test_post_needs_json_content_type(self):
        r = urllib.request.Request(f"http://127.0.0.1:{self.port}/api/quantum/jobs", data=b"{}",
                                   headers={"Content-Type": "text/plain"})
        with self.assertRaises(urllib.error.HTTPError) as cm:
            urllib.request.urlopen(r, timeout=10)
        self.assertEqual(cm.exception.code, 415)



class TestHardening(Base):
    def test_corrupt_job_file_is_set_aside_not_deleted(self):
        from centpilot_platform.cloud.settings import quantum_dir
        f = quantum_dir() / "jobs.json"
        f.write_text("{kaputt", encoding="utf-8")
        s = JobStore()
        self.assertEqual(s.list(), [])
        self.assertTrue(list(quantum_dir().glob("jobs.defekt-*.json")))

    def test_corrupt_device_file_locks_all_tokens(self):
        from centpilot_platform.security import DeviceRegistry
        reg = DeviceRegistry()
        tok = reg.add("Handy", "steuerung")
        reg.path.write_text("[{", encoding="utf-8")
        self.assertIsNone(DeviceRegistry().verify(tok))

    def test_redact(self):
        from centpilot_platform.security.secrets import redact
        os.environ["CP_IBM_QUANTUM_TOKEN"] = "geheimer-test-wert-123"
        txt = redact("Fehler bei token=abc123 mit geheimer-test-wert-123 und cp_1234abcd_" + "x" * 30
                     + " SharedAccessKey=zzz;")
        self.assertNotIn("geheimer-test-wert-123", txt)
        self.assertNotIn("abc123", txt)
        self.assertNotIn("x" * 30, txt)
        self.assertNotIn("zzz", txt)

    def test_gpu_never_claimed_without_gpu(self):
        from centpilot_platform.quantum.backends import QiskitAerGPU
        svc = self.service()
        j = svc.create_job(self.bell, 50, "t", target="local_gpu")
        if QiskitAerGPU().available():
            self.assertEqual(j.device, "qiskit-aer-gpu")
        else:
            self.assertNotEqual(j.device, "qiskit-aer-gpu")
            self.assertIn("Keine GPU", j.reason)


class TestCliTable(Base):
    def test_status_table_shows_brake_and_verification(self):
        from centpilot_platform.__main__ import status_table
        svc = self.service()
        t = status_table(svc.providers_status(), svc.usage())
        self.assertIn("Cloud aus", t)
        self.assertIn("Echte Hardware aus", t)
        self.assertIn("Testanbieter", t)


class TestIbmSetup(Base):
    def test_wizard_writes_settings_but_never_the_brake(self):
        from centpilot_platform.__main__ import setup_ibm
        with mock.patch("centpilot_platform.security.secrets.set_secret", return_value=True) as ss:
            txt = setup_ibm(ask=lambda _: "crn:v1:test", ask_secret=lambda _: "nur-test")
        ss.assert_called_once_with("IBM_QUANTUM_TOKEN", "nur-test")
        s = QuantumSettings.load()
        self.assertEqual(s.provider("ibm"), {"plan": "open", "instance": "crn:v1:test"})
        self.assertFalse(s.cloud_enabled)
        self.assertFalse(s.qpu_enabled)
        self.assertNotIn("nur-test", (Path(self.tmp.name) / "quantum" / "settings.json").read_text())
        self.assertIn("Kostenbremse unverändert", txt)


class TestApiV1AndOptimize(TestQuantumApi):
    def test_openapi_lists_only_existing_routes(self):
        code, spec = self.req("/api/v1/openapi.json")
        self.assertEqual(code, 200)
        self.assertEqual(spec["openapi"], "3.1.0")
        for path, ops in spec["paths"].items():
            concrete = path.replace("{p}", "ibm").replace("{id}", "gibtsnicht")
            for op in ops:
                if op == "get":
                    c, d = self.req(concrete)
                    self.assertNotEqual(d.get("fehler"), "Unbekannte Adresse", path)

    def test_optimize_abo_compares_and_labels(self):
        code, d = self.req("/api/v1/quantum/optimize", {"aufgabe": "abo", "budget": 30})
        self.assertEqual(code, 200, d)
        r = d["ergebnis"]
        arten = [v["art"] for v in r["verfahren"]]
        self.assertEqual(arten[0], labels.LOCAL_CLASSICAL)
        self.assertIn(labels.QUANTUM_INSPIRED, arten)
        self.assertNotIn(labels.REAL_QUANTUM_HARDWARE, arten)
        self.assertLessEqual(r["kosten_behalten"], 30)
        self.assertEqual(r["empfehlung"], "klassisch")
        ref = r["verfahren"][0]
        self.assertTrue(all(v["wert"] <= ref["wert"] for v in r["verfahren"] if v["zulaessig"]))
        self.assertEqual(self.req("/api/quantum/optimize", {"abos": [{"name": "x", "preis": -1, "nutzen": 5}]})[0], 400)
        self.assertEqual(self.req("/api/quantum/optimize", {"abos": [{"name": "x", "preis": 1, "nutzen": 5}] * 9})[0], 400)


if __name__ == "__main__":
    unittest.main()
