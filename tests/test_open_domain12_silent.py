"""Offene D12-Funde 105/106/107/110/114 — Negativtests (rot vor Patch, grün danach).

Jeder Test ruft echte Produktivfunktionen mit monkeypatchierten Fehlerquellen auf.
Keine der hier geprüften Dateien ist tabu; tests/conftest.py bleibt unberührt.
"""

from __future__ import annotations

import asyncio
import builtins
import hashlib
import json
import sqlite3
import subprocess
import sys
from pathlib import Path
from typing import Any

import pytest

ROOT = Path(__file__).resolve().parents[1]


def _run(coro: Any) -> Any:
    """Async-Body ohne pytest-asyncio (fehlt in .ci_venv und in CI)."""
    return asyncio.run(coro)


def _request(headers: list[tuple[bytes, bytes]] | None = None, body: bytes = b"") -> Any:
    from starlette.requests import Request

    async def _receive():
        return {"type": "http.request", "body": body, "more_body": False}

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
            "receive": _receive,
        }
    )


def _js_function(name: str) -> str:
    """Extrahiert eine JS-Funktion samt geschweiften Klammern aus der Quelldatei."""
    src = (ROOT / "static/js/wissensbibliothek.js").read_text(encoding="utf-8", errors="replace")
    marker = f"async function {name}()"
    start = src.index(marker)
    opening = src.index("{", start)
    depth = 0
    for i in range(opening, len(src)):
        if src[i] == "{":
            depth += 1
        elif src[i] == "}":
            depth -= 1
            if depth == 0:
                return src[start : i + 1]
    raise AssertionError(f"Kein Funktionsende für {name} gefunden")


# --------------------------------------------------------------------------
# 105 HIGH — Kalender-Webhook: success obwohl alle Syncs exception hatten
# --------------------------------------------------------------------------


def test_105_all_calendar_syncs_failed_is_not_success(monkeypatch: pytest.MonkeyPatch) -> None:
    from backend import operations_calendar as oc

    # calendar_webhook.py:107-122 (D06/MED): Kanal-ID UND gespeicherter
    # clientState muessen zusammen matchen; ein nackter watch_id-Push wird
    # verworfen und liefert bewusst keinen status.
    source = {
        "id": "src-105", "enabled": True, "watch_id": "chan-105",
        "client_state": "state-105",
    }
    monkeypatch.setattr(oc.operations_calendar, "list_sources", lambda: [source])

    def _boom(_src_id: str) -> Any:
        raise RuntimeError("sync backend down")

    monkeypatch.setattr(oc.operations_calendar, "sync_source", _boom)
    audit_events: list[dict] = []
    # Helper wird vom Fix eingeführt; raising=False erlaubt den roten Lauf.
    monkeypatch.setattr(
        oc, "_audit_webhook_status", lambda **kw: audit_events.append(kw), raising=False
    )

    res = oc.operations_calendar.handle_webhook_push(
        channel_id="chan-105", client_state="state-105"
    )

    assert res.get("status") in ("error", "partial_failure"), res
    assert res.get("failed_count") == 1, res
    assert res.get("imported_count", 0) == 0, res
    assert audit_events and "error" in str(audit_events[0]), audit_events


