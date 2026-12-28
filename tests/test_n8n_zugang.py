"""Der n8n-Schluessel oeffnet nur die Aufrufe der mitgelieferten Workflows."""
from __future__ import annotations

import asyncio
import importlib.util
import json
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi import HTTPException
from fastapi.responses import JSONResponse

from archon.middleware.auth_gate import AuthGateDeps, run_auth_gate_middleware
from archon.routers._rbac import require_session_actor
from archon.routers.auth import require_admin
from archon.services import automation_token

ROOT = Path(__file__).resolve().parents[1]
TOKEN = "n" * 43


@pytest.fixture
def zugang(monkeypatch, tmp_path):
    from backend import db_paths
    from backend.auth_service import auth_service

    monkeypatch.setattr(db_paths, "APP_DATA_DIR", str(tmp_path))
    monkeypatch.setattr(auth_service, "is_auth_enabled", lambda: True)
    monkeypatch.setattr(auth_service, "verify_session", lambda _t: None)
    (tmp_path / automation_token.TOKEN_NAME).write_text(TOKEN + "\n", encoding="utf-8")
    return tmp_path


def _as(user) -> Any:
    return SimpleNamespace(state=SimpleNamespace(user=user), headers={})


def _call(method, path, token=TOKEN, **headers):
    seen = {}

    async def _next(request):
        seen["user"] = request.state.user
        return JSONResponse({"ok": True})

    request: Any = SimpleNamespace(
        url=SimpleNamespace(path=path), method=method, cookies={}, state=SimpleNamespace(user=None),
        headers={"x-archon-service-token": token, **headers},
    )
    deps = AuthGateDeps(
        request_has_service_token=lambda _r: False, auth_unavailable_response=lambda: JSONResponse({}, status_code=503),
        auth_public_exact=set(), auth_public_prefixes=(), auth_api_prefixes=("/api/",), auth_protected_prefixes=(),
    )
    return asyncio.run(run_auth_gate_middleware(request, _next, deps)).status_code, seen.get("user")


@pytest.mark.parametrize(("method", "path"), sorted(automation_token.ALLOWED))
def test_erlaubte_aufrufe_kommen_durch(zugang, method, path):
    status, user = _call(method, path)
    assert status == 200
    assert require_admin(_as(user))["username"] == "n8n"


@pytest.mark.parametrize(("method", "path"), [
    ("POST", "/api/operations/tasks"), ("DELETE", "/api/crm/contacts"), ("POST", "/api/crm/contacts"),
    ("GET", "/api/settings"), ("POST", "/api/system/backup-db/"), ("POST", "/api/system/backup-db/restore"),
    ("POST", "/api/decisions/decide"),
])
def test_alles_andere_bleibt_gesperrt(zugang, method, path):
    assert _call(method, path) == (403, None)


def test_kein_mandantenwechsel_und_keine_freigaben(zugang):
    assert _call("GET", "/api/crm/contacts", **{"x-tenant-id": "andere"})[0] == 403
    with pytest.raises(HTTPException) as exc:
        require_session_actor(_as(automation_token.principal()))
    assert exc.value.status_code == 403


def test_falscher_kurzer_oder_fehlender_schluessel(zugang):
    assert _call("POST", "/api/system/backup-db", token="x" * 43)[0] == 401
    (zugang / automation_token.TOKEN_NAME).write_text("kurz", encoding="utf-8")
    assert _call("POST", "/api/system/backup-db", token="kurz")[0] == 401
    (zugang / automation_token.TOKEN_NAME).unlink()
    assert _call("POST", "/api/system/backup-db")[0] == 401


def _script():
    spec = importlib.util.spec_from_file_location("n8n_zugang", ROOT / "scripts" / "n8n_zugang_einrichten.py")
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _workflows():
    names = ("n8n_routine_workflows.json", "n8n_workflows_bundle.json")
    return [w for n in names for w in json.loads((ROOT / "scripts" / n).read_text(encoding="utf-8"))]


def test_liste_passt_zu_den_workflows():
    used = {
        (str(p.get("method") or "GET"), str(p["url"]).split(":8501", 1)[1])
        for w in _workflows() for p in (n["parameters"] for n in w["nodes"] if n["type"] == "n8n-nodes-base.httpRequest")
        if ":8501" in str(p.get("url"))
    }
    # Der Feed-Workflow ruft scan-now mit GET auf, die Route kennt nur POST.
    assert used - {("GET", "/api/inbox-watcher/scan-now")} == set(automation_token.ALLOWED)


def test_einrichtung_aendert_nur_archon_aufrufe():
    module = _script()
    flows = _workflows()
    flows[0]["nodes"].append({"type": "n8n-nodes-base.httpRequest", "parameters": {
        "url": "https://example.org", "headerParameters": {"parameters": [{"name": "X-Archon-Service-Token", "value": "alt"}]}}})
    own = {"id": "eigener", "active": False, "nodes": json.loads(json.dumps(flows[0]["nodes"]))}
    chosen = module.select([*flows, own], TOKEN)
    assert flows[0]["nodes"][-1]["parameters"]["headerParameters"]["parameters"][0]["value"] == "alt"
    assert TOKEN not in json.dumps(own)
    assert len(chosen) == 8 and {w["id"] for w in chosen} <= module.known_ids()


def test_einrichtung_ersetzt_nur_den_kaputten_empfaenger():
    module, flows = _script(), _workflows()
    receiver = next(w for w in flows if w["id"] == "a7c3f1e9b2d84f6a")
    assert receiver not in module.select(flows, TOKEN)
    good = json.loads(json.dumps(receiver["nodes"]))
    receiver["nodes"][0]["parameters"]["responseMode"] = "response"
    assert receiver in module.select(flows, TOKEN)
    assert receiver["nodes"] == good


def test_einrichtung_schaltet_nichts_ungefragt_ein():
    flows = _workflows()
    flows[0]["active"] = False
    with pytest.raises(RuntimeError, match="ausgeschaltet"):
        _script().select(flows, TOKEN)


def test_stuendliche_suche_laeuft_in_der_echten_app(zugang, monkeypatch):
    from fastapi.testclient import TestClient

    import main
    from backend import inbox_watcher, internet_watchdog

    async def _scan():
        return {"status": "ok"}

    monkeypatch.setattr(inbox_watcher, "scan_and_process_inbox", _scan)
    monkeypatch.setattr(internet_watchdog, "run_watchdog_scan", lambda _force: {"new_findings": 0})
    client = TestClient(main.app, headers={"X-Archon-Service-Token": TOKEN})
    done = client.post("/api/inbox-watcher/scan-now")
    assert (done.status_code, done.json()) == (200, {"status": "ok", "internet_watchdog": {"new_findings": 0}})
    assert client.post("/api/operations/tasks", json={"title": "x"}).status_code == 403
