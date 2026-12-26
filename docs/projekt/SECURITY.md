# Sicherheit CentPilot

Stand: 7.12.2026, Abschnitt „Datenflüsse“: 26.12.2026 (v0.39.1, aus dem Code gelesen)

## Umgesetzt
- Daten liegen auf dem Gerät. Sync-Stand Ende-zu-Ende verschlüsselt (AES-GCM, PBKDF2 600.000), Stufe 2.
- Stufe 2b: Server kennt nur einen abgeleiteten Anmelde-Code, nicht das Sync-Passwort (aktiv, geprüft 7.12.).
- Vergleich der Anmeldung in konstanter Zeit. RLS sperrt alle Tabellen für direkte Zugriffe.
- Dev-Version und Apps schreiben nie zurück.
- Beta: Content-Security-Policy ohne Verbindungen nach außen, Datenschutz-Scan in CI.
- Tagescheck: Suche nach Schlüsseln, Tokens und echten IBANs im Repo.
- Secrets nur im Supabase-Dashboard bzw. GitHub-Secrets, nie im Repo.

## Datenflüsse der Haupt-App
„Eigener Server“ heißt: Supabase-Projekt `moneypilot-sync` (Frankfurt), nur mit Sync-Passwort. Ohne Sync-Passwort entfallen alle Zeilen, in denen er vorkommt. Alle KI-Funktionen laufen über ihn. Planen hat ein eigenes Sync-Passwort und einen zweiten Server.

| Ziel | Was geht raus | Wann | Aus |
|---|---|---|---|
| GitHub Pages | Abruf der App-Dateien (GitHub sieht die IP-Adresse) | beim Öffnen | nicht möglich |
| Eigener Server: Gerätesync | Stand der App, vorher auf dem Gerät verschlüsselt | bei Änderungen, dazu regelmäßige Nachfrage, solange die App offen ist | Sync-Passwort entfernen |
| Enable Banking (über den eigenen Server) | Abruf von Umsätzen und Kontoständen, nur lesend. Die Umsätze liegen auf dem eigenen Server **nicht** Ende-zu-Ende-verschlüsselt (`mp_bank_tx`) | Umsätze 2× täglich und auf Tipp, Kontostände auch von selbst, wenn sie bei offener App veraltet sind | Bank trennen |
| Google Kalender (über den eigenen Server) | Neue, geänderte und gelöschte Termine, gelesen werden Termine | lesen beim Öffnen, beim Zurückkehren und bei KI-Fragen, schreiben nur nach Bestätigung | Verbindungen → Trennen |
| Gmail (über den eigenen Server) | Label und „aus dem Posteingang nehmen“. Gelesen werden Kopfzeilen, bei „Termine in Mails finden“ auch Betreff und kurzer Auszug | nur auf Tipp | Verbindungen → Trennen |
| Google Tasks, Google Drive (über den eigenen Server) | Einkaufsliste, Kündigungsfristen, verschlüsselte Sicherung, Umsätze als Google Tabelle (unverschlüsselt) | nur auf Tipp | Verbindungen → Trennen |
| Anthropic: KI-Chat | Chattext, Name des Assistenten, eigenes KI-Profil, Gemerktes, bei Essensfragen Koch-Vorlieben. Mit „Überblick“ (Haken ist anfangs an) zusätzlich: frei verfügbar, Summen je Kategorie, größte Händler, Fixkosten, Aufgaben, Ziele, Termine auch aus Google, Nutzung der App, nach „Postfach auswerten“ auch Zahl der Mails und Namen der häufigsten Absender | bei jeder Frage | Haken „Überblick“ entfernen, KI im Profil ausschalten |
| Anthropic: Baukasten | Verlauf, Anweisungen und Anhänge des Threads (Text, auch CSV). „Mein Tag“ (Aufgaben, Termine) ist anfangs an, Geld und Wetter sind anfangs aus | bei jeder Frage im Baukasten | „Kontext“ im Thread, der Haken „Überblick“ wirkt hier nicht |
| Anthropic: unklare Buchungen | Empfänger, gekürzter Verwendungszweck, Beträge, Daten von bis zu 60 Gruppen, lange Nummern unkenntlich | nur auf Tipp mit Rückfrage | nicht antippen |
| Anthropic: Vertrag lesen | Foto (verkleinert), PDF oder Text des Vertrags, nicht geschwärzt | nur auf Tipp | nicht antippen |
| Anthropic: Termine in Mails | Absendername, Betreff und kurzer Auszug von höchstens 15 Mails, dazu der ganze „Überblick“ | nur auf Tipp mit Haken | Haken entfernen |
| DuckDuckGo | Webadresse bekannter Firmen für das Logo (z. B. netflix.com) | wenn so eine Buchung zu sehen ist, danach aus dem Gerätespeicher | Einstellungen → Firmenlogos |
| Open-Meteo | Ort auf etwa 1 km gerundet, bei der Ortssuche der Suchtext | wenn ein Ort gewählt ist | Verbindungen → Aus |
| VBB (`v6.vbb.transport.rest`) | Haltestelle, bei der Suche der Suchtext | wenn eingeschaltet | Verbindungen → Aus |
| Tankerkönig | Standort auf etwa 1 km gerundet, eigener Schlüssel | nur auf Tipp | nicht antippen |
| Frankfurter | gewählte Währung | nur auf Tipp | nicht antippen |
| Apple oder Google (Spracherkennung) | gesprochener Ton, verarbeitet vom Browser bzw. Gerät, nicht von CentPilot | bei Mikrofon oder „Hey CentPilot“ | Mikrofon nicht nutzen |
| Anbieter des Browsers (Vorlesen) | vorgelesener Text | nur, wenn eine Stimme „über das Internet“ gewählt ist, voreingestellt ist möglichst eine Stimme vom Gerät | Stimme vom Gerät wählen |
| Eigener Server für Planen (`centpilot-prod`, Frankfurt) | Planer-Einträge, vorher auf dem Gerät verschlüsselt | nur wenn der Planer-Sync eingerichtet ist | Planen → Optionen → Abmelden |

