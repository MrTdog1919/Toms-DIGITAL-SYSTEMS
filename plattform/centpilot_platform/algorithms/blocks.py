"""Bausteine: mehrfach kontrolliertes Z (aus Toffoli-Gattern mit Hilfs-Qubits) und QFT."""
from __future__ import annotations

import math
from typing import Sequence

from ..quantum import Circuit


def mcz(c: Circuit, qubits: Sequence[int], ancillas: Sequence[int] = ()) -> Circuit:
    """Z-Phase auf |1…1⟩ der genannten Qubits. Ab 4 Qubits braucht es len(qubits)−3 Hilfs-Qubits (starten und enden bei |0⟩)."""
    q = list(qubits)
    k = len(q)
    if k == 1:
        return c.z(q[0])
    if k == 2:
        return c.cz(q[0], q[1])
    if k == 3:
        return c.h(q[2]).ccx(q[0], q[1], q[2]).h(q[2])
    a = list(ancillas)
    if len(a) < k - 3:
        raise ValueError(f"mcz auf {k} Qubits braucht {k - 3} Hilfs-Qubits")
    # V-Kette: a0 = q0∧q1, a_i = q_{i+1} ∧ a_{i-1}, … ; dann CCZ(q_{k-2}, a_last, q_{k-1}); rückwärts aufräumen
    steps = [(q[0], q[1], a[0])] + [(q[i + 1], a[i - 1], a[i]) for i in range(1, k - 3)]
    for s in steps:
        c.ccx(*s)
    last = a[k - 4]
    c.h(q[-1]).ccx(q[-2], last, q[-1]).h(q[-1])
    for s in reversed(steps):
        c.ccx(*s)
    return c


def qft_circuit(n: int, inverse: bool = False, qubits: Sequence[int] = None, c: Circuit = None) -> Circuit:
    """QFT (bzw. inverse QFT) auf den genannten Qubits; Ergebnis entspricht der diskreten Fourier-Transformation."""
    qs = list(qubits) if qubits is not None else list(range(n))
    c = c or Circuit(len(qs) if qubits is None else max(qs) + 1, name=("iqft" if inverse else "qft") + str(n))
    ops = []
    for j in reversed(range(n)):
        ops.append(("h", qs[j]))
        for k in reversed(range(j)):
            ops.append(("cp", qs[j], qs[k], math.pi / 2 ** (j - k)))
    swaps = [("swap", qs[i], qs[n - 1 - i]) for i in range(n // 2)]
    seq = ops + swaps
    if inverse:
        seq = [(o[0], *o[1:-1], -o[-1]) if o[0] == "cp" else o for o in reversed(seq)]
    for o in seq:
        if o[0] == "h":
            c.h(o[1])
        elif o[0] == "swap":
            c.swap(o[1], o[2])
        else:
            _, a, b, lam = o
            c.p(lam / 2, a).cx(a, b).p(-lam / 2, b).cx(a, b).p(lam / 2, b)
    return c
