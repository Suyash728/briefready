"""Deterministic 0-100 Brief Readiness Score calculator."""

from __future__ import annotations

from typing import Literal

from app.schemas.review import ClientQuestion, ExtractedClaim, ReadinessScore, SmellSpan


def compute_readiness(
    claims: list[ExtractedClaim],
    smells: list[SmellSpan],
    questions: list[ClientQuestion],
) -> ReadinessScore:
    """Compute a deterministic 0-100 readiness score from claims, smells, and blockers."""
    confirmed_count = sum(1 for c in claims if c.status == "confirmed")
    unclear_count = sum(1 for c in claims if c.status == "unclear")
    missing_count = sum(1 for c in claims if c.status == "missing")
    blocker_count = sum(1 for q in questions if q.priority == "critical")

    total_claims = len(claims)
    if total_claims == 0:
        base_score = 0.0
    else:
        # Confirmed claims contribute full weight; unclear claims contribute partial weight.
        base_score = ((confirmed_count + 0.25 * unclear_count) / total_claims) * 100.0

    # Penalize vague terms, missing items, and critical blockers.
    penalty = len(smells) * 4.0 + blocker_count * 8.0 + missing_count * 5.0
    raw_score = round(base_score - penalty)
    score = max(0, min(100, raw_score))

    verdict: Literal["do_not_quote", "clarify_first", "ready_to_scope"]
    if score < 45:
        verdict = "do_not_quote"
    elif score < 75:
        verdict = "clarify_first"
    else:
        verdict = "ready_to_scope"

    return ReadinessScore(
        score=score,
        verdict=verdict,
        confirmed_count=confirmed_count,
        unclear_count=unclear_count,
        missing_count=missing_count,
        blocker_count=blocker_count,
    )
