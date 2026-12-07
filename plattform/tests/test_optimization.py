"""Optimierer: klassische Referenz, Ising-Umrechnung, QAOA, VQE, Pipeline (nur NumPy nötig)."""
import itertools
import unittest

import numpy as np

from centpilot_platform.infrastructure.resources import ResourceGuard
from centpilot_platform.optimization import (QUBO, exact, greedy_local, knapsack, knapsack_check, maxcut,
                                             number_partition, optimize, qaoa, qaoa_circuit, simulated_annealing,
                                             suitability, vqe)
from centpilot_platform.quantum import StateVectorSimulator

SQUARE = [(0, 1, 1), (1, 2, 1), (2, 3, 1), (3, 0, 1), (0, 2, 1)]


def brute(q):
    return min(q.cost(x) for x in itertools.product([0, 1], repeat=q.n))


class TestProblems(unittest.TestCase):
    def test_all_costs_match_cost(self):
        rng = np.random.default_rng(1)
        q = QUBO(rng.normal(size=(5, 5)), 1.5)
        c = q.all_costs()
        for i in range(32):
            self.assertAlmostEqual(c[i], q.cost([(i >> k) & 1 for k in range(5)]))

    def test_ising_conversion(self):
        rng = np.random.default_rng(2)
        q = QUBO(rng.normal(size=(4, 4)), -0.7)
        h, J, const = q.to_ising()
        for x in itertools.product([0, 1], repeat=4):
            z = 1 - 2 * np.array(x)
            self.assertAlmostEqual(q.cost(x), const + h @ z + z @ J @ z, places=10)

    def test_maxcut_value(self):
        q = maxcut(SQUARE)
        self.assertEqual(brute(q), -4)  # 4 von 5 Kanten trennbar

    def test_knapsack_feasible_optimum(self):
        q = knapsack([12, 8, 15, 5], [13, 9, 11, 6], 20, labels=["A", "B", "C", "D"])
        sol = exact(q)
        chk = knapsack_check(q, sol.x)
        self.assertTrue(chk["zulaessig"])
        self.assertEqual(chk["wert"], 23)
        self.assertEqual(sorted(chk["auswahl"]), ["B", "C"])

    def test_partition(self):
        q = number_partition([3, 1, 1, 2, 2, 1])
        self.assertAlmostEqual(exact(q).cost, 0.0)


class TestClassical(unittest.TestCase):
    def test_heuristics_find_optimum_small(self):
        rng = np.random.default_rng(3)
        for _ in range(5):
            q = QUBO(rng.normal(size=(8, 8)))
            opt = exact(q).cost
            self.assertAlmostEqual(simulated_annealing(q, seed=1).cost, opt, places=9)
            self.assertLessEqual(greedy_local(q, seed=1).cost, opt + 1.0)


class TestQuantum(unittest.TestCase):
    def test_qaoa_energy_matches_ising(self):
        q = maxcut(SQUARE)
        g = 0.37
        sv = StateVectorSimulator().statevector(qaoa_circuit(q, [g], [0.0]))  # nur Kosten-Schicht
        const = q.to_ising()[2]
        ref = np.exp(-1j * g * (q.all_costs() - const)) / np.sqrt(2 ** q.n)  # exp(−iγH) auf Gleichverteilung
        phase = sv[0] / ref[0]
        self.assertAlmostEqual(abs(phase), 1.0)
        self.assertTrue(np.allclose(sv, phase * ref))

    def test_qaoa_finds_maxcut(self):
        q = maxcut(SQUARE)
        s = qaoa(q, p=2, seed=1, best_classical=-4)
        self.assertEqual(s.cost, -4)
        self.assertGreater(s.p_best, 0.3)

    def test_vqe_finds_maxcut(self):
        q = maxcut(SQUARE)
        s = vqe(q, layers=2, seed=1, best_classical=-4)
        self.assertEqual(s.cost, -4)


class TestPipeline(unittest.TestCase):
    def test_report_honest(self):
        r = optimize(maxcut(SQUARE))
        self.assertTrue(r.klassisch.exact)
        self.assertEqual(len(r.quanten), 2)
        self.assertIn("klassische Lösung nutzen", r.urteil)
        md = r.markdown()
        self.assertIn("vollständige Suche", md)
        self.assertIn("QAOA", md)

    def test_large_problem_classical_only(self):
        rng = np.random.default_rng(4)
        q = QUBO(rng.normal(size=(24, 24)))
        ok, why = suitability(q, ResourceGuard())
        self.assertFalse(ok)
        r = optimize(q)
        self.assertEqual(r.quanten, [])
        self.assertFalse(r.klassisch.exact)


if __name__ == "__main__":
    unittest.main()
