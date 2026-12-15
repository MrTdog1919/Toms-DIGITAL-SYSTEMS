# CentPilot AI & Quantum Platform – lokales Rechenmodul

Teil der CentPilot-Codebasis, **kein eigenes Produkt**. Die App (PWA, `app.js`/`core.js`) bleibt unverändert.
Dieses Modul läuft lokal auf dem Entwicklungsrechner (Windows 11, CPU als Standard). 0 €: nur freie Pakete, keine Cloud.

## Stand: Etappe 1–4 – Quantum Core, Optimierer, KI-Steuerung, Research Lab (v0.4.0)

| Baustein | Datei | Inhalt |
|---|---|---|
| Gatter | `quantum/gates.py` | X, Y, Z, H, S, S†, T, T†, RX, RY, RZ, Phase P(φ), CNOT, CZ, SWAP, Toffoli |
| Schaltungen | `quantum/circuit.py` | Aufbau, Prüfung, Tiefe, Clifford-Erkennung, JSON-Format `centpilot.circuit.v1` |
| Zustandsvektor | `quantum/statevector.py` | eigener Simulator (NumPy), Superposition, Verschränkung, Messung, Sampling, Rauschen per Trajektorien |
| Dichtematrix | `quantum/density.py` | exaktes Rauschen für kleine Systeme (bis 12 Qubits) |
| Stabilizer | `quantum/stabilizer.py` | Clifford-Schaltungen mit sehr vielen Qubits (z. B. GHZ mit 60) |
| Rauschen | `quantum/noise.py` | Depolarisierung (p1, p2) und Auslesefehler |
| Backends | `quantum/backends.py` | eine Schnittstelle für eigene Simulatoren, **Qiskit Aer** (Referenz) und **Qulacs**; automatische Auswahl mit Begründung |
| Optimierer | `optimization/` | gemeinsame QUBO-Form, Beispiele MaxCut, Auswahl unter Budget (z. B. Abos), Zahlenaufteilung |
| Klassisch | `optimization/classical.py` | vollständige Suche (bis 22 Variablen), Simulated Annealing, lokale Suche – immer zuerst gerechnet |
| Quanten | `optimization/quantum.py` | QAOA (p Schichten) und VQE (RY+CNOT-Ansatz), Parameter per Nelder-Mead, Ergebnis per Sampling |
| Pipeline | `optimization/pipeline.py` | 9 Schritte: beschreiben, klassisch, Eignung, Schaltung, Simulation, Auswertung, Laufzeit, Qualität, Bericht |
| KI-Steuerung | `intelligence/orchestrator.py` | Main Orchestrator: deutsche Sätze verstehen (regelbasiert, offline), Prioritäten-Warteschlange, Budgets, Fehler auffangen, Protokoll |
| Agenten | `intelligence/agents.py` | Finance Agent, Quantum Research Agent, Quantum Optimizer, Classical Optimizer, Quality Agent |
| Finanzen | `intelligence/finance.py` | Analyse (Monate, Kategorien, Muster), Tilgungsplan Schneeball/Lawine, Was-wäre-wenn, Abo-Auswahl |
| Schaltungs-Optimierung | `intelligence/circuit_opt.py` | inverse Paare kürzen, Rotationen zusammenfassen – Wirkung bleibt gleich |
| Lokale Schnittstelle | `api/server.py` | nur 127.0.0.1:8765, Host- und Herkunftsprüfung, eine Aufgabe nach der anderen, feste Grenzen, keine Finanzdaten |
| Research Lab | `tools/dev-patches/80-research-lab.patch` | Entwickler-App: Mehr → Research Lab (Fragen, Schaltungen rechnen, Backends vergleichen) |
| Hardware | `infrastructure/resources.py` | CPU/Generation, RAM, CPU-Last, GPU-Erkennung; Speicherbedarf **vor** jeder Simulation prüfen; Zeitbudget |

Qubit-Reihenfolge wie Qiskit: Qubit 0 ist das rechte Bit im Ergebnis (`"001"` = Qubit 0 ist 1).

