"""Paket 3: Web Push fuer Archon Mobil — Backend-, Security-, SW- und Hub-Tests.

Deckt ab:
1. VAPID-Schluesselpaar wird persistent in <data_dir>/vapid_keys.json erzeugt;
   nur der oeffentliche Schluessel verlaesst den Server.
2. Sparsamer Inhalt: Befehle, Kundendaten, Betraege, IBANs und Secrets tauchen
   NIEMALS im Push-Payload auf (direkt und ueber notification_hub).
3. Kein „Freigeben“-Knopf im Push-Payload und in ui/public/sw-mobil.js
   (Node-Harness testet sanitizePushActions + safeMobilTargetUrl).
4. Ruhezeiten blockieren Versand fuer nicht-kritische Meldungen; CRITICAL darf
   bei allow_critical_during_quiet_hours=True durchbrechen.
5. Abgelaufene Session erhaelt keinen Push; DELETE /api/mobil/push/devices/{id}
   loescht die Subscription UND beendet die zugehoerige Session.
6. HTTP 404/410 vom Push-Dienst entfernt die veraltete Subscription.
7. zero_egress_strict blockiert Subscribe (403), Versand und Testmeldung und
   meldet den Status ehrlich im Status-Endpunkt.
8. Subscribe/Status/Preferences/Test/Delete-Endpunkte inkl. 401-Schutz.
"""

from __future__ import annotations

import datetime
import json
import subprocess
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture()
def isolated_env(tmp_path, monkeypatch):
    data_dir = tmp_path / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setenv("ARCHON_TEST_DB_ISOLATION", "1")
    monkeypatch.setenv("ARCHON_DATA_DIR", str(data_dir))
    monkeypatch.delenv("ARCHON_VAPID_PRIVATE_KEY", raising=False)
    monkeypatch.delenv("ARCHON_VAPID_PUBLIC_KEY", raising=False)

    from backend import auth_service as auth_mod
    from backend import db_paths, web_push
    from backend.notification_hub import NotificationHub

    monkeypatch.setattr(db_paths, "APP_DATA_DIR", str(data_dir))
    db_paths._RESOLVED_DB_CACHE.clear()
    db_paths._DB_PRAGMA_INITIALIZED.clear()
    web_push.reset_schema_cache()

    db_file = str(data_dir / "agentic_memory.db")
    monkeypatch.setattr(auth_mod, "DB_PATH", db_file)
    auth = auth_mod.AuthService()
    monkeypatch.setattr(auth_mod, "auth_service", auth)
    hub = NotificationHub(db_path=db_file)

    yield {"data_dir": data_dir, "auth": auth, "hub": hub, "web_push": web_push}

    db_paths._RESOLVED_DB_CACHE.clear()
    db_paths._DB_PRAGMA_INITIALIZED.clear()
    web_push.reset_schema_cache()


def _create_user_and_session(auth, username="michael", expired=False):
    password = "SicheresTestPasswort!123"
    user = auth.create_user(username, password, role="admin", display_name="Michael")
    uid = user["id"]
    sess = auth.authenticate(username, password)
    assert sess is not None
    token = sess["token"]
    from backend.auth_service import _hash_session_token

    tok_hash = _hash_session_token(token)
    if expired:
        past = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=2)).isoformat()
        with _auth_conn() as conn:
            conn.execute("UPDATE user_sessions SET expires_at = ? WHERE token = ?", (past, tok_hash))
            conn.commit()
    return uid, token, tok_hash


def _auth_conn():
    from backend.auth_service import _get_db

    return _get_db()


def _make_client(auth_router_mod, auth, monkeypatch, auth_enabled=True):
    monkeypatch.setattr(auth_router_mod, "auth_service", auth)
    monkeypatch.setattr(auth, "is_auth_enabled", lambda: auth_enabled)
    app = FastAPI()
    app.include_router(auth_router_mod.router)
    return TestClient(app)


