"""Unit and edge-case tests for ISO 29148 vague-term smell scanner."""

from __future__ import annotations

from app.services.smells import scan_smells


def test_scan_smells_all_categories_and_slice_invariants() -> None:
    """Detect all 4 smell categories with exact raw_text[start:end] slice invariants."""
    text = (
        "Build a modern, user-friendly site quickly with login, maybe payments etc. "
        "Copy will be shared later."
    )
    smells = scan_smells(text)
    categories = {s.category for s in smells}
    assert categories == {
        "vague_adjective",
        "unquantified_timeline",
        "open_ended_list",
        "passive_ownership",
    }
    for smell in smells:
        assert text[smell.start : smell.end].lower() == smell.term.lower()
        assert smell.decision_needed


def test_scan_smells_repeated_words_and_clean_text() -> None:
    """Repeated vague terms are each flagged without overlap; clean text returns []."""
    repeated = "Need a fast app with fast turnaround and fast onboarding."
    smells = scan_smells(repeated)
    terms = [s.term.lower() for s in smells]
    assert terms == ["fast", "fast turnaround", "fast"]
    for i in range(len(smells) - 1):
        assert smells[i].end <= smells[i + 1].start

    clean = "Deliver a 4-page static website with #111827 brand colors by 2026-01-25."
    assert scan_smells(clean) == []
    assert scan_smells("") == []
