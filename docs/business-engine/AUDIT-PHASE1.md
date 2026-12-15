# CentPilot Business Engine – Phase 1: Audit

Stand: 7.12.2026 · Status: **Entwurf** (nichts davon ist freigegeben oder live)

Grundregel dieses Audits: Es zählen nur echte, nachprüfbare Zahlen. Wo es keine Daten gibt, steht „keine Daten“. Nichts ist simuliert oder geschätzt, außer es ist ausdrücklich so markiert.

---

## 1. Kurzfazit

- **Das Produkt ist weit, das Geschäft steht bei null.** Umsatz 0 €, zahlende Kunden 0, gemessene aktive Fremdnutzer: keine Daten.
- **Verkaufen ist heute technisch nicht möglich.** Es fehlen Benutzerkonten, ein Zahlungsweg und die rechtlichen Grundlagen (Anbieterangaben, Gewerbe, Markenprüfung).
- **Es gibt keine Messung.** Weder Besuche noch Nutzung noch Feedback werden erfasst. Die meisten Fragen des Masterprompts (Abschnitt 4) lassen sich deshalb heute nicht beantworten.
- **Zu viele parallele Baustellen** (Live, Dev, Beta, Android/iOS, Python-Plattform, Quantum Cloud) für 5–7 Stunden pro Woche. Der größte Hebel ist nicht neuer Code, sondern Nachfrage zu prüfen.

## 2. Business Health Check (die 10 Fragen aus dem Masterprompt)

| # | Frage | Antwort heute | Quelle |
|---|---|---|---|
| 1 | Umsatz aktuell | **0 €** | kein Zahlungsweg eingerichtet (`docs/projekt/MONETIZATION.md`) |
| 2 | Zahlende Kunden | **0** | wie oben |
| 3 | Welche Produkte werden genutzt | Nur durch den Eigentümer belegt. Fremdnutzung: **keine Daten** | Beta hat kein Tracking, Feedback-Adresse leer (`config.js` der Beta) |
| 4 | Größter Kundennutzen | **Keine Kundendaten.** Annahme: Tagesbudget + Kaufcheck + Ruhig-Modus (ADHS-Fokus). Ungeprüft | Produktbestand |
| 5 | Kosten | Laufend **0 €** bekannt (GitHub Pages, 2× Supabase Free). Private Bankanbindung des Eigentümers nicht eingerechnet | Projektstand |
| 6 | Wo verlieren wir Interessenten | **Keine Daten** – es gibt noch keinen Trichter | – |
| 7 | Welche Werbung funktioniert | **Keine** Werbung gelaufen | Marketingplan Woche 2 offen |
| 8 | Interessanteste Möglichkeit | Verkauf an Erwachsene mit ADHS als Einzelkauf/Abo (siehe 4.) – Nachfrage **unbewiesen** | Marktanalyse 30.11. |
| 9 | Höchster wirtschaftlicher Nutzen | Erste echte Testpersonen + Feedback, dann Konten + Zahlung | dieses Audit |
| 10 | Was als Nächstes | Top-5 unten, Maßnahme 1 zuerst | dieses Audit |

Hinweis zu Frage 3: GitHub zeigt für das Beta-Repo 2 Aufrufe in 14 Tagen. Das sind Aufrufe der **Code-Seite**, nicht der App. Es ist keine Nutzungszahl.

## 3. Technischer Audit

### Stärken
- Breiter, getesteter Funktionsumfang (Tagesbudget, Ampel, Kaufcheck, Fixkosten/Abos mit Erkennung, CSV-Import mehrerer Banken, Ausblick, Hinweise, Pilot offline, Sync mit Ende-zu-Ende-Verschlüsselung).
- Prüfungen: CI-Workflow „Prüfungen“ in beiden Repos, täglicher Tagescheck Dev + Beta, ca. 24 Testdateien.
- Monetarisierung vorbereitet: Lizenz-Kern Free/Plus/Lifetime, Flags aus, Produkt-Server `license` + `stripe-webhook` bereitgestellt, Preise im Schema (2,99 € / 24,99 € / 49,99 €).
- Datenschutzfreundlich: kein Tracking, Daten lokal, Bank nur privat.

