"""M119 (Phase 1): statischer Egress-Extraktor + Dry-Run-Vorschau-Endpunkt.

Deckt drei Zusagen ab: Determinismus (kein Netz/DB/FS), keine Credential-Leaks im
Ergebnis, und eine Vorschau, die die Firewall-Policy nur *liest* (keine Audit-Eintraege).
"""

import os
import sys

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from archon.routers import _rbac, security  # noqa: E402
from backend.egress_spec_extractor import (  # noqa: E402
    extract_egress_from_dag,
    extract_egress_from_profile,
    is_local_host,
    normalize_host,
)

LOCAL_PROFILE = {
    "id": "agent-local",
    "provider": "ollama",
    "model": "qwen2.5-coder:7b",
    "base_url": "http://127.0.0.1:11434/v1",
    "tools": ["web_search"],
}

CLOUD_PROFILE = {
    "id": "agent-cloud",
    "provider": "openrouter",
    "model": "deepseek/deepseek-v4.1-flash",
    "tools": ["browser"],
}


def _client(monkeypatch, *, admin=True):
    """TestClient mit sauber per monkeypatch isolierter Rollenpruefung."""
    monkeypatch.setattr(
        _rbac,
        "_checker",
        (lambda request: {"role": "admin"}) if admin else None,
    )
    app = FastAPI()
    app.dependency_overrides[_rbac.forbid_viewer_writes] = lambda: None
    app.include_router(security.router)
    return TestClient(app)


def test_local_profile_has_no_external_egress():
    result = extract_egress_from_profile(LOCAL_PROFILE)
    assert result["has_external_egress"] is False
    assert result["local_only"] is True
    assert result["external_host_count"] == 0
    assert [h["host"] for h in result["hosts"]] == ["127.0.0.1:11434"]
    assert result["hosts"][0]["is_local"] is True
    assert result["provider_resolution"] == "explicit_url"


def test_local_provider_without_endpoint_stays_local():
    result = extract_egress_from_profile({"id": "a", "provider": "ollama", "model": "llama3"})
    assert result["has_external_egress"] is False
    assert result["provider_resolution"] == "local_provider"
    assert result["hosts"] == []


def test_cloud_profile_maps_provider_to_known_api_host():
    result = extract_egress_from_profile(CLOUD_PROFILE)
    assert result["has_external_egress"] is True
    assert [h["host"] for h in result["hosts"]] == ["openrouter.ai"]
    assert result["hosts"][0]["sources"] == [
        {"node_id": "agent-cloud", "field": "provider", "url": ""}
    ]
    assert result["provider_resolution"] == "provider_default_host"
    assert any("abgebildet (Annahme)" in w for w in result["warnings"])


def test_unknown_provider_yields_warning_instead_of_guess():
    result = extract_egress_from_profile({"id": "a", "provider": "mystery-llm"})
    assert result["hosts"] == []
    assert result["has_external_egress"] is False
    assert result["provider_resolution"] == "unknown_provider"
    assert any("unbekannt" in w for w in result["warnings"])


def test_dag_collects_and_deduplicates_hosts_with_source_proof():
    dag = {
        "id": "wf-1",
        "nodes": [
            {"id": "n1", "type": "agent", "webhook_url": "https://hooks.example.com/cb"},
            {
                "id": "n2",
                "type": "agent",
                "urls": ["https://api.example.com/v1", "https://hooks.example.com/cb"],
            },
            {"id": "n3", "type": "agent", "base_url": "http://localhost:8080"},
        ],
    }
    result = extract_egress_from_dag(dag)
    assert [h["host"] for h in result["hosts"]] == [
        "hooks.example.com",
        "api.example.com",
        "localhost:8080",
    ]
    by_host = {h["host"]: h for h in result["hosts"]}
    assert [(s["node_id"], s["field"]) for s in by_host["hooks.example.com"]["sources"]] == [
        ("n1", "webhook_url"),
        ("n2", "urls"),
    ]
    assert by_host["hooks.example.com"]["source_count"] == 2
    assert by_host["localhost:8080"]["is_local"] is True
    assert result["has_external_egress"] is True
    assert result["node_count"] == 3
    assert result["workflow_id"] == "wf-1"


