# Masterprompt 2 – Quantum Core: Fertigstellen und Benutzbar machen

Erstellt von Claude am 7.12.2026 auf Toms Wunsch („erstelle eigenständig neue Masterprompts“).
Status: **Arbeitsauftrag für die Nacht 7./8.12.2026.** Dieses Dokument wird nicht von selbst ausgeführt;
umgesetzt wird nur, was unten als „frei“ markiert ist. Alles andere wartet auf Tom.

## Ziel
Der Quantum Core soll für Tom ohne Fachwissen benutzbar, verständlich dokumentiert und robust sein –
ohne neue Konten, ohne Kosten, ohne Änderungen an Live/Beta.

## Feste Grenzen (unverändert aus der Cloud-First-Direktive)
- Kostenbremse bleibt: Cloud aus, QPU aus, Budget 0 €, Freigabe nur am PC.
- Nur Draft-PRs, nichts mergen, keine Konten, keine Ausgaben, keine Cloud-Aufträge, keine Kundenkommunikation.
- Keine Behauptung eines Quantenvorteils ohne Messung.
- Hinweis aus dem Business-Engine-Audit (PR #58): Dort wird empfohlen, den Quantum-Bereich nach diesem Stand
  einzufrieren und auf Nachfrage/Verkauf zu fokussieren. Darum diese Nacht nur Fertigstellung, keine neuen Großbaustellen.

## Aufgaben
| Nr | Aufgabe | Abnahme | Freigabe |
|---|---|---|---|
| N1 | Nutzer-Anleitung `docs/quantum-core/ANLEITUNG.md`: Starten, Research Lab, Kostenbremse, Gerät koppeln, was „nicht live verifiziert“ heißt | in einfacher Sprache, jeder Befehl getestet | frei |
| N2 | `quantum status` als lesbare Tabelle statt JSON (`--json` für Rohdaten) | Test | frei |
| N3 | Braket-Preise aus einer Datei (`cloud/preise_braket.json`) mit Quelle und Abrufdatum statt im Code | Test; veraltete Preise (>90 Tage) gelten als unbekannt → blockiert | frei |
| N4 | Research Lab: Aufträge nach Kennzeichnung filtern | Browser-Test | frei |
| N5 | Lasttest der Schnittstelle (viele Anfragen, Rate Limit, ein Rechen-Thread) | Test, keine Abstürze | frei |
| N6 | Morgen-Zusammenfassung für Tom mit offenen Entscheidungen | kurze Nachricht | frei |
| T1 | IBM-Konto (Plan „open“) und Live-Prüfung | – | **Tom** |
| T2 | GPU über WSL2 einrichten | – | **Tom** (lohnt sich derzeit kaum) |
| T3 | PR #57 prüfen und mergen | – | **Tom** |
| T4 | Fokus-Entscheidung aus PR #58 (Quantum einfrieren ja/nein) | – | **Tom** |

## Nächster Masterprompt (Vorschlag, nicht gestartet)
Nach Toms Fokus-Entscheidung: entweder „Masterprompt 3 – Quantum live prüfen (IBM open)“ oder
„Quantum eingefroren, nur Pflege“. Claude schlägt keinen weiteren Ausbau vor, solange es keine Nachfrage gibt.
