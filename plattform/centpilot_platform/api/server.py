"""Lokale HTTP-Schnittstelle (nur Python-Standardbibliothek) – Steuerzentrale auf dem Windows-PC.

Sicherheit:
- Standard: lauscht nur auf 127.0.0.1. Anfragen ohne Schlüssel gelten als „dieser PC“ (Rolle steuerung).
- Heimnetz (serve --netz): nur mit TLS-Zertifikat UND Geräte-Schlüssel für jede Anfrage.
- Rollen je Gerät (admin, steuerung, knoten, lesen), Rate Limiting, Protokoll aller Aufträge, Nutzungszähler.
- Host-Prüfung (DNS-Rebinding), CORS nur für CentPilot (GitHub Pages) und localhost.
- Eine Berechnung nach der anderen (Sperre) → keine Überlastung; feste Grenzen für Größe, Qubits, Shots, Zeit.
- Nimmt keine Finanzdaten an.
"""
from __future__ import annotations

import json
import re
import ssl
import threading
from concurrent.futures import ThreadPoolExecutor
import time
from http.server import BaseHTTPRequestHandler, HTTPServer, ThreadingHTTPServer
from typing import Dict, Optional, Tuple

from .. import __version__
from ..infrastructure.resources import ResourceGuard, cpu_load_percent, detect_hardware, human_bytes, _memory
from ..intelligence import Budget, Orchestrator, Task, classify
from ..quantum import Circuit, list_backends
from ..security import DeviceRegistry, JobLog, RateLimiter, UsageMeter

PORT = 8765
HOST = "127.0.0.1"
MAX_BODY = 64 * 1024
MAX_QUBITS_API = 20
MAX_SHOTS_API = 100_000
MAX_SECONDS_API = 30.0
ALLOWED_ORIGINS = ("https://mrtdog1919.github.io",)
_LOCAL_ORIGIN = re.compile(r"^http://(localhost|127\.0\.0\.1)(:\d{1,5})?$")
TEMPLATES = ("ghz", "bell", "superposition", "qft")


def origin_allowed(origin: Optional[str]) -> bool:
    if origin is None:
        return True  # kein Browser (z. B. curl oder Knoten-Programm)
    return origin in ALLOWED_ORIGINS or bool(_LOCAL_ORIGIN.match(origin))


class HttpError(Exception):
    def __init__(self, code: int, msg: str):
        super().__init__(msg)
        self.code = code


def _result_view(r) -> Dict:
    d = {"agent": r.agent, "art": r.kind, "status": r.status, "bestanden": r.passed, "zusammenfassung": r.summary,
         "sekunden": round(r.seconds, 3), "pruefungen": r.checks}
    data = r.data or {}
    if "laeufe" in data:
        d["laeufe"] = data["laeufe"]
        d["schaltung"] = data.get("info")
    if "markdown" in data:
        d["bericht"] = data["markdown"]
    if r.kind in ("finanzen", "algorithmus", "route"):
        d["daten"] = data
    if r.kind == "quantum_optimierung":
        d["vorher"], d["nachher"] = data.get("vorher"), data.get("nachher")
    return d


def _arten(results) -> list:
    out = []
    for r in results:
        k = r.kind
        a = (r.data or {}).get("art") if isinstance(r.data, dict) else None
        out.append(a if isinstance(a, str) and a in ("klassisch", "quantensimulation", "quanteninspiriert", "quantenhardware")
                   else "quantensimulation" if k in ("quantum_research", "quantum_optimierung") else "klassisch")
    return out


