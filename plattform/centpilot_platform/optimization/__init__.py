"""Gemeinsame Optimierungsschnittstelle: klassische Referenz zuerst, dann QAOA/VQE im Simulator, ehrlicher Vergleich."""
from .problem import QUBO, maxcut, knapsack, number_partition, knapsack_check
from .classical import Solution, exact, simulated_annealing, greedy_local, solve_classical
from .quantum import QuantumSolution, qaoa, vqe, qaoa_circuit, vqe_circuit
from .pipeline import Report, optimize, suitability

__all__ = ["QUBO", "maxcut", "knapsack", "number_partition", "knapsack_check", "Solution", "exact",
           "simulated_annealing", "greedy_local", "solve_classical", "QuantumSolution", "qaoa", "vqe",
           "qaoa_circuit", "vqe_circuit", "Report", "optimize", "suitability"]
