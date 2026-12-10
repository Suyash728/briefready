"""Deterministic ISO 29148 vague-term smell scanner."""

from __future__ import annotations

import re
from typing import Literal

from app.schemas.review import SmellSpan

SmellCategory = Literal[
    "vague_adjective",
    "unquantified_timeline",
    "open_ended_list",
    "passive_ownership",
]

_SMELL_SPECS: list[tuple[SmellCategory, tuple[str, ...], str]] = [
    (
        "vague_adjective",
        (
            "user-friendly",
            "professional",
            "responsive",
            "intuitive",
            "scalable",
            "seamless",
            "modern",
            "simple",
            "clean",
            "sleek",
            "basic",
            "nice",
            "fast",
        ),
        "Define measurable acceptance criteria or reference examples.",
    ),
    (
        "unquantified_timeline",
        (
            "fast turnaround",
            "right away",
            "immediately",
            "urgently",
            "quickly",
            "urgent",
            "asap",
            "soon",
        ),
        "Specify exact target dates or milestone deadlines.",
    ),
    (
        "open_ended_list",
        (
            "similar features",
            "stuff like that",
            "and more",
            "maybe",
            "etc.",
            "etc",
        ),
        "Replace open-ended phrasing with an explicit, bounded feature list.",
    ),
    (
        "passive_ownership",
        (
            "figured out later",
            "will be provided",
            "will be shared",
            "handled later",
            "to be shared",
        ),
        "Name the owner and delivery deadline for this asset or decision.",
    ),
]

# Build a flat list of (compiled_pattern, term, category, decision_needed) sorted longest-first
_COMPILED_PATTERNS: list[tuple[re.Pattern[str], str, SmellCategory, str]] = []
for _category, _terms, _decision in _SMELL_SPECS:
    for _term in _terms:
        _escaped = re.escape(_term)
        _pattern = re.compile(rf"(?<!\w){_escaped}(?!\w)", re.IGNORECASE)
        _COMPILED_PATTERNS.append((_pattern, _term, _category, _decision))


def scan_smells(raw_text: str) -> list[SmellSpan]:
    """Scan raw_text for ISO 29148 vague terms with exact non-overlapping [start, end] offsets."""
    if not raw_text:
        return []

    candidates: list[tuple[int, int, str, SmellCategory, str]] = []
    for pattern, term, category, decision in _COMPILED_PATTERNS:
        for match in pattern.finditer(raw_text):
            start, end = match.span()
            candidates.append((start, end, term, category, decision))

    # Prefer earlier start, then longer match on tie
    candidates.sort(key=lambda item: (item[0], -(item[1] - item[0])))

    accepted: list[SmellSpan] = []
    last_end = -1
    for start, end, term, category, decision in candidates:
        if start < last_end:
            continue
        accepted.append(
            SmellSpan(
                id=f"smell-{len(accepted) + 1}",
                term=term,
                category=category,
                start=start,
                end=end,
                decision_needed=decision,
            )
        )
        last_end = end

    return accepted
