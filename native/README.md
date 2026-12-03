# CentPilot als App (Android und iOS)

Hülle mit [Capacitor](https://capacitorjs.com) (MIT-Lizenz) um die **Entwickler-Version** `dev/`.
Gleiche Regeln wie `dev/`: eigener Speicher `centpilot.dev.v1`, liest deine echten Daten per Sync-Passwort,
schreibt nichts zurück, Bank verbinden/trennen gesperrt. Kein Schlüssel und kein Token im Repo.

## Bauen (in der Cloud, kostenlos)
GitHub Actions → **Apps bauen** → *Run workflow*. Ergebnis unter „Artifacts“:
- `CentPilot-Dev-Android` → `CentPilot-Dev.apk` (mit Debug-Schlüssel signiert, direkt installierbar)
- `CentPilot-Dev-iOS-unsigniert` → `CentPilot-Dev-unsigniert.ipa` (muss vor dem Installieren signiert werden)

Lokal: `node tools/build-dev.mjs && node tools/build-native.mjs`, dann in `native/`: `npm install`, `npx cap add android` bzw. `npx cap add ios --packagemanager SPM`.

## Android installieren
1. Artifact-ZIP auf dem Handy öffnen, `CentPilot-Dev.apk` antippen.
2. „Installation aus unbekannten Quellen“ für den Browser/Dateimanager einmal erlauben.
3. App „CP Dev“ öffnen → „Schon auf anderem Gerät“ → Sync-Passwort.

## iOS
Apple erlaubt Installation nur mit Signatur:
- **Kostenlos:** unsignierte IPA mit einem Sideload-Programm am PC und kostenloser Apple-ID signieren. Läuft 7 Tage, dann neu signieren.
- **Apple Developer Program (99 €/Jahr):** TestFlight, 90 Tage pro Build, später App Store.
- **Ohne App:** wie bisher Safari → „Zum Home-Bildschirm“.

## Startbildschirm-Widget (Android)
Quelle: `native/android-widget/` (Java + Ressourcen), eingebaut per `node tools/add-android-widget.mjs` nach `npx cap add android`.
- Zeigt Tagesbudget („Pro Tag bis Monatsende“), Ampel, Rest und „Stand: heute 16:20“. Antippen öffnet die App.
- Daten: die App gibt bei jedem Anzeigen nur diese Anzeige-Texte an das Widget (`CentPilotWidget.update`). Keine Umsätze, kein Sync-Passwort, kein eigener Netzabruf. Darum zeigt das Widget den Stand vom letzten Öffnen der App.
- Einstellungen → „Widget: Beträge verbergen“ zeigt nur die Ampel.
- Hinzufügen: lange auf den Startbildschirm drücken → Widgets → „CP Dev“ → „CentPilot Tagesbudget“.
- iPhone-Widget (WidgetKit) kommt später (Tom-Entscheidung 3.12.2026).

## Bekannte Grenzen (Stand 0.1)
- Backup-Download (JSON) speichert in der App evtl. keine Datei. Backup weiter über die Web-Version.
- Kein Bank verbinden (wie in `dev/`). Bankumsätze kommen über den Sync.
