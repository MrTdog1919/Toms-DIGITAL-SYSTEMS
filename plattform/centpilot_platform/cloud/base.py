"""Gemeinsame Schnittstelle für Quanten-Cloud-Anbieter (IBM Quantum, Amazon Braket, Azure Quantum, …).

Regeln:
- Jeder Adapter nutzt das offizielle SDK des Anbieters, nur bei Bedarf importiert (Paket optional).
- Zugangsdaten kommen nur aus Umgebung/Schlüsselbund bzw. der Standard-Anmeldekette des Anbieters – nie aus dem Repo.
- Nicht unterstützte Funktionen werfen Unsupported mit klarer Begründung (statt still etwas vorzutäuschen).
- verification: „implementiert, nicht live verifiziert“, solange niemand den Adapter mit echten Zugangsdaten geprüft hat.
- Die Kostenbremse (policy.py) entscheidet VOR submit_job. Ein Adapter sendet nie von sich aus.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Dict, List, Optional

from ..quantum import Circuit
from . import labels

NOT_VERIFIED = "implementiert, nicht live verifiziert"
VERIFIED = "live verifiziert"
TEST_ONLY = "nur Testanbieter (keine echte Verbindung)"

# Vereinheitlichte Auftragszustände
QUEUED, RUNNING, DONE, CANCELLED, FAILED, UNKNOWN = "QUEUED", "RUNNING", "DONE", "CANCELLED", "FAILED", "UNKNOWN"


class ProviderError(Exception):
    """Fehler beim Anbieter (Netz, Anmeldung, SDK)."""


class Unsupported(ProviderError):
    """Diese Funktion bietet der Anbieter bzw. Adapter nicht an."""


class MissingCredentials(ProviderError):
    pass


class SdkMissing(ProviderError):
    pass


@dataclass
class DeviceInfo:
    provider: str
    id: str
    name: str
    kind: str                    # "QPU" oder "SIMULATOR"
    qubits: Optional[int] = None
    online: Optional[bool] = None
    queue: Optional[int] = None
    extra: Dict = field(default_factory=dict)

    @property
    def label(self) -> str:
        return labels.REAL_QUANTUM_HARDWARE if self.kind == "QPU" else labels.CLOUD_SIMULATION

    def to_dict(self) -> Dict:
        d = asdict(self)
        d["art"] = self.label
        return d


@dataclass
class CostEstimate:
    amount: Optional[float]          # None = unbekannt → Auftrag wird blockiert
    currency: str = "EUR"
    basis: str = ""                  # wie gerechnet wurde
    source: str = ""                 # Quelle des Preises (URL/Datei) und Stand
    extra_costs: str = "Mögliche Zusatzkosten beim Anbieter (Speicher, Datenübertragung, Konto) sind nicht enthalten."
    runtime_estimate: str = "unbekannt"

    def to_dict(self) -> Dict:
        return asdict(self)


@dataclass
class ProviderStatus:
    name: str
    titel: str
    sdk: str
    sdk_installed: bool
    credentials: bool
    verification: str
    reachable: Optional[bool] = None   # None = nicht geprüft
    message: str = ""
    unsupported: List[str] = field(default_factory=list)

    def to_dict(self) -> Dict:
        return asdict(self)


class QuantumProvider:
    name = "basis"
    titel = ""
    sdk = ""
    module = ""
    verification = NOT_VERIFIED
    is_mock = False
    unsupported: List[str] = []

    def __init__(self, settings=None):
        from .settings import QuantumSettings
        self.settings = settings or QuantumSettings.load()

    @property
    def config(self) -> Dict:
        return self.settings.provider(self.name)

    # ---- Grundlagen ----
    def sdk_installed(self) -> bool:
        try:
            __import__(self.module)
            return True
        except Exception:
            return False

    def has_credentials(self) -> bool:
        return False

    def _require(self):
        if not self.sdk_installed():
            raise SdkMissing(f"{self.titel}: Paket {self.sdk} ist nicht installiert (pip install {self.sdk}).")
        if not self.has_credentials():
            raise MissingCredentials(f"{self.titel}: keine Zugangsdaten gefunden.")

    def health_check(self, live: bool = False) -> ProviderStatus:
        st = ProviderStatus(self.name, self.titel, self.sdk, self.sdk_installed(), self.has_credentials(),
                            self.verification, None, "", list(self.unsupported))
        if not st.sdk_installed:
            st.message = f"SDK fehlt: pip install {self.sdk}"
        elif not st.credentials:
            st.message = "Keine Zugangsdaten – Anbieter wird nicht genutzt (Rückfall auf lokal)."
        elif live:
            try:
                self.list_devices()
                st.reachable, st.message = True, "Verbindung ok (nur Geräteliste gelesen, kostenlos)."
            except Exception as e:  # noqa: BLE001
                from ..security.secrets import redact
                st.reachable, st.message = False, redact(f"Nicht erreichbar: {type(e).__name__}: {str(e)[:160]}")
        else:
            st.message = "Bereit zur Prüfung (keine Verbindung aufgebaut)."
        return st

    # ---- Schnittstelle ----
    def list_devices(self) -> List[DeviceInfo]:
        raise Unsupported(f"{self.titel}: list_devices nicht verfügbar")

    def list_backends(self) -> List[DeviceInfo]:
        """Alias: Bei IBM heißen Geräte „Backends“, bei Braket/Azure „Devices“/„Targets“."""
        return self.list_devices()

    def get_capabilities(self, device_id: str) -> Dict:
        for d in self.list_devices():
            if d.id == device_id:
                return d.to_dict()
        raise ProviderError(f"Gerät {device_id} nicht gefunden")

    def validate_circuit(self, circuit: Circuit, device: Optional[DeviceInfo] = None) -> List[str]:
        """Liefert eine Liste von Problemen (leer = ok)."""
        probs = []
        if device and device.qubits and circuit.num_qubits > device.qubits:
            probs.append(f"Schaltung braucht {circuit.num_qubits} Qubits, Gerät hat {device.qubits}.")
        if any(i.name == "unitary" for i in circuit.instructions) and self.name != "mock":
            probs.append("Freie Unitär-Gatter werden für Cloud-Geräte nicht übertragen – bitte in Standardgatter zerlegen.")
        return probs

    def estimate_cost(self, circuit: Circuit, shots: int, device: DeviceInfo) -> CostEstimate:
        return CostEstimate(None, basis="Kein Preismodell hinterlegt")

    def submit_job(self, circuit: Circuit, shots: int, device: DeviceInfo) -> str:
        raise Unsupported(f"{self.titel}: submit_job nicht verfügbar")

    def get_job_status(self, provider_job_id: str) -> str:
        raise Unsupported(f"{self.titel}: get_job_status nicht verfügbar")

    def get_job_result(self, provider_job_id: str) -> Dict[str, int]:
        """Zählwerte im CentPilot-Format: Bitstring mit Qubit 0 ganz rechts (wie Qiskit)."""
        raise Unsupported(f"{self.titel}: get_job_result nicht verfügbar")

    def cancel_job(self, provider_job_id: str) -> bool:
        raise Unsupported(f"{self.titel}: cancel_job nicht verfügbar")
