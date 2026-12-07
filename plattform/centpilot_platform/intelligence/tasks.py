"""Aufgaben, Budgets und Ergebnisse – die festen Schnittstellen zwischen Orchestrator und Agenten."""
from __future__ import annotations

import itertools
import time
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

_ids = itertools.count(1)

KINDS = ("finanzen", "quantum_research", "quantum_optimierung", "klassische_optimierung", "algorithmus", "route", "qualitaet")


@dataclass(frozen=True)
class Budget:
    """Obergrenzen je Aufgabe. KI-API-Aufrufe sind standardmäßig 0 (alles lokal, 0 €)."""
    max_seconds: float = 60.0
    max_memory_bytes: Optional[int] = None   # None = Ressourcen-Wächter entscheidet (50 % des freien RAM)
    max_ai_calls: int = 0
    max_followups: int = 3                   # wie viele Folgeaufgaben ein Ergebnis anstoßen darf


@dataclass
class Task:
    kind: str
    payload: Dict[str, Any] = field(default_factory=dict)
    priority: int = 5                        # 1 = dringend, 9 = später
    budget: Budget = field(default_factory=Budget)
    text: str = ""
    parent: Optional[int] = None
    depth: int = 0
    id: int = field(default_factory=lambda: next(_ids))

    def __post_init__(self):
        if self.kind not in KINDS:
            raise ValueError(f"Unbekannte Aufgabenart: {self.kind}")
        if not 1 <= self.priority <= 9:
            raise ValueError("priority muss zwischen 1 und 9 liegen")


@dataclass
class AgentOutput:
    """Was ein Agent zurückgibt. Agenten rufen nie andere Agenten auf – sie dürfen nur Folgeaufgaben vorschlagen."""
    data: Dict[str, Any]
    summary: str
    followups: List[Task] = field(default_factory=list)
    ai_calls: int = 0


@dataclass
class TaskResult:
    task_id: int
    kind: str
    agent: str
    status: str                              # ok | fehler | abgelehnt | budget
    summary: str
    data: Dict[str, Any] = field(default_factory=dict)
    checks: List[Dict[str, Any]] = field(default_factory=list)
    seconds: float = 0.0
    parent: Optional[int] = None
    error: str = ""
    started: float = field(default_factory=time.time)

    @property
    def passed(self) -> bool:
        return self.status == "ok" and all(c.get("ok") for c in self.checks)

    def to_dict(self):
        d = dict(self.__dict__)
        d["passed"] = self.passed
        return d
