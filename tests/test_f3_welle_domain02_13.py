# -*- coding: utf-8 -*-
"""Welle F3 — rote/gruene Negativtests fuer Domäne 02 + 13 (B5, V01-V07, H01-H03, M01-M05).

Zuerst rot ausgefuehrt, dann gepatcht, dann gruen. Kein conftest-, SOUL- oder
Tabu-Datei-Schreibzugriff. Alle DB-Zugriffe laufen auf tmp_path.
"""
from __future__ import annotations

import ast
import asyncio
import json
import sqlite3
import sys
import time
import types
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _stub_core_dispatcher(monkeypatch, result):
    async def _dispatch(**kwargs):
        return dict(result)

    stub = types.ModuleType("core_dispatcher")
    stub.dispatch_to_omniroute_or_container = _dispatch
    monkeypatch.setitem(sys.modules, "core_dispatcher", stub)


def _seed_run(db_path: str, run_id: str, dag: dict):
    import backend.workflow_dag_runner as wdr

    with wdr._connect(db_path) as conn:
        conn.execute(
            "INSERT INTO workflow_runs (tenant_id, run_id, workflow_id, status, dag_json, created_at, updated_at) "
            "VALUES (?, ?, ?, 'running', ?, ?, ?) "
            "ON CONFLICT(tenant_id, run_id) DO UPDATE SET dag_json=excluded.dag_json, status='running'",
            (wdr._ledger_tenant(), run_id, "wf", json.dumps(dag, ensure_ascii=False), time.time(), time.time()),
        )
        conn.commit()


def _valid_dag(root: str):
    return {
        "id": "wf",
        "root_ticket_id": root,
        "max_budget_eur": 1.0,
        "max_hops": 3,
        "nodes": [{"id": "n1", "type": "agent", "agent_id": "a", "max_budget_eur": 0.2}],
        "edges": [],
    }


# ---------------------------------------------------------------------------
# B5 — BLOCKER: frische traj-*-ID im LLM-Delegationsblock darf Caps nicht resetten
# ---------------------------------------------------------------------------
def test_b5_fresh_traj_in_llm_block_does_not_reset_caps(tmp_path, monkeypatch):
    import backend.trajectory_budget as tb

    db = str(tmp_path / "b5.db")
    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: db)
    root = "root-ticket-b5"
    tid = tb.stable_trajectory_id(root)
    tb.ensure_trajectory(tid, root, max_hops=3, db_path=db)
    with tb._connect(db) as conn:
        conn.execute(
            "UPDATE trajectory_budgets SET hops_used = 3, replans_used = 2, tokens_used = 9000 "
            "WHERE trajectory_id = ?", (tid,),
        )
        conn.commit()

    from archon.core.delegation import _resolve_trajectory_id

    payload = {
        "ziel_agent": "default", "auftrag": "x", "root_ticket_id": root,
        "trajectory_id": "traj-FRESH-llm-minted",
    }
    resolved = _resolve_trajectory_id(payload, None)
    assert resolved == tid, "LLM-ID darf nie der SSOT-Key werden"
    row = tb.get_trajectory(resolved, db_path=db)
    assert row is not None, "服务器seitige Trajectory muss existieren"
    assert (row["hops_used"], row["replans_used"], row["tokens_used"]) == (3, 2, 9000)


def test_b5_client_trajectory_id_is_not_signed_into_payload(monkeypatch):
    import archon.core.delegation as d

    # archon/core/delegation_crypto.py:37-53 — signieren ist ohne Key
    # fail-closed. Die Fixture muss den Key setzen (alt: nackter Aufruf).
    monkeypatch.setenv("ARCHON_DELEGATION_HMAC_KEY", "f3-b5-delegation-key")
    payload = d.canonicalize_delegation_payload({
        "ziel_agent": "default", "auftrag": "x", "root_ticket_id": "root-b5-sign",
        "trajectory_id": "traj-FRESH-llm-minted",
    })
    from backend.trajectory_budget import server_trajectory_id
    # trajectory_budget.py:457-481 (D13-HIGH): server_trajectory_id uebernimmt
    # einen Client-Root NUR, wenn er in der serverseitigen Ticket-SSOT gebunden
    # ist. Hier ist 'root-b5-sign' ungebunden -> stabiler Unrooted-Seed.
    expected = server_trajectory_id(
        root_ticket_id="root-b5-sign", session_id="", task_id=""
    )
    assert payload["trajectory_id"] == expected
    assert payload["trajectory_id"] != "traj-FRESH-llm-minted"
    # Der Client-Wert bleibt als AUDIT-BELEG in extensions, wird aber NICHT
    # signiert (sign_delegation_payload nutzt nur _SIGNED_DELEGATION_FIELDS).
    assert payload["extensions"]["_client_trajectory_id"] == "traj-FRESH-llm-minted"
    assert "trajectory_id" in d._SIGNED_DELEGATION_FIELDS


