"""FastAPI app. Every response, including errors, uses the envelope {success, data, error}."""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

# .env.local (repo root) wins over .env; neither overrides variables already set in the shell.
load_dotenv(Path(__file__).resolve().parents[2] / ".env.local")
load_dotenv()

from fastapi import FastAPI, Request  # noqa: E402
from fastapi.exceptions import RequestValidationError  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from fastapi.responses import JSONResponse  # noqa: E402
from slowapi.errors import RateLimitExceeded  # noqa: E402
from starlette.exceptions import HTTPException as StarletteHTTPException  # noqa: E402

from app.envelope import fail, ok  # noqa: E402
from app.limits import limiter  # noqa: E402  (re-exported for tests)

__all__ = ["app", "limiter"]


def _cors_origins() -> list[str]:
    raw = os.environ.get("CORS_ORIGINS", "http://localhost:3000")
    return [o.strip() for o in raw.split(",") if o.strip() and o.strip() != "*"]


app = FastAPI(title="BriefReady")
app.state.limiter = limiter
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins(),
    allow_methods=["GET", "POST"],
    allow_headers=["content-type", "authorization"],  # authorization: bearer tokens
)

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Frame-Options": "DENY",
    "Content-Security-Policy": "frame-ancestors 'none'",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
}


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    for name, value in SECURITY_HEADERS.items():
        response.headers.setdefault(name, value)
    return response


@app.exception_handler(RequestValidationError)
async def on_validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
    first = exc.errors()[0] if exc.errors() else {}
    where = ".".join(str(p) for p in first.get("loc", ()) if p != "body")
    msg = f"invalid request: {where}: {first.get('msg', 'validation error')}".strip()
    return JSONResponse(status_code=422, content=fail(msg))


@app.exception_handler(RateLimitExceeded)
async def on_rate_limit(_: Request, exc: RateLimitExceeded) -> JSONResponse:
    return JSONResponse(status_code=429, content=fail(f"rate limit exceeded: {exc.detail}"))


@app.exception_handler(StarletteHTTPException)
async def on_http_error(_: Request, exc: StarletteHTTPException) -> JSONResponse:
    headers = getattr(exc, "headers", None)  # e.g. WWW-Authenticate on 401
    return JSONResponse(status_code=exc.status_code, content=fail(str(exc.detail)), headers=headers)


@app.get("/health")
def health():
    return ok({"status": "up"})


# Feature routers (imported after load_dotenv so they see the env).
from app.routes import samples  # noqa: E402

app.include_router(samples.router)
from app.routes import runs  # noqa: E402

run_dependencies: list = []
app.include_router(runs.router, dependencies=run_dependencies)
