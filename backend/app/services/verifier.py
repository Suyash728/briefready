"""Deterministic verbatim quote verification and invented-number guard."""

from __future__ import annotations

import re

from app.schemas.review import ExtractedClaim, QuoteSpan, VerificationSummary

_NUMBER_TOKEN_RE = re.compile(
    r"(?:[$₹€£]\s?\d+(?:[.,]\d+)?[kKmMbB]?|\d+(?:[.,]\d+)?\s?(?:%|k|m|b|days?|weeks?|months?|years?|pages?|hours?|hrs?)\b|\b\d+(?:[.,]\d+)?\b)",
    re.IGNORECASE,
)


def find_quote_span(raw_text: str, quote: str) -> tuple[int, int] | None:
    """Find exact or whitespace/case-normalised substring span in raw_text."""
    if not raw_text or not quote:
        return None

    stripped_quote = quote.strip()
    if not stripped_quote:
        return None

    # 1. Exact match
    idx = raw_text.find(stripped_quote)
    if idx != -1:
        return (idx, idx + len(stripped_quote))

    # 2. Case-insensitive exact match
    lower_raw = raw_text.lower()
    lower_quote = stripped_quote.lower()
    idx = lower_raw.find(lower_quote)
    if idx != -1:
        return (idx, idx + len(stripped_quote))

    # 3. Whitespace-collapsed and case-normalised match mapped back to original indices
    tokens = stripped_quote.split()
    if not tokens:
        return None
    pattern = re.compile(r"\s+".join(re.escape(t) for t in tokens), re.IGNORECASE)
    match = pattern.search(raw_text)
    if match:
        return match.span()

    return None


def _extract_numeric_cores(text: str) -> set[str]:
    """Extract normalised numeric tokens (e.g. '5000', '5', '25') from text."""
    cores: set[str] = set()
    for match in _NUMBER_TOKEN_RE.finditer(text):
        token = re.sub(r"\s+", "", match.group(0).lower())
        digits = re.sub(r"[^0-9.]", "", token)
        if digits:
            cores.add(digits)
    return cores


def has_invented_numbers(raw_text: str, summary: str) -> list[str]:
    """Return numeric tokens in summary whose numeric value is absent from raw_text."""
    source_cores = _extract_numeric_cores(raw_text)
    invented: list[str] = []
    for match in _NUMBER_TOKEN_RE.finditer(summary):
        token = match.group(0).strip()
        digits = re.sub(r"[^0-9.]", "", token)
        if digits and digits not in source_cores:
            invented.append(token)
    return invented


def verify_claims(
    raw_text: str,
    claims: list[ExtractedClaim],
) -> tuple[list[ExtractedClaim], list[str]]:
    """Verify quote spans and block invented numbers on confirmed claims."""
    updated_claims: list[ExtractedClaim] = []
    violations: list[str] = []

    for claim in claims:
        verified_quotes: list[QuoteSpan] = []
        for q in claim.quotes:
            span = find_quote_span(raw_text, q.quote)
            if span is not None:
                start, end = span
                verified_quotes.append(
                    QuoteSpan(
                        quote=raw_text[start:end],
                        start=start,
                        end=end,
                        verified=True,
                    )
                )
            else:
                verified_quotes.append(
                    QuoteSpan(
                        quote=q.quote,
                        start=-1,
                        end=-1,
                        verified=False,
                    )
                )

        has_valid_quote = any(q.verified for q in verified_quotes)
        invented = has_invented_numbers(raw_text, claim.summary)

        if claim.status == "confirmed":
            if not has_valid_quote:
                violations.append(f"{claim.id}: confirmed claim has no verbatim quote in source")
            if invented:
                violations.append(
                    f"{claim.id}: confirmed claim contains unstated figures ({', '.join(invented)})"
                )

        updated_claims.append(claim.model_copy(update={"quotes": verified_quotes}))

    return updated_claims, violations


def demote_unverified(
    raw_text: str,
    claims: list[ExtractedClaim],
    retries_used: int = 0,
) -> tuple[list[ExtractedClaim], VerificationSummary]:
    """Verify claims and auto-demote any ungrounded confirmed claims to unclear."""
    checked_claims, _ = verify_claims(raw_text, claims)
    final_claims: list[ExtractedClaim] = []
    demoted_count = 0
    verified_quote_count = 0

    for claim in checked_claims:
        verified_quote_count += sum(1 for q in claim.quotes if q.verified)
        has_valid_quote = any(q.verified for q in claim.quotes)
        invented = has_invented_numbers(raw_text, claim.summary)

        if claim.status == "confirmed" and (not has_valid_quote or invented):
            demoted_count += 1
            final_claims.append(
                claim.model_copy(
                    update={
                        "status": "unclear",
                        "audit_note": (
                            "Demoted: claim not grounded in verbatim quote "
                            "or contains unstated figures"
                        ),
                    }
                )
            )
        else:
            final_claims.append(claim)

    summary = VerificationSummary(
        total_claims=len(final_claims),
        verified_quotes=verified_quote_count,
        demoted_count=demoted_count,
        retries_used=retries_used,
    )
    return final_claims, summary
