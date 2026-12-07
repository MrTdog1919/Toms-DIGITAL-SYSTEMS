"""Quantum Core – Unit- und Regressionstests (nur NumPy nötig).
Aufruf (im Ordner plattform/): python -m unittest discover -s tests -v
"""
import math
import unittest

import numpy as np

from centpilot_platform.quantum import (Circuit, DensityMatrixSimulator, NoiseModel, StabilizerSimulator,
                                        StateVectorSimulator, choose_backend, run)
from centpilot_platform.quantum import gates as G
from centpilot_platform.quantum._common import BudgetExceeded
from centpilot_platform.infrastructure.resources import ResourceGuard, ResourceError, estimate_bytes, intel_generation

SV = StateVectorSimulator()
GB = 1024 ** 3


def random_circuit(n, depth, rng, clifford=False):
    one = ["x", "y", "z", "h", "s", "sdg"] + ([] if clifford else ["t", "tdg", "rx", "ry", "rz", "p"])
    two = ["cx", "cz", "swap"]
    c = Circuit(n, name="zufall")
    for _ in range(depth):
        r = rng.random()
        if n >= 3 and not clifford and r < 0.1:
            c.add("ccx", list(rng.choice(n, 3, replace=False)))
        elif n >= 2 and r < 0.45:
            c.add(two[rng.integers(len(two))], list(rng.choice(n, 2, replace=False)))
        else:
            g = one[rng.integers(len(one))]
            c.add(g, [int(rng.integers(n))], [float(rng.uniform(-math.pi, math.pi))] if G.spec(g).num_params else [])
    return c


class TestGates(unittest.TestCase):
    def test_all_required_gates_exist_and_are_unitary(self):
        for name in ["x", "y", "z", "h", "cx", "cz", "swap", "rx", "ry", "rz", "p", "t", "ccx", "cnot", "toffoli", "phase"]:
            g = G.spec(name)
            u = G.matrix(name, (0.37,) * g.num_params)
            self.assertTrue(np.allclose(u.conj().T @ u, np.eye(u.shape[0])), name)

    def test_rotation_convention(self):
        self.assertTrue(np.allclose(G.matrix("rx", (math.pi,)), -1j * G.matrix("x")))
        self.assertTrue(np.allclose(G.matrix("rz", (math.pi / 2,)), np.exp(-1j * math.pi / 4) * G.matrix("s")))
        self.assertTrue(np.allclose(G.matrix("p", (math.pi / 4,)), G.matrix("t")))

    def test_validation(self):
        c = Circuit(2)
        with self.assertRaises(ValueError): c.cx(0, 0)
        with self.assertRaises(ValueError): c.h(2)
        with self.assertRaises(KeyError): c.add("foo", [0])
        with self.assertRaises(ValueError): c.add("rx", [0])
        with self.assertRaises(ValueError): Circuit(0)


class TestStateVector(unittest.TestCase):
    def test_superposition(self):
        p = SV.probabilities(Circuit(1).h(0))
        self.assertTrue(np.allclose(p, [0.5, 0.5]))

    def test_bell_entanglement(self):
        sv = SV.statevector(Circuit.bell())
        self.assertTrue(np.allclose(sv, [1 / math.sqrt(2), 0, 0, 1 / math.sqrt(2)]))

    def test_qubit_order_little_endian(self):
        p = SV.probabilities(Circuit(3).x(0))
        self.assertAlmostEqual(p[1], 1.0)  # |001> → Qubit 0 = niedrigstes Bit
        counts = SV.sample(Circuit(3).x(0), shots=10, seed=1)
        self.assertEqual(counts, {"001": 10})

    def test_toffoli_truth_table(self):
        for a in (0, 1):
            for b in (0, 1):
                c = Circuit(3)
                if a: c.x(0)
                if b: c.x(1)
                c.ccx(0, 1, 2)
                idx = a | (b << 1) | ((a & b) << 2)
                self.assertAlmostEqual(SV.probabilities(c)[idx], 1.0)

    def test_swap(self):
        self.assertAlmostEqual(SV.probabilities(Circuit(2).x(0).swap(0, 1))[2], 1.0)

    def test_ry_probability(self):
        theta = 1.1
        p = SV.probabilities(Circuit(1).ry(theta, 0))
        self.assertAlmostEqual(p[1], math.sin(theta / 2) ** 2)

    def test_norm_preserved(self):
        rng = np.random.default_rng(3)
        for _ in range(20):
            sv = SV.statevector(random_circuit(4, 30, rng))
            self.assertAlmostEqual(float(np.vdot(sv, sv).real), 1.0, places=10)

    def test_sampling_reproducible_and_statistically_correct(self):
        c = Circuit(1).ry(2 * math.asin(math.sqrt(0.3)), 0)
        a = SV.sample(c, shots=20000, seed=42)
        self.assertEqual(a, SV.sample(c, shots=20000, seed=42))
        self.assertAlmostEqual(a.get("1", 0) / 20000, 0.3, delta=0.015)

    def test_time_budget(self):
        c = Circuit(16)
        for _ in range(4000):
            c.h(0)
        with self.assertRaises(BudgetExceeded):
            StateVectorSimulator(max_seconds=0.01).statevector(c)