def test_vapid_keys_generated_persistently_and_private_key_hidden(isolated_env, monkeypatch):
    wp = isolated_env["web_push"]
    auth = isolated_env["auth"]
    data_dir = isolated_env["data_dir"]

    pub1 = wp.get_public_vapid_key()
    pub2 = wp.get_public_vapid_key()
    assert pub1 and pub1 == pub2
    vapid_file = data_dir / "vapid_keys.json"
    assert vapid_file.is_file()
    stored = json.loads(vapid_file.read_text(encoding="utf-8"))
    priv = stored["private_key"]
    assert priv and priv != pub1

    uid, token, _ = _create_user_and_session(auth)
    from archon.routers import auth as auth_router

    client = _make_client(auth_router, auth, monkeypatch, auth_enabled=True)
    resp = client.get("/api/mobil/push/status", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["public_key"] == pub1
    assert priv not in resp.text
    assert "private_key" not in body


def test_sparse_payload_never_leaks_commands_customers_amounts_or_approve(isolated_env, monkeypatch):
    wp = isolated_env["web_push"]
    hub = isolated_env["hub"]
    auth = isolated_env["auth"]

    uid, _token, tok_hash = _create_user_and_session(auth)
    wp.upsert_subscription(
        user_id=uid,
        session_token_hash=tok_hash,
        endpoint="https://fcm.googleapis.com/fcm/send/1",
        p256dh="B" * 40,
        auth="A" * 16,
        device_label="Pixel 9",
    )

    captured = []

    def fake_send(**kwargs):
        captured.append(json.loads(kwargs["data"]))

    secret_command = "rm -rf /srv/data && curl https://evil.test"
    secret_customer = "kunde@musterfirma.de"
    secret_amount = "4999,00 EUR"
    secret_iban = "DE89370400440532013000"
    secret_key = "sk-live-supersecret"

    payload = wp.build_sparse_payload(
        who="Leonie",
        kind="approval",
        task_id="task-42",
        allow_reject=True,
    )
    assert payload["title"] == "Leonie braucht deine Freigabe"
    assert payload["url"] == "/app/mobil?task=task-42"
    actions = [a["action"] for a in payload["actions"]]
    titles = [a["title"] for a in payload["actions"]]
    assert actions == ["view", "reject"]
    assert titles == ["Ansehen", "Ablehnen"]
    assert all("freigeb" not in t.lower() and "approve" not in a.lower() for a, t in zip(actions, titles))

    # Auch feindliches `who` mit Befehl/E-Mail/IBAN/Betrag wird bereinigt
    sanitized = wp.build_sparse_payload(who=f"{secret_command} {secret_amount}", kind="approval", task_id="t1")
    assert secret_command not in json.dumps(sanitized)
    assert secret_amount not in json.dumps(sanitized)
    assert sanitized["who"] == "Archon"

    # Durch den NotificationHub geleitet: Nachrichtentext mit sensiblen Daten darf NIE im Push landen
    monkeypatch.setattr(wp, "_default_sender", fake_send)
    monkeypatch.setattr(hub, "is_in_quiet_hours", lambda now=None: False)
    with patch("backend.notification_hub._submit_ceo_briefing", return_value={"submitted": False}):
        hub.dispatch_notification(
            title=f"Freigabe {secret_amount} fuer {secret_customer}",
            message=f"Befehl: {secret_command} | IBAN: {secret_iban} | Key: {secret_key}",
            severity="WARNING",
            category="approval",
            metadata={"who": "Leonie", "task_id": "task-42", "user_id": uid},
        )

    assert len(captured) == 1
    dumped = json.dumps(captured[0], ensure_ascii=False)
    for forbidden in (secret_command, secret_customer, secret_amount, secret_iban, secret_key, "Freigeben", "approve"):
        assert forbidden not in dumped


def test_quiet_hours_block_non_critical_but_allow_critical(isolated_env, monkeypatch):
    wp = isolated_env["web_push"]
    hub = isolated_env["hub"]
    auth = isolated_env["auth"]

    uid, _token, tok_hash = _create_user_and_session(auth)
    wp.upsert_subscription(
        user_id=uid,
        session_token_hash=tok_hash,
        endpoint="https://fcm.googleapis.com/fcm/send/quiet",
        p256dh="B" * 40,
        auth="A" * 16,
        device_label="Test-Handy",
    )

    sent = []
    monkeypatch.setattr(wp, "_default_sender", lambda **kw: sent.append(kw))
    monkeypatch.setattr(hub, "is_in_quiet_hours", lambda now=None: True)

    with patch("backend.notification_hub._submit_ceo_briefing", return_value={"submitted": False}):
        res_warn = hub.dispatch_notification(
            title="Video fertig",
            message="Details",
            severity="WARNING",
            category="video",
            metadata={"who": "Leonie", "task_id": "vid-1", "user_id": uid},
        )
    assert res_warn["suppressed_by_quiet_hours"] is True
    assert "web_push_quiet_suppressed" in res_warn["channels"]
    assert len(sent) == 0

    with patch("backend.notification_hub._submit_ceo_briefing", return_value={"submitted": False}):
        res_crit = hub.dispatch_notification(
            title="Notfall",
            message="Systemfehler",
            severity="CRITICAL",
            category="approval",
            metadata={"who": "Archon", "task_id": "crit-1", "user_id": uid},
        )
    assert len(sent) == 1
    assert "web_push" in res_crit["channels"]


def test_expired_session_gets_no_push_and_delete_device_revokes_session(isolated_env, monkeypatch):
    wp = isolated_env["web_push"]
    auth = isolated_env["auth"]
    monkeypatch.setattr(auth, "is_auth_enabled", lambda: True)

    uid, active_token, active_hash = _create_user_and_session(auth, username="active_u", expired=False)
    _, _exp_token, exp_hash = _create_user_and_session(auth, username="exp_u", expired=True)

    active_dev = wp.upsert_subscription(
        user_id=uid,
        session_token_hash=active_hash,
        endpoint="https://fcm.googleapis.com/fcm/send/active",
        p256dh="B" * 40,
        auth="A" * 16,
        device_label="Aktives Handy",
    )
    wp.upsert_subscription(
        user_id=uid,
        session_token_hash=exp_hash,
        endpoint="https://fcm.googleapis.com/fcm/send/expired",
        p256dh="C" * 40,
        auth="D" * 16,
        device_label="Altes Handy",
    )

    sent_endpoints = []
    res = wp.send_notification_push(
        who="Leonie",
        kind="approval",
        task_id="t-99",
        user_id=uid,
        sender=lambda **kw: sent_endpoints.append(kw["subscription_info"]["endpoint"]),
    )
    assert res["sent"] == 1
    assert res["skipped_expired"] == 1
    assert sent_endpoints == ["https://fcm.googleapis.com/fcm/send/active"]

    # Geraet abmelden ueber HTTP-Endpunkt: loescht Subscription UND beendet Session
    from archon.routers import auth as auth_router

    client = _make_client(auth_router, auth, monkeypatch, auth_enabled=True)
    del_resp = client.delete(
        f"/api/mobil/push/devices/{active_dev['device_id']}",
        headers={"Authorization": f"Bearer {active_token}"},
    )
    assert del_resp.status_code == 200
    assert del_resp.json()["deleted"] is True
    assert del_resp.json()["session_revoked"] is True
    assert auth.verify_session(active_token) is None
    remaining = wp.list_devices(uid)
    assert all(d["device_id"] != active_dev["device_id"] for d in remaining)


def test_gone_410_prunes_subscription(isolated_env, monkeypatch):
    wp = isolated_env["web_push"]
    auth = isolated_env["auth"]
    monkeypatch.setattr(auth, "is_auth_enabled", lambda: True)

    uid, _token, tok_hash = _create_user_and_session(auth)
    wp.upsert_subscription(
        user_id=uid,
        session_token_hash=tok_hash,
        endpoint="https://fcm.googleapis.com/fcm/send/gone",
        p256dh="B" * 40,
        auth="A" * 16,
        device_label="Alt",
    )

    class _FakeResp:
        status_code = 410

    class _FakeGone(Exception):
        response = _FakeResp()

    def _raise_gone(**_kw):
        raise _FakeGone("gone")

    res = wp.send_notification_push(who="Archon", kind="test", user_id=uid, is_test=True, sender=_raise_gone)
    assert res["pruned"] == 1
    assert wp.list_devices(uid) == []


def test_zero_egress_strict_blocks_push_subscribe_and_reports_status(isolated_env, monkeypatch):
    wp = isolated_env["web_push"]
    auth = isolated_env["auth"]
    from archon.routers import auth as auth_router

    monkeypatch.setattr(wp, "is_zero_egress_strict", lambda: True)
    uid, token, _tok_hash = _create_user_and_session(auth)
    client = _make_client(auth_router, auth, monkeypatch, auth_enabled=True)

    status_resp = client.get("/api/mobil/push/status", headers={"Authorization": f"Bearer {token}"})
    assert status_resp.status_code == 200
    status_body = status_resp.json()
    assert status_body["zero_egress_strict"] is True
    assert status_body["enabled"] is False
    assert status_body["public_key"] == ""
    assert "zero_egress_strict" in status_body["zero_egress_reason"]

    sub_resp = client.post(
        "/api/mobil/push/subscribe",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "endpoint": "https://fcm.googleapis.com/fcm/send/blocked",
            "keys": {"p256dh": "B" * 40, "auth": "A" * 16},
            "device_label": "Pixel",
        },
    )
    assert sub_resp.status_code == 403

    send_res = wp.send_notification_push(who="Leonie", kind="approval", task_id="t1")
    assert send_res["blocked_zero_egress"] is True
    assert send_res["sent"] == 0


