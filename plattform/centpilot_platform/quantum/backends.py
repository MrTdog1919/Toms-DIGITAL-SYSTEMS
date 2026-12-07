"""Einheitliche Backend-Schnittstelle.

Alle Simulatoren – eigene und externe – liegen hinter derselben Schnittstelle `Backend.run(...)`.
Externe Pakete (Qiskit Aer, Qulacs) sind optional: Fehlen sie, meldet das Backend `available() == False`.
Die Auswahl (choose_backend) richtet sich nach Schaltung, Rauschen, freiem Speicher und Kompatibilität.
"""
from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

import numpy as np

from ..infrastructure.resources import ResourceGuard, ResourceError, estimate_bytes, human_bytes
from ._common import top_probabilities
from .circuit import Circuit
from .density import DensityMatrixSimulator
from .noise import NoiseModel
from .stabilizer import StabilizerSimulator
from .statevector import StateVectorSimulator

DENSITY_MAX_QUBITS = 12  # darüber wird die Dichtematrix unpraktisch langsam


@dataclass
class Result:
    backend: str
    shots: int
    counts: Dict[str, int]
    seconds: float
    num_qubits: int
    seed: Optional[int] = None
    probabilities: Optional[Dict[str, float]] = None
    noise: Optional[Dict] = None
    memory_estimate: Optional[str] = None
    reason: str = ""
    meta: Dict = field(default_factory=dict)

    def to_dict(self) -> Dict:
        return {k: v for k, v in self.__dict__.items()}

    def frequencies(self) -> Dict[str, float]:
        return {k: v / self.shots for k, v in sorted(self.counts.items())}


class Backend:
    name = "basis"
    label = ""
    method = "statevector"
    external = False

    def available(self) -> bool:
        return True

    def supports(self, circuit: Circuit, noise: Optional[NoiseModel]) -> Tuple[bool, str]:
        return True, ""

    def _run(self, circuit, shots, seed, noise, max_seconds) -> Tuple[Dict[str, int], Optional[Dict[str, float]], Dict]:
        raise NotImplementedError

    def run(self, circuit: Circuit, shots: int = 1024, seed: Optional[int] = None,
            noise: Optional[NoiseModel] = None, guard: Optional[ResourceGuard] = None,
            max_seconds: Optional[float] = None, reason: str = "") -> Result:
        if shots < 1 or shots > 10_000_000:
            raise ValueError("shots muss zwischen 1 und 10.000.000 liegen")
        if not self.available():
            raise RuntimeError(f"Backend {self.name} ist nicht installiert")
        ok, why = self.supports(circuit, noise)
        if not ok:
            raise ValueError(f"Backend {self.name} passt nicht: {why}")
        need = (guard or ResourceGuard()).check(self.method, circuit.num_qubits)
        t0 = time.perf_counter()
        counts, probs, meta = self._run(circuit, shots, seed, noise, max_seconds)
        return Result(backend=self.name, shots=shots, counts=dict(sorted(counts.items())), seconds=time.perf_counter() - t0,
                      num_qubits=circuit.num_qubits, seed=seed, probabilities=probs,
                      noise=noise.to_dict() if noise and noise.is_noisy else None,
                      memory_estimate=human_bytes(need), reason=reason, meta=meta)


class OwnStateVector(Backend):
    name, label, method = "cp-statevector", "Eigener Zustandsvektor-Simulator (CPU)", "statevector"

    def _run(self, circuit, shots, seed, noise, max_seconds):
        sim = StateVectorSimulator(max_seconds)
        counts = sim.sample(circuit, shots, seed, noise)
        probs = None
        if noise is None or not noise.is_noisy:
            probs = top_probabilities(sim.probabilities(circuit), circuit.num_qubits)
        return counts, probs, {}


class OwnDensity(Backend):
    name, label, method = "cp-density", "Eigener Dichtematrix-Simulator (exaktes Rauschen)", "density"

    def supports(self, circuit, noise):
        if circuit.num_qubits > DENSITY_MAX_QUBITS:
            return False, f"Dichtematrix nur bis {DENSITY_MAX_QUBITS} Qubits"
        return True, ""

    def _run(self, circuit, shots, seed, noise, max_seconds):
        sim = DensityMatrixSimulator(max_seconds)
        probs = sim.probabilities(circuit, noise)
        rng = np.random.default_rng(seed)
        from ._common import sample_counts
        return sample_counts(probs, circuit.num_qubits, shots, rng), top_probabilities(probs, circuit.num_qubits), {}


class OwnStabilizer(Backend):
    name, label, method = "cp-stabilizer", "Eigener Stabilizer-Simulator (nur Clifford, sehr viele Qubits)", "stabilizer"

    def supports(self, circuit, noise):
        if not StabilizerSimulator.supports(circuit):
            return False, "Schaltung enthält Nicht-Clifford-Gatter (z. B. T, RX, Toffoli)"
        if noise is not None and noise.is_noisy:
            return False, "kein Rauschen im Stabilizer-Simulator"
        return True, ""

    def _run(self, circuit, shots, seed, noise, max_seconds):
        return StabilizerSimulator(max_seconds).sample(circuit, shots, seed), None, {}