### Schwächen und Risiken
| Befund | Folge | Schwere |
|---|---|---|
| Keine Benutzerkonten | Lizenz kann keinem Kunden zugeordnet werden → kein Verkauf möglich | hoch |
| Kein Zahlungsweg (Stripe/Apple/Google nicht eingerichtet) | kein Umsatz möglich | hoch |
| Keine Messung (Besuche, Starts, Feedback) | Business Engine hätte keine Datengrundlage | hoch |
| Öffentliches Repo **ohne LICENSE** | Code ist sichtbar; Kopierschutz/Verkaufsrechte unklar | mittel |
| Live hinkt Dev hinterher (Dev-Patches 30, 80, 90, 95 nur in /dev/) | Testpersonen sehen nicht den besten Stand | mittel |
| Viele parallele Zweige (Live, Dev, Beta, Native, Plattform, Quantum) | Wartungslast > 5–7 h/Woche | mittel |
| Offene PRs: #56 (Live v0.19.0), #57 (Quantum Cloud) | Stau vor der Freigabe | niedrig |
| Echte Sprach-KI und Bankabruf für Kunden kosten pro Nutzung | nur mit Umsatz tragbar | später |

### Quantum / Plattform – ehrliche Einordnung
Der eigene Bericht zeigt: klassische Verfahren sind gleich gut und 100–1000× schneller. Für Kunden einer Haushalts-App erzeugt Quantum heute **keinen messbaren Nutzen und keinen Umsatz**. Empfehlung: einfrieren (Bestand bleibt, keine Erweiterung), bis es zahlende Kunden gibt.

## 4. Wirtschaftlicher Audit

| Punkt | Stand |
|---|---|
| Umsatz / MRR / ARR | 0 € |
| Zahlende / aktive Fremdnutzer | 0 / keine Daten |
| Laufende Fixkosten | 0 € bekannt |
| Startbudget | max. 50 € (nur mit Freigabe des Eigentümers) |
| Einmalkosten vor Verkauf (bekannt) | Apple-Entwicklerkonto 99 €/Jahr, Google Play 25 $ einmalig, Gewerbeanmeldung (Gebühr je nach Gemeinde), Markenprüfung/-anmeldung, ggf. Rechtstexte – **nicht freigegeben** |
| Günstigster Weg zum ersten Euro | Web-Verkauf per Stripe (keine Grundgebühr, Gebühr je Zahlung) – erst nach Konten, Gewerbe und Anbieterangaben |
| Break-even-Beispiel (Rechnung, keine Prognose) | 50 € Budget ÷ 2,99 € ≈ 17 Monatsabos (vor Gebühren und Steuer). finAPI-Bankabruf lohnt laut Analyse vom 30.11. erst ab ca. 20–25 Abo-Kunden |
| Umsatzziel 500–2.000 €/Monat | entspricht ca. 170–670 Plus-Abos à 2,99 € (vor Abzügen). Zielgröße, keine Prognose |

Wichtigster wirtschaftlicher Befund aus der Monetarisierungs-Phase: **Fast alle geplanten Plus-Funktionen sind heute gratis.** Ohne Entscheidung zur Abgrenzung Free/Plus gibt es keinen Kaufgrund.

## 5. Bewertung der Business-Engine-Idee

Die 16 Module des Masterprompts brauchen echte Daten (Nutzung, Feedback, Zahlungen). Die gibt es noch nicht. Würden sie jetzt gebaut, würden sie nur Simulationen auswerten – das verbietet der Masterprompt selbst.

Empfehlung: Die Business Engine startet **schlank, ohne neue Infrastruktur**:
- „Autonomous CEO“ = der vorhandene wöchentliche **Produkt-Coach** (Do 18:35) bekommt den Health Check aus Abschnitt 2 als festen Bericht.
- Quellen nur aus dem Bestand: GitHub (Versionen, CI), Feedback-Eingang, später `centpilot-prod` (Lizenzen, Stripe).
- Weitere Module erst, wenn es die Daten dafür gibt.

