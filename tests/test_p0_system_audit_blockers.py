"""
P0-Security-Regressionstests fuer die 4 Blocker aus dem 10-Subagenten-Systemtest:
  1. M66 Auth-Endpunkte (/challenge, /verify) fail-closed fuer Viewer / ohne Admin-Rolle
  2. M116 Lockfile-Integritaetspruefung zur Laufzeit in backend/tool_runtime.py
  3. Dry-Run-Gate fail-closed fuer mutierende Tools ausserhalb der Read-Only-Allowlist
     (z. B. create_file, db_insert, apply_sql)
  4. OpenBao/Vault KMS opt-in fail-closed ohne stillen Fallback auf lokalen Signing-Key
"""

from __future__ import annotations

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from backend import agent_authenticator as aa
from backend import tool_runtime, tool_warrants


def test_p0_1_m66_challenge_and_verify_block_viewer(tmp_path, monkeypatch):
    from archon.routers import _rbac
    from archon.routers.auth import router as auth_router

    monkeypatch.setattr(aa, "SETTINGS_PATH", str(tmp_path / "settings.json"))

    def _deny_viewer(request):
        raise HTTPException(status_code=403, detail="Admin erforderlich")

    monkeypatch.setattr(_rbac, "require_admin_or_503", _deny_viewer)

    app = FastAPI()
    app.include_router(auth_router)
    client = TestClient(app)

    r_ch = client.post(
        "/api/auth/agent-authenticator/challenge",
        json={"agent_id": "cfo", "action_category": "payments", "tool_name": "sepa_transfer"},
    )
    assert r_ch.status_code == 403

    r_ver = client.post(
        "/api/auth/agent-authenticator/verify",
        json={"challenge_id": "m66-fake", "signed_action_hash": "0" * 64},
    )
    assert r_ver.status_code == 403


def test_p0_2_tool_runtime_enforces_lockfile_fail_closed(monkeypatch):
    monkeypatch.setenv("ARCHON_ENFORCE_TOOL_LOCKFILE", "1")
    monkeypatch.setattr(
        tool_runtime,
        "_check_tool_lockfile_runtime",
        lambda **kwargs: {"ok": False, "error_code": "LOCKFILE_HASH_MISMATCH", "mismatches": ["plugins/x/plugin.json"]},
    )
    monkeypatch.setattr(tool_runtime, "_emit_tool_event", lambda *a, **k: True)

    res = tool_runtime.enforce_tool_execution(
        agent_id="architect",
        tool_name="read_file",
        args={"path": "README.md"},
    )
    assert res["allowed"] is False
    assert res["blocked"] is True
    assert res["gate"] == "tool_lockfile"
    assert res["reason"] == "LOCKFILE_HASH_MISMATCH"


def test_p0_3_dry_run_blocks_create_file_db_insert_apply_sql(monkeypatch):
    from backend import delegation_isolation

    monkeypatch.setattr(tool_runtime, "_check_tool_lockfile_runtime", lambda **kwargs: None)
    monkeypatch.setattr(delegation_isolation.policy_engine, "decide", lambda **kwargs: {"allowed": True})
    monkeypatch.setattr(tool_runtime, "_emit_tool_event", lambda *a, **k: True)
    monkeypatch.setattr(tool_runtime, "_record_tool_span", lambda *a, **k: None)

    for mutating_tool in ("create_file", "db_insert", "apply_sql"):
        res = tool_runtime.enforce_tool_execution(
            agent_id="coder",
            tool_name=mutating_tool,
            args={"target": "test_target"},
            dry_run=True,
        )
        assert res["allowed"] is False, f"{mutating_tool} haette bei dry_run=True geblockt werden muessen"
        assert res["gate"] == "dry_run_shadow"

    # Explizites Read-Only-Tool darf bei dry_run=True passieren
    res_read = tool_runtime.enforce_tool_execution(
        agent_id="coder",
        tool_name="read_file",
        args={"path": "README.md"},
        dry_run=True,
    )
    assert res_read["allowed"] is True


def test_p0_4_openbao_kms_fail_closed_without_secret(tmp_path, monkeypatch):
    from backend import secrets_provider

    class _EmptyKms:
        def get_secret(self, key: str):
            return None

    monkeypatch.setenv("ARCHON_SECRETS_PROVIDER", "openbao")
    monkeypatch.delenv("ARCHON_WARRANT_SECRET", raising=False)
    monkeypatch.setattr(secrets_provider, "get_secrets_provider", lambda env=None: _EmptyKms())

    with pytest.raises(RuntimeError, match="fail-closed"):
        tool_warrants._get_warrant_secret(key_file=str(tmp_path / "should_not_be_created.key"))

    assert not (tmp_path / "should_not_be_created.key").exists()
