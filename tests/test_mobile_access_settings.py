"""Tests fuer Paket 1b: Mobiler Zugang (Tailscale Serve) in Settings & Setup-Wizard.

Prueft:
- Admin-Schutz fuer GET/PUT /api/auth/passkey/mobile-access (401 anonym, 403 operator/viewer, 200 admin)
- Strenge Validierung ungueltiger Origins (Pfad/Query/Fragment/kein Schema -> 400)
- HTTP fuer Nicht-Localhost abgelehnt (400), http://localhost:8501 erlaubt
- Speicherung in passkey_hitl.json erweitert Allowlist und erzwingt Auth (_must_force_auth() == True)
- Env-Adressen aus ARCHON_PASSKEY_ORIGINS bleiben Teil der Allowlist
- Gespeicherte trusted_proxies werden fuer Proxy-HTTPS-Erkennung respektiert
- Kein Lesen oder Schreiben von .env
- Tailscale-Binary-Erkennung ohne Secrets/Subprocess
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Dict, Optional

import pytest
from fastapi import HTTPException
from starlette.requests import Request

TAILSCALE_ORIGIN = "https://mein-pc.tail1234.ts.net"
SECOND_ORIGIN = "https://laptop.tail1234.ts.net"
LOCAL_ORIGIN = "http://localhost:8501"


def _make_request(
    headers: Optional[Dict[str, str]] = None,
    *,
    client_ip: str = "127.0.0.1",
    method: str = "GET",
    path: str = "/api/auth/passkey/mobile-access",
) -> Request:
    raw = [(k.lower().encode("latin-1"), v.encode("latin-1")) for k, v in (headers or {}).items()]
    return Request({
        "type": "http",
        "http_version": "1.1",
        "method": method,
        "scheme": "http",
        "path": path,
        "raw_path": path.encode("ascii"),
        "query_string": b"",
        "root_path": "",
        "headers": raw,
        "client": (client_ip, 50000),
        "server": ("127.0.0.1", 8501),
    })


@pytest.fixture()
def isolated_env(tmp_path: Path, monkeypatch):
    import backend.passkey_hitl as pk

    passkey_file = tmp_path / "passkey_hitl.json"
    monkeypatch.setattr(pk, "CONFIG_DIR", str(tmp_path))
    monkeypatch.setattr(pk, "PASSKEY_FILE", str(passkey_file))
    for env_key in (
        "ARCHON_REQUIRE_AUTH",
        "ENVIRONMENT",
        "ARCHON_ENV",
        "ARCHON_DOMAIN",
        "ARCHON_BIND_IP",
        "UVICORN_HOST",
        "HOST",
        "ARCHON_PASSKEY_ORIGINS",
        "ARCHON_PASSKEY_ORIGIN",
        "ARCHON_PASSKEY_RP_ID",
        "ARCHON_PASSKEY_TRUSTED_HOSTS",
        "ARCHON_TRUSTED_PROXIES",
        "ARCHON_RATE_LIMIT_TRUSTED_PROXIES",
    ):
        monkeypatch.delenv(env_key, raising=False)
    return pk, tmp_path, passkey_file


def _mock_user(monkeypatch, auth_router, role: str, *, auth_enabled: bool = True):
    monkeypatch.setattr(auth_router.auth_service, "is_auth_enabled", lambda: auth_enabled)
    monkeypatch.setattr(
        auth_router,
        "get_current_user_from_request",
        lambda req: {
            "id": f"usr_{role}",
            "username": role,
            "role": role,
            "auth_enabled": auth_enabled,
        },
    )


def test_mobile_access_endpoints_require_admin(isolated_env, monkeypatch):
    from archon.routers import auth as auth_router

    req = _make_request()
    payload = auth_router.MobileAccessConfigRequest(mobile_origins=[TAILSCALE_ORIGIN])

    _mock_user(monkeypatch, auth_router, "anonymous", auth_enabled=True)
    with pytest.raises(HTTPException) as exc_get_anon:
        auth_router.api_get_mobile_access(req)
    assert exc_get_anon.value.status_code == 401
    with pytest.raises(HTTPException) as exc_put_anon:
        auth_router.api_put_mobile_access(req, payload)
    assert exc_put_anon.value.status_code == 401

    for role in ("viewer", "operator"):
        _mock_user(monkeypatch, auth_router, role, auth_enabled=True)
        with pytest.raises(HTTPException) as exc_get:
            auth_router.api_get_mobile_access(req)
        assert exc_get.value.status_code == 403
        with pytest.raises(HTTPException) as exc_put:
            auth_router.api_put_mobile_access(req, payload)
        assert exc_put.value.status_code == 403

    _mock_user(monkeypatch, auth_router, "admin", auth_enabled=True)
    res = auth_router.api_get_mobile_access(req)
    assert res["status"] == "success"
    assert res["mobile_origins"] == []
    assert res["trusted_proxies"] == []
    assert res["auth_forced"] is False
    assert isinstance(res["tailscale_installed"], bool)


@pytest.mark.parametrize(
    "bad_origin",
    [
        "http://mein-pc.tail1234.ts.net",
        "http://203.0.113.10:8501",
        "https://mein-pc.tail1234.ts.net/app",
        "https://mein-pc.tail1234.ts.net?x=1",
        "https://mein-pc.tail1234.ts.net#frag",
        "mein-pc.tail1234.ts.net",
        "ftp://mein-pc.tail1234.ts.net",
        "https://",
        "https://bad host.ts.net",
    ],
)
def test_put_rejects_invalid_or_insecure_non_local_origins(isolated_env, monkeypatch, bad_origin):
    from archon.routers import auth as auth_router

    _, _, passkey_file = isolated_env
    _mock_user(monkeypatch, auth_router, "admin", auth_enabled=True)

    payload = auth_router.MobileAccessConfigRequest(mobile_origins=[bad_origin])
    with pytest.raises(HTTPException) as exc:
        auth_router.api_put_mobile_access(_make_request(method="PUT"), payload)
    assert exc.value.status_code == 400
    assert not passkey_file.exists()


def test_put_rejects_invalid_trusted_proxy(isolated_env, monkeypatch):
    from archon.routers import auth as auth_router

    _mock_user(monkeypatch, auth_router, "admin", auth_enabled=True)
    payload = auth_router.MobileAccessConfigRequest(
        mobile_origins=[TAILSCALE_ORIGIN],
        trusted_proxies=["not-an-ip"],
    )
    with pytest.raises(HTTPException) as exc:
        auth_router.api_put_mobile_access(_make_request(method="PUT"), payload)
    assert exc.value.status_code == 400


def test_put_saves_to_passkey_json_enables_allowlist_and_forces_auth(isolated_env, monkeypatch):
    from archon.routers import auth as auth_router
    from backend.auth_service import AuthService

    pk, _, passkey_file = isolated_env
    _mock_user(monkeypatch, auth_router, "admin", auth_enabled=False)

    payload = auth_router.MobileAccessConfigRequest(
        mobile_origins=[f"{TAILSCALE_ORIGIN}/", LOCAL_ORIGIN, TAILSCALE_ORIGIN],
        trusted_proxies=["172.17.0.1", "172.17.0.1"],
    )
    res = auth_router.api_put_mobile_access(_make_request(method="PUT"), payload)

    assert res["status"] == "success"
    assert res["mobile_origins"] == [TAILSCALE_ORIGIN, LOCAL_ORIGIN]
    assert res["trusted_proxies"] == ["172.17.0.1"]
    assert res["auth_forced"] is True

    allowed_origins = {entry["origin"] for entry in res["allowed_identities"]}
    assert TAILSCALE_ORIGIN in allowed_origins
    assert LOCAL_ORIGIN in allowed_origins
    assert pk.has_non_local_passkey_identity() is True
    assert AuthService._must_force_auth() is True

    # Gespeicherte Datei pruefen
    raw = json.loads(passkey_file.read_text(encoding="utf-8"))
    assert raw["mobile_access"]["mobile_origins"] == [TAILSCALE_ORIGIN, LOCAL_ORIGIN]
    assert raw["mobile_access"]["trusted_proxies"] == ["172.17.0.1"]

    # .env-Snippet enthaelt alle erwarteten Schluessel
    snippet = res["env_snippet"]
    assert "ARCHON_BIND_IP=127.0.0.1" in snippet
    assert "ARCHON_DOMAIN=" in snippet
    assert f"ARCHON_PASSKEY_ORIGINS={LOCAL_ORIGIN},{TAILSCALE_ORIGIN}" in snippet
    assert "ARCHON_TRUSTED_PROXIES=172.17.0.1" in snippet

    # Request-Aufloesung akzeptiert gespeicherte Origin und lehnt fremde Hosts/Origins ab
    ts_req = _make_request({
        "origin": TAILSCALE_ORIGIN,
        "host": "mein-pc.tail1234.ts.net",
        "x-forwarded-proto": "https",
    })
    assert auth_router._request_rp_id_and_origin(ts_req) == ("mein-pc.tail1234.ts.net", TAILSCALE_ORIGIN)

    evil_req = _make_request({"origin": "https://evil.example", "host": "evil.example"})
    with pytest.raises(HTTPException) as exc_evil:
        auth_router._request_rp_id_and_origin(evil_req)
    assert exc_evil.value.status_code == 403

    # Gespeicherte trusted_proxy-IP wird fuer Proxy-HTTPS akzeptiert
    docker_req = _make_request(
        {"host": "mein-pc.tail1234.ts.net", "x-forwarded-proto": "https"},
        client_ip="172.17.0.1",
    )
    assert auth_router._is_trusted_proxy_peer(docker_req) is True
    assert auth_router._is_https_request(docker_req) is True


def test_env_origins_stay_in_allowlist_alongside_stored_origins(isolated_env, monkeypatch):
    from archon.routers import auth as auth_router

    pk, _, _ = isolated_env
    monkeypatch.setenv("ARCHON_PASSKEY_ORIGINS", f"{LOCAL_ORIGIN},{TAILSCALE_ORIGIN}")
    pk.save_mobile_access([SECOND_ORIGIN], [])

    identities = pk.passkey_allowed_identities()
    origins = {origin for _, origin in identities}
    assert {LOCAL_ORIGIN, TAILSCALE_ORIGIN, SECOND_ORIGIN}.issubset(origins)

    _mock_user(monkeypatch, auth_router, "admin", auth_enabled=True)
    res = auth_router.api_get_mobile_access(_make_request())
    assert res["env_origins_configured"] is True
    assert {LOCAL_ORIGIN, TAILSCALE_ORIGIN, SECOND_ORIGIN}.issubset(
        {entry["origin"] for entry in res["allowed_identities"]}
    )


def test_never_reads_or_writes_dotenv(isolated_env, monkeypatch):
    from archon.routers import auth as auth_router

    _, tmp_path, _ = isolated_env
    dotenv_path = tmp_path / ".env"
    dotenv_path.write_text("SECRET_TOKEN=do-not-touch\n", encoding="utf-8")
    real_open = open

    def guarded_open(file, *args, **kwargs):
        target = os.fspath(file) if not isinstance(file, int) else ""
        if target and os.path.basename(target).lower() == ".env":
            raise AssertionError(f"Unzulaessiger Zugriff auf .env: {target}")
        return real_open(file, *args, **kwargs)

    monkeypatch.setattr("builtins.open", guarded_open)
    _mock_user(monkeypatch, auth_router, "admin", auth_enabled=True)

    auth_router.api_get_mobile_access(_make_request())
    auth_router.api_put_mobile_access(
        _make_request(method="PUT"),
        auth_router.MobileAccessConfigRequest(mobile_origins=[TAILSCALE_ORIGIN]),
    )
    assert real_open(dotenv_path, "r", encoding="utf-8").read() == "SECRET_TOKEN=do-not-touch\n"


def test_stored_non_local_allows_genuine_loopback_without_env_override(isolated_env, monkeypatch):
    from archon.routers import auth as auth_router

    pk, _, _ = isolated_env
    pk.save_mobile_access([TAILSCALE_ORIGIN], [])

    loopback_req = _make_request({"origin": LOCAL_ORIGIN, "host": "localhost:8501"})
    assert auth_router._request_rp_id_and_origin(loopback_req) == ("localhost", LOCAL_ORIGIN)

    spoofed_req = _make_request({"origin": "https://evil.example", "host": "localhost:8501"})
    with pytest.raises(HTTPException) as exc:
        auth_router._request_rp_id_and_origin(spoofed_req)
    assert exc.value.status_code == 403


def test_tailscale_installed_detection(isolated_env, monkeypatch):
    pk, _, _ = isolated_env

    monkeypatch.setattr(pk.shutil, "which", lambda name: None)
    monkeypatch.setattr(pk.os.path, "isfile", lambda path: False)
    assert pk.is_tailscale_installed() is False

    monkeypatch.setattr(pk.shutil, "which", lambda name: "/usr/bin/tailscale" if name == "tailscale" else None)
    assert pk.is_tailscale_installed() is True

    monkeypatch.setattr(pk.shutil, "which", lambda name: None)
    monkeypatch.setattr(
        pk.os.path,
        "isfile",
        lambda path: path == r"C:\Program Files\Tailscale\tailscale.exe",
    )
    assert pk.is_tailscale_installed() is True