# ---------------------------------------------------------------------------
# H01 — DAG-Dispatch muss Reservierungen EINZELN abrechnen
# ---------------------------------------------------------------------------
def test_h01_dag_dispatch_settles_each_reservation(tmp_path, monkeypatch):
    import backend.trajectory_budget as tb
    import backend.workflow_dag_runner as wdr

    db = str(tmp_path / "h01.db")
    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: db)
    tid = tb.stable_trajectory_id("root-h01")
    tb.ensure_trajectory(tid, "root-h01", max_tokens=200000, db_path=db)
    _stub_core_dispatcher(monkeypatch, {
        "status": "success", "content": "ok", "input_tokens": 5000, "output_tokens": 3000,
    })
    node = {"id": "n", "_trajectory_id": tid, "agent_id": "a"}
    for phase in ("p1", "p2", "p3"):
        asyncio.run(wdr._dispatch_with_node_budget(
            node, {"input_tokens": 10000, "output_tokens": 0}, "model",
            agent_id="a", _phase=phase,
        ))
    row = tb.get_trajectory(tid, db_path=db)
    assert row["tokens_used"] == 24000, "3x(10k Estimate / 8k Actual) == 24k"
    assert row["reserved_tokens"] == 0
    with tb._connect(db) as conn:
        pending = conn.execute(
            "SELECT COUNT(*) FROM trajectory_token_reservations WHERE status = 'pending'"
        ).fetchone()[0]
    assert pending == 0


# ---------------------------------------------------------------------------
# H03 — replan_count=2 darf nicht ueberschritten werden (clientfest)
# ---------------------------------------------------------------------------
def test_h03_replan_cap_cannot_be_reset_by_client_trajectory(tmp_path, monkeypatch):
    import backend.trajectory_budget as tb
    import backend.workflow_dag_runner as wdr

    tdb = str(tmp_path / "traj.db")
    wdb = str(tmp_path / "wf.db")
    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: tdb)
    root = "root-h03"
    tid = tb.stable_trajectory_id(root)
    tb.ensure_trajectory(tid, root, max_replans=2, db_path=tdb)
    with tb._connect(tdb) as conn:
        conn.execute("UPDATE trajectory_budgets SET replans_used = 2 WHERE trajectory_id = ?", (tid,))
        conn.commit()
    _seed_run(wdb, "run-h03", _valid_dag(root))

    res = wdr.request_dag_replan(
        "run-h03", _valid_dag(root), "third", db_path=wdb,
        trajectory_id="traj-FRESH-client",
    )
    assert res["allowed"] is False
    assert res["reason"] == "replan_cap_reached"
    with tb._connect(tdb) as conn:
        assert conn.execute(
            "SELECT replans_used FROM trajectory_budgets WHERE trajectory_id = ?", (tid,)
        ).fetchone()[0] == 2


def test_h03_replan_request_model_has_no_client_trajectory_id():
    import archon.routers.execution as ex
    assert "trajectory_id" not in ex._ReplanRequest.model_fields
    src = (ROOT / "archon" / "routers" / "execution.py").read_text(encoding="utf-8")
    assert "body.trajectory_id" not in src


# ---------------------------------------------------------------------------
# V03/V07 — Watchdog 1200 s statt 90 s; Meldung "cancelled"
# ---------------------------------------------------------------------------
class _StopWatch(Exception):
    """Test-Signal: Watchdog nach genau einem Poll-Zyklus stoppen."""


