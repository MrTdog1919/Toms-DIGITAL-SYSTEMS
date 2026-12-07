"""Optimierungsprobleme in einer gemeinsamen Form: QUBO (minimiere x·Q·x + c, x binär).

Jede Aufgabe wird zuerst klassifiziert und mathematisch beschrieben. Konstruktoren für typische Fälle:
MaxCut (Graphen), Rucksack/Auswahl unter Budget (z. B. welche Abos kündigen), Zahlenaufteilung.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np


@dataclass
class QUBO:
    Q: np.ndarray                      # symmetrisch nicht nötig; nur oberes Dreieck + Diagonale wird genutzt
    offset: float = 0.0
    name: str = "qubo"
    kind: str = "qubo"
    labels: Optional[List[str]] = None
    description: str = ""
    meta: Dict = field(default_factory=dict)

    def __post_init__(self):
        Q = np.asarray(self.Q, dtype=float)
        if Q.ndim != 2 or Q.shape[0] != Q.shape[1]:
            raise ValueError("Q muss quadratisch sein")
        # in obere Dreiecksform bringen (gleiche Kostenfunktion)
        self.Q = np.triu(Q) + np.triu(Q.T, 1)
        if self.labels is not None and len(self.labels) != self.n:
            raise ValueError("labels passen nicht zur Größe")

    @property
    def n(self) -> int:
        return self.Q.shape[0]

    def cost(self, x: Sequence[int]) -> float:
        x = np.asarray(x, dtype=float)
        return float(x @ self.Q @ x + self.offset)

    def all_costs(self) -> np.ndarray:
        """Kosten aller 2^n Belegungen; Index-Bit i = x_i (passt zur Qubit-Reihenfolge der Simulatoren)."""
        n = self.n
        idx = np.arange(2 ** n, dtype=np.int64)
        X = ((idx[:, None] >> np.arange(n)) & 1).astype(float)
        return np.einsum("ki,ij,kj->k", X, self.Q, X) + self.offset

    def to_ising(self) -> Tuple[np.ndarray, np.ndarray, float]:
        """x = (1 - z)/2 mit z ∈ {+1, −1}. Liefert h (linear), J (oberes Dreieck), Konstante."""
        n, Q = self.n, self.Q
        h = np.zeros(n)
        J = np.zeros((n, n))
        const = self.offset
        for i in range(n):
            const += Q[i, i] / 2
            h[i] -= Q[i, i] / 2
            for j in range(i + 1, n):
                q = Q[i, j]
                if q:
                    const += q / 4
                    h[i] -= q / 4
                    h[j] -= q / 4
                    J[i, j] += q / 4
        return h, J, const

    def describe(self) -> str:
        nz = int(np.count_nonzero(np.triu(self.Q, 1)))
        space = f"{2 ** self.n:,}".replace(",", ".")
        return (f"{self.name}: minimiere x·Q·x + c über {self.n} Ja/Nein-Variablen "
                f"({nz} Kopplungen, Suchraum 2^{self.n} = {space}).")

    def decode(self, x: Sequence[int]) -> List[str]:
        labs = self.labels or [f"x{i}" for i in range(self.n)]
        return [labs[i] for i, v in enumerate(x) if v]


def maxcut(edges: Sequence[Tuple[int, int, float]], n: Optional[int] = None, name: str = "maxcut") -> QUBO:
    """Knoten in zwei Gruppen teilen, so dass das Gewicht der getrennten Kanten maximal ist (als Minimierung)."""
    n = n or (max(max(a, b) for a, b, *_ in edges) + 1)
    Q = np.zeros((n, n))
    for e in edges:
        a, b = e[0], e[1]
        w = e[2] if len(e) > 2 else 1.0
        Q[a, a] -= w
        Q[b, b] -= w
        Q[min(a, b), max(a, b)] += 2 * w
    return QUBO(Q, 0.0, name=name, kind="maxcut", description="Maximaler Schnitt eines Graphen", meta={"edges": [list(e) for e in edges]})


def knapsack(values: Sequence[float], weights: Sequence[float], capacity: float, labels: Optional[List[str]] = None,
             penalty: Optional[float] = None, name: str = "auswahl") -> QUBO:
    """Auswahl mit Budget: maximiere Wert, Summe der Gewichte ≤ capacity.
    Ungleichung über binäre Schlupfvariablen; Strafterm sorgt für Einhaltung."""
    v = np.asarray(values, float)
    w = np.asarray(weights, float)
    n = len(v)
    if capacity < 0:
        raise ValueError("capacity muss ≥ 0 sein")
    cap = int(round(capacity))
    if not np.allclose(w, np.round(w)):
        raise ValueError("Gewichte bitte ganzzahlig (z. B. in Euro gerundet)")
    k = max(1, int(np.floor(np.log2(cap))) + 1) if cap > 0 else 1
    slack = [2 ** i for i in range(k - 1)] + [cap - (2 ** (k - 1) - 1)] if cap > 0 else [0]
    slack = [s for s in slack if s > 0] or [0]
    coeff = np.concatenate([w, np.array(slack, float)])
    m = len(coeff)
    P = penalty if penalty is not None else float(v.sum() + 1)
    Q = np.zeros((m, m))
    for i in range(n):
        Q[i, i] -= v[i]
    # P·(Σ coeff·x − cap)²
    for i in range(m):
        Q[i, i] += P * (coeff[i] ** 2 - 2 * cap * coeff[i])
        for j in range(i + 1, m):
            Q[i, j] += 2 * P * coeff[i] * coeff[j]
    labs = (labels or [f"x{i}" for i in range(n)]) + [f"_schlupf{j}" for j in range(m - n)]
    return QUBO(Q, P * cap * cap, name=name, kind="knapsack", labels=labs,
                description="Auswahl unter Budget (Rucksack)",
                meta={"values": list(map(float, v)), "weights": list(map(float, w)), "capacity": capacity, "n_items": n})


def number_partition(numbers: Sequence[float], name: str = "aufteilung") -> QUBO:
    """Zahlen in zwei gleich große Summen teilen: minimiere (Σ a_i s_i)², s = 1 − 2x."""
    a = np.asarray(numbers, float)
    S = a.sum()
    n = len(a)
    Q = np.zeros((n, n))
    for i in range(n):
        Q[i, i] += 4 * a[i] * a[i] - 4 * S * a[i]
        for j in range(i + 1, n):
            Q[i, j] += 8 * a[i] * a[j]
    return QUBO(Q, S * S, name=name, kind="partition", description="Zwei gleich große Summen bilden",
                meta={"numbers": list(map(float, a))})


def knapsack_check(q: QUBO, x: Sequence[int]) -> Dict:
    """Ergebnis einer Rucksack-Auswahl prüfen (nur echte Gegenstände, ohne Schlupf)."""
    n = q.meta["n_items"]
    sel = [i for i in range(n) if x[i]]
    w = sum(q.meta["weights"][i] for i in sel)
    return {"auswahl": [q.labels[i] for i in sel], "wert": sum(q.meta["values"][i] for i in sel),
            "gewicht": w, "zulaessig": w <= q.meta["capacity"] + 1e-9}