**GPU (z. B. GTX 1060/1080):** wird nur erkannt. Aktiv erst nach `gpu-test` mit Ergebnis „ok“. Keine CUDA-Pflicht.
**Überlastschutz:** Eine Simulation darf höchstens 50 % des freien RAM nutzen. Bei 10 GB frei: Zustandsvektor bis 26 Qubits, Dichtematrix bis 12.

## Einrichten unter Windows (einmalig, kostenlos)
1. Python 3.11 oder neuer von python.org installieren (Haken bei „Add python.exe to PATH“).
2. Im Ordner `plattform` **`einrichten.bat` doppelklicken.** Das Skript findet Python, legt `.venv` an,
   installiert numpy + psutil (nur in `.venv`), zeigt `info` und lässt die Tests laufen. Kein „activate“ nötig,
   keine Systemeinstellung wird geändert.
3. Danach starten mit `plattform.bat info`, `plattform.bat demo` oder `plattform.bat optimize-demo`.
4. Optional für Vergleiche: `.venv\Scripts\python.exe -m pip install qiskit qiskit-aer qulacs`

Häufige Stolpersteine:
- **ZIP doppelt entpackt:** Der richtige Ordner ist der, in dem `einrichten.bat` und `centpilot_platform` liegen.
- **PowerShell meldet „Ausführung von Skripts ist deaktiviert“** bei `activate`: Das Skript umgeht das, ohne die Richtlinie zu ändern.
- **`python` öffnet den Microsoft Store:** Dann `py` verwenden (macht `einrichten.bat` automatisch).

## Benutzen
Unter Windows statt `python -m centpilot_platform` einfach `plattform.bat` schreiben, z. B. `plattform.bat ask "Schuldenplan mit 50 € extra"`.
```
python -m centpilot_platform info        # Hardware, Grenzen, Backends
python -m centpilot_platform demo        # Bell + GHZ mit und ohne Rauschen
python -m centpilot_platform run beispiel.json --shots 2000 --p2 0.02
python -m centpilot_platform gpu-test    # meldet nur, aktiviert nichts
python -m centpilot_platform serve       # Research Lab: dann in der Dev-App Mehr → Research Lab öffnen
python -m centpilot_platform optimize-demo   # Optimierungsbericht klassisch vs. QAOA/VQE
python -m centpilot_platform ask "Schuldenplan mit 50 € extra"
python -m centpilot_platform ask "Analysiere meine Ausgaben" --daten mein-backup.json
python -m centpilot_platform ask "GHZ-Schaltung mit 5 Qubits mit Rauschen"
```

In Python:
```python
from centpilot_platform.quantum import Circuit, NoiseModel, run
c = Circuit(3).h(0).cx(0, 1).cx(1, 2)
r = run(c, shots=1000, seed=1, noise=NoiseModel(p1=0.01, p2=0.03))
print(r.backend, r.reason, r.counts)
```

## Tests
```
python -m unittest discover -s tests -t . -v
```
64 Tests. Quantum Core: Gatter unitär, Konventionen, Verschränkung, Toffoli-Wahrheitstabelle, Statistik, Zeitbudget,
Dichtematrix = Zustandsvektor ohne Rauschen, Trajektorien = Dichtematrix mit Rauschen, Stabilizer = Zustandsvektor,
Speicher-Wächter, Backend-Auswahl, JSON. Mit installiertem Qiskit/Qulacs zusätzlich exakter Abgleich mit beiden.
Optimierer: Ising-Umrechnung exakt, QAOA-Schaltung = exp(−iγH), Heuristiken finden das Optimum, QAOA/VQE lösen MaxCut,
große Probleme bleiben klassisch. KI-Steuerung: Klassifizierung, Tilgungsrechnung (Schneeball/Lawine/Umschichtung),
QFT = diskrete Fourier-Transformation, Schaltungs-Optimierung gleichwertig, Schutz gegen Agenten-Schleifen,
Zeit-/Speicher-/KI-Budget, Fehler werden aufgefangen. Schnittstelle: Endpunkte, Grenzen, CORS, Host-Prüfung. Läuft in der GitHub-Prüfung als eigener Schritt.

**Ehrliches Ergebnis der Vergleiche:** Im Simulator finden QAOA/VQE bei kleinen Problemen dieselbe Lösung, brauchen aber
100- bis 1000-mal so lange wie die klassische Rechnung. Der Bericht empfiehlt dann offen die klassische Lösung.

