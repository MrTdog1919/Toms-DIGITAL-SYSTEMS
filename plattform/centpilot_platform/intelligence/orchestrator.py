"""Main Orchestrator: versteht Aufgaben, klassifiziert, priorisiert, leitet an Agenten weiter, prüft Ergebnisse.

Sicherheitsregeln:
- Agenten sprechen nie direkt miteinander. Sie geben nur Folgeaufgaben zurück; der Orchestrator entscheidet.
- Feste Grenzen gegen Schleifen: maximale Tiefe, maximale Aufgabenzahl je Lauf, Folgeaufgaben je Ergebnis.
- Jede Aufgabe hat ein Budget (Zeit, Speicher, KI-Aufrufe). KI-API-Aufrufe sind standardmäßig 0.
- Jedes Ergebnis prüft der Quality Agent. Fehler werden aufgefangen und protokolliert, nichts stürzt ab.
"""
from __future__ import annotations

import heapq
import json
import re
import time
from typing import Dict, Iterable, List, Optional

from ..infrastructure.resources import ResourceGuard, ResourceError
from ..quantum._common import BudgetExceeded, Deadline
from .agents import ALL_AGENTS, Agent, QualityAgent
from .tasks import Budget, Task, TaskResult

MAX_DEPTH = 2
MAX_TASKS_PER_RUN = 12


def _fold(s: str) -> str:
    return s.lower().replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss")


def _num(text: str, after: str, default=None):
    m = re.search(r"(\d+(?:[.,]\d+)?)\s*(?:" + after + ")", text)
    return float(m.group(1).replace(",", ".")) if m else default


def classify(text: str, priority: int = 5, budget: Optional[Budget] = None) -> Task:
    """Regelbasiert (offline, ohne Sprachmodell): deutscher Satz → Aufgabe."""
    t = _fold(text)
    b = budget or Budget()
    if any(w in t for w in ("lieferroute", "route", "tour", "stopps", "fahrweg")):
        n = int(_num(t, r"stopps?|orte|ziele|adressen", 12) or 12)
        return Task("route", {"stopps": max(3, min(n, 200))}, priority, b, text)
    if "benchmark" in t or ("vergleich" in t and "quanten" in t and "klassisch" in t):
        return Task("algorithmus", {"name": "benchmark"}, priority, b, text)
    if "grover" in t or ("durchsuch" in t and "quanten" in t):
        n = int(_num(t, r"qubits?", 4) or 4)
        return Task("algorithmus", {"name": "grover", "n": max(2, min(n, 8)), "markiert": [2 ** max(2, min(n, 8)) - 5]}, priority, b, text)
    if "shor" in t or "faktoris" in t:
        nums = [int(x) for x in re.findall(r"\b\d+\b", t)]
        return Task("algorithmus", {"name": "shor", "N": nums[0] if nums else 15}, priority, b, text)
    if any(w in t for w in ("qml", "klassifik", "maschinelles lernen", "machine learning")):
        return Task("algorithmus", {"name": "qml"}, priority, b, text)
    if "anneal" in t or "quanteninspiriert" in t:
        return Task("algorithmus", {"name": "annealing"}, priority, b, text)
    if any(w in t for w in ("schuld", "kredit", "tilg", "raten")):
        extra = _num(t, r"€|eur|euro", 0) or 0
        method = "lawine" if "lawine" in t or "zins" in t else "schneeball"
        return Task("finanzen", {"aktion": "schulden", "extra": extra, "methode": method}, priority, b, text)
    if "abo" in t and any(w in t for w in ("behalt", "budget", "auswahl", "welche", "kuendig")):
        return Task("finanzen", {"aktion": "abo_auswahl", "budget": _num(t, r"€|eur|euro", 30)}, priority, b, text)
    if any(w in t for w in ("was waere wenn", "szenario", "mehr sparen", "weniger ausgeben")):
        v = _num(t, r"€|eur|euro", 0) or 0  # „mehr sparen“ und „weniger ausgeben“ heißen beide: mehr bleibt übrig
        return Task("finanzen", {"aktion": "szenario", "aenderung": v}, priority, b, text)
    if any(w in t for w in ("ausgaben", "einnahmen", "muster", "analys", "finanz", "kategorie", "monat")) and "qubit" not in t:
        return Task("finanzen", {"aktion": "analyse"}, priority, b, text)
    if any(w in t for w in ("maxcut", "graph", "kanten", "aufteil", "partition", "qaoa", "vqe", "optimier")) and "schaltung" not in t:
        if "aufteil" in t or "partition" in t:
            nums = [float(x.replace(",", ".")) for x in re.findall(r"\d+(?:[.,]\d+)?", t)]
            return Task("klassische_optimierung", {"zahlen": nums or [3, 1, 1, 2, 2, 1], "quanten": ["qaoa"]}, priority, b, text)
        return Task("klassische_optimierung", {"kanten": [[0, 1, 1], [1, 2, 1], [2, 3, 1], [3, 0, 1], [0, 2, 1]],
                                               "quanten": ["qaoa", "vqe"] if "vqe" in t else ["qaoa"]}, priority, b, text)
    if any(w in t for w in ("schaltung", "qubit", "ghz", "bell", "qft", "fourier", "superposition", "verschraenk", "quanten")):
        n = int(_num(t, r"qubits?", 3) or 3)
        tpl = "qft" if ("qft" in t or "fourier" in t) else "bell" if "bell" in t else "superposition" if "superposition" in t else "ghz"
        payload = {"vorlage": tpl, "qubits": n}
        if "rausch" in t:
            payload["rauschen"] = {"p1": 0.01, "p2": 0.03, "readout": 0.02}
        if "vereinfach" in t or "optimier" in t:
            return Task("quantum_research", {**payload, "optimieren": True}, priority, b, text)
        return Task("quantum_research", payload, priority, b, text)
    raise ValueError("Aufgabe nicht verstanden. Beispiele: „Analysiere meine Ausgaben“, „Schuldenplan mit 50 € extra“, "
                     "„GHZ-Schaltung mit 5 Qubits“, „MaxCut mit QAOA“.")


