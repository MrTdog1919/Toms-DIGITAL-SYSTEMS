"""Routenplanung (z. B. Lieferroute): klassisch mit Nächster-Nachbar + 2-opt. Zeigt, warum hier kein Quantenverfahren
eingesetzt wird. Nur fiktive Koordinaten; keine Adressen oder Arbeitgeberdaten."""
from __future__ import annotations

import math
import time
from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np


def _len(route, D):
    return sum(D[route[i], route[(i + 1) % len(route)]] for i in range(len(route)))


def plan_route(points: Optional[Sequence[Tuple[float, float]]] = None, n: int = 12, seed: int = 1) -> Dict:
    if points is None:
        rng = np.random.default_rng(seed)
        points = rng.uniform(0, 10, size=(n, 2)).round(2).tolist()
    P = np.asarray(points, float)
    if P.ndim != 2 or P.shape[1] != 2 or not 3 <= len(P) <= 500:
        raise ValueError("3 bis 500 Punkte (x, y) nötig")
    t0 = time.perf_counter()
    D = np.sqrt(((P[:, None] - P[None]) ** 2).sum(-1))
    left = set(range(1, len(P)))
    route = [0]
    while left:
        nxt = min(left, key=lambda j: D[route[-1], j])
        route.append(nxt)
        left.remove(nxt)
    nn = _len(route, D)
    improved = True
    while improved:
        improved = False
        for i in range(1, len(route) - 1):
            for k in range(i + 1, len(route)):
                a, b = route[i - 1], route[i]
                c, d = route[k], route[(k + 1) % len(route)]
                if D[a, c] + D[b, d] < D[a, b] + D[c, d] - 1e-12:
                    route[i:k + 1] = reversed(route[i:k + 1])
                    improved = True
    L = _len(route, D)
    secs = time.perf_counter() - t0
    qubits = len(P) ** 2
    return {"art": "klassisch", "stopps": len(P), "route": route, "laenge": round(L, 2), "laenge_naechster_nachbar": round(nn, 2),
            "sekunden": round(secs, 4), "qubits_fuer_quantenformulierung": qubits,
            "text": (f"Route mit {len(P)} Stopps: Länge {L:.1f} (vorher {nn:.1f}), berechnet in {secs * 1000:.0f} ms. "
                     f"Quanten-Optimierung lohnt sich hier nicht: Die QUBO-Form bräuchte {qubits} Qubits – weit mehr als "
                     f"simulierbar – und klassische Verfahren sind schneller und zuverlässig.")}
