# Quantum Core – Bestandsaufnahme (Phase 1)

Stand: 7.12.2026 · Grundlage: der tatsächliche Code in diesem Repository (Zweig `claude/project-thread-uuxvih`).
Nichts hier ist geplant oder erfunden – Geplantes steht in [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md).

## 1. Was CentPilot heute ist

| Bereich | Technik | Ort | Bemerkung |
|---|---|---|---|
| App (Live) | Vanilla JavaScript, PWA, kein Framework, kein Build-Schritt | `index.html`, `app.js`, `core.js`, `app.css`, `sw.js`, `wissen-db.js` | Version 0.18.0, GitHub Pages |
| Entwickler-Version | Live + Patches aus `tools/dev-patches/*.patch`, gebaut mit `tools/build-dev.mjs` | `dev/` | Research Lab (Patch 80), Finanz-Planer (90), Tarif (30), Design (70), Finanzguru-Lücken (95) |
| Beta | Build aus Live (`tools/build-app.mjs`), eigenes Repo, ohne Server | anderes Repo | Beispieldaten |
| Native Apps | Capacitor um `dev/` | `native/`, Workflow `apps.yml` | Android/iOS, Widgets |
| Server-Funktionen | Supabase Edge Functions (TypeScript/Deno) | `sync/mp-sync`, `sync/ki-erkennung`, `sync/billing/license`, `sync/billing/stripe-webhook` | Ein-Personen-Sync, Bankabruf; Lizenz/Zahlung vorbereitet, aus |
| Datenbank | Postgres (Supabase), RLS sperrt alles, Zugriff nur über Funktionen | `sync/schema.sql`, `sync/billing/schema.sql` | Produkt-Schema (Konten, Käufe) ist Entwurf, nicht angewendet |
| Lizenz/Tarife (App) | `billing/license.js`, `billing/stripe.js` | `billing/` | Free/Plus/Lifetime, Abrechnung nicht aktiv |
| Tests/CI | Node-Tests + Playwright, Python-Unittests | `.github/workflows/checks.yml` (Jobs `test`, `plattform`, neu `cloud-sdks`) | Tagescheck `tools/tagescheck.mjs` |
| **AI & Quantum Platform** | Python 3.9+ (NumPy; optional Qiskit Aer, Qulacs) | `plattform/centpilot_platform/` | läuft lokal auf dem Entwicklungsrechner, nicht im Browser |

**Benutzerverwaltung:** Es gibt heute **keine** Benutzerkonten in der App. Der Sync-Server kennt genau eine Person
(abgeleiteter Code aus dem Sync-Passwort). Das Produkt-Schema mit Supabase Auth ist ein nicht angewendeter Entwurf.
→ Der Quantum Core baut **keine eigene Benutzerverwaltung**. Er nutzt Geräte-Schlüssel nur für seine lokale
Schnittstelle (siehe 3.6) und kann später an die Konten des Produkt-Servers angebunden werden.

## 2. Bestehender Quantum Core (`plattform/centpilot_platform`)

| Modul | Inhalt | Prüfstand |
|---|---|---|
| `quantum/` | Schaltungen (17 Standardgatter + freies Unitär-Gatter), Zustandsvektor, Dichtematrix (≤12 Qubits, Rauschen), Stabilizer (CHP), Rauschmodell, Backends inkl. Qiskit Aer und Qulacs | gegen Qiskit Aer und Qulacs abgeglichen (Tests) |
| `infrastructure/resources.py` | Hardware-Erkennung, `ResourceGuard` (max. 50 % freier RAM), Zeitbudget | Tests |
| `optimization/` | QUBO/Ising, klassische Löser, QAOA, VQE, Nelder-Mead, Vergleichsbericht | Tests; Ergebnis: Simulation 100–1000× langsamer als klassisch |
| `algorithms/` | Grover, QFT, Shor (experimentell, N ≤ 63), QML (2 Qubits), Annealing klassisch + quanteninspiriert (SQA), Benchmark | Tests; keine Quantenvorteile behauptet |
| `intelligence/` | Orchestrator, Agenten (Research, Optimierung, Finanzen, Algorithmen, Route), Budgets, Schleifenschutz | Tests |
| `api/server.py` | lokale HTTP-Schnittstelle (Standard 127.0.0.1:8765) | Tests |
| `security/` | Geräte-Schlüssel (PBKDF2-Hash), Rollen, Rate Limiting, Auftragsprotokoll, Nutzungszähler, Geheimnisse (Umgebung/Schlüsselbund) | Tests (neu) |
| `nodes/` | Rechenknoten: Shots auf mehrere Rechner verteilen, Rücknahme bei Ausfall | Tests (neu) |
| `cloud/` | **neu**: gemeinsame Anbieter-Schnittstelle, Adapter IBM/Braket/Azure, Kostenbremse, Auftragsmodell | siehe 3 |

Research Lab in der Entwickler-App (Mehr → Research Lab) spricht mit `api/server.py`.

## 3. Cloud-Anbindung – Ist-Stand nach diesem Schritt

### 3.1 Gemeinsame Schnittstelle `cloud/base.py` → `QuantumProvider`
`health_check`, `list_devices`, `list_backends`, `get_capabilities`, `validate_circuit`, `estimate_cost`,
`submit_job`, `get_job_status`, `get_job_result`, `cancel_job`. Nicht unterstützte Funktionen werfen `Unsupported`.

