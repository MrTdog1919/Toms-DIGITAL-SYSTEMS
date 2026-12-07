"""Finanz-Analysen auf dem CentPilot-Datenformat (Backup-JSON: tx, recurring, incomes, debts, goals).

Nur lesen, nie schreiben. Läuft lokal. Die App (core.js) bleibt die maßgebliche Berechnung für Budget und Ampel;
diese Funktionen liefern zusätzliche Auswertungen und Szenarien.
"""
from __future__ import annotations

import math
from collections import defaultdict
from typing import Dict, List, Optional

MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"]


def eur(x: float) -> str:
    s = f"{abs(x):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return ("−" if x < 0 else "") + s + " €"


def month_label(m: str) -> str:
    return f"{MONATE[int(m[5:7]) - 1]} {m[:4]}"


def add_months(m: str, k: int) -> str:
    y, mo = int(m[:4]), int(m[5:7]) - 1 + k
    return f"{y + mo // 12:04d}-{mo % 12 + 1:02d}"


def demo_state() -> Dict:
    """Fiktive Beispieldaten (keine echten Personen oder Konten)."""
    tx = []
    n = 0

    def t(date, payee, amount, cat):
        nonlocal n
        n += 1
        tx.append({"id": f"t{n}", "date": date, "payee": payee, "purpose": "", "amount": amount, "ownCat": cat})
    for m, extra in (("2026-09", 0), ("2026-10", 40), ("2026-11", 95)):
        t(f"{m}-01", "Arbeitgeber Muster GmbH", 2400, "Gehalt")
        t(f"{m}-01", "Hausverwaltung Beispiel", -750, "Wohnen")
        t(f"{m}-02", "Musterbank AG", -150, "Kredit")
        t(f"{m}-03", "PODWELT GmbH", -10.99, "Streaming & Abos")
        t(f"{m}-05", "Fitness Muster", -29.90, "Freizeit")
        for d in ("04", "11", "18", "25"):
            t(f"{m}-{d}", "REWE Markt GmbH", -62.5, "Lebensmittel")
        t(f"{m}-14", "Tankstelle Beispiel", -55 - extra / 5, "Mobilität")
        t(f"{m}-20", "Onlineshop Muster", -40 - extra, "Shopping")
    return {
        "tx": tx,
        "recurring": [
            {"name": "Miete", "type": "Fixkosten", "cat": "Wohnen", "amount": 750, "interval": 1},
            {"name": "PODWELT", "type": "Abo", "cat": "Streaming & Abos", "amount": 10.99, "interval": 1, "nutzen": 6},
            {"name": "Fitness Muster", "type": "Abo", "cat": "Freizeit", "amount": 29.90, "interval": 1, "nutzen": 8},
            {"name": "Musik Muster", "type": "Abo", "cat": "Streaming & Abos", "amount": 9.99, "interval": 1, "nutzen": 7},
            {"name": "Cloud Muster", "type": "Abo", "cat": "Streaming & Abos", "amount": 2.99, "interval": 1, "nutzen": 4},
            {"name": "Zeitschrift Muster", "type": "Abo", "cat": "Freizeit", "amount": 7.50, "interval": 1, "nutzen": 2},
        ],
        "debts": [
            {"name": "Autokredit", "principal": 3000, "rate": 150, "zins": 6.9},
            {"name": "Ratenkauf Laptop", "principal": 600, "rate": 50, "zins": 0},
        ],
        "goals": [{"name": "Notgroschen", "target": 1500, "saved": 300, "due": "2027-06-30"}],
    }


def _cat(t: Dict) -> str:
    return t.get("ownCat") or ("Sonstige Einnahmen" if t.get("amount", 0) > 0 else "Unkategorisiert")


