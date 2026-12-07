# CentPilot AI & Quantum Platform – lokales Rechenmodul

Teil der CentPilot-Codebasis, **kein eigenes Produkt**. Die App (PWA, `app.js`/`core.js`) bleibt unverändert.
Dieses Modul läuft lokal auf dem Entwicklungsrechner (Windows 11, CPU als Standard). 0 €: nur freie Pakete, keine Cloud.

## Stand: Etappe 1 – Quantum Core (v0.1.0)

| Baustein | Datei | Inhalt |
|---|---|---|
| Gatter | `quantum/gates.py` | X, Y, Z, H, S, S†, T, T†, RX, RY, RZ, Phase P(φ), CNOT, CZ, SWAP, Toffoli |
| Schaltungen | `quantum/circuit.py` | Aufbau, Prüfung, Tiefe, Clifford-Erkennung, JSON-Format `centpilot.circuit.v1` |
| Zustandsvektor | `quantum/statevector.py` | eigener Simulator (NumPy), Superposition, Verschränkung, Messung, Sampling, Rauschen per Trajektorien |
| Dichtematrix | `quantum/density.py` | exaktes Rauschen für kleine Systeme (bis 12 Qubits) |
| Stabilizer | `quantum/stabilizer.py` | Clifford-Schaltungen mit sehr vielen Qubits (z. B. GHZ mit 60) |
| Rauschen | `quantum/noise.py` | Depolarisierung (p1, p2) und Auslesefehler |
| Backends | `quantum/backends.py` | eine Schnittstelle für eigene Simulatoren, **Qiskit Aer** (Referenz) und **Qulacs**; automatische Auswahl mit Begründung |
| Hardware | `infrastructure/resources.py` | CPU/Generation, RAM, CPU-Last, GPU-Erkennung; Speicherbedarf **vor** jeder Simulation prüfen; Zeitbudget |

Qubit-Reihenfolge wie Qiskit: Qubit 0 ist das rechte Bit im Ergebnis (`"001"` = Qubit 0 ist 1).

**GPU (GTX 1080):** wird nur erkannt. Aktiv erst nach `gpu-test` mit Ergebnis „ok“. Keine CUDA-Pflicht.
**Überlastschutz:** Eine Simulation darf höchstens 50 % des freien RAM nutzen. Bei 10 GB frei: Zustandsvektor bis 26 Qubits, Dichtematrix bis 12.

## Einrichten unter Windows (einmalig, kostenlos)
1. Python 3.11 oder neuer von python.org installieren (Haken bei „Add to PATH“).
2. Im Ordner `plattform` eine Eingabeaufforderung öffnen:
   ```
   py -m venv .venv
   .venv\Scripts\activate
   pip install numpy psutil
   ```
3. Optional für Vergleiche: `pip install qiskit qiskit-aer qulacs`

## Benutzen
```
python -m centpilot_platform info        # Hardware, Grenzen, Backends
python -m centpilot_platform demo        # Bell + GHZ mit und ohne Rauschen
python -m centpilot_platform run beispiel.json --shots 2000 --p2 0.02
python -m centpilot_platform gpu-test    # meldet nur, aktiviert nichts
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
28 Tests: Gatter unitär, Konventionen, Verschränkung, Toffoli-Wahrheitstabelle, Statistik, Zeitbudget,
Dichtematrix = Zustandsvektor ohne Rauschen, Trajektorien = Dichtematrix mit Rauschen, Stabilizer = Zustandsvektor,
Speicher-Wächter, Backend-Auswahl, JSON. Mit installiertem Qiskit/Qulacs zusätzlich exakter Abgleich mit beiden.
Läuft in der GitHub-Prüfung als eigener Schritt.

## Etappen (Plan)
1. **Quantum Core** – dieser Stand.
2. **Optimierer**: gemeinsame Schnittstelle, klassische Referenzlösung zuerst, dann QAOA/VQE im Simulator, Vergleich von Qualität und Laufzeit, Bericht. Tensor-Netz-Verfahren (MPS).
3. **KI-Orchestrator und Agenten** (Finanz, Quantum Research, Optimizer, Quality) mit festen Schnittstellen und Budget je Aufgabe, ohne Agenten-Schleifen.
4. **Lokale Schnittstelle + Research Lab** in der Entwickler-Version `/dev/` (nur `localhost`, nichts im Netz).
5. **Finanz-Planer im Pilot** (Tilgungsplan, Sparziele, Was-wäre-wenn) direkt in `core.js` – offline auf jedem Gerät.

## Regeln
Bestandsschutz (keine App-Funktion, Berechnung oder Datenstruktur geändert), keine echten Daten, keine Schlüssel,
keine bezahlten Dienste, Monetarisierung bleibt aus bis zum Release.