def _drive_watchdog(monkeypatch, elapsed: float):
    """Laesst _watch_delegated_task mit kontrollierter Uhr laufen.

    `time.time()` liefert beim ersten Aufruf (Deadline-Basis) t0 und danach
    konstant t0+elapsed. Nach dem ersten Poll bricht _StopWatch die Coroutine
    ab, damit exakt ein Zyklus simuliert wird.
    """
    import archon.core.delegation as d
    import backend.autonomy_settings as settings

    monkeypatch.setattr(settings, "get_module_config", lambda name: {
        "watcher_deadline_seconds": 1200,
        "watcher_fallback_poll_seconds": 60,
        "watcher_retry_count": 3,
    })
    calls = []

    def _now():
        calls.append(1)
        return 1000.0 if len(calls) == 1 else 1000.0 + elapsed

    monkeypatch.setattr(d, "time", types.SimpleNamespace(time=_now))
    monkeypatch.setattr(d, "subscribe_events", lambda: asyncio.Queue())
    monkeypatch.setattr(d, "unsubscribe_events", lambda q: None)
    monkeypatch.setattr(d, "_poll_kanban_row", lambda tid: None)

    async def _one_poll(awaitable, timeout):
        if hasattr(awaitable, "close"):
            awaitable.close()
        raise _StopWatch()

    monkeypatch.setattr(d.asyncio, "wait_for", _one_poll)
    timed_out = []
    messages = []
    monkeypatch.setattr(d, "_mark_delegation_task_timed_out", lambda tid, reason: timed_out.append((tid, reason)) or True)
    monkeypatch.setattr(d, "_enqueue_delegation_failure", lambda *a, **kw: None)
    monkeypatch.setattr("archon.core.delegation_store._save_message_to_db", lambda sid, role, text: messages.append(text))
    try:
        asyncio.run(d._watch_delegated_task("watch-f3-1", "s", "default"))
    except _StopWatch:
        pass
    d._ACTIVE_WATCHERS.discard("watch-f3-1")
    return timed_out, messages


def test_v03_watchdog_does_not_timeout_at_91s(monkeypatch):
    timed_out, _ = _drive_watchdog(monkeypatch, elapsed=91.0)
    assert timed_out == [], "1200 s Deadline darf bei 91 s nicht zuschlagen"


def test_v07_timeout_message_matches_persisted_cancelled(monkeypatch):
    _, messages = _drive_watchdog(monkeypatch, elapsed=1301.0)
    assert messages and "Status im Kanban: cancelled" in messages[-1]
    assert "fehlgeschlagen" not in messages[-1]


# ---------------------------------------------------------------------------
# V05/M05 — paused_budget blockiert echte Ausfuehrung; kein Cap-Opt-out
# ---------------------------------------------------------------------------
def test_v05_paused_budget_blocks_check_and_reserve(tmp_path, monkeypatch):
    import backend.role_budget_engine as rbe

    db = str(tmp_path / "budget.db")
    rbe.set_role_budget_policy("paused-role", daily_token_budget=100000, db_path=db)
    with sqlite3.connect(db) as conn:
        conn.execute(
            "UPDATE role_budget_policies SET status = 'paused_budget' WHERE agent_id = 'paused-role'"
        )
        conn.commit()
    bank = rbe.BudgetBank(db_path=db)
    chk = bank.check("paused-role", estimated_tokens=1)
    res = bank.reserve("paused-role", estimated_tokens=1, task_id="t-paused")
    assert chk["allowed"] is False and chk["error_code"] == "ROLE_PAUSED_BUDGET"
    assert res["allowed"] is False and res["error_code"] == "ROLE_PAUSED_BUDGET"


def test_m05_hard_cap_cannot_be_disabled_without_test_flag(tmp_path, monkeypatch):
    import backend.role_budget_engine as rbe

    monkeypatch.delenv("ARCHON_ALLOW_HARD_CAP_OFF", raising=False)
    db = str(tmp_path / "cap.db")
    policy = rbe.set_role_budget_policy("cap-role", hard_cap_enabled=False, db_path=db)
    assert policy["hard_cap_enabled"] is True
    with sqlite3.connect(db) as conn:
        conn.execute("UPDATE role_budget_policies SET hard_cap_enabled = 0 WHERE agent_id = 'cap-role'")
        conn.commit()
    bank = rbe.BudgetBank(db_path=db)
    chk = bank.check("cap-role", estimated_tokens=999999)
    assert chk["allowed"] is False and chk["error_code"] == "ROLE_TOKEN_BUDGET_EXCEEDED"
    assert rbe._hard_caps_enforced(rbe.get_role_budget_policy("cap-role", db_path=db)) is True


