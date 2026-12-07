"""KI-Steuerung: Klassifizierung, Agenten, Budgets, Schleifenschutz, Qualitätsprüfung, Finanz-Rechnungen."""
import math
import tempfile
import os
import json
import unittest

import numpy as np

from centpilot_platform.infrastructure.resources import ResourceGuard
from centpilot_platform.intelligence import (Budget, Orchestrator, Task, classify, finance, optimize_circuit, qft)
from centpilot_platform.intelligence.agents import Agent
from centpilot_platform.intelligence.tasks import AgentOutput
from centpilot_platform.quantum import Circuit, StateVectorSimulator

SV = StateVectorSimulator()


class TestClassify(unittest.TestCase):
    def test_routes(self):
        cases = {
            "Analysiere meine Ausgaben": ("finanzen", "analyse"),
            "Schuldenplan mit 50 € extra": ("finanzen", "schulden"),
            "Welche Abos soll ich bei 25 € Budget behalten?": ("finanzen", "abo_auswahl"),
            "Was wäre wenn ich 80 € mehr spare": ("finanzen", "szenario"),
            "GHZ-Schaltung mit 5 Qubits": ("quantum_research", None),
            "MaxCut mit QAOA": ("klassische_optimierung", None),
        }
        for text, (kind, action) in cases.items():
            t = classify(text)
            self.assertEqual(t.kind, kind, text)
            if action:
                self.assertEqual(t.payload["aktion"], action, text)
        self.assertEqual(classify("Schuldenplan mit 50 € extra").payload["extra"], 50)
        self.assertEqual(classify("GHZ-Schaltung mit 5 Qubits").payload["qubits"], 5)
        self.assertEqual(classify("Schulden Lawine").payload["methode"], "lawine")

    def test_unknown(self):
        with self.assertRaises(ValueError):
            classify("Wie wird das Wetter?")


class TestFinance(unittest.TestCase):
    def test_analyse_demo(self):
        a = finance.analyse(finance.demo_state())
        self.assertEqual(a["monate"], ["2026-09", "2026-10", "2026-11"])
        nov = a["pro_monat"][-1]
        self.assertAlmostEqual(nov["einnahmen"], 2400)
        self.assertAlmostEqual(nov["einnahmen"] - nov["ausgaben"], nov["ueberschuss"], places=2)
        self.assertEqual(a["veraenderung"][0]["kategorie"], "Shopping")
        self.assertTrue(any(r["empfaenger"] == "hausverwaltung beispiel" for r in a["regelmaessig"]))

    def test_debt_plan_simple_no_interest(self):
        p = finance.debt_plan([{"name": "A", "principal": 300, "rate": 100}], start="2027-01")
        self.assertEqual(p["monate"], 3)
        self.assertEqual(p["zinsen"], 0)
        self.assertIn("März 2027", p["text"])

    def test_debt_plan_rollover_and_extra(self):
        debts = [{"name": "Klein", "principal": 200, "rate": 50}, {"name": "Groß", "principal": 1000, "rate": 50}]
        base = finance.debt_plan(debts)
        self.assertEqual(base["monate_ohne_aenderung"], 20)
        self.assertEqual(base["reihenfolge"][0], "Klein")
        # Umschichtung: 4 Monate 100 €, danach 100 € auf Groß → 1200 € / 100 € = 12 Monate
        self.assertEqual(base["monate"], 12)
        self.assertLess(finance.debt_plan(debts, extra=100)["monate"], base["monate"])

    def test_avalanche_saves_interest(self):
        debts = [{"name": "Teuer", "principal": 2000, "rate": 60, "zins": 15}, {"name": "Billig", "principal": 500, "rate": 60, "zins": 1}]
        sb = finance.debt_plan(debts, extra=100, method="schneeball")
        lw = finance.debt_plan(debts, extra=100, method="lawine")
        self.assertLess(lw["zinsen"], sb["zinsen"])
        # Lawine steckt das Extra in die teure Schuld → die billige wird später fertig als beim Schneeball
        self.assertGreater(lw["fertig_nach_monaten"]["Billig"], sb["fertig_nach_monaten"]["Billig"])

    def test_debt_never_paid(self):
        p = finance.debt_plan([{"name": "X", "principal": 1000, "rate": 5, "zins": 20}])
        self.assertIsNone(p["monate"])

    def test_scenario(self):
        s = finance.scenario(finance.demo_state(), 100)
        self.assertAlmostEqual(s["ueberschuss_neu"] - s["ueberschuss_bisher"], 100, places=2)

    def test_subscription_choice_respects_budget(self):
        o = Orchestrator()
        res = o.ask("Welche Abos behalten bei 30 € Budget?")
        self.assertEqual([r.kind for r in res], ["finanzen", "klassische_optimierung"])
        self.assertTrue(all(r.passed for r in res))
        z = res[1].data["bericht"]["zusatz"]
        self.assertTrue(z["zulaessig"])
        self.assertLessEqual(z["gewicht"], 30)


