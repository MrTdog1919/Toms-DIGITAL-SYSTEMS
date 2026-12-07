"""Geheimnisse (z. B. spätere Cloud-Schlüssel): nie im Repo. Reihenfolge: Umgebungsvariable CP_<NAME>,
dann der Schlüsselbund des Betriebssystems (Paket `keyring`, optional). Es gibt bewusst keine Datei-Ablage."""
from __future__ import annotations

import os
from pathlib import Path
from typing import Optional

SERVICE = "centpilot-plattform"


def data_dir() -> Path:
    base = os.environ.get("CP_PLATTFORM_DATA")
    p = Path(base) if base else Path.home() / ".centpilot" / "plattform"
    p.mkdir(parents=True, exist_ok=True)
    return p


def get_secret(name: str) -> Optional[str]:
    v = os.environ.get("CP_" + name.upper())
    if v:
        return v
    try:
        import keyring  # type: ignore
        return keyring.get_password(SERVICE, name)
    except Exception:
        return None


def set_secret(name: str, value: str) -> bool:
    """Speichert im Schlüsselbund (Windows: Anmeldeinformationsverwaltung). False, wenn keyring fehlt."""
    try:
        import keyring  # type: ignore
        keyring.set_password(SERVICE, name, value)
        return True
    except Exception:
        return False


KNOWN_SECRETS = ("IBM_QUANTUM_TOKEN", "AZURE_QUANTUM_CONNECTION")


def redact(text: str) -> str:
    """Entfernt bekannte Geheimnisse und typische Schlüsselmuster aus Texten, bevor sie angezeigt oder protokolliert werden."""
    out = str(text)
    for name in KNOWN_SECRETS:
        v = get_secret(name)
        if v and len(v) >= 6:
            out = out.replace(v, "***")
    import re
    out = re.sub(r"(?i)(token|apikey|api_key|accountkey|sharedaccesskey|secret|password)=([^;&\s]+)", r"\1=***", out)
    out = re.sub(r"\bcp_[0-9a-f]{8}_[A-Za-z0-9_-]{20,}", "cp_***", out)
    return out
