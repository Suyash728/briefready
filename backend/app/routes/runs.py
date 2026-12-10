"""Agent runs: POST /runs, POST /runs/{id}/resume, GET /runs/{id}, SSE GET /runs/{id}/events."""

from __future__ import annotations

import asyncio
import json
import os
import uuid

from fastapi import APIRouter, BackgroundTasks, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.agents import graph
from app.envelope import fail, ok
from app.limits import limiter, rate_limit
from app.services import trace

MAX_INPUT_CHARS = int(os.environ.get("MAX_INPUT_CHARS", "4000"))

router = APIRouter()


class RunIn(BaseModel):
    input: str = Field(min_length=1, max_length=MAX_INPUT_CHARS)
    privacy_mode: bool = False


class ResumeIn(BaseModel):
    approve: bool


_results: dict[str, dict] = {}


def _public_state(out: dict) -> dict:
    return {k: v for k, v in out.items() if k != "__interrupt__"}


async def _run(run_id: str, fn, *args) -> None:
    """Background task on the event loop; the (sync) graph runs in a worker thread."""
    try:
        out = await asyncio.to_thread(fn, *args)
        _results[run_id] = out
        if "__interrupt__" in out:
            trace.emit(run_id, "approval", "waiting")
            trace.emit(run_id, "graph", "interrupted")
        else:
            trace.emit(run_id, "graph", "finished", result=out.get("result"))
            trace.close(run_id)
    except Exception as exc:  # surface any graph failure in the trace panel
        trace.emit(run_id, "graph", "error", error=str(exc)[:300])
        trace.close(run_id)


@router.post("/runs")
@limiter.limit(rate_limit)
async def create_run(request: Request, body: RunIn, bg: BackgroundTasks):
    run_id = str(uuid.uuid4())  # also the primary key of the runs table when a database is set
    trace.open_run(run_id)
    bg.add_task(_run, run_id, graph.start, run_id, body.input, body.privacy_mode)
    return ok({"run_id": run_id})


@router.post("/runs/{run_id}/resume")
@limiter.limit(rate_limit)
async def resume_run(request: Request, run_id: str, body: ResumeIn, bg: BackgroundTasks):
    known = run_id in _results
    if not known:
        return fail("unknown or still-running run")
    bg.add_task(_run, run_id, graph.resume, run_id, body.approve)
    return ok({"run_id": run_id})


@router.get("/runs/{run_id}")
async def get_run(request: Request, run_id: str):
    out = _results.get(run_id)
    events = trace.events(run_id)
    return ok({"events": events, "state": _public_state(out or {})})


@router.get("/runs/{run_id}/events")
async def run_events(request: Request, run_id: str):

    async def stream():
        while True:
            ev = await asyncio.to_thread(trace.next_event, run_id)
            if ev is None:
                yield ": keepalive\n\n"
            elif trace.is_done(ev):
                yield "event: end\ndata: {}\n\n"
                return
            else:
                yield f"data: {json.dumps(ev)}\n\n"

    return StreamingResponse(stream(), media_type="text/event-stream")
