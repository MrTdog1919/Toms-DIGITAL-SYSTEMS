"""CentPilot-Schaltung → OpenQASM 3 (für Amazon Braket). Misst am Ende alle Qubits: b[i] = q[i]."""
from __future__ import annotations

from ..quantum import Circuit

_NAMES = {"id": "id", "x": "x", "y": "y", "z": "z", "h": "h", "s": "s", "sdg": "si", "t": "t", "tdg": "ti",
          "rx": "rx", "ry": "ry", "rz": "rz", "p": "phaseshift", "cx": "cnot", "cz": "cz", "swap": "swap", "ccx": "ccnot"}


def to_openqasm3(circuit: Circuit) -> str:
    """Braket-Gatternamen (OpenQASM 3 mit Braket-Standardbibliothek)."""
    n = circuit.num_qubits
    lines = ["OPENQASM 3.0;", f"qubit[{n}] q;", f"bit[{n}] b;"]
    for ins in circuit.instructions:
        if ins.name not in _NAMES:
            raise ValueError(f"Gatter {ins.name} kann nicht nach OpenQASM übertragen werden")
        args = ", ".join(f"q[{i}]" for i in ins.qubits)
        par = f"({', '.join(repr(float(p)) for p in ins.params)})" if ins.params else ""
        lines.append(f"{_NAMES[ins.name]}{par} {args};")
    lines.append("b = measure q;")
    return "\n".join(lines) + "\n"


def braket_counts_to_centpilot(counts) -> dict:
    """Braket: Zeichen i = Qubit i (links). CentPilot/Qiskit: Qubit 0 rechts → umdrehen."""
    return {k[::-1]: int(v) for k, v in dict(counts).items()}
