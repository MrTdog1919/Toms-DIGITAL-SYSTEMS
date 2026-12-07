"""Kostenbremse – wird serverseitig vor JEDEM Cloud-Auftrag geprüft (auch nach einer Freigabe erneut).

Reihenfolge: Cloud aus? → QPU aus? → Kosten unbekannt? → über Auftragslimit? → über Monatsbudget? → Freigabe nötig?
Ergebnis: ("blockiert", Grund) | ("freigabe_noetig", Grund) | ("erlaubt", "")
"""
from __future__ import annotations

from typing import Optional, Tuple

from .base import CostEstimate, DeviceInfo
from .settings import QuantumSettings

BLOCKED, NEEDS_APPROVAL, ALLOWED = "blockiert", "freigabe_noetig", "erlaubt"


def check(settings: QuantumSettings, device: DeviceInfo, est: CostEstimate, month_spent_eur: float,
          approved_max_eur: Optional[float] = None) -> Tuple[str, str]:
    if not settings.cloud_enabled:
        return BLOCKED, "Cloud ist ausgeschaltet (QUANTUM_CLOUD_ENABLED=false)."
    if device.kind == "QPU" and not settings.qpu_enabled:
        return BLOCKED, "Echte Quantenhardware ist gesperrt (QUANTUM_QPU_ENABLED=false)."
    if est.amount is None or est.currency != "EUR":
        return BLOCKED, f"Kosten unbekannt – Berechnung blockiert ({est.basis})."
    if est.amount > settings.max_job_cost_eur:
        return BLOCKED, f"Geschätzt {est.amount:.2f} € > Auftragslimit {settings.max_job_cost_eur:.2f} € (QUANTUM_MAX_JOB_COST)."
    if month_spent_eur + est.amount > settings.monthly_budget_eur:
        return BLOCKED, (f"Monatsbudget reicht nicht: bisher {month_spent_eur:.2f} € + {est.amount:.2f} € > "
                         f"{settings.monthly_budget_eur:.2f} € (QUANTUM_MONTHLY_BUDGET).")
    if settings.require_approval:
        if approved_max_eur is None:
            return NEEDS_APPROVAL, "Freigabe durch Tom nötig (QUANTUM_REQUIRE_APPROVAL=true)."
        if est.amount > approved_max_eur:
            return BLOCKED, f"Kosten {est.amount:.2f} € liegen über der Freigabe ({approved_max_eur:.2f} €)."
    return ALLOWED, ""
