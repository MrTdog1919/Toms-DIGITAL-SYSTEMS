# Monetarisierung CentPilot

Stand: 7.12.2026 · **Status: vorbereitet, ausgeschaltet.** Ausführlich: [../MONETARISIERUNG.md](../MONETARISIERUNG.md)

## Tarife (geplant, Preise nur mit Freigabe ändern)
| Tarif | Preis | Inhalt |
|---|---|---|
| Free | 0 € | Grundfunktionen |
| Plus | 2,99 €/Monat oder 24,99 €/Jahr | Analysen, Prognosen, unbegrenzte Budgets, Premium |
| Lifetime | 49,99 € einmalig | Plus dauerhaft |

## Stand
| Baustein | Stand |
|---|---|
| Flags | `MONETIZATION_ENABLED=false`, `PREMIUM_ENABLED=false`, `BETA_MODE=true` |
| Lizenz-Kern, Tests | fertig (`billing/`, `tests/billing-test.js`) |
| Dev „Mein Tarif“ | zeigt „Beta – alles frei“, Kaufknöpfe aus |
| Produkt-Server | Schema + Funktionen bereitgestellt, nicht in Benutzung |
| Benutzerkonten | **fehlen** (Voraussetzung) |
| Stripe / Apple / Google | nicht eingerichtet (Konten und Kosten nötig) |

## Wichtiger Befund
Fast alle geplanten Plus-Funktionen sind heute schon kostenlos. Vorschlag: Bestandsnutzer behalten alles (Lifetime manuell), neue Nutzer Free mit Grenzen. Entscheidung erst vor Release.

## Kennzahlen (wenn es zahlende Nutzer gibt)
Aktive Nutzer, Zahlende, Conversion, MRR, ARR, Churn, ARPU, Kosten je Nutzer. Heute: 0 zahlende Nutzer, keine Einnahmen.
Umsatz ≠ Gewinn: Plattformgebühren (15–30 %), Umsatzsteuer, Server, Bankanbieter, Rückerstattungen abziehen. Keine Garantie für Einnahmen.
