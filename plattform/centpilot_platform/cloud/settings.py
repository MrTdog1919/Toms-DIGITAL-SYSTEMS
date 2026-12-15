"""Kostenbremse – Einstellungen. Standard: alles Kostenpflichtige AUS.

Reihenfolge: Umgebungsvariable (z. B. QUANTUM_CLOUD_ENABLED) > Datei <Datenordner>/quantum/settings.json > Standard.
Die lokale Schnittstelle (API) kann diese Werte NUR lesen. Ändern geht nur am PC selbst (Datei oder Umgebung),
d. h. eine Budgeterhöhung ist immer eine bewusste Handlung von Tom.
"""
from __future__ import annotations

import json
import os
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Dict

from ..security.secrets import data_dir

DEFAULTS = {
    "QUANTUM_CLOUD_ENABLED": False,
    "QUANTUM_QPU_ENABLED": False,
    "QUANTUM_REQUIRE_APPROVAL": True,
    "QUANTUM_MONTHLY_BUDGET": 0.0,   # Euro pro Kalendermonat
    "QUANTUM_MAX_JOB_COST": 0.0,     # Euro pro Auftrag
}


def quantum_dir() -> Path:
    p = data_dir() / "quantum"
    p.mkdir(parents=True, exist_ok=True)
    return p


def _bool(v) -> bool:
    if isinstance(v, bool):
        return v
    return str(v).strip().lower() in ("1", "true", "ja", "yes", "on")


@dataclass
class QuantumSettings:
    cloud_enabled: bool = False
    qpu_enabled: bool = False
    require_approval: bool = True
    monthly_budget_eur: float = 0.0
    max_job_cost_eur: float = 0.0
    usd_eur: float = 0.0               # Umrechnungskurs; 0 = unbekannt → Kosten in USD gelten als unbekannt
    providers: Dict[str, Dict] = field(default_factory=dict)   # nicht geheime Angaben, z. B. IBM-Instanz, AWS-Region
    quelle: Dict[str, str] = field(default_factory=dict)

    @classmethod
    def load(cls) -> "QuantumSettings":
        f = quantum_dir() / "settings.json"
        data = json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
        s = cls()
        keys = {"QUANTUM_CLOUD_ENABLED": ("cloud_enabled", _bool), "QUANTUM_QPU_ENABLED": ("qpu_enabled", _bool),
                "QUANTUM_REQUIRE_APPROVAL": ("require_approval", _bool),
                "QUANTUM_MONTHLY_BUDGET": ("monthly_budget_eur", float), "QUANTUM_MAX_JOB_COST": ("max_job_cost_eur", float)}
        for key, (attr, conv) in keys.items():
            if key in os.environ:
                val, src = os.environ[key], "Umgebung"
            elif key in data:
                val, src = data[key], "settings.json"
            else:
                val, src = DEFAULTS[key], "Standard"
            try:
                setattr(s, attr, conv(val))
            except (TypeError, ValueError):
                setattr(s, attr, conv(DEFAULTS[key]))
                src = "Standard (ungültiger Wert ignoriert)"
            s.quelle[key] = src
        # Sicherheitsnetz: negative Beträge gibt es nicht
        s.monthly_budget_eur = max(0.0, s.monthly_budget_eur)
        s.max_job_cost_eur = max(0.0, s.max_job_cost_eur)
        try:
            s.usd_eur = max(0.0, float(data.get("USD_EUR", 0) or 0))
        except (TypeError, ValueError):
            s.usd_eur = 0.0
        s.providers = data.get("providers", {}) if isinstance(data.get("providers"), dict) else {}
        return s

    def provider(self, name: str) -> Dict:
        return self.providers.get(name, {}) or {}

    def public(self) -> Dict:
        d = asdict(self)
        d.pop("providers")
        return {"QUANTUM_CLOUD_ENABLED": d["cloud_enabled"], "QUANTUM_QPU_ENABLED": d["qpu_enabled"],
                "QUANTUM_REQUIRE_APPROVAL": d["require_approval"], "QUANTUM_MONTHLY_BUDGET": d["monthly_budget_eur"],
                "QUANTUM_MAX_JOB_COST": d["max_job_cost_eur"], "USD_EUR": d["usd_eur"], "quelle": d["quelle"],
                "aendern": "Nur am PC: Datei quantum/settings.json im Datenordner oder Umgebungsvariablen. Die App kann das nicht."}


def update_provider_settings(name: str, values: Dict) -> Path:
    """Nicht geheime Anbieter-Angaben in settings.json ergänzen (z. B. IBM-Plan, Instanz). Ändert NIE die Kostenbremse."""
    f = quantum_dir() / "settings.json"
    data = json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    prov = data.setdefault("providers", {})
    prov.setdefault(name, {}).update({k: v for k, v in values.items() if v not in (None, "")})
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(f)
    return f