def analyse(state: Dict) -> Dict:
    txs = [t for t in state.get("tx", []) if t.get("date") and isinstance(t.get("amount"), (int, float))]
    months = sorted({t["date"][:7] for t in txs})
    inc = defaultdict(float)
    exp = defaultdict(float)
    cat_m: Dict[str, Dict[str, float]] = defaultdict(lambda: defaultdict(float))
    payee_m: Dict[str, Dict[str, List[float]]] = defaultdict(lambda: defaultdict(list))
    for t in txs:
        m = t["date"][:7]
        a = float(t["amount"])
        if a >= 0:
            inc[m] += a
        else:
            exp[m] += -a
            cat_m[_cat(t)][m] += -a
            payee_m[(t.get("payee") or "?").strip().lower()][m].append(-a)
    per_month = [{"monat": m, "einnahmen": round(inc[m], 2), "ausgaben": round(exp[m], 2),
                  "ueberschuss": round(inc[m] - exp[m], 2),
                  "sparquote": round((inc[m] - exp[m]) / inc[m], 3) if inc[m] > 0 else None} for m in months]
    total = sum(exp.values()) or 1.0
    cats = sorted(((c, sum(v.values())) for c, v in cat_m.items()), key=lambda x: -x[1])
    top = [{"kategorie": c, "summe": round(s, 2), "anteil": round(s / total, 3)} for c, s in cats[:5]]
    trend = []
    if len(months) >= 2:
        a, b = months[-2], months[-1]
        for c, v in cat_m.items():
            d = v.get(b, 0) - v.get(a, 0)
            if abs(d) >= 10:
                trend.append({"kategorie": c, "vorher": round(v.get(a, 0), 2), "jetzt": round(v.get(b, 0), 2), "differenz": round(d, 2)})
        trend.sort(key=lambda x: -x["differenz"])
    regular = []
    for p, mm in payee_m.items():
        if len(mm) >= 3:
            per = [sum(v) for v in mm.values()]
            avg = sum(per) / len(per)
            if avg > 0 and max(abs(x - avg) for x in per) <= 0.1 * avg:
                regular.append({"empfaenger": p, "monatlich": round(avg, 2), "monate": len(mm)})
    regular.sort(key=lambda x: -x["monatlich"])
    return {"monate": months, "pro_monat": per_month, "top_kategorien": top, "veraenderung": trend[:5], "regelmaessig": regular}


def summary_text(a: Dict) -> str:
    if not a["pro_monat"]:
        return "Keine Umsätze zum Auswerten."
    last = a["pro_monat"][-1]
    s = f"{month_label(last['monat'])}: {eur(last['einnahmen'])} rein, {eur(last['ausgaben'])} raus, Überschuss {eur(last['ueberschuss'])}."
    if a["veraenderung"] and a["veraenderung"][0]["differenz"] > 0:
        v = a["veraenderung"][0]
        s += f" Am stärksten gestiegen: {v['kategorie']} (+{eur(v['differenz'])})."
    return s