class Api:
    def __init__(self, guard: Optional[ResourceGuard] = None, devices: Optional[DeviceRegistry] = None,
                 joblog: Optional[JobLog] = None, usage: Optional[UsageMeter] = None, limiter: Optional[RateLimiter] = None,
                 network: bool = False, quantum=None):
        from ..nodes import NodeManager
        self.guard = guard or ResourceGuard()
        self.devices = devices or DeviceRegistry()
        self.jobs = joblog or JobLog()
        self.usage = usage or UsageMeter()
        self.limiter = limiter or RateLimiter()
        self.nodes = NodeManager()
        from ..cloud import QuantumService
        self.quantum = quantum or QuantumService(guard=self.guard)
        self.network = network
        self.compute = threading.Lock()
        # Alle Berechnungen in EINEM dauerhaften Thread: Qiskit Aer stürzt ab (Segfault), wenn es nacheinander in
        # verschiedenen, kurzlebigen Threads läuft (beobachtet mit qiskit-aer 0.18.4).
        self.executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="cp-rechnen")
        self.history_perf = []  # (zeit, sekunden, art) für das Dashboard

    # ---------- Zugriff ----------
    def who(self, token: Optional[str], origin: Optional[str]) -> Tuple[str, str]:
        if token:
            d = self.devices.verify(token)
            if not d:
                raise HttpError(401, "Unbekannter oder gesperrter Geräte-Schlüssel")
            return d.id, d.role
        if self.network:
            raise HttpError(401, "Im Netzwerk-Modus ist ein Geräte-Schlüssel nötig")
        return "lokal", "steuerung"

    def authorize(self, token, origin, action) -> str:
        dev, role = self.who(token, origin)
        if not DeviceRegistry.allowed(role, action):
            raise HttpError(403, f"Rolle {role} darf „{action}“ nicht")
        if not self.limiter.allow(dev + "|" + (origin or ""), action):
            raise HttpError(429, "Zu viele Anfragen – bitte kurz warten")
        return dev

    # ---------- Berechnung mit Protokoll ----------
    def _compute(self, dev: str, action: str, text: str, fn, qubits: int = 0, algorithm: str = ""):
        msg = self.usage.check(dev, qubits, algorithm)
        if msg:
            raise HttpError(402, msg)
        if not self.compute.acquire(timeout=MAX_SECONDS_API):
            raise HttpError(503, "Der PC rechnet gerade – bitte gleich noch einmal")
        job = self.jobs.start(dev, action, text)
        t0 = time.perf_counter()
        try:
            res, arten, info = self.executor.submit(fn).result()
            secs = time.perf_counter() - t0
            self.jobs.finish(job, "ok", secs, arten, info)
            self.usage.add(dev)
            self.history_perf.append({"zeit": time.time(), "sekunden": round(secs, 3), "arten": sorted(set(arten))})
            self.history_perf = self.history_perf[-100:]
            res["auftrag"] = job["id"]
            return res
        except HttpError:
            self.jobs.finish(job, "abgelehnt", time.perf_counter() - t0)
            raise
        except Exception as e:
            self.jobs.finish(job, "fehler", time.perf_counter() - t0, info=str(e))
            raise
        finally:
            self.compute.release()

    def _run_task(self, task: Task):
        o = Orchestrator(guard=self.guard)
        o.submit(task)
        results = o.run()
        return {"ok": True, "ergebnisse": [_result_view(r) for r in results]}, _arten(results), results[0].summary if results else ""

    # ---------- Endpunkte ----------
    def status(self) -> Dict:
        hw = detect_hardware().to_dict()
        return {"ok": True, "version": __version__, "hardware": hw, "erlaubt": human_bytes(self.guard.allowed_bytes()),
                "backends": list_backends(self.guard), "netzwerk": self.network,
                "grenzen": {"qubits": MAX_QUBITS_API, "shots": MAX_SHOTS_API, "sekunden": MAX_SECONDS_API}}

    def ask(self, dev, body: Dict) -> Dict:
        text = str(body.get("text", ""))[:300]
        try:
            task = classify(text, budget=Budget(max_seconds=MAX_SECONDS_API))
        except ValueError as e:
            raise HttpError(400, str(e))
        task.payload.pop("state", None)  # nie Finanzdaten über die Schnittstelle
        return self._compute(dev, "ask", text, lambda: self._run_task(task), algorithm=task.payload.get("name", ""))

    def _template(self, body) -> Tuple[str, int, int]:
        tpl = str(body.get("vorlage", "ghz"))
        n, shots = int(body.get("qubits", 3)), int(body.get("shots", 2000))
        if tpl not in TEMPLATES:
            raise HttpError(400, f"vorlage: {', '.join(TEMPLATES)}")
        if not 1 <= n <= MAX_QUBITS_API:
            raise HttpError(400, f"qubits muss zwischen 1 und {MAX_QUBITS_API} liegen")
        if not 1 <= shots <= MAX_SHOTS_API:
            raise HttpError(400, f"shots muss zwischen 1 und {MAX_SHOTS_API} liegen")
        return tpl, n, shots

    def research(self, dev, body: Dict) -> Dict:
        tpl, n, shots = self._template(body)
        payload = {"vorlage": tpl, "qubits": n, "shots": shots, "optimieren": bool(body.get("optimieren", False))}
        if body.get("rauschen"):
            payload["rauschen"] = {"p1": 0.01, "p2": 0.03, "readout": 0.02}
        task = Task("quantum_research", payload, budget=Budget(max_seconds=MAX_SECONDS_API))
        return self._compute(dev, "run", f"{tpl} {n} Qubits", lambda: self._run_task(task), qubits=n)

    def algo(self, dev, body: Dict) -> Dict:
        from ..algorithms import ALGORITHMEN
        name = str(body.get("name", ""))
        if name not in ALGORITHMEN:
            raise HttpError(400, f"name: {', '.join(ALGORITHMEN)}")
        params = {k: body[k] for k in ("n", "N", "markiert") if k in body}
        task = Task("algorithmus", {"name": name, **params}, budget=Budget(max_seconds=MAX_SECONDS_API))
        return self._compute(dev, "run", f"Algorithmus {name}", lambda: self._run_task(task), algorithm=name)

    def distributed(self, dev, body: Dict) -> Dict:
        """Shots auf PC + angemeldete Knoten verteilen; nicht gelieferte Teile rechnet der PC selbst."""
        from ..intelligence.agents import TEMPLATES as TPL
        from ..quantum import run
        tpl, n, shots = self._template(body)
        circ = TPL[tpl](n)
        wait = min(float(body.get("warten", 10)), 20.0)

        def work():
            shards = self.nodes.create_shards(circ.to_dict(), shots, int(body.get("seed", 1)))
            counts: Dict[str, int] = {}
            per = []
            deadline = time.time() + wait
            for sh in [s for s in shards if s["ziel"] == "lokal"]:
                r = run(circ, shots=sh["shots"], seed=sh["seed"], guard=self.guard, max_seconds=MAX_SECONDS_API)
                sh.update(status="fertig", counts=r.counts, von="lokal")
            while time.time() < deadline and any(s["status"] != "fertig" for s in shards):
                time.sleep(0.1)
            for sh in shards:
                if sh["status"] != "fertig":  # Fehlerbehandlung: Knoten zu langsam/weg → lokal rechnen
                    self.nodes.take_back(sh["id"])
                    r = run(circ, shots=sh["shots"], seed=sh["seed"], guard=self.guard, max_seconds=MAX_SECONDS_API)
                    sh.update(status="fertig", counts=r.counts, von="lokal (übernommen)")
                for k, v in sh["counts"].items():
                    counts[k] = counts.get(k, 0) + v
                per.append({"teil": sh["id"], "von": sh["von"], "shots": sh["shots"]})
            return ({"ok": True, "counts": dict(sorted(counts.items())), "teile": per, "shots": sum(counts.values())},
                    ["quantensimulation"], f"{len(per)} Teile")
        return self._compute(dev, "run", f"verteilt {tpl} {n}", work, qubits=n)

    def dashboard(self) -> Dict:
        hw = detect_hardware().to_dict()
        mem = _memory()
        return {"ok": True, "version": __version__,
                "core": {"status": "bereit" if not self.compute.locked() else "rechnet", "netzwerk": self.network},
                "aktiv": self.jobs.running(), "verlauf": self.jobs.history(20), "statistik": self.jobs.stats(),
                "leistung": self.history_perf[-30:],
                "qubits_max": {"zustandsvektor": self.guard.max_qubits("statevector"),
                               "dichtematrix": min(12, self.guard.max_qubits("density")), "stabilizer": 64},
                "auslastung": {"cpu_prozent": cpu_load_percent(), "ram_frei_gb": hw["ram_available_gb"],
                               "ram_gesamt_gb": hw["ram_total_gb"],
                               "ram_prozent": round(100 * (1 - mem["available"] / mem["total"]), 1) if mem.get("total") else None},
                "gpu": {**hw["gpu"], "auslastung": None},
                "knoten": self.nodes.status(), "cloud": self.quantum.providers_status(), "cloud_kosten": self.quantum.usage(),
                "kosten": {"monat_eur_geschaetzt": self.quantum.store.month_spent_eur(),
                           "hinweis": "Cloud/QPU sind standardmäßig gesperrt (Budget 0 €)."},
                "energie": {"wert": None, "hinweis": "Nicht messbar ohne Messgerät; wird nicht geschätzt."},
                "nutzung": self.usage.summary()}

    # ---------- /api/quantum/* ----------
    def quantum_job(self, dev: str, body: Dict) -> Dict:
        from ..intelligence.agents import TEMPLATES as TPL
        if "schaltung" in body:
            circ = Circuit.from_dict(body["schaltung"])
            if circ.num_qubits > MAX_QUBITS_API:
                raise HttpError(400, f"höchstens {MAX_QUBITS_API} Qubits")
            shots = int(body.get("shots", 1000))
        else:
            tpl, n, shots = self._template(body)
            circ = TPL[tpl](n)
        target = str(body.get("ziel", "auto"))
        prov, device = str(body.get("anbieter", ""))[:20], str(body.get("geraet", ""))[:200]
        if target in ("auto", "local_simulation", "local_gpu"):
            def work():
                j = self.quantum.create_job(circ, shots, dev, target, prov, device)
                return {"ok": True, "quantum_auftrag": j.public()}, ["quantensimulation"], j.status
            return self._compute(dev, "run", f"quantum {target}", work, qubits=circ.num_qubits)
        j = self.quantum.create_job(circ, shots, dev, target, prov, device)
        self.jobs.finish(self.jobs.start(dev, "cloud", f"{prov or target} {device}"[:80]), j.status.lower(), 0.0, [], j.reason[:120])
        return {"ok": True, "quantum_auftrag": j.public()}

    def quantum_route(self, method: str, path: str, query: Dict, body, token, origin) -> Tuple[int, Dict]:
        from ..algorithms import ALGORITHMEN
        from ..cloud import labels
        q = self.quantum
        parts = path[len("/api/quantum/"):].strip("/").split("/")
        try:
            if method == "GET" and parts == ["health"]:
                self.authorize(token, origin, "status")
                return 200, {"ok": True, "lokal": "bereit", "cloud_freigeschaltet": q.settings.cloud_enabled,
                             "qpu_freigeschaltet": q.settings.qpu_enabled, "anbieter": len(q.providers)}
            if method == "GET" and parts == ["providers"]:
                self.authorize(token, origin, "status")
                return 200, {"ok": True, "anbieter": q.providers_status(False)}
            if method == "GET" and len(parts) == 3 and parts[0] == "providers" and parts[2] in ("status", "devices"):
                self.authorize(token, origin, "jobs")
                if parts[1] not in q.providers:
                    raise HttpError(404, "Unbekannter Anbieter")
                p = q.provider(parts[1])
                if parts[2] == "status":
                    return 200, {"ok": True, "status": p.health_check(query.get("live") == "1").to_dict()}
                if not (p.sdk_installed() and p.has_credentials()):
                    return 200, {"ok": True, "geraete": [], "hinweis": p.health_check().message}
                return 200, {"ok": True, "geraete": q.devices(parts[1])}
            if method == "GET" and parts == ["jobs"]:
                self.authorize(token, origin, "jobs")
                return 200, {"ok": True, "auftraege": [j.public() for j in q.store.list(50)]}
            if method == "GET" and len(parts) == 2 and parts[0] == "jobs":
                self.authorize(token, origin, "jobs")
                return 200, {"ok": True, "auftrag": q.refresh(parts[1]).public()}
            if method == "POST" and parts == ["jobs"]:
                return 200, self.quantum_job(self.authorize(token, origin, "run"), body or {})
            if method == "POST" and len(parts) == 3 and parts[0] == "jobs" and parts[2] == "cancel":
                self.authorize(token, origin, "run")
                return 200, {"ok": True, "auftrag": q.cancel(parts[1]).public()}
            if method == "GET" and parts == ["metrics"]:
                self.authorize(token, origin, "jobs")
                return 200, {"ok": True, **q.metrics()}
            if method == "GET" and parts == ["usage"]:
                self.authorize(token, origin, "usage")
                return 200, {"ok": True, **q.usage()}
            if method == "GET" and parts == ["simulations"]:
                self.authorize(token, origin, "status")
                return 200, {"ok": True, "backends": list_backends(self.guard), "vorlagen": list(TEMPLATES),
                             "art": labels.LOCAL_SIMULATION}
            if method == "POST" and parts == ["optimize"]:
                dev = self.authorize(token, origin, "run")
                b = body or {}
                if b.get("aufgabe", "abo") != "abo":
                    raise HttpError(400, "aufgabe: abo")
                from ..optimization.service import abo_auswahl
                abos, budget = b.get("abos"), b.get("budget", 30)

                def work():
                    r = abo_auswahl(abos, budget, guard=self.guard)
                    return {"ok": True, "ergebnis": r}, ["klassisch", "quantensimulation", "quanteninspiriert"], r["hinweis"][:80]
                return 200, self._compute(dev, "run", "Optimierung Abo-Auswahl", work)
            if method == "GET" and parts == ["algorithms"]:
                self.authorize(token, origin, "status")
                return 200, {"ok": True, "algorithmen": [{"name": k, "titel": v["titel"],
                                                          "art": labels.FROM_ART.get(v["art"], v["art"])}
                                                         for k, v in ALGORITHMEN.items()]}
            if method == "POST" and len(parts) == 3 and parts[0] == "jobs" and parts[2] in ("approve", "freigeben"):
                raise HttpError(403, "Freigaben gibt es nur am PC per Befehl – nicht über die Schnittstelle.")
            return 404, {"ok": False, "fehler": "Unbekannte Adresse"}
        except KeyError as e:
            return 404, {"ok": False, "fehler": str(e).strip("'")}

    def handle(self, method: str, path: str, body: Optional[Dict], token: Optional[str] = None,
               origin: Optional[str] = None) -> Tuple[int, Dict]:
        from urllib.parse import parse_qs, urlsplit
        sp = urlsplit(path)
        path, query = sp.path, {k: v[0] for k, v in parse_qs(sp.query).items()}
        if path.startswith("/api/v1/"):   # Entwickler-API v1 = gleiche Endpunkte, feste Version
            path = "/api/" + path[len("/api/v1/"):]
        try:
            if (method, path) == ("GET", "/api/openapi.json"):
                self.authorize(token, origin, "status")
                from .openapi import spec
                return 200, spec()
            if path.startswith("/api/quantum/"):
                return self.quantum_route(method, path, query, body, token, origin)
            route = (method, path)
            if route == ("GET", "/api/status"):
                self.authorize(token, origin, "status")
                return 200, self.status()
            if route == ("GET", "/api/dashboard"):
                self.authorize(token, origin, "status")
                return 200, self.dashboard()
            if route == ("POST", "/api/ask"):
                return 200, self.ask(self.authorize(token, origin, "ask"), body or {})
            if route == ("POST", "/api/research"):
                return 200, self.research(self.authorize(token, origin, "run"), body or {})
            if route == ("POST", "/api/algo"):
                return 200, self.algo(self.authorize(token, origin, "run"), body or {})
            if route == ("POST", "/api/run-verteilt"):
                return 200, self.distributed(self.authorize(token, origin, "run"), body or {})
            if route == ("GET", "/api/jobs"):
                self.authorize(token, origin, "jobs")
                return 200, {"ok": True, "laufend": self.jobs.running(), "verlauf": self.jobs.history(50), "statistik": self.jobs.stats()}
            if route == ("GET", "/api/usage"):
                self.authorize(token, origin, "usage")
                return 200, {"ok": True, **self.usage.summary()}
            if route == ("GET", "/api/devices"):
                self.authorize(token, origin, "devices")
                return 200, {"ok": True, "geraete": self.devices.list()}
            if path.startswith("/api/node/") and method == "POST":
                dev = self.authorize(token, origin, "node")
                b = body or {}
                if path == "/api/node/heartbeat":
                    return 200, {"ok": True, "knoten": self.nodes.heartbeat(dev, str(b.get("name", ""))[:40], b.get("info") or {})}
                if path == "/api/node/pull":
                    return 200, {"ok": True, "teil": self.nodes.pull(dev)}
                if path == "/api/node/push":
                    ok = self.nodes.push(dev, str(b.get("id", "")), b.get("counts") or {})
                    return (200 if ok else 400), {"ok": ok}
            return 404, {"ok": False, "fehler": "Unbekannte Adresse"}
        except HttpError as e:
            return e.code, {"ok": False, "fehler": str(e)}
        except ValueError as e:
            return 400, {"ok": False, "fehler": str(e)}
        except Exception as e:  # pragma: no cover
            return 500, {"ok": False, "fehler": f"Interner Fehler: {type(e).__name__}"}


