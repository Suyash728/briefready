"""Unit and edge-case tests for deterministic Brief Readiness Score."""

from __future__ import annotations

from app.schemas.review import ClientQuestion, ExtractedClaim, QuoteSpan, SmellSpan
from app.services.readiness import compute_readiness


def _claim(cid: str, status: str) -> ExtractedClaim:
    return ExtractedClaim(
        id=cid,
        category="deliverable",
        summary=f"Claim {cid}",
        status=status,  # type: ignore[arg-type]
        quotes=[QuoteSpan(quote="Claim", start=0, end=5, verified=True)]
        if status == "confirmed"
        else [],
    )


def _smell(sid: str) -> SmellSpan:
    return SmellSpan(
        id=sid,
        term="modern",
        category="vague_adjective",
        start=0,
        end=6,
        decision_needed="Define visual style",
    )


def _question(qid: str, priority: str) -> ClientQuestion:
    return ClientQuestion(
        id=qid,
        priority=priority,  # type: ignore[arg-type]
        question="Clarify?",
        reason="Missing",
        linked_claim_ids=[],
    )


def test_readiness_thresholds_and_clamping() -> None:
    """compute_readiness clamps 0..100 and maps all 3 verdict thresholds."""
    # All missing + many smells/blockers -> clamped to 0, do_not_quote
    low = compute_readiness(
        claims=[_claim("c1", "missing"), _claim("c2", "missing")],
        smells=[_smell(f"s{i}") for i in range(10)],
        questions=[_question("q1", "critical"), _question("q2", "critical")],
    )
    assert low.score == 0
    assert low.verdict == "do_not_quote"
    assert low.blocker_count == 2

    # Mix of confirmed and unclear with mild penalties -> clarify_first (45-74)
    mid = compute_readiness(
        claims=[_claim("c1", "confirmed"), _claim("c2", "confirmed"), _claim("c3", "unclear")],
        smells=[_smell("s1")],
        questions=[_question("q1", "critical")],
    )
    assert 45 <= mid.score <= 74
    assert mid.verdict == "clarify_first"

    # All confirmed, no smells/blockers -> 100, ready_to_scope
    high = compute_readiness(
        claims=[_claim("c1", "confirmed"), _claim("c2", "confirmed")],
        smells=[],
        questions=[_question("q1", "medium")],
    )
    assert high.score == 100
    assert high.verdict == "ready_to_scope"