# ---------- externe Backends (optional) ----------
_QISKIT_NAMES = {"id": "id", "x": "x", "y": "y", "z": "z", "h": "h", "s": "s", "sdg": "sdg", "t": "t", "tdg": "tdg",
                 "rx": "rx", "ry": "ry", "rz": "rz", "p": "p", "cx": "cx", "cz": "cz", "swap": "swap", "ccx": "ccx"}


def to_qiskit(circuit: Circuit):
    from qiskit import QuantumCircuit  # type: ignore
    qc = QuantumCircuit(circuit.num_qubits, name=circuit.name)
    for ins in circuit.instructions:
        if ins.name == "unitary":
            from qiskit.circuit.library import UnitaryGate  # type: ignore
            qc.append(UnitaryGate(ins.matrix, label=ins.label or None), list(reversed(ins.qubits)))  # Qiskit: erstes Qubit = niedrigstes Bit
        else:
            getattr(qc, _QISKIT_NAMES[ins.name])(*ins.params, *ins.qubits)
    return qc


class QiskitAer(Backend):
    name, label, method, external = "qiskit-aer", "Qiskit Aer (Referenz, CPU)", "statevector", True
    device = "CPU"

    def available(self):
        try:
            import qiskit_aer  # noqa: F401  # type: ignore
            import qiskit  # noqa: F401  # type: ignore
            return True
        except Exception:
            return False

    def _run(self, circuit, shots, seed, noise, max_seconds):
        from qiskit_aer import AerSimulator  # type: ignore
        qc = to_qiskit(circuit)
        qc.measure_all()
        kw = {"method": "statevector", "device": self.device}
        if noise is not None and noise.is_noisy:
            from qiskit_aer.noise import NoiseModel as AerNoise, pauli_error, ReadoutError  # type: ignore
            nm = AerNoise()

            def dep(p):
                return pauli_error([("X", p / 3), ("Y", p / 3), ("Z", p / 3), ("I", 1 - p)])
            one = [g for g in _QISKIT_NAMES.values() if g not in ("cx", "cz", "swap", "ccx")]
            if noise.p1 > 0:
                nm.add_all_qubit_quantum_error(dep(noise.p1), one)
            if noise.p2 > 0:
                nm.add_all_qubit_quantum_error(dep(noise.p2).tensor(dep(noise.p2)), ["cx", "cz", "swap"])
                e = dep(noise.p2)
                nm.add_all_qubit_quantum_error(e.tensor(e).tensor(e), ["ccx"])
            if noise.readout > 0:
                r = noise.readout
                nm.add_all_qubit_readout_error(ReadoutError([[1 - r, r], [r, 1 - r]]))
            kw["noise_model"] = nm
        sim = AerSimulator(**kw)  # Schaltung wird nicht umgebaut, damit das Rauschmodell 1:1 auf unsere Gatter passt
        res = sim.run(qc, shots=shots, seed_simulator=seed).result()
        counts = {k.replace(" ", ""): int(v) for k, v in res.get_counts().items()}
        return counts, None, {"aer_method": "statevector", "geraet": self.device}


class Qulacs(Backend):
    name, label, method, external = "qulacs", "Qulacs (schnell, CPU)", "statevector", True

    def available(self):
        try:
            import qulacs  # noqa: F401  # type: ignore
            return True
        except Exception:
            return False

    def supports(self, circuit, noise):
        if noise is not None and noise.is_noisy:
            return False, "Rauschen ist im Qulacs-Adapter noch nicht angebunden"
        return True, ""

    def statevector(self, circuit: Circuit) -> np.ndarray:
        import qulacs  # type: ignore
        from qulacs import gate as QG  # type: ignore
        st = qulacs.QuantumState(circuit.num_qubits)
        st.set_zero_state()
        qc = qulacs.QuantumCircuit(circuit.num_qubits)
        for ins in circuit.instructions:
            q, p = ins.qubits, ins.params
            n = ins.name
            if n == "id": qc.add_gate(QG.Identity(q[0]))
            elif n == "x": qc.add_gate(QG.X(q[0]))
            elif n == "y": qc.add_gate(QG.Y(q[0]))
            elif n == "z": qc.add_gate(QG.Z(q[0]))
            elif n == "h": qc.add_gate(QG.H(q[0]))
            elif n == "s": qc.add_gate(QG.S(q[0]))
            elif n == "sdg": qc.add_gate(QG.Sdag(q[0]))
            elif n == "t": qc.add_gate(QG.T(q[0]))
            elif n == "tdg": qc.add_gate(QG.Tdag(q[0]))
            elif n in ("rx", "ry", "rz"):
                # Vorzeichen-Konvention über eigene Matrix festlegen – unabhängig von der Qulacs-Version
                from . import gates as G
                qc.add_gate(QG.DenseMatrix(q[0], G.matrix(n, p)))
            elif n == "p": qc.add_gate(QG.U1(q[0], p[0]))
            elif n == "cx": qc.add_gate(QG.CNOT(q[0], q[1]))
            elif n == "cz": qc.add_gate(QG.CZ(q[0], q[1]))
            elif n == "swap": qc.add_gate(QG.SWAP(q[0], q[1]))
            elif n == "ccx": qc.add_gate(QG.TOFFOLI(q[0], q[1], q[2]))
            elif n == "unitary": qc.add_gate(QG.DenseMatrix(list(reversed(q)), ins.matrix))
            else:
                raise ValueError(f"Gatter {n} im Qulacs-Adapter nicht abgebildet")
        qc.update_quantum_state(st)
        return np.array(st.get_vector())

    def _run(self, circuit, shots, seed, noise, max_seconds):
        sv = self.statevector(circuit)
        probs = (sv.conj() * sv).real
        from ._common import sample_counts
        rng = np.random.default_rng(seed)
        return sample_counts(probs, circuit.num_qubits, shots, rng), top_probabilities(probs, circuit.num_qubits), {}