class TestQuantumAgents(unittest.TestCase):
    def test_qft_is_dft(self):
        n = 3
        N = 2 ** n
        c = qft(n)
        U = np.array([SV.statevector(_basis(n, k).__class__.from_dict({**_basis(n, k).to_dict(), "instructions": _basis(n, k).to_dict()["instructions"] + c.to_dict()["instructions"]})) for k in range(N)]).T
        F = np.array([[np.exp(2j * np.pi * j * k / N) for k in range(N)] for j in range(N)]) / math.sqrt(N)
        ph = U[0, 0] / F[0, 0]
        self.assertTrue(np.allclose(U, ph * F, atol=1e-9))

    def test_circuit_optimizer(self):
        c = Circuit(2).h(0).h(0).rz(0.3, 1).rz(0.4, 1).cx(0, 1).cx(0, 1).s(0).sdg(0).x(1).id(0)
        o, steps = optimize_circuit(c)
        self.assertEqual([(i.name, i.qubits) for i in o.instructions], [("rz", (1,)), ("x", (1,))])
        self.assertAlmostEqual(o.instructions[0].params[0], 0.7)
        self.assertTrue(np.allclose(SV.statevector(c), SV.statevector(o)))
        # nicht benachbart (CNOT dazwischen) → nichts kürzen
        c2 = Circuit(2).h(0).cx(0, 1).h(0)
        self.assertEqual(len(optimize_circuit(c2)[0].instructions), 3)

    def test_research_with_followup_and_quality(self):
        res = Orchestrator().ask("GHZ-Schaltung mit 4 Qubits")
        self.assertEqual(res[0].agent, "Quantum Research Agent")
        self.assertTrue(res[0].passed, res[0].checks)
        self.assertEqual(res[1].kind, "quantum_optimierung")
        self.assertTrue(res[1].passed, res[1].checks)


class LoopAgent(Agent):
    """Böswilliger Test-Agent: erzeugt immer neue Folgeaufgaben."""
    name, handles = "Loop", ("finanzen",)

    def run(self, task, guard, deadline):
        return AgentOutput({"x": 1.0}, "noch eine", followups=[Task("finanzen", {}) for _ in range(5)])


class CostlyAgent(Agent):
    name, handles = "Teuer", ("finanzen",)

    def run(self, task, guard, deadline):
        return AgentOutput({"x": 1.0}, "nutzt KI", ai_calls=1)


class SlowAgent(Agent):
    name, handles = "Langsam", ("quantum_research",)

    def run(self, task, guard, deadline):
        import time
        while True:
            time.sleep(0.01)
            deadline.check()


class TestSafety(unittest.TestCase):
    def test_no_endless_loops(self):
        o = Orchestrator(agents=[LoopAgent()], max_depth=2)
        o.submit(Task("finanzen", {}, budget=Budget(max_followups=5)))
        res = o.run()
        self.assertLessEqual(len(res), 1 + 5 + 25)
        self.assertLessEqual(len(res), 12 + 1)  # Aufgabengrenze greift

    def test_ai_call_budget(self):
        o = Orchestrator(agents=[CostlyAgent()])
        o.submit(Task("finanzen", {}))
        self.assertEqual(o.run()[0].status, "budget")

    def test_time_budget(self):
        o = Orchestrator(agents=[SlowAgent()])
        o.submit(Task("quantum_research", {}, budget=Budget(max_seconds=0.05)))
        self.assertEqual(o.run()[0].status, "budget")

    def test_memory_budget(self):
        o = Orchestrator(guard=ResourceGuard(available_bytes=1 << 30))
        o.submit(Task("quantum_research", {"vorlage": "qft", "qubits": 20, "optimieren": False},
                      budget=Budget(max_memory_bytes=1 << 20)))
        r = o.run()[0]
        self.assertEqual(r.status, "ok")
        self.assertTrue(all("uebersprungen" in x for x in r.data["laeufe"]))  # alles zu groß → nichts gerechnet

    def test_errors_are_caught(self):
        o = Orchestrator()
        o.submit(Task("klassische_optimierung", {}))
        r = o.run()[0]
        self.assertEqual(r.status, "fehler")

    def test_priority_order_and_log(self):
        with tempfile.TemporaryDirectory() as d:
            log = os.path.join(d, "log.jsonl")
            o = Orchestrator(log_path=log)
            o.submit(Task("finanzen", {"aktion": "analyse"}, priority=7))
            o.submit(Task("finanzen", {"aktion": "szenario", "aenderung": 10}, priority=1))
            res = o.run()
            self.assertEqual(res[0].data.get("ueberschuss_neu") is not None, True)
            with open(log, encoding="utf-8") as f:
                lines = [json.loads(x) for x in f]
            self.assertEqual(len(lines), 2)


def _basis(n, k):
    c = Circuit(n)
    for q in range(n):
        if (k >> q) & 1:
            c.x(q)
    return c


if __name__ == "__main__":
    unittest.main()
