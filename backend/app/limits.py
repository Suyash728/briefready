"""Per-IP rate limiting (slowapi). Routes decorate with @limiter.limit(rate_limit)."""

from __future__ import annotations

import os

from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(key_func=get_remote_address)


def rate_limit() -> str:
    """Per-IP limit on LLM routes, read per request so tests and deployments can tune it."""
    return os.environ.get("RATE_LIMIT", "20/minute")
