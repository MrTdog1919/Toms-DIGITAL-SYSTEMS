# CentPilot per Siri oder Gemini steuern

Die KI-Zentrale lässt sich über einen Link mit Frage öffnen. Sie fragt dann sofort die KI.
Ändern, Löschen oder Eintragen passiert weiterhin erst, wenn du in der App „Übernehmen“ bzw. „Löschen“ tippst.

Link: `https://mrtdog1919.github.io/Toms-DIGITAL-SYSTEMS/dev/#ki?frage=DEIN%20TEXT`

## iPhone: Siri-Kurzbefehl (ca. 2 Minuten)
1. App **Kurzbefehle** öffnen → **+**.
2. Aktion **„Nach Eingabe fragen“** (Text) hinzufügen. Frage: „Was soll CentPilot tun?“
3. Aktion **„URL codieren“** hinzufügen (Eingabe: „Bereitgestellte Eingabe“).
4. Aktion **„Text“**: `https://mrtdog1919.github.io/Toms-DIGITAL-SYSTEMS/dev/#ki?frage=` und dahinter die Variable „URL-codierter Text“.
5. Aktion **„URLs öffnen“** (Eingabe: der Text).
6. Kurzbefehl **„CentPilot“** nennen. Sagen: „Hey Siri, CentPilot“ → Frage sprechen, z. B. „Lösch meinen Friseurtermin am Freitag“.

Tipp: CentPilot als Web-App auf dem Homebildschirm öffnet den Link im Browser. Sync-Passwort muss dort eingerichtet sein.

## Android: Gemini / Google Assistant
- Gemini kann keine fremden Web-Apps direkt steuern. Möglich ist ein **Lesezeichen/Startbildschirm-Link** mit fester Frage (z. B. `#ki?frage=Was%20steht%20heute%20an%3F`).
- Mit der kostenlosen App **„Tasker“** oder **Routinen** lässt sich „Text sprechen → Link öffnen“ wie oben bauen.

## Später (nicht gebaut)
Direkt eintragen, ohne die App zu öffnen, braucht einen eigenen Server-Zugang mit eigenem Schlüssel für Siri/Gemini und eine Bestätigung per Mitteilung. Das wäre ein eigener Schritt mit Toms Freigabe.
