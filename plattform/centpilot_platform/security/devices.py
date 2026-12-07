"""Geräte-Authentifizierung: Jedes Gerät (PC, iPhone, Android, Server) bekommt einen eigenen Schlüssel und eine Rolle.
Gespeichert wird nur ein gesalzener Hash (PBKDF2), nie der Schlüssel selbst. Schlüssel werden einmalig angezeigt."""
from __future__ import annotations

import hashlib
import hmac
import json
import secrets
import time
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Dict, List, Optional

ROLES: Dict[str, set] = {
    "admin": {"status", "run", "ask", "jobs", "usage", "devices", "node", "cloud"},
    "steuerung": {"status", "run", "ask", "jobs", "usage"},   # iPhone/Android: starten, überwachen, Ergebnisse
    "knoten": {"status", "node"},                              # Rechenknoten: nur Teilaufträge annehmen/abgeben
    "lesen": {"status", "jobs"},
}
_ITER = 120_000


@dataclass
class Device:
    id: str
    name: str
    role: str
    salt: str
    hash: str
    created: float
    last_seen: float = 0.0
    revoked: bool = False

    def public(self) -> Dict:
        return {"id": self.id, "name": self.name, "rolle": self.role, "seit": self.created,
                "zuletzt": self.last_seen, "gesperrt": self.revoked}


def _hash(token: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", token.encode(), bytes.fromhex(salt), _ITER).hex()


class DeviceRegistry:
    def __init__(self, path: Optional[Path] = None):
        from .secrets import data_dir
        self.path = Path(path) if path else data_dir() / "geraete.json"
        self.devices: Dict[str, Device] = {}
        if self.path.exists():
            try:
                for d in json.loads(self.path.read_text(encoding="utf-8")):
                    self.devices[d["id"]] = Device(**d)
            except (ValueError, KeyError, TypeError):
                # Beschädigt: beiseitelegen. Folge: alle Geräte-Schlüssel ungültig (sicherer Zustand), neu koppeln.
                self.devices = {}
                self.path.replace(self.path.with_name(f"geraete.defekt-{int(time.time())}.json"))
        self._cache: Dict[str, str] = {}  # Token-Prüfungen beschleunigen (nur im Speicher)

    def _save(self):
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps([asdict(d) for d in self.devices.values()], indent=1), encoding="utf-8")
        tmp.replace(self.path)

    def add(self, name: str, role: str) -> str:
        if role not in ROLES:
            raise ValueError(f"Rolle muss eine von {', '.join(ROLES)} sein")
        name = str(name)[:40] or "Gerät"
        dev_id = secrets.token_hex(4)
        token = f"cp_{dev_id}_{secrets.token_urlsafe(24)}"
        salt = secrets.token_hex(16)
        self.devices[dev_id] = Device(dev_id, name, role, salt, _hash(token, salt), time.time())
        self._save()
        return token  # nur einmal sichtbar

    def revoke(self, dev_id: str) -> bool:
        d = self.devices.get(dev_id)
        if not d:
            return False
        d.revoked = True
        self._cache = {k: v for k, v in self._cache.items() if v != dev_id}
        self._save()
        return True

    def verify(self, token: Optional[str]) -> Optional[Device]:
        if not token or not token.startswith("cp_"):
            return None
        if token in self._cache:
            d = self.devices.get(self._cache[token])
            return d if d and not d.revoked else None
        parts = token.split("_", 2)
        d = self.devices.get(parts[1]) if len(parts) == 3 else None
        if not d or d.revoked or not hmac.compare_digest(_hash(token, d.salt), d.hash):
            return None
        self._cache[token] = d.id
        d.last_seen = time.time()
        return d

    @staticmethod
    def allowed(role: str, action: str) -> bool:
        return action in ROLES.get(role, set())

    def list(self) -> List[Dict]:
        return [d.public() for d in self.devices.values()]
