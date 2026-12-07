"""Protokoll aller Berechnungsaufträge (JSON Lines im Benutzerordner). Speichert keine Finanzdaten,
nur Art, Gerät, Status, Laufzeit, Art der Berechnung und einen gekürzten Auftragstext."""
from __future__ import annotations

import json
import secrets
import time
from pathlib import Path
from typing import Dict, List, Optional


class JobLog:
    def __init__(self, path: Optional[Path] = None, keep_in_memory: int = 200):
        from .secrets import data_dir
        self.path = Path(path) if path else data_dir() / "auftraege.jsonl"
        self.recent: List[Dict] = []
        self.keep = keep_in_memory
        if self.path.exists():
            try:
                lines = self.path.read_text(encoding="utf-8").splitlines()[-keep_in_memory:]
                self.recent = [json.loads(x) for x in lines if x.strip()]
            except Exception:
                self.recent = []

    def start(self, device: str, action: str, text: str = "") -> Dict:
        job = {"id": secrets.token_hex(4), "start": time.time(), "geraet": device, "aktion": action,
               "text": str(text)[:120], "status": "laeuft"}
        self.recent.append(job)
        self.recent = self.recent[-self.keep:]
        return job

    def finish(self, job: Dict, status: str, seconds: float, arten: List[str] = (), info: str = ""):
        job.update(status=status, sekunden=round(seconds, 3), arten=sorted(set(arten)), info=str(info)[:200])
        with open(self.path, "a", encoding="utf-8") as f:
            f.write(json.dumps(job, ensure_ascii=False) + "\n")

    def running(self) -> List[Dict]:
        return [j for j in self.recent if j.get("status") == "laeuft"]

    def history(self, limit: int = 50) -> List[Dict]:
        return list(reversed(self.recent[-limit:]))

    def stats(self) -> Dict:
        done = [j for j in self.recent if j.get("status") != "laeuft"]
        by: Dict[str, int] = {}
        for j in done:
            for a in j.get("arten") or ["unbekannt"]:
                by[a] = by.get(a, 0) + 1
        secs = [j.get("sekunden", 0) for j in done]
        return {"auftraege": len(done), "fehler": sum(1 for j in done if j.get("status") != "ok"),
                "nach_art": by, "mittel_sekunden": round(sum(secs) / len(secs), 3) if secs else 0}
