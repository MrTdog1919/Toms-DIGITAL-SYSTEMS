"""Quantenalgorithmen-Bibliothek. Jeder Algorithmus: Eingabeprüfung, ausführbare Schaltung, Messung,
Laufzeit und ehrlicher Vergleich mit dem klassischen Verfahren (Art der Berechnung immer angegeben).

Arten (für Bericht und Dashboard):
  klassisch            – normale Rechnung
  quantensimulation    – Quantenschaltung auf einem klassischen Simulator
  quanteninspiriert    – klassisches Verfahren nach quantenphysikalischem Vorbild (z. B. SQA)
  quantenhardware      – echter Quantencomputer (nur über freigegebene Cloud-Anbieter, standardmäßig aus)
"""
from .blocks import mcz, qft_circuit
from .grover import grover, grover_circuit
from .shor import shor, order_finding_circuit
from .qml import qml_classifier
from .annealing import AnnealingProvider, SimulatedAnnealer, SimulatedQuantumAnnealer, list_annealers
from .registry import ALGORITHMEN, run_algorithm, benchmark_all

ARTEN = ("klassisch", "quantensimulation", "quanteninspiriert", "quantenhardware")

__all__ = ["mcz", "qft_circuit", "grover", "grover_circuit", "shor", "order_finding_circuit", "qml_classifier",
           "AnnealingProvider", "SimulatedAnnealer", "SimulatedQuantumAnnealer", "list_annealers",
           "ALGORITHMEN", "run_algorithm", "benchmark_all", "ARTEN"]