def test_105_router_maps_webhook_failure_to_http_error_without_broadcast(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from archon.routers import operations_calendar as router_mod

    broadcasts: list[tuple] = []
    monkeypatch.setattr(
        router_mod, "broadcast_calendar_update", lambda *a, **k: broadcasts.append(a)
    )
    monkeypatch.setattr(
        router_mod.operations_calendar,
        "handle_webhook_push",
        lambda **_kw: {
            "matched": True,
                "authenticated": True,  # Soll: backend/calendar_http_integrations.py:137-141 (HMAC-Beweis)
            "status": "error",
            "failed_count": 1,
            "imported_count": 0,
            "synced": [{"source_id": "src-105", "error": "sync backend down"}],
        },
    )
    req = _request(
        [
            (b"x-goog-channel-id", b"chan-105"),
            (b"x-goog-channel-token", b"state-105"),
        ]
    )
    resp = _run(router_mod.receive_calendar_push_webhook(req, validationToken=None))

    assert getattr(resp, "status_code", 200) in (502, 207), resp
    assert broadcasts == [], broadcasts
    body = json.loads(resp.body)
    assert body.get("status") in ("error", "partial_failure"), body
    assert body.get("failed_count") == 1, body


# --------------------------------------------------------------------------
# 106 HIGH — Detektor-Ausfall darf Dispatch nicht als success durchlassen
# --------------------------------------------------------------------------


def test_106_detector_call_failure_hard_blocks(monkeypatch: pytest.MonkeyPatch) -> None:
    import backend.audit_log as audit_mod
    import backend.flightlog_backtester as fl_mod
    import core_dispatcher as cd

    def _boom(*_a: Any, **_k: Any) -> Any:
        raise RuntimeError("detector crashed")

    monkeypatch.setattr(fl_mod, "detect_silent_failures", _boom)
    recorded: list[dict] = []
    monkeypatch.setattr(
        audit_mod.chained_audit_log,
        "record_event",
        lambda **kw: recorded.append(kw) or {"id": "evt-106"},
    )

    res = _run(
        cd._guard_silent_failures(
            {"status": "success", "content": "alles erledigt"},
            agent_id="coder",
            task_id="task-106",
        )
    )

    assert res.get("status") in ("blocked", "needs_human"), res
    assert res.get("error_code") == "SILENT_FAILURE_DETECTOR_UNAVAILABLE", res
    assert res.get("needs_human") is True, res
    assert res.get("cache_blocked") is True, res
    assert recorded and "detector" in str(recorded[0].get("action")), recorded


def test_106_detector_import_failure_hard_blocks(monkeypatch: pytest.MonkeyPatch) -> None:
    import backend.audit_log as audit_mod
    import core_dispatcher as cd

    monkeypatch.setitem(sys.modules, "backend.flightlog_backtester", None)
    recorded: list[dict] = []
    monkeypatch.setattr(
        audit_mod.chained_audit_log,
        "record_event",
        lambda **kw: recorded.append(kw) or {"id": "evt-106i"},
    )

    res = _run(
        cd._guard_silent_failures(
            {"status": "success", "content": "alles erledigt"},
            agent_id="coder",
            task_id="task-106-import",
        )
    )

    assert res.get("status") in ("blocked", "needs_human"), res
    assert res.get("error_code") == "SILENT_FAILURE_DETECTOR_UNAVAILABLE", res
    assert recorded, recorded


# --------------------------------------------------------------------------
# 107 MED — MCP: fehlende Frameworks-Datei / Vault-Lesefehler
# --------------------------------------------------------------------------


def test_107_missing_frameworks_resource_reports_error(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    import backend.mcp_gateway as gw

    monkeypatch.setattr(gw, "WORKSPACE_DIR", str(tmp_path))
    ok, payload = gw.ArchonMcpGateway().read_resource("archon://boardroom/frameworks")
    assert ok is False, (ok, payload)
    assert "BOARDROOM_FRAMEWORKS_FILE_MISSING" in str(payload), payload


def test_107_vault_read_errors_are_visible(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    import backend.mcp_gateway as gw

    vault = tmp_path / "vault"
    vault.mkdir()
    (vault / "note.md").write_text("hello world", encoding="utf-8")
    monkeypatch.setattr(gw, "OBSIDIAN_VAULT_DIR", str(vault))

    real_open = builtins.open

    def _broken_open(path: Any, *_a: Any, **_k: Any) -> Any:
        if str(path).endswith(".md"):
            raise OSError("read denied")
        return real_open(path, *_a, **_k)

    monkeypatch.setattr(builtins, "open", _broken_open)

    res = gw.ArchonMcpGateway()._tool_search_vault({"query": "hello"})

    assert res.get("status") in ("error", "partial_failure"), res
    assert res.get("error_code"), res
    assert res.get("read_errors"), res
    assert res.get("status") == "success" or "count" not in res, res


def test_107_partial_status_is_reported_as_isError(monkeypatch: pytest.MonkeyPatch) -> None:
    import backend.mcp_gateway as gw

    gw_obj = gw.ArchonMcpGateway()
    monkeypatch.setattr(
        gw_obj,
        "execute_tool",
        lambda *_a, **_k: (
            0,
            {"status": "partial_failure", "error_code": "VAULT_READ_ERRORS"},
        ),
    )
    resp, _sid = gw_obj.handle_jsonrpc(
        {
            "jsonrpc": "2.0",
            "id": 107,
            "method": "tools/call",
            "params": {"name": "archon__search_vault", "arguments": {"query": "x"}},
        },
        {"scopes": ["read_only"], "key_id": "test"},
    )
    assert resp["result"]["isError"] is True, resp
    assert resp["result"].get("error_code") == "VAULT_READ_ERRORS", resp


# --------------------------------------------------------------------------
# 110 MED — leere Cache-Response ist Cache-Miss, kein success
# --------------------------------------------------------------------------


def test_110_store_rejects_empty_response(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    import backend.semantic_cache as sc

    monkeypatch.setattr(sc, "DB_PATH", str(tmp_path / "cache-110a.db"))
    mgr = sc.SemanticCacheManager()

    out = mgr.store("Warum ist der Cache leer?", "", model="m110", scope_key="s110")
    assert out.get("stored") is False, out
    assert mgr.lookup("Warum ist der Cache leer?", model="m110", scope_key="s110").get("hit") is False


def test_110_empty_cached_response_is_a_miss(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    import backend.semantic_cache as sc

    db_path = tmp_path / "cache-110b.db"
    monkeypatch.setattr(sc, "DB_PATH", str(db_path))
    mgr = sc.SemanticCacheManager()
    conn = sqlite3.connect(db_path)
    prompt = "leere antwort im cache"
    exact_hash = hashlib.sha256(
        f"s110::m110::{sc._normalize_text(prompt)}".encode("utf-8")
    ).hexdigest()
    conn.execute(
        "INSERT INTO semantic_response_cache "
        "(exact_hash, model, prompt_text, vector_json, response_text, tokens_saved_estimate, "
        " hit_count, created_at, expires_at, last_hit_at, scope_key) "
        "VALUES (?, ?, ?, ?, ?, 0, 0, '2030-01-01 00:00:00', '2099-01-01 00:00:00', NULL, ?)",
        (
            exact_hash,
            "m110",
            prompt,
            "{}",
            "",
            "s110",
        ),
    )
    conn.commit()
    conn.close()

    hit = mgr.lookup(prompt, model="m110", scope_key="s110")
    assert hit.get("hit") is False, hit


def test_110_dispatcher_rejects_empty_cache_hit() -> None:
    import core_dispatcher as cd

    usable = cd._is_usable_cache_hit  # type: ignore[attr-defined]
    assert usable({"hit": True, "response": ""}) is False
    assert usable({"hit": True, "response": None}) is False
    assert usable({"hit": True, "response": "   "}) is False
    assert usable({"hit": True, "response": "echte Antwort"}) is True


# --------------------------------------------------------------------------
# 114 MED — Fallback muss maschinenlesbar sein; Client darf ihn nicht als
#           KI-Antwort ausgeben
# --------------------------------------------------------------------------


def test_114_provider_failure_returns_degraded_with_fallback_reason(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import api_provider
    from archon.routers import context_help as ch
    from backend.agent_router import router_instance

    monkeypatch.setattr(api_provider, "collect_keys", lambda: {})

    def _boom(*_a: Any, **_k: Any) -> Any:
        raise RuntimeError("provider down")

    monkeypatch.setattr(router_instance, "chat_completion", _boom)

    res = _run(
        ch.api_ask_help_assistant(
            {"view_id": "operations", "question": "Was kann ich hier tun?"}
        )
    )

    assert res.get("status") in ("degraded", "fallback"), res
    assert res.get("fallback_reason"), res
    assert res.get("provider_errors"), res
    assert res.get("source") == "heuristic", res
    assert "keine ki-antwort" in str(res.get("answer", "")).lower(), res


def test_114_js_client_marks_http_error_and_heuristic_fallback() -> None:
    fn_src = _js_function("submitContextHelpQuestion")
    harness = r"""
const captured = {html: ""};
const input = {value: "Frage", focus: () => {}};
const respEl = {value: "", classList: {remove(){}, add(){}}, set innerHTML(v){captured.html=v;}, get innerHTML(){return captured.html;}};
global.document = {getElementById: (id) => id === "help-chat-input" ? input : (id === "help-chat-response" ? respEl : {disabled: false})};
global.lucide = {createIcons(){}};
global.wbT = (key, fallback, vars) => { let out = String(fallback); if (vars) for (const [k,v] of Object.entries(vars)) out = out.replace("{"+k+"}", String(v)); return out; };
global.escapeHtmlHelp = (s) => String(s || "");
const currentHelpViewId = "operations";
__FN__
global.__captured = captured;
"""
    script = harness.replace("__FN__", fn_src)

    def _probe(fetch_body: str) -> str:
        tail = r"""
global.fetch = async () => __FETCH__;
submitContextHelpQuestion().then(() => { console.log(global.__captured.html); });
""".replace("__FETCH__", fetch_body)
        out = subprocess.run(
            ["node", "-e", script + tail], cwd=str(ROOT), capture_output=True, text=True, timeout=30
        )
        assert out.returncode == 0, out.stderr
        return out.stdout

    http_error_html = _probe(
        '({ok: false, status: 503, json: async () => ({answer: "Heuristik Text"})})'
    )
    assert "Fehler" in http_error_html, http_error_html
    assert "Heuristik Text" not in http_error_html, http_error_html

    fallback_html = _probe(
        '({ok: true, status: 200, json: async () => ({status: "degraded", source: "heuristic", answer: "Offline Text"})})'
    )
    assert "keine ki-antwort" in fallback_html.lower(), fallback_html


# --------------------------------------------------------------------------
# Positivpfade: echte Erfolge bleiben Erfolge (keine Überkorrektur)
# --------------------------------------------------------------------------


def test_105_real_import_stays_success_and_is_broadcast(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from archon.routers import operations_calendar as router_mod
    from backend import operations_calendar as oc

    source = {
        "id": "src-105-ok", "enabled": True, "watch_id": "chan-105-ok",
        "client_state": "state-105-ok",
    }
    monkeypatch.setattr(oc.operations_calendar, "list_sources", lambda: [source])
    monkeypatch.setattr(
        oc.operations_calendar, "sync_source", lambda _id: {"imported": 3}
    )
    monkeypatch.setattr(oc, "_audit_webhook_status", lambda **_kw: None, raising=False)

    res = oc.operations_calendar.handle_webhook_push(
        channel_id="chan-105-ok", client_state="state-105-ok"
    )
    assert res.get("status") == "success", res
    assert res.get("imported_count") == 3, res

    broadcasts: list[tuple] = []
    monkeypatch.setattr(
        router_mod, "broadcast_calendar_update", lambda *a, **k: broadcasts.append(a)
    )
    monkeypatch.setattr(router_mod.operations_calendar, "handle_webhook_push", lambda **_kw: res)
    req = _request([(b"x-goog-channel-id", b"chan-105-ok")])
    resp = _run(router_mod.receive_calendar_push_webhook(req, validationToken=None))
    assert getattr(resp, "status_code", 200) == 200, resp
    assert len(broadcasts) == 1, broadcasts


def test_106_clean_detector_result_keeps_success(monkeypatch: pytest.MonkeyPatch) -> None:
    import backend.flightlog_backtester as fl_mod
    import core_dispatcher as cd

    monkeypatch.setattr(
        fl_mod,
        "detect_silent_failures",
        lambda *_a, **_k: {"silent_failure": False, "flags": []},
    )
    res = _run(
        cd._guard_silent_failures(
            {"status": "success", "content": "ok"}, "coder", "task-106-clean"
        )
    )
    assert res["status"] == "success", res
    assert not res.get("cache_blocked"), res


def test_107_readable_vault_keeps_success(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    import backend.mcp_gateway as gw

    vault = tmp_path / "vault-ok"
    vault.mkdir()
    (vault / "note.md").write_text("treffer wort", encoding="utf-8")
    monkeypatch.setattr(gw, "OBSIDIAN_VAULT_DIR", str(vault))
    res = gw.ArchonMcpGateway()._tool_search_vault({"query": "treffer"})
    assert res.get("status") == "success", res
    assert res.get("count") == 1, res


def test_110_nonempty_response_is_a_real_cache_hit(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    import backend.semantic_cache as sc

    monkeypatch.setattr(sc, "DB_PATH", str(tmp_path / "cache-110-ok.db"))
    mgr = sc.SemanticCacheManager()
    assert mgr.store("echte antwort", "Inhalt", model="m", scope_key="s").get("stored") is True
    hit = mgr.lookup("echte antwort", model="m", scope_key="s")
    assert hit.get("hit") is True, hit
    assert hit.get("response") == "Inhalt", hit


def test_114_working_provider_keeps_success_status(monkeypatch: pytest.MonkeyPatch) -> None:
    import api_provider
    from archon.routers import context_help as ch
    from backend.agent_router import router_instance

    monkeypatch.setattr(api_provider, "collect_keys", lambda: {})
    async def _answer(*_a: Any, **_k: Any) -> str:
        return "Echte KI-Antwort"

    monkeypatch.setattr(router_instance, "chat_completion", _answer)
    res = _run(
        ch.api_ask_help_assistant({"view_id": "operations", "question": "Was kann ich tun?"})
    )
    assert res.get("status") == "success", res
    assert res.get("source") == "llm", res
    assert "fallback_reason" not in res, res