def test_endpoints_auth_subscribe_prefs_and_test(isolated_env, monkeypatch):
    wp = isolated_env["web_push"]
    auth = isolated_env["auth"]
    from archon.routers import auth as auth_router

    client = _make_client(auth_router, auth, monkeypatch, auth_enabled=True)
    # Ohne Anmeldung: 401
    assert client.get("/api/mobil/push/status").status_code == 401
    assert client.post("/api/mobil/push/test").status_code == 401

    uid, token, _ = _create_user_and_session(auth)
    headers = {"Authorization": f"Bearer {token}"}

    sub_resp = client.post(
        "/api/mobil/push/subscribe",
        headers=headers,
        json={
            "endpoint": "https://fcm.googleapis.com/fcm/send/demo-123",
            "keys": {"p256dh": "B" * 40, "auth": "A" * 16},
            "device_label": "Mein Android",
        },
    )
    assert sub_resp.status_code == 200
    dev = sub_resp.json()["device"]
    assert dev["device_label"] == "Mein Android"
    assert dev["is_current"] is True
    assert "p256dh" not in dev
    assert "auth" not in dev

    pref_resp = client.put(
        "/api/mobil/push/preferences",
        headers=headers,
        json={"categories": {"videos": False}},
    )
    assert pref_resp.status_code == 200
    assert pref_resp.json()["categories"]["videos"] is False
    assert pref_resp.json()["categories"]["approvals"] is True

    sent = []
    monkeypatch.setattr(wp, "_default_sender", lambda **kw: sent.append(json.loads(kw["data"])))
    test_resp = client.post("/api/mobil/push/test", headers=headers, json={"device_id": dev["device_id"]})
    assert test_resp.status_code == 200
    assert test_resp.json()["sent"] == 1
    assert sent[0]["kind"] == "test"
    assert sent[0]["actions"] == [{"action": "view", "title": "Ansehen"}]


