"""Tests for M120 (Phase 1): A2A Discovery Agent Card & fail-closed auth gate."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any
from unittest.mock import patch

import pytest
from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient

from archon.middleware.auth_gate import AuthGateDeps, run_auth_gate_middleware
from archon.routers.mcp_gateway import router as mcp_router
from backend.a2a_agent_card import (
    AGENT_CARD_PATH,
    build_agent_card,
    load_public_profiles,
    public_base_url,
    redact_public_text,
)


def test_build_agent_card_required_a2a_fields() -> None:
    card = build_agent_card(
        base_url="https://archon.example.org/",
        version="v0.6.6",
        profiles=[
            {
                "id": "default",
                "name": "Hermes Orchestrator",
                "category": "1. Strategie",
                "status": "active",
                "description": "Coordinates specialist agents cleanly.",
            }
        ],
        zero_egress_active=True,
    )
    for key in (
        "name",
        "description",
        "url",
        "version",
        "protocolVersion",
        "capabilities",
        "defaultInputModes",
        "defaultOutputModes",
        "authentication",
        "skills",
    ):
        assert key in card
    assert card["url"] == "https://archon.example.org"
    assert card["version"] == "v0.6.6"
    assert len(card["skills"]) == 1
    assert card["skills"][0]["id"] == "default"
    assert any(item["id"] == "zero_egress" for item in card["capabilityDetails"])


def test_agent_card_never_leaks_secrets_prompts_or_internal_paths() -> None:
    fake_api_key = "sk-" + "dummytestkey" + "1234567890"
    fake_archon_token = "archon_" + "live_" + "dummytoken_xyz"
    toxic_profiles = [
        {
            "id": "leak-test",
            "name": "Safe Name",
            "category": "7. Tech",
            "status": "active",
            "description": "Helper that is not leaking secrets",
            "system_prompt": "DO_NOT_LEAK_SYSTEM_PROMPT_999",
            "prompt": "DO_NOT_LEAK_PROMPT_888",
            "api_key": fake_api_key,
            "token": fake_archon_token,
            "password": "DO_NOT_LEAK_PASSWORD",
            "telegram_chat_id": "99887766",
            "internal_path": "/app/data/secrets/private.key",
        },
        {
            "id": "toxic-desc",
            "name": "Ops",
            "category": "7. Tech",
            "status": "active",
            "description": "Uses Bearer abc123 and /app/data/secret.db at https://internal.local/api",
        },
        {
            "id": "disabled-agent",
            "name": "Hidden",
            "status": "disabled",
            "description": "Should never appear",
        },
    ]
    card = build_agent_card(
        base_url="https://archon.example.org",
        version="v0.6.6",
        profiles=toxic_profiles,
    )
    serialized = json.dumps(card)
    for forbidden in (
        "DO_NOT_LEAK_SYSTEM_PROMPT_999",
        "DO_NOT_LEAK_PROMPT_888",
        fake_api_key,
        fake_archon_token,
        "DO_NOT_LEAK_PASSWORD",
        "99887766",
        "/app/data/secrets/private.key",
        "/app/data/secret.db",
        "internal.local",
        "disabled-agent",
    ):
        assert forbidden not in serialized

    assert any(s["id"] == "leak-test" for s in card["skills"])


def test_public_base_url_blocks_host_header_injection_and_traversal() -> None:
    assert public_base_url("https://archon.example.org:8443/path") == "https://archon.example.org:8443"
    assert public_base_url("http://localhost:8501/") == "http://localhost:8501"
    assert public_base_url("https://attacker.example.org/../../admin") == "https://attacker.example.org"
    assert public_base_url("https://user@evil.example.org/") == "https://evil.example.org"
    assert public_base_url("javascript:alert(1)") == "https://archon-os.invalid"
    assert public_base_url("http://internal-container:8501") == "https://archon-os.invalid"
    assert public_base_url("http://proxy-node.local:8501", trust_proxy_headers=False) == "https://archon-os.invalid"
    assert public_base_url("http://proxy-node.local:8501", trust_proxy_headers=True) == "http://proxy-node.local:8501"


def test_redact_public_text_handles_non_strings_and_patterns() -> None:
    assert redact_public_text({"secret": "x"}) == ""
    assert redact_public_text("Contains api_key leak") == ""
    cleaned = redact_public_text("Reach me at alice@example.com or 10.0.0.5")
    assert "alice@example.com" not in cleaned
    assert "10.0.0.5" not in cleaned


def test_load_public_profiles_graceful_fallback(tmp_path: Path) -> None:
    assert load_public_profiles(str(tmp_path / "missing.json")) == []
    broken = tmp_path / "broken.json"
    broken.write_text("{not-json", encoding="utf-8")
    assert load_public_profiles(str(broken)) == []


def test_endpoint_returns_json_with_no_store_header() -> None:
    app = FastAPI()
    app.include_router(mcp_router)
    client = TestClient(app)

    res = client.get(AGENT_CARD_PATH, headers={"host": "archon.example.org"})
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("application/json")
    assert res.headers.get("cache-control") == "no-store"
    body = res.json()
    assert body["name"] == "Archon OS"
    assert body["url"] == "http://archon.example.org"
    assert isinstance(body["skills"], list)


def test_auth_gate_fail_closed_by_default_and_opt_in_via_env(monkeypatch: pytest.MonkeyPatch) -> None:
    app = FastAPI()
    app.include_router(mcp_router)

    deps = AuthGateDeps(
        request_has_service_token=lambda _req, required_scope=None: False,
        auth_unavailable_response=lambda: JSONResponse({"detail": "unavailable"}, status_code=503),
        auth_public_exact={"/health", "/login"},
        auth_public_prefixes=("/static/",),
        auth_api_prefixes=("/api/",),
        auth_protected_prefixes=("/app",),
    )

    @app.middleware("http")
    async def _gate(request: Any, call_next: Any) -> Any:
        return await run_auth_gate_middleware(request, call_next, deps)

    client = TestClient(app, follow_redirects=False)

    with patch("backend.auth_service.auth_service.is_auth_enabled", return_value=True):
        monkeypatch.delenv("ARCHON_A2A_CARD_PUBLIC", raising=False)
        blocked = client.get(AGENT_CARD_PATH)
        assert blocked.status_code in (307, 401)

        monkeypatch.setenv("ARCHON_A2A_CARD_PUBLIC", "true")
        still_blocked = client.get(AGENT_CARD_PATH)
        assert still_blocked.status_code in (307, 401)

        monkeypatch.setenv("ARCHON_A2A_CARD_PUBLIC", "1")
        allowed = client.get(AGENT_CARD_PATH, headers={"host": "archon.example.org"})
        assert allowed.status_code == 200
        assert allowed.headers.get("cache-control") == "no-store"
        assert allowed.json()["name"] == "Archon OS"