def test_dag_scans_mcp_refs_in_allowed_tools():
    dag = {"id": "wf", "nodes": [{"id": "n1", "allowed_tools": ["mcp://fs.internal/sse"]}]}
    result = extract_egress_from_dag(dag)
    assert [h["host"] for h in result["hosts"]] == ["fs.internal"]
    assert result["hosts"][0]["sources"][0]["field"] == "allowed_tools"


def test_dag_without_nodes_is_empty_but_stable():
    result = extract_egress_from_dag({})
    assert result["hosts"] == []
    assert result["node_count"] == 0
    assert result["has_external_egress"] is False
    assert result["warnings"]


def test_invalid_and_empty_urls_are_reported_not_raised():
    assert normalize_host("") == (None, "empty_url")
    assert normalize_host("example.com:9000") == (None, "invalid_url")
    result = extract_egress_from_profile({"id": "a", "provider": "openai", "base_url": ""})
    assert result["invalid_urls"] == []
    assert [h["host"] for h in result["hosts"]] == ["api.openai.com"]


def test_userinfo_credentials_never_appear_in_output():
    result = extract_egress_from_profile(
        {
            "id": "agent-secret",
            "provider": "openai",
            "base_url": "https://user:pass@api.example.com/v1?api_key=SUPERSECRET",
        }
    )
    assert [h["host"] for h in result["hosts"]] == ["api.example.com"]
    serialized = repr(result)
    assert "user:pass" not in serialized
    assert "SUPERSECRET" not in serialized
    assert result["hosts"][0]["sources"][0]["url"] == "https://api.example.com/v1"


@pytest.mark.parametrize(
    "host",
    ["127.0.0.1", "127.0.0.1:11434", "localhost", "localhost:8080", "[::1]", "omniroute"],
)
def test_local_hosts_are_recognised(host):
    assert is_local_host(host) is True


@pytest.mark.parametrize("host", ["api.openai.com", "hooks.example.com", "8.8.8.8"])
def test_external_hosts_are_not_local(host):
    assert is_local_host(host) is False


def test_extraction_is_deterministic():
    assert extract_egress_from_profile(CLOUD_PROFILE) == extract_egress_from_profile(CLOUD_PROFILE)


def test_preview_endpoint_evaluates_hosts_against_global_policy(monkeypatch):
    client = _client(monkeypatch)
    response = client.post(
        "/api/security/egress-spec-preview",
        json={
            "profile": {
                "id": "agent-secret",
                "provider": "openai",
                "base_url": "https://user:pass@api.example.com/v1?api_key=SUPERSECRET",
            },
            "dag_def": {
                "id": "wf",
                "nodes": [
                    {"id": "n1", "base_url": "http://127.0.0.1:11434"},
                    {"id": "n2", "urls": ["https://openrouter.ai/api/v1"]},
                ],
            },
        },
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["mode"] == "dry_run"
    assert set(body["sections"]) == {"profile", "dag"}
    verdicts = {h["host"]: h["global_policy_verdict"] for h in body["hosts"]}
    assert verdicts["127.0.0.1:11434"] == "local"
    assert verdicts["api.example.com"] in {"allowed", "blocked"}
    assert verdicts["openrouter.ai"] in {"allowed", "blocked"}
    assert body["summary"]["host_count"] == len(body["hosts"])
    assert body["summary"]["local"] == 1
    assert body["policy"]["default_policy"]
    assert "user:pass" not in response.text
    assert "SUPERSECRET" not in response.text


def test_preview_endpoint_blocks_raw_ip_and_unknown_domains(monkeypatch):
    client = _client(monkeypatch)
    body = client.post(
        "/api/security/egress-spec-preview",
        json={"dag_def": {"id": "wf", "nodes": [
            {"id": "n1", "urls": ["http://8.8.8.8/x", "https://hooks.example.com/x"]}
        ]}},
    ).json()
    verdicts = {h["host"]: h["global_policy_verdict"] for h in body["hosts"]}
    assert verdicts["8.8.8.8"] == "blocked"
    assert verdicts["hooks.example.com"] == "blocked"


def test_preview_endpoint_requires_profile_or_dag(monkeypatch):
    client = _client(monkeypatch)
    assert client.post("/api/security/egress-spec-preview", json={}).status_code == 422


def test_preview_endpoint_is_admin_only(monkeypatch):
    client = _client(monkeypatch, admin=False)
    response = client.post("/api/security/egress-spec-preview", json={"profile": {"id": "a"}})
    assert response.status_code == 503, response.text
