"""Quantenschaltungen: Aufbau, Prüfung, JSON-Austausch."""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np

from . import gates as G

MAX_QUBITS_HARD = 64  # reine Formatgrenze; was simulierbar ist, entscheidet der Ressourcen-Wächter


@dataclass(frozen=True)
class Instruction:
    name: str
    qubits: Tuple[int, ...]
    params: Tuple[float, ...] = ()
    matrix: Optional[np.ndarray] = field(default=None, compare=False, hash=False, repr=False)  # nur bei "unitary"
    label: str = ""

    def unitary_matrix(self) -> np.ndarray:
        """Matrix des Gatters; erstes Qubit = höchstwertiges Bit."""
        return self.matrix if self.name == "unitary" else G.matrix(self.name, self.params)

    def to_dict(self) -> Dict:
        d = {"gate": self.name, "qubits": list(self.qubits)}
        if self.params:
            d["params"] = list(self.params)
        if self.name == "unitary":
            d["matrix"] = [[[float(v.real), float(v.imag)] for v in row] for row in self.matrix]
            if self.label:
                d["label"] = self.label
        return d


@dataclass
class Circuit:
    num_qubits: int
    name: str = "schaltung"
    instructions: List[Instruction] = field(default_factory=list)

    def __post_init__(self):
        if not isinstance(self.num_qubits, int) or not 1 <= self.num_qubits <= MAX_QUBITS_HARD:
            raise ValueError(f"Qubit-Anzahl muss zwischen 1 und {MAX_QUBITS_HARD} liegen")

    # ---- Aufbau ----
    def add(self, name: str, qubits: Sequence[int], params: Sequence[float] = ()) -> "Circuit":
        g = G.spec(name)
        qs = tuple(int(q) for q in qubits)
        ps = tuple(float(p) for p in params)
        if len(qs) != g.num_qubits:
            raise ValueError(f"{g.name} wirkt auf {g.num_qubits} Qubit(s), bekam {len(qs)}")
        if len(set(qs)) != len(qs):
            raise ValueError(f"{g.name}: Qubits müssen verschieden sein")
        for q in qs:
            if not 0 <= q < self.num_qubits:
                raise ValueError(f"Qubit {q} gibt es nicht (0 bis {self.num_qubits - 1})")
        if len(ps) != g.num_params:
            raise ValueError(f"{g.name} braucht {g.num_params} Parameter")
        self.instructions.append(Instruction(g.name, qs, ps))
        return self

    def unitary(self, matrix, qubits: Sequence[int], label: str = "U") -> "Circuit":
        """Beliebige unitäre Matrix (experimentell, z. B. für Shor). Läuft im eigenen Zustandsvektor- und
        Dichtematrix-Simulator sowie in Qiskit Aer/Qulacs; nicht im Stabilizer-Simulator."""
        m = np.asarray(matrix, dtype=np.complex128)
        qs = tuple(int(q) for q in qubits)
        k = len(qs)
        if k < 1 or k > 10 or m.shape != (2 ** k, 2 ** k):
            raise ValueError("Matrix muss 2^k × 2^k groß sein (1 ≤ k ≤ 10)")
        if len(set(qs)) != k or any(not 0 <= q < self.num_qubits for q in qs):
            raise ValueError("Ungültige Qubits für unitary")
        if not np.allclose(m.conj().T @ m, np.eye(2 ** k), atol=1e-9):
            raise ValueError("Matrix ist nicht unitär")
        m = m.copy()
        m.setflags(write=False)
        self.instructions.append(Instruction("unitary", qs, (), m, str(label)[:20]))
        return self

    def id(self, q): return self.add("id", [q])
    def x(self, q): return self.add("x", [q])
    def y(self, q): return self.add("y", [q])
    def z(self, q): return self.add("z", [q])
    def h(self, q): return self.add("h", [q])
    def s(self, q): return self.add("s", [q])
    def sdg(self, q): return self.add("sdg", [q])
    def t(self, q): return self.add("t", [q])
    def tdg(self, q): return self.add("tdg", [q])
    def rx(self, theta, q): return self.add("rx", [q], [theta])
    def ry(self, theta, q): return self.add("ry", [q], [theta])
    def rz(self, theta, q): return self.add("rz", [q], [theta])
    def p(self, phi, q): return self.add("p", [q], [phi])
    phase = p
    def cx(self, c, t): return self.add("cx", [c, t])
    cnot = cx
    def cz(self, a, b): return self.add("cz", [a, b])
    def swap(self, a, b): return self.add("swap", [a, b])
    def ccx(self, c1, c2, t): return self.add("ccx", [c1, c2, t])
    toffoli = ccx

    # ---- Eigenschaften ----
    @property
    def depth(self) -> int:
        level = [0] * self.num_qubits
        for ins in self.instructions:
            d = max(level[q] for q in ins.qubits) + 1
            for q in ins.qubits:
                level[q] = d
        return max(level) if level else 0

    def is_clifford(self) -> bool:
        return all(i.name != "unitary" and G.spec(i.name).clifford for i in self.instructions)

    def count_ops(self) -> Dict[str, int]:
        out: Dict[str, int] = {}
        for i in self.instructions:
            out[i.name] = out.get(i.name, 0) + 1
        return out

    def summary(self) -> Dict:
        return {"name": self.name, "qubits": self.num_qubits, "gatter": len(self.instructions),
                "tiefe": self.depth, "clifford": self.is_clifford(), "ops": self.count_ops()}

    # ---- Austausch ----
    def to_dict(self) -> Dict:
        return {"format": "centpilot.circuit.v1", "name": self.name, "num_qubits": self.num_qubits,
                "instructions": [i.to_dict() for i in self.instructions]}

    def to_json(self) -> str:
        return json.dumps(self.to_dict(), ensure_ascii=False)

    @classmethod
    def from_dict(cls, d: Dict) -> "Circuit":
        if d.get("format", "centpilot.circuit.v1") != "centpilot.circuit.v1":
            raise ValueError("Unbekanntes Schaltungsformat")
        c = cls(int(d["num_qubits"]), name=str(d.get("name", "schaltung")))
        for ins in d.get("instructions", []):
            if ins["gate"] == "unitary":
                m = np.array([[complex(re_, im_) for re_, im_ in row] for row in ins["matrix"]])
                c.unitary(m, ins["qubits"], ins.get("label", "U"))
            else:
                c.add(ins["gate"], ins["qubits"], ins.get("params", ()))
        return c

    @classmethod
    def from_json(cls, s: str) -> "Circuit":
        return cls.from_dict(json.loads(s))

    # ---- Beispielschaltungen ----
    @classmethod
    def bell(cls) -> "Circuit":
        return cls(2, name="bell").h(0).cx(0, 1)

    @classmethod
    def ghz(cls, n: int) -> "Circuit":
        c = cls(n, name=f"ghz{n}").h(0)
        for q in range(n - 1):
            c.cx(q, q + 1)
        return c
