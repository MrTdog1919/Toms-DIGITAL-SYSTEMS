"""Gemeinsame Optimierungs-Pipeline:
1 beschreiben · 2 klassische Referenz · 3 Eignung prüfen · 4 Schaltung · 5 simulieren · 6 auswerten ·
7 Laufzeit vergleichen · 8 Qualität vergleichen · 9 Bericht.

Ehrlichkeitsregel: Ein Quantenverfahren gilt nur dann als „besser“, wenn es die klassische Referenz
in Qualität UND Laufzeit schlägt. Im Simulator ist das praktisch nie der Fall – der Bericht sagt das offen.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, List, Optional

from ..infrastructure.resources import ResourceGuard
from .classical import EXACT_MAX, Solution, simulated_annealing, solve_classical
from .problem import QUBO, knapsack_check
from .quantum import QuantumSolution, qaoa, vqe

QUANTUM_MAX = 16  # darüber wird die Parameter-Optimierung im Simulator unverhältnismäßig teuer


@dataclass
class Report:
    problem: str
    beschreibung: str
    klassisch: Solution
    quanten: List[QuantumSolution] = field(default_factory=list)
    eignung: str = ""
    urteil: str = ""
    zusatz: Dict = field(default_factory=dict)

    def to_dict(self) -> Dict:
        return {"problem": self.problem, "beschreibung": self.beschreibung, "klassisch": self.klassisch.to_dict(),
                "quanten": [s.to_dict() for s in self.quanten], "eignung": self.eignung, "urteil": self.urteil,
                "zusatz": self.zusatz}

    def markdown(self) -> str:
        k = self.klassisch
        L = [f"# Optimierungsbericht: {self.problem}", "", self.beschreibung, "",
             "| Verfahren | Ergebnis (Kosten) | Laufzeit | Hinweis |", "|---|---|---|---|",
             f"| {k.method} | {k.cost:.4g} | {k.seconds * 1000:.1f} ms | {'exakt (Optimum)' if k.exact else 'heuristisch'} |"]
        for s in self.quanten:
            L.append(f"| {s.method} (Simulator) | {s.cost:.4g} | {s.seconds * 1000:.0f} ms | "
                     f"Treffer-Wahrscheinlichkeit Optimum {s.p_best:.2%}, {s.evaluations} Auswertungen |")
        L += ["", f"**Eignung:** {self.eignung}", "", f"**Urteil:** {self.urteil}"]
        if self.zusatz:
            L += ["", "**Lösung:** " + ", ".join(f"{a}: {b}" for a, b in self.zusatz.items())]
        return "\n".join(L)


def suitability(q: QUBO, guard: ResourceGuard) -> (bool, str):
    if q.n > QUANTUM_MAX:
        return False, f"{q.n} Variablen: zu groß für eine sinnvolle Quanten-Simulation (Grenze {QUANTUM_MAX}). Nur klassisch."
    if not guard.fits("statevector", q.n):
        return False, "Nicht genug freier Speicher für die Simulation. Nur klassisch."
    return True, (f"{q.n} Qubits, QUBO-Form passt direkt zu QAOA/VQE. Hinweis: Simulation dient dem Lernen und Vergleichen, "
                  f"ein echter Quantenvorteil ist bei dieser Größe nicht zu erwarten.")


def optimize(q: QUBO, methods=("qaoa", "vqe"), p: int = 2, layers: int = 2, shots: int = 2048, seed: Optional[int] = 1,
             guard: Optional[ResourceGuard] = None, max_seconds: float = 120) -> Report:
    g = guard or ResourceGuard()
    ref = solve_classical(q, seed)
    if not ref.exact:
        sa2 = simulated_annealing(q, seed=(seed or 0) + 1)
        if sa2.cost < ref.cost:
            ref = sa2
    ok, why = suitability(q, g)
    rep = Report(q.name, q.describe(), ref, eignung=why)
    if ok:
        for m in methods:
            if m == "qaoa":
                rep.quanten.append(qaoa(q, p=p, shots=shots, seed=seed, best_classical=ref.cost if ref.exact else None,
                                        max_seconds=max_seconds, guard=g))
            elif m == "vqe":
                rep.quanten.append(vqe(q, layers=layers, shots=shots, seed=seed, best_classical=ref.cost if ref.exact else None,
                                       max_seconds=max_seconds, guard=g))
            else:
                raise ValueError(f"Unbekanntes Verfahren: {m}")
    rep.urteil = verdict(ref, rep.quanten)
    if q.kind == "knapsack":
        best = min([ref] + rep.quanten, key=lambda s: s.cost)
        rep.zusatz = {k: v for k, v in knapsack_check(q, best.x).items()}
    elif q.labels:
        rep.zusatz = {"gewählt": ", ".join(q.decode(ref.x)) or "nichts"}
    return rep


def verdict(ref: Solution, qs: List[QuantumSolution]) -> str:
    if not qs:
        return "Klassische Lösung verwendet."
    parts = []
    for s in qs:
        same = abs(s.cost - ref.cost) <= 1e-6 * max(1.0, abs(ref.cost))
        better = s.cost < ref.cost - 1e-6 * max(1.0, abs(ref.cost))
        faster = s.seconds < ref.seconds
        if better and faster:
            parts.append(f"{s.method} war besser und schneller.")
        elif better:
            parts.append(f"{s.method} fand eine bessere Lösung als die Heuristik, war aber langsamer.")
        elif same:
            parts.append(f"{s.method} fand dasselbe Ergebnis, brauchte aber {s.seconds / max(ref.seconds, 1e-6):.0f}× so lange.")
        else:
            parts.append(f"{s.method} blieb schlechter ({s.cost:.4g} statt {ref.cost:.4g}).")
    return " ".join(parts) + " Empfehlung: klassische Lösung nutzen." if not any("besser und schneller" in p for p in parts) else " ".join(parts)
