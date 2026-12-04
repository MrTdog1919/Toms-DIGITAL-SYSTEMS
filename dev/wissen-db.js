/* CentPilot – Wissensdatenbank für „Pilot“ (offline, ohne Server, ohne KI).
   Kurze, allgemeine Infos. Keine Rechts-, Steuer- oder Anlageberatung.
   Format je Artikel: id, thema, titel, kurz (ein Satz), text (max. ~600 Zeichen), stichwoerter, fragen, links (ziel = Seite der App).
   Diese Datei ist eine Startversion mit Beispielartikeln; der vollständige Inhalt folgt. */
(typeof window !== 'undefined' ? window : globalThis).CP_WISSEN = { v: 1, stand: '2026-12-04', artikel: [
  { id: 'abo-kuendigen', thema: 'Abos & Verträge', titel: 'Abos kündigen', kurz: 'Online abgeschlossene Verträge kannst du über einen Kündigen-Knopf auf der Website des Anbieters beenden.',
    text: 'Seit Juli 2022 muss jeder Anbieter mit Online-Vertrag einen gut sichtbaren Knopf „Verträge hier kündigen“ haben. Eine Kündigung per E-Mail ist meist auch gültig. Wichtig: Bestätigung aufheben. In CentPilot: Mehr → Fixkosten & Abos → Abo antippen → „Kündigen …“. Die App schreibt den Text, dein Mail-Programm verschickt ihn. Das ist kein Rechtsrat.',
    stichwoerter: ['kündigen', 'kündigung', 'abo', 'vertrag', 'kündigungsfrist', 'streaming', 'netflix', 'abonnement'],
    fragen: ['Wie kündige ich ein Abo?', 'Wie kündige ich einen Vertrag?', 'Wie werde ich ein Abo los?'],
    links: [{ label: 'Fixkosten & Abos', ziel: '#mehr/recurring' }] },
  { id: 'budget-tagesbudget', thema: 'Budget', titel: 'Tagesbudget verstehen', kurz: 'Das Tagesbudget ist das Geld, das du bis Monatsende pro Tag frei ausgeben kannst.',
    text: 'CentPilot nimmt deinen Kontostand, zieht alle noch offenen Fixkosten, Abos und Raten des Monats ab und teilt den Rest durch die Tage bis Monatsende. Eine Zahl reicht: Bleibst du heute darunter, ist morgen etwas mehr da. Gibst du mehr aus, wird es morgen weniger. Kein Grund zur Panik, einfach morgen neu schauen.',
    stichwoerter: ['budget', 'tagesbudget', 'pro tag', 'rest', 'monatsende', 'ausgeben', 'ampel'],
    fragen: ['Was bedeutet die Zahl auf Heute?', 'Wie wird das Tagesbudget berechnet?'],
    links: [{ label: 'Heute', ziel: '#heute' }, { label: 'Ausblick 30 Tage', ziel: '#ausblick' }] },
  { id: 'sparen-24h', thema: 'Sparen', titel: '24-Stunden-Regel gegen Impulskäufe', kurz: 'Bei Wünschen über ca. 30 € erst eine Nacht drüber schlafen, dann entscheiden.',
    text: 'Impulskäufe fühlen sich im Moment dringend an. Ein Tag Pause nimmt den Druck. Leg den Wunsch auf die Merkliste und entscheide morgen. Willst du es dann noch, ist es meist ein echter Wunsch. Der Kaufcheck auf „Heute“ sagt dir sofort: Ja, Knapp oder Nein.',
    stichwoerter: ['impuls', 'impulskauf', 'sparen', 'kaufen', 'merkliste', 'wunsch', 'kaufcheck', 'adhs'],
    fragen: ['Wie vermeide ich Impulskäufe?', 'Wie kann ich weniger spontan kaufen?'],
    links: [{ label: 'Kaufcheck auf Heute', ziel: '#heute' }] },
  { id: 'schulden-hilfe', thema: 'Schulden', titel: 'Hilfe bei Schulden', kurz: 'Schuldnerberatungen von Städten, Wohlfahrtsverbänden und Verbraucherzentralen helfen meist kostenlos.',
    text: 'Wenn Raten nicht mehr passen: früh reden, nicht abwarten. Öffentlich geförderte Schuldnerberatungen (z. B. bei Caritas, Diakonie, AWO, Stadt oder Verbraucherzentrale) sind meist kostenlos und vertraulich. Vorsicht bei Firmen, die gegen Gebühr „schnelle Entschuldung“ versprechen. In CentPilot siehst du unter Schulden Restschuld und Raten auf einen Blick.',
    stichwoerter: ['schulden', 'schuldnerberatung', 'inkasso', 'mahnung', 'raten', 'kredit', 'beratung', 'pfändung'],
    fragen: ['Wo bekomme ich Hilfe bei Schulden?', 'Was tun bei Inkasso?'],
    links: [{ label: 'Schulden', ziel: '#mehr/debts' }] },
  { id: 'app-backup', thema: 'App-Hilfe', titel: 'Daten sichern (Backup)', kurz: 'Unter Mehr → Daten → „Backup speichern“ sicherst du alles in eine Datei.',
    text: 'Deine Daten liegen auf deinem Gerät. Speichere einmal im Monat ein Backup, z. B. in iCloud Drive. Notizen aus Pilot sicherst du extra auf der Pilot-Seite („Notizen exportieren“). Ein Backup lädst du unter Mehr → Daten → „Backup laden“ wieder.',
    stichwoerter: ['backup', 'sichern', 'datensicherung', 'export', 'daten', 'wiederherstellen'],
    fragen: ['Wie sichere ich meine Daten?', 'Wie mache ich ein Backup?'],
    links: [{ label: 'Daten & Backup', ziel: '#mehr/daten' }] },
] };
