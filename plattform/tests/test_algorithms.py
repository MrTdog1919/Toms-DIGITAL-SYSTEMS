"""Algorithmen-Bibliothek: Grover, QFT, Shor, QML, Annealing, mcz, unitary, Orchestrator-Anbindung, Route."""
import math
import unittest

import numpy as np

from centpilot_platform.algorithms import (ALGORITHMEN, SimulatedQuantumAnnealer, grover, grover_circuit, list_annealers,
                                           mcz, qft_circuit, qml_classifier, run_algorithm, shor)
from centpilot_platform.algorithms.annealing import HardwareAnnealerDraft
from centpilot_platform.intelligence import Orchestrator
from centpilot_platform.intelligence.route import plan_route
from centpilot_platform.optimization import exact, maxcut
from centpilot_platform.quantum import Circuit, StateVectorSimulator

SV = StateVectorSimulator()


class TestBlocks(unittest.TestCase):
    def test_mcz_is_phase_on_all_ones(self):
        for k in (1, 2, 3, 4, 5):
            anc = max(0, k - 3)
            for basis in range(2 ** k):
                c = Circuit(k + anc)
                for q in range(k):
                    if (basis >> q) & 1:
                        c.x(q)
                ref = SV.statevector(c)
                mcz(c, list(range(k)), list(range(k, k + anc)))
                v = SV.statevector(c)
                sign = -1 if basis == 2 ** k - 1 else 1
                self.assertTrue(np.allclose(v, sign * ref), (k, basis))  # Hilfs-Qubits wieder |0⟩

    def test_inverse_qft(self):
        c = qft_circuit(4)
        c.instructions += qft_circuit(4, inverse=True).instructions
        b = Circuit(4).x(0).x(2)
        b.instructions += c.instructions
        self.assertAlmostEqual(SV.probabilities(b)[5], 1.0)

    def test_unitary_validation(self):
        with self.assertRaises(ValueError):
            Circuit(2).unitary(np.ones((4, 4)), [0, 1])
        with self.assertRaises(ValueError):
            Circuit(2).unitary(np.eye(2), [0, 1])
        c = Circuit(2).unitary(np.array([[0, 1], [1, 0]]), [1])
        self.assertAlmostEqual(SV.probabilities(c)[2], 1.0)
        self.assertFalse(c.is_clifford())
        self.assertEqual(Circuit.from_json(c.to_json()).to_dict(), c.to_dict())


class TestGrover(unittest.TestCase):
    def test_finds_marked(self):
        for n, m in ((2, [3]), (3, [5]), (4, [11]), (5, [3, 17]), (6, [42])):
            r = grover(n, m, shots=800, seed=2)
            self.assertGreater(r["trefferquote"], 0.85, (n, m, r["top"]))
            self.assertAlmostEqual(r["trefferquote"], r["trefferquote_theorie"], delta=0.06)

    def test_validation(self):
        for bad in ((1, [0]), (3, [9]), (3, []), (3, [0, 1, 2, 3, 4])):
            with self.assertRaises(ValueError):
                grover(*bad)

    def test_circuit_size(self):
        self.assertEqual(grover_circuit(5, [1]).num_qubits, 7)  # 5 + 2 Hilfs-Qubits


class TestShor(unittest.TestCase):
    def test_factors(self):
        for N, f in ((15, [3, 5]), (21, [3, 7]), (35, [5, 7])):
            r = shor(N, seed=1)
            self.assertEqual(r["faktoren"], f, r)

    def test_classical_shortcuts(self):
        self.assertEqual(shor(13)["faktoren"], [13])
        self.assertEqual(shor(22)["faktoren"], [2, 11])
        self.assertEqual(shor(49)["faktoren"], [7, 7])
        with self.assertRaises(ValueError):
            shor(64)


class TestQmlAndAnnealing(unittest.TestCase):
    def test_qml_learns(self):
        r = qml_classifier(n_train=24, n_test=40, max_evals=200)
        self.assertGreater(r["genauigkeit_quanten"], 0.7)
        self.assertIn(r["art"], ("quantensimulation",))

    def test_sqa_finds_maxcut(self):
        rng = np.random.default_rng(3)
        q = maxcut([(i, j, 1.0) for i in range(10) for j in range(i + 1, 10) if rng.random() < 0.4])
        r = SimulatedQuantumAnnealer().solve(q, seed=1)
        self.assertAlmostEqual(r["kosten"], exact(q).cost)
        self.assertEqual(r["art"], "quanteninspiriert")

    def test_hardware_locked(self):
        self.assertFalse([a for a in list_annealers() if a["art"] == "quantenhardware"][0]["verfuegbar"])
        with self.assertRaises(PermissionError):
            HardwareAnnealerDraft().solve(maxcut([(0, 1, 1)]))


class TestRegistryAndOrchestrator(unittest.TestCase):
    def test_registry_honest(self):
        for name in ("grover", "qft", "shor"):
            r = run_algorithm(name)
            self.assertIn(r["art"], ("klassisch", "quantensimulation", "quanteninspiriert"))
            self.assertIn("urteil", r)
            self.assertNotIn("Quantenvorteil nachgewiesen", r["urteil"])
        with self.assertRaises(ValueError):
            run_algorithm("teleport")

    def test_orchestrator_routes(self):
        o = Orchestrator()
        for text, kind in (("Optimiere meine Lieferroute mit 15 Stopps", "route"), ("Grover-Suche mit 3 Qubits", "algorithmus"),
                           ("Faktorisiere 15 mit Shor", "algorithmus")):
            res = o.ask(text)
            self.assertEqual(res[0].kind, kind)
            self.assertTrue(res[0].passed, res[0].checks)

    def test_route(self):
        r = plan_route(n=20, seed=4)
        self.assertEqual(sorted(r["route"]), list(range(20)))
        self.assertLessEqual(r["laenge"], r["laenge_naechster_nachbar"])
        self.assertEqual(r["art"], "klassisch")


if __name__ == "__main__":
    unittest.main()
