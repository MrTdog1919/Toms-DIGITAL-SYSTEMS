"""Stabilizer-Simulator (Aaronson-Gottesman-Tableau) für Clifford-Schaltungen.

Speicher wächst nur quadratisch mit der Qubit-Zahl: GHZ mit 60 Qubits ist kein Problem.
Unterstützt: id, x, y, z, h, s, sdg, cx, cz, swap. Nicht-Clifford-Gatter (t, rx, …) werden abgelehnt.
"""
from __future__ import annotations

from typing import Dict, Optional

import numpy as np

from ._common import Deadline
from .circuit import Circuit

SUPPORTED = {"id", "x", "y", "z", "h", "s", "sdg", "cx", "cz", "swap"}


class Tableau:
    def __init__(self, n: int):
        self.n = n
        self.x = np.zeros((2 * n + 1, n), dtype=bool)
        self.z = np.zeros((2 * n + 1, n), dtype=bool)
        self.r = np.zeros(2 * n + 1, dtype=bool)
        idx = np.arange(n)
        self.x[idx, idx] = True
        self.z[n + idx, idx] = True

    def copy(self) -> "Tableau":
        t = Tableau.__new__(Tableau)
        t.n, t.x, t.z, t.r = self.n, self.x.copy(), self.z.copy(), self.r.copy()
        return t

    # ---- Gatter ----
    def h(self, a):
        x, z = self.x, self.z
        self.r ^= x[:, a] & z[:, a]
        x[:, a], z[:, a] = z[:, a].copy(), x[:, a].copy()

    def s(self, a):
        self.r ^= self.x[:, a] & self.z[:, a]
        self.z[:, a] ^= self.x[:, a]

    def cx(self, a, b):
        x, z = self.x, self.z
        self.r ^= x[:, a] & z[:, b] & ~(x[:, b] ^ z[:, a])
        x[:, b] ^= x[:, a]
        z[:, a] ^= z[:, b]

    def apply(self, name, qs):
        if name == "id":
            return
        if name == "h": self.h(qs[0])
        elif name == "s": self.s(qs[0])
        elif name == "sdg": self.s(qs[0]); self.s(qs[0]); self.s(qs[0])
        elif name == "z": self.s(qs[0]); self.s(qs[0])
        elif name == "x": self.h(qs[0]); self.s(qs[0]); self.s(qs[0]); self.h(qs[0])
        elif name == "y": self.s(qs[0]); self.s(qs[0]); self.h(qs[0]); self.s(qs[0]); self.s(qs[0]); self.h(qs[0])
        elif name == "cx": self.cx(qs[0], qs[1])
        elif name == "cz": self.h(qs[1]); self.cx(qs[0], qs[1]); self.h(qs[1])
        elif name == "swap": self.cx(qs[0], qs[1]); self.cx(qs[1], qs[0]); self.cx(qs[0], qs[1])
        else:
            raise ValueError(f"Gatter {name} ist kein Clifford-Gatter – Stabilizer-Simulation nicht möglich")

    # ---- Messung ----
    def _rowsum(self, h, i):
        x1, z1, x2, z2 = self.x[i], self.z[i], self.x[h], self.z[h]
        x1i, z1i, x2i, z2i = (v.astype(np.int8) for v in (x1, z1, x2, z2))
        g = np.where(x1 & z1, z2i - x2i,
                     np.where(x1 & ~z1, z2i * (2 * x2i - 1),
                              np.where(~x1 & z1, x2i * (1 - 2 * z2i), 0)))
        tot = 2 * int(self.r[h]) + 2 * int(self.r[i]) + int(g.sum())
        self.r[h] = (tot % 4) != 0
        self.x[h] ^= x1
        self.z[h] ^= z1

    def measure(self, a, rng: np.random.Generator) -> int:
        n = self.n
        ps = np.nonzero(self.x[n:2 * n, a])[0]
        if len(ps):
            p = n + int(ps[0])
            for i in np.nonzero(self.x[:2 * n, a])[0]:
                if i != p:
                    self._rowsum(int(i), p)
            self.x[p - n], self.z[p - n], self.r[p - n] = self.x[p].copy(), self.z[p].copy(), self.r[p]
            self.x[p] = False
            self.z[p] = False
            self.z[p, a] = True
            out = int(rng.integers(2))
            self.r[p] = bool(out)
            return out
        s = 2 * n
        self.x[s] = False
        self.z[s] = False
        self.r[s] = False
        for i in np.nonzero(self.x[:n, a])[0]:
            self._rowsum(s, int(i) + n)
        return int(self.r[s])


class StabilizerSimulator:
    name = "cp-stabilizer"

    def __init__(self, max_seconds: Optional[float] = None):
        self.max_seconds = max_seconds

    @staticmethod
    def supports(circuit: Circuit) -> bool:
        return all(i.name in SUPPORTED for i in circuit.instructions)

    def tableau(self, circuit: Circuit) -> Tableau:
        t = Tableau(circuit.num_qubits)
        dl = Deadline(self.max_seconds)
        for ins in circuit.instructions:
            dl.check()
            t.apply(ins.name, ins.qubits)
        return t

    def sample(self, circuit: Circuit, shots: int = 1024, seed: Optional[int] = None, noise=None) -> Dict[str, int]:
        if noise is not None and noise.is_noisy:
            raise ValueError("Stabilizer-Simulator unterstützt in dieser Version kein Rauschen")
        rng = np.random.default_rng(seed)
        base = self.tableau(circuit)
        n = circuit.num_qubits
        dl = Deadline(self.max_seconds)
        counts: Dict[str, int] = {}
        for _ in range(shots):
            dl.check()
            t = base.copy()
            bits = [t.measure(q, rng) for q in range(n)]
            key = "".join(str(b) for b in reversed(bits))
            counts[key] = counts.get(key, 0) + 1
        return counts
