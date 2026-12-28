"""Tests für M127 Desktop-Begleitdienste (Ollama, Hermes, OmniRoute) & frischen Einzelplatz-Erststart."""
from __future__ import annotations

import importlib.util
import json
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend import desktop_service_installer as dsi

_DESKTOP_SPEC = importlib.util.spec_from_file_location(
    "archon_desktop_mod",
    Path(__file__).resolve().parents[1] / "apps" / "desktop" / "server" / "archon_desktop.py",
)


def test_list_services_status_returns_three_allowed_services(monkeypatch):
    monkeypatch.setattr(dsi, "_detect_binary", lambda s: "/usr/bin/ollama" if s == "ollama" else None)
    monkeypatch.setattr(dsi, "_probe_http", lambda url, timeout=1.5: "11434" in url)

    items = dsi.list_services_status()
    by_id = {item["id"]: item for item in items}
    assert set(by_id.keys()) == {"ollama", "hermes", "omniroute"}
    assert by_id["ollama"]["installed"] is True and by_id["ollama"]["running"] is True
    assert by_id["hermes"]["installed"] is False and by_id["hermes"]["optional"] is False
    assert by_id["omniroute"]["optional"] is True


def test_install_service_rejects_unknown():
    with pytest.raises(ValueError, match="Unbekannter Dienst"):
        dsi.install_service("unbekannt")


def test_install_service_handles_manual_download_and_real_command(monkeypatch):
    monkeypatch.setattr(dsi, "_detect_binary", lambda s: None)
    monkeypatch.setattr(dsi, "_probe_http", lambda url, timeout=1.5: False)
    monkeypatch.setattr(dsi, "_install_command", lambda s: None)

    manual = dsi.install_service("ollama")
    assert manual["status"] == "manual_download"
    assert "ollama.com" in manual["download_url"]

    called: list[list[str]] = []
    monkeypatch.setattr(dsi, "_install_command", lambda s: ["uv", "tool", "install", "hermes-agent"])

    def _fake_run(cmd, **kwargs):
        called.append(cmd)
        return SimpleNamespace(returncode=0, stdout="ok", stderr="")

    monkeypatch.setattr(dsi.subprocess, "run", _fake_run)
    res = dsi.install_service("hermes")
    assert res["status"] == "installed"
    assert called == [["uv", "tool", "install", "hermes-agent"]]


def test_onboarding_service_endpoints(monkeypatch):
    from archon.routers import onboarding

    monkeypatch.setattr(onboarding.onboarding_wizard, "is_demo_mode", lambda: False)
    monkeypatch.setattr(dsi, "list_services_status", lambda: [{"id": "ollama", "installed": True, "running": False}])
    monkeypatch.setattr(dsi, "install_service", lambda svc: {"status": "already_installed", "service": {"id": svc}})

    app = FastAPI()
    app.include_router(onboarding.router)
    app.dependency_overrides[onboarding.forbid_viewer_writes] = lambda: None
    monkeypatch.setattr(onboarding, "_require_admin", lambda req: None)
    client = TestClient(app)

    r1 = client.get("/api/onboarding/services-status")
    assert r1.status_code == 200 and r1.json()["services"][0]["id"] == "ollama"

    r2 = client.post("/api/onboarding/services-install", json={"service": "ollama"})
    assert r2.status_code == 200 and r2.json()["status"] == "already_installed"

    r3 = client.post("/api/onboarding/services-install", json={"service": "evil"})
    assert r3.status_code == 400


def test_fresh_solo_onboarding_resets_completed_flag(tmp_path):
    mod = importlib.util.module_from_spec(_DESKTOP_SPEC)
    _DESKTOP_SPEC.loader.exec_module(mod)
    settings_file = tmp_path / "settings.json"
    settings_file.write_text(json.dumps({"onboarding": {"completed": True, "dismissed": True}}), encoding="utf-8")

    mod._ensure_fresh_solo_onboarding(tmp_path)
    saved = json.loads(settings_file.read_text(encoding="utf-8"))
    assert saved["onboarding"]["completed"] is False
    assert saved["onboarding"]["dismissed"] is False
