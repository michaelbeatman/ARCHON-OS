"""Serverbetrieb: /metrics, Client-IP hinter Caddy  und Anmeldepflicht."""

from __future__ import annotations

import re
from pathlib import Path

import pytest
from archon_security_support import GATE_PASSED, import_main, run_gate, status_of
from starlette.requests import Request

from backend.auth_service import AuthService
from utils import rate_limit

ROOT = Path(__file__).resolve().parents[1]


def _request(path="/", method="GET", headers=None, client="172.18.0.5"):
    raw = [(k.lower().encode(), v.encode()) for k, v in (headers or {}).items()]
    return Request({
        "type": "http", "method": method, "path": path, "raw_path": path.encode(),
        "query_string": b"", "headers": raw, "client": (client, 1), "server": ("archon", 8501),
        "scheme": "http", "state": {},
    })


@pytest.fixture()
def main_mit_login(monkeypatch):
    main = import_main()
    monkeypatch.setattr(main.auth_service, "is_auth_enabled", lambda: True)
    monkeypatch.setattr(main.auth_service, "verify_session", lambda tok: None)
    return main


def test_metrics_bleibt_fuer_lokale_abnehmer_offen(main_mit_login):
    assert status_of(run_gate(main_mit_login, _request("/metrics"))) == GATE_PASSED


@pytest.mark.parametrize("header", ["X-Forwarded-For", "X-Forwarded-Host", "X-Real-IP", "Forwarded"])
def test_metrics_ueber_proxy_verlangt_anmeldung(main_mit_login, header):
    antwort = run_gate(main_mit_login, _request("/metrics", headers={header: "203.0.113.7"}))
    assert status_of(antwort) == 401


def test_health_bleibt_ueber_proxy_offen(main_mit_login):
    antwort = run_gate(main_mit_login, _request("/health", headers={"X-Forwarded-For": "203.0.113.7"}))
    assert status_of(antwort) == GATE_PASSED


def test_domain_erzwingt_anmeldung(monkeypatch):
    for name in ("ARCHON_REQUIRE_AUTH", "ENVIRONMENT", "ARCHON_ENV", "ARCHON_BIND_IP",
                 "UVICORN_HOST", "HOST", "ARCHON_DOMAIN"):
        monkeypatch.delenv(name, raising=False)
    assert AuthService._must_force_auth() is False
    monkeypatch.setenv("ARCHON_DOMAIN", "archon.example.org")
    assert AuthService._must_force_auth() is True


def test_nur_der_caddy_container_darf_die_client_ip_melden(monkeypatch):
    """Sonst teilen sich hinter Caddy alle eine IP, und Fremde sperren den Login."""
    monkeypatch.setenv("ARCHON_RATE_LIMIT_TRUST_FORWARDED", "1")
    monkeypatch.setenv("ARCHON_RATE_LIMIT_TRUSTED_PROXIES", "caddy")
    monkeypatch.setattr(rate_limit, "_PROXY_NAME_CACHE", {})
    monkeypatch.setattr(
        rate_limit.socket, "getaddrinfo", lambda name, port: [(2, 1, 6, "", ("172.18.0.5", 0))])
    kopf = {"X-Forwarded-For": "203.0.113.7"}
    assert rate_limit.client_ip(_request(headers=kopf)) == "203.0.113.7"
    assert rate_limit.client_ip(_request(headers=kopf, client="172.18.0.9")) == "172.18.0.9"


def test_unbekannter_proxyname_schafft_kein_vertrauen(monkeypatch):
    def _fehler(name, port):
        raise OSError("unbekannt")

    monkeypatch.setenv("ARCHON_RATE_LIMIT_TRUST_FORWARDED", "1")
    monkeypatch.setenv("ARCHON_RATE_LIMIT_TRUSTED_PROXIES", "caddy")
    monkeypatch.setattr(rate_limit, "_PROXY_NAME_CACHE", {})
    monkeypatch.setattr(rate_limit.socket, "getaddrinfo", _fehler)
    assert rate_limit.client_ip(_request(headers={"X-Forwarded-For": "1.2.3.4"})) == "172.18.0.5"


def test_caddy_definiert_die_routen_vor_dem_import():
    """Caddy bricht sonst mit 'File to import not found: gateway_routes' ab."""
    text = (ROOT / "config" / "caddy" / "Caddyfile").read_text(encoding="utf-8")
    assert text.index("(gateway_routes) {") < text.index("import gateway_routes")


def test_server_caddyfile_veroeffentlicht_nur_archon():
    text = (ROOT / "config" / "caddy" / "server" / "Caddyfile").read_text(encoding="utf-8")
    assert re.findall(r"reverse_proxy (\S+)", text) == ["archon-os:8501"]
    assert "auto_https off" not in text and "Strict-Transport-Security" in text
    assert "/metrics" in text and "/readyz" in text