def _handler(api: Api, hosts: set):
    class H(BaseHTTPRequestHandler):
        server_version = "CentPilotPlattform/" + __version__

        def log_message(self, fmt, *args):  # keine Inhalte ins Terminal
            pass

        def _cors(self):
            o = self.headers.get("Origin")
            if o and origin_allowed(o):
                self.send_header("Access-Control-Allow-Origin", o)
                self.send_header("Vary", "Origin")

        def _send(self, code: int, obj: Dict):
            raw = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self._cors()
            self.end_headers()
            self.wfile.write(raw)

        def _guard(self) -> bool:
            if self.headers.get("Host") not in hosts:
                self._send(403, {"ok": False, "fehler": "Falscher Host"})
                return False
            if not origin_allowed(self.headers.get("Origin")):
                self._send(403, {"ok": False, "fehler": "Herkunft nicht erlaubt"})
                return False
            return True

        def _token(self) -> Optional[str]:
            a = self.headers.get("Authorization") or ""
            return a[7:].strip() if a.startswith("Bearer ") else None

        def do_OPTIONS(self):
            if not self._guard():
                return
            self.send_response(204)
            self._cors()
            self.send_header("Access-Control-Allow-Methods", "GET, POST")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Access-Control-Max-Age", "600")
            self.end_headers()

        def do_GET(self):
            if self._guard():
                self._send(*api.handle("GET", self.path, None, self._token(), self.headers.get("Origin")))

        def do_POST(self):
            if not self._guard():
                return
            try:
                n = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                n = -1
            if not (self.headers.get("Content-Type") or "").startswith("application/json"):
                if 0 < n <= MAX_BODY:
                    self.rfile.read(n)  # Rest lesen, sonst bricht Windows die Verbindung vor der Antwort ab (WinError 10053)
                self._send(415, {"ok": False, "fehler": "Nur application/json"})
                return
            if n < 0:
                self._send(400, {"ok": False, "fehler": "Ungültige Länge"})
                return
            if n > MAX_BODY:
                self._send(413, {"ok": False, "fehler": "Anfrage zu groß"})
                return
            try:
                body = json.loads(self.rfile.read(n) or b"{}")
                if not isinstance(body, dict):
                    raise ValueError
            except ValueError:
                self._send(400, {"ok": False, "fehler": "Ungültiges JSON"})
                return
            self._send(*api.handle("POST", self.path, body, self._token(), self.headers.get("Origin")))

    return H


