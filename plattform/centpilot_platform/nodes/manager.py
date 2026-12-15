"""Knoten-Verwaltung: Anmeldung (nur mit Geräte-Schlüssel der Rolle „knoten“), Herzschlag, Teilaufträge,
Lastverteilung und Fehlerbehandlung (nicht abgeholte oder verlorene Teile rechnet der PC selbst)."""
from __future__ import annotations

import threading
import time
import uuid
from typing import Dict, List, Optional

HEARTBEAT_TIMEOUT = 30.0


def split_shots(shots: int, weights: List[float]) -> List[int]:
    """Shots proportional zur Leistung aufteilen (Summe bleibt exakt gleich)."""
    if shots < 1 or not weights or any(w <= 0 for w in weights):
        raise ValueError("shots ≥ 1 und positive Gewichte nötig")
    tot = sum(weights)
    parts = [int(shots * w / tot) for w in weights]
    for i in range(shots - sum(parts)):
        parts[i % len(parts)] += 1
    return parts


class NodeManager:
    def __init__(self, clock=time.time):
        self.clock = clock
        self.nodes: Dict[str, Dict] = {}
        self.shards: Dict[str, Dict] = {}
        self.lock = threading.Lock()

    # ---- Knoten ----
    def heartbeat(self, device_id: str, name: str, info: Dict) -> Dict:
        with self.lock:
            n = self.nodes.setdefault(device_id, {"id": device_id, "name": name, "seit": self.clock()})
            n.update(name=name, zuletzt=self.clock(), kerne=int(info.get("kerne", 1) or 1),
                     ram_gb=info.get("ram_gb"), max_qubits=int(info.get("max_qubits", 20) or 20), typ=info.get("typ", "pc"))
            return n

    def active(self) -> List[Dict]:
        now = self.clock()
        return [n for n in self.nodes.values() if now - n.get("zuletzt", 0) <= HEARTBEAT_TIMEOUT]

    # ---- Teilaufträge ----
    def create_shards(self, circuit: Dict, shots: int, seed: int, include_local: bool = True) -> List[Dict]:
        nodes = [n for n in self.active() if n["max_qubits"] >= circuit["num_qubits"]]
        weights = ([1.0] if include_local else []) + [float(n["kerne"]) / 4 for n in nodes]
        if not weights:
            weights = [1.0]
            include_local = True
        parts = split_shots(shots, weights)
        out = []
        with self.lock:
            for i, k in enumerate(parts):
                if k == 0:
                    continue
                sid = uuid.uuid4().hex[:8]
                target = "lokal" if include_local and i == 0 else nodes[i - (1 if include_local else 0)]["id"]
                sh = {"id": sid, "ziel": target, "circuit": circuit, "shots": k, "seed": seed + i, "status": "offen",
                      "erstellt": self.clock()}
                self.shards[sid] = sh
                out.append(sh)
        return out

    def pull(self, device_id: str) -> Optional[Dict]:
        with self.lock:
            for sh in self.shards.values():
                if sh["status"] == "offen" and sh["ziel"] == device_id:
                    sh["status"] = "abgeholt"
                    sh["abgeholt"] = self.clock()
                    return {k: sh[k] for k in ("id", "circuit", "shots", "seed")}
        return None

    def push(self, device_id: str, shard_id: str, counts: Dict[str, int]) -> bool:
        with self.lock:
            sh = self.shards.get(shard_id)
            if not sh or sh["ziel"] != device_id or sh["status"] == "fertig":
                return False
            if not isinstance(counts, dict) or sum(int(v) for v in counts.values()) != sh["shots"]:
                sh["status"] = "offen"  # ungültig → wird neu vergeben bzw. lokal gerechnet
                return False
            n = int(sh["circuit"]["num_qubits"])
            if any(len(k) != n or set(k) - {"0", "1"} for k in counts):
                sh["status"] = "offen"
                return False
            sh.update(status="fertig", counts={k: int(v) for k, v in counts.items()}, von=device_id)
            return True

    def take_back(self, shard_id: str):
        """Fehlerbehandlung: Teil wird lokal gerechnet (Knoten zu langsam oder weg)."""
        with self.lock:
            sh = self.shards.get(shard_id)
            if sh and sh["status"] != "fertig":
                sh["ziel"] = "lokal"
                sh["status"] = "offen"

    def status(self) -> Dict:
        return {"knoten": self.active(), "teilauftraege_offen": sum(1 for s in self.shards.values() if s["status"] != "fertig")}
