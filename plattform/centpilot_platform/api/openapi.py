"""OpenAPI-3.1-Beschreibung der lokalen Schnittstelle (Entwickler-API v1). Jede Adresse gibt es auch ohne /v1."""
from __future__ import annotations

from typing import Dict

from .. import __version__

_J = {"content": {"application/json": {"schema": {"type": "object"}}}}
_OK = {"200": {"description": "ok", **_J}}


def _get(summary, tag="System"):
    return {"get": {"summary": summary, "tags": [tag], "responses": _OK}}


def _post(summary, tag, props: Dict):
    return {"post": {"summary": summary, "tags": [tag],
                     "requestBody": {"required": True, "content": {"application/json": {"schema": {"type": "object", "properties": props}}}},
                     "responses": {**_OK, "400": {"description": "ungültige Eingabe"}, "429": {"description": "zu viele Anfragen"}}}}


PATHS = {
    "/api/v1/status": _get("Version, Hardware, Grenzen"),
    "/api/v1/dashboard": _get("Übersicht für das Research Lab"),
    "/api/v1/jobs": _get("Auftragsprotokoll"),
    "/api/v1/usage": _get("Nutzungszähler"),
    "/api/v1/ask": _post("Frage an die KI-Steuerung", "KI", {"text": {"type": "string", "maxLength": 300}}),
    "/api/v1/research": _post("Schaltung aus Vorlage simulieren", "Quantum",
                              {"vorlage": {"enum": ["ghz", "bell", "superposition", "qft"]}, "qubits": {"type": "integer"},
                               "shots": {"type": "integer"}, "rauschen": {"type": "boolean"}}),
    "/api/v1/algo": _post("Algorithmus ausführen", "Quantum", {"name": {"type": "string"}, "n": {"type": "integer"}, "N": {"type": "integer"}}),
    "/api/v1/quantum/health": _get("Zustand und Kostenbremse", "Quantum"),
    "/api/v1/quantum/providers": _get("Cloud-Anbieter mit Prüfstand", "Cloud"),
    "/api/v1/quantum/providers/{p}/status": _get("Status eines Anbieters (?live=1 liest kostenlos die Geräteliste)", "Cloud"),
    "/api/v1/quantum/providers/{p}/devices": _get("Geräte eines Anbieters", "Cloud"),
    "/api/v1/quantum/jobs#get": _get("Quanten-Aufträge", "Cloud"),
    "/api/v1/quantum/jobs#post": _post("Quanten-Auftrag anlegen (lokal sofort, Cloud nur über Kostenbremse)", "Cloud",
                                       {"vorlage": {"type": "string"}, "qubits": {"type": "integer"}, "shots": {"type": "integer"},
                                        "ziel": {"enum": ["auto", "local_simulation", "local_gpu", "ibm", "braket", "azure"]},
                                        "anbieter": {"type": "string"}, "geraet": {"type": "string"}}),
    "/api/v1/quantum/jobs/{id}": _get("Auftrag (aktualisiert den Status beim Anbieter)", "Cloud"),
    "/api/v1/quantum/jobs/{id}/cancel": _post("Auftrag abbrechen", "Cloud", {}),
    "/api/v1/quantum/metrics": _get("Kennzahlen", "Quantum"),
    "/api/v1/quantum/usage": _get("Kosten (geschätzt) und Kostenbremse", "Cloud"),
    "/api/v1/quantum/simulations": _get("Lokale Simulatoren und Vorlagen", "Quantum"),
    "/api/v1/quantum/algorithms": _get("Algorithmen mit Kennzeichnung", "Quantum"),
    "/api/v1/quantum/optimize": _post("Optimierungsdienst (aufgabe=abo): klassisch vs. QAOA vs. quanteninspiriert", "Optimierung",
                                      {"aufgabe": {"enum": ["abo"]}, "budget": {"type": "number"},
                                       "abos": {"type": "array", "maxItems": 8, "items": {"type": "object", "properties": {
                                           "name": {"type": "string"}, "preis": {"type": "number"}, "nutzen": {"type": "number"}}}}}),
}


def spec() -> Dict:
    paths: Dict[str, Dict] = {}
    for k, v in PATHS.items():
        paths.setdefault(k.split("#")[0], {}).update(v)
    return {"openapi": "3.1.0",
            "info": {"title": "CentPilot Plattform – lokale Entwickler-API", "version": __version__,
                     "description": "Läuft nur auf dem eigenen PC (127.0.0.1) oder im Heimnetz mit TLS und Geräte-Schlüssel. "
                                    "Kostenpflichtige Cloud-Aufträge sind standardmäßig gesperrt; Freigaben gibt es nur am PC."},
            "servers": [{"url": "http://127.0.0.1:8765"}],
            "components": {"securitySchemes": {"geraeteSchluessel": {"type": "http", "scheme": "bearer"}}},
            "paths": paths}
