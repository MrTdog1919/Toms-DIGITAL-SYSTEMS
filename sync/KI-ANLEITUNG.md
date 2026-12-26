# KI-Erkennung einrichten (optional)

Die Entwickler-Version erkennt Abos und Fixkosten schon **ohne KI** (kostenlos, auf dem Gerät).
Die KI hilft nur bei unklaren Fällen, und nur wenn du in der App auf **„🤖 Unklare Buchungen von der KI prüfen lassen“** tippst.

Die Supabase-Funktion `ki-erkennung` ist bereits in deinem Projekt „moneypilot-sync“ bereitgestellt.
Ohne API-Schlüssel antwortet sie nur „nicht eingerichtet“ und **kostet nichts**.

Seit v0.45.0 kennt sie zwei Fragen: „Ist das ein Vertrag?“ (KI-Knopf bei Fixkosten & Abos) und „Welche Kategorie passt?“ (Umsätze → Hinweise → „Vorschläge holen“). Die zweite braucht die neue Fassung der Funktion auf dem Server. Bis dahin beantwortet der Server auch „Vorschläge holen“ mit der ersten Frage.

## Einrichten (ca. 10 Minuten)
1. Auf **console.anthropic.com** ein Konto anlegen (eigenes Konto, nicht claude.ai).
2. **Billing**: kleines Guthaben aufladen (Mindestbetrag dort ablesen). Das ist die einzige Ausgabe.
3. **Limits → Spend limit**: Monatslimit auf z. B. **2 $** setzen. Mehr kann dann nie abgebucht werden.
4. **API Keys → Create Key**, Name z. B. „centpilot-ki“. Schlüssel kopieren (beginnt mit `sk-ant-`).
5. **Supabase-Dashboard** → Projekt „moneypilot-sync“ → **Edge Functions → Secrets** → neues Secret:
   - Name: `ANTHROPIC_API_KEY`
   - Wert: der kopierte Schlüssel
6. Fertig. In der Dev-App: Mehr → Fixkosten & Abos → KI-Knopf → „Ja, prüfen“.

**Den Schlüssel nie in den Chat, ins Repo oder in die App eintragen.** Nur in Supabase.

## Kosten
- Modell: Claude Haiku 5.5 (0,10 $ pro 1 Mio. Eingabe-Token, 0,50 $ pro 1 Mio. Ausgabe-Token, Stand 12/2026)
- Eine Prüfung mit ca. 50 Gruppen: rund 3.000 Token rein, 2.000 raus → **ca. 0,1 Cent**
- Schon geprüfte Gruppen („kein Abo“) werden nicht erneut gesendet.

## Datenschutz
- Gesendet: Empfänger, gekürzter Verwendungszweck (Zahlenfolgen wie IBAN oder Kundennummer werden zu `#`), Beträge, Daten.
- Nicht gesendet: Kontostand, IBAN, Notizen, Namen aus deinen Einträgen.
- Nur wer dein Sync-Passwort kennt, kann die Funktion benutzen. Sie speichert nichts.
- Vor einem Verkauf: Anthropic als Auftragsverarbeiter in die Datenschutzerklärung, Einwilligung in der App.

## Abschalten
Secret `ANTHROPIC_API_KEY` in Supabase löschen oder den Schlüssel in der Anthropic-Konsole sperren.
