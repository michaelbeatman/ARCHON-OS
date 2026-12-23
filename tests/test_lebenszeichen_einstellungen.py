"""Lebenszeichen und Alertmanager: Einstellungen, Setup-Assistent, Versand."""

import json
from pathlib import Path

import pytest
import yaml
from fastapi import FastAPI
from fastapi.testclient import TestClient

from archon.routers import monitoring_settings
from backend import dead_man_switch as dms
from backend import fleet_self_healing as fleet
from backend import onboarding_wizard as wizard
from utils import safe_http

ROOT = Path(__file__).resolve().parents[1]
API = "/api/v1/settings/monitoring"
KUMA = "http://uptime-kuma:3001/api/push/geheim?status=up&msg=OK&ping="


@pytest.fixture
def sent(monkeypatch, tmp_path):
    """Sauberer Stand ohne .env-Werte; zeichnet alle ausgehenden Aufrufe auf."""
    monkeypatch.setattr(dms, "CONFIG_FILE", str(tmp_path / "monitoring.json"))
    monkeypatch.setattr(fleet, "_status_config_paths", lambda: [])
    monkeypatch.setattr(fleet, "_HEARTBEAT_WEBHOOK_LAST_TS", 0.0)
    monkeypatch.setattr(fleet, "_HEARTBEAT_WEBHOOK_FAILURES", 0)
    monkeypatch.setattr(fleet, "_report_webhook_alert", lambda *a: None)
    monkeypatch.setattr(monitoring_settings, "require_admin_or_503", lambda request: None)
    for name in ("ARCHON_HEARTBEAT_WEBHOOK_URL", "ARCHON_DEAD_MAN_SWITCH_ENABLED",
                 "ARCHON_WEBHOOK_HMAC_SECRET", "TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"):
        monkeypatch.delenv(name, raising=False)
    calls = []

    def fake(url, **kw):
        calls.append((kw.get("method", "GET"), url, kw))
        return 200, {}, b"OK"

    monkeypatch.setattr(safe_http, "safe_http_request", fake)
    monkeypatch.setattr(dms, "check_public_url_with_ip", lambda url: url)
    return calls


@pytest.fixture
def client(sent):
    app = FastAPI()
    app.include_router(monitoring_settings.router)
    return TestClient(app)


def test_speichern_gilt_sofort_und_geht_vor_env(client, monkeypatch):
    monkeypatch.setenv("ARCHON_DEAD_MAN_SWITCH_ENABLED", "0")
    assert client.get(API).json()["heartbeat"]["state"] == "off"
    r = client.post(API, json={"enabled": True, "url": KUMA})
    assert r.status_code == 200, r.text
    assert r.json()["heartbeat"]["state"] == "waiting"
    assert "geheim" not in r.text
    assert fleet._post_heartbeat_webhook("ok") is True
    assert client.get(API).json()["heartbeat"]["state"] == "ok"
    # Ausschalten behaelt die Adresse.
    off = client.post(API, json={"enabled": False}).json()["heartbeat"]
    assert off["state"] == "off" and off["url_hint"] == "http://uptime-kuma:3001/…"
    assert client.post(API, json={"enabled": True}).status_code == 200


@pytest.mark.parametrize("url", [
    "", "ftp://x/y", "http://hc-ping.com/abc", "https://u:p@hc-ping.com/abc",
    "http://alertmanager:9093/api/v2/alerts",
])
def test_unbrauchbare_adresse_wird_abgelehnt(client, url):
    assert client.post(API, json={"enabled": True, "url": url}).status_code == 400
    assert dms.load_saved() is None


def test_speichern_braucht_adminrechte(client, monkeypatch):
    from fastapi import HTTPException

    def deny(request):
        raise HTTPException(status_code=403)

    monkeypatch.setattr(monitoring_settings, "require_admin_or_503", deny)
    for path in ("", "/test-heartbeat", "/test-alert"):
        assert client.post(API + path, json={"enabled": False}).status_code == 403


def test_ping_dienste_erhalten_auch_die_stoerung(sent):
    dms.send(KUMA, "ok")
    dms.send(KUMA, "stale")
    dms.send("https://hc-ping.com/abc", "ok")
    dms.send("https://hc-ping.com/abc", "stale")
    assert [(m, u) for m, u, _ in sent] == [
        ("GET", "http://uptime-kuma:3001/api/push/geheim?status=up&msg=ok"),
        ("GET", "http://uptime-kuma:3001/api/push/geheim?status=down&msg=stale"),
        ("GET", "https://hc-ping.com/abc"),
        ("GET", "https://hc-ping.com/abc/fail"),
    ]
    assert "uptime-kuma:3001" in sent[0][2]["allowed"]
    assert sent[2][2]["public_only"] is True


def test_eingeschaltet_ohne_adresse_ist_sichtbar(sent, monkeypatch):
    monkeypatch.setenv("ARCHON_DEAD_MAN_SWITCH_ENABLED", "1")
    assert fleet.heartbeat_settings()["state"] == "missing_url"


def test_testalarm_nur_mit_telegram(client, sent, monkeypatch):
    assert client.post(f"{API}/test-alert").json()["ok"] is False
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "t")
    monkeypatch.setenv("TELEGRAM_CHAT_ID", "1")
    assert client.post(f"{API}/test-alert").json()["ok"] is True
    method, url, kw = sent[-1]
    assert (method, url) == ("POST", "http://alertmanager:9093/api/v2/alerts")
    assert json.loads(kw["data"])[0]["labels"]["severity"] == "critical"


def test_assistent_speichert_nur_aenderungen(sent, monkeypatch):
    monkeypatch.setenv("ARCHON_DEAD_MAN_SWITCH_ENABLED", "0")
    assert wizard._heartbeat_change({}) is None
    assert wizard._heartbeat_change({"dead_man_switch_enabled": False, "heartbeat_webhook_url": None}) is None
    assert wizard._heartbeat_change({"dead_man_switch_enabled": True, "heartbeat_webhook_url": KUMA}) == (True, KUMA)
    with pytest.raises(ValueError):
        wizard._heartbeat_change({"dead_man_switch_enabled": True})


def test_assistent_nimmt_die_felder_an():
    from archon.routers.onboarding import IntegrationsInput

    data = IntegrationsInput(dead_man_switch_enabled=True, heartbeat_webhook_url=KUMA).model_dump(exclude_unset=True)
    assert data == {"dead_man_switch_enabled": True, "heartbeat_webhook_url": KUMA}


def test_compose_startet_ohne_adresse():
    services = yaml.safe_load((ROOT / "docker-compose.yml").read_text(encoding="utf-8"))["services"]
    assert "ARCHON_HEARTBEAT_WEBHOOK_URL=${ARCHON_HEARTBEAT_WEBHOOK_URL:-}" in services["archon-os"]["environment"]
