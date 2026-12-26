# KI-Chat einrichten

Der KI-Chat nutzt Claude über die Supabase-Funktion `ki-chat` (im selben Projekt wie `ki-erkennung`). Der Schlüssel liegt nur dort als Secret.
Ohne Schlüssel antwortet die Funktion nur „nicht eingerichtet“ und kostet nichts.

## Einrichten
Am Windows-PC: `tools/ki-einrichten.bat` doppelklicken. Sie öffnet die vier nötigen Seiten und zeigt die Schritte.
1. Claude Console: Guthaben aufladen (mindestens 5 USD), Ausgabenlimit setzen (z. B. 2 USD).
2. Supabase → SQL Editor: Inhalt von `sync/ki-chat/schema.sql` einfügen und ausführen (einmalig, legt nur `cp2_ki_usage` an).
3. Supabase → Edge Functions → Secrets: `ANTHROPIC_API_KEY` eintragen (gleicher Schlüssel wie bei `ki-erkennung`).
4. Funktion `ki-chat` bereitstellen (macht Claude auf Zuruf, oder `supabase functions deploy ki-chat`).

## Bereitstellen: Reihenfolge (Stand 11.12.2026)
Stand 11.12.2026: Schritte 1–2 hat Tom erledigt, Schritte 3–4 hat Claude mit Toms OK ausgeführt (Tabelle `cp2_ki_usage` angelegt, `ki-chat` bereitgestellt, Version 2 mit Werkzeugen). Offen: Schritt 5.

Werkzeuge (Version 2): Die KI kann Aufgabe, Termin (auch Google Kalender), Ziel, Ausgabe/Einnahme und Seite öffnen nur **vorschlagen** (`actions` in der Antwort). Die App führt erst nach „Übernehmen“ aus, Ausgaben erst nach Prüfen und Speichern. Bezahlen, Überweisen, Löschen gibt es nicht.

| # | Wer | Was | Prüfen |
|---|-----|-----|--------|
| 1 | Tom | Claude Console: Guthaben (mind. 5 $), Ausgabenlimit (z. B. 2 $), API-Schlüssel anlegen | Limit steht in der Console |
| 2 | Tom | Supabase → Edge Functions → Secrets: `ANTHROPIC_API_KEY` (falls für `ki-erkennung` schon gesetzt: nichts tun). Optional `KI_LIMIT_USD` | Secret steht in der Liste |
| 3 | Tom oder Claude nach OK | SQL Editor: `sync/ki-chat/schema.sql` ausführen. Legt nur `cp2_ki_usage` und zwei Funktionen `cp2_ki_get/add` an, ändert nichts Bestehendes | Tabelle `cp2_ki_usage` ist leer da |
| 4 | Tom oder Claude nach OK | Funktion bereitstellen (Ordner `sync/ki-chat/` mit `index.ts` + `logic.mjs`): `supabase functions deploy ki-chat --project-ref hcmuusxtdonazyrupgui --no-verify-jwt`. JWT-Prüfung aus wie bei `mp-sync`/`ki-erkennung`, weil die App kein Supabase-Token schickt; geschützt ist sie über das Sync-Passwort | Dev-App → Tab „KI“ (Mitte) zeigt „Diesen Monat 0,00 $ von 1,10 $“ |
| 5 | Tom | Eine Testfrage in der Dev-App stellen | Antwort kommt, Console zeigt Kosten im Cent-Bereich |

Ohne Schritt 2 antwortet die Funktion „nicht eingerichtet“ und kostet nichts. Ohne Schritt 3 bleibt die KI aus („Budget kann nicht geprüft werden“).

## In der App (nur Dev, Dev-Patch 97)
- Mehr → „KI-Chat (Test)“. Prüft beim Öffnen den Server (`{check: true}`), zeigt Budget, sperrt Senden, solange nichts eingerichtet ist.
- Verlauf nur im Speicher der Seite, weg beim Neuladen. Nichts im Gerätespeicher, nichts im Sync.
- Finanz-Überblick (frei verfügbar, pro Tag, Tage bis Monatsende) nur mit Haken, Standard aus. Nie Umsätze oder Kontonummern.
- Achtung: Was jemand selbst in die Frage tippt (z. B. eine IBAN), geht so an die KI. Maskiert wird nur der Überblick.
- Test ohne Server: `node tests/ki-chat-ui-test.js http://localhost:8000/dev/` (Server nachgebildet).

## Budget
- Modell: Claude Haiku 5.5 (0,10 $ Eingabe, 0,50 $ Ausgabe je Million Tokens, Stand 12/2026, offizielle Preisseite).
- Monatslimit in der Funktion: Standard 1,10 $ (≈ 1 € Testbudget), änderbar über Secret `KI_LIMIT_USD`.
- Erreicht der Monat das Limit, ruft die Funktion die KI nicht mehr auf (Antwort 402). Das Ausgabenlimit in der Claude Console bleibt die zweite, unabhängige Sperre.
- Geschätzt: ca. 0,0004 $ pro Nachricht (Annahme 1.500 Tokens rein, 400 raus, nicht gemessen). Teuerster Fall laut Grenzen: 0,00155 $ (8.000 Tokens rein, 1.500 raus), also mindestens rund 700 Antworten pro 1,10 $.
- Haiku 5.5 denkt standardmäßig mit; die Funktion setzt `effort: "low"` und `max_tokens: 1500`, damit Denken und Kosten klein bleiben.

## Datenschutz
- Gesendet wird nur: der Chatverlauf (letzte 20 Nachrichten, je max. 2.000 Zeichen) und ein kurzer Kontext, den die App freigibt (max. 2.000 Zeichen, Zahlenfolgen wie IBAN maskiert).
- Gespeichert wird nichts vom Chat. Die Tabelle `cp2_ki_usage` enthält nur die Summe je Monat.
- Nur wer das Sync-Passwort kennt, kann die Funktion nutzen.
- Vor einer Nutzung durch andere: Anthropic als Auftragsverarbeiter in die Datenschutzerklärung, Einwilligung in der App.

## Abschalten
Secret `ANTHROPIC_API_KEY` löschen oder den Schlüssel in der Claude Console sperren.

## Baukasten (seit 12.12.2026, Dev-Patch 99e)
- Eigener KI-Arbeitsbereich (seit v0.44.0 nicht mehr im Menü, erreichbar über Mehr → Daten) mit Threads, Anweisungen je Thread, Kontext-Schaltern und Anhängen. Masterprompt: docs/baukasten/MASTERPROMPT.md.
- Die App schickt `modus: "baukasten"`. Der Server nutzt dann den Baukasten-System-Prompt (`BAUKASTEN_SYSTEM` in logic.mjs) und größere Grenzen: 40 Nachrichten, je 6.000 Zeichen, Kontext 24.000 Zeichen, Antwort bis 3.000 Tokens. Teuerster Fall ca. 0,5 Cent je Antwort (Haiku 5.5). Gleiches Monatsbudget wie der KI-Tab.
- Threads liegen nur auf dem Gerät (`<KEY>.baukasten`), nicht im Sync.

## Live-Antworten (seit 12.12.2026, ki-chat v11)
- Mit `stream: true` antwortet die Funktion als `application/x-ndjson`: je Zeile `{t:"d", x:"Text"}`, am Ende `{t:"end", …}` (wie die normale Antwort) oder `{t:"err", error}`.
- Bricht die App ab („Stopp“), wird der KI-Aufruf beendet und vorsichtig mit dem höchstmöglichen Preis verbucht (Budget bleibt sicher).
- Ohne `stream` bleibt alles wie bisher. Ältere App-Versionen merken keinen Unterschied.
