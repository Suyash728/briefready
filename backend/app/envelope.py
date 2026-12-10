"""Response envelope used by every route and error handler: {success, data, error}."""

from __future__ import annotations


def ok(data=None) -> dict:
    return {"success": True, "data": data, "error": None}


def fail(msg: str) -> dict:
    return {"success": False, "data": None, "error": msg}
