"""Kommandozeile: python -m centpilot_platform <befehl>

  info                      Hardware, Speichergrenzen und installierte Backends anzeigen
  demo                      Bell- und GHZ-Schaltung rechnen (mit und ohne Rauschen)
  run DATEI.json [--shots N] [--seed S] [--backend NAME] [--p1 P] [--p2 P] [--readout R] [--max-seconds T]
                            Schaltung im Format centpilot.circuit.v1 rechnen, Ergebnis als JSON
  gpu-test                  GPU-Funktionstest (aktiviert nichts, meldet nur)
  ask "TEXT" [--daten backup.json]   Aufgabe in Worten an die KI-Steuerung (offline, regelbasiert)
  serve [--port 8765]       Lokale Schnittstelle für das Research Lab der Entwickler-App (nur dieser PC)
  serve --netz IP --cert C --key K   Heimnetz-Modus (nur mit TLS-Zertifikat und Geräte-Schlüssel)
  geraet neu NAME ROLLE | liste | sperren ID     Geräte-Schlüssel (Rollen: admin, steuerung, knoten, lesen)
  node --server URL --schluessel cp_…            Diesen Rechner als Rechenknoten anmelden
  quantum status|einstellungen|auftraege         Cloud-Anbieter, Kostenbremse, Aufträge anzeigen
  quantum geraete ANBIETER                        Geräteliste beim Anbieter lesen (kostenlos, braucht Zugang)
  quantum freigeben ID | abbrechen ID             Cloud-Auftrag am PC freigeben (mit Bestätigung) / abbrechen
  schluessel NAME                                 Zugangsschlüssel sicher im Schlüsselbund speichern (z. B. IBM_QUANTUM_TOKEN)
  algo NAME [--n N] [--N ZAHL]   Algorithmus ausführen: grover, qft, shor, qaoa, vqe, qml, annealing
  benchmark                 Alle Algorithmen gegen klassisch messen (Markdown-Bericht)
  optimize-demo             Optimierungs-Pipeline an Beispielen (MaxCut, Abo-Auswahl mit fiktiven Daten)
"""
from __future__ import annotations

import argparse
import json
import sys

from . import __version__
from .infrastructure.resources import ResourceGuard, detect_hardware, gpu_selftest, human_bytes
from .quantum import Circuit, NoiseModel, list_backends, run


def _print(obj):
    print(json.dumps(obj, ensure_ascii=False, indent=2))


def cmd_info(_):
    hw = detect_hardware().to_dict()
    g = ResourceGuard()
    _print({"version": __version__, "hardware": hw, "simulation_erlaubt_bis": human_bytes(g.allowed_bytes()),
            "backends": list_backends(g)})


def cmd_demo(_):
    out = {}
    for c in (Circuit.bell(), Circuit.ghz(3)):
        out[c.name] = run(c, shots=1000, seed=7).to_dict()
        out[c.name + "_rauschen"] = run(c, shots=1000, seed=7, noise=NoiseModel(0.01, 0.03, 0.02)).to_dict()
    _print(out)


def cmd_run(a):
    with open(a.datei, encoding="utf-8") as f:
        c = Circuit.from_json(f.read())
    noise = NoiseModel(a.p1, a.p2, a.readout)
    r = run(c, shots=a.shots, seed=a.seed, noise=noise if noise.is_noisy else None, backend=a.backend,
            max_seconds=a.max_seconds)
    _print({"schaltung": c.summary(), "ergebnis": r.to_dict()})


def cmd_optdemo(_):
    from .optimization import knapsack, maxcut, optimize
    probleme = [
        maxcut([(0, 1, 1), (1, 2, 1), (2, 3, 1), (3, 0, 1), (0, 2, 1)], name="MaxCut (5 Kanten)"),
        knapsack([12, 8, 15, 5], [13, 9, 11, 6], 20, labels=["Streaming", "Musik", "Fitness", "Cloud"],
                 name="Abos behalten bis 20 € (fiktiv)"),
    ]
    for q in probleme:
        print(optimize(q).markdown())
        print()


def cmd_ask(a):
    from .intelligence import Orchestrator, report
    o = Orchestrator(log_path=a.log)
    from .intelligence import classify
    task = classify(a.text)
    if a.daten and task.kind == "finanzen":
        with open(a.daten, encoding="utf-8") as f:
            task.payload["state"] = json.load(f)  # bleibt lokal, wird nirgends gespeichert oder gesendet
    o.submit(task)
    res = o.run()
    print(report(res))
    if a.json:
        _print([r.to_dict() for r in res])


def cmd_serve(a):
    from .api import serve
    if a.netz:
        serve(a.port, host=a.netz, cert=a.cert, key=a.key, extra_hosts=[a.netz] + (a.hostname or []))
    else:
        serve(a.port)


def cmd_geraet(a):
    from .security import DeviceRegistry
    reg = DeviceRegistry()
    if a.aktion == "neu":
        if not a.name or not a.rolle:
            raise SystemExit("Aufruf: geraet neu NAME ROLLE")
        tok = reg.add(a.name, a.rolle)
        print(f"Schlüssel für {a.name} ({a.rolle}) – wird nur JETZT angezeigt, sicher aufbewahren:\n{tok}")
    elif a.aktion == "liste":
        for d in reg.list():
            print(json.dumps(d, ensure_ascii=False))
    elif a.aktion == "sperren":
        print("gesperrt" if reg.revoke(a.name or "") else "nicht gefunden")


