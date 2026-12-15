# Entscheidungen CentPilot

## Getroffen
| Datum | Entscheidung |
|---|---|
| 30.11.2026 | Erst eigener Beta-Test, später Verkauf. Keine echten Daten im öffentlichen Repo. |
| 01.12.2026 | Name „CentPilot“, Logo A (Münzring + Papierflieger). |
| 02.12.2026 | Neue Funktionen zuerst in `/dev/`. Dev-Updates dürfen nach grüner CI gemergt werden, Live/Beta nur mit Okay. |
| 02.12.2026 | iOS vorerst kostenlos per Apple-ID (Sideload), kein Developer-Konto. |
| 04.12.2026 | Tab-Wischen zwischen Tabs: nein. |
| 06.12.2026 | Tarife Free/Plus/Lifetime vorbereitet, alles aus. Eigener Produkt-Server getrennt vom privaten Sync-Server. |
| 07.12.2026 | Masterprompt: KI arbeitet selbstständig, Grenzen wie oben. Projektdateien in `docs/projekt/`. |
| 07.12.2026 | Proaktive Hinweise freigegeben: Live v0.18.0, Beta 1.12. Merges macht der Eigentümer auf GitHub. |
| 07.12.2026 | „CentPilot AI & Quantum Platform“: volle Plattform gewählt. Umsetzung als lokales Python-Modul `plattform/` in Etappen, App bleibt unverändert, 0 €. |
| 07.12.2026 | Quantum Core Cloud-First: Adapter IBM/Braket/Azure hinter gemeinsamer Schnittstelle, standardmäßig gesperrt (Budget 0 €, Freigabe nur am PC). Plan: `docs/quantum-core/`. |

| 15.12.2026 | „Alles übernehmen“: Vorschläge im Entscheidungspaket (`docs/business-engine/ENTSCHEIDUNGSPAKET.md`) gelten als Richtung. Quantum/Plattform eingefroren. Nichts eingeschaltet, nichts bezahlt, nichts veröffentlicht. |

## Offen (brauchen Freigabe des Eigentümers)
| Thema | Warum | Wann |
|---|---|---|
| Bezahlte Konten (Apple 99 €/Jahr, Google 25 $, Stripe) | Kosten, Verträge | vor Store-Release |
| Bankanbieter für Kunden | laufende Kosten | vor Verkauf mit Bankabruf |
| Sprach-KI mit API-Schlüssel | Kosten pro Abfrage | wenn gewünscht |
| Repo privat oder Lizenzdatei | Code heute öffentlich sichtbar; privat mit Pages kostet Geld | vor Verkauf |
| Bestandsschutz-Modell für Tarife | Geschäftsmodell | vor Release |
| Quanten-Cloud live prüfen (IBM Plan „open“ zuerst) | Konto + Zugangsschlüssel beim Anbieter | wenn gewünscht |
| Server-Sperre und `MP_TOKEN` löschen | Änderung am Produktivserver | wenn alle Geräte aktuell sind |
| Verkaufsgrundlagen (Free/Plus-Grenzen, LICENSE/privat, Marke, Gewerbe, Impressum, Konten einschalten) | Voraussetzung für Verkauf | siehe `docs/business-engine/ENTSCHEIDUNGSPAKET.md` (8 Zeilen, je Ja/Nein) |
