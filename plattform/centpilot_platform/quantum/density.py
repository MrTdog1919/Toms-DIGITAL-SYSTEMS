"""Dichtematrix-Simulator für kleine Systeme (exaktes Rauschen, CPU).

Speicherbedarf 16·4^n Byte – deshalb nur für wenige Qubits (Grenze setzt der Ressourcen-Wächter).
"""
from __future__ import annotations

from typing import Dict, Optional

import numpy as np

from . import gates as G
from ._common import Deadline, sample_counts
from .circuit import Circuit
from .noise import NoiseModel, apply_readout

_PAULI = [G.matrix("x"), G.matrix("y"), G.matrix("z")]


def _apply(rho: np.ndarray, u: np.ndarray, qubits, n: int) -> np.ndarray:
    k = len(qubits)
    ut = u.reshape((2,) * (2 * k))
    row = [n - 1 - q for q in qubits]
    col = [2 * n - 1 - q for q in qubits]
    out = np.tensordot(ut, rho, axes=(list(range(k, 2 * k)), row))
    out = np.moveaxis(out, list(range(k)), row)
    out = np.tensordot(ut.conj(), out, axes=(list(range(k, 2 * k)), col))
    return np.moveaxis(out, list(range(k)), col)


class DensityMatrixSimulator:
    name = "cp-density"

    def __init__(self, max_seconds: Optional[float] = None):
        self.max_seconds = max_seconds

    def density_matrix(self, circuit: Circuit, noise: Optional[NoiseModel] = None) -> np.ndarray:
        n = circuit.num_qubits
        rho = np.zeros((2,) * (2 * n), dtype=np.complex128)
        rho[(0,) * (2 * n)] = 1.0
        dl = Deadline(self.max_seconds)
        for ins in circuit.instructions:
            dl.check()
            rho = _apply(rho, G.matrix(ins.name, ins.params), ins.qubits, n)
            if noise is not None:
                p = noise.gate_error(len(ins.qubits))
                if p > 0:
                    for q in ins.qubits:
                        acc = sum(_apply(rho, P, [q], n) for P in _PAULI)
                        rho = (1 - p) * rho + (p / 3) * acc
        d = 2 ** n
        return rho.reshape(d, d)

    def probabilities(self, circuit: Circuit, noise: Optional[NoiseModel] = None) -> np.ndarray:
        probs = np.real(np.diag(self.density_matrix(circuit, noise))).copy()
        if noise is not None:
            probs = apply_readout(probs, circuit.num_qubits, noise.readout)
        return probs

    def sample(self, circuit: Circuit, shots: int = 1024, seed: Optional[int] = None,
               noise: Optional[NoiseModel] = None) -> Dict[str, int]:
        rng = np.random.default_rng(seed)
        return sample_counts(self.probabilities(circuit, noise), circuit.num_qubits, shots, rng)

    @staticmethod
    def purity(rho: np.ndarray) -> float:
        return float(np.real(np.trace(rho @ rho)))
