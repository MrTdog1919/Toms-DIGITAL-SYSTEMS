"""Nutzungszähler und Tarif-Grenzen – technische Grundlage für spätere Abrechnung. NICHTS ist aktiv:
Standard-Tarif „entwickler“ hat keine Grenzen. Keine Zahlungen, keine Konten bei Dritten."""
from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Dict, Optional

PLANS: Dict[str, Dict] = {
    "entwickler": {"titel": "Entwickler (Tom)", "simulationen_pro_tag": None, "max_qubits": None, "algorithmen": "alle", "api": True},
    "free": {"titel": "Free (Entwurf)", "simulationen_pro_tag": 20, "max_qubits": 12, "algorithmen": ["grover", "qft"], "api": False},
    "premium": {"titel": "Premium (Entwurf)", "simulationen_pro_tag": 500, "max_qubits": 20, "algorithmen": "alle", "api": False},
    "professional": {"titel": "Professional (Entwurf)", "simulationen_pro_tag": 5000, "max_qubits": 24, "algorithmen": "alle", "api": True},
}


class UsageMeter:
    def __init__(self, path: Optional[Path] = None, plan: str = "entwickler"):
        from .secrets import data_dir
        if plan not in PLANS:
            raise ValueError("Unbekannter Tarif")
        self.plan = plan
        self.path = Path(path) if path else data_dir() / "nutzung.json"
        self.data: Dict[str, Dict[str, int]] = json.loads(self.path.read_text(encoding="utf-8")) if self.path.exists() else {}

    def _day(self) -> str:
        return time.strftime("%Y-%m-%d")

    def count(self, device: str) -> int:
        return self.data.get(self._day(), {}).get(device, 0)

    def check(self, device: str, qubits: int = 0, algorithm: str = "") -> Optional[str]:
        p = PLANS[self.plan]
        if p["simulationen_pro_tag"] is not None and self.count(device) >= p["simulationen_pro_tag"]:
            return f"Tageslimit im Tarif {p['titel']} erreicht ({p['simulationen_pro_tag']})."
        if p["max_qubits"] is not None and qubits > p["max_qubits"]:
            return f"Tarif {p['titel']}: höchstens {p['max_qubits']} Qubits."
        if algorithm and p["algorithmen"] != "alle" and algorithm not in p["algorithmen"]:
            return f"Algorithmus {algorithm} ist im Tarif {p['titel']} nicht enthalten."
        return None

    def add(self, device: str):
        day = self._day()
        self.data = {d: v for d, v in self.data.items() if d >= time.strftime("%Y-%m-%d", time.localtime(time.time() - 40 * 86400))}
        self.data.setdefault(day, {})[device] = self.count(device) + 1
        self.path.write_text(json.dumps(self.data), encoding="utf-8")

    def summary(self) -> Dict:
        return {"tarif": self.plan, "grenzen": PLANS[self.plan], "heute": self.data.get(self._day(), {}),
                "hinweis": "Abrechnung ist nicht aktiv. Tarife außer „entwickler“ sind Entwürfe."}
