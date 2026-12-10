"""BriefReady API endpoints: /api/samples, /runs, /runs/{id}/events, /runs/{id}, /api/review."""

from __future__ import annotations

import asyncio
import json
import time
import uuid
from collections import OrderedDict
from dataclasses import dataclass, field
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse, StreamingResponse

from app.agents.graph import run_brief_review
from app.envelope import fail, ok
from app.limits import limiter, rate_limit
from app.schemas.review import ReviewRequest, ReviewResult
from app.seed import get_sample_requests
from app.services.llm import AllTiersFailed

router = APIRouter()

_MAX_RUNS = 200
_RUN_TTL_SECONDS = 1800.0


@dataclass
class RunRecord:
    """In-memory run state, trace buffer, and live subscriber queues."""

    run_id: str
    status: str = "running"
    created_at: float = field(default_factory=time.monotonic)
    traces: list[dict[str, Any]] = field(default_factory=list)
    result: ReviewResult | None = None
    error: str | None = None
    subscribers: list[asyncio.Queue[tuple[str, Any] | None]] = field(default_factory=list)


class RunStore:
    """Bounded OrderedDict TTL store (maxsize=200, ttl=1800s)."""

    def __init__(self, maxsize: int = _MAX_RUNS, ttl: float = _RUN_TTL_SECONDS) -> None:
        self._maxsize = maxsize
        self._ttl = ttl
        self._items: OrderedDict[str, RunRecord] = OrderedDict()

    def _evict_expired(self) -> None:
        now = time.monotonic()
        expired = [k for k, v in self._items.items() if now - v.created_at > self._ttl]
        for k in expired:
            del self._items[k]

    def create(self, run_id: str) -> RunRecord:
        self._evict_expired()
        record = RunRecord(run_id=run_id)
        self._items[run_id] = record
        self._items.move_to_end(run_id)
        while len(self._items) > self._maxsize:
            self._items.popitem(last=False)
        return record

    def get(self, run_id: str) -> RunRecord | None:
        self._evict_expired()
        record = self._items.get(run_id)
        if record is not None:
            self._items.move_to_end(run_id)
        return record


_run_store = RunStore()
_background_tasks: set[asyncio.Task[None]] = set()


async def _execute_run(record: RunRecord, raw_text: str) -> None:
    """Run the LangGraph verification pipeline in the background and broadcast SSE events."""

    async def sink(event: dict[str, Any]) -> None:
        record.traces.append(event)
        for q in list(record.subscribers):
            await q.put(("trace", event))

    try:
        result = await run_brief_review(record.run_id, raw_text, trace_sink=sink)
        record.result = result
        record.status = "complete"
        payload = result.model_dump()
        for q in list(record.subscribers):
            await q.put(("complete", payload))
            await q.put(None)
    except AllTiersFailed as exc:
        record.status = "error"
        record.error = f"Inference providers unavailable: {exc}"
        for q in list(record.subscribers):
            await q.put(("error", {"error": record.error}))
            await q.put(None)
    except Exception as exc:  # pragma: no cover - defensive guard
        record.status = "error"
        record.error = str(exc)[:300]
        for q in list(record.subscribers):
            await q.put(("error", {"error": record.error}))
            await q.put(None)


@router.get("/api/samples")
async def list_samples() -> dict[str, Any]:
    """Return curated sample client project requests."""
    return ok([s.model_dump() for s in get_sample_requests()])


@router.post("/runs", status_code=202)
@limiter.limit(rate_limit)
async def start_run(request: Request, body: ReviewRequest) -> JSONResponse:
    """Start an asynchronous brief review run."""
    run_id = str(uuid.uuid4())
    record = _run_store.create(run_id)
    task = asyncio.create_task(_execute_run(record, body.raw_text))
    _background_tasks.add(task)
    task.add_done_callback(_background_tasks.discard)
    return JSONResponse(
        status_code=202,
        content=ok({"run_id": run_id, "status": "running"}),
    )


@router.get("/runs/{run_id}")
async def get_run(run_id: str) -> dict[str, Any]:
    """Fetch current status or completed ReviewResult."""
    record = _run_store.get(run_id)
    if record is None:
        raise HTTPException(status_code=404, detail="run not found")
    return ok(
        {
            "run_id": record.run_id,
            "status": record.status,
            "traces": record.traces,
            "result": record.result.model_dump() if record.result else None,
            "error": record.error,
        }
    )


@router.get("/runs/{run_id}/events")
async def stream_run_events(run_id: str) -> StreamingResponse:
    """Stream SSE trace events followed by complete or error payload."""
    record = _run_store.get(run_id)
    if record is None:
        raise HTTPException(status_code=404, detail="run not found")

    queue: asyncio.Queue[tuple[str, Any] | None] = asyncio.Queue()
    buffered_traces = list(record.traces)
    already_done = record.status in ("complete", "error")
    if not already_done:
        record.subscribers.append(queue)

    async def event_stream():
        try:
            for ev in buffered_traces:
                yield f"event: trace\ndata: {json.dumps(ev)}\n\n"

            if already_done:
                if record.status == "complete" and record.result is not None:
                    yield f"event: complete\ndata: {json.dumps(record.result.model_dump())}\n\n"
                else:
                    yield f"event: error\ndata: {json.dumps({'error': record.error})}\n\n"
                return

            while True:
                try:
                    item = await asyncio.wait_for(queue.get(), timeout=15.0)
                except TimeoutError:
                    yield ": keepalive\n\n"
                    continue
                if item is None:
                    return
                ev_type, data = item
                yield f"event: {ev_type}\ndata: {json.dumps(data)}\n\n"
        finally:
            if queue in record.subscribers:
                record.subscribers.remove(queue)

    return StreamingResponse(event_stream(), media_type="text/event-stream")


@router.post("/api/review")
@limiter.limit(rate_limit)
async def review_sync(request: Request, body: ReviewRequest) -> JSONResponse:
    """Synchronous brief review endpoint for direct API and automated tests."""
    run_id = str(uuid.uuid4())
    try:
        result = await run_brief_review(run_id, body.raw_text)
    except AllTiersFailed as exc:
        return JSONResponse(
            status_code=503,
            content=fail(f"All inference providers unavailable: {exc}"),
        )
    return JSONResponse(status_code=200, content=ok(result.model_dump()))
