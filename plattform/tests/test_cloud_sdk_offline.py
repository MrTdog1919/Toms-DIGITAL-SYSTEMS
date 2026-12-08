"""Adapter gegen die ECHTEN Anbieter-SDKs prüfen – offline, ohne Zugangsdaten, ohne Kosten.
Läuft nur, wenn die SDKs installiert sind (CI-Job „Cloud-SDKs“). Ersetzt KEINE Live-Prüfung beim Anbieter."""
import importlib.util
import os
import tempfile
import unittest
from unittest import mock

from centpilot_platform.cloud.ibm import IBMQuantumProvider
from centpilot_platform.cloud.qasm import braket_counts_to_centpilot, to_openqasm3
from centpilot_platform.cloud.settings import QuantumSettings
from centpilot_platform.intelligence.agents import TEMPLATES
from centpilot_platform.quantum import Circuit, run


def has(mod):
    try:
        return importlib.util.find_spec(mod) is not None
    except ModuleNotFoundError:
        return False


@unittest.skipUnless(has("braket.devices"), "amazon-braket-sdk nicht installiert")
class TestBraketSdk(unittest.TestCase):
    def test_openqasm_runs_identically_on_braket_local_simulator(self):
        from braket.devices import LocalSimulator
        from braket.ir.openqasm import Program
        c = Circuit(3).x(0).h(1).cx(1, 2).ry(0.7, 0).rz(0.3, 2).s(1).t(2).swap(0, 2).ccx(0, 1, 2)
        c.p(0.4, 1).sdg(0).tdg(1).cz(0, 2).rx(1.1, 1).y(2).z(0)
        res = LocalSimulator().run(Program(source=to_openqasm3(c)), shots=20000).result()
        got = braket_counts_to_centpilot(res.measurement_counts)
        ref = run(c, shots=20000, seed=3).counts
        tv = 0.5 * sum(abs(got.get(k, 0) - ref.get(k, 0)) for k in set(got) | set(ref)) / 20000
        self.assertLess(tv, 0.03)

    def test_aws_classes_have_used_methods(self):
        from braket.aws import AwsDevice, AwsQuantumTask
        for o, n in ((AwsDevice, "get_devices"), (AwsDevice, "run"), (AwsQuantumTask, "state"),
                     (AwsQuantumTask, "cancel"), (AwsQuantumTask, "result")):
            self.assertTrue(hasattr(o, n), n)


@unittest.skipUnless(has("qiskit_ibm_runtime") and has("qiskit_aer"), "qiskit-ibm-runtime oder qiskit-aer (für das Fake-Backend) nicht installiert")
class TestIbmSdk(unittest.TestCase):
    def test_submit_and_result_with_fake_backend(self):
        from qiskit_ibm_runtime.fake_provider import FakeManilaV2

        jobs = {}

        class Svc:
            def backend(self, name): return FakeManilaV2()
            def backends(self): return [FakeManilaV2()]
            def job(self, jid): return jobs[jid]

        with tempfile.TemporaryDirectory() as d, mock.patch.dict(os.environ, {"CP_PLATTFORM_DATA": d,
                                                                             "CP_IBM_QUANTUM_TOKEN": "nur-test"}):
            p = IBMQuantumProvider(QuantumSettings.load())
            with mock.patch.object(IBMQuantumProvider, "_service", lambda self: Svc()):
                dev = p.list_devices()[0]
                self.assertEqual((dev.name, dev.qubits), ("fake_manila", 5))
                from qiskit_ibm_runtime import SamplerV2
                real_run = SamplerV2.run

                def keep(self, pubs, shots=None):
                    j = real_run(self, pubs, shots=shots)
                    jobs[j.job_id()] = j
                    return j
                with mock.patch.object(SamplerV2, "run", keep):
                    jid = p.submit_job(TEMPLATES["ghz"](3), 2000, dev)
                counts = p.get_job_result(jid)
                self.assertEqual(sum(counts.values()), 2000)
                self.assertGreater(counts.get("000", 0) + counts.get("111", 0), 1600)
                self.assertEqual(p.get_job_status(jid), "DONE")


@unittest.skipUnless(has("azure.quantum"), "azure-quantum nicht installiert")
class TestAzureSdk(unittest.TestCase):
    def test_used_names_exist(self):
        import azure.quantum as aq
        from azure.quantum.qiskit import AzureQuantumProvider  # noqa: F401
        for n in ("from_connection_string", "get_targets", "get_job", "cancel_job"):
            self.assertTrue(hasattr(aq.Workspace, n), n)


if __name__ == "__main__":
    unittest.main()
