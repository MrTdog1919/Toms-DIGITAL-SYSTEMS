"""Eigener Zustandsvektor-Simulator (NumPy, CPU).

Zustand als Tensor mit n Achsen der Länge 2. Qubit q liegt auf Achse n-1-q, damit der flache Index
Bit q = Qubit q hat (gleiche Reihenfolge wie Qiskit und Qulacs).
"""
from __future__ import annotations

from typing import Dict, Optional, Sequence

import numpy as np

from . import gates as G
from ._common import Deadline, sample_counts, merge_counts
from .circuit import Circuit
from .noise import NoiseModel, apply_readout

_PAULI = [G.matrix("x"), G.matrix("y"), G.matrix("z")]


def apply_unitary(state: np.ndarray, u: np.ndarray, qubits: Sequence[int], n: int) -> np.ndarray:
    k = len(qubits)
    axes = [n - 1 - q for q in qubits]
    ut = u.reshape((2,) * (2 * k))
    out = np.tensordot(ut, state, axes=(list(range(k, 2 * k)), axes))
    return np.moveaxis(out, list(range(k)), axes)


class StateVectorSimulator:
    name = "cp-statevector"

    def __init__(self, max_seconds: Optional[float] = None):
        self.max_seconds = max_seconds

    def initial_state(self, n: int) -> np.ndarray:
        s = np.zeros((2,) * n, dtype=np.complex128)
        s[(0,) * n] = 1.0
        return s

    def _evolve(self, circuit: Circuit, rng: Optional[np.random.Generator] = None,
                noise: Optional[NoiseModel] = None, deadline: Optional[Deadline] = None) -> np.ndarray:
        n = circuit.num_qubits
        st = self.initial_state(n)
        for ins in circuit.instructions:
            if deadline:
                deadline.check()
            st = apply_unitary(st, G.matrix(ins.name, ins.params), ins.qubits, n)
            if noise is not None and noise.has_gate_noise and rng is not None:
                p = noise.gate_error(len(ins.qubits))
                if p > 0:
                    for q in ins.qubits:
                        if rng.random() < p:
                            st = apply_unitary(st, _PAULI[rng.integers(3)], [q], n)
        return st

    def statevector(self, circuit: Circuit) -> np.ndarray:
        return self._evolve(circuit, deadline=Deadline(self.max_seconds)).reshape(-1)

    def probabilities(self, circuit: Circuit) -> np.ndarray:
        sv = self.statevector(circuit)
        return (sv.conj() * sv).real

    def sample(self, circuit: Circuit, shots: int = 1024, seed: Optional[int] = None,
               noise: Optional[NoiseModel] = None, trajectories: int = 200) -> Dict[str, int]:
        rng = np.random.default_rng(seed)
        n = circuit.num_qubits
        dl = Deadline(self.max_seconds)
        if noise is None or not noise.has_gate_noise:
            sv = self._evolve(circuit, deadline=dl).reshape(-1)
            probs = (sv.conj() * sv).real
            if noise is not None:
                probs = apply_readout(probs, n, noise.readout)
            return sample_counts(probs, n, shots, rng)
        # Rauschen per Monte-Carlo-Trajektorien: jede Trajektorie zieht eigene Pauli-Fehler
        t = max(1, min(trajectories, shots))
        base, extra = divmod(shots, t)
        counts: Dict[str, int] = {}
        for i in range(t):
            k = base + (1 if i < extra else 0)
            if k == 0:
                continue
            sv = self._evolve(circuit, rng=rng, noise=noise, deadline=dl).reshape(-1)
            probs = apply_readout((sv.conj() * sv).real, n, noise.readout)
            merge_counts(counts, sample_counts(probs, n, k, rng))
        return counts
