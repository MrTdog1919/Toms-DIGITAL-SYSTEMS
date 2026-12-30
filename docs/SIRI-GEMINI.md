# CentPilot per Siri oder Gemini steuern

Die KI-Zentrale lässt sich über einen Link mit Frage öffnen. Sie fragt dann sofort die KI.
Ändern, Löschen oder Eintragen passiert weiterhin erst, wenn du in der App „Übernehmen“ bzw. „Löschen“ tippst.

Link: `https://mrtdog1919.github.io/Toms-DIGITAL-SYSTEMS/#ki?frage=DEIN%20TEXT`

## iPhone: Siri-Kurzbefehl (ca. 2 Minuten)
1. App **Kurzbefehle** öffnen → **+**.
2. Aktion **„Nach Eingabe fragen“** (Text) hinzufügen. Frage: „Was soll CentPilot tun?“
3. Aktion **„URL codieren“** hinzufügen (Eingabe: „Bereitgestellte Eingabe“).
4. Aktion **„Text“**: `https://mrtdog1919.github.io/Toms-DIGITAL-SYSTEMS/#ki?frage=` und dahinter die Variable „URL-codierter Text“.
5. Aktion **„URLs öffnen“** (Eingabe: der Text).
6. Kurzbefehl **„CentPilot“** nennen. Sagen: „Hey Siri, CentPilot“ → Frage sprechen, z. B. „Lösch meinen Friseurtermin am Freitag“.

Tipp: CentPilot als Web-App auf dem Homebildschirm öffnet den Link im Browser. Sync-Passwort muss dort eingerichtet sein.

## Android: Gemini / Google Assistant
- Gemini kann keine fremden Web-Apps direkt steuern. Möglich ist ein **Lesezeichen/Startbildschirm-Link** mit fester Frage (z. B. `#ki?frage=Was%20steht%20heute%20an%3F`).
- Mit der kostenlosen App **„Tasker“** oder **Routinen** lässt sich „Text sprechen → Link öffnen“ wie oben bauen.

## Später (nicht gebaut)
Direkt eintragen, ohne die App zu öffnen, braucht einen eigenen Server-Zugang mit eigenem Schlüssel für Siri/Gemini und eine Bestätigung per Mitteilung. Das wäre ein eigener Schritt mit Toms Freigabe.

## Einkauf per Siri/Apple Watch ohne CentPilot zu oeffnen

Der gemeinsame Datenspeicher ist die schon in CentPilot ausgewaehlte Home-Assistant-To-do-Liste. Wenn diese Liste von Alexa stammt, bleiben Siri-Eintraege auch dort sichtbar. CentPilot liest sie beim Oeffnen, bei Rueckkehr in die App und alle 15 Sekunden, solange die Liste sichtbar und erreichbar ist. Keine neue Kopie der Liste, keine Tokens in Links.

1. Home Assistant Companion auf dem iPhone anmelden. In CentPilot unter **Mehr > Einkaufsliste > Siri & Apple Watch** die Einrichtung oeffnen; dort wird die ausgewaehlte Entitaets-ID angezeigt.
2. **Kurzbefehl erstellen** oeffnet Apples Editor. In Kurzbefehle **Nach Eingabe fragen** (Text) und ein **Woerterbuch** mit `entity_id` (die angezeigte Listen-ID) und `item` (die Eingabevariable) erstellen. In Home Assistant **Perform action / Aktion ausfuehren** auf dem privaten Server mit `todo.add_item` und dem Woerterbuch als JSON-Aktionsdaten einrichten.
3. Den Kurzbefehl **Einkauf ergänzen** nennen, auf der Watch anzeigen, sofern kompatibel, und Siri bitten: "Einkauf ergänzen"; danach den Artikel diktieren. Auf dem echten iPhone und der Uhr einmal ausprobieren. Es wird kein Kurzbefehl still installiert.

Fuer Smart Home denselben Companion-Weg mit **Control light**, **Control switch** bzw. **Activate scene** verwenden. Ein expliziter Name wie "Wohnzimmerlicht an" verhindert Verwechslungen. Keine Kamera, keine neue oeffentliche Freigabe und kein universeller Schreibschluessel sind erforderlich. CentPilots optionaler Geraeteschutz und Apples Autorisierungen sind getrennt.

Die iCloud-Synchronisation von kompatiblen Kurzbefehlen erfolgt durch Apple; sie ist nicht die Daten-Synchronisation der HA-Liste. Die PWA kann keine nativen App Intents registrieren oder eine signierte Kurzbefehldatei erzeugen. Das Erstellen-Oeffnen und der simulierte Datenaustausch sind testbar; die echte Watch-Anmeldung und die Siri-Erkennung nur auf dem Geraet. Apple Reminders Sync in der HA-App ist eine optionale LABS-Alternative, nicht die bevorzugte Verbindung: iOS-Hintergrundsync ist nicht garantiert und bidirektionales Loeschen kann auch auf der anderen Liste wirken.

Quellen:
- https://companion.home-assistant.io/docs/integrations/siri-shortcuts/
- https://www.home-assistant.io/integrations/todo/
- https://support.apple.com/de-de/guide/shortcuts/apda283236d7/ios
- https://support.apple.com/de-de/guide/watch/-apd99050d435/watchos
- https://support.apple.com/de-de/guide/shortcuts/-apdb3a4240b0/ios
- https://companion.home-assistant.io/docs/integrations/ios-reminders-sync/

## Alexa und kurze Siri-Namen

**Historischer Stand vor 0.46.31 (nicht mehr in CentPilot verfügbar):** In CentPilot → Mehr → Smart Home: Echo finden, auswählen, Echtsteuerung ausdrücklich freigeben. Die vier fest vorgegebenen Fernseher-Aktionen werden über Alexa Devices gesendet; sie bestätigen keinen tatsächlichen TV-Zustand. Direkte Lampenaktionen verwenden weiterhin Home Assistants gemeldete Zustände. Für Siri/Watch dieselben ausgewählten Geräte und dieselbe `todo.`-Liste verwenden. Ein gemeinsamer Einstieg: https://mrtdog1919.github.io/Toms-DIGITAL-SYSTEMS/#mehr/smarthome?voice=1 . Die App zeigt passende Daten für Apples Kurzbefehle. Es gibt keine automatische Installation und keine neuen iCloud-Importlinks; die echte Watch-Kompatibilität muss geprüft werden.

Referenz für Alexa-Aktionen: https://www.home-assistant.io/actions/alexa_devices.send_text_command/ . Die Echo-Suche liest das Geräteverzeichnis ausschließlich auf dem bereits verbundenen privaten Server und hält nur passende Echo-Namen/IDs in dieser Sitzung. Sie kann bei fehlender Berechtigung oder nicht unterstützter Modellkennung scheitern; dann bleibt die direkte Gerätesteuerung verfügbar. Keine anderen Anmeldungen notwendig.
