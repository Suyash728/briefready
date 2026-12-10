"""Unit and edge-case tests for verbatim quote verification and demotion."""

from __future__ import annotations

from app.schemas.review import ExtractedClaim, QuoteSpan
from app.services.verifier import (
    demote_unverified,
    find_quote_span,
    has_invented_numbers,
    verify_claims,
)


def test_find_quote_span_exact_and_whitespace_normalized() -> None:
    """find_quote_span matches exact, case-folded, and multiline whitespace-collapsed quotes."""
    raw = "We need a 4-page   marketing\nsite by Jan 25."
    span = find_quote_span(raw, "4-page marketing site")
    assert span is not None
    assert raw[span[0] : span[1]] == "4-page   marketing\nsite"

    assert find_quote_span(raw, "JAN 25") == (37, 43)
    assert find_quote_span(raw, "nonexistent quote") is None
    assert find_quote_span("", "abc") is None


def test_has_invented_numbers_blocks_unstated_figures() -> None:
    """has_invented_numbers detects digits, pages, and currencies absent from source."""
    raw = "Need a marketing site with brand colors #111827 by Jan 25."
    assert has_invented_numbers(raw, "Deliver 5 pages for $2000") == ["5 pages", "$2000"]
    assert has_invented_numbers(raw, "Launch by Jan 25") == []


def test_verify_claims_and_demote_unverified() -> None:
    """Paraphrased quotes or invented numbers trigger violations and auto-demote to unclear."""
    raw = "Build a landing page for our fitness brand."
    paraphrased = ExtractedClaim(
        id="c1",
        category="deliverable",
        summary="Build a 5 pages fitness website",
        status="confirmed",
        quotes=[QuoteSpan(quote="fitness portal", start=-1, end=-1, verified=False)],
    )
    grounded = ExtractedClaim(
        id="c2",
        category="deliverable",
        summary="Landing page for fitness brand",
        status="confirmed",
        quotes=[QuoteSpan(quote="landing page", start=-1, end=-1, verified=False)],
    )

    checked, violations = verify_claims(raw, [paraphrased, grounded])
    assert len(violations) == 2
    assert checked[1].quotes[0].verified is True
    assert raw[checked[1].quotes[0].start : checked[1].quotes[0].end] == "landing page"

    demoted, summary = demote_unverified(raw, [paraphrased, grounded], retries_used=1)
    assert demoted[0].status == "unclear"
    assert demoted[0].audit_note is not None
    assert "Demoted:" in demoted[0].audit_note
    assert demoted[1].status == "confirmed"
    assert summary.demoted_count == 1
    assert summary.retries_used == 1
    assert summary.verified_quotes == 1