def debt_plan(debts: List[Dict], extra: float = 0.0, method: str = "schneeball", start: Optional[str] = None,
              max_months: int = 600) -> Dict:
    """Tilgungsplan. schneeball = kleinste Restschuld zuerst (schnelle Erfolge, gut für Motivation),
    lawine = höchster Zins zuerst (spart Zinsen). Frei werdende Raten wandern auf die nächste Schuld.
    Vergleich: ohne Änderung (jede Schuld nur mit ihrer Rate, keine Umschichtung)."""
    if method not in ("schneeball", "lawine"):
        raise ValueError("methode: schneeball oder lawine")
    if extra < 0:
        raise ValueError("extra muss ≥ 0 sein")
    start = start or "2027-01"
    items = [{"name": d.get("name", f"Schuld {i + 1}"), "rest": float(d.get("rest", d.get("principal", 0)) or 0),
              "rate": float(d.get("rate", 0) or 0), "zins": float(d.get("zins", 0) or 0)} for i, d in enumerate(debts)]
    items = [d for d in items if d["rest"] > 0]
    if not items:
        return {"text": "Keine offenen Schulden.", "monate": 0, "reihenfolge": [], "zinsen": 0.0}

    def simulate(extra_amt, rollover):
        rest = {d["name"]: d["rest"] for d in items}
        budget = sum(d["rate"] for d in items) + extra_amt
        done, interest, m = {}, 0.0, 0
        while any(v > 0.005 for v in rest.values()):
            if m >= max_months:
                return None, interest, done
            for d in items:
                if rest[d["name"]] > 0:
                    z = rest[d["name"]] * d["zins"] / 1200
                    rest[d["name"]] += z
                    interest += z
            pay_left = budget if rollover else None
            for d in items:
                r = rest[d["name"]]
                if r <= 0:
                    continue
                p = min(d["rate"], r)
                rest[d["name"]] -= p
                if rollover:
                    pay_left -= p
            if rollover and pay_left > 0:
                order = sorted([d for d in items if rest[d["name"]] > 0.005],
                               key=(lambda d: rest[d["name"]]) if method == "schneeball" else (lambda d: (-d["zins"], rest[d["name"]])))
                for d in order:
                    p = min(pay_left, rest[d["name"]])
                    rest[d["name"]] -= p
                    pay_left -= p
                    if pay_left <= 0:
                        break
            m += 1
            for d in items:
                if d["name"] not in done and rest[d["name"]] <= 0.005:
                    done[d["name"]] = m
        return m, interest, done

    base_m, base_i, base_done = simulate(0.0, False)
    plan_m, plan_i, plan_done = simulate(extra, True)
    if plan_m is None:
        return {"text": "Mit diesen Raten wird die Schuld nicht in 50 Jahren getilgt. Rate erhöhen.", "monate": None,
                "reihenfolge": [], "zinsen": round(plan_i, 2)}
    order = sorted(plan_done, key=lambda k: plan_done[k])
    text = (f"Schuldenfrei im {month_label(add_months(start, plan_m - 1))} ({plan_m} Monate, {method.capitalize()}"
            + (f", {eur(extra)} extra pro Monat" if extra else "") + ").")
    if base_m and base_m > plan_m:
        text += f" Das sind {base_m - plan_m} Monate früher als ohne Änderung"
        text += f" und {eur(base_i - plan_i)} weniger Zinsen." if base_i - plan_i >= 0.5 else "."
    text += " Reihenfolge: " + ", ".join(order) + "."
    return {"text": text, "methode": method, "extra": extra, "monate": plan_m, "monate_ohne_aenderung": base_m,
            "zinsen": round(plan_i, 2), "zinsen_ohne_aenderung": round(base_i, 2) if base_m else None,
            "reihenfolge": order, "fertig_nach_monaten": plan_done}


def scenario(state: Dict, monthly_change: float) -> Dict:
    """Was wäre, wenn jeden Monat X € mehr (positiv) oder weniger (negativ) übrig blieben?"""
    a = analyse(state)
    pm = a["pro_monat"][-3:]
    avg = sum(m["ueberschuss"] for m in pm) / len(pm) if pm else 0.0
    new = avg + monthly_change
    goals = []
    for g in state.get("goals", []):
        left = max(0.0, float(g.get("target", 0)) - float(g.get("saved", 0)))
        months = math.ceil(left / new) if new > 0 and left > 0 else (0 if left == 0 else None)
        goals.append({"ziel": g.get("name"), "offen": round(left, 2), "monate": months})
    text = f"Bisher blieben im Schnitt {eur(avg)} pro Monat übrig, mit der Änderung {eur(new)}."
    if goals and goals[0]["monate"] is not None:
        text += f" {goals[0]['ziel']} wäre in ca. {goals[0]['monate']} Monaten erreicht."
    elif goals:
        text += f" {goals[0]['ziel']} wäre so nicht erreichbar."
    return {"text": text, "ueberschuss_bisher": round(avg, 2), "ueberschuss_neu": round(new, 2), "ziele": goals}


def subscription_problem(state: Dict, budget: float) -> Dict:
    """Welche Abos behalten, damit die Summe ≤ Budget bleibt und der Nutzen (1–10, selbst bewertet) maximal ist?"""
    abos = [r for r in state.get("recurring", []) if r.get("type") == "Abo" and not r.get("cancelled")]
    if not abos:
        raise ValueError("Keine Abos vorhanden")
    if len(abos) > 10:
        abos = sorted(abos, key=lambda r: -float(r.get("amount", 0)))[:10]
    monthly = [float(r["amount"]) / max(1, int(r.get("interval", 1))) for r in abos]
    return {"kind": "knapsack", "name": f"Abos bis {eur(budget)}",
            "meta": {"values": [float(r.get("nutzen", 5)) for r in abos], "weights": [int(round(x)) for x in monthly],
                     "capacity": int(math.floor(budget)), "labels": [r["name"] for r in abos]}}
