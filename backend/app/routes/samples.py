"""GET /samples: seed cases behind the "Load sample case" button."""

from __future__ import annotations

from fastapi import APIRouter

from app.envelope import ok
from app.seed import SAMPLES

router = APIRouter()


@router.get("/samples")
def samples():
    return ok(SAMPLES)
