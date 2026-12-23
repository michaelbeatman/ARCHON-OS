"""Inaktive Profile sind gesperrt: kein Chat, keine Soul, keine Akte, kein Prompt."""
import asyncio

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from archon.core import profiles as core_profiles
from archon.routers import (
    _rbac,
    hermes_profiles,
    hr,
    memory_ops,
    operations_prompts,
    operations_security,
    quickchat,
    telemetry,
)

PROFILE = [
    {"id": "default", "name": "Hermes", "status": "inactive", "prompt": "D-GEHEIM"},
    {"id": "schlaf", "name": "Schlaf", "status": "Inactive", "prompt": "GEHEIM", "prompt_en": "GEHEIM",
     "system_prompt": "GEHEIM", "system_prompt_en": "GEHEIM", "tools": ["terminal"], "skills": ["x"]},
    {"id": "wach", "name": "Wach", "status": "active", "prompt": "OFFEN"},
    {"id": "bereit", "name": "Bereit", "status": "standby", "prompt": "OFFEN"},
]

GESPERRTE_WEGE = [
    ("GET", "/api/v1/hermes/soul/{id}"),
    ("POST", "/api/v1/hermes/soul/{id}"),
    ("GET", "/api/v1/hr/personalakte/{id}"),
    ("POST", "/api/v1/hr/personalakte/{id}"),
    ("GET", "/api/v1/quickchat/session/{id}"),
    ("GET", "/prompts/{id}/versions"),
    ("GET", "/agents/{id}/scorecard"),
    ("GET", "/api/v1/agent/{id}/activity"),
    ("GET", "/api/v1/agent/{id}/projects"),
    ("GET", "/api/v1/agent/{id}/stats"),
    ("POST", "/api/hermes/profiles/{id}/soul-mode"),
    ("POST", "/api/hermes/profiles/{id}/model"),
    ("POST", "/api/hermes/profiles/{id}/avatar"),
]


@pytest.fixture
def client(monkeypatch):
    profile = [dict(p) for p in PROFILE]
    monkeypatch.setattr(core_profiles, "api_get_hermes_profiles", lambda *a, **k: profile)
    monkeypatch.setattr(hermes_profiles, "api_get_hermes_profiles", lambda *a, **k: profile)
    monkeypatch.setattr(_rbac, "_checker", lambda request: None)
    app = FastAPI()
    app.dependency_overrides[_rbac.forbid_viewer_writes] = lambda: None
    for modul in (hr, quickchat, operations_prompts, operations_security, telemetry, memory_ops, hermes_profiles):
        app.include_router(modul.router)
    return TestClient(app, raise_server_exceptions=False)


@pytest.mark.parametrize("methode,weg", GESPERRTE_WEGE)
def test_inaktives_profil_ist_gesperrt(client, methode, weg):
    antwort = client.request(methode, weg.format(id="schlaf"), json={})
    assert antwort.status_code == 423, antwort.text
    assert antwort.json()["detail"]["code"] == "PROFILE_INACTIVE"


@pytest.mark.parametrize("pid", ["wach", "bereit", "default", "unbekannt"])
@pytest.mark.parametrize("methode,weg", GESPERRTE_WEGE)
def test_andere_profile_sind_nicht_gesperrt(client, methode, weg, pid):
    if methode == "POST":
        pytest.skip("nur lesend, damit der Test nichts schreibt")
    assert client.request(methode, weg.format(id=pid)).status_code != 423


def test_speichern_eines_inaktiven_profils_ist_gesperrt(client, monkeypatch):
    gespeichert = []
    monkeypatch.setattr(hermes_profiles.profiles_service, "save_profile",
                        lambda payload: gespeichert.append(payload["id"]) or {"status": "success"})
    assert client.post("/api/hermes/profiles", json={"id": "schlaf", "prompt": ""}).status_code == 423
    assert client.post("/api/hermes/profiles", json={"id": "wach"}).status_code == 200
    assert client.post("/api/hermes/profiles", json={"id": "neu"}).status_code == 200
    assert gespeichert == ["wach", "neu"]


