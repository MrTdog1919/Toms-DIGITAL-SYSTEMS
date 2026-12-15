"""Pflicht-Kennzeichnung jeder Berechnung. Ein Ergebnis trägt immer genau eine dieser Arten.
REAL_QUANTUM_HARDWARE darf nur ein echter Anbieter-Adapter für ein Gerät vom Typ QPU setzen – nie ein Test-/Mock-Anbieter."""
from __future__ import annotations

LOCAL_CLASSICAL = "LOCAL_CLASSICAL"
LOCAL_SIMULATION = "LOCAL_SIMULATION"
CLOUD_SIMULATION = "CLOUD_SIMULATION"
REAL_QUANTUM_HARDWARE = "REAL_QUANTUM_HARDWARE"
QUANTUM_INSPIRED = "QUANTUM_INSPIRED"

ALL = (LOCAL_CLASSICAL, LOCAL_SIMULATION, CLOUD_SIMULATION, REAL_QUANTUM_HARDWARE, QUANTUM_INSPIRED)

TITEL = {
    LOCAL_CLASSICAL: "Lokal, klassisch berechnet",
    LOCAL_SIMULATION: "Lokale Quantensimulation (kein echter Quantencomputer)",
    CLOUD_SIMULATION: "Quantensimulation in der Cloud (kein echter Quantencomputer)",
    REAL_QUANTUM_HARDWARE: "Echte Quantenhardware",
    QUANTUM_INSPIRED: "Quanteninspiriert (klassischer Algorithmus)",
}

# Zuordnung der bisherigen deutschen Arten aus algorithms/ und intelligence/
FROM_ART = {"klassisch": LOCAL_CLASSICAL, "quantensimulation": LOCAL_SIMULATION,
            "quanteninspiriert": QUANTUM_INSPIRED, "quantenhardware": REAL_QUANTUM_HARDWARE}
