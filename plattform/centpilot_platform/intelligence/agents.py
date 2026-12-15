"""Agenten mit klar getrennten Aufgaben. Jeder Agent ist eine reine Funktion von (Aufgabe, Kontext) → AgentOutput."""
from __future__ import annotations

import math
from typing import Dict, List

import numpy as np

from ..infrastructure.resources import ResourceGuard
from ..optimization import QUBO, knapsack, maxcut, number_partition, optimize
from ..quantum import Circuit, NoiseModel, get_backend, list_backends, run
from ..quantum._common import Deadline
from . import finance
from .circuit_opt import optimize_circuit
from .tasks import AgentOutput, Task


class Agent:
    name = "agent"
    handles: tuple = ()

    def can_handle(self, task: Task) -> bool:
        return task.kind in self.handles

    def run(self, task: Task, guard: ResourceGuard, deadline: Deadline) -> AgentOutput:
        raise NotImplementedError


# ---------------------------------------------------------------- Finanzen
class FinanceAgent(Agent):
    name, handles = "Finance Agent", ("finanzen",)

    def run(self, task, guard, deadline):
        p = task.payload
        state = p.get("state") or finance.demo_state()
        action = p.get("aktion", "analyse")
        if action == "analyse":
            a = finance.analyse(state)
            return AgentOutput(a, finance.summary_text(a))
        if action == "schulden":
            plan = finance.debt_plan(state.get("debts", []), extra=float(p.get("extra", 0)),
                                     method=p.get("methode", "schneeball"), start=p.get("start"))
            return AgentOutput(plan, plan["text"])
        if action == "szenario":
            s = finance.scenario(state, monthly_change=float(p.get("aenderung", 0)))
            return AgentOutput(s, s["text"])
        if action == "abo_auswahl":
            # Übergabe an den Classical Optimizer als Folgeaufgabe (nicht direkt aufrufen)
            q_payload = finance.subscription_problem(state, float(p.get("budget", 30)))
            return AgentOutput({"problem": q_payload["meta"]}, "Abo-Auswahl als Optimierungsproblem formuliert.",
                               followups=[Task("klassische_optimierung", {"qubo": q_payload}, priority=task.priority,
                                               text="Abo-Auswahl optimieren")])
        raise ValueError(f"Unbekannte Finanz-Aktion: {action}")


# ---------------------------------------------------------------- Quantum Research
TEMPLATES = {
    "bell": lambda n: Circuit.bell(),
    "ghz": lambda n: Circuit.ghz(n),
    "superposition": lambda n: _all_h(n),
    "qft": lambda n: qft(n),
}


def _all_h(n):
    c = Circuit(n, name=f"superposition{n}")
    for i in range(n):
        c.h(i)
    return c


