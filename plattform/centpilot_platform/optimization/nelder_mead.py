"""Kleiner Nelder-Mead-Optimierer (ohne SciPy), für die Parameter von QAOA und VQE."""
from __future__ import annotations

from typing import Callable, Optional, Tuple

import numpy as np


def minimize(f: Callable[[np.ndarray], float], x0, step: float = 0.4, max_evals: int = 400, tol: float = 1e-7,
             deadline_check: Optional[Callable[[], None]] = None) -> Tuple[np.ndarray, float, int]:
    x0 = np.asarray(x0, float)
    n = len(x0)
    pts = [x0] + [x0 + step * np.eye(n)[i] for i in range(n)]
    vals = [f(p) for p in pts]
    evals = n + 1
    while evals < max_evals:
        if deadline_check:
            deadline_check()
        order = np.argsort(vals)
        pts = [pts[i] for i in order]
        vals = [vals[i] for i in order]
        if abs(vals[-1] - vals[0]) < tol:
            break
        c = np.mean(pts[:-1], axis=0)
        xr = c + (c - pts[-1]); fr = f(xr); evals += 1
        if fr < vals[0]:
            xe = c + 2 * (c - pts[-1]); fe = f(xe); evals += 1
            pts[-1], vals[-1] = (xe, fe) if fe < fr else (xr, fr)
        elif fr < vals[-2]:
            pts[-1], vals[-1] = xr, fr
        else:
            xc = c + 0.5 * (pts[-1] - c); fc = f(xc); evals += 1
            if fc < vals[-1]:
                pts[-1], vals[-1] = xc, fc
            else:
                pts = [pts[0]] + [pts[0] + 0.5 * (p - pts[0]) for p in pts[1:]]
                vals = [vals[0]] + [f(p) for p in pts[1:]]
                evals += n
    i = int(np.argmin(vals))
    return pts[i], float(vals[i]), evals