# ---------------------------------------------------------------------------
# V04 — DAG-Cancel: Nodes und Run als cancelled persistieren
# ---------------------------------------------------------------------------
def test_v04_cancel_persists_node_states(tmp_path):
    import backend.workflow_dag_runner as wdr

    db = str(tmp_path / "cancel.db")
    _seed_run(db, "run-cancel", _valid_dag("root-v04"))
    with wdr._connect(db) as conn:
        for nid in ("n1", "n2"):
            conn.execute(
                "INSERT INTO workflow_node_states (tenant_id, run_id, node_id, fingerprint, status, output_json, updated_at) "
                "VALUES (?, ?, ?, ?, 'running', '{}', ?)",
                (wdr._ledger_tenant(), "run-cancel", nid, "fp", time.time()),
            )
        conn.commit()
    wdr._persist_node_states_cancelled_sync(db, "run-cancel")
    with wdr._connect(db) as conn:
        states = [r[0] for r in conn.execute(
            "SELECT status FROM workflow_node_states WHERE run_id = 'run-cancel' ORDER BY node_id"
        ).fetchall()]
    assert states == ["cancelled", "cancelled"]


# ---------------------------------------------------------------------------
# V01/V02 — Hierarchie-SSOT konsistent
# ---------------------------------------------------------------------------
def test_v01_apex_and_lead_tiers_match_ssot():
    from archon.core.delegation import _apex_ids, _check_delegation_permission

    org = json.loads((ROOT / "config" / "org_hierarchy.json").read_text(encoding="utf-8"))
    tiers = {n["id"]: n["tier"] for n in org["nodes"]}
    # Ausgeliefert ist nur default auf Stufe 1, der CEO ist LEAD (Stufe 2). Der Nutzer
    # darf den CEO auf Stufe 1 setzen (Entscheidung vom 23.12.2026), sonst niemanden.
    ceo_apex = tiers["executive_decision_architect"] == 1
    assert ceo_apex or tiers["executive_decision_architect"] == 2
    assert tiers["default"] == 1
    assert sum(1 for v in tiers.values() if v == 1) == 1 + ceo_apex
    # UWE steht nicht im ausgelieferten Organigramm, kann lokal aber eingetragen sein.
    uwe = tiers.pop("usecase_workflow_architect", None)
    assert uwe in (None, 2, 3)
    assert sum(1 for v in tiers.values() if v == 2) == 7 - ceo_apex
    assert sum(1 for v in tiers.values() if v == 3) == 64
    assert sum(1 for v in tiers.values() if v in (1, 2, 3)) == len(org["nodes"]) - (uwe is not None)
    assert tiers["scientific_literature_synthesizer"] == 2
    assert tiers["telegram_bot"] == 3  # Transport, keine Delegationsrechte
    apex = _apex_ids()
    assert apex == {"default"} | ({"executive_decision_architect"} if ceo_apex else set())
    allowed, reason = _check_delegation_permission("default", "senior_fullstack_engineer")
    assert allowed is True and reason == "APEX"
    allowed, reason = _check_delegation_permission("executive_decision_architect", "red_team_challenger")
    assert allowed is True and reason == ("APEX" if ceo_apex else "LEAD->Team")
    allowed, reason = _check_delegation_permission("executive_decision_architect", "senior_fullstack_engineer")
    assert allowed is ceo_apex and (ceo_apex or reason.startswith("LEAD "))
    allowed, _ = _check_delegation_permission("commercial_jurist_contracts", "senior_fullstack_engineer")
    assert allowed is False
    allowed, _ = _check_delegation_permission("telegram_bot", "default")
    assert allowed is False


def test_v01_canonical_chain_is_ssot():
    """M4/M9: default -> executive_decision_architect -> telegram_bot (kein Tier-1 unter Tier-3)."""
    org = json.loads((ROOT / "config" / "org_hierarchy.json").read_text(encoding="utf-8"))
    edges = {(link["from"], link["to"]) for link in org["links"]}
    nodes = {n["id"]: n for n in org["nodes"]}
    assert ("default", "executive_decision_architect") in edges
    assert ("executive_decision_architect", "telegram_bot") in edges
    assert ("default", "telegram_bot") not in edges  # keine Abkuerzung ueber Tier 3
    assert nodes["default"]["supervisor_id"] == "executive_decision_architect"
    # M9: CEO ist die APEX-Wurzel — kein Supervisor zurueck auf `default`.
    assert not str(nodes["executive_decision_architect"].get("supervisor_id") or "").strip()
    assert any(a == "executive_decision_architect" for a, _ in edges)  # CEO -> Teams


