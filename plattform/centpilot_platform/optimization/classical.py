"""Klassische Referenzlöser. Immer zuerst gerechnet – sie sind der Maßstab."""
from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Dict, List, Optional

import numpy as np

from .problem import QUBO

EXACT_MAX = 22  # vollständige Suche bis 2^22 ≈ 4 Mio. Belegungen


@dataclass
class Solution:
    method: str
    x: List[int]
    cost: float
    seconds: float
    exact: bool = False
    meta: Dict = field(default_factory=dict)

    def to_dict(self):
        return dict(self.__dict__)


def _bits(i: int, n: int) -> List[int]:
    return [(i >> k) & 1 for k in range(n)]


def exact(q: QUBO) -> Solution:
    if q.n > EXACT_MAX:
        raise ValueError(f"Vollständige Suche nur bis {EXACT_MAX} Variablen")
    t = time.perf_counter()
    c = q.all_costs()
    i = int(np.argmin(c))
    return Solution("vollständige Suche", _bits(i, q.n), float(c[i]), time.perf_counter() - t, exact=True)


def simulated_annealing(q: QUBO, sweeps: int = 2000, restarts: int = 8, seed: Optional[int] = None,
                        t_start: Optional[float] = None, t_end: float = 1e-3) -> Solution:
    rng = np.random.default_rng(seed)
    t0 = time.perf_counter()
    n = q.n
    S = q.Q + q.Q.T - np.diag(np.diag(q.Q))  # symmetrisch, Diagonale einfach
    scale = t_start or max(1e-9, float(np.abs(S).sum(axis=1).max()))
    best_x, best_c = None, np.inf
    for _ in range(restarts):
        x = rng.integers(0, 2, n).astype(float)
        cur = q.cost(x)
        for T in np.geomspace(scale, t_end * scale, sweeps):
            i = int(rng.integers(n))
            d = 1 - 2 * x[i]  # +1 setzen, −1 löschen
            delta = d * (S[i, i] + (S[i] @ x - S[i, i] * x[i]))
            if delta <= 0 or rng.random() < np.exp(-delta / T):
                x[i] += d
                cur += delta
                if cur < best_c - 1e-12:
                    best_c, best_x = cur, x.copy()
        if best_x is None:
            best_x, best_c = x.copy(), cur
    return Solution("Simulated Annealing", [int(v) for v in best_x], float(q.cost(best_x)), time.perf_counter() - t0,
                    meta={"sweeps": sweeps, "restarts": restarts})


def greedy_local(q: QUBO, seed: Optional[int] = None, restarts: int = 20) -> Solution:
    rng = np.random.default_rng(seed)
    t0 = time.perf_counter()
    best_x, best_c = None, np.inf
    for _ in range(restarts):
        x = rng.integers(0, 2, q.n)
        c = q.cost(x)
        improved = True
        while improved:
            improved = False
            for i in rng.permutation(q.n):
                x[i] ^= 1
                c2 = q.cost(x)
                if c2 < c - 1e-12:
                    c, improved = c2, True
                else:
                    x[i] ^= 1
        if c < best_c:
            best_c, best_x = c, x.copy()
    return Solution("Lokale Suche", [int(v) for v in best_x], float(best_c), time.perf_counter() - t0)


def solve_classical(q: QUBO, seed: Optional[int] = None) -> Solution:
    """Beste klassische Referenz: exakt, wenn klein genug, sonst Simulated Annealing."""
    return exact(q) if q.n <= EXACT_MAX else simulated_annealing(q, seed=seed)
