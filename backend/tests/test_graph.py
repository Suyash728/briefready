"""Unit and integration tests for the 5-node LangGraph verification pipeline."""

from __future__ import annotations

import json

import pytest

from app.agents.graph import build_review_graph, run_brief_review
from app.services import llm


@pytest.mark.asyncio
async def test_pipeline_runs_all_nodes_and_emits_traces(monkeypatch: pytest.MonkeyPatch) -> None:
    """Under LLM_MOCK=1, pipeline runs smell_scan -> extract -> verify -> synthesize."""
    monkeypatch.setenv("LLM_MOCK", "1")
    events: list[dict] = []

    async def sink(ev: dict) -> None:
        events.append(ev)

    raw_text = (
        "Hi team, we need a 4-page marketing site using #111827, targeting a Jan 25 launch. "
        "Keep it sleek and modern."
    )
    result = await run_brief_review("run-mock-1", raw_text, trace_sink=sink)

    nodes = [e["node"] for e in events]
    assert nodes == ["smell_scan", "extract_claims", "verify_grounding", "synthesize_brief"]
    assert any(c.status == "confirmed" for c in result.claims)
    assert result.brief.responsibilities == "To be confirmed"
    assert result.brief.definition_of_done == "To be confirmed"
    assert 3 <= len(result.questions) <= 7
    assert build_review_graph() is not None


@pytest.mark.asyncio
async def test_repair_retry_and_auto_demotion(monkeypatch: pytest.MonkeyPatch) -> None:
    """Ungrounded confirmed claim triggers 1 repair retry, then auto-demotes if still invalid."""
    monkeypatch.setenv("LLM_MOCK", "0")
    monkeypatch.setenv("LLM_CACHE_TTL", "0")
    calls: list[str] = []

    def fake_chat(messages: list[dict], **kwargs: object) -> llm.LLMResult:
        sys_msg = str(messages[0]["content"])
        if "strict project scope auditor" in sys_msg:
            calls.append("extract")
            payload = {
                "claims": [
                    {
                        "id": "c1",
                        "category": "deliverable",
                        "summary": "Deliver 12 pages for $5000",
                        "status": "confirmed",
                        "quotes": [
                            {
                                "quote": "completely fabricated quote",
                                "start": -1,
                                "end": -1,
                                "verified": False,
                            }
                        ],
                    }
                ]
            }
            return llm.LLMResult(json.dumps(payload), "groq", "mock-model", 5)

        if "Fix the cited grounding violations" in sys_msg:
            calls.append("repair")
            # Still return an ungrounded confirmed claim to test auto-demotion after 1 retry
            payload = {
                "claims": [
                    {
                        "id": "c1",
                        "category": "deliverable",
                        "summary": "Deliver 12 pages for $5000",
                        "status": "confirmed",
                        "quotes": [
                            {
                                "quote": "still not in source",
                                "start": -1,
                                "end": -1,
                                "verified": False,
                            }
                        ],
                    }
                ]
            }
            return llm.LLMResult(json.dumps(payload), "groq", "mock-model", 5)

        calls.append("questions")
        return llm.LLMResult("invalid json triggers fallback", "groq", "mock-model", 5)

    monkeypatch.setattr(llm, "chat", fake_chat)

    events: list[dict] = []

    async def sink(ev: dict) -> None:
        events.append(ev)

    raw_text = "We need a website for our fitness studio. Let us know next steps."
    result = await run_brief_review("run-repair-1", raw_text, trace_sink=sink)

    assert calls.count("repair") == 1
    assert [e["node"] for e in events] == [
        "smell_scan",
        "extract_claims",
        "verify_grounding",
        "repair_claims",
        "verify_grounding",
        "synthesize_brief",
    ]
    assert result.verification.retries_used == 1
    assert result.verification.demoted_count == 1
    assert result.claims[0].status == "unclear"
    assert result.claims[0].audit_note is not None
    assert result.brief.project_summary == "To be confirmed"
    assert result.brief.deliverables == []
