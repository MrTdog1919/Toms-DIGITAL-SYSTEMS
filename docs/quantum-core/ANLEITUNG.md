# Quantum Core – Anleitung für Tom

Einfach erklärt. Alles läuft auf deinem PC und kostet nichts. Befehle im Ordner `plattform` eingeben
(oder über das Startmenü `CentPilot-Quantum.bat`).

## 1. Starten
1. Startmenü öffnen → **U** (Update), damit du den neuesten Stand hast.
2. **serve** wählen (oder `plattform.bat serve`). Das Fenster offen lassen.
3. In der Entwickler-App auf demselben PC: **Mehr → Research Lab**.

## 2. Was du im Research Lab siehst
- **Frage an die KI-Steuerung**: z. B. „Schuldenplan mit 50 € extra“ (rechnet mit Beispieldaten).
- **Quantenschaltung**: Vorlage wählen, „Rechnen“. Das ist eine **Simulation** auf deinem PC, kein echter Quantencomputer.
- **Quanten-Cloud**: Kostenbremse, Anbieter, Aufträge. Jeder Auftrag ist gekennzeichnet:
  - Lokale Simulation · Lokal, klassisch · Quanteninspiriert · Cloud-Simulation · **Echte Quantenhardware**
  - „Echte Quantenhardware“ steht nur da, wenn wirklich auf einem echten Quantencomputer gerechnet wurde.

## 3. Kostenbremse – warum nichts Geld kosten kann
Standard: Cloud **aus**, echte Hardware **aus**, Budget **0 €**, Freigabe nötig. Unbekannte Kosten → blockiert.
Die App kann daran nichts ändern. Anzeigen am PC:
```
python -m centpilot_platform quantum status
python -m centpilot_platform quantum auftraege
```

## 4. „Implementiert, nicht live verifiziert“ – was heißt das?
Die Anbindungen an IBM, Amazon und Microsoft sind gebaut und gegen deren offizielle Programmpakete geprüft,
aber **noch nie mit einem echten Konto** benutzt. Erst nach einer Live-Prüfung (mit deinem Konto und deiner
Freigabe) heißt es „live verifiziert“.

## 5. Später: IBM kostenlos ausprobieren (nur wenn du willst)
1. Auf quantum.cloud.ibm.com ein kostenloses Konto anlegen (Plan „Open“).
2. Schlüssel sicher speichern: `python -m centpilot_platform schluessel IBM_QUANTUM_TOKEN`
3. `pip install qiskit-ibm-runtime keyring`
4. Prüfen (kostenlos, liest nur die Geräteliste): `python -m centpilot_platform quantum status --live`
5. Für echte Aufträge muss Claude zusätzlich die Einstellungen vorbereiten – und du gibst jeden Auftrag einzeln frei:
   `python -m centpilot_platform quantum freigeben <Auftrags-ID>` (zeigt Kosten, Gerät, Datenschutz; du tippst „ja“).

## 6. Handy oder zweiter PC (optional)
- Schlüssel erstellen: `python -m centpilot_platform geraet neu "Handy" steuerung` – wird nur einmal angezeigt.
- Sperren: `python -m centpilot_platform geraet sperren <ID>` · Liste: `geraet liste`
- Zweiter PC als Rechenhilfe: `python -m centpilot_platform node --server http://127.0.0.1:8765 --schluessel cp_…`
- Heimnetz nur mit Zertifikat (`serve --netz … --cert … --key …`). Das richtet Claude mit dir ein, wenn du es brauchst.

## 7. Wenn etwas nicht geht
- „Plattform nicht erreichbar“ → `serve` läuft nicht. Starten, Fenster offen lassen, „Erneut prüfen“.
- „Plattform ist älter als v0.5.0“ → im Startmenü **U** (Update).
- Beschädigte Dateien werden nicht gelöscht, sondern als `*.defekt-….json` im Ordner `~/.centpilot/plattform` beiseitegelegt.
