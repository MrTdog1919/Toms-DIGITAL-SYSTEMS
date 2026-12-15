"""Azure Quantum über das offizielle SDK azure-quantum (Workspace, Qiskit-Anbindung AzureQuantumProvider).

Zugang: Verbindungszeichenfolge aus Umgebung CP_AZURE_QUANTUM_CONNECTION oder Schlüsselbund
(Name AZURE_QUANTUM_CONNECTION); alternativ Azure-Anmeldung (DefaultAzureCredential) mit resource_id + location
aus quantum/settings.json (providers.azure).
Kosten: je Hardwareanbieter verschieden (teils in eigenen Einheiten statt Euro). CentPilot nutzt die
Kostenschätzung des SDK nur, wenn sie in USD/EUR kommt; sonst unbekannt → blockiert. Nicht live verifiziert.
"""
from __future__ import annotations

from typing import Dict, List

from ..quantum import Circuit
from ..security.secrets import get_secret
from .base import (CANCELLED, DONE, FAILED, QUEUED, RUNNING, UNKNOWN, CostEstimate, DeviceInfo, ProviderError,
                   QuantumProvider)

_STATUS = {"WAITING": QUEUED, "EXECUTING": RUNNING, "SUCCEEDED": DONE, "CANCELLED": CANCELLED, "FAILED": FAILED,
           "FINISHING": RUNNING}


class AzureQuantumProvider(QuantumProvider):
    name, titel, sdk, module = "azure", "Azure Quantum", "azure-quantum[qiskit]", "azure.quantum"
    secret_name = "AZURE_QUANTUM_CONNECTION"
    unsupported = []

    def has_credentials(self) -> bool:
        c = self.config
        return bool(get_secret(self.secret_name)) or bool(c.get("resource_id") and c.get("location") and c.get("azure_login"))

    def _workspace(self):
        self._require()
        from azure.quantum import Workspace  # type: ignore
        conn = get_secret(self.secret_name)
        if conn:
            return Workspace.from_connection_string(conn)
        return Workspace(resource_id=self.config["resource_id"], location=self.config["location"])

    def _qiskit_provider(self):
        from azure.quantum.qiskit import AzureQuantumProvider as AQP  # type: ignore
        return AQP(workspace=self._workspace())

    def list_devices(self) -> List[DeviceInfo]:
        out = []
        for t in self._workspace().get_targets():
            name = t.name
            kind = "SIMULATOR" if ("sim" in name.lower() or "emulator" in name.lower()) else "QPU"
            avail = str(getattr(t, "current_availability", "")).lower()
            out.append(DeviceInfo(self.name, name, name, kind, None, avail.endswith("available") if avail else None, None,
                                  {"anbieter": getattr(t, "provider_id", "")}))
        return out

    def estimate_cost(self, circuit: Circuit, shots: int, device: DeviceInfo) -> CostEstimate:
        src = "Kostenschätzung des azure-quantum SDK (backend.estimate_cost)"
        try:
            from ..quantum.backends import to_qiskit
            backend = self._qiskit_provider().get_backend(device.id)
            qc = to_qiskit(circuit)
            qc.measure_all()
            est = backend.estimate_cost(qc, shots=int(shots))
        except Exception as e:  # noqa: BLE001
            return CostEstimate(None, "EUR", f"Keine Schätzung möglich ({type(e).__name__})", src)
        unit = str(getattr(est, "currency_code", "") or "").upper()
        total = getattr(est, "estimated_total", None)
        if total is None:
            return CostEstimate(None, "EUR", "SDK lieferte keinen Betrag", src)
        if unit == "EUR":
            return CostEstimate(round(float(total), 4), "EUR", "laut SDK", src)
        if unit == "USD" and self.settings.usd_eur:
            return CostEstimate(round(float(total) * self.settings.usd_eur, 4), "EUR",
                                f"{total} $ × Kurs {self.settings.usd_eur}", src)
        return CostEstimate(None, "EUR", f"Betrag {total} in Einheit „{unit or '?'}“ – nicht in Euro umrechenbar", src)

    def submit_job(self, circuit: Circuit, shots: int, device: DeviceInfo) -> str:
        from ..quantum.backends import to_qiskit
        backend = self._qiskit_provider().get_backend(device.id)
        qc = to_qiskit(circuit)
        qc.measure_all()
        return backend.run(qc, shots=int(shots)).id()

    def get_job_status(self, provider_job_id: str) -> str:
        job = self._workspace().get_job(provider_job_id)
        return _STATUS.get(str(getattr(job.details, "status", "")).split(".")[-1].upper(), UNKNOWN)

    def get_job_result(self, provider_job_id: str) -> Dict[str, int]:
        job = self._qiskit_provider().get_job(provider_job_id)
        counts = job.result().get_counts()
        if not isinstance(counts, dict):
            raise ProviderError("Unerwartetes Ergebnisformat")
        return {k.replace(" ", ""): int(v) for k, v in counts.items()}

    def cancel_job(self, provider_job_id: str) -> bool:
        ws = self._workspace()
        ws.cancel_job(ws.get_job(provider_job_id))
        return True
