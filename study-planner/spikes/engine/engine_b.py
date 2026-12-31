"""SPIKE, engine B: the scheduling model of the "DAPDS" article, solved exactly with integer programming (HiGHS, via scipy).

Reads problems as JSON from stdin and writes the answers to stdout; ab.ts calls it. One problem:
  days:   [{left, longest}]                      minutes for topics on a normal and on the longest day
  groups: [{subject, minutes, count, allowed}]   equal topics of one exam, with the day numbers they may go on
Three goals, one after the other; a later goal may never make an earlier one worse:
  1. least extra minutes   2. least subject mixing   3. fewest subjects that come back the next day
"""
import json
import sys
import time

import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp
from scipy.sparse import csr_matrix


def solve(problem, seconds):
    answer = solve_with(problem, seconds, problem["maxSubjects"])
    # The same last resort as engine A: a 4th subject only when there is no other way.
    return answer if answer["status"] != "infeasible" else solve_with(problem, seconds, problem["lastResortSubjects"])


def solve_with(problem, seconds, most):
    start = time.perf_counter()
    days, groups = problem["days"], problem["groups"]
    subjects = sorted({g["subject"] for g in groups})
    if not groups:
        return {"status": "optimal", "counts": [], "ms": 0}
    names = [("x", g, d) for g, group in enumerate(groups) for d in group["allowed"]]
    names += [("y", s, d) for s in subjects for d in range(len(days))]
    names += [("q", s, d) for s in subjects for d in range(len(days) - 1)]
    names += [(kind, d) for kind in ("extra", "mix") for d in range(len(days))]
    at = {name: i for i, name in enumerate(names)}
    low, high = np.zeros(len(names)), np.full(len(names), np.inf)
    whole = np.array([0 if n[0] in ("extra", "mix") else 1 for n in names])
    for name, i in at.items():
        if name[0] in ("y", "q"):
            high[i] = 1
        if name[0] == "x":
            high[i] = groups[name[1]]["count"]

    rows, lower, upper = [], [], []

    def add(terms, lo, hi):
        rows.append(terms)
        lower.append(lo)
        upper.append(hi)

    for g, group in enumerate(groups):
        add({at["x", g, d]: 1 for d in group["allowed"]}, group["count"], group["count"])
        for d in group["allowed"]:
            add({at["x", g, d]: 1, at["y", group["subject"], d]: -group["count"]}, -np.inf, 0)
    for d, day in enumerate(days):
        load = {at["x", g, d]: group["minutes"] for g, group in enumerate(groups) if d in group["allowed"]}
        add(load, 0, day["longest"])
        add({**load, at["extra", d]: -1}, -np.inf, day["left"])
        there = {at["y", s, d]: 1 for s in subjects}
        add(there, 0, most)
        add({**there, at["mix", d]: -1}, -np.inf, 1)
        if d + 1 < len(days):
            for s in subjects:
                add({at["y", s, d]: 1, at["y", s, d + 1]: 1, at["q", s, d]: -1}, -np.inf, 1)

    x, proven = None, True
    for goal in ("extra", "mix", "q"):
        cost = np.array([1.0 if n[0] == goal else 0.0 for n in names])
        matrix = csr_matrix(([v for r in rows for v in r.values()], ([i for i, r in enumerate(rows) for _ in r], [c for r in rows for c in r])), (len(rows), len(names)))
        r = milp(cost, integrality=whole, bounds=Bounds(low, high), constraints=LinearConstraint(matrix, lower, upper), options={"time_limit": seconds})
        if r.x is None:
            if x is None:
                return {"status": "infeasible" if r.status == 2 else "no answer in time", "counts": [], "ms": 1000 * (time.perf_counter() - start)}
            proven = False
            break
        x, proven = r.x, proven and r.status == 0
        add({i: 1 for i, n in enumerate(names) if n[0] == goal}, -np.inf, round(float(cost @ x)) + 1e-6)
    counts = [[[d, round(float(x[at["x", g, d]]))] for d in group["allowed"] if x[at["x", g, d]] > 0.5] for g, group in enumerate(groups)]
    return {"status": "optimal" if proven else "good, not proven", "counts": counts, "ms": 1000 * (time.perf_counter() - start)}


if __name__ == "__main__":
    data = json.load(sys.stdin)
    json.dump([solve(p, data["seconds"]) for p in data["problems"]], sys.stdout)
