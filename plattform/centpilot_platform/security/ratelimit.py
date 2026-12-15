"""Rate Limiting (Token-Bucket je Absender und Aktion)."""
from __future__ import annotations

import time
from typing import Dict, Tuple

DEFAULT_LIMITS = {"status": (60, 60), "run": (10, 60), "ask": (10, 60), "jobs": (30, 60), "node": (120, 60),
                  "devices": (10, 60), "usage": (30, 60), "cloud": (5, 60)}


class RateLimiter:
    def __init__(self, limits: Dict[str, Tuple[int, int]] = None, clock=time.monotonic):
        self.limits = limits or DEFAULT_LIMITS
        self.clock = clock
        self.buckets: Dict[Tuple[str, str], Tuple[float, float]] = {}

    def allow(self, who: str, action: str) -> bool:
        cap, per = self.limits.get(action, (30, 60))
        now = self.clock()
        tokens, last = self.buckets.get((who, action), (float(cap), now))
        tokens = min(cap, tokens + (now - last) * cap / per)
        if tokens < 1:
            self.buckets[(who, action)] = (tokens, now)
            return False
        self.buckets[(who, action)] = (tokens - 1, now)
        return True