def test_aktivieren_bleibt_moeglich_und_oeffnet_das_profil(client, monkeypatch):
    monkeypatch.setitem(hermes_profiles._DEPS, "save_all_agent_profiles", lambda liste: None)
    monkeypatch.setitem(hermes_profiles._DEPS, "invalidate_paperclip_agents_cache", lambda: None)
    monkeypatch.setattr(hermes_profiles, "patch_profile_yaml", lambda *a, **k: True)
    monkeypatch.setattr(hermes_profiles, "invalidate_hermes_profiles_cache", lambda: None)
    monkeypatch.setattr(hermes_profiles, "add_ticker", lambda *a, **k: None)
    assert client.post("/api/hermes/profiles/schlaf/status", json={"status": "active"}).status_code == 200
    assert client.get("/api/v1/quickchat/session/schlaf").status_code != 423


@pytest.mark.parametrize("weg", ["/api/hermes/profiles", "/api/agents/profiles", "/api/hermes/profiles/lean"])
def test_listen_verraten_keinen_prompt_inaktiver_profile(client, weg):
    antwort = client.get(weg)
    zeilen = {p["id"]: p for p in antwort.json()}
    assert "GEHEIM" not in str(zeilen["schlaf"])
    assert zeilen["schlaf"]["name"] == "Schlaf"
    assert zeilen["schlaf"]["status"].lower() == "inactive"
    if not weg.endswith("lean"):
        assert zeilen["wach"]["prompt"] == "OFFEN"
        assert zeilen["default"]["prompt"] == "D-GEHEIM"


def test_chat_stream_lehnt_inaktives_profil_ab(monkeypatch):
    from archon.routers import chat

    monkeypatch.setattr(chat, "api_get_hermes_profiles", lambda *a, **k: PROFILE)
    with pytest.raises(HTTPException) as fehler:
        chat._prepare_chat_stream_context("schlaf", "hallo", None, None, None, None)
    assert fehler.value.status_code == 423


def test_direktchat_lehnt_inaktives_profil_ohne_dispatch_ab(monkeypatch):
    from archon.routers import agent_chat

    async def kein_dispatch(**kwargs):
        raise AssertionError("Dispatch trotz Sperre")

    monkeypatch.setattr(core_profiles, "api_get_hermes_profiles", lambda *a, **k: PROFILE)
    monkeypatch.setattr(agent_chat.core_dispatcher, "dispatch_to_omniroute_or_container", kein_dispatch)
    with pytest.raises(HTTPException) as fehler:
        asyncio.run(agent_chat.api_direct_agent_chat(
            agent_chat.DirectAgentChatRequest(agent_id="schlaf", message="hallo")))
    assert fehler.value.status_code == 423


def test_schnellchat_lehnt_ab_bevor_etwas_geschrieben_wird(monkeypatch):
    monkeypatch.setattr(core_profiles, "api_get_hermes_profiles", lambda *a, **k: PROFILE)

    class KeinSchreiben:
        def __getattr__(self, name):
            raise AssertionError(f"{name} trotz Sperre aufgerufen")

    monkeypatch.setattr("archon.core.provider_registry.get_provider", lambda name: KeinSchreiben())
    with pytest.raises(HTTPException) as fehler:
        asyncio.run(quickchat.api_quickchat_send(
            quickchat.QuickchatSendRequest(profile_id="schlaf", message="hallo")))
    assert fehler.value.status_code == 423


def test_telegram_weiterleitung_lehnt_inaktives_profil_ab(monkeypatch):
    from archon.routers import telegram

    class Main:
        @staticmethod
        def api_get_hermes_profiles():
            return PROFILE

    monkeypatch.setattr("archon.core.provider_registry.get_provider", lambda name: Main)
    with pytest.raises(HTTPException) as fehler:
        telegram._prepare_telegram_relay_payload("schlaf", "hallo", "", "")
    assert fehler.value.status_code == 423


