"""Testanbieter für automatische Tests – baut KEINE Verbindung auf.
Er hat nur ein Gerät vom Typ SIMULATOR; seine Ergebnisse sind lokale Simulationen und tragen den Hinweis
„Testanbieter“. Er kann nie als echte Quantenhardware erscheinen. Nur aktiv mit QUANTUM_TEST_PROVIDER=1.
"""
from __future__ import annotations

import itertools
from typing import Dict, List

from ..quantum import Circuit, run
from .base import CANCELLED, DONE, QUEUED, TEST_ONLY, CostEstimate, DeviceInfo, ProviderError, QuantumProvider


class MockProvider(QuantumProvider):
    name, titel, sdk, module = "mock", "Testanbieter (keine echte Hardware)", "-", "json"
    verification = TEST_ONLY
    is_mock = True
    _ids = itertools.count(1)

    def __init__(self, settings=None, price_eur: float = 0.0):
        super().__init__(settings)
        self.price_eur = price_eur
        self.jobs: Dict[str, Dict] = {}

    def has_credentials(self) -> bool:
        return True

    def list_devices(self) -> List[DeviceInfo]:
        return [DeviceInfo(self.name, "mock-sim", "Test-Simulator", "SIMULATOR", 10, True, 0, {"hinweis": TEST_ONLY})]

    def estimate_cost(self, circuit: Circuit, shots: int, device: DeviceInfo) -> CostEstimate:
        return CostEstimate(self.price_eur, "EUR", "fester Testpreis", "Test", runtime_estimate="< 1 s")

    def submit_job(self, circuit: Circuit, shots: int, device: DeviceInfo) -> str:
        if device.kind != "SIMULATOR":
            raise ProviderError("Testanbieter hat keine Hardware")
        jid = f"mock-{next(self._ids)}"
        self.jobs[jid] = {"status": QUEUED, "circuit": circuit, "shots": shots}
        return jid

    def get_job_status(self, provider_job_id: str) -> str:
        j = self.jobs[provider_job_id]
        if j["status"] == QUEUED:
            j["status"] = DONE
        return j["status"]

    def get_job_result(self, provider_job_id: str) -> Dict[str, int]:
        j = self.jobs[provider_job_id]
        if j["status"] != DONE:
            raise ProviderError("Noch nicht fertig")
        return run(j["circuit"], shots=j["shots"], seed=1).counts

    def cancel_job(self, provider_job_id: str) -> bool:
        j = self.jobs[provider_job_id]
        if j["status"] == DONE:
            return False
        j["status"] = CANCELLED
        return True
