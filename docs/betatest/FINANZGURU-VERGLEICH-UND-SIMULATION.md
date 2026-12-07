# CentPilot vs. Finanzguru + simulierter Betatest (7.12.2026)

> **Wichtig:** Der Betatest ist eine **Simulation** mit 1.000 künstlichen Personas (Skript `tools/betatest-sim.js`).
> Es haben keine echten Menschen teilgenommen. Die Zahlen zeigen technische Schwachstellen (Import, Kategorien,
> Erkennung, Abstürze), **nicht** echte Zufriedenheit oder Marktchancen. Alle Daten sind fiktiv.

## 1. Finanzguru (öffentliche Quellen, Stand Herbst 2026)
| Bereich | Finanzguru | CentPilot vorher | CentPilot jetzt (/dev/) |
|---|---|---|---|
| Konten verbinden | Viele Banken (PSD2), alle 90 Tage neu freigeben | Nur privat (Enable Banking), sonst CSV | unverändert; CSV-Import jetzt für 7 Bank-Formate |
| Auto-Kategorien | Kernfunktion, teils fehlerhaft | 45 Standard-Regeln | + eingebauter Händler-Katalog (ca. 300 Ketten/Wörter), offline |
| Verträge/Abos erkennen | Ja, Kündigen in der App | Ja (regelbasiert), Kündigen-Assistent | Erkennung verbessert (Miete/Handy wurden übersehen) |
| Vertragswecker (Kündigungsfrist) | Ja | fehlte | **neu**: „Vertrag läuft bis“ + Frist → Erinnerung in „Zu erledigen“ |
| Budgets | nur Plus | Töpfe + Tagesbudget (kostenlos) | unverändert |
| Kontostand-Prognose | nur Plus | Ausblick 30 Tage | unverändert |
| Frei verfügbares Einkommen | nur Plus | fehlte als Zahl | **neu** in Statistik |
| Statistik/Analysen | Plus: erweitert | Monatstabelle | **neu**: Mehr → Statistik (Vergleich bis zum gleichen Tag, Kategorien, Top-Händler, 6 Monate) |
| Export | nur Plus | CSV + Backup (kostenlos) | unverändert |
| Sammlungen (z. B. Reise) | Plus | fehlt | offen (nächster Schritt) |
| Überweisen, Cashback, Versicherungen, Strom-Wechsel | ja (Provisionen) | nein | bewusst nicht (Datenschutz, keine Provisionen) |
| ADHS-Fokus (Ruhig-Modus, Kaufcheck, 24-h-Merkliste) | nein | ja | ja |
| Preis | Gratis + Plus ca. 0,99 €/Woche bzw. 2,99 €/Monat (Preistests) | Beta frei | Beta frei |

Kritik an Finanzguru laut Testberichten: abbrechende Bankverbindungen, viele Funktionen nur im Abo, falsche Kategorien,
Maklermandat beim Versicherungsservice, keine Windows-Version. Quellen: reisetopia.de (Okt. 2026), financer.de, giromatch.com.

## 2. Simulation: Aufbau
- 1.000 Personas, 8 Typen (ADHS impulsiv/vergesslich, Studierende, Familie, Selbstständige, Rente, Minijob/Bürgergeld, Planer).
- Je Persona 1–12 Monate fiktive Umsätze, Fixkosten, Abos, Verträge mit Mindestlaufzeit, Impulskäufe, Umbuchungen.
- Kontoauszug als CSV im Spaltenformat von Sparkasse, ING, DKB, comdirect, N26, Revolut, Volksbank.
- Prüft: Import, Kategorien, Erkennung, Tagesbudget/Ampel, Kaufcheck, Hinweise, Pilot (8 Fragen), Sync-Zusammenführung,
  Vertragswecker, Statistik. Browser-Runde: 40 Personas auf iPhone SE (Seitenfehler, Tastengröße, Kaufcheck, Eintragen).

## 3. Ergebnis Runde 1 (vorher) → Runde 2 (nachher)
| Messwert | vorher | nachher |
|---|---|---|
| Abstürze/Rechenfehler | 0 | 0 |
| Import Revolut | **0 %** | 100 % |
| Import N26 | **0 %** | 100 % |
| Import Volksbank (Summe stimmt) | **0 %** (Ausgaben als Einnahmen!) | 100 % |
| Empfänger comdirect | 0 % | 100 % |
| Ausgaben ohne Kategorie | **54,8 %** | 2,9 % |
| Alltag richtig einsortiert | 39,9 % | 97,5 % * |
| Abo-/Fixkosten-Erkennung, Trefferquote | 40,1 % | 99,7 % |
| Vertragswecker: fällige Fristen erinnert | – | 100 % (32 Fälle) |
| Browser: Seitenfehler / Kaufcheck / Eintragen | – | 0 / 40 von 40 / 40 von 40 |

\* Ehrlich: Die Simulation nutzt ~40 bekannte Ketten, die alle im Katalog stehen. Bei echten Kontoauszügen
mit kleinen Läden wird die Quote niedriger sein. Unbekanntes bleibt „Unkategorisiert“ und lässt sich wie bisher per Regel lernen.

## 4. Offene Punkte aus der Simulation
1. Mehr Hinweise: Ø 1,5 → 3,1 je Persona, „Zu erledigen“ bei ADHS-Typen Ø 1,7 → 2,3 (weil Kategorien/Töpfe jetzt greifen). Vorschlag: höchstens 3 Hinweise gleichzeitig, Rest gesammelt.
2. Ausblick-Grafik: Beschriftungen 11–12 px (unter 13 px).
3. Sammlungen (Buchungen gruppieren, z. B. „Urlaub“) fehlen noch.

## 5. Stetig verbessern
Die Simulation läuft jetzt bei jedem Pull Request in den GitHub-Prüfungen (1.000 Personas Rechenkern + 15 im Browser).
Sie schlägt fehl, wenn etwas abstürzt, ein Bank-Import unter 95 % fällt oder mehr als 10 % der Ausgaben ohne Kategorie bleiben.
Neue Bankformate oder Personas einfach in `tools/betatest-sim.js` ergänzen.