class TestNoiseAndDensity(unittest.TestCase):
    def test_density_matches_statevector_without_noise(self):
        rng = np.random.default_rng(5)
        dm = DensityMatrixSimulator()
        for _ in range(10):
            c = random_circuit(3, 20, rng)
            self.assertTrue(np.allclose(dm.probabilities(c), SV.probabilities(c), atol=1e-10))
            self.assertAlmostEqual(dm.purity(dm.density_matrix(c)), 1.0, places=10)

    def test_full_depolarizing_gives_mixed_state(self):
        rho = DensityMatrixSimulator().density_matrix(Circuit(1).h(0), NoiseModel(p1=0.75))
        self.assertTrue(np.allclose(rho, np.eye(2) / 2))

    def test_readout_error(self):
        p = DensityMatrixSimulator().probabilities(Circuit(2), NoiseModel(readout=0.1))
        self.assertTrue(np.allclose(p, [0.81, 0.09, 0.09, 0.01]))

    def test_trajectories_agree_with_density(self):
        c = Circuit.ghz(3)
        nm = NoiseModel(0.03, 0.08, 0.02)
        exact = DensityMatrixSimulator().probabilities(c, nm)
        counts = SV.sample(c, shots=40000, seed=11, noise=nm, trajectories=2000)
        for i, pe in enumerate(exact):
            self.assertAlmostEqual(counts.get(format(i, "03b"), 0) / 40000, pe, delta=0.012)


class TestStabilizer(unittest.TestCase):
    def test_ghz_many_qubits(self):
        counts = StabilizerSimulator().sample(Circuit.ghz(60), shots=200, seed=1)
        self.assertEqual(set(counts), {"0" * 60, "1" * 60})

    def test_matches_statevector_support(self):
        rng = np.random.default_rng(9)
        for _ in range(25):
            c = random_circuit(4, 25, rng, clifford=True)
            p = SV.probabilities(c)
            support = {format(i, "04b") for i in np.nonzero(p > 1e-9)[0]}
            counts = StabilizerSimulator().sample(c, shots=400, seed=int(rng.integers(1e6)))
            self.assertTrue(set(counts) <= support, (c.to_dict(), counts, support))
            # Clifford-Zustände sind auf ihrem Träger gleichverteilt
            exp = 400 / len(support)
            for k in support:
                self.assertAlmostEqual(counts.get(k, 0), exp, delta=max(6, 5 * math.sqrt(exp)))

    def test_rejects_non_clifford(self):
        with self.assertRaises(ValueError):
            StabilizerSimulator().sample(Circuit(1).t(0), 10)


class TestResourcesAndSelection(unittest.TestCase):
    def test_memory_estimate(self):
        self.assertEqual(estimate_bytes("statevector", 10), 3 * 16 * 1024)
        self.assertEqual(estimate_bytes("density", 3), 3 * 16 * 64)

    def test_guard_on_16gb_machine(self):
        g = ResourceGuard(available_bytes=10 * GB)  # typischer freier Speicher auf 16 GB
        self.assertEqual(g.max_qubits("statevector"), 26)
        self.assertEqual(g.max_qubits("density"), 13)
        with self.assertRaises(ResourceError):
            g.check("statevector", 30)

    def test_choose_backend(self):
        g = ResourceGuard(available_bytes=2 * GB)
        self.assertEqual(choose_backend(Circuit.bell(), guard=g)[0].name, "cp-statevector")
        self.assertEqual(choose_backend(Circuit.ghz(50), guard=g)[0].name, "cp-stabilizer")
        self.assertEqual(choose_backend(Circuit.bell(), NoiseModel(0.01), g)[0].name, "cp-density")
        self.assertEqual(choose_backend(Circuit.ghz(16), NoiseModel(0.01), g)[0].name, "cp-statevector")
        with self.assertRaises(ResourceError):
            choose_backend(Circuit(40).t(0), guard=g)

    def test_run_result(self):
        r = run(Circuit.bell(), shots=500, seed=3)
        self.assertEqual(sum(r.counts.values()), 500)
        self.assertEqual(set(r.counts), {"00", "11"})
        self.assertAlmostEqual(r.probabilities["00"], 0.5)
        self.assertTrue(r.reason)

    def test_intel_generation(self):
        self.assertEqual(intel_generation("Intel(R) Core(TM) i5-8400 CPU @ 2.80GHz"), 8)
        self.assertEqual(intel_generation("Intel(R) Core(TM) i5-12400F"), 12)
        self.assertEqual(intel_generation("Intel(R) Core(TM) i5-4690K CPU"), 4)
        self.assertIsNone(intel_generation("AMD Ryzen 5"))

    def test_json_roundtrip(self):
        c = Circuit(3).h(0).rx(0.5, 1).ccx(0, 1, 2).p(0.2, 2)
        c2 = Circuit.from_json(c.to_json())
        self.assertEqual(c.to_dict(), c2.to_dict())
        self.assertTrue(np.allclose(SV.statevector(c), SV.statevector(c2)))


if __name__ == "__main__":
    unittest.main()
