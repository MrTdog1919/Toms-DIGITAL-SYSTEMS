"""Kommandozeile: python -m centpilot_platform <befehl>

  info                      Hardware, Speichergrenzen und installierte Backends anzeigen
  demo                      Bell- und GHZ-Schaltung rechnen (mit und ohne Rauschen)
  run DATEI.json [--shots N] [--seed S] [--backend NAME] [--p1 P] [--p2 P] [--readout R] [--max-seconds T]
                            Schaltung im Format centpilot.circuit.v1 rechnen, Ergebnis als JSON
  gpu-test                  GPU-Funktionstest (aktiviert nichts, meldet nur)
  ask "TEXT" [--daten backup.json]   Aufgabe in Worten an die KI-Steuerung (offline, regelbasiert)
  serve [--port 8765]       Lokale Schnittstelle für das Research Lab der Entwickler-App (nur dieser PC)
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
    serve(a.port)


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