def test_v02_default_hierarchy_uses_ssot_tiers():
    src = (ROOT / "archon" / "routers" / "operations_org.py").read_text(encoding="utf-8")
    fn = src[src.index("def _generate_default_hierarchy"):src.index("class OrgHierarchySaveRequest")]
    assert "tier=1" not in fn
    assert "_ssot_hierarchy_tier" in fn


# ---------------------------------------------------------------------------
# B8 — Soul-Pin hasht den injizierten Prompt, nicht souls/<id>/SOUL.md
# ---------------------------------------------------------------------------
def test_b8_soul_pin_hash_uses_profile_prompt():
    import hashlib

    from archon.core.delegation import _canonical_soul_sha256_for_dispatch

    data = json.loads((ROOT / "agent_profiles.json").read_text(encoding="utf-8"))
    profiles = data if isinstance(data, list) else list(data.values())
    prof = next((p for p in profiles if isinstance(p, dict) and (p.get("prompt") or p.get("system_prompt"))
                 and str(p.get("id") or "")), None)
    assert prof is not None
    prompt = prof.get("prompt") or prof.get("system_prompt")
    normalized = str(prompt).replace("\r\n", "\n").replace("\r", "\n").strip()
    expected = hashlib.sha256(normalized.encode("utf-8")).hexdigest()
    assert _canonical_soul_sha256_for_dispatch(str(prof["id"])) == expected


def test_b8_soul_pin_fails_closed_on_empty_prompt(monkeypatch):
    from archon.core.delegation import _canonical_soul_sha256_for_dispatch

    assert _canonical_soul_sha256_for_dispatch("__unbekannt_b8__") == ""
    assert _canonical_soul_sha256_for_dispatch("") == ""


# ---------------------------------------------------------------------------
# B6 — Decision-Produzenten muessen created_by setzen
# ---------------------------------------------------------------------------
def test_b6_delegation_register_decision_sets_created_by(monkeypatch):
    import archon.core.delegation as d

    captured = {}

    def _fake(*args, **kwargs):
        captured["args"] = args
        captured["kwargs"] = kwargs
        return {"ok": True}

    monkeypatch.setitem(d._DEPS, "register_decision", _fake)
    d._register_decision("task-b6", "delegation_review", "titel", "kurz", "ref", None, "", None, None)
    assert captured["kwargs"]["created_by"] == "service:delegation-review"
    assert captured["args"][0] == "task-b6"


def test_b6_synthesis_decision_sets_created_by():
    src = (ROOT / "archon" / "core" / "orchestration.py").read_text(encoding="utf-8")
    block = src[src.index("if create_decision:"):src.index("except Exception as _de:", src.index("if create_decision:"))]
    assert "created_by=" in block
    assert "service:orchestrator-fan-in" in block


# ---------------------------------------------------------------------------
# V06 — Synthese-Recovery: Helper-Default und Supervisor-Loop beide 30 s (Soll 13.6 / MASTER M1)
# ---------------------------------------------------------------------------
def test_v06_synthesis_recovery_uses_supervisor_ttl_of_30s():
    import archon.core.orchestration as orch

    # Der Helper behaelt seinen defensiven Default; der produktive Aufrufer
    # setzt jetzt ebenfalls 30 s (frueher 900 s = 30x Soll).
    assert orch.recover_stale_synthesis.__kwdefaults__["ttl_seconds"] == 30
    calls = []
    tasks = [{
        "id": "p-stale", "status": "in_progress", "synthesis_started": True,
        "synthesis_started_at": (time.time() - 31).__repr__(),
    }]
    # ISO-String statt float
    import datetime
    tasks[0]["synthesis_started_at"] = (
        datetime.datetime.now() - datetime.timedelta(seconds=31)
    ).isoformat()
    def load():
        return {"tasks": json.loads(json.dumps(tasks))}
    def update(mutator):
        fresh = load()
        mutator(fresh)
        tasks[:] = fresh["tasks"]
    orch.recover_stale_synthesis(load, update, restart=lambda pid: calls.append(pid))
    assert calls == ["p-stale"]

    # Quelle: archon/services/background_loops.py (Supervisor-Loop, test_w0_blockers)
    loop_src = (ROOT / "archon" / "services" / "background_loops.py").read_text(encoding="utf-8")
    # Der Loop uebergibt die Funktion als Argument an asyncio.to_thread;
    # deshalb nach call-args statt nach node.func suchen.
    ttl_values = [
        kw.value.value
        for node in ast.walk(ast.parse(loop_src))
        if isinstance(node, ast.Call)
        and any(getattr(arg, "id", None) == "recover_stale_synthesis" for arg in node.args)
        for kw in node.keywords
        if kw.arg == "ttl_seconds" and isinstance(kw.value, ast.Constant)
    ]
    assert ttl_values == [30], f"Supervisor-TTL: {ttl_values} (Quelle: background_loops.py)"


