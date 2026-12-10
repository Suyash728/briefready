"""Strict Pydantic v2 schemas for BriefReady project brief review."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class StrictModel(BaseModel):
    """Base schema rejecting any unknown fields."""

    model_config = ConfigDict(extra="forbid")


class SmellSpan(StrictModel):
    """Deterministic ISO 29148 vague-term smell span with exact source offsets."""

    id: str
    term: str
    category: Literal[
        "vague_adjective",
        "unquantified_timeline",
        "open_ended_list",
        "passive_ownership",
    ]
    start: int
    end: int
    decision_needed: str


class QuoteSpan(StrictModel):
    """Verbatim quote reference mapped to source text character indices."""

    quote: str
    start: int
    end: int
    verified: bool


class ExtractedClaim(StrictModel):
    """Structured claim extracted from a client request."""

    id: str
    category: Literal[
        "deliverable",
        "feature",
        "constraint",
        "date",
        "responsibility",
    ]
    summary: str
    status: Literal["confirmed", "unclear", "missing"]
    quotes: list[QuoteSpan]
    audit_note: str | None = None


class VerificationSummary(StrictModel):
    """Summary of programmatic quote verification and auto-demotion."""

    total_claims: int
    verified_quotes: int
    demoted_count: int
    retries_used: int


class DraftBrief(StrictModel):
    """Confirmed-only draft brief with 'To be confirmed' for unresolved gaps."""

    project_summary: str
    deliverables: list[str]
    features: list[str]
    constraints: list[str]
    timeline: str
    responsibilities: str
    definition_of_done: str


class ChecklistItem(StrictModel):
    """Deliverables checklist item grounded in verified claims or marked unresolved."""

    id: str
    label: str
    status: Literal["confirmed", "to_be_confirmed"]
    source_claim_id: str | None = None


class ClientQuestion(StrictModel):
    """Prioritized follow-up question for the client."""

    id: str
    priority: Literal["critical", "high", "medium"]
    question: str
    reason: str
    linked_claim_ids: list[str]


class ReadinessScore(StrictModel):
    """Deterministic 0-100 readiness score and quoting verdict."""

    score: int
    verdict: Literal["do_not_quote", "clarify_first", "ready_to_scope"]
    confirmed_count: int
    unclear_count: int
    missing_count: int
    blocker_count: int


class ReviewRequest(StrictModel):
    """Validated input request body for brief review."""

    raw_text: str = Field(min_length=20, max_length=15000)


class SampleRequest(StrictModel):
    """Pre-seeded realistic client project request."""

    id: str
    title: str
    channel: Literal["whatsapp", "email", "chat"]
    raw_text: str


class ReviewResult(StrictModel):
    """Complete brief review output returned by pipeline and API."""

    run_id: str
    raw_text: str
    smells: list[SmellSpan]
    claims: list[ExtractedClaim]
    verification: VerificationSummary
    brief: DraftBrief
    checklist: list[ChecklistItem]
    questions: list[ClientQuestion]
    readiness: ReadinessScore