def test_rollenliste_ohne_prompt_und_speichern_verliert_nichts(monkeypatch):
    from archon.routers import core_settings

    rollen = [{"id": "schlaf", "name": "Schlaf", "prompt": "GEHEIM"}, {"id": "wach", "prompt": "OFFEN"}]
    gespeichert = []

    class Main:
        load_roles = staticmethod(lambda: [dict(r) for r in rollen])
        save_roles = staticmethod(gespeichert.extend)

    monkeypatch.setattr(core_profiles, "api_get_hermes_profiles", lambda *a, **k: PROFILE)
    monkeypatch.setattr("archon.core.provider_registry.get_provider", lambda name: Main)
    monkeypatch.setattr(core_settings, "_require_admin", lambda request: None)
    monkeypatch.setattr(core_settings, "materialize_role_avatars", lambda r: r)
    liste = core_settings.api_get_roles()
    assert "GEHEIM" not in str(liste) and "OFFEN" in str(liste)
    core_settings.api_save_roles(None, liste)
    assert gespeichert == rollen


def _agent_schritte():
    """Alle Schritte aller mitgelieferten Abläufe, die ein Profil beauftragen."""
    from backend.workflow_templates import _builtin_templates

    return [
        (vorlage["id"], schritt)
        for vorlage in _builtin_templates()
        for schritt in vorlage["nodes"]
        if schritt.get("type", "agent") == "agent" and schritt.get("agent_id")
    ]


def test_ablaeufe_arbeiten_auch_mit_inaktiven_profilen(monkeypatch):
    """Die Sperre gilt für Menschen in der Oberfläche, nicht für Schritte eines Ablaufs."""
    from backend import dag_execution
    from backend.agent_aliases import resolve_agent_id

    schritte = _agent_schritte()
    assert "kurzvideo_pilot" in {vorlage for vorlage, _ in schritte}
    ids = {resolve_agent_id(schritt["agent_id"]) for _, schritt in schritte}
    inaktiv = [{"id": pid, "name": pid, "prompt": f"PROMPT {pid}", "status": "inactive"} for pid in ids]
    beauftragt = []

    async def dispatch(node, _verbrauch, _modell, **kw):
        beauftragt.append(kw["agent_id"])
        assert f"PROMPT {kw['agent_id']}" in kw["system_prompt"]
        return {"status": "error", "error": "Testende"}, True

    monkeypatch.setattr(core_profiles, "api_get_hermes_profiles", lambda *a, **k: inaktiv)
    monkeypatch.setattr(dag_execution, "_dispatch_with_node_budget", dispatch)
    monkeypatch.setattr(dag_execution, "_update_kanban_task_status", lambda *a, **k: None)
    for _, schritt in schritte:
        asyncio.run(dag_execution.default_agent_node_executor(dict(schritt), {}))
    assert beauftragt == [resolve_agent_id(schritt["agent_id"]) for _, schritt in schritte]


def test_kein_ablauf_braucht_den_hermes_container():
    """Geparkte Profile fehlen nur im Hermes-Container. Dorthin gehen allein die Container-Namen selbst."""
    import core_dispatcher
    from archon.core.dispatch_helpers import CONTAINER_BRANCHES
    from backend.agent_aliases import resolve_agent_id
    from backend.workflow_templates import _builtin_templates

    ids = {
        resolve_agent_id(schritt["agent_id"])
        for vorlage in _builtin_templates()
        for schritt in vorlage["nodes"]
        if schritt.get("agent_id")
    }
    assert "research_scout" in ids  # auch die Themenvorschläge laufen unter diesem Profil
    assert not ids & set(CONTAINER_BRANCHES)
    for pid in ids:
        zweig = core_dispatcher._dispatch_container_branch(pid, pid, "Hallo", "modell", 5, "")
        assert asyncio.run(zweig) is None