### 3.2 Adapter (offizielle SDKs, nur bei Bedarf importiert)

| Anbieter | SDK | Zugang | Kosten-Schätzung | Prüfstand |
|---|---|---|---|---|
| IBM Quantum | `qiskit-ibm-runtime` (`QiskitRuntimeService`, Kanal `ibm_quantum_platform`, `SamplerV2`) | Schlüssel aus Umgebung `CP_IBM_QUANTUM_TOKEN` oder Schlüsselbund | Plan „open“ = 0 €; sonst nur mit Preis/Sekunde + Laufzeit-Obergrenze, sonst unbekannt | **implementiert, nicht live verifiziert**. Offline geprüft: Übersetzen + `SamplerV2` + Ergebnis mit Fake-Backend des SDK |
| Amazon Braket | `amazon-braket-sdk` + `boto3` (`AwsDevice`, `AwsQuantumTask`, OpenQASM 3) | AWS-Standard-Anmeldekette (kein Schlüssel bei CentPilot) | QPU: 0,30 $/Auftrag + Preis/Shot laut Preisseite (Stand 7.12.2026), Umrechnung nur mit hinterlegtem Kurs; Simulatoren: unbekannt | **implementiert, nicht live verifiziert**. Offline geprüft: unser OpenQASM läuft auf Braket `LocalSimulator` mit gleichem Ergebnis |
| Azure Quantum | `azure-quantum[qiskit]` (`Workspace`, `AzureQuantumProvider`) | Verbindungszeichenfolge aus Umgebung/Schlüsselbund oder Azure-Anmeldung | Schätzung des SDK, nur wenn in USD/EUR; sonst unbekannt | **implementiert, nicht live verifiziert**. Offline geprüft: verwendete SDK-Namen existieren |
| Testanbieter | – | – | fest | nur Tests; nur Simulator, nie „echte Hardware“ |

### 3.3 Kennzeichnung (Pflicht)
`LOCAL_CLASSICAL`, `LOCAL_SIMULATION`, `CLOUD_SIMULATION`, `REAL_QUANTUM_HARDWARE`, `QUANTUM_INSPIRED` (`cloud/labels.py`).
`REAL_QUANTUM_HARDWARE` entsteht nur aus einem Gerät vom Typ QPU eines echten Adapters.

### 3.4 Kostenbremse (serverseitig, `cloud/policy.py`)
Standard: `QUANTUM_CLOUD_ENABLED=false`, `QUANTUM_QPU_ENABLED=false`, `QUANTUM_REQUIRE_APPROVAL=true`,
`QUANTUM_MONTHLY_BUDGET=0`, `QUANTUM_MAX_JOB_COST=0`. Unbekannte Kosten → blockiert.
Die Schnittstelle kann die Einstellungen nur lesen. Freigaben gibt es nur am PC (`quantum freigeben ID`, Eingabe „ja“ +
Höchstbetrag); dabei wird alles erneut geprüft.

### 3.5 Endpunkte (gleiche Konvention wie bestehende `/api/*`, JSON, deutsch)
`GET /api/quantum/health|providers|providers/{p}/status|providers/{p}/devices|jobs|jobs/{id}|metrics|usage|simulations|algorithms`,
`POST /api/quantum/jobs`, `POST /api/quantum/jobs/{id}/cancel`. Freigabe per Schnittstelle: bewusst **403**.

### 3.6 Sicherheit der Schnittstelle
Standard nur 127.0.0.1. Heimnetz nur mit TLS + Geräte-Schlüssel. Rollen admin/steuerung/knoten/lesen, Rate Limiting,
Host-Prüfung, CORS nur CentPilot + localhost, POST nur mit `application/json`. Zugangsdaten nie im Repo, nie im Frontend,
nie in Protokollen (Protokoll enthält nur Aktion, Gerät, Status).

### 3.7 Datenmodell
`QuantumJob` (`cloud/jobs.py`) in `~/.centpilot/plattform/quantum/jobs.json` mit `schema_version` und schrittweisen
Migrationen (`MIGRATIONS`). Kein Server-Datenbankschema nötig, solange der Core lokal läuft.

## 4. Lücken und Risiken (ehrlich)

1. **Kein Adapter ist live verifiziert** – dafür braucht es Zugangsdaten von Tom und dessen Freigabe.
2. Laufzeit-Preise (IBM-Bezahlplan, Braket-Simulatoren) sind vorab nicht sicher schätzbar → bleiben blockiert.
3. GPU-Simulation: Backend vorhanden, aber unter Windows ohne WSL2 nicht nutzbar (GPU-Pakete von Qiskit Aer nur für Linux). Ohne gemeldete GPU läuft `local_gpu` gekennzeichnet auf der CPU.
4. Qiskit Aer stürzt ab, wenn es nacheinander in verschiedenen kurzlebigen Threads läuft → die Schnittstelle rechnet
   deshalb in einem einzigen dauerhaften Rechen-Thread.
5. Quantum Control Center (Oberfläche) zeigt die neuen Cloud-Daten noch nicht an.
6. Mehrere Benutzer: heute nicht vorgesehen (Ein-Personen-Installation). Anbindung an Produkt-Konten erst mit dem Produkt-Server.
7. Codex als Umsetzer ist in dieser Arbeitsumgebung nicht verfügbar; Aufgaben für Codex sind im Plan vorbereitet.