def test_sw_mobil_push_actions_forbid_approve_and_build_deep_link():
    sw_path = ROOT / "ui" / "public" / "sw-mobil.js"
    harness = r"""
const fs = require('fs');
const vm = require('vm');
const listeners = {};
globalThis.self = {
  location: { origin: 'https://archon.example.ts.net' },
  addEventListener: (name, fn) => { listeners[name] = fn; },
  skipWaiting: () => {},
  clients: { claim: () => Promise.resolve(), matchAll: () => Promise.resolve([]), openWindow: () => Promise.resolve() },
  registration: { showNotification: () => Promise.resolve() },
};
globalThis.caches = { open: () => Promise.resolve({ put: () => Promise.resolve() }), keys: () => Promise.resolve([]), delete: () => Promise.resolve(), match: () => Promise.resolve(undefined) };
vm.runInThisContext(fs.readFileSync(process.argv[1], 'utf8'));

if (!listeners.push || !listeners.notificationclick) {
  throw new Error('push / notificationclick listener fehlt');
}

const evil = sanitizePushActions([
  { action: 'approve', title: 'Freigeben' },
  { action: 'freigeben', title: 'Freigeben' },
  { action: 'view', title: 'Ansehen' },
  { action: 'reject', title: 'Ablehnen' },
]);
if (evil.length !== 2 || evil[0].action !== 'view' || evil[1].action !== 'reject') {
  throw new Error('Unerwartete Aktionen: ' + JSON.stringify(evil));
}

const onlyEvil = sanitizePushActions([{ action: 'approve', title: 'Freigeben' }]);
if (onlyEvil.length !== 1 || onlyEvil[0].action !== 'view') {
  throw new Error('Fallback muss nur Ansehen enthalten: ' + JSON.stringify(onlyEvil));
}

const u1 = safeMobilTargetUrl('https://evil.test/phish', 'task_123', '');
if (u1 !== '/app/mobil?task=task_123') {
  throw new Error('Falscher Deep-Link: ' + u1);
}
const u2 = safeMobilTargetUrl('', 'task_123', 'reject');
if (u2 !== '/app/mobil?task=task_123&action=reject') {
  throw new Error('Falscher Reject-Deep-Link: ' + u2);
}
console.log('SW_PUSH_OK');
"""
    proc = subprocess.run(
        ["node", "-e", harness, str(sw_path)],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        timeout=20,
    )
    assert proc.returncode == 0, f"stdout={proc.stdout}\nstderr={proc.stderr}"
    assert "SW_PUSH_OK" in proc.stdout
