"""Datenmodell QuantumJob + Ablage als versionierte JSON-Datei (<Datenordner>/quantum/jobs.json).
CentPilot hat keine Server-Datenbank für die Plattform; „Migrationen“ sind daher Funktionen, die ältere
Dateiversionen schrittweise auf die aktuelle heben (MIGRATIONS). Nichts wird gelöscht."""
from __future__ import annotations

import json
import secrets
import threading
import time
from dataclasses import asdict, dataclass, field
from typing import Callable, Dict, List, Optional

from .settings import quantum_dir

SCHEMA_VERSION = 2

# Status eines Auftrags
CREATED, BLOCKED, PENDING_APPROVAL, SUBMITTED = "CREATED", "BLOCKED", "PENDING_APPROVAL", "SUBMITTED"
QUEUED, RUNNING, DONE, FAILED, CANCELLED = "QUEUED", "RUNNING", "DONE", "FAILED", "CANCELLED"
FINAL = (BLOCKED, DONE, FAILED, CANCELLED)


@dataclass
class QuantumJob:
    id: str
    created: float
    requested_by: str
    target: str                       # z. B. local_simulation, ibm, braket, azure, mock
    label: str                        # LOCAL_SIMULATION, CLOUD_SIMULATION, REAL_QUANTUM_HARDWARE, …
    status: str = CREATED
    provider: str = "lokal"
    device: str = ""
    device_kind: str = ""
    circuit: Dict = field(default_factory=dict)
    shots: int = 0
    estimated_cost_eur: Optional[float] = None
    cost_basis: str = ""
    preview: Dict = field(default_factory=dict)       # Pflichtangaben vor einem Cloud-Auftrag
    reason: str = ""                                   # warum blockiert / Rückfall
    provider_job_id: str = ""
    approval_id: str = ""
    result: Optional[Dict] = None
    error: str = ""
    updated: float = 0.0
    finished: Optional[float] = None
    seconds: Optional[float] = None

    def public(self) -> Dict:
        d = asdict(self)
        d.pop("circuit", None)
        d["qubits"] = self.circuit.get("num_qubits")
        return d


def _m1_to_2(data: Dict) -> Dict:
    """v1 kannte kein Feld device_kind/preview."""
    for j in data.get("jobs", []):
        j.setdefault("device_kind", "")
        j.setdefault("preview", {})
    return data


MIGRATIONS: Dict[int, Callable[[Dict], Dict]] = {1: _m1_to_2}


def migrate(data: Dict) -> Dict:
    v = int(data.get("schema_version", 1))
    if v > SCHEMA_VERSION:
        raise RuntimeError(f"jobs.json hat Version {v}, diese Software kennt nur bis {SCHEMA_VERSION}")
    while v < SCHEMA_VERSION:
        data = MIGRATIONS[v](data)
        v += 1
        data["schema_version"] = v
    return data


class JobStore:
    MAX_JOBS = 1000

    def __init__(self, path=None):
        self.path = path or (quantum_dir() / "jobs.json")
        self.lock = threading.Lock()
        self.jobs: Dict[str, QuantumJob] = {}
        if self.path.exists():
            try:
                data = migrate(json.loads(self.path.read_text(encoding="utf-8")))
            except (ValueError, KeyError, TypeError):
                # Beschädigte Datei nicht löschen, sondern beiseitelegen und leer weitermachen
                self.path.replace(self.path.with_name(f"jobs.defekt-{int(time.time())}.json"))
                data = {"jobs": []}
            known = set(QuantumJob.__dataclass_fields__)
            for j in data.get("jobs", []):
                self.jobs[j["id"]] = QuantumJob(**{k: v for k, v in j.items() if k in known})

    def _save(self):
        jobs = sorted(self.jobs.values(), key=lambda j: j.created)[-self.MAX_JOBS:]
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps({"schema_version": SCHEMA_VERSION, "jobs": [asdict(j) for j in jobs]},
                                  ensure_ascii=False), encoding="utf-8")
        tmp.replace(self.path)

    def new(self, **kw) -> QuantumJob:
        j = QuantumJob(id="q" + secrets.token_hex(5), created=time.time(), **kw)
        j.updated = j.created
        self.put(j)
        return j

    def put(self, j: QuantumJob):
        with self.lock:
            j.updated = time.time()
            self.jobs[j.id] = j
            self._save()

    def get(self, job_id: str) -> Optional[QuantumJob]:
        return self.jobs.get(job_id)

    def list(self, limit: int = 50) -> List[QuantumJob]:
        return sorted(self.jobs.values(), key=lambda j: j.created, reverse=True)[:limit]

    def month_spent_eur(self, now: Optional[float] = None) -> float:
        """Summe der geschätzten Kosten aller gesendeten Cloud-Aufträge im laufenden Kalendermonat."""
        t = time.localtime(now or time.time())
        tot = 0.0
        for j in self.jobs.values():
            jt = time.localtime(j.created)
            if (jt.tm_year, jt.tm_mon) == (t.tm_year, t.tm_mon) and j.provider_job_id and j.estimated_cost_eur:
                tot += j.estimated_cost_eur
        return round(tot, 4)
