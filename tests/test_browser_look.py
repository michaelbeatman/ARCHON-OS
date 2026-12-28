"""Farben und Hell/Dunkel wandern über den Server auf andere Geräte."""
from __future__ import annotations

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient


@pytest.fixture
def client(tmp_path, monkeypatch):
    from archon.routers import theme

    monkeypatch.setattr(theme, "_get_theme_live_file", lambda: str(tmp_path / "theme_live_overrides.json"))
    app = FastAPI()
    app.include_router(theme.router)
    app.dependency_overrides[theme._check_admin] = lambda: None
    app.dependency_overrides[theme._forbid_viewer_writes] = lambda: None
    return TestClient(app)


def test_stand_wird_gespeichert_und_gefiltert(client):
    assert client.get("/api/theme/browser-look").json() == {}
    tokens = {"--ds-accent": " #123456 ", "--ds-boese": "red;} body{display:none", "color": "red"}
    saved = client.post("/api/theme/browser-look", json={"tokens": tokens, "theme": "dark"}).json()
    assert saved["tokens"] == {"--ds-accent": "#123456"} and saved["theme"] == "dark" and saved["version"]
    assert client.get("/api/theme/browser-look").json() == saved


def test_ungueltiger_stand_wird_abgelehnt(client):
    assert client.post("/api/theme/browser-look", json={"tokens": [], "theme": "dark"}).status_code == 422
    assert client.post("/api/theme/browser-look", json={"tokens": {}, "theme": "rosa"}).status_code == 422
