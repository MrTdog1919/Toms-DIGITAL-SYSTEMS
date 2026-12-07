"""Quantum-Dienst: Routing lokal/Cloud, Kostenbremse, Freigaben, Auftragsverwaltung.

Routing-Ziele: local_classical, local_simulation, local_gpu, cloud_simulation, ibm, braket, azure (+ mock in Tests).
Ohne Zugangsdaten oder bei gesperrter Cloud: Rückfall auf lokal (wenn lokal machbar), sonst blockiert – mit Begründung.
Freigaben werden NUR über approve() erteilt; die HTTP-Schnittstelle bietet dafür keinen Endpunkt
(Freigabe am PC per Befehl `python -m centpilot_platform quantum freigeben <id>`).
"""
from __future__ import annotations

import os
import time
from typing import Dict, List, Optional

from ..infrastructure.resources import ResourceError, ResourceGuard
from ..quantum import Circuit, choose_backend, run
from . import base, labels, policy
from .azure import AzureQuantumProvider
from .braket import AmazonBraketProvider
from .ibm import IBMQuantumProvider
from .jobs import (BLOCKED, CANCELLED, DONE, FAILED, FINAL, PENDING_APPROVAL, QUEUED, RUNNING, SUBMITTED, JobStore,
                   QuantumJob)
from .mock import MockProvider
from .settings import QuantumSettings

LOCAL_TARGETS = ("local_simulation", "local_gpu")
CLOUD_TARGETS = ("ibm", "braket", "azure", "mock")
MAX_SHOTS = 100_000
PRIVACY = ("Die Schaltung (Gatter, Qubits, Shots) wird an den Anbieter übertragen und dort gespeichert. "
           "CentPilot sendet keine Finanzdaten in Cloud-Aufträge.")


def gpu_available() -> bool:
    from ..quantum.backends import QiskitAerGPU
    return QiskitAerGPU().available()