## Etappen (Plan)
1. **Quantum Core** – fertig.
2. **Optimierer** – fertig (Tensor-Netz-Verfahren/MPS folgt bei Bedarf).
3. **KI-Orchestrator und Agenten** – fertig (regelbasiert, 0 KI-API-Aufrufe; ein Sprachmodell kann später hinter dieselbe Schnittstelle).
4. **Lokale Schnittstelle + Research Lab** – fertig (nur in `/dev/`, nur auf dem PC, auf dem `serve` läuft).
5. **Finanz-Planer im Pilot** (Tilgungsplan, Sparziele, Was-wäre-wenn) direkt in `core.js` – offline auf jedem Gerät.

## Quanten-Cloud (v0.5.0) – standardmäßig gesperrt
Gemeinsame Schnittstelle für **IBM Quantum**, **Amazon Braket** und **Azure Quantum** über deren offizielle SDKs
(`cloud/`). Jeder Adapter ist **implementiert, aber nicht live verifiziert** – offline gegen die echten SDKs geprüft
(CI-Job „Cloud-Adapter gegen echte SDKs“). Details: `docs/quantum-core/PROJECT_AUDIT.md`.

- Kostenbremse (Standard): `QUANTUM_CLOUD_ENABLED=false`, `QUANTUM_QPU_ENABLED=false`, `QUANTUM_REQUIRE_APPROVAL=true`,
  `QUANTUM_MONTHLY_BUDGET=0`, `QUANTUM_MAX_JOB_COST=0`. Unbekannte Kosten → blockiert. Ändern nur am PC
  (Umgebung oder `~/.centpilot/plattform/quantum/settings.json`).
- Jedes Ergebnis ist gekennzeichnet: `LOCAL_CLASSICAL`, `LOCAL_SIMULATION`, `CLOUD_SIMULATION`, `REAL_QUANTUM_HARDWARE`, `QUANTUM_INSPIRED`.
- Ohne SDK/Zugang: Rückfall auf lokale Simulation, mit Begründung.
- Zugangsschlüssel: `python -m centpilot_platform schluessel IBM_QUANTUM_TOKEN` (Schlüsselbund, nie im Projekt).
- Anzeigen: `quantum status [--live]`, `quantum einstellungen`, `quantum auftraege`, `quantum geraete ibm`.
- Freigabe eines Cloud-Auftrags nur am PC: `quantum freigeben ID` (zeigt Anbieter, Gerät, Art, Kosten, Zusatzkosten,
  Laufzeit, Datenschutz; verlangt „ja“ und einen Höchstbetrag). Über die Schnittstelle gibt es keine Freigabe.
- Schnittstelle: `GET /api/quantum/health|providers|providers/{p}/status|providers/{p}/devices|jobs|jobs/{id}|metrics|usage|simulations|algorithms`,
  `POST /api/quantum/jobs`, `POST /api/quantum/jobs/{id}/cancel`.
- Geräte (Handy, zweiter PC): `geraet neu NAME ROLLE` (admin, steuerung, knoten, lesen); Heimnetz nur mit
  `serve --netz IP --cert … --key …`; Rechenknoten: `node --server URL --schluessel …`.

## Entwickler-API v1 und Optimierungsdienst
Alle Endpunkte gibt es auch unter `/api/v1/…`; Beschreibung: `GET /api/v1/openapi.json` (OpenAPI 3.1).
`POST /api/v1/quantum/optimize` mit `{"aufgabe": "abo", "budget": 30}` vergleicht klassisch, QAOA (Simulation) und
Quanten-Annealing (simuliert) bei der Frage, welche Abos ins Budget passen. Ehrlich: klassisch ist schneller und mindestens gleich gut.

## Datenschutz
`--daten` liest ein CentPilot-Backup nur lokal. Nichts wird gesendet. Protokolle (`*.jsonl`) und Backups sind per `.gitignore`
vom Repo ausgeschlossen – bitte trotzdem nie echte Daten in diesen Ordner committen.

## Regeln
Bestandsschutz (keine App-Funktion, Berechnung oder Datenstruktur geändert), keine echten Daten, keine Schlüssel,
keine bezahlten Dienste, Monetarisierung bleibt aus bis zum Release.
