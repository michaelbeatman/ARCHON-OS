"""Rechte je Agent und die drei allgemeinen MCP-Werkzeuge."""

from __future__ import annotations

import asyncio

import pytest
from fastapi import FastAPI, Request

from backend import mcp_rights
from backend.mcp_catalog import Catalog
from backend.mcp_generic import PRINCIPAL, compact, principal, request

ALL = {area: "write" for area in mcp_rights.AREAS}


@pytest.mark.parametrize("method,path", [
    ("GET", "/api/operations/keys"), ("POST", "/api/auth/users"), ("PUT", "/api/operations/keys/k/rights"),
    ("POST", "/api/operations/approvals/requests/r/approve"), ("POST", "/api/operations/mcp-access"),
    ("POST", "/api/operations/mcp/call"), ("GET", "/api/provider-keys"), ("POST", "/api/llm-providers/save-key"),
    ("POST", "/api/v2/workflows/dag/runs/r/resume"), ("PATCH", "/api/operations/kanban/tasks/t/status"),
    ("POST", "/api/operations/kanban/tasks/t/approve"), ("POST", "/api/needs-me/topics/t"),
    ("POST", "/api/arcx/runs/r/n/apply"), ("POST", "/api/settings"), ("GET", "/api/v1/container/file/content"),
    ("GET", "/docs"),
])
def test_zugaenge_und_entscheidungen_bleiben_gesperrt(method, path):
    assert mcp_rights.classify(method, path).locked


@pytest.mark.parametrize("method,path,area,sensitive", [
    ("GET", "/api/erp/documents", "finanzen", False), ("POST", "/api/erp/documents", "finanzen", True),
    ("DELETE", "/api/crm/contacts/c", "kommunikation", True), ("POST", "/api/crm/contacts", "kommunikation", False),
    ("POST", "/api/channels/c/send", "kommunikation", True),
    ("POST", "/api/v2/content-machine/assets/a/publish", "inhalte", True),
    ("POST", "/api/hermes/profiles/p/model", "agenten", True), ("POST", "/api/v1/container/exec", "system", True),
    ("POST", "/api/v2/workflows/templates/t/run", "workflows", False),
    ("POST", "/api/v2/workflows/templates", "workflows", True),
    ("POST", "/api/operations/kanban/tasks", "aufgaben", False), ("POST", "/api/neu/etwas", "sonstiges", True),
])
def test_bereich_und_schutzbedarf(method, path, area, sensitive):
    access = mcp_rights.classify(method, path)
    assert (access.area, access.sensitive, access.locked) == (area, sensitive, False)


def test_rechte_entscheiden_je_bereich():
    key = {"rights": {"finanzen": "read"}}

    def call(function):
        return mcp_rights.problem(mcp_rights.CALL, {"function": function}, key)

    assert call("GET /api/erp/documents") == ""
    assert "nicht ändern" in call("POST /api/erp/documents")
    assert "nicht lesen" in call("GET /api/crm/contacts")
    assert "gesperrt" in call("GET /api/operations/keys")
    assert "nicht lesen" in mcp_rights.problem("archon__list_tasks", {}, key)
    assert mcp_rights.problem("archon__list_my_approvals", {}, key) == ""
    assert "keinem Bereich zugeordnet" in mcp_rights.problem("archon__neu", {}, key)


def test_ohne_rechte_bleibt_alles_wie_bisher():
    assert mcp_rights.problem("archon__list_tasks", {}, {}) == ""
    assert "noch keine Rechte" in mcp_rights.problem(mcp_rights.FIND, {}, {})
    chat = {"scope": "agent_execute", "hitl": True, "domain": "agent_dispatch"}
    assert mcp_rights.effective_policy("archon__chat_with_agent", chat, {}, {})["hitl"] is True
    trusted = {"rights": {"agenten": "write"}}
    assert mcp_rights.effective_policy("archon__chat_with_agent", chat, {}, trusted)["hitl"] is False
    assert mcp_rights.effective_policy("archon__cancel_task", {"scope": "admin_full"}, {}, trusted)["hitl"] is True


def test_jedes_feste_werkzeug_hat_einen_bereich():
    from backend.mcp_gateway import TOOL_SECURITY_POLICY

    assert set(TOOL_SECURITY_POLICY) <= set(mcp_rights.TOOL_AREAS)


def test_kaputte_rechte_werden_abgelehnt():
    with pytest.raises(ValueError):
        mcp_rights.clean_rights({"alles": "write"})
    with pytest.raises(ValueError):
        mcp_rights.clean_rights({"finanzen": "root"})
    assert mcp_rights.clean_rights({"finanzen": "none", "wissen": "read"}) == {"wissen": "read"}


def _app() -> FastAPI:
    app = FastAPI()

    @app.get("/api/crm/contacts/{contact_id}")
    def contact(contact_id: str, request: Request):
        return {"id": contact_id, "as": request.scope.get(PRINCIPAL, {}).get("username"), "api_key": "geheim"}

    @app.get("/api/crm/contacts/export")
    def export():
        return {}

    @app.delete("/api/auth/users/{user_id}")
    def delete_user(user_id: str):
        return {}

    return app


def test_suche_zeigt_nur_erlaubtes():
    catalog = Catalog(_app().openapi())
    found = catalog.search("contacts", {"kommunikation": "read"})["functions"]
    assert {f["function"] for f in found} == {"GET /api/crm/contacts/{contact_id}", "GET /api/crm/contacts/export"}
    assert catalog.search("users", ALL)["count"] == 0
    assert catalog.search("contacts", {"finanzen": "write"})["count"] == 0
    assert catalog.get("DELETE /api/auth/users/{user_id}") is None


@pytest.mark.parametrize("value", ["..", "a/b", "", "x?y=1", "%2e%2e", "export"])
def test_pfadangaben_koennen_nicht_umlenken(value):
    catalog = Catalog(_app().openapi())
    args = {"function": "GET /api/crm/contacts/{contact_id}", "path_params": {"contact_id": value}}
    call, problem = catalog.prepare(args)
    if value == "export":  # die aeltere Route gewinnt, also genau die genannte Funktion
        assert call is not None
    else:
        assert call is None and problem


def test_aufruf_laeuft_unter_dem_schluessel_und_ohne_geheimnisse():
    app = _app()
    catalog = Catalog(app.openapi())
    call, _problem = catalog.prepare({"function": "GET /api/crm/contacts/{contact_id}",
                                      "path_params": {"contact_id": "c 1"}})
    assert call is not None
    result = asyncio.run(request(app, call, {}, principal({"key_id": "k1"}, False)))
    assert result["status"] == "success"
    assert result["result"] == {"id": "c 1", "as": "mcp-key:k1", "api_key": "[ausgeblendet]"}


def test_grosse_ergebnisse_werden_gekuerzt():
    result, shortened = compact({"rows": [{"t": "x" * 500} for _ in range(500)]})
    assert shortened and len(result["rows"]) < 100
    assert compact({"freier Schlüssel mit Text": 1})[0] == [{"key": "freier Schlüssel mit Text", "value": 1}]