Links wie WhatsApp, Karten, PayPal.Me und Musik öffnen erst auf Tipp, siehe [DIENSTE.md](DIENSTE.md). Konto, Lizenz und Feedback-Senden sind eingebaut, aber aus (kein Server eingetragen).
**Freunde-Beta:** Feedback geht an Toms Server, der Bankabruf an den eigenen Server der Testperson. **Öffentliche Beta:** keine Verbindung nach außen (Content-Security-Policy).

### Lücken in den Hinweistexten der App
Geprüft am 26.12.2026 im Code und an der Online-App mit erfundenen Daten. Noch nicht behoben.
1. **Absender:** Nach „Postfach auswerten“ gehen die Namen der häufigsten Absender mit jeder KI-Frage an Anthropic, solange „Überblick“ an ist (bis zu fünf, dazu bis zu drei Newsletter aus den Aufräum-Vorschlägen). Der Hinweis im KI-Bereich nennt das nicht (`pfKontext`).
2. **Ausgabentag:** Der Wochentag mit den höchsten Ausgaben geht mit „Überblick“ auch dann mit, wenn „Muster an die KI mitschicken“ aus ist (`kiMuster`).
3. **Termine in Mails:** Der Tipp schaltet „Überblick“ ein, auch wenn er aus war, und er bleibt bis zum Neuladen an (`pfTermine`). Der Hinweis nennt nur Betreff und Auszug.
4. **Voreinstellung:** Der Einwilligungstext sagt „wenn du ‚Überblick‘ einschaltest“ (`profil.js`), der Haken ist aber anfangs an.

## Offen
| Punkt | Risiko | Wer |
|---|---|---|
| `MP_REQUIRE_SEALED=1` setzen | mittel: Klartext wird sonst noch angenommen | Eigentümer (Dashboard) |
| `MP_TOKEN` löschen, wenn alle Geräte neu sind | gering | Eigentümer |
| `pg_net` aus Schema `public` verschieben (Supabase-Warnung) | gering | KI vorbereiten, Okay nötig |
| `cron_key`-Vergleich in konstanter Zeit | sehr gering | KI (Server-Code, Bereitstellung mit Okay) |
| Bankumsätze nur kurz auf dem Server (`MP_TX_RETENTION_DAYS`) | mittel | Eigentümer |
| Firmenlogos: Rechte prüfen vor Verkauf | rechtlich | Eigentümer |
| Fehlerüberwachung fehlt | Betrieb | KI (lokal, ohne Fremddienst) |

## Regeln
Keine Umgehung von Zugriffsschutz. Keine Daten an Dritte ohne Zustimmung. Neue Datenflüsse immer abschaltbar und unter Mehr → Daten erklärt.
