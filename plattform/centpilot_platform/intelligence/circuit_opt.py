"""Einfache, sichere Schaltungsvereinfachung (Peephole): Identitäten entfernen, inverse Paare kürzen,
Rotationen zusammenfassen. Jede Regel erhält die Wirkung der Schaltung (bis auf globale Phase)."""
from __future__ import annotations

import math
from typing import List, Tuple

from ..quantum import Circuit, Instruction

SELF_INVERSE = {"h", "x", "y", "z", "cx", "cz", "swap", "ccx"}
SYMMETRIC = {"cz", "swap"}
INVERSE_PAIRS = {("s", "sdg"), ("sdg", "s"), ("t", "tdg"), ("tdg", "t")}
ROTATIONS = {"rx": 4 * math.pi, "ry": 4 * math.pi, "rz": 4 * math.pi, "p": 2 * math.pi}


def _same_target(a: Instruction, b: Instruction) -> bool:
    if a.name in SYMMETRIC:
        return set(a.qubits) == set(b.qubits)
    if a.name == "ccx":
        return set(a.qubits[:2]) == set(b.qubits[:2]) and a.qubits[2] == b.qubits[2]
    return a.qubits == b.qubits


def _zero(name: str, angle: float) -> bool:
    period = ROTATIONS[name]
    r = angle % period
    # Rotation um 2π ist −I (globale Phase) → ebenfalls entfernbar
    return min(r, period - r) < 1e-12 or (name != "p" and abs(r - 2 * math.pi) < 1e-12)


def _one_pass(ins: List[Instruction]) -> Tuple[List[Instruction], List[str]]:
    out: List[Instruction] = []
    last = {}  # Qubit → Index in out
    steps: List[str] = []
    for cur in ins:
        if cur.name == "id":
            steps.append("Identität entfernt")
            continue
        idx = {last.get(q) for q in cur.qubits}
        prev_i = idx.pop() if len(idx) == 1 else None
        prev = out[prev_i] if prev_i is not None and prev_i >= 0 else None
        if prev is not None and set(prev.qubits) == set(cur.qubits):
            if prev.name == cur.name and cur.name in SELF_INVERSE and _same_target(prev, cur):
                out[prev_i] = None  # type: ignore
                for q in cur.qubits:
                    last[q] = -1
                steps.append(f"{cur.name}·{cur.name} gekürzt")
                continue
            if (prev.name, cur.name) in INVERSE_PAIRS and prev.qubits == cur.qubits:
                out[prev_i] = None  # type: ignore
                for q in cur.qubits:
                    last[q] = -1
                steps.append(f"{prev.name}·{cur.name} gekürzt")
                continue
            if prev.name == cur.name and cur.name in ROTATIONS and prev.qubits == cur.qubits:
                ang = prev.params[0] + cur.params[0]
                if _zero(cur.name, ang):
                    out[prev_i] = None  # type: ignore
                    for q in cur.qubits:
                        last[q] = -1
                    steps.append(f"{cur.name}-Rotationen heben sich auf")
                else:
                    out[prev_i] = Instruction(cur.name, cur.qubits, (ang,))
                    steps.append(f"{cur.name}-Rotationen zusammengefasst")
                continue
        out.append(cur)
        for q in cur.qubits:
            last[q] = len(out) - 1
    return [i for i in out if i is not None], steps


def optimize_circuit(c: Circuit, max_passes: int = 20) -> Tuple[Circuit, List[str]]:
    ins = list(c.instructions)
    all_steps: List[str] = []
    for _ in range(max_passes):
        ins2, steps = _one_pass(ins)
        all_steps += steps
        if len(ins2) == len(ins) and not steps:
            break
        ins = ins2
    out = Circuit(c.num_qubits, name=c.name + "_opt")
    out.instructions = ins
    return out, all_steps
