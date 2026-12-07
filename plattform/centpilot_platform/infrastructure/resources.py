"""Hardware erkennen, RAM/CPU beobachten, Speicherbedarf vorab berechnen, Überlastung verhindern.

Ohne Zusatzpakete lauffähig (Windows, Linux, macOS). Mit `psutil` (optional) werden RAM- und CPU-Werte genauer.
GPU: wird nur erkannt und gemeldet. Aktiv wird sie erst nach einem erfolgreichen Funktionstest (gpu_selftest).
"""
from __future__ import annotations

import ctypes
import os
import platform as _pf
import shutil
import subprocess
from dataclasses import dataclass, asdict
from typing import Dict, Optional

GB = 1024 ** 3


class ResourceError(RuntimeError):
    """Aufgabe würde den Rechner überlasten – wird vorher abgelehnt."""


# ---------- Erkennung ----------
def _cpu_name() -> str:
    if os.name == "nt":
        try:
            import winreg  # type: ignore
            k = winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"HARDWARE\DESCRIPTION\System\CentralProcessor\0")
            return str(winreg.QueryValueEx(k, "ProcessorNameString")[0]).strip()
        except Exception:
            pass
    try:
        with open("/proc/cpuinfo", encoding="utf-8") as f:
            for line in f:
                if line.lower().startswith("model name"):
                    return line.split(":", 1)[1].strip()
    except OSError:
        pass
    return _pf.processor() or _pf.machine() or "unbekannt"


def intel_generation(cpu_name: str) -> Optional[int]:
    """Intel-Core-Generation aus dem Modellnamen ableiten, z. B. 'i5-8400' → 8, 'i5-12400F' → 12, 'i5-4690K' → 4."""
    import re
    m = re.search(r"i[3579]-(\d{4,5})", cpu_name)
    if not m:
        return None
    num = m.group(1)
    return int(num[:2]) if len(num) == 5 else int(num[0])


def _memory() -> Dict[str, Optional[int]]:
    try:
        import psutil  # type: ignore
        vm = psutil.virtual_memory()
        return {"total": int(vm.total), "available": int(vm.available)}
    except Exception:
        pass
    if os.name == "nt":
        class MS(ctypes.Structure):
            _fields_ = [("dwLength", ctypes.c_ulong), ("dwMemoryLoad", ctypes.c_ulong),
                        ("ullTotalPhys", ctypes.c_ulonglong), ("ullAvailPhys", ctypes.c_ulonglong),
                        ("ullTotalPageFile", ctypes.c_ulonglong), ("ullAvailPageFile", ctypes.c_ulonglong),
                        ("ullTotalVirtual", ctypes.c_ulonglong), ("ullAvailVirtual", ctypes.c_ulonglong),
                        ("sullAvailExtendedVirtual", ctypes.c_ulonglong)]
        ms = MS()
        ms.dwLength = ctypes.sizeof(MS)
        if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(ms)):  # type: ignore[attr-defined]
            return {"total": int(ms.ullTotalPhys), "available": int(ms.ullAvailPhys)}
    try:
        info = {}
        with open("/proc/meminfo", encoding="utf-8") as f:
            for line in f:
                k, v = line.split(":", 1)
                info[k] = int(v.split()[0]) * 1024
        return {"total": info.get("MemTotal"), "available": info.get("MemAvailable", info.get("MemFree"))}
    except OSError:
        return {"total": None, "available": None}


def cpu_load_percent() -> Optional[float]:
    try:
        import psutil  # type: ignore
        return float(psutil.cpu_percent(interval=0.2))
    except Exception:
        pass
    try:
        return round(os.getloadavg()[0] / (os.cpu_count() or 1) * 100, 1)
    except (OSError, AttributeError):
        return None


def detect_gpu() -> Dict:
    """Nur erkennen (nvidia-smi). Keine CUDA-Abhängigkeit."""
    out = {"gefunden": False, "name": None, "speicher_mb": None, "treiber": None, "aktiv": False,
           "hinweis": "Keine NVIDIA-GPU erkannt oder nvidia-smi fehlt."}
    exe = shutil.which("nvidia-smi")
    if not exe:
        return out
    try:
        r = subprocess.run([exe, "--query-gpu=name,memory.total,driver_version", "--format=csv,noheader,nounits"],
                           capture_output=True, text=True, timeout=5)
        line = r.stdout.strip().splitlines()[0]
        name, mem, drv = [p.strip() for p in line.split(",")]
        out.update(gefunden=True, name=name, speicher_mb=int(float(mem)), treiber=drv,
                   hinweis="GPU erkannt, aber nicht aktiv. Erst nach erfolgreichem Funktionstest (gpu_selftest) nutzbar.")
    except Exception as e:  # pragma: no cover - hängt vom Rechner ab
        out["hinweis"] = f"nvidia-smi nicht auswertbar: {e}"
    return out


