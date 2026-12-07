"""Amazon Braket über das offizielle SDK amazon-braket-sdk (AwsDevice, AwsQuantumTask) mit boto3.

Zugang: Standard-Anmeldekette von AWS (Profil/IAM-Rolle/Umgebung) – CentPilot speichert keine AWS-Schlüssel.
Empfehlung: eigener IAM-Benutzer nur mit Braket-Rechten. Region in quantum/settings.json: providers.braket.region.
Kosten (QPU): Preis pro Auftrag + Preis pro Shot in USD aus preise_braket.json (Quelle + Abrufdatum; älter als 90 Tage → unbekannt).
Ohne Umrechnungskurs USD_EUR in settings.json gelten die Kosten als unbekannt → blockiert.
Simulatoren (SV1/DM1/TN1) rechnen nach Laufzeit → unbekannt → blockiert.
Nicht live verifiziert.
"""
from __future__ import annotations

import json
from datetime import date
from pathlib import Path
from typing import Dict, List, Optional

from ..quantum import Circuit
from .base import (CANCELLED, DONE, FAILED, QUEUED, RUNNING, UNKNOWN, CostEstimate, DeviceInfo, QuantumProvider)
from .qasm import braket_counts_to_centpilot, to_openqasm3

PRICE_FILE = Path(__file__).with_name("preise_braket.json")
MAX_PRICE_AGE_DAYS = 90   # ältere Preise gelten als unbekannt → Auftrag blockiert


def load_prices(path: Path = PRICE_FILE, today: Optional[date] = None) -> Dict:
    """Preistabelle mit Quelle und Abrufdatum. Fehlt sie, ist sie kaputt oder zu alt: {"gueltig": False, …}."""
    try:
        d = json.loads(path.read_text(encoding="utf-8"))
        age = ((today or date.today()) - date.fromisoformat(d["abgerufen"])).days
        d["alter_tage"] = age
        d["gueltig"] = 0 <= age <= MAX_PRICE_AGE_DAYS and d.get("waehrung") == "USD"
        return d
    except (OSError, ValueError, KeyError, TypeError):
        return {"gueltig": False, "quelle": str(path), "abgerufen": "?", "pro_shot": {}, "pro_auftrag": None}


_STATUS = {"CREATED": QUEUED, "QUEUED": QUEUED, "RUNNING": RUNNING, "COMPLETED": DONE, "CANCELLING": RUNNING,
           "CANCELLED": CANCELLED, "FAILED": FAILED}


class AmazonBraketProvider(QuantumProvider):
    name, titel, sdk, module = "braket", "Amazon Braket", "amazon-braket-sdk", "braket.aws"
    unsupported = []

    def has_credentials(self) -> bool:
        try:
            import boto3  # type: ignore
            return boto3.Session(region_name=self.config.get("region")).get_credentials() is not None
        except Exception:  # noqa: BLE001
            return False

    def _session(self):
        self._require()
        import boto3  # type: ignore
        from braket.aws import AwsSession  # type: ignore
        return AwsSession(boto_session=boto3.Session(region_name=self.config.get("region", "us-east-1")))

    def list_devices(self) -> List[DeviceInfo]:
        from braket.aws import AwsDevice  # type: ignore
        out = []
        for d in AwsDevice.get_devices(aws_session=self._session()):
            kind = "QPU" if str(getattr(d.type, "value", d.type)).upper() == "QPU" else "SIMULATOR"
            qubits = None
            try:
                qubits = d.properties.paradigm.qubitCount
            except Exception:  # noqa: BLE001
                pass
            out.append(DeviceInfo(self.name, d.arn, d.name, kind, qubits,
                                  str(getattr(d, "status", "")).upper() == "ONLINE", None,
                                  {"anbieter": getattr(d, "provider_name", "")}))
        return out

    def estimate_cost(self, circuit: Circuit, shots: int, device: DeviceInfo) -> CostEstimate:
        pr = load_prices()
        src = f"{pr.get('quelle')} (abgerufen {pr.get('abgerufen')})"
        if device.kind != "QPU":
            return CostEstimate(None, "EUR", "Braket-Simulatoren rechnen nach Laufzeit – vorab unbekannt", src)
        if not pr["gueltig"]:
            return CostEstimate(None, "EUR", f"Preistabelle fehlt oder ist älter als {MAX_PRICE_AGE_DAYS} Tage – bitte prüfen", src)
        per_shot = pr["pro_shot"].get(device.name.lower())
        if per_shot is None:
            return CostEstimate(None, "EUR", f"Kein Preis für {device.name} hinterlegt", src)
        usd = float(pr["pro_auftrag"]) + float(per_shot) * int(shots)
        rate = self.settings.usd_eur
        basis = f"{pr['pro_auftrag']} $ pro Auftrag + {shots} × {per_shot} $ = {usd:.4f} $"
        if not rate:
            return CostEstimate(None, "EUR", basis + "; kein Kurs USD_EUR hinterlegt → unbekannt", src)
        return CostEstimate(round(usd * rate, 4), "EUR", basis + f" × Kurs {rate}", src)

    def submit_job(self, circuit: Circuit, shots: int, device: DeviceInfo) -> str:
        from braket.aws import AwsDevice  # type: ignore
        from braket.ir.openqasm import Program  # type: ignore
        dev = AwsDevice(device.id, aws_session=self._session())
        task = dev.run(Program(source=to_openqasm3(circuit)), shots=int(shots))
        return task.id

    def _task(self, arn: str):
        from braket.aws import AwsQuantumTask  # type: ignore
        return AwsQuantumTask(arn=arn, aws_session=self._session())

    def get_job_status(self, provider_job_id: str) -> str:
        return _STATUS.get(str(self._task(provider_job_id).state()).upper(), UNKNOWN)

    def get_job_result(self, provider_job_id: str) -> Dict[str, int]:
        return braket_counts_to_centpilot(self._task(provider_job_id).result().measurement_counts)

    def cancel_job(self, provider_job_id: str) -> bool:
        self._task(provider_job_id).cancel()
        return True