def qft(n: int) -> Circuit:
    """Quanten-Fourier-Transformation (Lehrbuch-Version mit Phasengattern über CNOT-Zerlegung)."""
    c = Circuit(n, name=f"qft{n}")
    for j in reversed(range(n)):
        c.h(j)
        for k in reversed(range(j)):
            lam = math.pi / 2 ** (j - k)
            # kontrollierte Phase CP(λ) aus P, CNOT
            c.p(lam / 2, j).cx(j, k).p(-lam / 2, k).cx(j, k).p(lam / 2, k)
    for i in range(n // 2):
        c.swap(i, n - 1 - i)
    return c


class QuantumResearchAgent(Agent):
    name, handles = "Quantum Research Agent", ("quantum_research",)

    def run(self, task, guard, deadline):
        p = task.payload
        if "circuit" in p:
            circ = Circuit.from_dict(p["circuit"])
        else:
            t = p.get("vorlage", "ghz")
            if t not in TEMPLATES:
                raise ValueError(f"Unbekannte Vorlage: {t}. Möglich: {', '.join(TEMPLATES)}")
            circ = TEMPLATES[t](int(p.get("qubits", 3)))
        shots = int(p.get("shots", 2000))
        seed = p.get("seed", 1)
        noise = NoiseModel(**p["rauschen"]) if p.get("rauschen") else None
        backends = p.get("backends") or [b["name"] for b in list_backends(guard) if b["installiert"]]
        runs = []
        for name in backends:
            deadline.check()
            b = get_backend(name)
            ok, why = b.supports(circ, noise)
            if not ok or not guard.fits(b.method, circ.num_qubits):
                runs.append({"backend": name, "uebersprungen": why or "zu groß für den Speicher"})
                continue
            r = b.run(circ, shots, seed, noise, guard, max_seconds=task.budget.max_seconds)
            runs.append({"backend": name, "counts": r.counts, "sekunden": round(r.seconds, 4)})
        done = [r for r in runs if "counts" in r]
        tv = _max_tv(done, shots)
        data = {"schaltung": circ.to_dict(), "info": circ.summary(), "laeufe": runs, "max_abweichung_tv": tv}
        fast = min(done, key=lambda r: r["sekunden"])["backend"] if done else None
        summary = (f"{circ.name}: {len(done)} Backends gerechnet, größte Abweichung {tv:.3f} (Total Variation), "
                   f"am schnellsten {fast}.") if done else "Kein Backend konnte rechnen."
        fu = []
        if p.get("optimieren", True) and len(circ.instructions) > 3:
            fu.append(Task("quantum_optimierung", {"circuit": circ.to_dict(), **({"rauschen": p["rauschen"]} if p.get("rauschen") else {})}, priority=task.priority + 1 if task.priority < 9 else 9,
                           text="Schaltung vereinfachen"))
        return AgentOutput(data, summary, followups=fu)


def _tv(a: Dict[str, int], b: Dict[str, int], shots: int) -> float:
    keys = set(a) | set(b)
    return 0.5 * sum(abs(a.get(k, 0) - b.get(k, 0)) for k in keys) / shots


def _max_tv(runs: List[Dict], shots: int) -> float:
    m = 0.0
    for i in range(len(runs)):
        for j in range(i + 1, len(runs)):
            m = max(m, _tv(runs[i]["counts"], runs[j]["counts"], shots))
    return m


# ---------------------------------------------------------------- Quantum Optimizer
class QuantumOptimizerAgent(Agent):
    name, handles = "Quantum Optimizer", ("quantum_optimierung",)

    def run(self, task, guard, deadline):
        circ = Circuit.from_dict(task.payload["circuit"])
        opt, steps = optimize_circuit(circ)
        from ..quantum import choose_backend
        noise = NoiseModel(**task.payload["rauschen"]) if task.payload.get("rauschen") else None
        b, why = choose_backend(opt, noise, guard)
        data = {"vorher": circ.summary(), "nachher": opt.summary(), "schritte": steps, "schaltung": opt.to_dict(),
                "backend_empfehlung": b.name, "begruendung": why}
        s = (f"{circ.name}: {len(circ.instructions)} → {len(opt.instructions)} Gatter, Tiefe {circ.depth} → {opt.depth}. "
             f"Empfohlen: {b.name}.")
        return AgentOutput(data, s)


# ---------------------------------------------------------------- Classical Optimizer
class ClassicalOptimizerAgent(Agent):
    name, handles = "Classical Optimizer", ("klassische_optimierung",)

    def run(self, task, guard, deadline):
        p = task.payload
        q = _problem(p)
        methods = tuple(p.get("quanten", ("qaoa",)))
        rep = optimize(q, methods=methods, guard=guard, max_seconds=max(1.0, task.budget.max_seconds / 2), seed=p.get("seed", 1))
        return AgentOutput({"bericht": rep.to_dict(), "markdown": rep.markdown()}, rep.urteil)


def _problem(p) -> QUBO:
    if "qubo" in p:
        d = p["qubo"]
        if d.get("kind") == "knapsack":
            m = d["meta"]
            return knapsack(m["values"], m["weights"], m["capacity"], labels=m.get("labels"), name=d.get("name", "auswahl"))
        return QUBO(np.array(d["Q"], float), float(d.get("offset", 0)), name=d.get("name", "qubo"))
    if "kanten" in p:
        return maxcut([tuple(e) for e in p["kanten"]], name=p.get("name", "maxcut"))
    if "zahlen" in p:
        return number_partition(p["zahlen"])
    raise ValueError("Kein Problem angegeben (qubo, kanten oder zahlen)")


# ---------------------------------------------------------------- Quality
class QualityAgent(Agent):
    """Prüft jedes Ergebnis. Wird vom Orchestrator nach jeder Aufgabe aufgerufen, nie von Agenten."""
    name, handles = "Quality Agent", ("qualitaet",)

    def check(self, task: Task, out: AgentOutput) -> List[Dict]:
        c: List[Dict] = []
        d = out.data
        if task.kind == "quantum_research":
            shots = int(task.payload.get("shots", 2000))
            for r in d.get("laeufe", []):
                if "counts" in r:
                    c.append({"pruefung": f"Shots vollständig ({r['backend']})", "ok": sum(r["counts"].values()) == shots})
            # Abweichung zwischen Backends: bei 2000 Shots ist eine TV-Distanz bis 0,08 statistisch normal
            c.append({"pruefung": "Backends stimmen überein", "ok": d.get("max_abweichung_tv", 0) <= 0.08 * math.sqrt(2000 / shots),
                      "wert": d.get("max_abweichung_tv")})
        elif task.kind == "quantum_optimierung":
            from ..quantum import StateVectorSimulator
            before = Circuit.from_dict(task.payload["circuit"])
            after = Circuit.from_dict(d["schaltung"])
            if before.num_qubits <= 14:
                sv = StateVectorSimulator()
                a, b = sv.statevector(before), sv.statevector(after)
                c.append({"pruefung": "Optimierte Schaltung gleichwertig", "ok": bool(abs(abs(np.vdot(a, b)) - 1) < 1e-9)})
            c.append({"pruefung": "Nicht größer geworden", "ok": len(after.instructions) <= len(before.instructions)})
        elif task.kind == "klassische_optimierung":
            rep = d["bericht"]
            k = rep["klassisch"]
            c.append({"pruefung": "Klassische Referenz vorhanden", "ok": k["cost"] is not None})
            for s in rep["quanten"]:
                c.append({"pruefung": f"{s['method']}: nicht besser als exaktes Optimum (Plausibilität)",
                          "ok": (not k["exact"]) or s["cost"] >= k["cost"] - 1e-6})
            if rep.get("zusatz", {}).get("zulaessig") is not None:
                c.append({"pruefung": "Auswahl hält Budget ein", "ok": bool(rep["zusatz"]["zulaessig"])})
        elif task.kind == "finanzen":
            for k, v in _numbers(d):
                if not math.isfinite(v):
                    c.append({"pruefung": f"Zahl {k} endlich", "ok": False})
            if isinstance(d.get("monate"), list):
                c.append({"pruefung": "Monatsliste sortiert", "ok": d["monate"] == sorted(d["monate"])})
            c.append({"pruefung": "Keine E-Mail-Adressen im Ergebnis-Text", "ok": "@" not in out.summary})
            if task.payload.get("aktion") == "schulden" and d.get("monate"):
                ohne = d.get("monate_ohne_aenderung")
                c.append({"pruefung": "Plan nicht langsamer als ohne Änderung", "ok": ohne is None or d["monate"] <= ohne})
        elif task.kind == "algorithmus":
            if d.get("algorithmus") == "Grover":
                c.append({"pruefung": "Grover-Trefferquote plausibel", "ok": d["trefferquote"] >= 0.6 * d["trefferquote_theorie"],
                          "wert": d["trefferquote"]})
            if str(d.get("algorithmus", "")).startswith("Shor") and d.get("faktoren"):
                prod = 1
                for f in d["faktoren"]:
                    prod *= f
                c.append({"pruefung": "Shor: Faktoren ergeben N", "ok": prod == d["N"]})
            if "korrekt" in d:
                c.append({"pruefung": "QFT = diskrete Fourier-Transformation", "ok": bool(d["korrekt"])})
            c.append({"pruefung": "Art der Berechnung angegeben", "ok": d.get("art") in ("klassisch", "quantensimulation", "quanteninspiriert", "quantenhardware") or "markdown" in d})
        elif task.kind == "route":
            c.append({"pruefung": "Route besucht jeden Stopp genau einmal", "ok": sorted(d["route"]) == list(range(d["stopps"]))})
            c.append({"pruefung": "2-opt nicht schlechter als Startlösung", "ok": d["laenge"] <= d["laenge_naechster_nachbar"] + 1e-9})
        if not c:
            c.append({"pruefung": "Ergebnis vorhanden", "ok": bool(d)})
        return c


def _numbers(d, prefix=""):
    if isinstance(d, dict):
        for k, v in d.items():
            yield from _numbers(v, f"{prefix}{k}.")
    elif isinstance(d, list):
        for i, v in enumerate(d[:200]):
            yield from _numbers(v, f"{prefix}{i}.")
    elif isinstance(d, float):
        yield prefix.rstrip("."), d


class AlgorithmAgent(Agent):
    """Führt Algorithmen der Bibliothek aus (Grover, QFT, Shor, QAOA, VQE, QML, Annealing) inkl. Vergleich mit klassisch."""
    name, handles = "Quantum Research Agent", ("algorithmus",)

    def run(self, task, guard, deadline):
        from ..algorithms import run_algorithm, benchmark_all
        p = dict(task.payload)
        name = p.pop("name", "grover")
        if name == "benchmark":
            md = benchmark_all(p.get("namen"))
            return AgentOutput({"markdown": md}, "Benchmark aller Algorithmen erstellt (kein Quantenvorteil behauptet).")
        guard.check("statevector", min(20, int(p.get("n", 4)) * 2))
        r = run_algorithm(name, **p)
        return AgentOutput(r, r["urteil"])


class RouteAgent(Agent):
    name, handles = "Classical Optimizer", ("route",)

    def run(self, task, guard, deadline):
        from .route import plan_route
        r = plan_route(task.payload.get("punkte"), int(task.payload.get("stopps", 12)))
        return AgentOutput(r, r["text"])


ALL_AGENTS = (FinanceAgent(), QuantumResearchAgent(), QuantumOptimizerAgent(), ClassicalOptimizerAgent(), AlgorithmAgent(), RouteAgent())
