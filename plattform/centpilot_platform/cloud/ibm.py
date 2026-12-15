"""IBM Quantum über das offizielle SDK qiskit-ibm-runtime (QiskitRuntimeService, SamplerV2).

Zugang: API-Schlüssel aus Umgebung CP_IBM_QUANTUM_TOKEN oder Schlüsselbund (Name IBM_QUANTUM_TOKEN).
Instanz (CRN) nicht geheim → quantum/settings.json: providers.ibm.instance.
Kosten: IBM rechnet nach Rechenzeit, nicht nach Shots. Die Laufzeit ist vorab nicht sicher bekannt, daher:
- plan "open" (kostenloser Einstieg mit begrenzter Rechenzeit): 0 € – Zeitkontingent beim Anbieter prüfen.
- sonst: unbekannt → wird blockiert, außer es ist ein Preis pro Sekunde UND eine Laufzeit-Obergrenze hinterlegt.
Stand der API: Dokumentation quantum.cloud.ibm.com, geprüft 7.12.2026. Nicht live verifiziert.
"""
from __future__ import annotations

from typing import Dict, List

from ..quantum import Circuit
from ..security.secrets import get_secret
from .base import (CANCELLED, DONE, FAILED, QUEUED, RUNNING, UNKNOWN, CostEstimate, DeviceInfo, ProviderError,
                   QuantumProvider)

_STATUS = {"INITIALIZING": QUEUED, "QUEUED": QUEUED, "VALIDATING": QUEUED, "RUNNING": RUNNING, "DONE": DONE,
           "CANCELLED": CANCELLED, "ERROR": FAILED}


class IBMQuantumProvider(QuantumProvider):
    name, titel, sdk, module = "ibm", "IBM Quantum", "qiskit-ibm-runtime", "qiskit_ibm_runtime"
    secret_name = "IBM_QUANTUM_TOKEN"
    unsupported = []

    def has_credentials(self) -> bool:
        return bool(get_secret(self.secret_name))

    def _service(self):
        self._require()
        from qiskit_ibm_runtime import QiskitRuntimeService  # type: ignore
        kw = {"channel": "ibm_quantum_platform", "token": get_secret(self.secret_name)}
        if self.config.get("instance"):
            kw["instance"] = self.config["instance"]
        return QiskitRuntimeService(**kw)

    def list_devices(self) -> List[DeviceInfo]:
        out = []
        for b in self._service().backends():
            try:
                st = b.status()
                online, queue = bool(st.operational), int(st.pending_jobs)
            except Exception:  # noqa: BLE001
                online, queue = None, None
            out.append(DeviceInfo(self.name, b.name, b.name, "SIMULATOR" if getattr(b, "simulator", False) else "QPU",
                                  getattr(b, "num_qubits", None), online, queue))
        return out

    def estimate_cost(self, circuit: Circuit, shots: int, device: DeviceInfo) -> CostEstimate:
        c = self.config
        src = c.get("preis_quelle", "eigene Angabe in settings.json")
        if c.get("plan") == "open":
            return CostEstimate(0.0, "EUR", "Plan „open“ (kostenloses Zeitkontingent)", src,
                                runtime_estimate="unbekannt – zählt gegen das monatliche Kontingent")
        per_s, max_s = c.get("preis_pro_sekunde_eur"), c.get("max_sekunden")
        if per_s is not None and max_s:
            return CostEstimate(round(float(per_s) * float(max_s), 2), "EUR",
                                f"Obergrenze: {max_s} s × {per_s} €/s", src, runtime_estimate=f"höchstens {max_s} s")
        return CostEstimate(None, "EUR", "IBM rechnet nach Laufzeit; ohne Plan/Preis/Obergrenze unbekannt", src)

    def submit_job(self, circuit: Circuit, shots: int, device: DeviceInfo) -> str:
        from qiskit.transpiler import generate_preset_pass_manager  # type: ignore
        from qiskit_ibm_runtime import SamplerV2  # type: ignore
        from ..quantum.backends import to_qiskit
        backend = self._service().backend(device.id)
        qc = to_qiskit(circuit)
        qc.measure_all()
        isa = generate_preset_pass_manager(backend=backend, optimization_level=1).run(qc)
        job = SamplerV2(mode=backend).run([isa], shots=int(shots))
        return job.job_id()

    def get_job_status(self, provider_job_id: str) -> str:
        st = self._service().job(provider_job_id).status()
        return _STATUS.get(str(getattr(st, "name", st)).upper(), UNKNOWN)

    def get_job_result(self, provider_job_id: str) -> Dict[str, int]:
        res = self._service().job(provider_job_id).result()
        data = res[0].data
        reg = getattr(data, "meas", None)
        if reg is None:
            raise ProviderError("Ergebnis ohne Register „meas“ – unerwartetes Format")
        return {k: int(v) for k, v in reg.get_counts().items()}   # Qiskit-Reihenfolge = CentPilot-Reihenfolge

    def cancel_job(self, provider_job_id: str) -> bool:
        self._service().job(provider_job_id).cancel()
        return True
