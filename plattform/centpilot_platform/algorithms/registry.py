"""Verzeichnis aller Algorithmen mit Eingabeprüfung und gemeinsamem Benchmark (Bericht mit Art der Berechnung)."""
from __future__ import annotations

import time
from typing import Callable, Dict, List

from ..optimization import maxcut, optimize
from ..quantum import Circuit, StateVectorSimulator
from .annealing import SimulatedAnnealer, SimulatedQuantumAnnealer
from .blocks import qft_circuit
from .grover import grover
from .qml import qml_classifier
from .shor import shor


def _qft(n: int = 4) -> Dict:
    if not 1 <= n <= 14:
        raise ValueError("n 1–14")
    import numpy as np
    t0 = time.perf_counter()
    c = qft_circuit(n)
    sv = StateVectorSimulator()
    # Prüfung: QFT von |1⟩ = gleichmäßige Phasen e^{2πik/N}/√N
    b = Circuit(n).x(0)
    b.instructions += c.instructions
    v = sv.statevector(b)
    N = 2 ** n
    ref = np.exp(2j * np.pi * np.arange(N) / N) / np.sqrt(N)
    ok = bool(np.allclose(v / v[0] * ref[0], ref, atol=1e-9))
    tq = time.perf_counter() - t0
    t1 = time.perf_counter()
    np.fft.ifft(np.eye(N)[1]) * np.sqrt(N)
    tc = time.perf_counter() - t1
    return {"algorithmus": "Quanten-Fourier-Transformation", "art": "quantensimulation", "n": n, "gatter": len(c.instructions),
            "korrekt": ok, "sekunden_quanten_sim": round(tq, 4), "sekunden_klassisch": round(tc, 6),
            "urteil": f"QFT stimmt mit der diskreten Fourier-Transformation überein ({'ok' if ok else 'FEHLER'}). Klassische FFT ist hier viel schneller."}


def _qaoa(edges=None) -> Dict:
    edges = edges or [[0, 1, 1], [1, 2, 1], [2, 3, 1], [3, 0, 1], [0, 2, 1]]
    r = optimize(maxcut([tuple(e) for e in edges]), methods=("qaoa",))
    q = r.quanten[0]
    return {"algorithmus": "QAOA", "art": "quantensimulation", "ergebnis": q.cost, "optimum": r.klassisch.cost,
            "sekunden_quanten_sim": round(q.seconds, 4), "sekunden_klassisch": round(r.klassisch.seconds, 6), "urteil": r.urteil}


def _vqe() -> Dict:
    r = optimize(maxcut([(0, 1, 1), (1, 2, 1), (2, 3, 1), (3, 0, 1), (0, 2, 1)]), methods=("vqe",))
    q = r.quanten[0]
    return {"algorithmus": "VQE", "art": "quantensimulation", "ergebnis": q.cost, "optimum": r.klassisch.cost,
            "sekunden_quanten_sim": round(q.seconds, 4), "sekunden_klassisch": round(r.klassisch.seconds, 6), "urteil": r.urteil}


def _annealing(seed: int = 1) -> Dict:
    import numpy as np
    rng = np.random.default_rng(3)  # fiktiver Zufallsgraph mit 12 Knoten
    q = maxcut([(i, j, 1.0) for i in range(12) for j in range(i + 1, 12) if rng.random() < 0.35], name="MaxCut 12")
    from ..optimization import exact
    ex = exact(q)
    a = SimulatedAnnealer().solve(q, seed=seed)
    s = SimulatedQuantumAnnealer().solve(q, seed=seed)
    return {"algorithmus": "Annealing (klassisch vs. quanteninspiriert)", "art": "quanteninspiriert",
            "optimum": ex.cost, "simuliertes_annealing": a["kosten"], "sqa": s["kosten"],
            "sekunden_quanten_sim": round(s["sekunden"], 4), "sekunden_klassisch": round(a["sekunden"], 4),
            "urteil": ("SQA erreichte das Optimum." if abs(s["kosten"] - ex.cost) < 1e-6 else "SQA verfehlte das Optimum.")
            + (" Klassisches Annealing ebenfalls." if abs(a["kosten"] - ex.cost) < 1e-6 else " Klassisches Annealing verfehlte es.")
            + " Beides läuft klassisch; SQA ist nur quanteninspiriert."}


ALGORITHMEN: Dict[str, Dict] = {
    "grover": {"titel": "Grover-Suche", "art": "quantensimulation", "lauf": lambda **k: grover(k.get("n", 4), k.get("markiert", [11]))},
    "qft": {"titel": "Quanten-Fourier-Transformation", "art": "quantensimulation", "lauf": lambda **k: _qft(k.get("n", 4))},
    "shor": {"titel": "Shor (experimentell)", "art": "quantensimulation", "lauf": lambda **k: shor(k.get("N", 15))},
    "qaoa": {"titel": "QAOA", "art": "quantensimulation", "lauf": lambda **k: _qaoa(k.get("kanten"))},
    "vqe": {"titel": "VQE", "art": "quantensimulation", "lauf": lambda **k: _vqe()},
    "qml": {"titel": "Quanten-Klassifikator", "art": "quantensimulation", "lauf": lambda **k: qml_classifier(seed=k.get("seed", 1))},
    "annealing": {"titel": "Annealing / SQA", "art": "quanteninspiriert", "lauf": lambda **k: _annealing(k.get("seed", 1))},
}


def run_algorithm(name: str, **params) -> Dict:
    if name not in ALGORITHMEN:
        raise ValueError(f"Unbekannter Algorithmus: {name}. Möglich: {', '.join(ALGORITHMEN)}")
    t0 = time.perf_counter()
    r = ALGORITHMEN[name]["lauf"](**params)
    r["sekunden_gesamt"] = round(time.perf_counter() - t0, 3)
    return r


def benchmark_all(names: List[str] = None) -> str:
    rows = ["| Algorithmus | Art | Quanten-Sim. | Klassisch | Urteil |", "|---|---|---|---|---|"]
    for n in names or list(ALGORITHMEN):
        r = run_algorithm(n)
        rows.append(f"| {r['algorithmus']} | {r['art']} | {r.get('sekunden_quanten_sim', '–')} s | "
                    f"{r.get('sekunden_klassisch', '–')} s | {r['urteil']} |")
    return "# Benchmark Quantenalgorithmen\n\nKein Quantenvorteil wird behauptet, solange er nicht gemessen ist.\n\n" + "\n".join(rows)