## 6. Top-5-Maßnahmen

Sortiert nach wirtschaftlichem Nutzen ÷ Aufwand. Kosten jeweils 0 €, außer angegeben.

| # | Maßnahme | Warum | Wer / Freigabe | Messgröße |
|---|---|---|---|---|
| 1 | **Nachfrage prüfen:** Feedback-Adresse in der Beta eintragen, 5–10 Bekannte aus der Zielgruppe einladen (persönlich, keine Massen-Mail) | Ohne echte Rückmeldung ist jede weitere Entwicklung geraten | Eigentümer: Adresse wählen, Einladungen selbst senden | Anzahl Rückmeldungen, Antworten auf „Preis“ und „Mit echten Daten nutzen“ |
| 2 | **Messung ohne Tracking:** freiwillige, anonyme Feedback-Übermittlung (statt nur Mail) in das bestehende Projekt `centpilot-prod`, Datenschutztext angepasst | Gibt der Business Engine erstmals echte Daten | KI baut Entwurf; Datenschutztext + Livegang nur mit Freigabe | Feedbacks pro Woche |
| 3 | **Benutzerkonten („Profil“) in /dev/** mit Supabase Auth im bestehenden `centpilot-prod` (keine Parallel-Infrastruktur) | Pflicht-Voraussetzung für jeden Verkauf | KI baut als Draft-PR | Anmeldung + Lizenzabruf im Test grün |
| 4 | **Verkaufs-Grundlagen als Entscheidungspaket:** Free/Plus-Abgrenzung, Markenprüfung „CentPilot“ (DPMA-Recherche kostenlos), LICENSE oder privates Repo, Gewerbe, Anbieterangaben | Rechtlich und wirtschaftlich Voraussetzung | KI bereitet vor; Eigentümer entscheidet | Entscheidungen dokumentiert in `docs/projekt/DECISIONS.md` |
| 5 | **Fokus:** Quantum/Plattform einfrieren, fertige Dev-Funktionen gebündelt nach Live/Beta bringen, Business Health Check in den Produkt-Coach | Weniger Wartung, Testpersonen sehen den besten Stand | Eigentümer entscheidet Fokus; Livegang nur mit Freigabe | offene PRs, Abstand Dev ↔ Live |

## 7. Was nicht getan wurde (Regeln eingehalten)
- Keine Ausgaben, keine Konten angelegt, keine Preisänderung.
- Keine Kundenkommunikation, keine E-Mails, keine Werbung.
- Nichts gemergt, nichts live gestellt.
- Keine erfundenen Marktgrößen, Wettbewerbsdaten oder Nutzerzahlen.

## 8. Stand der Top-5 (15.12.2026)
| # | Maßnahme | Stand |
|---|---|---|
| 1 | Nachfrage prüfen | Wartet auf Tom. Beta bleibt ohne öffentliche Adresse (Tom 7.12.). Dev-Seite „Mehr → Rückmeldung“ hat „Text kopieren“, damit Testpersonen selbst an Tom schicken |
| 2 | Anonymes Feedback | **Gebaut, aus:** `billing/feedback.js`, Server-Entwurf `sync/billing/feedback/`, Tabelle `feedback` (`sync/billing/schema.sql`), Test `tests/feedback-test.js`. Nicht bereitgestellt |
| 3 | Benutzerkonten | **Gebaut, aus**, jetzt mit „Konto löschen“ (DSGVO), Server-Route `license/delete`. Datenschutztext fehlt noch |
| 4 | Entscheidungspaket | **Fertig als Vorschlag:** `docs/business-engine/ENTSCHEIDUNGSPAKET.md`, wartet auf Toms Antworten |
| 5 | Fokus + Health Check | **Health Check gebaut:** `node tools/health-check.mjs` (nur echte Quellen, sonst „keine Daten“). Fokus „Quantum einfrieren“ ist Entscheidung Nr. 8 im Paket |
