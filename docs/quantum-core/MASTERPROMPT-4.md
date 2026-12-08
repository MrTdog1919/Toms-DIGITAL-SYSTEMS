# Masterprompt 4 – Quantum Core ausbauen: Entwickler-API und Optimierungsdienst

Erstellt von Claude am 8.12.2026, 6:05 Uhr, nach Toms Entscheidung „Weiter ausbauen“.
Bezug: Business-Masterprompt Abschnitt 11 (Quantum als Geschäftsbereich: Optimierungsdienste, Entwickler-API) –
hier nur die technische Grundlage, **keine** Vermarktung, keine Preise, keine Kunden.

## Grenzen
Kostenbremse bleibt. Keine Konten, Ausgaben, Cloud-Aufträge, Kundenkommunikation. Live/Beta unverändert.
Merge nur Dev/Plattform bei grünen Prüfungen. Keine Behauptung eines Quantenvorteils.

## Aufgaben
| Nr | Aufgabe | Abnahme | Status |
|---|---|---|---|
| C1 | Entwickler-API v1: alle Endpunkte zusätzlich unter `/api/v1/…`, Beschreibung `GET /api/v1/openapi.json` (OpenAPI 3.1) | Test: jede beschriebene Adresse existiert | ✓ |
| C2 | Optimierungsdienst „Abo-Auswahl“ (`POST /api/v1/quantum/optimize`): klassisch exakt vs. QAOA (Simulation) vs. Quanten-Annealing (simuliert), gekennzeichnet, Empfehlung | Test: Referenz ist nie schlechter, Budget eingehalten, ungültige Eingaben 400 | ✓ |
| C3 | Research Lab: Abo-Auswahl mit fiktiven Beispiel-Abos und Budget-Feld | Browser-Test + echte Plattform | ✓ |

## Ehrliches Ergebnis (Beispiel, Budget 30 €)
Klassisch exakt: Nutzen 21 in 0,4 ms. QAOA (Simulation, 10 Qubits): Nutzen 17 in ~2 s. Quanten-Annealing (simuliert): Nutzen 9.
→ Empfehlung bleibt klassisch. Der Dienst ist als Vergleichs- und Lernwerkzeug nützlich, nicht als Beschleuniger.

## Vorschlag Masterprompt 5 (nicht gestartet)
- Weitere Aufgaben für den Optimierungsdienst mit echtem Nutzen in CentPilot: Sparziel-Aufteilung, Zahlungstermine verteilen.
- Optional: Abo-Auswahl im Pilot der Entwickler-App mit den eigenen Abos – nur lokal, braucht Toms Okay (Finanzdaten).
