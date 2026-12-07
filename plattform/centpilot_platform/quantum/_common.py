"""Gemeinsame Hilfen der eigenen Simulatoren."""
from __future__ import annotations

import time
from typing import Dict, Optional

import numpy as np


class BudgetExceeded(RuntimeError):
    """Rechenzeit-Budget einer Aufgabe überschritten."""


class Deadline:
    def __init__(self, max_seconds: Optional[float]):
        self.end = time.monotonic() + max_seconds if max_seconds else None
        self.max_seconds = max_seconds

    def check(self):
        if self.end is not None and time.monotonic() > self.end:
            raise BudgetExceeded(f"Zeitbudget von {self.max_seconds:g} s überschritten – Simulation abgebrochen")


def bitstring(index: int, n: int) -> str:
    """Qubit n-1 steht links, Qubit 0 rechts (wie Qiskit)."""
    return format(index, f"0{n}b")


def sample_counts(probs: np.ndarray, n: int, shots: int, rng: np.random.Generator) -> Dict[str, int]:
    p = np.clip(probs.real if np.iscomplexobj(probs) else probs, 0, None)
    total = p.sum()
    if total <= 0:
        raise ValueError("Ungültige Wahrscheinlichkeitsverteilung")
    p = p / total
    counts = rng.multinomial(shots, p)
    idx = np.nonzero(counts)[0]
    return {bitstring(int(i), n): int(counts[i]) for i in idx}


def merge_counts(a: Dict[str, int], b: Dict[str, int]) -> Dict[str, int]:
    for k, v in b.items():
        a[k] = a.get(k, 0) + v
    return a


def top_probabilities(probs: np.ndarray, n: int, limit: int = 64, eps: float = 1e-12) -> Dict[str, float]:
    p = probs.real if np.iscomplexobj(probs) else probs
    idx = np.nonzero(p > eps)[0]
    if len(idx) > limit:
        idx = idx[np.argsort(-p[idx])[:limit]]
    return {bitstring(int(i), n): float(p[i]) for i in sorted(idx)}
