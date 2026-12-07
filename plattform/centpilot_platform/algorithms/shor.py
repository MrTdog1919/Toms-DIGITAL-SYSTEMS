"""Shor-Algorithmus (EXPERIMENTELL): Faktorisierung kleiner Zahlen über Quanten-Ordnungsbestimmung.

Ablauf: Zufallsbasis a wählen → Ordnung r von a mod N per Quanten-Phasenschätzung (QPE) bestimmen →
Faktoren über ggT(a^(r/2) ± 1, N). Die modulare Exponentiation ist hier als exakte Permutationsmatrix
eingebaut (keine gatterweise Arithmetik) – das ist für Lern- und Testzwecke üblich, aber kein Hardware-Schaltkreis.
Grenzen: N ≤ 63 (bis 18 Qubits). Klassische Faktorisierung ist bei solchen Zahlen immer schneller.
"""
from __future__ import annotations

import math
import time
from fractions import Fraction
from typing import Dict, Optional

import numpy as np

from ..quantum import Circuit, StateVectorSimulator
from ..quantum._common import Deadline
from .blocks import qft_circuit

MAX_N = 63


def _is_prime(n: int) -> bool:
    if n < 2:
        return False
    return all(n % p for p in range(2, int(math.isqrt(n)) + 1))


def _prime_power(n: int) -> Optional[int]:
    for b in range(2, int(math.log2(n)) + 1):
        r = round(n ** (1 / b))
        for c in (r - 1, r, r + 1):
            if c > 1 and c ** b == n:
                return c
    return None


def order_finding_circuit(N: int, a: int) -> Circuit:
    L = max(2, math.ceil(math.log2(N)))
    t = 2 * L
    c = Circuit(t + L, name=f"shor_N{N}_a{a}")
    for j in range(t):
        c.h(j)
    c.x(t)  # Arbeitsregister = 1
    work = [t + i for i in reversed(range(L))]  # höchstwertiges Bit zuerst (Matrix-Konvention)
    for j in range(t):
        m = pow(a, 2 ** j, N)
        P = np.zeros((2 ** (L + 1), 2 ** (L + 1)))
        for y in range(2 ** L):
            P[y, y] = 1  # Steuer-Qubit 0: nichts tun
            ty = (m * y) % N if y < N else y
            P[2 ** L + ty, 2 ** L + y] = 1
        c.unitary(P, [j] + work, label=f"{a}^{2 ** j} mod {N}")
    qft_circuit(t, inverse=True, qubits=list(range(t)), c=c)
    return c


def shor(N: int, seed: Optional[int] = 1, shots: int = 64, max_tries: int = 8, max_seconds: float = 60) -> Dict:
    if not isinstance(N, int) or N < 4 or N > MAX_N:
        raise ValueError(f"N muss zwischen 4 und {MAX_N} liegen")
    t_cl = time.perf_counter()
    classic = next(p for p in range(2, N + 1) if N % p == 0)
    t_cl = time.perf_counter() - t_cl
    base = {"algorithmus": "Shor (experimentell)", "art": "quantensimulation", "N": N,
            "faktor_klassisch": [classic, N // classic], "sekunden_klassisch": round(t_cl, 6)}
    if _is_prime(N):
        return {**base, "art": "klassisch", "faktoren": [N], "urteil": f"{N} ist eine Primzahl – nichts zu faktorisieren."}
    if N % 2 == 0:
        return {**base, "art": "klassisch", "faktoren": [2, N // 2], "urteil": "Gerade Zahl: klassisch sofort gelöst (Faktor 2)."}
    pp = _prime_power(N)
    if pp:
        return {**base, "art": "klassisch", "faktoren": [pp, N // pp], "urteil": "Primzahlpotenz: klassisch gelöst (Shor dafür nicht geeignet)."}
    rng = np.random.default_rng(seed)
    dl = Deadline(max_seconds)
    sim = StateVectorSimulator(max_seconds)
    tries = []
    t0 = time.perf_counter()
    for _ in range(max_tries):
        dl.check()
        a = int(rng.integers(2, N))
        g = math.gcd(a, N)
        if g > 1:
            tries.append({"a": a, "hinweis": "zufällig gemeinsamer Teiler (klassischer Glücksfall)"})
            return {**base, "art": "klassisch", "faktoren": sorted([g, N // g]), "versuche": tries,
                    "sekunden_quanten_sim": round(time.perf_counter() - t0, 4),
                    "urteil": "Zufallsbasis hatte schon einen gemeinsamen Teiler – ohne Quantenteil gelöst."}
        circ = order_finding_circuit(N, a)
        L = circ.num_qubits // 3
        t = 2 * L
        probs = sim.probabilities(circ)
        # Zählregister = untere t Bits
        reg = probs.reshape(-1, 2 ** t).sum(axis=0)
        ys = rng.choice(2 ** t, size=shots, p=reg / reg.sum())
        r_found = None
        for y in ys:
            if y == 0:
                continue
            r = Fraction(int(y), 2 ** t).limit_denominator(N).denominator
            if pow(a, r, N) == 1:
                r_found = r
                break
        tries.append({"a": a, "ordnung": r_found, "qubits": circ.num_qubits})
        if r_found and r_found % 2 == 0:
            x = pow(a, r_found // 2, N)
            if x != N - 1:
                f = math.gcd(x - 1, N)
                if 1 < f < N:
                    tq = time.perf_counter() - t0
                    return {**base, "faktoren": sorted([f, N // f]), "versuche": tries, "qubits": circ.num_qubits,
                            "sekunden_quanten_sim": round(tq, 4),
                            "urteil": (f"Faktoren {sorted([f, N // f])} über Ordnung r={r_found} von a={a} gefunden. "
                                       f"Klassisch dauerte es {t_cl * 1e6:.0f} µs, die Simulation {tq:.2f} s – kein Vorteil bei dieser Größe.")}
    return {**base, "faktoren": None, "versuche": tries, "sekunden_quanten_sim": round(time.perf_counter() - t0, 4),
            "urteil": "Kein Faktor in den erlaubten Versuchen gefunden (Shor ist probabilistisch). Klassische Lösung: "
                      f"{classic} × {N // classic}."}