# ---------------------------------------------------------------------------
# H02 — Self-Korrektur bricht bei blocked/error sofort ab
# ---------------------------------------------------------------------------
def test_h02_hard_block_is_not_retried_or_dlqed(tmp_path, monkeypatch):
    import backend.workflow_dag_runner as wdr

    calls = []
    async def executor(node, upstream):
        calls.append(node["id"])
        return {"status": "error", "error": "TRAJECTORY_TOKEN_CAP", "needs_human": True,
                "block_kind": "node_budget"}
    dlq = []
    monkeypatch.setattr(wdr, "_enqueue_dag_node_dlq", lambda *a: dlq.append(a))
    node = {"id": "n-block", "max_retries": 2, "timeout_sec": 5}
    out = asyncio.run(wdr._exec_with_retry_and_timeout(executor, node, {}))
    assert len(calls) == 1, "harte Blockade darf nicht retryt werden"
    assert dlq == []
    assert out["needs_human"] is True


# ---------------------------------------------------------------------------
# M01/M02/M03/M04 — weitere Trajectory-/Budget-Befunde
# ---------------------------------------------------------------------------
def test_m01_explicit_complexity_weight_is_clamped(tmp_path):
    from backend.role_budget_engine import allocate_task_budget_to_subagents

    db = str(tmp_path / "m01.db")
    plan = allocate_task_budget_to_subagents(
        "parent-m01", 100000,
        [{"id": "s1", "agent_id": "a", "complexity_weight": 1000}],
        db_path=db,
    )
    assert plan["allocations"][0]["complexity_weight"] == 2.0


def test_m02_invalid_replan_does_not_consume_slot(tmp_path, monkeypatch):
    import backend.trajectory_budget as tb
    import backend.workflow_dag_runner as wdr

    tdb, wdb = str(tmp_path / "t.db"), str(tmp_path / "w.db")
    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: tdb)
    monkeypatch.setattr(wdr, "validate_dag_def", lambda *a, **kw: {"valid": False, "errors": ["bad"], "node_count": 0})
    _seed_run(wdb, "run-m02", _valid_dag("root-m02"))
    res = wdr.request_dag_replan("run-m02", _valid_dag("root-m02"), "invalid", db_path=wdb)
    assert res["reason"] == "invalid_plan"
    with tb._connect(tdb) as conn:
        assert conn.execute("SELECT replans_used FROM trajectory_budgets").fetchone()[0] == 0


def test_m03_kanban_meta_max_hops_matches_ssot():
    from backend.trajectory_budget import MAX_DELEGATION_DEPTH

    meta = json.loads((ROOT / "config" / "kanban_meta.example.json").read_text(encoding="utf-8"))
    assert meta["budget_caps"]["max_hops"] == MAX_DELEGATION_DEPTH == 3


def test_m04_total_steps_capped_by_max_hops(tmp_path):
    from backend.trajectory_budget import ensure_trajectory, reserve_hop, stable_trajectory_id

    db = str(tmp_path / "m04.db")
    tid = stable_trajectory_id("root-m04")
    ensure_trajectory(tid, "root-m04", max_hops=3, db_path=db)
    results = [reserve_hop(tid, "a", f"tool:t{i}", db_path=db)["allowed"] for i in range(3)]
    fourth = reserve_hop(tid, "a", "tool:t4", db_path=db)
    assert results == [True, True, True]
    assert fourth["allowed"] is False