def gpu_selftest() -> Dict:
    """Prüft, ob Qiskit Aer eine GPU anbietet und eine Bell-Schaltung dort richtig rechnet.
    Ergebnis 'ok' = GPU darf genutzt werden. Ohne qiskit-aer-gpu: sauberer Hinweis, CPU bleibt Standard."""
    try:
        from qiskit_aer import AerSimulator  # type: ignore
        from qiskit import QuantumCircuit  # type: ignore
    except Exception:
        return {"ok": False, "grund": "qiskit-aer nicht installiert – CPU bleibt Standard."}
    try:
        if "GPU" not in AerSimulator().available_devices():
            return {"ok": False, "grund": "Qiskit Aer bietet keine GPU an (Paket qiskit-aer-gpu fehlt oder Treiber passt nicht)."}
        qc = QuantumCircuit(2)
        qc.h(0); qc.cx(0, 1); qc.measure_all()
        counts = AerSimulator(device="GPU").run(qc, shots=2000, seed_simulator=1).result().get_counts()
        good = set(counts) <= {"00", "11"} and abs(counts.get("00", 0) - 1000) < 150
        return {"ok": bool(good), "grund": "Bell-Test auf GPU bestanden." if good else f"Bell-Test falsch: {counts}"}
    except Exception as e:  # pragma: no cover
        return {"ok": False, "grund": f"GPU-Test fehlgeschlagen: {e}"}


@dataclass
class HardwareInfo:
    system: str
    cpu: str
    cpu_generation: Optional[int]
    cores: int
    ram_total_gb: Optional[float]
    ram_available_gb: Optional[float]
    cpu_load_percent: Optional[float]
    gpu: Dict

    def to_dict(self):
        return asdict(self)


def detect_hardware() -> HardwareInfo:
    cpu = _cpu_name()
    mem = _memory()
    return HardwareInfo(
        system=f"{_pf.system()} {_pf.release()}",
        cpu=cpu,
        cpu_generation=intel_generation(cpu),
        cores=os.cpu_count() or 1,
        ram_total_gb=round(mem["total"] / GB, 1) if mem["total"] else None,
        ram_available_gb=round(mem["available"] / GB, 1) if mem["available"] else None,
        cpu_load_percent=cpu_load_percent(),
        gpu=detect_gpu(),
    )


# ---------- Speicherbedarf ----------
COMPLEX_BYTES = 16
WORK_FACTOR = 3  # Zustand + Zwischenergebnis + Reserve


def estimate_bytes(method: str, num_qubits: int) -> int:
    n = num_qubits
    if method in ("statevector", "cp-statevector", "qiskit-aer", "qulacs"):
        return WORK_FACTOR * COMPLEX_BYTES * (2 ** n)
    if method in ("density", "cp-density"):
        return WORK_FACTOR * COMPLEX_BYTES * (4 ** n)
    if method in ("stabilizer", "cp-stabilizer"):
        return 4 * (2 * n + 1) * n + 1024
    raise ValueError(f"Unbekanntes Verfahren: {method}")


def human_bytes(b: float) -> str:
    for unit in ("B", "KB", "MB", "GB", "TB"):
        if b < 1024 or unit == "TB":
            return f"{b:.1f} {unit}" if unit != "B" else f"{int(b)} B"
        b /= 1024
    return f"{b:.1f} TB"


class ResourceGuard:
    """Lässt nur Simulationen zu, die in den erlaubten Anteil des freien Arbeitsspeichers passen.

    fraction: Anteil des aktuell freien RAM, den eine Simulation nutzen darf (Standard 50 %).
    cap_bytes: feste Obergrenze, z. B. für Tests oder um den Rechner bewusst zu schonen.
    available_bytes: zum Testen fest vorgeben; sonst wird der Rechner gefragt.
    """

    def __init__(self, fraction: float = 0.5, cap_bytes: Optional[int] = None, available_bytes: Optional[int] = None):
        if not 0 < fraction <= 0.9:
            raise ValueError("fraction muss zwischen 0 und 0,9 liegen")
        self.fraction = fraction
        self.cap_bytes = cap_bytes
        self._available = available_bytes

    def available_bytes(self) -> int:
        if self._available is not None:
            return self._available
        a = _memory()["available"]
        return int(a) if a else 2 * GB  # vorsichtiger Standard, wenn nichts messbar ist

    def allowed_bytes(self) -> int:
        a = int(self.available_bytes() * self.fraction)
        return min(a, self.cap_bytes) if self.cap_bytes else a

    def fits(self, method: str, num_qubits: int) -> bool:
        return estimate_bytes(method, num_qubits) <= self.allowed_bytes()

    def check(self, method: str, num_qubits: int) -> int:
        need = estimate_bytes(method, num_qubits)
        allowed = self.allowed_bytes()
        if need > allowed:
            raise ResourceError(
                f"{num_qubits} Qubits mit {method} brauchen ca. {human_bytes(need)}, erlaubt sind {human_bytes(allowed)}. "
                f"Weniger Qubits wählen, eine Clifford-Schaltung (Stabilizer) nutzen oder Programme schließen.")
        return need

    def max_qubits(self, method: str, limit: int = 64) -> int:
        best = 0
        for n in range(1, limit + 1):
            if self.fits(method, n):
                best = n
            else:
                break
        return best
