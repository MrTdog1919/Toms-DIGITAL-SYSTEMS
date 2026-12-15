"""Annealing-Schnittstelle für QUBO-Probleme. Alle Anbieter haben dieselbe Methode solve(qubo).

- SimulatedAnnealer (klassisch)
- SimulatedQuantumAnnealer (quanteninspiriert: Pfadintegral-Monte-Carlo mit Querfeld, läuft klassisch)
- Hardware-Annealer (z. B. D-Wave) nur über einen freigegebenen Cloud-Anbieter – hier nicht aktiv.
"""
from __future__ import annotations

import math
import time
from typing import Dict, List, Optional

import numpy as np

from ..optimization import QUBO, simulated_annealing


class AnnealingProvider:
    name = "basis"
    art = "klassisch"
    available = True

    def solve(self, q: QUBO, seed: Optional[int] = None) -> Dict:
        raise NotImplementedError


class SimulatedAnnealer(AnnealingProvider):
    name, art = "simulated-annealing", "klassisch"

    def solve(self, q, seed=None, sweeps: int = 3000):
        s = simulated_annealing(q, sweeps=sweeps, seed=seed)
        return {"anbieter": self.name, "art": self.art, "x": s.x, "kosten": s.cost, "sekunden": s.seconds}


class SimulatedQuantumAnnealer(AnnealingProvider):
    """Pfadintegral-Monte-Carlo (Suzuki-Trotter): P Kopien des Systems, gekoppelt über ein schwächer werdendes Querfeld."""
    name, art = "sqa", "quanteninspiriert"

    def solve(self, q, seed=None, slices: int = 16, sweeps: int = 400, T: float = 0.05, g0: float = 3.0, g1: float = 0.01):
        t0 = time.perf_counter()
        rng = np.random.default_rng(seed)
        h, J, const = q.to_ising()
        n = q.n
        scale = max(1e-9, float(max(np.abs(J).max(), np.abs(h).max())))
        h, J = h / scale, J / scale
        Js = J + J.T
        P = slices
        S = rng.choice([-1.0, 1.0], size=(P, n))
        best_x, best_c = None, math.inf
        for G in np.geomspace(g0, g1, sweeps):
            jp = -0.5 * P * T * math.log(math.tanh(G / (P * T)))
            for _ in range(n):
                p = int(rng.integers(P))
                i = int(rng.integers(n))
                s = S[p, i]
                loc = h[i] + Js[i] @ S[p]
                nb = S[(p - 1) % P, i] + S[(p + 1) % P, i]
                # E = Σ_p (1/P)·E_klassisch(s_p) − jp·Σ_p s_p·s_{p+1}  →  Änderung beim Umklappen von s_pi:
                dE = -2 * s * loc / P + 2 * jp * s * nb
                if dE <= 0 or rng.random() < math.exp(-dE / T):
                    S[p, i] = -s
        for p in range(P):
            x = ((1 - S[p]) / 2).astype(int)
            c = q.cost(x)
            if c < best_c:
                best_c, best_x = c, x
        return {"anbieter": self.name, "art": self.art, "x": [int(v) for v in best_x], "kosten": float(best_c),
                "sekunden": time.perf_counter() - t0, "scheiben": P}


class HardwareAnnealerDraft(AnnealingProvider):
    """Entwurf: echter Quanten-Annealer über einen Cloud-Anbieter. Gesperrt, bis Tom einen Anbieter, Schlüssel
    und ein Kostenlimit ausdrücklich freigibt (siehe centpilot_platform.cloud)."""
    name, art, available = "hardware-annealer (Entwurf)", "quantenhardware", False

    def solve(self, q, seed=None):
        raise PermissionError("Hardware-Annealing ist nicht freigegeben (Kosten, Konto, Schlüssel nötig).")


def list_annealers() -> List[Dict]:
    return [{"name": a.name, "art": a.art, "verfuegbar": a.available}
            for a in (SimulatedAnnealer(), SimulatedQuantumAnnealer(), HardwareAnnealerDraft())]
