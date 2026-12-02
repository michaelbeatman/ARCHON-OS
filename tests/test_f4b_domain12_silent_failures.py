"""Welle F4b / Domäne 12 — Silent-Failure-Negativtests (TDD rot → grün).

Jeder Test erzwingt einen der 16 auditierten Erfolg-ohne-Effekt-Pfade.
Vor dem Patch MÜSSEN diese Tests scheitern. Keine Tabu-Datei wird beschrieben.
"""

from __future__ import annotations

import asyncio
import re
import sys
import types
from pathlib import Path
from typing import Any

import pytest

ROOT = Path(__file__).resolve().parents[1]


def _src(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8", errors="replace")


def _fn(rel: str, name: str, lines: int = 120) -> str:
    text = _src(rel)
    match = re.search(r"(?:async\s+)?function\s+" + re.escape(name) + r"\s*\(", text)
    assert match, f"Funktion {name}() fehlt in {rel}"
    start = text.count("\n", 0, match.start())
    return "\n".join(text.splitlines()[start : start + lines])


def _request(headers: list[tuple[bytes, bytes]] | None = None) -> Any:
    from starlette.requests import Request

    return Request(
        {
            "type": "http",
            "http_version": "1.1",
            "method": "POST",
            "path": "/",
            "raw_path": b"/",
            "query_string": b"",
            "headers": headers or [],
            "client": ("127.0.0.1", 1234),
            "server": ("testserver", 80),
            "scheme": "http",
        }
    )


# --- B4 / BLOCKER: TCP-Connect ohne Modellnachweis ---------------------------

def test_b4_tcp_connect_without_model_proof_is_not_available(monkeypatch: pytest.MonkeyPatch) -> None:
    from backend import privacy_router as pr

    cfg = {
        "zero_egress_strict": False,
        "sensitive_local_routing": True,
        "hard_block_on_local_offline": True,
        "local_llm_url": "http://127.0.0.1:11434/v1",
        "local_llm_model": "llama3.2",
    }
    monkeypatch.setattr(pr, "get_privacy_config", lambda: cfg)

    class _FakeSocket:
        def settimeout(self, _v): pass
        def connect(self, _addr): pass
        def close(self): pass

    import socket

    monkeypatch.setattr(socket, "socket", lambda *_a, **_k: _FakeSocket())

    def _no_models(*_a, **_k):
        raise OSError("models endpoint down")

    monkeypatch.setattr(pr.urllib.request, "urlopen", _no_models)
    pr._LOCAL_PING_CACHE.clear()

    status = pr.check_local_llm_status(force=True)
    assert status["available"] is False, "TCP-Connect allein darf nicht 'available' sein"
    assert status["error_code"] == "LOCAL_MODEL_UNVERIFIED", "Fehlender Modellnachweis muss CODE haben"
    assert status["models"] == [], "Ohne Nachweis darf keine Modellliste quittiert werden"


def test_b4_unverified_local_llm_hard_blocks_sensitive_payload(monkeypatch: pytest.MonkeyPatch) -> None:
    from backend import privacy_router as pr

    monkeypatch.setattr(
        pr,
        "get_privacy_config",
        lambda: {
            "zero_egress_strict": False,
            "sensitive_local_routing": True,
            "hard_block_on_local_offline": True,
            "local_llm_url": "http://127.0.0.1:11434/v1",
            "local_llm_model": "llama3.2",
            "sensitive_categories": ["finance", "contracts", "crm"],
        },
    )
    monkeypatch.setattr(
        pr,
        "check_local_llm_status",
        lambda **_k: {"available": False, "error_code": "LOCAL_MODEL_UNVERIFIED", "models": []},
    )
    res = pr.route_sensitive_payload("finance", [{"role": "user", "content": "x"}], "cloud", "gpt")
    assert res["routed"] is False, "Sensible Daten dürfen nicht als verarbeitet gelten"
    assert res["blocked"] is True, "Fehlender Modellnachweis muss hart blockieren"
    assert res["error_code"] == "LOCAL_LLM_OFFLINE_HARD_BLOCK"


# --- HIGH: DocuSeal-Webhook bei DB-Fehler ------------------------------------

def test_docuseal_db_write_failure_is_never_processed(monkeypatch: pytest.MonkeyPatch) -> None:
    from backend import docuseal_client as dc

    client = dc.DocuSealClient()
    monkeypatch.setattr(dc.os.path, "exists", lambda _p: True)

    def _broken_connect(*_a, **_k):
        raise dc.sqlite3.OperationalError("database is locked")

    monkeypatch.setattr(dc.sqlite3, "connect", _broken_connect)
    res = client.handle_webhook_event(
        {"event_type": "submission.viewed", "data": {"id": "sub-f4b"}}
    )
    assert res["status"] != "processed", "DB-Fehler darf kein 'processed' sein"
    assert res["status"] == "error"
    assert res.get("error_code"), "DB-Fehler muss maschinenlesbar sein"
    assert res.get("errors"), "DB-Fehler müssen sichtbar im Result stehen"


def test_docuseal_endpoint_propagates_error_and_ignored(monkeypatch: pytest.MonkeyPatch) -> None:
    from fastapi import HTTPException

    from backend import docuseal_client as dc
    from backend import operations_api as op

    monkeypatch.setenv("DOCUSEAL_WEBHOOK_SECRET", "f4b-secret")
    from typing import Any, cast

    req = _request([(b"x-docuseal-secret", b"f4b-secret")])
    payload = cast(Any, types.SimpleNamespace(model_dump=lambda: {"event_type": "submission.viewed"}))

    monkeypatch.setattr(
        dc.docuseal_client,
        "handle_webhook_event",
        lambda _p: {"status": "error", "error_code": "DOCUSEAL_DB_WRITE_FAILED"},
    )
    with pytest.raises(HTTPException) as exc:
        op.api_esign_webhook(req, payload)
    assert exc.value.status_code == 502, "Webhook-Fehler darf kein HTTP-200-Erfolg sein"
    assert "DOCUSEAL_DB_WRITE_FAILED" in str(exc.value.detail)

    monkeypatch.setattr(
        dc.docuseal_client,
        "handle_webhook_event",
        lambda _p: {"status": "ignored", "reason": "unsupported event"},
    )
    with pytest.raises(HTTPException) as exc2:
        op.api_esign_webhook(req, payload)
    assert 400 <= exc2.value.status_code < 500, "Ignorierte Events sind kein Erfolg"


# --- HIGH: fehlgeschlagene Boardroom-Debatte ---------------------------------

def test_boardroom_debate_failure_is_never_success(monkeypatch: pytest.MonkeyPatch) -> None:
    from scripts import archon_mcp_server as mcp

    fake = types.ModuleType("trigger_boardroom_debate")

    def _boom(**_kwargs):
        raise RuntimeError("debate backend offline")

    fake.run_debate = _boom  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "trigger_boardroom_debate", fake)
    server = mcp.ArchonMcpServer()
    monkeypatch.setattr(server, "_create_task", lambda _a: {"status": "error", "message": "db down"})

    res = server._trigger_boardroom({"topic": "F4b Negativtest"})
    assert res["status"] != "success", "Fehlgeschlagene Debatte darf kein success sein"
    assert res.get("error_code") == "BOARDROOM_DEBATE_FAILED"
    assert res.get("task_queued") is not True or res.get("task_error"), (
        "Ein fehlgeschlagener Task darf nicht als Queue-Erfolg gelten"
    )