def make_server(port: int = PORT, guard: Optional[ResourceGuard] = None, api: Optional[Api] = None,
                host: str = HOST, cert: Optional[str] = None, key: Optional[str] = None, extra_hosts=()) -> HTTPServer:
    network = host != HOST
    if network and not (cert and key):
        raise ValueError("Netzwerk-Modus nur mit TLS-Zertifikat (--cert, --key).")
    api = api or Api(guard, network=network)
    api.network = network
    srv = ThreadingHTTPServer((host, port), None)
    srv.daemon_threads = True
    p = srv.server_address[1]
    hosts = {f"127.0.0.1:{p}", f"localhost:{p}"} | {f"{h}:{p}" for h in extra_hosts}
    srv.RequestHandlerClass = _handler(api, hosts)
    if network:
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.minimum_version = ssl.TLSVersion.TLSv1_2
        ctx.load_cert_chain(cert, key)
        srv.socket = ctx.wrap_socket(srv.socket, server_side=True)
    srv.api = api  # für Tests
    return srv


def serve(port: int = PORT, host: str = HOST, cert: Optional[str] = None, key: Optional[str] = None, extra_hosts=()):
    srv = make_server(port, host=host, cert=cert, key=key, extra_hosts=extra_hosts)
    proto = "https" if host != HOST else "http"
    print(f"CentPilot Plattform läuft auf {proto}://{host}:{srv.server_address[1]}"
          + (" (Heimnetz, nur mit Geräte-Schlüssel)" if host != HOST else " (nur dieser PC)") + ". Beenden mit Strg+C.")
    print("In der Entwickler-App: Mehr → Research Lab.")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("Beendet.")
    finally:
        srv.server_close()
