"""Seeded sample cases behind "Load sample case"."""


def test_samples_are_seeded(client):
    body = client.get("/samples").json()
    assert body["success"] and len(body["data"]) >= 1
    assert {"id", "title", "input"} <= set(body["data"][0])