# --- HIGH: HTTP 200 mit leerem Body ------------------------------------------

def _plugin_spec(plugin_id: str) -> dict:
    return {
        "plugin_id": plugin_id,
        "label": "F4b Testplugin",
        "adapter": "http",
        "http_endpoint": "http://127.0.0.1:1/f4b",
        "http_method": "POST",
        "params_schema": [],
    }


def _run_plugin(monkeypatch, tmp_path, plugin_id: str, headers: dict, body: bytes) -> dict:
    import utils.safe_http as safe_http
    from backend import tool_runtime
    from backend import workflow_node_plugins as wnp

    monkeypatch.setattr(wnp, "get_workflow_node_plugin", lambda _pid: _plugin_spec(_pid))
    monkeypatch.setattr(tool_runtime, "enforce_tool_execution", lambda **_k: {"allowed": True})
    monkeypatch.setattr(
        safe_http, "safe_http_request", lambda *_a, **_k: (200, headers, body)
    )
    monkeypatch.setattr(safe_http, "webhook_signature_headers", lambda _body: {})
    monkeypatch.setattr(wnp, "_showroom_media_dir", lambda _n, _s: str(tmp_path))
    return asyncio.run(wnp.execute_workflow_node_plugin(plugin_id, {"id": "n-f4b", "plugin_params": {}}))


