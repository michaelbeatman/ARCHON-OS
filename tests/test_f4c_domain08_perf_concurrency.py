# -*- coding: utf-8 -*-
"""Welle F4c / Domäne 08 — rote Regressionstests für die acht freigegebenen
Performance-/Concurrency-Befunde. Async-Bodies laufen bewusst SYNC via
``asyncio.run`` (pytest-asyncio ist in requirements.txt nicht enthalten).
"""
from __future__ import annotations

import asyncio
import functools
import json
import sqlite3
import subprocess
import sys
import threading
from pathlib import Path
from types import SimpleNamespace

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


def _async_test(fn):
    @functools.wraps(fn)
    def _wrapper(*args, **kwargs):
        return asyncio.run(fn(*args, **kwargs))
    return _wrapper


class _Ctx:
    def __init__(self, conn):
        self.conn = conn

    def __enter__(self):
        return self.conn

    def __exit__(self, *exc):
        return False


class _RecorderConn:
    def __init__(self, seen):
        self.seen = seen

    def execute(self, sql, params=None):
        self.seen.setdefault("sql", []).append(" ".join(str(sql).split()))
        return self

    def commit(self):
        self.seen.setdefault("sql", []).append("COMMIT")
        self.seen["commit_thread"] = threading.get_ident()
        return self


def _tool_loop_harness(monkeypatch, *, max_turns=1, followup=None, result_fn=None, full_prompt="BASISPROMPT"):
    """Echter Aufruf von ``run_tool_loop`` mit injizierten Dependencies."""
    import backend.workflow_nodes.tool_loop as tl

    seen = {"sql": []}
    prompts = []
    tool_calls = {"n": 0}

    async def _exec(**kwargs):
        tool_calls["n"] += 1
        if result_fn is not None:
            return result_fn(tool_calls["n"])
        return {"status": "success", "output": "ok"}

    fake_runtime = SimpleNamespace(
        execute_agent_tool=_exec, _result_token_estimate=lambda res: 1,
    )
    monkeypatch.setitem(sys.modules, "backend.tool_runtime", fake_runtime)
    monkeypatch.setitem(
        sys.modules, "backend.flightlog_backtester",
        SimpleNamespace(mirror_flight_event_to_trace=lambda **kwargs: None),
    )

    def connect(*args, **kwargs):
        seen["connect_thread"] = threading.get_ident()
        seen.setdefault("connect_calls", []).append((args, kwargs))
        return _Ctx(_RecorderConn(seen))

    async def dispatch(node, res, model_pos, **kwargs):
        prompts.append(kwargs["prompt"])
        n = len(prompts)
        content = followup(n) if callable(followup) else (followup or "Fertig.")
        return (
            {"status": "success", "content": content, "input_tokens": 1, "output_tokens": 1},
            False,
        )

    args = dict(
        node={
            "id": "n1", "allowed_tools": ["echo"], "max_turns": max_turns,
            "_dag_run_id": "run-1", "_dag_db_path": ":memory:",
            "_dag_tenant_id": "tenant-a",
        },
        res={},
        content=json.dumps({"tool_call": {"name": "echo", "args": {"i": 1}}}),
        is_error=False, model="m", agent_id="a", agent_name="A",
        eff_system_prompt="sys", role="r", reasoning_level="low",
        kanban_task_id=None, full_prompt=full_prompt,
        dispatch_with_budget=dispatch, connect=connect,
    )
    return tl, seen, prompts, args


# ---------------------------------------------------------------- D08/HIGH
@_async_test
async def test_tool_loop_checkpoint_is_written_in_worker_with_begin_immediate(monkeypatch):
    """backend/workflow_nodes/tool_loop.py:129 — SQLite nicht im Event-Loop."""
    tl, seen, prompts, args = _tool_loop_harness(monkeypatch)
    loop_thread = threading.get_ident()

    await tl.run_tool_loop(**args)

    assert seen.get("connect_thread") not in (None, loop_thread), (
        "SQLite-Connection wurde im Event-Loop geöffnet: %s" % seen.get("connect_thread")
    )
    assert any(sql == "BEGIN IMMEDIATE" for sql in seen["sql"]), (
        "Checkpoint fehlt BEGIN IMMEDIATE: %s" % seen["sql"]
    )
    assert "COMMIT" in seen["sql"]