def cmd_node(a):
    from .nodes.worker import run_worker
    print(f"Rechenknoten verbunden mit {a.server}. Beenden mit Strg+C.")
    try:
        n = run_worker(a.server, a.schluessel, a.name or "")
        print(f"{n} Teilaufträge gerechnet.")
    except KeyboardInterrupt:
        print("Beendet.")


def cmd_schluessel(a):
    import getpass
    from .security.secrets import set_secret
    v = getpass.getpass(f"{a.name} eingeben (Eingabe bleibt unsichtbar): ").strip()
    if not v:
        raise SystemExit("Nichts gespeichert.")
    if set_secret(a.name, v):
        print(f"{a.name} im Schlüsselbund gespeichert (nicht im Projektordner).")
    else:
        raise SystemExit("Schlüsselbund nicht verfügbar: pip install keyring – oder Umgebungsvariable CP_" + a.name.upper())


def cmd_quantum(a):
    from .cloud import QuantumService
    svc = QuantumService()
    out = lambda o: print(json.dumps(o, ensure_ascii=False, indent=2))  # noqa: E731
    if a.aktion == "status":
        out(svc.providers_status(live=a.live))
    elif a.aktion == "einstellungen":
        out(svc.usage())
    elif a.aktion == "auftraege":
        out([j.public() for j in svc.store.list(20)])
    elif a.aktion == "geraete":
        out(svc.devices(a.ziel or ""))
    elif a.aktion == "abbrechen":
        out(svc.cancel(a.ziel or "").public())
    elif a.aktion == "freigeben":
        j = svc.store.get(a.ziel or "")
        if not j:
            raise SystemExit("Auftrag nicht gefunden")
        print("Vor der Freigabe bitte prüfen:")
        out(j.preview)
        if j.preview.get("kosten_eur") is None:
            raise SystemExit("Kosten unbekannt – Freigabe nicht möglich.")
        if input("Freigeben? Tippe genau „ja“: ").strip() != "ja":
            raise SystemExit("Nicht freigegeben.")
        max_eur = float(input("Höchstbetrag in Euro für diesen Auftrag: ").replace(",", ".") or "0")
        out(svc.approve(j.id, max_eur).public())


def cmd_algo(a):
    from .algorithms import run_algorithm
    p = {}
    if a.n is not None:
        p["n"] = a.n
    if a.N is not None:
        p["N"] = a.N
    _print(run_algorithm(a.name, **p))


def cmd_bench(_):
    from .algorithms import benchmark_all
    print(benchmark_all())


def cmd_gpu(_):
    _print(gpu_selftest())


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python -m centpilot_platform", description="CentPilot AI & Quantum Platform")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("info").set_defaults(fn=cmd_info)
    sub.add_parser("demo").set_defaults(fn=cmd_demo)
    sub.add_parser("gpu-test").set_defaults(fn=cmd_gpu)
    sub.add_parser("optimize-demo").set_defaults(fn=cmd_optdemo)
    al = sub.add_parser("algo")
    al.add_argument("name")
    al.add_argument("--n", type=int)
    al.add_argument("--N", type=int)
    al.set_defaults(fn=cmd_algo)
    sub.add_parser("benchmark").set_defaults(fn=cmd_bench)
    sv = sub.add_parser("serve")
    sv.add_argument("--port", type=int, default=8765)
    sv.add_argument("--netz", help="IP-Adresse im Heimnetz (z. B. 192.168.178.20); nur mit --cert/--key")
    sv.add_argument("--cert")
    sv.add_argument("--key")
    sv.add_argument("--hostname", action="append", help="zusätzlicher erlaubter Hostname")
    ge = sub.add_parser("geraet")
    ge.add_argument("aktion", choices=["neu", "liste", "sperren"])
    ge.add_argument("name", nargs="?")
    ge.add_argument("rolle", nargs="?")
    ge.set_defaults(fn=cmd_geraet)
    no = sub.add_parser("node")
    no.add_argument("--server", default="http://127.0.0.1:8765")
    no.add_argument("--schluessel", required=True)
    no.add_argument("--name")
    no.set_defaults(fn=cmd_node)
    qu = sub.add_parser("quantum")
    qu.add_argument("aktion", choices=["status", "einstellungen", "auftraege", "geraete", "freigeben", "abbrechen"])
    qu.add_argument("ziel", nargs="?")
    qu.add_argument("--live", action="store_true", help="Verbindung wirklich prüfen (nur Geräteliste, kostenlos)")
    qu.set_defaults(fn=cmd_quantum)
    sk = sub.add_parser("schluessel")
    sk.add_argument("name")
    sk.set_defaults(fn=cmd_schluessel)
    sv.set_defaults(fn=cmd_serve)
    k = sub.add_parser("ask")
    k.add_argument("text")
    k.add_argument("--daten", help="CentPilot-Backup (JSON) für Finanzfragen; ohne = fiktive Beispieldaten")
    k.add_argument("--log", help="Aufgaben-Protokoll (JSON Lines), z. B. aufgaben.jsonl")
    k.add_argument("--json", action="store_true", help="vollständiges Ergebnis als JSON")
    k.set_defaults(fn=cmd_ask)
    r = sub.add_parser("run")
    r.add_argument("datei")
    r.add_argument("--shots", type=int, default=1024)
    r.add_argument("--seed", type=int)
    r.add_argument("--backend")
    r.add_argument("--p1", type=float, default=0.0)
    r.add_argument("--p2", type=float, default=0.0)
    r.add_argument("--readout", type=float, default=0.0)
    r.add_argument("--max-seconds", type=float, default=60.0)
    r.set_defaults(fn=cmd_run)
    a = ap.parse_args(argv)
    try:
        a.fn(a)
    except Exception as e:
        print(f"Fehler: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