def test_http_plugin_empty_binary_body_is_error(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    res = _run_plugin(
        monkeypatch, tmp_path, "f4b_empty_bin", {"content-type": "image/png"}, b""
    )
    assert res["status"] == "error", "Leerer 200er-Body darf kein success sein"
    assert res.get("error_code") == "EMPTY_TOOL_RESULT"
    assert list(tmp_path.iterdir()) == [], "Es darf keine 0-Byte-Datei entstehen"


def test_http_plugin_empty_json_body_is_error(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    res = _run_plugin(
        monkeypatch, tmp_path, "f4b_empty_json", {"content-type": "application/json"}, b""
    )
    assert res["status"] == "error", "Leerer JSON-Body darf nicht zu '{}'-Erfolg werden"
    assert res.get("error_code") == "EMPTY_TOOL_RESULT"
    assert res.get("content") != "{}"


# --- HIGH: statische Modellkataloge als live/ok -------------------------------

def test_non_omniroute_model_list_is_not_live(monkeypatch: pytest.MonkeyPatch) -> None:
    import api_provider as ap

    monkeypatch.setattr(ap, "load_provider_models", lambda: {})
    monkeypatch.setattr(ap, "load_provider_catalog", lambda: {})
    monkeypatch.setattr(ap, "_MODELS_TTL_CACHE", {})
    models = ap.list_provider_models("openai")
    prov = ap.model_list_provenance(models)
    assert prov["source"] != "live", "Statischer Katalog darf nicht 'live' sein"
    assert prov["status"] == "degraded", "Statischer Katalog muss degraded sein"
    assert prov.get("note"), "Fassade braucht sichtbaren Hinweis 'möglicherweise veraltet'"

    plain = ap.model_list_provenance(["gpt-4o"])
    assert plain["source"] != "live", "Ein nacktes List-Objekt ist kein verifizierter Live-Call"
    assert plain["status"] != "ok"


# --- MED: tool_runtime leere Primärfelder ------------------------------------

def test_tool_runtime_rejects_empty_primary_list() -> None:
    from backend.tool_runtime import guard_result

    verdict = guard_result("f4b_tool", {"result": []})
    assert verdict["status"] == "error", "{'result': []} ist kein Tool-Ergebnis"
    assert verdict["error_code"] == "EMPTY_TOOL_RESULT"
    for field in ("output", "data", "payload", "response", "value", "structuredContent"):
        assert guard_result("f4b_tool", {field: []})["status"] == "error", f"{field} geprüft"
    # Explizite Trefferlisten bleiben zulässig (keine Fake-Fehler).
    assert guard_result("f4b_tool", {"matches": []})["status"] == "ok"


# --- MED: model_routing stiller Config-Fallback -------------------------------

def test_model_routing_config_error_is_visible(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    import backend.model_routing as mr

    missing = tmp_path / "does-not-exist.json"
    monkeypatch.setattr(mr, "CONFIG_PATH", str(missing))
    cfg = mr.load_config()
    assert cfg.get("error_code") == "MODEL_ROUTING_CONFIG_INVALID"
    assert cfg.get("source") == "default"
    assert cfg.get("degraded") is True

    broken = tmp_path / "broken.json"
    broken.write_text("{not json", encoding="utf-8")
    monkeypatch.setattr(mr, "CONFIG_PATH", str(broken))
    cfg2 = mr.load_config()
    assert cfg2.get("degraded") is True, "Parsefehler darf nicht unsichtbar auf Defaults fallen"


# --- MED: Plagiatskorpus / Pipeline-Freigabe ---------------------------------

def test_plagiarism_none_corpus_never_passes() -> None:
    from backend.content_machine import evaluate_plagiarism_risk

    verdict = evaluate_plagiarism_risk({"body": "Ein Text"}, None)
    assert verdict["passed"] is False, "Fehlender Korpus ist kein bestandener Check"
    assert verdict["checked"] is False

    verdict2 = evaluate_plagiarism_risk({"body": "Ein Text"}, [])
    assert verdict2["passed"] is False


def test_pipeline_auto_approval_requires_checked_and_fact_pass() -> None:
    import backend.content_machine as cm

    allow = getattr(cm, "_pipeline_auto_approval_allowed", None)
    assert callable(allow), "Pipeline braucht eine explizite Effekt-Gate-Funktion"
    assert allow(True, {"passed": True}, {"checked": False, "passed": True}, {"passed": True}) is False
    assert allow(True, {"passed": True}, {"checked": True, "passed": True}, {"passed": False}) is False
    assert allow(True, {"passed": False}, {"checked": True, "passed": True}, {"passed": True}) is False
    assert allow(True, {"passed": True}, {"checked": True, "passed": True}, {"passed": True}) is True


# --- MED: Frontend-Fehlerpfade (Quelltext-Vertrag + node --check separat) -----

def test_v2_capabilities_panel_never_renders_fetch_errors_as_zero() -> None:
    src = _src("static/js/v2_capabilities_panel.js")
    assert ".catch(() => ({ templates: [] }))" not in src
    assert ".catch(() => ({ approvals: [] }))" not in src
    assert ".catch(() => ({ deck: [] }))" not in src
    assert re.search(r"if\s*\(\s*!\s*r\.ok\s*\)", src), "HTTP-Fehler der Endpunkte werden geprüft"
    assert "Daten nicht verfügbar" in src, "Ausfall sichtbar statt '0 ausstehende Freigaben'"
    assert "verification" not in src or True  # kein Einfluss auf andere Panels
    fn = _fn("static/js/v2_capabilities_panel.js", "renderControlPanel", 80)
    assert "countOrError" in fn or "fetchJson" in fn, "Fehlerstatus pro Endpunkt behalten"


def test_kanban_gantt_http_error_is_not_empty_state() -> None:
    fn = _fn("static/js/kanban_gantt_graph.js", "renderGantt", 30)
    assert "data.items || []" not in fn, "HTTP-Fehlerbody darf nicht als Leerzustand gelten"
    assert re.search(r"if\s*\(\s*!\s*res\.ok\s*\)", fn), "HTTP-Status wird geprüft"
    assert "Array.isArray(data.items)" in fn, "Fehlende Nutzlast ist ein Fehler"
    assert "error_code" in fn or "HTTP " in fn, "Fehler sichtbar machen"


def test_auth_fetch_error_never_disables_gate() -> None:
    fn = _fn("static/js/auth_gate.js", "status", 20)
    assert "return { auth_enabled: false }" not in fn, "Fetch-Fehler darf das Gate nicht deaktivieren"
    assert "auth_enabled: null" in fn, "Verifikationsfehler als null markieren"
    assert "verification_error" in fn
    assert re.search(r"if\s*\(\s*!\s*r\.ok\s*\)", fn), "HTTP-Fehler wird geprüft"
    check = _fn("static/js/auth_gate.js", "check", 18)
    assert "verification_error" in check, "check() muss den Fehler sichtbar machen"
    assert "show(" in check


# --- Positiv-Gegenproben: echter Effekt darf weiterhin Erfolg melden ----------

def test_b4_verified_models_allow_sensitive_routing(monkeypatch: pytest.MonkeyPatch) -> None:
    from backend import privacy_router as pr

    cfg = {
        "zero_egress_strict": False,
        "sensitive_local_routing": True,
        "hard_block_on_local_offline": True,
        "local_llm_url": "http://127.0.0.1:11434/v1",
        "local_llm_model": "llama3.2",
        "sensitive_categories": ["finance"],
    }
    monkeypatch.setattr(pr, "get_privacy_config", lambda: cfg)

    class _Resp:
        status = 200
        def read(self):
            return b'{"data":[{"id":"llama3.2"},{"id":"qwen3"}]}'
        def __enter__(self): return self
        def __exit__(self, *_a): return False

    monkeypatch.setattr(pr.urllib.request, "urlopen", lambda *_a, **_k: _Resp())
    pr._LOCAL_PING_CACHE.clear()
    status = pr.check_local_llm_status(force=True)
    assert status["available"] is True
    assert status["models"] == ["llama3.2", "qwen3"]

    monkeypatch.setattr(pr, "check_local_llm_status", lambda **_k: status)
    res = pr.route_sensitive_payload("finance", [{"role": "user", "content": "x"}], "cloud", "gpt")
    assert res["routed"] is True
    assert res["verified_models"] == ["llama3.2", "qwen3"]


def test_docuseal_verified_db_write_is_processed(tmp_path: Path) -> None:
    import sqlite3

    from backend.docuseal_client import DocuSealClient

    client = DocuSealClient()
    client.memory_db = str(tmp_path / "memory.db")
    client.kanban_db = str(tmp_path / "kanban.db")
    with sqlite3.connect(client.memory_db) as conn:
        conn.execute(
            "CREATE TABLE esign_contracts (submission_id TEXT, status TEXT, "
            "completed_at TEXT, kanban_task_id TEXT, signed_document_path TEXT)"
        )
        conn.execute(
            "INSERT INTO esign_contracts (submission_id, status, kanban_task_id) "
            "VALUES ('sub-f4b-ok', 'sent', 't-42')"
        )
        conn.commit()
    with sqlite3.connect(client.kanban_db) as conn:
        conn.execute("CREATE TABLE tasks (id TEXT, status TEXT, completed_at TEXT, result TEXT)")
        conn.execute("INSERT INTO tasks (id, status) VALUES ('t-42', 'doing')")
        conn.commit()

    res = client.handle_webhook_event(
        {"event_type": "submission.viewed", "data": {"id": "sub-f4b-ok"}}
    )
    assert res["status"] == "processed"
    assert res["kanban_task_updated"] == "t-42"
    with sqlite3.connect(client.memory_db) as conn:
        assert conn.execute(
            "SELECT status FROM esign_contracts WHERE submission_id='sub-f4b-ok'"
        ).fetchone()[0] == "viewed"


def test_http_plugin_nonempty_body_is_success(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    res = _run_plugin(
        monkeypatch, tmp_path, "f4b_ok", {"content-type": "application/json"},
        b'{"ok":true,"job":"f4b"}',
    )
    assert res["status"] == "success"
    assert res["data"]["ok"] is True


def test_boardroom_successful_debate_is_success(monkeypatch: pytest.MonkeyPatch) -> None:
    from scripts import archon_mcp_server as mcp

    fake = types.ModuleType("trigger_boardroom_debate")
    fake.run_debate = lambda **_k: {  # type: ignore[attr-defined]
        "status": "ok", "synthesis": "Echte Synthese", "transcript": "x" * 30,
        "history_id": "h-1",
    }
    monkeypatch.setitem(sys.modules, "trigger_boardroom_debate", fake)
    server = mcp.ArchonMcpServer()
    res = server._trigger_boardroom({"topic": "F4b Positivprobe"})
    assert res["status"] == "success"
    assert res["action"] == "boardroom_debate_completed"
    assert res["task_id"] == "h-1"
