"""Verteilte Rechenknoten (Entwurf, lauffähig im Heimnetz/auf einem PC): Schüsse (Shots) einer Simulation werden
auf mehrere Knoten verteilt. Handys sind Steuerung, keine Rechenknoten (die App kann kein Python ausführen)."""
from .manager import NodeManager, split_shots
from .worker import run_worker

__all__ = ["NodeManager", "split_shots", "run_worker"]
