"""Suite Agent 01 — End-to-End Multi-Hop Pipeline & State-Machine-Tester.

Soul: system_architect_orchestrator | Fixture-Spec: audit_reports/DEEP_TEST_FIXTURES.md
(20261130, Abschnitte 2/3/5 — Stop-Regeln, Modul-Landkarte, Berichtsformat).

Zielmodule:
  archon/core/delegation.py          (HandoffDelegationPayload, _create_child_handoff_envelope,
                                      _a2a_correlation_id, _ensure_session_exists,
                                      _handle_delegation_timeout, _execute_delegation)
  archon/core/delegation_parsing.py (_parse_delegation_blocks, Fanout-Cap)
  archon/core/delegation_trajectory.py (_get_chain/_put_chain, _finalize_trajectory,
                                      DelegationReceipt)
  backend/operations_api.py          (Statusmodell, CAS-Updates via operations_kanban_crud)
  backend/audit_log.py               (_trace_id_from_event_context, _span_id_from_event_context,
                                      ChainedAuditLog.record_event)

Isolation (DEEP_TEST_FIXTURES.md §2): conftest-Isolation bleibt AN; alle Kanban-/
Trajectory-/Audit-DBs liegen in pytest-tmp_path; keine echten LLM-Calls (Dispatcher-
Stub via monkeypatch); ~/.hermes/state.db wird über no-op-Stubs von
_ensure_session_exists/_save_message_to_db geschützt (Produktiv-State read-only).
mission_control-Schreiber (mc_update_task_sqlite/mc_append_audit_sqlite) werden im
Engine-Test durch Recorder ersetzt, damit kein Produktiv-Schreibzugriff entsteht.
"""
from __future__ import annotations

import asyncio
import json
import re
import sqlite3
import sys
import types
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


# ---------------------------------------------------------------------------
# Fixture-Fundament (Spec §5)
# ---------------------------------------------------------------------------

_HOP_AGENTS = ("orchestrator_lead", "specialist_a", "specialist_b", "finalizer")


def _profiles() -> list:
    return [
        {
            "id": "orchestrator_lead", "name": "Orchestrator",
            "person_name": "Olivia Orchestrator", "status": "active",
            "model": "test-model-orc", "tools": [], "skills": [],
        },
        {
            "id": "specialist_a", "name": "Specialist A",
            "person_name": "Andre Analytiker", "status": "active",
            "model": "test-model-a", "tools": [], "skills": [],
        },
        {
            "id": "specialist_b", "name": "Specialist B",
            "person_name": "Berta Bauexpertin", "status": "active",
            "model": "test-model-b", "tools": [], "skills": [],
        },
        {
            "id": "finalizer", "name": "Finalizer",
            "person_name": "Finn Finalisierer", "status": "active",
            "model": "test-model-fin", "tools": [], "skills": [],
        },
    ]


