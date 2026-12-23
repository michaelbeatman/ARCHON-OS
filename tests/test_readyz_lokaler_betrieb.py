"""/readyz im lokalen Betrieb: grosse Modell-Liste und abgeschalteter Heartbeat."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_grosse_modell_liste_ist_kein_ausfall(monkeypatch):
    from archon.services import health_probes as hp
    from utils import safe_http

    body = json.dumps({"data": [{"id": "m" * 1000} for _ in range(1500)]}).encode()
    assert len(body) > 1024 * 1024

    def fake_request(url, *, timeout, max_bytes, **_):
        if len(body) > max_bytes:
            raise ValueError("Groessenlimit")
        return 200, {}, body

    monkeypatch.setattr(hp, "_validate_probe_target_url", lambda url: None)
    monkeypatch.setattr(safe_http, "safe_http_request", fake_request)
    assert hp._probe_external_dependency("omniroute", "http://omniroute/v1/models") == ""


def test_schalter_schaltet_heartbeat_trotz_adresse_ab(monkeypatch):
    from backend import fleet_self_healing as fsh

    monkeypatch.setenv("ARCHON_HEARTBEAT_WEBHOOK_URL", "http://example.invalid/heartbeat")
    monkeypatch.setenv("ARCHON_DEAD_MAN_SWITCH_ENABLED", "0")
    monkeypatch.setattr(fsh, "_HEARTBEAT_WEBHOOK_FAILURES", 0)
    assert fsh._get_heartbeat_webhook_url() == ""
    assert fsh._post_heartbeat_webhook("ok", force=True) is False
    assert fsh.get_heartbeat_webhook_failure_count() == 0


def test_compose_reicht_den_schalter_durch():
    compose = (ROOT / "docker-compose.yml").read_text(encoding="utf-8")
    assert "ARCHON_DEAD_MAN_SWITCH_ENABLED=${ARCHON_DEAD_MAN_SWITCH_ENABLED:-}" in compose