class QiskitAerGPU(QiskitAer):
    """Qiskit Aer auf der Grafikkarte (NVIDIA/CUDA). Offizielle GPU-Pakete gibt es nur für Linux x86_64
    (unter Windows z. B. über WSL2). Wird nur angeboten, wenn Aer selbst eine GPU meldet – nie geraten."""
    name, label = "qiskit-aer-gpu", "Qiskit Aer (GPU, CUDA)"
    device = "GPU"

    def available(self):
        try:
            from qiskit_aer import AerSimulator  # type: ignore
            return "GPU" in AerSimulator().available_devices()
        except Exception:
            return False


_REGISTRY: Dict[str, Backend] = {b.name: b for b in (OwnStateVector(), OwnDensity(), OwnStabilizer(), QiskitAer(), QiskitAerGPU(), Qulacs())}


def get_backend(name: str) -> Backend:
    if name not in _REGISTRY:
        raise KeyError(f"Unbekanntes Backend: {name}. Verfügbar: {', '.join(_REGISTRY)}")
    return _REGISTRY[name]


def list_backends(guard: Optional[ResourceGuard] = None) -> List[Dict]:
    g = guard or ResourceGuard()
    return [{"name": b.name, "label": b.label, "installiert": b.available(), "extern": b.external,
             "max_qubits": g.max_qubits(b.method) if b.name != "cp-density" else min(DENSITY_MAX_QUBITS, g.max_qubits("density"))}
            for b in _REGISTRY.values()]


def choose_backend(circuit: Circuit, noise: Optional[NoiseModel] = None, guard: Optional[ResourceGuard] = None,
                   prefer: Optional[str] = None) -> Tuple[Backend, str]:
    """Wählt ein passendes Backend und begründet die Wahl in einem Satz."""
    g = guard or ResourceGuard()
    n = circuit.num_qubits
    noisy = noise is not None and noise.is_noisy
    if prefer:
        b = get_backend(prefer)
        if not b.available():
            raise RuntimeError(f"{prefer} ist nicht installiert")
        ok, why = b.supports(circuit, noise)
        if not ok:
            raise ValueError(f"{prefer} passt nicht: {why}")
        g.check(b.method, n)
        return b, f"{prefer} ausdrücklich gewählt"
    if noisy and n <= DENSITY_MAX_QUBITS and g.fits("density", n):
        return _REGISTRY["cp-density"], f"Rauschen bei {n} Qubits: Dichtematrix rechnet es exakt"
    if noisy and g.fits("statevector", n):
        return _REGISTRY["cp-statevector"], f"Rauschen bei {n} Qubits: Zustandsvektor mit Monte-Carlo-Trajektorien"
    clifford = StabilizerSimulator.supports(circuit)
    if not noisy and clifford and n > 20:
        return _REGISTRY["cp-stabilizer"], f"Reine Clifford-Schaltung mit {n} Qubits: Stabilizer spart Speicher"
    if g.fits("statevector", n):
        return _REGISTRY["cp-statevector"], f"{n} Qubits passen in den Speicher ({human_bytes(estimate_bytes('statevector', n))})"
    if not noisy and clifford:
        return _REGISTRY["cp-stabilizer"], f"Zu groß für Zustandsvektor, aber Clifford: Stabilizer"
    raise ResourceError(f"Keine passende Simulation für {n} Qubits: Zustandsvektor bräuchte "
                        f"{human_bytes(estimate_bytes('statevector', n))}, erlaubt sind {human_bytes(g.allowed_bytes())}.")


def run(circuit: Circuit, shots: int = 1024, seed: Optional[int] = None, noise: Optional[NoiseModel] = None,
        backend: Optional[str] = None, guard: Optional[ResourceGuard] = None, max_seconds: Optional[float] = None) -> Result:
    g = guard or ResourceGuard()
    b, why = choose_backend(circuit, noise, g, backend)
    return b.run(circuit, shots, seed, noise, g, max_seconds, reason=why)
