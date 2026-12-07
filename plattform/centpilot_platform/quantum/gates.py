"""Gatterbibliothek. Mehr-Qubit-Matrizen: das erste genannte Qubit ist das höchstwertige Bit der Matrix
(z. B. CNOT(control, target) = |c t>)."""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Callable, Dict, Tuple

import numpy as np

C = np.complex128
_S2 = 1 / math.sqrt(2)


def _const(m) -> Callable[..., np.ndarray]:
    arr = np.array(m, dtype=C)
    arr.setflags(write=False)
    return lambda: arr


def _rx(t: float) -> np.ndarray:
    c, s = math.cos(t / 2), math.sin(t / 2)
    return np.array([[c, -1j * s], [-1j * s, c]], dtype=C)


def _ry(t: float) -> np.ndarray:
    c, s = math.cos(t / 2), math.sin(t / 2)
    return np.array([[c, -s], [s, c]], dtype=C)


def _rz(t: float) -> np.ndarray:
    return np.array([[np.exp(-0.5j * t), 0], [0, np.exp(0.5j * t)]], dtype=C)


def _phase(p: float) -> np.ndarray:
    return np.array([[1, 0], [0, np.exp(1j * p)]], dtype=C)


def _controlled(u: np.ndarray, controls: int = 1) -> np.ndarray:
    d = u.shape[0] * (2 ** controls)
    m = np.eye(d, dtype=C)
    m[d - u.shape[0]:, d - u.shape[0]:] = u
    return m


@dataclass(frozen=True)
class GateSpec:
    name: str
    num_qubits: int
    num_params: int
    matrix: Callable[..., np.ndarray]
    clifford: bool = False
    description: str = ""


_X = [[0, 1], [1, 0]]
_Y = [[0, -1j], [1j, 0]]
_Z = [[1, 0], [0, -1]]
_H = [[_S2, _S2], [_S2, -_S2]]

GATES: Dict[str, GateSpec] = {}


def _reg(name, nq, npar, fn, clifford=False, desc=""):
    GATES[name] = GateSpec(name, nq, npar, fn, clifford, desc)


_reg("id", 1, 0, _const(np.eye(2)), True, "Identität")
_reg("x", 1, 0, _const(_X), True, "Pauli-X (NOT)")
_reg("y", 1, 0, _const(_Y), True, "Pauli-Y")
_reg("z", 1, 0, _const(_Z), True, "Pauli-Z")
_reg("h", 1, 0, _const(_H), True, "Hadamard (Superposition)")
_reg("s", 1, 0, _const([[1, 0], [0, 1j]]), True, "Phase π/2")
_reg("sdg", 1, 0, _const([[1, 0], [0, -1j]]), True, "Phase −π/2")
_reg("t", 1, 0, _const([[1, 0], [0, np.exp(1j * math.pi / 4)]]), False, "T-Gatter (π/4)")
_reg("tdg", 1, 0, _const([[1, 0], [0, np.exp(-1j * math.pi / 4)]]), False, "T† (−π/4)")
_reg("rx", 1, 1, _rx, False, "Rotation um X")
_reg("ry", 1, 1, _ry, False, "Rotation um Y")
_reg("rz", 1, 1, _rz, False, "Rotation um Z")
_reg("p", 1, 1, _phase, False, "Phasengatter P(φ)")
_reg("cx", 2, 0, _const(_controlled(np.array(_X, dtype=C))), True, "CNOT")
_reg("cz", 2, 0, _const(_controlled(np.array(_Z, dtype=C))), True, "Controlled-Z")
_reg("swap", 2, 0, _const([[1, 0, 0, 0], [0, 0, 1, 0], [0, 1, 0, 0], [0, 0, 0, 1]]), True, "SWAP")
_reg("ccx", 3, 0, _const(_controlled(np.array(_X, dtype=C), 2)), False, "Toffoli")

ALIASES = {"cnot": "cx", "phase": "p", "toffoli": "ccx", "i": "id"}


def spec(name: str) -> GateSpec:
    key = ALIASES.get(name.lower(), name.lower())
    if key not in GATES:
        raise KeyError(f"Unbekanntes Gatter: {name}")
    return GATES[key]


def matrix(name: str, params: Tuple[float, ...] = ()) -> np.ndarray:
    g = spec(name)
    if len(params) != g.num_params:
        raise ValueError(f"Gatter {g.name} braucht {g.num_params} Parameter, bekam {len(params)}")
    return g.matrix(*params)
