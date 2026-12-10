"""API tests for /api/samples, /runs, /runs/{id}/events, /runs/{id}, /api/review."""

from __future__ import annotations

import json
from types import SimpleNamespace

import pytest
from openai import APITimeoutError

from app.services import llm


def test_get_samples_returns_three_curated_cases(client) -> None:
    """GET /api/samples returns 3 curated sample requests in the standard envelope."""
    resp = client.get("/api/samples")
    assert resp.status_code == 200
    body = resp.json()
    assert body["success"] is True
    assert body["error"] is None
    assert len(body["data"]) == 3
    assert {s["id"] for s in body["data"]} == {
        "vague-startup-dm",
        "agency-email",
        "adversarial-messy",
    }


def test_sync_review_sample_1_and_validation_errors(
    client, monkeypatch: pytest.MonkeyPatch
) -> None:
    """POST /api/review returns full ReviewResult on Sample 1 and 422 on invalid input."""
    monkeypatch.setenv("LLM_MOCK", "1")
    samples = client.get("/api/samples").json()["data"]
    sample_1 = samples[0]["raw_text"]

    resp = client.post("/api/review", json={"raw_text": sample_1})
    assert resp.status_code == 200
    body = resp.json()
    assert body["success"] is True
    data = body["data"]
    assert len(data["smells"]) >= 1
    assert any(c["status"] in ("unclear", "missing") for c in data["claims"])
    assert data["brief"]["timeline"] == "To be confirmed"
    assert data["brief"]["definition_of_done"] == "To be confirmed"
    assert 3 <= len(data["questions"]) <= 7

    # Edge cases: empty, <20 chars, >15000 chars -> 422 envelope
    for bad in ("", "too short", "x" * 15001):
        r_bad = client.post("/api/review", json={"raw_text": bad})
        assert r_bad.status_code == 422
        assert r_bad.json()["success"] is False
        assert r_bad.json()["error"] is not None


def test_async_runs_sse_stream_and_unknown_404(client, monkeypatch: pytest.MonkeyPatch) -> None:
    """POST /runs returns 202, SSE streams trace + complete events, unknown id returns 404."""
    monkeypatch.setenv("LLM_MOCK", "1")
    samples = client.get("/api/samples").json()["data"]
    sample_2 = samples[1]["raw_text"]

    start_resp = client.post("/runs", json={"raw_text": sample_2})
    assert start_resp.status_code == 202
    start_body = start_resp.json()
    assert start_body["success"] is True
    run_id = start_body["data"]["run_id"]
    assert start_body["data"]["status"] == "running"

    with client.stream("GET", f"/runs/{run_id}/events") as sse_resp:
        assert sse_resp.status_code == 200
        raw_sse = "".join(sse_resp.iter_text())

    assert "event: trace" in raw_sse
    assert "event: complete" in raw_sse

    get_resp = client.get(f"/runs/{run_id}")
    assert get_resp.status_code == 200
    get_body = get_resp.json()
    assert get_body["data"]["status"] == "complete"
    assert get_body["data"]["result"]["run_id"] == run_id

    assert client.get("/runs/does-not-exist").status_code == 404
    assert client.get("/runs/does-not-exist/events").status_code == 404


def test_groq_timeout_falls_back_to_gemini_without_500(
    client,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Simulated Tier-1 Groq timeout falls back to Tier-2 Gemini cleanly."""
    monkeypatch.setenv("LLM_MOCK", "0")
    monkeypatch.setenv("LLM_CACHE_TTL", "0")
    monkeypatch.setenv("GROQ_API_KEY", "test-groq")
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini")
    llm._client.cache_clear()

    class FakeCompletions:
        def __init__(self, base_url: str) -> None:
            self.base_url = base_url

        def create(self, **kwargs):
            if "groq" in self.base_url:
                raise APITimeoutError(request=None)  # type: ignore[arg-type]
            sys_msg = str(kwargs["messages"][0]["content"])
            if "strict project scope auditor" in sys_msg:
                content = json.dumps(
                    {
                        "claims": [
                            {
                                "id": "c1",
                                "category": "deliverable",
                                "summary": "4-page marketing site",
                                "status": "confirmed",
                                "quotes": [
                                    {
                                        "quote": "4-page marketing site",
                                        "start": -1,
                                        "end": -1,
                                        "verified": False,
                                    }
                                ],
                            }
                        ]
                    }
                )
            else:
                content = json.dumps(
                    {
                        "questions": [
                            {
                                "id": "q1",
                                "priority": "critical",
                                "question": "Who provides copy?",
                                "reason": "Missing owner",
                                "linked_claim_ids": [],
                            },
                            {
                                "id": "q2",
                                "priority": "high",
                                "question": "What is the hosting platform?",
                                "reason": "Missing constraint",
                                "linked_claim_ids": [],
                            },
                            {
                                "id": "q3",
                                "priority": "medium",
                                "question": "What are the acceptance criteria?",
                                "reason": "Missing DoD",
                                "linked_claim_ids": [],
                            },
                        ]
                    }
                )
            msg = SimpleNamespace(content=content)
            return SimpleNamespace(choices=[SimpleNamespace(message=msg)])

    class FakeClient:
        def __init__(self, base_url: str) -> None:
            self.chat = SimpleNamespace(completions=FakeCompletions(base_url))

    monkeypatch.setattr(llm, "_client", lambda base_url, key, timeout: FakeClient(base_url))

    resp = client.post(
        "/api/review",
        json={"raw_text": "We need a 4-page marketing site by Jan 25 using #111827."},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["success"] is True
    assert body["data"]["brief"]["deliverables"] == ["4-page marketing site"]


def test_all_tiers_failed_returns_503_envelope(client, monkeypatch: pytest.MonkeyPatch) -> None:
    """When all LLM tiers fail, POST /api/review returns a 503 error envelope."""
    monkeypatch.setenv("LLM_MOCK", "0")
    monkeypatch.setenv("LLM_CACHE_TTL", "0")

    def always_fail(*args, **kwargs):
        raise llm.AllTiersFailed("all down")

    monkeypatch.setattr(llm, "chat", always_fail)

    resp = client.post(
        "/api/review",
        json={"raw_text": "We need a 4-page marketing site by Jan 25."},
    )
    assert resp.status_code == 503
    assert resp.json()["success"] is False
    assert "unavailable" in resp.json()["error"].lower()
