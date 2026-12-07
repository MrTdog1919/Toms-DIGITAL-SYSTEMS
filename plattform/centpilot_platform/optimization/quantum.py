"""Quantenalgorithmen für QUBO-Probleme im Simulator: QAOA und VQE.

Beide nutzen den eigenen Zustandsvektor-Simulator aus dem Quantum Core. Die Energie wird exakt aus den
Wahrscheinlichkeiten berechnet (kein Schätzrauschen), das Endergebnis per Sampling ermittelt – wie auf echter Hardware.
"""
from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Dict, List, Optional

import numpy as np

from ..infrastructure.resources import ResourceGuard
from ..quantum import Circuit, StateVectorSimulator
from ..quantum._common import Deadline
from .nelder_mead import minimize
from .problem import QUBO


@dataclass
class QuantumSolution:
    method: str
    x: List[int]
    cost: float
    seconds: float
    params: List[float]
    expected_cost: float
    evaluations: int
    shots: int
    p_best: float          # Wahrscheinlichkeit, die beste klassische Lösung zu messen
    circuit: Dict = field(default_factory=dict)

    def to_dict(self):
        return dict(self.__dict__)


def qaoa_circuit(q: QUBO, gammas, betas) -> Circuit:
    h, J, _ = q.to_ising()
    n = q.n
    c = Circuit(n, name=f"qaoa_p{len(gammas)}")
    for i in range(n):
        c.h(i)
    for g, b in zip(gammas, betas):
        for i in range(n):
            for j in range(i + 1, n):
                if J[i, j]:
                    c.cx(i, j).rz(2 * g * J[i, j], j).cx(i, j)  # exp(−i·g·J·Z_i Z_j)
        for i in range(n):
            if h[i]:
                c.rz(2 * g * h[i], i)
        for i in range(n):
            c.rx(2 * b, i)
    return c


def vqe_circuit(n: int, thetas, layers: int) -> Circuit:
    """Hardware-effizienter Ansatz: RY-Schicht + CNOT-Kette, wiederholt."""
    c = Circuit(n, name=f"vqe_l{layers}")
    t = iter(thetas)
    for _ in range(layers):
        for i in range(n):
            c.ry(next(t), i)
        for i in range(n - 1):
            c.cx(i, i + 1)
    for i in range(n):
        c.ry(next(t), i)
    return c


def _finish(method, q, circ, params, exp_cost, evals, shots, seed, t0, best_classical) -> QuantumSolution:
    sim = StateVectorSimulator()
    probs = sim.probabilities(circ)
    rng = np.random.default_rng(seed)
    counts = rng.multinomial(shots, probs / probs.sum())
    costs = q.all_costs()
    seen = np.nonzero(counts)[0]
    best = int(seen[np.argmin(costs[seen])])
    x = [(best >> k) & 1 for k in range(q.n)]
    p_best = float(probs[np.isclose(costs, best_classical)].sum()) if best_classical is not None else float("nan")
    return QuantumSolution(method, x, float(costs[best]), time.perf_counter() - t0, [float(v) for v in params],
                           float(exp_cost), evals, shots, p_best, circ.summary())


def qaoa(q: QUBO, p: int = 2, shots: int = 1024, seed: Optional[int] = None, max_evals: int = 300,
         max_seconds: Optional[float] = 120, best_classical: Optional[float] = None,
         guard: Optional[ResourceGuard] = None) -> QuantumSolution:
    (guard or ResourceGuard()).check("statevector", q.n)
    t0 = time.perf_counter()
    dl = Deadline(max_seconds)
    costs = q.all_costs()
    sim = StateVectorSimulator()
    scale = max(1e-9, float(np.abs(costs - costs.mean()).max()))

    def energy(theta):
        circ = qaoa_circuit(q, theta[:p], theta[p:])
        return float(sim.probabilities(circ) @ costs) / scale

    # Startwerte: grobe Suche für die erste Schicht, dann lineare Rampe
    h, J, _ = q.to_ising()
    gscale = 1 / max(1e-9, float(max(np.abs(J).max(), np.abs(h).max())))
    best0, bestv = None, np.inf
    for g in np.linspace(0.1, 1.0, 5) * gscale:
        for b in np.linspace(0.1, 0.7, 4):
            th = np.array([g * (k + 1) / p for k in range(p)] + [b * (p - k) / p for k in range(p)])
            v = energy(th)
            if v < bestv:
                best0, bestv = th, v
    theta, val, evals = minimize(energy, best0, step=0.2, max_evals=max_evals, deadline_check=dl.check)
    circ = qaoa_circuit(q, theta[:p], theta[p:])
    return _finish(f"QAOA (p={p})", q, circ, theta, val * scale, evals + 20, shots, seed, t0, best_classical)


def vqe(q: QUBO, layers: int = 2, shots: int = 1024, seed: Optional[int] = None, max_evals: int = 600,
        max_seconds: Optional[float] = 120, best_classical: Optional[float] = None, restarts: int = 3,
        guard: Optional[ResourceGuard] = None) -> QuantumSolution:
    (guard or ResourceGuard()).check("statevector", q.n)
    t0 = time.perf_counter()
    dl = Deadline(max_seconds)
    costs = q.all_costs()
    sim = StateVectorSimulator()
    n = q.n
    k = n * (layers + 1)

    def energy(theta):
        return float(sim.probabilities(vqe_circuit(n, theta, layers)) @ costs)

    rng = np.random.default_rng(seed)
    best = (None, np.inf, 0)
    total = 0
    for _ in range(restarts):
        th, v, e = minimize(energy, rng.uniform(0, np.pi, k), step=0.6, max_evals=max_evals, deadline_check=dl.check)
        total += e
        if v < best[1]:
            best = (th, v, e)
    circ = vqe_circuit(n, best[0], layers)
    return _finish(f"VQE ({layers} Schichten)", q, circ, best[0], best[1], total, shots, seed, t0, best_classical)
