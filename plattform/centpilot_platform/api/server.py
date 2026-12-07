"""Lokale HTTP-Schnittstelle (nur Python-Standardbibliothek).

Sicherheit:
- lauscht nur auf 127.0.0.1 (nicht im Netzwerk erreichbar)
- prüft den Host-Header (Schutz gegen DNS-Rebinding)
- erlaubt Browser-Anfragen nur von CentPilot (GitHub Pages) und localhost (CORS)
- eine Aufgabe nach der anderen (kein Parallelbetrieb → keine Überlastung), feste Grenzen für Größe, Qubits, Shots, Zeit
- nimmt keine Finanzdaten an: Finanzfragen rechnen mit fiktiven Beispieldaten
"""
from __future__ import annotations

import json
import re
from http.server import BaseHTTPRequestHandler, HTTPServer
from typing import Dict, Optional, Tuple

from .. import __version__
from ..infrastructure.resources import ResourceGuard, detect_hardware, human_bytes
from ..intelligence import Budget, Orchestrator, Task, classify
from ..quantum import list_backends

PORT = 8765
HOST = "127.0.0.1"
MAX_BODY = 16 * 1024
MAX_QUBITS_API = 20
MAX_SHOTS_API = 100_000
MAX_SECONDS_API = 30.0
ALLOWED_ORIGINS = ("https://mrtdog1919.github.io",)
_LOCAL_ORIGIN = re.compile(r"^http://(localhost|127\.0\.0\.1)(:\d{1,5})?$")


def origin_allowed(origin: Optional[str]) -> bool:
    if origin is None:
        return True  # kein Browser (z. B. curl auf dem eigenen PC)
    return origin in ALLOWED_ORIGINS or bool(_LOCAL_ORIGIN.match(origin))


def _result_view(r) -> Dict:
    d = {"agent": r.agent, "art": r.kind, "status": r.status, "bestanden": r.passed, "zusammenfassung": r.summary,
         "sekunden": round(r.seconds, 3), "pruefungen": r.checks}
    data = r.data or {}
    if "laeufe" in data:
        d["laeufe"] = data["laeufe"]
        d["schaltung"] = data.get("info")
    if "markdown" in data:
        d["bericht"] = data["markdown"]
    if r.kind == "finanzen":
        d["daten"] = data
    if r.kind == "quantum_optimierung":
        d["vorher"], d["nachher"] = data.get("vorher"), data.get("nachher")
    return d


class Api:
    def __init__(self, guard: Optional[ResourceGuard] = None):
        self.guard = guard or ResourceGuard()

    def status(self) -> Dict:
        hw = detect_hardware().to_dict()
        return {"ok": True, "version": __version__, "hardware": hw, "erlaubt": human_bytes(self.guard.allowed_bytes()),
                "backends": list_backends(self.guard),
                "grenzen": {"qubits": MAX_QUBITS_API, "shots": MAX_SHOTS_API, "sekunden": MAX_SECONDS_API}}

    def _run(self, task: Task) -> Dict:
        o = Orchestrator(guard=self.guard)
        o.submit(task)
        return {"ok": True, "ergebnisse": [_result_view(r) for r in o.run()]}

    def ask(self, body: Dict) -> Dict:
        text = str(body.get("text", ""))[:300]
        task = classify(text, budget=Budget(max_seconds=MAX_SECONDS_API))
        task.payload.pop("state", None)  # nie Finanzdaten über die Schnittstelle
        return self._run(task)

    def research(self, body: Dict) -> Dict:
        tpl = str(body.get("vorlage", "ghz"))
        n = int(body.get("qubits", 3))
        shots = int(body.get("shots", 2000))
        if not 1 <= n <= MAX_QUBITS_API:
            raise ValueError(f"qubits muss zwischen 1 und {MAX_QUBITS_API} liegen")
        if not 1 <= shots <= MAX_SHOTS_API:
            raise ValueError(f"shots muss zwischen 1 und {MAX_SHOTS_API} liegen")
        payload = {"vorlage": tpl, "qubits": n, "shots": shots, "optimieren": bool(body.get("optimieren", False))}
        if body.get("rauschen"):
            payload["rauschen"] = {"p1": 0.01, "p2": 0.03, "readout": 0.02}
        return self._run(Task("quantum_research", payload, budget=Budget(max_seconds=MAX_SECONDS_API)))

    def handle(self, method: str, path: str, body: Optional[Dict]) -> Tuple[int, Dict]:
        try:
            if method == "GET" and path == "/api/status":
                return 200, self.status()
            if method == "POST" and path == "/api/ask":
                return 200, self.ask(body or {})
            if method == "POST" and path == "/api/research":
                return 200, self.research(body or {})
            return 404, {"ok": False, "fehler": "Unbekannte Adresse"}
        except ValueError as e:
            return 400, {"ok": False, "fehler": str(e)}
        except Exception as e:  # pragma: no cover
            return 500, {"ok": False, "fehler": f"Interner Fehler: {type(e).__name__}"}


def _handler(api: Api, port: int):
    hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}

    class H(BaseHTTPRequestHandler):
        server_version = "CentPilotPlattform/" + __version__

        def log_message(self, fmt, *args):  # ruhig: keine Anfragen ins Terminal (keine Inhalte protokollieren)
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

        def do_OPTIONS(self):
            if not self._guard():
                return
            self.send_response(204)
            self._cors()
            self.send_header("Access-Control-Allow-Methods", "GET, POST")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Access-Control-Max-Age", "600")
            self.end_headers()

        def do_GET(self):
            if self._guard():
                self._send(*api.handle("GET", self.path.split("?")[0], None))

        def do_POST(self):
            if not self._guard():
                return
            n = int(self.headers.get("Content-Length") or 0)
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
            self._send(*api.handle("POST", self.path.split("?")[0], body))

    return H


def make_server(port: int = PORT, guard: Optional[ResourceGuard] = None) -> HTTPServer:
    """Ein Thread, eine Aufgabe nach der anderen."""
    srv = HTTPServer((HOST, port), None)  # Handler wird gleich gesetzt (Port steht ggf. erst nach dem Binden fest)
    srv.RequestHandlerClass = _handler(Api(guard), srv.server_address[1])
    return srv


def serve(port: int = PORT):
    srv = make_server(port)
    print(f"CentPilot Plattform läuft auf http://127.0.0.1:{srv.server_address[1]} (nur dieser PC). Beenden mit Strg+C.")
    print("In der Entwickler-App: Mehr → Research Lab.")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("Beendet.")
    finally:
        srv.server_close()
