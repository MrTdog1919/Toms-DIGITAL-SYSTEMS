# Quantum Core – Umsetzungsplan (Cloud-First)

Stand: 7.12.2026 · Regeln: nichts Kostenpflichtiges ohne Toms ausdrückliche Freigabe, keine Zugangsdaten im Repo,
nur Draft-PRs, Live/Beta der App bleiben unberührt. Rollen: Claude = Architektur/Prüfung, Codex = Umsetzung in eigenen
Zweigen (in dieser Umgebung nicht verfügbar – Aufgaben unten sind so geschnitten, dass Codex sie übernehmen kann).

| Phase | Inhalt | Status | Freigabe nötig |
|---|---|---|---|
| 1 | Bestandsaufnahme + Plan (`PROJECT_AUDIT.md`, dieses Dokument) | ✓ erledigt | – |
| 2 | Gemeinsame Anbieter-Schnittstelle, Kennzeichnung, Auftragsmodell, Kostenbremse | ✓ erledigt (Draft-PR) | – |
| 3 | IBM-Adapter (`qiskit-ibm-runtime`) | ✓ implementiert, offline geprüft, **nicht live verifiziert** | Tom: IBM-Konto + Schlüssel |
| 4 | Amazon-Braket-Adapter | ✓ implementiert, offline geprüft, **nicht live verifiziert** | Tom: AWS-Konto, IAM nur Braket |
| 5 | Azure-Quantum-Adapter | ✓ implementiert, Namen geprüft, **nicht live verifiziert** | Tom: Azure-Workspace |
| 6 | Endpunkte `/api/quantum/*`, Freigabe nur am PC | ✓ erledigt | – |
| 7 | Live-Verifikation, nur kostenlose Wege: IBM Plan „open“ (Geräteliste, dann 1 kleiner Auftrag), Braket nur Geräteliste | offen | **ja**, je Anbieter |
| 8 | Quantum Control Center im Research Lab: Anbieter-Status, Kostenbremse, Auftragsliste mit Kennzeichnung, Abbrechen (Dev-Patch 85) | ✓ erledigt | – |
| 9 | Mobile Steuerung: Aufträge anlegen/ansehen/abbrechen über Geräte-Schlüssel (Rolle steuerung); Freigabe weiterhin nur am PC, später optional mit zweitem Faktor | teilweise (Schnittstelle da) | – |
| 10 | GPU-Simulation: Backend `qiskit-aer-gpu` eingebaut, wird nur genutzt, wenn Aer eine GPU meldet. Unter Windows nur über WSL2 + CUDA 12 möglich (offizielle GPU-Pakete nur Linux). Erwarteter Gewinn mit 6 GB Grafikspeicher: ca. +2 Qubits (28 statt ~26), Tempo ungemessen | teilweise | – (Einrichtung auf dem PC) |
| 10b | Entwickler-API v1 (OpenAPI) + Optimierungsdienst Abo-Auswahl (Masterprompt 4) | ✓ erledigt | – |
| 11 | Monetarisierung: Tarif-Grenzen (Entwurf in `security/usage.py`) an Produkt-Lizenzen anbinden | offen, erst zum Release | **ja** (Preise) |
| 12 | Härtung: ungültige Längen abgewiesen, beschädigte Dateien werden beiseitegelegt (nie gelöscht), Geheimnisse in Fehlermeldungen geschwärzt; offen: Lasttests, Nutzer-Doku | teilweise | – |

## Nächster Schritt (genau einer)
**Phase 7, IBM:** Tom legt ein kostenloses IBM-Quantum-Konto an, speichert den Schlüssel mit
`python -m centpilot_platform schluessel IBM_QUANTUM_TOKEN` (Schlüsselbund, nicht im Projekt) und trägt in
`quantum/settings.json` `{"providers": {"ibm": {"plan": "open", "instance": "<CRN>"}}}` ein.
Dann `quantum status --live` (liest nur die Geräteliste, kostenlos). Erst danach – mit Toms Freigabe – ein Auftrag
mit 100 Shots auf echter Hardware, gekennzeichnet `REAL_QUANTUM_HARDWARE`.

## Codex-taugliche Aufgaben (klein, testbar)
1. Research Lab: Tab „Cloud“ mit `/api/quantum/providers`, `/usage`, `/jobs` (nur Anzeige) + Browser-Test.
2. `quantum status --live` Ausgabe als Tabelle statt JSON.
3. Braket: Preis-Tabelle aus Datei statt Code (mit Quelle + Datum), Test.
4. Auftragsliste: Filter nach Kennzeichnung, Test.

## Feste Regeln für jede Phase
- Standard bleibt: Cloud aus, QPU aus, Budget 0 €, Freigabe nötig, unbekannte Kosten blockiert.
- Ein Ergebnis ohne echte Hardware wird nie als `REAL_QUANTUM_HARDWARE` ausgegeben.
- Keine Behauptung eines Quantenvorteils ohne Messung; Benchmarks vergleichen immer mit klassisch.
