"""Einfaches, nachvollziehbares Rauschmodell.

- Depolarisierung: nach jedem Gatter erhält jedes beteiligte Qubit mit Wahrscheinlichkeit p
  einen zufälligen Pauli-Fehler (X, Y oder Z je p/3). p1 für 1-Qubit-Gatter, p2 für Mehr-Qubit-Gatter.
- Auslesefehler: jedes gemessene Bit kippt mit Wahrscheinlichkeit readout.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np


@dataclass(frozen=True)
class NoiseModel:
    p1: float = 0.0
    p2: float = 0.0
    readout: float = 0.0

    def __post_init__(self):
        for k in ("p1", "p2", "readout"):
            v = getattr(self, k)
            if not 0.0 <= v <= 1.0:
                raise ValueError(f"Rauschwert {k} muss zwischen 0 und 1 liegen")

    @property
    def is_noisy(self) -> bool:
        return self.p1 > 0 or self.p2 > 0 or self.readout > 0

    @property
    def has_gate_noise(self) -> bool:
        return self.p1 > 0 or self.p2 > 0

    def gate_error(self, num_qubits: int) -> float:
        return self.p1 if num_qubits == 1 else self.p2

    def to_dict(self):
        return {"p1": self.p1, "p2": self.p2, "readout": self.readout}


def apply_readout(probs: np.ndarray, n: int, r: float) -> np.ndarray:
    """Exakte Wirkung unabhängiger Bit-Kipper auf eine Wahrscheinlichkeitsverteilung (Länge 2**n)."""
    if r <= 0:
        return probs
    t = probs.reshape((2,) * n)
    for ax in range(n):
        t = (1 - r) * t + r * np.flip(t, axis=ax)
    return t.reshape(-1)