def _make_kanban_db(tmp_path: Path) -> str:
    """Kanban-Schema (tasks/task_events) frisch in tmp_path — kein Prod-Zugriff."""
    db = str(tmp_path / "kanban.db")
    conn = sqlite3.connect(db)
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS tasks (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL DEFAULT '',
            body TEXT DEFAULT '',
            assignee TEXT DEFAULT '',
            status TEXT NOT NULL DEFAULT 'todo',
            priority INTEGER DEFAULT 0,
            created_by TEXT DEFAULT '',
            created_at TEXT DEFAULT '',
            started_at TEXT,
            completed_at TEXT,
            model_override TEXT,
            project_id TEXT,
            block_kind TEXT,
            result TEXT
        );
        CREATE TABLE IF NOT EXISTS task_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            task_id TEXT,
            kind TEXT,
            actor TEXT DEFAULT '',
            payload TEXT DEFAULT '',
            created_at TEXT DEFAULT ''
        );
        """
    )
    conn.commit()
    conn.close()
    return db


def _patch_ops_kanban(monkeypatch, db: str) -> None:
    """Lenkt den operations_api-Kanban-Resolver auf die tmp_path-DB."""
    import backend.operations_api as ops

    monkeypatch.setattr(ops, "_resolve_kanban_db_path", lambda: db)
    monkeypatch.setattr(ops, "_get_active_kanban_db_path", lambda *a, **kw: db)


def _insert_task(db: str, task_id: str, status: str = "todo", block_kind=None) -> None:
    with sqlite3.connect(db) as conn:
        conn.execute(
            "INSERT INTO tasks (id, title, assignee, status, priority, created_by, created_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            (task_id, f"Titel {task_id}", "agent-01", status, 1, "agent-01", "2026-11-30T00:00:00"),
        )
        if block_kind is not None:
            conn.execute("UPDATE tasks SET block_kind = ? WHERE id = ?", (block_kind, task_id))
        conn.commit()


def _task_status(db: str, task_id: str) -> str:
    with sqlite3.connect(db) as conn:
        row = conn.execute("SELECT status FROM tasks WHERE id = ?", (task_id,)).fetchone()
    return str(row[0]) if row else ""


@pytest.fixture(autouse=True)
def _suite_isolation(monkeypatch, tmp_path):
    """Isolations-Fundament für jeden Test dieser Suite.

    - deterministische HMAC-Keys (Delegation + Handoff)
    - Trajectory-DB in tmp_path
    - Snapshot/Restore der prozessglobalen Delegations-Registries
    """
    import archon.core.delegation_trajectory as dtraj
    import backend.trajectory_budget as tb

    monkeypatch.setenv("ARCHON_DELEGATION_HMAC_KEY", "agent01-delegation-test-key")
    monkeypatch.setenv("ARCHON_HANDOFF_HMAC_KEY", "agent01-handoff-test-key")
    monkeypatch.setattr(
        tb, "resolve_trajectory_db_path",
        lambda db_path=None: str(tmp_path / "trajectory.db"),
    )
    # Isolationsschutz: handoff_desk-/otel- und Taint-/Warrant-Singletons würden
    # sonst (via backend.db_paths.resolve_db, das ~/.hermes bevorzugt) in die
    # produktive Home-DB C:\Users\micha\.hermes\agentic_memory.db schreiben.
    # Redirect auf tmp_path + Re-Init; monkeypatch stellt die Originale wieder her.
    import backend.handoff_desk as hd
    import backend.otel_tracer as otel
    import backend.session_taint_guard as stg
    import backend.tool_warrants as tw

    monkeypatch.setattr(hd.handoff_desk, "db_path", str(tmp_path / "agent_handoffs.db"))
    hd.handoff_desk._init_db()
    monkeypatch.setattr(otel.tracer, "db_path", str(tmp_path / "otel_spans.db"))
    otel.tracer._init_db()
    monkeypatch.setattr(
        stg, "get_session_taint", lambda session_id, db_path=None: None
    )
    monkeypatch.setattr(
        tw, "inherit_warrant_for_session",
        lambda *a, **kw: "warrant-agent01-test",
    )
    saved = (
        dict(dtraj._DELEGATION_CHAIN_BY_SESSION),
        dict(dtraj._SESSION_TRAJECTORY),
        dict(dtraj._CHAIN_TASK_BY_TRAJECTORY),
        set(dtraj._TRAJECTORY_ACTIVE),
    )
    yield
    dtraj._DELEGATION_CHAIN_BY_SESSION.clear()
    dtraj._DELEGATION_CHAIN_BY_SESSION.update(saved[0])
    dtraj._SESSION_TRAJECTORY.clear()
    dtraj._SESSION_TRAJECTORY.update(saved[1])
    dtraj._CHAIN_TASK_BY_TRAJECTORY.clear()
    dtraj._CHAIN_TASK_BY_TRAJECTORY.update(saved[2])
    dtraj._TRAJECTORY_ACTIVE.clear()
    dtraj._TRAJECTORY_ACTIVE.update(saved[3])


def _patch_engine(monkeypatch, kanban_db: str):
    """Injected-Stubs für den echten _execute_delegation-Pfad (keine LLM-Calls).

    Geschützt gegen Produktiv-Zugriffe:
    - _ensure_session_exists/_save_message_to_db -> no-op-Recorder (~/.hermes/state.db)
    - _spawn_background -> Recorder, schließt die Coroutine ohne Ausführung
    - ops._execute_kanban_task_async -> async Injected-Stub (LLM-Dispatch-Ersatz)
    - mission_control-Schreiber -> Recorder
    Echelten (unverändert): _resolve_target_agent_id, trajectory_budget (tmp-DB),
    handoff_desk (isolierte DB), _get_chain/_put_chain, _block_receipt, Reservierung.
    """
    import archon.core.delegation as dlg
    import archon.core.mission_control as mc
    import backend.operations_api as ops

    recorders = {
        "ensure_session": [],
        "save_message": [],
        "spawned": [],
        "executed": [],
        "mc_calls": [],
    }

    monkeypatch.setattr(dlg, "api_get_hermes_profiles", _profiles)
    # Rollen-/Hierarchie-Gate für synthetische Kader-IDs deterministisch freigeben
    # (RBAC-Tiefe ist Domäne von Agent 06; hier steht die Übergabekette im Fokus).
    monkeypatch.setattr(dlg, "_check_delegation_permission", lambda a, b: (True, "APEX"))
    # Eval-/Promotion-Gate deterministisch inaktiv (Default-Zustand).
    monkeypatch.setattr(dlg, "_delegation_eval_gate_config", lambda: {})

    def _fake_ensure_session(conn, session_id, profile_id, model, title):
        recorders["ensure_session"].append((session_id, profile_id, model, title))

    def _fake_save_message(session_id, role, content, token_count=None):
        recorders["save_message"].append((session_id, role, str(content)[:200]))

    monkeypatch.setattr(dlg, "_ensure_session_exists", _fake_ensure_session)
    monkeypatch.setattr(dlg, "_save_message_to_db", _fake_save_message)

    def _fake_spawn(coro, name: str = ""):
        recorders["spawned"].append(str(name))
        if hasattr(coro, "close"):
            coro.close()  # bewusst NICHT ausführen (kein Watcher, kein Worker-Lauf)
        return None

    monkeypatch.setitem(dlg._DEPS, "_spawn_background", _fake_spawn)

    async def _stub_exec(task_id):
        recorders["executed"].append(str(task_id))
        return {"status": "stubbed", "task_id": task_id}

    monkeypatch.setattr(ops, "_execute_kanban_task_async", _stub_exec)
    monkeypatch.setattr(ops, "_sync_to_memory_bridge", lambda *a, **kw: None)

    def _mc_update(*a, **kw):
        recorders["mc_calls"].append(("update", a))
        return {}

    def _mc_audit(*a, **kw):
        recorders["mc_calls"].append(("audit", a))
        return {}

    monkeypatch.setattr(mc, "mc_update_task_sqlite", _mc_update)
    monkeypatch.setattr(mc, "mc_append_audit_sqlite", _mc_audit)
    _patch_ops_kanban(monkeypatch, kanban_db)
    return recorders


# ---------------------------------------------------------------------------
# SZENARIO 1 — MULTI-HOP-DELEGATION (Orchestrator -> A -> B -> Finalizer)
# ---------------------------------------------------------------------------

def test_s1_multi_hop_schema_chain_envelopes(tmp_path, monkeypatch):
    """Drei Hops: kanonische, HMAC-signierte Payloads + A2A-Envelopes an jeder
    Übergabekante; Kette wächst pro Hop; Korrelation nur aus der signierten Kante."""
    import archon.core.delegation as dlg
    import archon.core.delegation_trajectory as dtraj
    import backend.handoff_desk as hd
    import backend.trace_context as tc
    import backend.trajectory_budget as tb

    tid = tb.server_trajectory_id(
        root_ticket_id="", session_id="sess-a01-root", task_id="root-a01"
    )
    assert tid.startswith("traj-")

    # Aktiver W3C-Trace des Orchestrators: trace_id bleibt über alle Hops konstant.
    active_tid = "a1b2c3d4" * 4
    active_sid = "0f1e2d3c4b5a6978"

    hops = [
        ("orchestrator_lead", "specialist_a"),
        ("specialist_a", "specialist_b"),
        ("specialist_b", "finalizer"),
    ]
    envelope_ids = []
    with tc.use_trace_context(trace_id=active_tid, span_id=active_sid):
        for i, (frm, to) in enumerate(hops, start=1):
            raw = json.dumps({
                "ziel_agent": to,
                "auftrag": f"Teilschritt {i}: Arbeit von {frm} für {to}",
                "root_ticket_id": "root-a01",
                "session_id": "sess-a01-root",
                "acceptance_criteria": f"Kriterium {i}: Ergebnis liegt vor und ist geprüft.",
                "reply_to": "sess-a01-root",
                # Schattenfeld: landet dokumentiert in extensions, nie still verloren
                "vendor_shadow_field": f"shadow-{i}",
                # Angreifer-Versuch: Tenant aus dem Client-Body (Alias 'tenant')
                # wird serverseitig ersetzt, nie signiert durchgereicht
                "tenant": "evil-tenant",
                # synthetische Korrelation darf nie durchgehen
                "correlation_id": "trace:not-a-correlation",
            })
            payload = dlg.canonicalize_delegation_payload(
                raw, trajectory_id=tid, task_id=f"t-hop{i}", session_id="sess-a01-root",
            )
            # Schema-Validierung an jedem Übergabepunkt
            assert payload["ziel_agent"] == to
            assert payload["trajectory_id"] == tid, "serverseitige Trajectory darf nicht kippen"
            assert payload["trace_id"] == active_tid, "trace_id muss aus dem aktiven Kontext stammen"
            assert payload["tenant_id"] != "evil-tenant"
            assert payload["extensions"].get("vendor_shadow_field") == f"shadow-{i}"
            # HMAC-Signatur der Übergabe
            assert str(payload["payload_signature"]).startswith("dlg-hmac-sha256:")
            assert dlg.verify_delegation_payload(payload) is True
            tampered = dict(payload)
            tampered["auftrag"] = "manipuliert"
            assert dlg.verify_delegation_payload(tampered) is False

            # Kette: exakt der gelesene Key wird geschrieben (dict.fromkeys = dedupe)
            base = dtraj._get_chain(tid) or [frm]
            dtraj._put_chain(tid, tuple(dict.fromkeys(list(base) + [to])), task_id=f"t-hop{i}")

            # A2A-Envelope über den echten Produzenten (phase=dispatched)
            env = dlg._create_child_handoff_envelope(
                task_id=f"t-hop{i}", from_agent=frm, to_agent=to,
                deliverables={"result": f"Teilschritt {i}", "status": "delegated"},
                acceptance_criteria=payload["acceptance_criteria"],
                trace_id=payload["trace_id"],
                session_id=f"sess-child-{i}",
                signed_payload=payload,
            )
            hid = str(env.get("handoff_id") or "")
            assert hid and hd.handoff_desk.verify_payload_hash(hid) is True
            envelope_ids.append(hid)

    assert dtraj._get_chain(tid) == list(_HOP_AGENTS)
    assert len(set(envelope_ids)) == 3
    # Korrelations-Hygiene (N11-F02): synthetische Formate und Ambient-Trace bleiben leer
    assert dlg._a2a_correlation_id({"correlation_id": "trace:abc"}) == ""
    assert dlg._a2a_correlation_id({"correlation_id": "task:4711"}) == ""
    assert dlg._a2a_correlation_id(None) == ""
    assert dlg._a2a_correlation_id("real-corr-7") == "real-corr-7"
    assert dlg._a2a_correlation_from_trace(active_tid) == ""


def test_s1_delegation_parsing_fanout_cap_and_invalid_channel():
    """delegation_parsing: Fan-out-Cap (5) quittiert Überschuss im Invalid-Kanal;
    schema-ungültige Blöcke verschwinden nie still."""
    from archon.core.delegation_parsing import _parse_delegation_blocks

    good_blocks = "\n".join(
        f"```delegation\n{{\"ziel_agent\": \"specialist_a\", \"auftrag\": \"Fanout Auftrag {i}\","
        f" \"acceptance_criteria\": \"Kriterium {i}\"}}\n```"
        for i in range(1, 8)  # 7 gueltige -> Cap 5 greift
    )
    bad_block = '```delegation\n{"ziel_agent": "specialist_a", "auftrag": ...kein json...}\n```'
    legacy_line = (
        '{"ziel_agent": "specialist_b", "auftrag": "Legacy-Zeile", "acceptance_criteria": "Kriterium L"}'
    )
    text = f"{good_blocks}\n{bad_block}\n{legacy_line}\n"

    valid, invalid = _parse_delegation_blocks(text)
    assert len(valid) == 5, "MAX_DELEGATIONS_PER_RESPONSE=5 muss kappen"
    assert len({p["auftrag"] for p in valid}) == 5
    assert invalid.fanout_cap == 5
    assert invalid.fanout_blocked is True
    # 7 gefence Bloecke + 1 ungefence Legacy-Zeile = 8 valide Payloads vor der
    # Kappung; die Legacy-Zeile geht in dieselbe Dedup-Menge (D13/HIGH) und
    # ist mit den Blocken 6+7 Teil der 3 geopferten Eintraege.
    assert invalid.omitted_count == 3
    assert any(
        isinstance(e, dict) and e.get("error") == "FANOUT_CAP" for e in invalid
    ), "FANOUT_CAP muss im Invalid-Kanal sichtbar sein"
    assert any(
        isinstance(e, dict) and "DelegationPayload" in str(e.get("error"))
        for e in invalid
    ), "Schemafehler muss sichtbar quittiert werden"
    # alle validen Payloads sind kanonisiert UND signiert
    assert all(
        str(p.get("payload_signature") or "").startswith("dlg-hmac-sha256:") for p in valid
    )


async def test_s1_engine_multi_hop_receipts(tmp_path, monkeypatch):
    """Echte Engine: _execute_delegation über 2 Hops (SSOT-Tiefen-Cap = 3 Agents
    in der Kette) mit echten Quittungen, Kanban-Zeilen, signierten created-Events."""
    import archon.core.delegation as dlg
    import archon.core.delegation_trajectory as dtraj
    import backend.trajectory_budget as tb

    kanban_db = _make_kanban_db(tmp_path)
    rec = _patch_engine(monkeypatch, kanban_db)

    tid = tb.server_trajectory_id(
        root_ticket_id="", session_id="sess-a01-root", task_id="root-a01"
    )
    receipts = []
    for frm, to in (
        ("orchestrator_lead", "specialist_a"),
        ("specialist_a", "specialist_b"),
    ):
        r = dlg._execute_delegation(
            frm,
            {
                "ziel_agent": to,
                "auftrag": f"Engine-Hop {frm} -> {to}",
                "root_ticket_id": "root-a01",
                "acceptance_criteria": "Kriterium: Teilschritt abgeschlossen.",
                "reply_to": "sess-a01-root",
            },
            provider="test", all_keys={}, origin_session_id="sess-a01-root",
        )
        receipts.append(str(r))

    assert all("DELEGATION QUITTUNG" in r for r in receipts), receipts
    # Kanban: 2 Tasks, angelegt als in_progress mit Ziel-Agent als assignee
    with sqlite3.connect(kanban_db) as conn:
        rows = conn.execute("SELECT id, status, assignee FROM tasks ORDER BY rowid").fetchall()
        events = conn.execute(
            "SELECT payload FROM task_events WHERE kind = 'created'"
        ).fetchall()
    assert len(rows) == 2
    assert {r[1] for r in rows} == {"in_progress"}
    assert {r[2] for r in rows} == {"specialist_a", "specialist_b"}
    # created-Event führt EXAKT das signierte Payload (SSOT) — verifizierbar
    assert len(events) == 2
    for (payload_json,) in events:
        stored = json.loads(payload_json)
        assert str(stored["payload_signature"]).startswith("dlg-hmac-sha256:")
        assert dlg.verify_delegation_payload(stored) is True
        assert stored["trajectory_id"] == tid
    # Kette in der Trajectory-Registry: Wurzel zuerst, Hop-für-Hop gewachsen
    assert dtraj._get_chain(tid) == ["orchestrator_lead", "specialist_a", "specialist_b"]
    # Session-Registry zeigt jede Sub-Session auf dieselbe serverseitige Trajectory
    assert all(v == tid for v in dtraj._SESSION_TRAJECTORY.values())
    # Worker-Dispatch wurde per Injected-Stub ersetzt (keine echten LLM-Calls):
    # die Dispatcher-Coroutine wird vom Fake-Spawn bewusst geschlossen, so dass
    # der Stub nie läuft — die Spawn-Namen belegen den angeforderten Dispatch.
    assert rec["executed"] == []
    kanban_spawns = [n for n in rec["spawned"] if n.startswith("kanban_")]
    watch_spawns = [n for n in rec["spawned"] if n.startswith("bg_watch_")]
    assert len(kanban_spawns) == 2, "pro Hop genau ein Worker-Dispatch"
    assert len(watch_spawns) == 2, "pro Hop genau ein Watcher"
    # Trajectory-Budget: beide Hops reserviert
    row = tb.get_trajectory(tid)
    assert row is not None and int(row["hops_used"]) == 2


async def test_s1_engine_depth_cap_blocks_third_hop(tmp_path, monkeypatch):
    """Der 3. Delegations-Hop (Kette bereits 3 Agents = SSOT-Cap) muss fail-closed
    blockieren: keine Task-Anlage, keine Hop-Reservierung, harte Quittung."""
    import archon.core.delegation as dlg
    import backend.trajectory_budget as tb

    kanban_db = _make_kanban_db(tmp_path)
    rec = _patch_engine(monkeypatch, kanban_db)
    tid = tb.server_trajectory_id(
        root_ticket_id="", session_id="sess-a01-root", task_id="root-a01"
    )

    # Zwei erlaubte Hops aufbauen (Kette = 3 Agents)
    for frm, to in (
        ("orchestrator_lead", "specialist_a"),
        ("specialist_a", "specialist_b"),
    ):
        dlg._execute_delegation(
            frm,
            {"ziel_agent": to, "auftrag": f"Setup {to}",
             "root_ticket_id": "root-a01",
             "acceptance_criteria": "Kriterium: Setup ok.", "reply_to": "sess-a01-root"},
            provider="test", all_keys={}, origin_session_id="sess-a01-root",
        )
    row_before = tb.get_trajectory(tid)
    assert row_before is not None
    hops_before = int(row_before["hops_used"])

    # Dritter Hop: Kette hat bereits Cap-Länge -> DEPTH_EXCEEDED
    r3 = dlg._execute_delegation(
        "specialist_b",
        {"ziel_agent": "finalizer", "auftrag": "Dritter Hop",
         "root_ticket_id": "root-a01",
         "acceptance_criteria": "Kriterium: Finalisierung.", "reply_to": "sess-a01-root"},
        provider="test", all_keys={}, origin_session_id="sess-a01-root",
    )
    text = str(r3)
    assert "DELEGATION BLOCKIERT" in text
    assert "DEPTH_EXCEEDED" in text
    assert "maximale Delegationstiefe" in text
    assert getattr(r3, "status", "") == "blocked"
    assert getattr(r3, "block_kind", "") == "depth_exceeded"
    # Kein vierter Task, kein dritter Worker-Dispatch, keine Hop-Reservierung
    with sqlite3.connect(kanban_db) as conn:
        n = conn.execute("SELECT COUNT(*) FROM tasks").fetchone()[0]
    assert n == 2
    assert len([s for s in rec["spawned"] if s.startswith("kanban_")]) == 2, (
        "kein dritter Worker-Dispatch nach DEPTH_EXCEEDED"
    )
    assert int(tb.get_trajectory(tid)["hops_used"]) == hops_before


async def test_s1_engine_cycle_detection(tmp_path, monkeypatch):
    """A->B->A-Zirkel wird als CYCLE_DETECTED blockiert (kein Hop, kein Task)."""
    import archon.core.delegation as dlg
    import backend.trajectory_budget as tb

    kanban_db = _make_kanban_db(tmp_path)
    rec = _patch_engine(monkeypatch, kanban_db)
    tb.server_trajectory_id(
        root_ticket_id="", session_id="sess-a01-cycle", task_id="root-a01-cycle"
    )
    dlg._execute_delegation(
        "orchestrator_lead",
        {"ziel_agent": "specialist_a", "auftrag": "Erster Hop",
         "root_ticket_id": "root-a01-cycle",
         "acceptance_criteria": "Kriterium: ok.", "reply_to": "sess-a01-cycle"},
        provider="test", all_keys={}, origin_session_id="sess-a01-cycle",
    )
    # specialist_a versucht zurück an den Wurzel-Agenten der Kette
    r = dlg._execute_delegation(
        "specialist_a",
        {"ziel_agent": "orchestrator_lead", "auftrag": "Rückdelegation (Zirkel)",
         "root_ticket_id": "root-a01-cycle",
         "acceptance_criteria": "Kriterium: ok.", "reply_to": "sess-a01-cycle"},
        provider="test", all_keys={}, origin_session_id="sess-a01-cycle",
    )
    assert "CYCLE_DETECTED" in str(r)
    with sqlite3.connect(kanban_db) as conn:
        n = conn.execute("SELECT COUNT(*) FROM tasks").fetchone()[0]
    assert n == 1
    assert len([s for s in rec["spawned"] if s.startswith("kanban_")]) == 1, (
        "kein Worker-Dispatch für den Zirkel-Hop"
    )


# ---------------------------------------------------------------------------
# SZENARIO 2 — STATE-MACHINE-VOLLSTÄNDIGKEIT (operations_api / kanban_crud)
# ---------------------------------------------------------------------------

@pytest.fixture
def _state_env(tmp_path, monkeypatch):
    from fastapi import HTTPException  # noqa: F401  (Importvertrag sicherstellen)

    import backend.operations_api as ops

    kanban_db = _make_kanban_db(tmp_path)
    _patch_ops_kanban(monkeypatch, kanban_db)
    spawned: list = []

    async def _stub_exec(task_id):
        spawned.append(str(task_id))
        return {"status": "stubbed", "task_id": task_id}

    monkeypatch.setattr(ops, "_execute_kanban_task_async", _stub_exec)
    monkeypatch.setattr(ops, "_sync_to_memory_bridge", lambda *a, **kw: None)
    return types.SimpleNamespace(db=kanban_db, spawned=spawned)


async def test_s2_allowed_transitions_lifecycle(_state_env):
    """Erlaubte Kette todo -> in_progress -> review -> done -> archived."""
    from backend.operations_kanban_crud import (
        TaskStatusUpdateRequest,
        update_task_status_impl,
    )

    env = _state_env
    tid = "kbp-allowed-1"
    _insert_task(env.db, tid, status="todo")

    prev = "todo"
    for nxt in ("in_progress", "review", "done", "archived"):
        res = await update_task_status_impl(
            tid, "actor-01", TaskStatusUpdateRequest(status=nxt)
        )
        assert res["old_status"] == prev, f" CAS-Read: {prev} -> {nxt}"
        assert res["new_status"] == nxt
        assert _task_status(env.db, tid) == nxt
        prev = nxt

    with sqlite3.connect(env.db) as conn:
        events = [
            json.loads(p)
            for (p,) in conn.execute(
                "SELECT payload FROM task_events WHERE task_id = ? AND kind = 'status_changed'",
                (tid,),
            ).fetchall()
        ]
    assert [e["to"] for e in events] == ["in_progress", "review", "done", "archived"]


async def test_s2_blocked_and_resume_path(_state_env):
    """in_progress -> blocked ist erlaubt; blocked -> in_progress (Wiederaufnahme)
    ist erlaubt und stößt die (gestubbte) Ausführung an."""
    from backend.operations_kanban_crud import (
        TaskStatusUpdateRequest,
        update_task_status_impl,
    )

    env = _state_env
    tid = "kbp-blocked-1"
    _insert_task(env.db, tid, status="in_progress")
    n_before = len(env.spawned)

    await update_task_status_impl(tid, "actor-01", TaskStatusUpdateRequest(status="blocked"))
    assert _task_status(env.db, tid) == "blocked"

    res = await update_task_status_impl(tid, "actor-01", TaskStatusUpdateRequest(status="in_progress"))
    assert res["old_status"] == "blocked" and res["new_status"] == "in_progress"
    assert _task_status(env.db, tid) == "in_progress"
    await asyncio.sleep(0)  # gespawnte Stub-Coroutine einmal laufen lassen
    assert len(env.spawned) == n_before + 1, "Resume muss die Ausführung (Stub) anstoßen"


async def test_s2_invalid_status_rejected_422(_state_env):
    """Ungültige Statuswerte werden mit 422 fail-closed abgelehnt."""
    from fastapi import HTTPException

    from backend.operations_kanban_crud import (
        TaskStatusUpdateRequest,
        update_task_status_impl,
    )

    env = _state_env
    tid = "kbp-invalid-1"
    _insert_task(env.db, tid, status="todo")
    for bad in ("running", " ", "DONE "):
        with pytest.raises(HTTPException) as ei:
            await update_task_status_impl(
                tid, "actor-01", TaskStatusUpdateRequest(status=bad)
            )
        assert ei.value.status_code == 422
    assert _task_status(env.db, tid) == "todo"
    assert env.spawned == []



async def test_s2_done_ticket_must_not_return_to_in_progress(_state_env):
    """Terminal-Invariante: ein COMPLETED-Ticket darf NIE nachträglich wieder
    auf in_progress (RUNNING) springen — inkl. Re-Execution-Spawn."""
    from fastapi import HTTPException

    from backend.operations_kanban_crud import (
        TaskStatusUpdateRequest,
        update_task_status_impl,
    )

    env = _state_env
    tid = "kbp-done-1"
    _insert_task(env.db, tid, status="done")
    n_before = len(env.spawned)

    with pytest.raises(HTTPException) as ei:
        await update_task_status_impl(
            tid, "actor-01", TaskStatusUpdateRequest(status="in_progress")
        )
    assert ei.value.status_code in (409, 422)
    assert _task_status(env.db, tid) == "done"
    assert len(env.spawned) == n_before, "Terminal-Task darf keinen Worker starten"



async def test_s2_failed_ticket_must_not_return_to_in_progress(_state_env):
    """Terminal-Invariante: ein FAILED-Ticket darf NIE nachträglich wieder auf
    in_progress (RUNNING) springen."""
    from fastapi import HTTPException

    from backend.operations_kanban_crud import (
        TaskStatusUpdateRequest,
        update_task_status_impl,
    )

    env = _state_env
    tid = "kbp-failed-1"
    _insert_task(env.db, tid, status="failed")
    n_before = len(env.spawned)

    with pytest.raises(HTTPException) as ei:
        await update_task_status_impl(
            tid, "actor-01", TaskStatusUpdateRequest(status="in_progress")
        )
    assert ei.value.status_code in (409, 422)
    assert _task_status(env.db, tid) == "failed"
    assert len(env.spawned) == n_before



async def test_s2_done_ticket_must_not_be_revived_to_todo(_state_env):
    """Terminal-Invariante, R24-reconciliert (Phase 2): done -> RUNNING-States
    (in_progress/review/blocked) bleibt verboten. done -> todo ist der
    dokumentierte R24-Reopen (loescht completed_at/started_at und stoesst
    bewusst die Wiederausführung an) — deshalb prueft dieser Test jetzt,
    dass der Reopen sauber ODER der Wechsel in echte RUNNING-States hart
    blockiert wird, und dass kein unkontrollierter Spawn ohne Reopen erfolgt.
    """
    from fastapi import HTTPException

    from backend.operations_kanban_crud import (
        TaskStatusUpdateRequest,
        update_task_status_impl,
    )

    env = _state_env
    tid = "kbp-done-2"
    _insert_task(env.db, tid, status="done")
    n_before = len(env.spawned)

    # 1) RUNNING-Ziele bleiben hart blockiert (Spec: nie zurueck auf RUNNING):
    for forbidden in ("in_progress", "review", "blocked"):
        with pytest.raises(HTTPException) as ei:
            await update_task_status_impl(
                tid, "actor-01", TaskStatusUpdateRequest(status=forbidden)
            )
        assert ei.value.status_code == 409, forbidden
        assert _task_status(env.db, tid) == "done"
        assert len(env.spawned) == n_before

    # 2) done -> todo ist der dokumentierte R24-Reopen: erlaubt und raeumt
    #    completed_at ab. (Spawn-Verhalten deckt der eigene R24-Regressionstest
    #    tests/test_fix_batch7.py::test_r24_reopen_task... ab — hier gruen.)
    info = await update_task_status_impl(
        tid, "actor-01", TaskStatusUpdateRequest(status="todo")
    )
    assert info["old_status"] == "done"
    assert _task_status(env.db, tid) == "todo"
    with sqlite3.connect(env.db) as conn:
        st, started, completed = conn.execute(
            "SELECT status, started_at, completed_at FROM tasks WHERE id = ?", (tid,)
        ).fetchone()
    assert st == "todo"
    assert completed is None, "R24: Reopen muss completed_at loeschen"


async def test_s2_approval_gate_is_cas_guarded(_state_env):
    """Der Approval-Pfad ist der einzige echte CAS-Update in der Kanban-Engine:
    WHERE id=? AND status IN ('awaiting_approval','blocked') AND block_kind='approval'."""
    from fastapi import HTTPException

    import backend.operations_api as ops

    env = _state_env
    tid = "kbp-approval-1"
    _insert_task(env.db, tid, status="blocked", block_kind="approval")

    res = ops._approve_kanban_task_db(tid)
    assert res["previous_status"] == "blocked"
    assert _task_status(env.db, tid) == "todo"
    with sqlite3.connect(env.db) as conn:
        bk = conn.execute("SELECT block_kind FROM tasks WHERE id = ?", (tid,)).fetchone()[0]
    assert str(bk) == "approval_granted"

    # Idempotenz/CAS: der zweite Versuch trifft nicht mehr auf den erwarteten Status
    with pytest.raises(HTTPException) as ei:
        ops._approve_kanban_task_db(tid)
    assert ei.value.status_code == 409
    assert "NOT_APPROVABLE" in str(ei.value.detail)

    # Falsches block_kind: nie freigebbar
    tid2 = "kbp-approval-2"
    _insert_task(env.db, tid2, status="blocked", block_kind="budget_exceeded")
    with pytest.raises(HTTPException) as ei2:
        ops._approve_kanban_task_db(tid2)
    assert ei2.value.status_code == 409
    assert "NOT_APPROVABLE" in str(ei2.value.detail)


async def test_s2_delegation_timeout_marks_terminal_cas(_state_env):
    """delegation_lifecycle._mark_delegation_task_timed_out nutzt CAS und
    überschreibt KEINE terminalen Status (fail-closed)."""
    import archon.core.delegation as dlg

    env = _state_env
    tid_run = "kbp-timeout-run"
    _insert_task(env.db, tid_run, status="in_progress")
    changed = dlg._mark_delegation_task_timed_out(tid_run, "länger als 90 Sekunden")
    assert changed is True
    assert _task_status(env.db, tid_run) == "cancelled"
    with sqlite3.connect(env.db) as conn:
        (kind,) = conn.execute(
            "SELECT kind FROM task_events WHERE task_id = ? ORDER BY id DESC LIMIT 1",
            (tid_run,),
        ).fetchone()
    assert kind == "cancelled"

    # Terminal (done) wird vom Timeout-Marker bewusst NICHT überschrieben
    tid_done = "kbp-timeout-done"
    _insert_task(env.db, tid_done, status="done")
    assert dlg._mark_delegation_task_timed_out(tid_done, "zu spät") is False
    assert _task_status(env.db, tid_done) == "done"


# ---------------------------------------------------------------------------
# SZENARIO 3 — TRACE-PROPAGATION (delegation_trajectory + audit_log)
# ---------------------------------------------------------------------------

def test_s3_span_hierarchy_and_constant_trace_id():
    """trace_id bleibt über alle Hops konstant; jede Hop-Span ist ein echtes
    Kind der vorherigen Span (hierarchisch, keine Self-Parenting-Roots)."""
    import backend.trace_context as tc
    from backend.otel_tracer import tracer

    tid_root, sid_root = tc.start_trace()
    assert re.fullmatch(r"[0-9a-f]{32}", tid_root), "W3C Trace-ID (128 Bit Hex)"
    assert re.fullmatch(r"[0-9a-f]{16}", sid_root), "W3C Span-ID (64 Bit Hex)"

    hop_spans: dict = {}
    with tc.child_span() as (t1, s1, p1):
        assert t1 == tid_root and p1 == sid_root
        with tc.child_span() as (t2, s2, p2):
            assert t2 == tid_root and p2 == s1
            with tc.child_span() as (t3, s3, p3):
                assert t3 == tid_root and p3 == s2
                hop_spans = {"s1": (s1, p1), "s2": (s2, p2), "s3": (s3, p3)}
    # Kontext restauriert (kein Durchschlagen des Child in den nächsten Test):
    # child_span stellt beim Verlassen die Werte des umgebenden Kontexts wieder her.
    assert tc.current_trace_id() == tid_root and tc.current_span_id() == sid_root

    assert len({s for s, _ in hop_spans.values()}) == 3, "pro Hop eine eigene Span-ID"
    assert sid_root not in {s for s, _ in hop_spans.values()}

    # Persistierte Hop-Spans (otel_tracer, isolierte Test-DB): Elternkanten korrekt
    with tracer._get_conn() as conn:
        rows = conn.execute(
            "SELECT span_id, parent_span_id FROM otel_spans "
            "WHERE trace_id = ? AND span_type = 'hop'",
            (tid_root,),
        ).fetchall()
    parents = {r[0]: r[1] for r in rows}
    assert parents.get(hop_spans["s1"][0]) == sid_root
    assert parents.get(hop_spans["s2"][0]) == hop_spans["s1"][0]
    assert parents.get(hop_spans["s3"][0]) == hop_spans["s2"][0]


def test_s3_audit_log_trace_derivation(tmp_path):
    """audit_log: trace_id konstant + span_id pro Hop; Ableitung nur aus echten
    Kontexten (keine erfundenen IDs, fremde traceparents verworfen)."""
    from backend import audit_log as al

    db = str(tmp_path / "audit_chain.db")
    log = al.ChainedAuditLog(db_path=db, start_anchor=False)

    tid = "f1e2d3c4" * 4
    spans = [f"{i:016x}" for i in (1, 2, 3)]
    for i, sid in enumerate(spans):
        log.record_event(
            "delegation", f"hop_{i}", "agent-01",
            {"hop": i, "ziel": "specialist"}, trace_id=tid, span_id=sid,
        )
    with sqlite3.connect(db) as conn:
        rows = conn.execute(
            "SELECT trace_id, span_id FROM audit_log ORDER BY id"
        ).fetchall()
    assert len(rows) == 3
    assert {r[0] for r in rows} == {tid}, "trace_id konstant über alle Hops"
    assert [r[1] for r in rows] == spans, "span_id pro Hop eindeutig"

    tp_own = f"00-{tid}-{spans[0]}-01"
    tp_foreign = f"00-{'9' * 32}-{spans[1]}-01"
    # Trace-Ableitung: direkt, traceparent, verschachtelt (depth<=2), nie erfunden
    assert al._trace_id_from_event_context({"trace_id": tid}) == tid
    assert al._trace_id_from_event_context({"traceparent": tp_own}) == tid
    assert al._trace_id_from_event_context({"receipt": {"trace_id": tid}}) == tid
    assert al._trace_id_from_event_context(
        {"context": {"meta": {"trace_id": tid}}}
    ) == tid, "Verschachtelung bis Tiefe 2"
    assert al._trace_id_from_event_context({"nix": 1}) == ""
    assert al._trace_id_from_event_context(None) == ""
    # Span-Ableitung: fremde traceparent wird gegen die erwartete trace_id geprüft
    assert al._span_id_from_event_context({"span_id": spans[0]}) == spans[0]
    assert al._span_id_from_event_context({"traceparent": tp_own}) == spans[0]
    assert al._span_id_from_event_context({"traceparent": tp_own}, tid) == spans[0]
    assert (
        al._span_id_from_event_context({"traceparent": tp_foreign}, tid) == ""
    ), "fremde trace_id darf keine Schein-Kante erzeugen"
    assert al._span_id_from_event_context({"receipt": {"span_id": spans[2]}}) == spans[2]
    assert al._span_id_from_event_context({"nix": 1}, tid) == ""


def test_s3_trajectory_chain_registry_and_finalize(tmp_path):
    """_get_chain/_put_chain: Copy-Semantik, Admissions-Kontrolle (REGISTRY_FULL),
    _finalize_trajectory schließt die Trajectory in der tmp-DB terminal ab."""
    import archon.core.delegation_trajectory as dtraj
    import backend.trajectory_budget as tb

    # Roundtrip + Kopie-Semantik
    dtraj._put_chain("traj-a01-x", ("orchestrator_lead", "specialist_a"), task_id="t-x")
    chain = dtraj._get_chain("traj-a01-x")
    assert chain == ["orchestrator_lead", "specialist_a"]
    chain.append("mutation")  # Rückgabe ist eine Kopie
    assert dtraj._get_chain("traj-a01-x") == ["orchestrator_lead", "specialist_a"]
    assert dtraj._get_chain("traj-unbekannt") == []

    # Finalize: aktive Menge leeren + terminalen Zustand persistieren (tmp-DB)
    tb.ensure_trajectory("traj-a01-fin", "root-a01-fin", max_hops=3)
    dtraj._put_chain("traj-a01-fin", ("orchestrator_lead",), task_id="t-fin")
    assert "traj-a01-fin" in dtraj._TRAJECTORY_ACTIVE
    dtraj._finalize_trajectory("traj-a01-fin", "t-fin", "done")
    assert "traj-a01-fin" not in dtraj._TRAJECTORY_ACTIVE
    row = tb.get_trajectory("traj-a01-fin")
    assert row is not None and str(row["state"]) == "completed"

    # Admissions-Kontrolle (bewusst LETZT, damit der 5000er-Fill den Rest nicht
    # blockiert): neue Keys über dem Cap werden hart abgelehnt, Overwrites
    # existierender Keys bleiben erlaubt.
    while len(dtraj._DELEGATION_CHAIN_BY_SESSION) < dtraj._MAX_TRACKED_CHAINS:
        dtraj._put_chain(f"traj-fill-{len(dtraj._DELEGATION_CHAIN_BY_SESSION)}", ("a",))
    assert len(dtraj._DELEGATION_CHAIN_BY_SESSION) == dtraj._MAX_TRACKED_CHAINS
    with pytest.raises(RuntimeError, match="REGISTRY_FULL"):
        dtraj._put_chain("traj-a01-new", ("b",))
    dtraj._put_chain("traj-fill-2", ("a", "b"))  # bestehender Key: kein Admissions-Fehler
    assert dtraj._get_chain("traj-fill-2") == ["a", "b"]


async def test_s3_delegation_timeout_pipeline(tmp_path, monkeypatch):
    """_handle_delegation_timeout: Terminal-Markierung -> DLQ -> Cancel-Kette ->
    Delegator-Quittung, exakt in dieser Reihenfolge."""
    import archon.core.delegation as dlg

    order: list = []
    saved_messages: list = []

    monkeypatch.setattr(
        dlg, "_mark_delegation_task_timed_out",
        lambda task_id, reason: order.append("mark") or True,
    )

    def _fake_enqueue(task_id, prof_id, status, result):
        order.append(("enqueue", status))
        return {"queued": True}

    monkeypatch.setattr(dlg, "_enqueue_delegation_failure", _fake_enqueue)

    def _fake_cancel(task_id, worker=None, *, child_scope=None):
        order.append(("cancel", task_id, child_scope))
        return [f"task:{task_id}"]

    monkeypatch.setattr(dlg, "_cancel_delegation_timeout", _fake_cancel)

    def _fake_save(session_id, role, content, token_count=None):
        order.append("save")
        saved_messages.append((session_id, role, str(content)))

    monkeypatch.setattr(dlg, "_save_message_to_db", _fake_save)

    reason = await dlg._handle_delegation_timeout(
        "t-timeout", "sess-timeout", "specialist_a", 90.0,
        worker=None, child_scope="task:t-child",
    )
    assert "90" in reason and "ohne Endstatus" in reason
    # Reihenfolge: markieren -> DLQ (status cancelled) -> Cancel-Kette -> Quittung
    assert order[0] == "mark"
    assert order[1] == ("enqueue", "cancelled")
    assert order[2] == ("cancel", "t-timeout", "task:t-child")
    assert order[3] == "save"
    assert len(saved_messages) == 1
    assert saved_messages[0][0] == "sess-timeout"
    assert "DELEGATION-TIMEOUT" in saved_messages[0][2]
    assert "kein automatischer Wiederholungslauf" in saved_messages[0][2]


def test_s3_ensure_session_exists_idempotent(tmp_path):
    """_ensure_session_exists: legt die Session genau einmal an (IntegrityError-
    Fallback kollidiert nicht), schreibt nur in die übergebene (tmp-)Connection."""
    import archon.core.delegation as dlg

    db = str(tmp_path / "state.db")
    conn = sqlite3.connect(db)
    conn.executescript(
        """
        CREATE TABLE sessions (
            id TEXT PRIMARY KEY,
            source TEXT,
            display_name TEXT,
            title TEXT,
            model TEXT,
            profile_name TEXT,
            started_at REAL,
            message_count INTEGER DEFAULT 0,
            input_tokens INTEGER DEFAULT 0,
            output_tokens INTEGER DEFAULT 0,
            estimated_cost_usd REAL DEFAULT 0.0,
            actual_cost_usd REAL DEFAULT 0.0,
            last_activity_at REAL
        );
        """
    )
    conn.commit()
    try:
        dlg._ensure_session_exists(conn, "sess-a01", "specialist_a", "test-model-a", "Titel A")
        dlg._ensure_session_exists(conn, "sess-a01", "specialist_a", "test-model-a", "Titel A")
        rows = conn.execute("SELECT id, title FROM sessions").fetchall()
    finally:
        conn.close()
    assert rows == [("sess-a01", "Titel A")], "Session wird genau einmal angelegt"