class Orchestrator:
    def __init__(self, agents: Iterable[Agent] = ALL_AGENTS, guard: Optional[ResourceGuard] = None,
                 log_path: Optional[str] = None, max_tasks: int = MAX_TASKS_PER_RUN, max_depth: int = MAX_DEPTH):
        self.agents = list(agents)
        self.quality = QualityAgent()
        self.guard = guard or ResourceGuard()
        self.log_path = log_path
        self.max_tasks = max_tasks
        self.max_depth = max_depth
        self.queue: List = []
        self.history: List[TaskResult] = []  # Aufgaben-Gedächtnis dieses Laufs

    def submit(self, task: Task) -> int:
        heapq.heappush(self.queue, (task.priority, task.id, task))
        return task.id

    def ask(self, text: str, priority: int = 5, budget: Optional[Budget] = None) -> List[TaskResult]:
        self.submit(classify(text, priority, budget))
        return self.run()

    def _agent_for(self, task: Task) -> Agent:
        for a in self.agents:
            if a.can_handle(task):
                return a
        raise LookupError(f"Kein Agent für {task.kind}")

    def _guard_for(self, task: Task) -> ResourceGuard:
        cap = task.budget.max_memory_bytes
        if cap is None:
            return self.guard
        return ResourceGuard(self.guard.fraction, min(cap, self.guard.cap_bytes or cap), self.guard._available)

    def run_one(self, task: Task) -> TaskResult:
        t0 = time.perf_counter()
        agent_name = "-"
        try:
            agent = self._agent_for(task)
            agent_name = agent.name
            out = agent.run(task, self._guard_for(task), Deadline(task.budget.max_seconds))
            if out.ai_calls > task.budget.max_ai_calls:
                raise BudgetExceeded(f"{out.ai_calls} KI-Aufrufe, erlaubt {task.budget.max_ai_calls}")
            secs = time.perf_counter() - t0
            if secs > task.budget.max_seconds * 1.05:
                raise BudgetExceeded(f"Zeitbudget überschritten ({secs:.1f} s)")
            checks = self.quality.check(task, out)
            res = TaskResult(task.id, task.kind, agent_name, "ok", out.summary, out.data, checks, secs, task.parent)
            for f in out.followups[: task.budget.max_followups]:
                if task.depth + 1 > self.max_depth:
                    res.checks.append({"pruefung": "Folgeaufgabe wegen Tiefengrenze verworfen", "ok": True, "wert": f.kind})
                    continue
                f.parent, f.depth = task.id, task.depth + 1
                f.budget = task.budget
                self.submit(f)
        except (BudgetExceeded, ResourceError) as e:
            res = TaskResult(task.id, task.kind, agent_name, "budget", str(e), seconds=time.perf_counter() - t0,
                             parent=task.parent, error=type(e).__name__)
        except Exception as e:  # Fehler auffangen, protokollieren, weiterarbeiten
            res = TaskResult(task.id, task.kind, agent_name, "fehler", f"Fehler: {e}", seconds=time.perf_counter() - t0,
                             parent=task.parent, error=type(e).__name__)
        self.history.append(res)
        self._log(task, res)
        return res

    def run(self) -> List[TaskResult]:
        results: List[TaskResult] = []
        while self.queue:
            if len(results) >= self.max_tasks:
                rest = len(self.queue)
                self.queue.clear()
                results.append(TaskResult(-1, "qualitaet", "Main Orchestrator", "abgelehnt",
                                          f"Aufgabengrenze {self.max_tasks} erreicht, {rest} Aufgabe(n) verworfen."))
                break
            _, _, task = heapq.heappop(self.queue)
            results.append(self.run_one(task))
        return results

    def _log(self, task: Task, res: TaskResult):
        if not self.log_path:
            return
        entry = {"zeit": time.strftime("%Y-%m-%d %H:%M:%S"), "aufgabe": task.id, "art": task.kind, "text": task.text,
                 "agent": res.agent, "status": res.status, "bestanden": res.passed, "sekunden": round(res.seconds, 3),
                 "zusammenfassung": res.summary}
        with open(self.log_path, "a", encoding="utf-8") as f:
            f.write(json.dumps(entry, ensure_ascii=False) + "\n")


def report(results: List[TaskResult]) -> str:
    lines = []
    for r in results:
        mark = "✓" if r.passed else ("⏱" if r.status == "budget" else "✗")
        lines.append(f"{mark} [{r.agent}] {r.summary}")
        for c in r.checks:
            if not c.get("ok"):
                lines.append(f"    Prüfung fehlgeschlagen: {c['pruefung']}")
    return "\n".join(lines)