# ---------------------------------------------------------------- D08/MED
@_async_test
async def test_tool_loop_prompt_caps_accumulated_tool_output(monkeypatch):
    """backend/workflow_nodes/tool_loop.py:55 — kein kumulativer Prompt-Overhead."""
    def followup(n):
        return json.dumps({"tool_call": {"name": "echo", "args": {"n": n}}})

    def result(n):
        return {"status": "success", "output": f"TOKEN-{n}-" + ("X" * 8000)}

    tl, _seen, prompts, args = _tool_loop_harness(
        monkeypatch, max_turns=6, followup=followup, result_fn=result,
        full_prompt="BASIS" + ("B" * 200),
    )

    out = await tl.run_tool_loop(**args)

    assert len(prompts) == 6
    assert all(len(p) <= 12000 for p in prompts), [len(p) for p in prompts]
    assert "TOKEN-1-" not in prompts[-1], "ältestes Tool-Ergebnis wurde erneut injiziert"
    assert len(json.dumps(out[3][-1]["result"], ensure_ascii=False)) <= 3600


# ---------------------------------------------------------------- D08/HIGH
@_async_test
async def test_campaign_persistence_runs_in_worker_with_begin_immediate(monkeypatch):
    """backend/content_machine.py:1981 — Campaign-Commit nicht im Event-Loop."""
    import backend.content_machine as cm

    seen = {"sql": []}
    loop_thread = threading.get_ident()

    def fake_conn(db_path=None):
        seen["conn_thread"] = threading.get_ident()
        return _Ctx(_RecorderConn(seen))

    async def fake_dag(*a, **kwargs):
        return {
            "run_id": "run-1", "status": "completed",
            "node_statuses": {"n_editorial_gate": "completed", "n1": "completed"},
            "outputs": {"n1": {"content": "{}"}},
        }

    monkeypatch.setattr(cm, "get_campaign", lambda cid, db_path=None: {
        "id": cid, "title": "Titel", "topic": "Thema",
    })
    monkeypatch.setattr(cm, "build_content_repurposing_dag", lambda *a, **kw: {
        "nodes": [{"id": "n1", "channel": "linkedin"}],
    })
    monkeypatch.setattr(cm, "_parse_asset_output", lambda ch, title, raw: {
        "title": "Titel", "body": "Text",
    })
    monkeypatch.setattr(cm, "create_asset", lambda payload, db_path=None: payload)
    monkeypatch.setattr(cm, "evaluate_asset_quality", lambda *a, **kw: {"passed": True})
    monkeypatch.setattr(cm, "evaluate_plagiarism_risk", lambda *a, **kw: {
        "checked": True, "passed": True,
    })
    monkeypatch.setattr(cm, "evaluate_fact_check", lambda *a, **kw: {"passed": True})
    monkeypatch.setattr("backend.workflow_dag_runner.run_workflow_dag", fake_dag)
    monkeypatch.setattr(cm, "_conn", fake_conn)

    await cm.run_content_campaign_pipeline("camp-1")

    assert seen.get("conn_thread") not in (None, loop_thread), (
        "Campaign-DB wurde im Event-Loop geöffnet: %s" % seen.get("conn_thread")
    )
    assert any(sql == "BEGIN IMMEDIATE" for sql in seen["sql"]), seen["sql"]
    assert "COMMIT" in seen["sql"]


