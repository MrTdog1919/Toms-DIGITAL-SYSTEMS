"""Optimierungsdienst „Abo-Auswahl“: Welche Abos behalten, damit ein Monatsbudget eingehalten wird und der
Nutzen möglichst hoch bleibt? (Rucksack-Problem)

Drei Verfahren werden ehrlich verglichen und gekennzeichnet:
- klassisch exakt (LOCAL_CLASSICAL) – Referenz,
- QAOA im Simulator (LOCAL_SIMULATION) – nur wenn das Problem klein genug ist,
- simuliertes Quanten-Annealing (QUANTUM_INSPIRED).
Es werden keine echten Bankdaten benötigt; die App schickt nur Name, Preis und eine Nutzen-Note 1–10.
"""
from __future__ import annotations

import math
from typing import Dict, List, Optional

from ..cloud import labels
from ..infrastructure.resources import ResourceGuard
from .pipeline import QUANTUM_MAX, optimize
from .problem import knapsack, knapsack_check

MAX_ABOS = 8
BEISPIEL = [  # fiktiv
    {"name": "Streaming", "preis": 13, "nutzen": 8},
    {"name": "Musik", "preis": 11, "nutzen": 7},
    {"name": "Fitness", "preis": 30, "nutzen": 5},
    {"name": "Cloud-Speicher", "preis": 3, "nutzen": 6},
    {"name": "Zeitung", "preis": 10, "nutzen": 3},
]


def _check(abos: List[Dict], budget: float):
    if not isinstance(abos, list) or not 1 <= len(abos) <= MAX_ABOS:
        raise ValueError(f"1 bis {MAX_ABOS} Abos angeben")
    for a in abos:
        if not isinstance(a, dict):
            raise ValueError("Jedes Abo braucht name, preis, nutzen")
        p, n = a.get("preis"), a.get("nutzen")
        if not isinstance(p, (int, float)) or not 0 <= p <= 500:
            raise ValueError("preis muss zwischen 0 und 500 € liegen")
        if not isinstance(n, (int, float)) or not 1 <= n <= 10:
            raise ValueError("nutzen muss zwischen 1 und 10 liegen")
    if not isinstance(budget, (int, float)) or not 0 <= budget <= 2000:
        raise ValueError("budget muss zwischen 0 und 2000 € liegen")


def abo_auswahl(abos: Optional[List[Dict]] = None, budget: float = 30, seed: int = 1,
                guard: Optional[ResourceGuard] = None, quanten: bool = True) -> Dict:
    from ..algorithms.annealing import SimulatedQuantumAnnealer
    abos = abos if abos is not None else BEISPIEL
    _check(abos, budget)
    names = [str(a.get("name", f"Abo {i + 1}"))[:40] for i, a in enumerate(abos)]
    preise = [int(math.ceil(float(a["preis"]))) for a in abos]   # aufgerundet: Budget wird sicher eingehalten
    q = knapsack([float(a["nutzen"]) for a in abos], preise, int(math.floor(budget)), labels=names,
                 name="Abo-Auswahl")
    methods = ("qaoa",) if quanten and q.n <= QUANTUM_MAX else ()
    rep = optimize(q, methods=methods, seed=seed, guard=guard, max_seconds=60)
    rows = [{"verfahren": "klassisch (exakt)" if rep.klassisch.exact else "klassisch (Heuristik)",
             "art": labels.LOCAL_CLASSICAL, "sekunden": round(rep.klassisch.seconds, 4),
             **knapsack_check(q, rep.klassisch.x)}]
    for s in rep.quanten:
        rows.append({"verfahren": "QAOA (Simulation)", "art": labels.LOCAL_SIMULATION, "sekunden": round(s.seconds, 4),
                     "trefferquote_optimum": round(s.p_best, 3), **knapsack_check(q, s.x)})
    sqa = SimulatedQuantumAnnealer().solve(q, seed=seed)
    rows.append({"verfahren": "Quanten-Annealing (simuliert)", "art": labels.QUANTUM_INSPIRED,
                 "sekunden": round(sqa["sekunden"], 4), **knapsack_check(q, sqa["x"])})
    best = max((r for r in rows if r["zulaessig"]), key=lambda r: r["wert"])
    ref = rows[0]
    hinweis = ("Alle Verfahren finden dieselbe beste Auswahl; klassisch ist am schnellsten." if
               all(r["wert"] == ref["wert"] and r["zulaessig"] for r in rows) else
               "Die klassische Lösung ist die Referenz; abweichende Ergebnisse sind schlechter oder gleich gut.")
    if not methods:
        hinweis += f" QAOA übersprungen: {q.n} Qubits (inkl. Budget-Hilfsbits) > {QUANTUM_MAX}."
    return {"aufgabe": "abo", "budget": budget, "qubits": q.n, "behalten": best["auswahl"],
            "kuendigen": [n for n in names if n not in best["auswahl"]], "kosten_behalten": best["gewicht"],
            "nutzen_behalten": best["wert"], "verfahren": rows, "empfehlung": "klassisch", "hinweis": hinweis,
            "datenschutz": "Nur Name, Preis und Nutzen-Note; keine Bankdaten."}