class QuantumService:
    def __init__(self, settings: Optional[QuantumSettings] = None, store: Optional[JobStore] = None,
                 guard: Optional[ResourceGuard] = None, providers: Optional[Dict[str, base.QuantumProvider]] = None):
        self.settings = settings or QuantumSettings.load()
        self.store = store or JobStore()
        self.guard = guard or ResourceGuard()
        if providers is None:
            providers = {p.name: p for p in (IBMQuantumProvider(self.settings), AmazonBraketProvider(self.settings),
                                              AzureQuantumProvider(self.settings))}
            if os.environ.get("QUANTUM_TEST_PROVIDER") == "1":
                providers["mock"] = MockProvider(self.settings)
        self.providers = providers

    # ---------- Anbieter ----------
    def provider(self, name: str) -> base.QuantumProvider:
        if name not in self.providers:
            raise KeyError(f"Unbekannter Anbieter {name}")
        return self.providers[name]

    def providers_status(self, live: bool = False) -> List[Dict]:
        return [p.health_check(live).to_dict() for p in self.providers.values()]

    def devices(self, name: str) -> List[Dict]:
        return [d.to_dict() for d in self.provider(name).list_devices()]

    def _device(self, prov: base.QuantumProvider, device_id: str) -> base.DeviceInfo:
        for d in prov.list_devices():
            if d.id == device_id or d.name == device_id:
                return d
        raise ValueError(f"Gerät {device_id} bei {prov.titel} nicht gefunden")

    # ---------- Routing ----------
    def route(self, circuit: Circuit, target: str = "auto", provider: str = "", device: str = "") -> Dict:
        """Entscheidet, wo gerechnet wird. Liefert {ziel, art, begruendung[, backend]}."""
        local_ok, local_why, backend = True, "", None
        try:
            b, local_why = choose_backend(circuit, None, self.guard)
            backend = b.name
        except ResourceError as e:
            local_ok, local_why = False, str(e)
        if target == "local_gpu":
            if gpu_available():
                return {"ziel": "local_gpu", "art": labels.LOCAL_SIMULATION, "backend": "qiskit-aer-gpu",
                        "begruendung": "Simulation auf der Grafikkarte (Qiskit Aer GPU)"}
            target = "local_simulation"
            local_why = ("Keine GPU-Simulation verfügbar (Qiskit Aer meldet keine GPU; GPU-Pakete gibt es offiziell nur "
                         "für Linux, unter Windows über WSL2) → Rechnung auf der CPU. " + local_why)
        if target in ("auto", "local_simulation"):
            if local_ok:
                return {"ziel": "local_simulation", "art": labels.LOCAL_SIMULATION, "backend": backend, "begruendung": local_why}
            if target == "local_simulation":
                return {"ziel": "blockiert", "art": None, "begruendung": local_why}
            return {"ziel": "blockiert", "art": None,
                    "begruendung": f"Lokal nicht machbar ({local_why}). Cloud nur auf ausdrücklichen Wunsch mit Anbieter und Gerät."}
        if target in CLOUD_TARGETS or target == "cloud_simulation":
            pname = provider or (target if target in CLOUD_TARGETS else "")
            if pname not in self.providers:
                return {"ziel": "blockiert", "art": None, "begruendung": "Anbieter fehlt oder unbekannt"}
            p = self.providers[pname]
            if not p.sdk_installed() or not p.has_credentials():
                fb = (f" Rückfall auf lokale Simulation." if local_ok else " Lokal ebenfalls nicht machbar.")
                return {"ziel": "local_simulation" if local_ok else "blockiert",
                        "art": labels.LOCAL_SIMULATION if local_ok else None, "backend": backend,
                        "begruendung": f"{p.titel}: {'SDK fehlt' if not p.sdk_installed() else 'keine Zugangsdaten'}.{fb}"}
            return {"ziel": pname, "art": None, "geraet": device, "begruendung": f"{p.titel} angefragt"}
        raise ValueError(f"Unbekanntes Ziel {target}")

    # ---------- Aufträge ----------
    def create_job(self, circuit: Circuit, shots: int, requested_by: str, target: str = "auto",
                   provider: str = "", device: str = "") -> QuantumJob:
        if not 1 <= int(shots) <= MAX_SHOTS:
            raise ValueError(f"shots muss zwischen 1 und {MAX_SHOTS} liegen")
        r = self.route(circuit, target, provider, device)
        if r["ziel"] == "blockiert":
            return self.store.new(requested_by=requested_by, target=target, label="", status=BLOCKED,
                                  circuit=circuit.to_dict(), shots=shots, reason=r["begruendung"])
        if r["ziel"] in LOCAL_TARGETS:
            job = self.store.new(requested_by=requested_by, target=r["ziel"], label=r["art"], provider="lokal",
                                 device=r.get("backend") or "", device_kind="SIMULATOR", circuit=circuit.to_dict(),
                                 shots=shots, estimated_cost_eur=0.0, cost_basis="lokal, keine Kosten",
                                 reason=r["begruendung"] if target not in ("auto", "local_simulation") else "")
            return self._run_local(job, circuit, "qiskit-aer-gpu" if r["ziel"] == "local_gpu" else None)
        p = self.providers[r["ziel"]]
        if not device:
            raise ValueError("Für Cloud-Aufträge muss ein Gerät gewählt werden")
        dev = self._device(p, device)
        if target == "cloud_simulation" and dev.kind != "SIMULATOR":
            raise ValueError("cloud_simulation verlangt ein Simulator-Gerät")
        probs = p.validate_circuit(circuit, dev)
        est = p.estimate_cost(circuit, shots, dev)
        job = self.store.new(requested_by=requested_by, target=p.name, label=dev.label, provider=p.name, device=dev.id,
                             device_kind=dev.kind, circuit=circuit.to_dict(), shots=shots,
                             estimated_cost_eur=est.amount, cost_basis=est.basis)
        job.preview = {"anbieter": p.titel, "geraet": dev.name, "art": labels.TITEL[dev.label],
                       "kosten_eur": est.amount, "kosten_basis": est.basis, "preisquelle": est.source,
                       "zusatzkosten": est.extra_costs, "laufzeit": est.runtime_estimate, "datenschutz": PRIVACY,
                       "pruefstand_adapter": p.verification, "testanbieter": p.is_mock}
        if probs:
            job.status, job.reason = BLOCKED, " ".join(probs)
            self.store.put(job)
            return job
        verdict, why = policy.check(self.settings, dev, est, self.store.month_spent_eur())
        if verdict == policy.BLOCKED:
            job.status, job.reason = BLOCKED, why
        elif verdict == policy.NEEDS_APPROVAL:
            job.status, job.reason = PENDING_APPROVAL, why
        else:
            self._submit(job, p, dev, circuit)
        self.store.put(job)
        return job

    def _run_local(self, job: QuantumJob, circuit: Circuit, backend: Optional[str]) -> QuantumJob:
        t0 = time.perf_counter()
        try:
            res = run(circuit, shots=job.shots, seed=None, backend=backend, guard=self.guard, max_seconds=30.0)
            job.status, job.result = DONE, {"counts": res.counts, "backend": res.backend}
        except Exception as e:  # noqa: BLE001
            job.status, job.error = FAILED, f"{type(e).__name__}: {e}"
        job.seconds = round(time.perf_counter() - t0, 4)
        job.finished = time.time()
        self.store.put(job)
        return job

    def _submit(self, job: QuantumJob, p: base.QuantumProvider, dev: base.DeviceInfo, circuit: Circuit):
        try:
            job.provider_job_id = p.submit_job(circuit, job.shots, dev)
            job.status = SUBMITTED
        except Exception as e:  # noqa: BLE001
            from ..security.secrets import redact
            job.status, job.error = FAILED, redact(f"{type(e).__name__}: {str(e)[:200]}")

    def approve(self, job_id: str, max_eur: float, by: str = "Tom (am PC)") -> QuantumJob:
        """Nur über die Befehlszeile am PC. Prüft die Kostenbremse erneut mit aktuellem Stand."""
        job = self._get(job_id)
        if job.status != PENDING_APPROVAL:
            raise ValueError(f"Auftrag {job_id} wartet nicht auf Freigabe (Status {job.status})")
        p = self.providers[job.provider]
        dev = self._device(p, job.device)
        circuit = Circuit.from_dict(job.circuit)
        est = p.estimate_cost(circuit, job.shots, dev)
        verdict, why = policy.check(self.settings, dev, est, self.store.month_spent_eur(), approved_max_eur=max_eur)
        job.approval_id = f"{by} · {time.strftime('%Y-%m-%d %H:%M')} · max {max_eur:.2f} €"
        if verdict != policy.ALLOWED:
            job.status, job.reason = BLOCKED, why
        else:
            job.estimated_cost_eur = est.amount
            self._submit(job, p, dev, circuit)
        self.store.put(job)
        return job

    def _get(self, job_id: str) -> QuantumJob:
        job = self.store.get(job_id)
        if not job:
            raise KeyError(f"Auftrag {job_id} nicht gefunden")
        return job

    def refresh(self, job_id: str) -> QuantumJob:
        job = self._get(job_id)
        if job.status in FINAL or not job.provider_job_id:
            return job
        p = self.providers.get(job.provider)
        if not p:
            return job
        try:
            st = p.get_job_status(job.provider_job_id)
            if st == base.DONE:
                job.result = {"counts": p.get_job_result(job.provider_job_id), "anbieter": p.titel,
                              "testanbieter": p.is_mock}
                job.status, job.finished = DONE, time.time()
            elif st in (base.CANCELLED, base.FAILED):
                job.status = CANCELLED if st == base.CANCELLED else FAILED
            elif st in (base.QUEUED, base.RUNNING):
                job.status = QUEUED if st == base.QUEUED else RUNNING
        except Exception as e:  # noqa: BLE001
            job.error = f"Status nicht abrufbar: {type(e).__name__}"
        self.store.put(job)
        return job

    def cancel(self, job_id: str) -> QuantumJob:
        job = self._get(job_id)
        if job.status in FINAL:
            raise ValueError(f"Auftrag ist bereits abgeschlossen ({job.status})")
        if job.provider_job_id:
            self.providers[job.provider].cancel_job(job.provider_job_id)
        job.status, job.finished = CANCELLED, time.time()
        self.store.put(job)
        return job

    # ---------- Übersicht ----------
    def usage(self) -> Dict:
        s = self.settings
        spent = self.store.month_spent_eur()
        return {"monat_ausgegeben_eur_geschaetzt": spent, "monatsbudget_eur": s.monthly_budget_eur,
                "rest_eur": round(max(0.0, s.monthly_budget_eur - spent), 4), "auftragslimit_eur": s.max_job_cost_eur,
                "hinweis": "Geschätzt aus den Preisen bei Auftragserstellung. Verbindlich ist die Rechnung des Anbieters.",
                "einstellungen": s.public()}

    def metrics(self) -> Dict:
        jobs = self.store.list(1000)
        by_status, by_label = {}, {}
        for j in jobs:
            by_status[j.status] = by_status.get(j.status, 0) + 1
            if j.label:
                by_label[j.label] = by_label.get(j.label, 0) + 1
        done = [j.seconds for j in jobs if j.seconds is not None]
        return {"auftraege": len(jobs), "nach_status": by_status, "nach_art": by_label,
                "lokal_mittel_sekunden": round(sum(done) / len(done), 4) if done else None}
