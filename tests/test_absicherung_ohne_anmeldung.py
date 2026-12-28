"""Was ohne Anmeldung erreichbar ist, und dass Testlaeufe echte Einstellungen schonen."""

from __future__ import annotations

import hashlib
import importlib.util
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture()
def fremder(monkeypatch):
    """Aufrufer ohne Sitzung, Anmeldepflicht aktiv."""
    import main

    monkeypatch.setenv("ARCHON_REQUIRE_AUTH", "true")
    return TestClient(main.app, raise_server_exceptions=False, follow_redirects=False)


@pytest.mark.parametrize("pfad", ["/docs", "/docs/oauth2-redirect", "/redoc", "/openapi.json"])
def test_api_beschreibung_verlangt_anmeldung(fremder, pfad):
    antwort = fremder.get(pfad)
    assert antwort.status_code == 307
    assert antwort.headers["location"].startswith("/login")


@pytest.mark.parametrize(("methode", "pfad"), [
    ("GET", "/api/debug-db"),
    ("POST", "/api/sandbox"),
    ("POST", "/api/sandbox/execute"),
    ("POST", "/api/auth/agent-authenticator/verify"),
])
def test_heikle_endpunkte_verlangen_anmeldung(fremder, methode, pfad):
    assert fremder.request(methode, pfad, json={}).status_code == 401


def test_api_beschreibung_mit_sitzung_weiter_erreichbar(fremder, monkeypatch):
    from backend.auth_service import auth_service

    monkeypatch.setattr(
        auth_service, "verify_session",
        lambda token: {"username": "micha", "role": "admin"} if token == "gueltig" else None,
    )
    kopf = {"x-archon-session": "gueltig"}
    assert fremder.get("/docs", headers=kopf).status_code == 200
    assert fremder.get("/openapi.json", headers=kopf).status_code == 200


def test_bibliothekssuche_schickt_bei_strengem_datenschutz_nichts_raus(monkeypatch):
    from backend import privacy_router

    pfad = ROOT / "plugins" / "arcx" / "ceo-cadre-governance" / "library_rag.py"
    spec = importlib.util.spec_from_file_location("library_rag_absicherung", pfad)
    assert spec and spec.loader
    rag = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(rag)

    gesendet: list = []

    def _urlopen(req, timeout=None):
        gesendet.append(req.full_url)
        raise OSError("Testende")

    monkeypatch.setenv("OPENROUTER_API_KEY", "test")
    monkeypatch.setattr(rag.urllib.request, "urlopen", _urlopen)

    assert rag._embed_query_openrouter("Suchtext") is None
    assert len(gesendet) == 1  # Normalbetrieb: Suche nutzt OpenRouter wie bisher

    streng = {**privacy_router.get_privacy_config(), "zero_egress_strict": True}
    monkeypatch.setattr(privacy_router, "get_privacy_config", lambda: streng)
    assert rag._embed_query_openrouter("Suchtext") is None
    assert len(gesendet) == 1


def test_speichern_im_test_laesst_echte_dateien_unberuehrt():
    from backend import autonomy_settings

    dateien = [ROOT / "settings.json", ROOT / "data" / "privacy_routing.json"]

    def stand():
        return [hashlib.sha256(p.read_bytes()).hexdigest() for p in dateien if p.is_file()]

    vorher = stand()
    autonomy_settings.save_autonomy_settings({"concurrency": {"max_concurrent_agents": 3}})
    assert stand() == vorher
