"""Quantum Machine Learning: variationaler Quanten-Klassifikator (2 Qubits, Daten-Wiederholung) im Vergleich
mit klassischen Verfahren (logistische Regression, k-nächste Nachbarn). Fiktive Beispieldaten (XOR-Muster)."""
from __future__ import annotations

import math
import time
from typing import Dict, Optional

import numpy as np

from ..optimization.nelder_mead import minimize
from ..quantum import Circuit, StateVectorSimulator
from ..quantum._common import Deadline

_SV = StateVectorSimulator()
_Z0 = None


def make_data(n: int, seed: int) -> (np.ndarray, np.ndarray):
    rng = np.random.default_rng(seed)
    X = rng.uniform(-1, 1, size=(n, 2))
    X = X[np.abs(X[:, 0] * X[:, 1]) > 0.05]  # Rand etwas freihalten
    y = np.where(X[:, 0] * X[:, 1] > 0, 1, -1)
    return X, y


def circuit(x, theta, layers: int) -> Circuit:
    c = Circuit(2, name="vqc")
    t = iter(theta)
    for _ in range(layers):
        c.ry(math.pi * x[0], 0).ry(math.pi * x[1], 1)  # Daten-Kodierung (in jeder Schicht wiederholt)
        c.ry(next(t), 0).ry(next(t), 1).rz(next(t), 0).rz(next(t), 1)
        c.cx(0, 1)
    c.ry(next(t), 0).ry(next(t), 1)
    return c


def predict_raw(X, theta, layers) -> np.ndarray:
    out = []
    for x in X:
        p = _SV.probabilities(circuit(x, theta, layers))
        # ⟨Z_0⟩: Bit 0 = Qubit 0
        out.append(p[0] + p[2] - p[1] - p[3])
    return np.array(out)


def _logreg(Xtr, ytr, Xte, steps=500, lr=0.5):
    A = np.c_[Xtr, np.ones(len(Xtr))]
    w = np.zeros(3)
    t = (ytr + 1) / 2
    for _ in range(steps):
        p = 1 / (1 + np.exp(-A @ w))
        w -= lr * A.T @ (p - t) / len(t)
    return np.where(np.c_[Xte, np.ones(len(Xte))] @ w > 0, 1, -1)


def _knn(Xtr, ytr, Xte, k=5):
    d = ((Xte[:, None, :] - Xtr[None, :, :]) ** 2).sum(-1)
    idx = np.argsort(d, axis=1)[:, :k]
    return np.where(ytr[idx].sum(1) > 0, 1, -1)


def qml_classifier(n_train: int = 30, n_test: int = 60, layers: int = 2, seed: Optional[int] = 1,
                   max_evals: int = 300, max_seconds: float = 120) -> Dict:
    if not 8 <= n_train <= 200 or not 8 <= n_test <= 500:
        raise ValueError("n_train 8–200, n_test 8–500")
    if not 1 <= layers <= 4:
        raise ValueError("layers 1–4")
    Xtr, ytr = make_data(n_train, seed or 0)
    Xte, yte = make_data(n_test, (seed or 0) + 100)
    dl = Deadline(max_seconds)
    k = 4 * layers + 2
    t0 = time.perf_counter()

    def loss(th):
        return float(np.mean((predict_raw(Xtr, th, layers) - ytr) ** 2))

    rng = np.random.default_rng(seed)
    th, val, evals = minimize(loss, rng.uniform(-0.5, 0.5, k), step=0.8, max_evals=max_evals, deadline_check=dl.check)
    acc_q = float(np.mean(np.where(predict_raw(Xte, th, layers) > 0, 1, -1) == yte))
    tq = time.perf_counter() - t0
    t1 = time.perf_counter()
    acc_lr = float(np.mean(_logreg(Xtr, ytr, Xte) == yte))
    acc_knn = float(np.mean(_knn(Xtr, ytr, Xte) == yte))
    tc = time.perf_counter() - t1
    best_c = max(acc_lr, acc_knn)
    if acc_q > best_c + 0.02:
        verdict = "Der Quanten-Klassifikator war auf diesen Daten genauer als die klassischen Vergleiche."
    elif acc_q >= best_c - 0.02:
        verdict = "Gleich gut wie das beste klassische Verfahren, aber deutlich langsamer."
    else:
        verdict = "Klassisch war genauer und schneller."
    return {"algorithmus": "Quanten-Klassifikator (VQC)", "art": "quantensimulation", "daten": "fiktiv, XOR-Muster",
            "train": len(ytr), "test": len(yte), "schichten": layers, "parameter": k, "auswertungen": evals,
            "genauigkeit_quanten": round(acc_q, 3), "genauigkeit_logreg": round(acc_lr, 3), "genauigkeit_knn": round(acc_knn, 3),
            "sekunden_quanten_sim": round(tq, 3), "sekunden_klassisch": round(tc, 4),
            "urteil": verdict + f" (Quanten {acc_q:.0%}, k-NN {acc_knn:.0%}, linear {acc_lr:.0%}.)"}
