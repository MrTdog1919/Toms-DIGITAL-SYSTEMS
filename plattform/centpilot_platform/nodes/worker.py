"""Rechenknoten-Programm: holt Teilaufträge beim CentPilot-PC ab, rechnet sie lokal und liefert die Zählwerte zurück.
Aufruf: python -m centpilot_platform node --server http://127.0.0.1:8765 --schluessel cp_…
Im Heimnetz nur mit https (serve --netz mit Zertifikat)."""
from __future__ import annotations

import json
import os
import time
import urllib.request
from typing import Optional

from ..infrastructure.resources import ResourceGuard, detect_hardware
from ..quantum import Circuit, run


def _req(server: str, path: str, token: str, body: Optional[dict] = None, timeout: float = 30):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(server.rstrip("/") + path, data=data, method="POST" if data else "GET",
                               headers={"Content-Type": "application/json", "Authorization": "Bearer " + token})
    with urllib.request.urlopen(r, timeout=timeout) as resp:
        return json.loads(resp.read() or b"{}")


def run_worker(server: str, token: str, name: str = "", once: bool = False, poll: float = 2.0, max_loops: int = 10 ** 9):
    if not (server.startswith("http://127.0.0.1") or server.startswith("http://localhost") or server.startswith("https://")):
        raise ValueError("Unverschlüsselt nur zum eigenen PC (127.0.0.1). Im Netzwerk https verwenden.")
    hw = detect_hardware()
    g = ResourceGuard()
    info = {"kerne": hw.cores, "ram_gb": hw.ram_available_gb, "max_qubits": g.max_qubits("statevector"), "typ": "pc"}
    name = name or os.environ.get("COMPUTERNAME") or "Knoten"
    done = 0
    for _ in range(max_loops):
        _req(server, "/api/node/heartbeat", token, {"name": name, "info": info})
        job = _req(server, "/api/node/pull", token, {}).get("teil")
        if job:
            r = run(Circuit.from_dict(job["circuit"]), shots=job["shots"], seed=job["seed"], guard=g, max_seconds=60)
            _req(server, "/api/node/push", token, {"id": job["id"], "counts": r.counts})
            done += 1
        if once:
            break
        if not job:
            time.sleep(poll)
    return done
