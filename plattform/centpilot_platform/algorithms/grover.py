"""Grover-Suche: findet markierte Einträge unter N = 2^n mit ca. (π/4)·√(N/M) Orakel-Aufrufen statt ~N/2."""
from __future__ import annotations

import math
import time
from typing import Dict, List, Optional, Sequence

import numpy as np

from ..infrastructure.resources import ResourceGuard
from ..quantum import Circuit, NoiseModel, run
from .blocks import mcz

MAX_N = 8  # Such-Qubits; plus Hilfs-Qubits bleibt die Simulation klein


def _validate(n: int, marked: Sequence[int]):
    if not isinstance(n, int) or not 2 <= n <= MAX_N:
        raise ValueError(f"n muss zwischen 2 und {MAX_N} liegen")
    m = sorted(set(int(x) for x in marked))
    if not m or any(not 0 <= x < 2 ** n for x in m):
        raise ValueError(f"Markierte Werte müssen zwischen 0 und {2 ** n - 1} liegen (mindestens einer)")
    if len(m) > 2 ** n // 2:
        raise ValueError("Mehr als die Hälfte markiert – Grover ist dann nicht sinnvoll")
    return m


def grover_circuit(n: int, marked: Sequence[int], iterations: Optional[int] = None) -> Circuit:
    m = _validate(n, marked)
    anc = max(0, n - 3)
    c = Circuit(n + anc, name=f"grover{n}")
    qs = list(range(n))
    a = list(range(n, n + anc))
    k = iterations if iterations is not None else max(1, int(math.floor(math.pi / 4 * math.sqrt(2 ** n / len(m)))))
    for q in qs:
        c.h(q)
    for _ in range(k):
        for x in m:  # Orakel: Phase −1 auf |x⟩
            flips = [q for q in qs if not (x >> q) & 1]
            for q in flips:
                c.x(q)
            mcz(c, qs, a)
            for q in flips:
                c.x(q)
        for q in qs:  # Diffusion: Spiegelung am Mittelwert
            c.h(q).x(q)
        mcz(c, qs, a)
        for q in qs:
            c.x(q).h(q)
    return c


def grover(n: int, marked: Sequence[int], shots: int = 1000, seed: Optional[int] = 1,
           noise: Optional[NoiseModel] = None, guard: Optional[ResourceGuard] = None) -> Dict:
    m = _validate(n, marked)
    N = 2 ** n
    k = max(1, int(math.floor(math.pi / 4 * math.sqrt(N / len(m)))))
    t0 = time.perf_counter()
    c = grover_circuit(n, m, k)
    r = run(c, shots=shots, seed=seed, noise=noise, guard=guard)
    # nur die Such-Qubits auswerten (Hilfs-Qubits stehen links und sind 0)
    hits: Dict[int, int] = {}
    for bits, cnt in r.counts.items():
        v = int(bits[-n:], 2)
        hits[v] = hits.get(v, 0) + cnt
    p_ok = sum(hits.get(x, 0) for x in m) / shots
    tq = time.perf_counter() - t0
    # klassisch: lineare Suche, erwartete Abfragen bis zum ersten Treffer
    t1 = time.perf_counter()
    found = [x for x in range(N) if x in set(m)]
    tc = time.perf_counter() - t1
    exp_classic = (N + 1) / (len(m) + 1)
    p_theory = math.sin((2 * k + 1) * math.asin(math.sqrt(len(m) / N))) ** 2
    return {
        "algorithmus": "Grover", "art": "quantensimulation", "n": n, "markiert": m, "iterationen": k,
        "orakel_aufrufe_quanten": k, "abfragen_klassisch_erwartet": round(exp_classic, 2),
        "trefferquote": round(p_ok, 4), "trefferquote_theorie": round(p_theory, 4),
        "top": sorted(hits.items(), key=lambda kv: -kv[1])[:5], "backend": r.backend,
        "sekunden_quanten_sim": round(tq, 4), "sekunden_klassisch": round(tc, 6), "qubits": c.num_qubits,
        "gatter": len(c.instructions), "gefunden_klassisch": found,
        "urteil": (f"Grover braucht {k} Orakel-Aufrufe statt im Schnitt {exp_classic:.1f} – ein echter Vorteil bei den Abfragen. "
                   f"Im Simulator dauert es aber {tq / max(tc, 1e-7):.0f}× so lange; auf heutiger Hardware gibt es keinen Zeitvorteil."),
    }
