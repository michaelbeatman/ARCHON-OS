# -*- coding: utf-8 -*-
"""Chirurgischer Test-Nachschlag B: HTTP-TestClient-Durchstich bis Audit-Kette.

Echter Request-Durchlauf gegen die FastAPI-Router-Instanz
``archon.routers.auth`` (POST /api/auth/login → GET /api/auth/me), mit
  * isolierter Temp-Audit-DB (Singleton + DB_PATH auf tmp_path gebogen),
  * isoliertem Temp-Vault (Auth-/Session-DB in tmp_path, inkl. Seed-Admin),
  * validen Auth-Headern (Bearer-Token aus der echten Login-Antwort),
  * abschließendem, vollständigem Audit-Chain-Check gegen die Temp-Kette.

Kein Container, kein ./data, keine echten Secrets, kein Gate-Relax.
"""
from __future__ import annotations

import json
import sqlite3
import sys

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

ADMIN_PASSWORD = "SurgicalE2E-Testpw-2026!"


@pytest.fixture
def http_env(tmp_path, monkeypatch):
    """Isoliert Audit-Singleton, Auth-Vault und App-Auth-Delegation."""
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("ARCHON_AUDIT_HMAC_KEY", "surgical-http-e2e-hmac-key-32-bytes-minimum")
    monkeypatch.delenv("ARCHON_AUDIT_HMAC_EPOCHS", raising=False)
    monkeypatch.delenv("ARCHON_AUDIT_ANCHOR_EPOCHS", raising=False)
    monkeypatch.delenv("ARCHON_AUDIT_ANCHOR_EPOCH_FROM", raising=False)
    monkeypatch.setenv("ARCHON_AUDIT_ANCHOR_KEY", "surgical-http-e2e-anchor-key")
    monkeypatch.setenv("ARCHON_AUDIT_ANCHOR_PATH", str(tmp_path / "vault" / "anchor.log"))
    monkeypatch.delenv("ARCHON_GLOBAL_DAILY_COST_CAP_EUR", raising=False)

    import backend.audit_log as al

    audit_db = str(tmp_path / "vault" / "audit.db")
    import os
    os.makedirs(os.path.dirname(audit_db), exist_ok=True)
    monkeypatch.setattr(al, "DB_PATH", audit_db)
    log = al.ChainedAuditLog(db_path=audit_db, start_anchor=False)
    monkeypatch.setattr(al, "chained_audit_log", log)

    import backend.auth_service as aus

    monkeypatch.setattr(aus, "DB_PATH", str(tmp_path / "vault" / "agentic_memory.db"))
    monkeypatch.setenv("ARCHON_INITIAL_ADMIN_PASSWORD", ADMIN_PASSWORD)
    fresh_service = aus.AuthService()
    fresh_service.is_auth_enabled = staticmethod(lambda: True)
    monkeypatch.delitem(sys.modules, "main", raising=False)

    import archon.routers.auth as auth_router

    monkeypatch.setattr(auth_router, "auth_service", fresh_service)

    app = FastAPI()
    app.include_router(auth_router.router)
    return TestClient(app), log, audit_db


def test_http_testclient_e2e_until_audit_chain(tmp_path, http_env):
    client, log, audit_db = http_env

    # 1) Echter HTTP-Request mit Header-Kontext gegen den echten Login-Router.
    response = client.post(
        "/api/auth/login",
        json={"username": "admin", "password": ADMIN_PASSWORD},
        headers={
            "User-Agent": "archon-surgical-e2e/1.0",
            "X-Forwarded-For": "192.0.2.10",
        },
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["status"] == "success"
    token = str(body["token"])
    assert token.startswith("tok_")
    assert body["user"]["role"] == "admin"

    # 2) Zweiter echter Request MIT dem gültigen Auth-Header (kein Fallback-Admin).
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200, me.text
    assert me.json()["user"]["role"] == "admin"
    assert me.json()["user"]["username"] == "admin"
    assert me.json()["auth_enabled"] is True

    # Negativprobe: TestClient hält das Login-Cookie — erst entfernen, sonst greift
    # der Session-Cookie statt des ungültigen Headers.
    client.cookies.clear()
    anon = client.get("/api/auth/me", headers={"Authorization": "Bearer invalid-token"})
    assert anon.status_code == 200
    assert anon.json()["user"]["role"] == "anonymous"

    # 3) Vollständiger Audit-Eintrag in der ISOLIERTEN Temp-Kette.
    with sqlite3.connect(audit_db) as conn:
        rows = conn.execute(
            "SELECT id, category, action, agent_id, payload_json, prev_hash, current_hash "
            "FROM audit_log ORDER BY id ASC"
        ).fetchall()
    assert rows, "Login hat keinen Audit-Eintrag in der Temp-DB hinterlassen"
    login_rows = [r for r in rows if r[1] == "auth" and r[2] == "login_success"]
    assert len(login_rows) == 1
    event = login_rows[0]
    assert event[3] == "admin", event
    payload = json.loads(event[4])
    assert payload["user_id"] or payload.get("role") == "admin"
    # Header-Kontext ist gehasht angekommen (keine Klartext-PII).
    assert payload.get("client_ip_hash") and payload.get("user_agent_hash")
    assert payload["client_ip_hash"] != "192.0.2.10"

    # 4) Abschließender Chain-Check über alle Blöcke (HMAC + Hash-Kette).
    result = log.verify_integrity()
    assert result["valid"] is True, result
    assert int(result.get("hmac_blocks") or 0) >= len(rows)
