"""Unit tests for BriefReady Pydantic v2 schemas and seed requests."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.schemas.review import (
    ChecklistItem,
    ClientQuestion,
    DraftBrief,
    ExtractedClaim,
    QuoteSpan,
    ReadinessScore,
    ReviewRequest,
    ReviewResult,
    SmellSpan,
    VerificationSummary,
)
from app.seed import get_sample_requests


def test_review_request_bounds() -> None:
    """ReviewRequest accepts 20-15000 chars and rejects short, long, or extra fields."""
    valid = ReviewRequest(raw_text="Build a 4-page website by Jan 25.")
    assert len(valid.raw_text) >= 20

    with pytest.raises(ValidationError):
        ReviewRequest(raw_text="Too short")

    with pytest.raises(ValidationError):
        ReviewRequest(raw_text="x" * 15001)

    with pytest.raises(ValidationError):
        ReviewRequest(raw_text="Valid length client message here.", extra_field="nope")


def test_sample_requests_valid_under_review_request() -> None:
    """All 3 curated sample requests pass ReviewRequest validation."""
    samples = get_sample_requests()
    assert len(samples) == 3
    for sample in samples:
        req = ReviewRequest(raw_text=sample.raw_text)
        assert req.raw_text == sample.raw_text


def test_schemas_forbid_extra_fields() -> None:
    """All core review schemas enforce extra='forbid'."""
    with pytest.raises(ValidationError):
        SmellSpan(
            id="s1",
            term="modern",
            category="vague_adjective",
            start=0,
            end=6,
            decision_needed="Define visual style",
            unknown=1,
        )

    quote = QuoteSpan(quote="4-page", start=10, end=16, verified=True)
    claim = ExtractedClaim(
        id="c1",
        category="deliverable",
        summary="4-page site",
        status="confirmed",
        quotes=[quote],
    )
    summary = VerificationSummary(
        total_claims=1,
        verified_quotes=1,
        demoted_count=0,
        retries_used=0,
    )
    brief = DraftBrief(
        project_summary="4-page site",
        deliverables=["4-page marketing site"],
        features=[],
        constraints=[],
        timeline="To be confirmed",
        responsibilities="To be confirmed",
        definition_of_done="To be confirmed",
    )
    checklist = [
        ChecklistItem(id="chk1", label="4-page site", status="confirmed", source_claim_id="c1")
    ]
    questions = [
        ClientQuestion(
            id="q1",
            priority="critical",
            question="Who provides copy?",
            reason="Unstated responsibility",
            linked_claim_ids=["c1"],
        )
    ]
    readiness = ReadinessScore(
        score=55,
        verdict="clarify_first",
        confirmed_count=1,
        unclear_count=0,
        missing_count=2,
        blocker_count=1,
    )
    result = ReviewResult(
        run_id="run-1",
        raw_text="We need a 4-page site.",
        smells=[],
        claims=[claim],
        verification=summary,
        brief=brief,
        checklist=checklist,
        questions=questions,
        readiness=readiness,
    )
    assert result.run_id == "run-1"