# ---------------------------------------------------------------- D08/MED
def test_write_batcher_stop_drains_and_joins(monkeypatch):
    """backend/async_write_batcher.py:203 — Drain-Thread joinbar stoppen."""
    import backend.async_write_batcher as awb

    monkeypatch.setattr(awb, "_init_db", lambda: None)
    monkeypatch.setattr(awb, "_get_cfg", lambda: {
        "enabled": True, "batch_size": 1000,
        "flush_interval_seconds": 0.05, "max_queue_size": 1000,
    })
    batcher = awb.AsyncWriteBatcher()
    flushed = []
    monkeypatch.setattr(batcher, "flush", lambda: (
        flushed.append(threading.get_ident()) or {"flushed_count": 1}
    ))

    batcher._request_drain()
    thread = batcher._drain_thread
    assert thread is not None and thread.is_alive()

    result = batcher.stop()

    assert not thread.is_alive(), "Drain-Thread überlebt den Stopp"
    assert flushed, "Stopp muss den Puffer noch drainen"
    assert result.get("stopped") is True, result
    batcher._request_drain()
    assert batcher._drain_thread is thread, "nach stop() wurde ein neuer Thread gestartet"


# ---------------------------------------------------------------- D08/MED
@_async_test
async def test_mission_control_cache_rejects_stale_completion(monkeypatch):
    """archon/routers/mission_control.py:92 — CAS verhindert Time-Travel-Cache."""
    import archon.routers.mission_control as mc_router

    with mc_router._MC_CACHE_LOCK:
        mc_router._MC_STATE_CACHE["ts"] = 0.0
        mc_router._MC_STATE_CACHE["data"] = None
        mc_router._MC_STATE_CACHE["tenant"] = "default"
        mc_router._MC_STATE_CACHE.pop("seq", None)

    monkeypatch.setattr(mc_router, "api_get_hermes_profiles", lambda: [])
    monkeypatch.setitem(mc_router._DEPS, "telemetry", lambda: {})

    started = threading.Event()
    release = threading.Event()
    calls = {"n": 0}

    def loader():
        calls["n"] += 1
        if calls["n"] == 1:
            started.set()
            assert release.wait(timeout=10), "Slow-Loader nicht freigegeben"
            return {"source": "kanban.db", "tasks": [{"id": "stale", "status": "completed"}]}
        return {"source": "kanban.db", "tasks": [{"id": "fresh", "status": "completed"}]}

    monkeypatch.setattr(mc_router, "_load_mission_control_data", loader)

    task_a = asyncio.create_task(mc_router.get_mission_control_state())
    assert await asyncio.to_thread(started.wait, 10), "erster Request nicht gestartet"
    task_b = asyncio.create_task(mc_router.get_mission_control_state())
    try:
        fresh = await task_b
        release.set()
        await task_a
    finally:
        release.set()

    with mc_router._MC_CACHE_LOCK:
        cached = dict(mc_router._MC_STATE_CACHE)
    ids = [t["id"] for t in (cached["data"] or {}).get("tasks", [])]
    assert ids == ["fresh"], (
        "langsamere, ältere Antwort hat den neueren Cache überschrieben: %s" % ids
    )
    assert cached["data"] is fresh or cached["data"] == fresh


# ---------------------------------------------------------------- D08/MED
@_async_test
async def test_library_upload_makedirs_is_off_the_event_loop(monkeypatch, tmp_path):
    """archon/routers/brain.py:365 — makedirs vor request.form() auslagern."""
    import archon.routers.brain as brain
    import utils.batch_library_importer as bli
    from fastapi import HTTPException

    seen = {}

    def fake_makedirs(path, exist_ok=False):
        seen["thread"] = threading.get_ident()

    monkeypatch.setattr(brain.os, "makedirs", fake_makedirs)
    monkeypatch.setattr(brain, "require_admin_or_503", lambda request: None, raising=False)
    monkeypatch.setattr(bli, "resolve_raw_docs_dir", lambda: str(tmp_path / "raw"))
    monkeypatch.setattr(bli, "resolve_vault_path", lambda: str(tmp_path / "vault"))

    class _Form(dict):
        def getlist(self, key):
            return []

    class _Request:
        async def form(self):
            return _Form()

    loop_thread = threading.get_ident()
    with pytest.raises(HTTPException):
        await brain.api_library_upload(_Request())

    assert seen.get("thread") not in (None, loop_thread), (
        "os.makedirs lief im Event-Loop: %s" % seen.get("thread")
    )


