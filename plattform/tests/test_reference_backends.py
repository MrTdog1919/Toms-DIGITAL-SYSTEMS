"""Vergleich mit Qiskit Aer und Qulacs (werden übersprungen, wenn die Pakete fehlen).
Installieren: pip install qiskit qiskit-aer qulacs
"""
import math
import unittest

import numpy as np

from centpilot_platform.quantum import Circuit, DensityMatrixSimulator, NoiseModel, StateVectorSimulator, get_backend, run
from tests.test_quantum_core import random_circuit

AER = get_backend("qiskit-aer").available()
QULACS = get_backend("qulacs").available()


@unittest.skipUnless(AER, "qiskit-aer nicht installiert")
class TestAgainstQiskit(unittest.TestCase):
    def test_statevector_matches_qiskit(self):
        from qiskit.quantum_info import Statevector
        from centpilot_platform.quantum.backends import to_qiskit
        rng = np.random.default_rng(1)
        for _ in range(30):
            c = random_circuit(4, 30, rng)
            ref = Statevector.from_instruction(to_qiskit(c)).data
            self.assertTrue(np.allclose(StateVectorSimulator().statevector(c), ref, atol=1e-10))

    def test_noise_matches_aer(self):
        c = Circuit.ghz(3).rx(0.4, 1)
        nm = NoiseModel(0.02, 0.06, 0.03)
        exact = DensityMatrixSimulator().probabilities(c, nm)
        r = run(c, shots=40000, seed=5, noise=nm, backend="qiskit-aer")
        for i, pe in enumerate(exact):
            self.assertAlmostEqual(r.counts.get(format(i, "03b"), 0) / 40000, pe, delta=0.012)


@unittest.skipUnless(QULACS, "qulacs nicht installiert")
class TestAgainstQulacs(unittest.TestCase):
    def test_statevector_matches_qulacs(self):
        rng = np.random.default_rng(2)
        q = get_backend("qulacs")
        for _ in range(30):
            c = random_circuit(4, 30, rng)
            self.assertTrue(np.allclose(StateVectorSimulator().statevector(c), q.statevector(c), atol=1e-10))


if __name__ == "__main__":
    unittest.main()