# ---------------------------------------------------------------- D08/MED
def test_finetuning_counts_use_db_paths_ssot(monkeypatch, tmp_path):
    """archon/routers/operations_finetuning.py:33 — SSOT statt sqlite3.connect."""
    import backend.db_paths as db_paths
    import archon.routers.operations_finetuning as router

    db = tmp_path / "finetuning.db"
    with sqlite3.connect(db) as conn:
        conn.execute("CREATE TABLE human_feedback (id INTEGER)")
        conn.execute("CREATE TABLE learnings (id INTEGER)")
        conn.executemany("INSERT INTO human_feedback VALUES (?)", [(1,), (2,)])
        conn.executemany("INSERT INTO learnings VALUES (?)", [(1,), (2,), (3,)])

    calls = []
    pragmas = {}
    real_get = db_paths.get_db_connection

    def spy(path, timeout=None):
        calls.append((path, timeout))
        conn = real_get(path, timeout)
        pragmas["busy_timeout"] = conn.execute("PRAGMA busy_timeout").fetchone()[0]
        return conn

    monkeypatch.setattr(db_paths, "get_db_connection", spy)

    assert router._query_feedback_and_learnings_counts(str(db)) == (2, 3)
    assert len(calls) == 1, "Verbindung ging nicht über backend.db_paths: %s" % calls
    assert Path(calls[0][0]).resolve() == db.resolve()
    assert pragmas.get("busy_timeout") == 5000


# ---------------------------------------------------------------- D08/MED
def test_calendar_reminders_have_inflight_guard_and_bounded_set():
    """static/js/operations_calendar.js:2229 — kein nacktes 30-s-Interval."""
    text = (ROOT / "static/js/operations_calendar.js").read_text(encoding="utf-8")
    assert "setInterval(checkCalendarReminders" not in text, "30-s-Polling existiert weiter"
    ws_block = text[text.index("ws.onmessage ="):text.index("ws.onclose =")]
    assert "checkCalendarReminders()" in ws_block, "Reminder hängt nicht am calendar_changed-Event"

    start = text.index("const _notifiedReminders = new Set();")
    end = text.index("function connectCalendarWebSocket()", start)
    slice_ = text[start:end]

    harness = r"""
'use strict';
globalThis.window = { showToast: () => {} };
globalThis.Notification = undefined;
const d = new Date();
const today = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
let _allEvents = [];
function toIsoDate(x) { return [x.getFullYear(), String(x.getMonth() + 1).padStart(2, '0'), String(x.getDate()).padStart(2, '0')].join('-'); }
function parseMinutes(t) { const p = String(t).split(':'); return Number(p[0]) * 60 + Number(p[1]); }
""" + slice_ + r"""
let calls = 0;
let nested = null;
_allEvents = { length: 1, forEach(cb) {
  calls += 1;
  cb({ id: 'ev1', date: today, time: '23:59', reminder_min: 5, title: 'T' });
  if (calls === 1) nested = checkCalendarReminders();
} };
checkCalendarReminders();
if (calls !== 1) throw new Error('IN_FLIGHT_GUARD_MISSING calls=' + calls);
if (nested !== 0) throw new Error('NESTED_CALL_NOT_BLOCKED ' + nested);
_notifiedReminders.add('old_1999-01-01');
checkCalendarReminders();
if (_notifiedReminders.has('old_1999-01-01')) throw new Error('STALE_KEY_NOT_PRUNED');
console.log('CAL_OK');
"""
    proc = subprocess.run(
        ["node", "-e", harness], cwd=str(ROOT), capture_output=True, text=True, timeout=30,
    )
    assert proc.returncode == 0 and "CAL_OK" in proc.stdout, (
        proc.stdout + "\n" + proc.stderr
    )
    checked = subprocess.run(
        ["node", "--check", str(ROOT / "static/js/operations_calendar.js")],
        cwd=str(ROOT), capture_output=True, text=True, timeout=30,
    )
    assert checked.returncode == 0, checked.stderr
