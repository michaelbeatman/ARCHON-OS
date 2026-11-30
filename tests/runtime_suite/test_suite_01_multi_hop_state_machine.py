"""Deep-Runtime-Suite, Agent 01 — Multi-Hop, State-Machine, Trace-Propagation.

Isolation: alle DBs/Envelopes in tmp_path; conftest.py leitet APP_DATA_DIR vor
dem App-Import in ein Temp-Verzeichnis um. Kein Docker, kein Netz, kein Git,
kein Zugriff auf Produktiv-State. Produktivmodule werden nur gelesen/gerufen.
"""

from __future__ import annotations

import json
import sqlite3
import time
from typing import Any

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from archon.core import delegation as delegation_core
from archon.core import delegation_context as dc
from backend import audit_log as audit_mod
from backend import durable_execution_kernel as dek
from backend import handoff_desk as hd
from backend import operations_kanban_crud as okc
from backend import otel_tracer as otel_mod
from backend import trace_context as tc

TRACE_A = "a" * 32
TRACE_B = "b" * 32
SPAN_ROOT = "1" * 16
TOKEN = "test-fencing-token"


@pytest.fixture(autouse=True)
def _isolated_delegation_hmac(monkeypatch: pytest.MonkeyPatch) -> None:
    """Delegations-HMAC nur fuer diesen Testlauf; nie Produktiv-ENV antasten."""
    monkeypatch.setenv("ARCHON_DELEGATION_HMAC_KEY", "test-only-" + "b" * 64)


@pytest.fixture(autouse=True)
def _isolated_otel_tracer(tmp_path: Any, monkeypatch: pytest.MonkeyPatch):
    """Hop-Spans in tmp_path; der Default-Tracer zeigt sonst auf ~/.hermes.

    backend/otel_tracer.py:40 loest DB_PATH via db_paths.resolve_db(); diese
    SSOT bevorzugt bei vorhandener Legacy-DB ~/.hermes/agentic_memory.db auch
    unter ARCHON_TEST_DB_ISOLATION=1. _record_child_hop() wuerde sonst beim
    reinen child_span()-Test in den Produktiv-State schreiben.
    """
    tracer = otel_mod.OpenTelemetryTracer(db_path=str(tmp_path / "otel_traces.db"))
    monkeypatch.setattr(otel_mod, "tracer", tracer, raising=False)
    return tracer


# ---------------------------------------------------------------------------
# Gemeinsame Helfer
# ---------------------------------------------------------------------------

def _seed_run(db_path: str, run_id: str, state: str, token: str = TOKEN) -> None:
    """Direktes Seed einer isolierten Durable-DB (kein Produktivpfad)."""
    now = time.time()
    with sqlite3.connect(db_path) as conn:
        conn.execute(
            "INSERT INTO durable_executions "
            "(run_id, state, fencing_token, claim_expires, dag_fingerprint, "
            " checkpoint_step, state_json, created_at, updated_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (run_id, state, token, now + 300, "fp", 0, "{}", now, now),
        )
        conn.commit()


def _state(kernel: dek.DurableExecutionKernel, run_id: str) -> str:
    row = kernel.get_state(run_id)
    assert row is not None
    return str(row["state"])


class _FakeKanbanDeps:
    """Minimale, vollstaendig isolierte Kanban-Dep fuer den Statusguard."""

    valid_kanban_statuses = {
        "backlog", "todo", "in_progress", "review", "done", "blocked", "archived", "failed"
    }

    def __init__(self, db_path: str, meta: dict[str, Any] | None = None):
        self.db_path = db_path
        self.meta = meta or {}
        with sqlite3.connect(self.db_path) as conn:
            conn.execute(
                "CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT, assignee TEXT, "
                "status TEXT, started_at TEXT, completed_at TEXT, result TEXT)"
            )
            conn.execute(
                "CREATE TABLE task_events (task_id TEXT, kind TEXT, payload TEXT, created_at TEXT)"
            )
            conn.commit()

    def seed_task(self, task_id: str, status: str) -> None:
        with sqlite3.connect(self.db_path) as conn:
            conn.execute(
                "INSERT INTO tasks (id, title, assignee, status, started_at, completed_at, result) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                (task_id, "Testauftrag", "test-agent", status, None, None, None),
            )
            conn.commit()

    def get_kanban_connection(self, maintenance: bool = False) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, timeout=5.0)
        conn.row_factory = sqlite3.Row
        return conn

    def load_kanban_meta(self) -> dict[str, Any]:
        return json.loads(json.dumps(self.meta))

    def current_quality_review(self, task_id: str) -> dict[str, Any]:
        return {}

    def task_created_by(self, task_id: str) -> str:
        return "test-actor"

    def require_four_eyes_override(self, **kwargs: Any) -> dict[str, Any]:
        raise AssertionError("Vier-Augen-Override darf im Negativfall nicht laufen")

    def sync_to_memory_bridge(self, *args: Any, **kwargs: Any) -> None:
        return None

    def execute_kanban_task_async(self, task_id: str):
        raise AssertionError("Subagent darf im Negativfall nicht gestartet werden")


def _install_deps(monkeypatch: pytest.MonkeyPatch, deps: _FakeKanbanDeps) -> None:
    monkeypatch.setattr(okc, "_DEPS_PROVIDER", lambda: deps, raising=False)


def _payload(hop: int, agents: list[str], root_tid: str, span: str) -> dict[str, Any]:
    return {
        "ziel_agent": agents[hop + 1],
        "auftrag": f"Hop {hop}: Auftrag an {agents[hop + 1]}",
        "task_id": "T-DEEP-01",
        "root_ticket_id": "T-DEEP-01",
        "session_id": "session-deep-01",
        "delegation_chain": list(agents[: hop + 1]),
        "hops_used": hop,
        "trace_id": root_tid,
        "span_id": span,
        "traceparent": tc.format_traceparent(root_tid, span, True),
    }


# ===========================================================================
# Szenario 1 — Multi-Hop-Delegation (Orchestrator → Specialist A → Specialist B → Finalizer)
# ===========================================================================

def test_multihop_three_hops_schema_signature_and_handoff(
    tmp_path: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Drei verkaettete Hops; an jeder Kante Schema + HMAC + Envelope validiert."""
    agents = ["orchestrator", "specialist_a", "specialist_b", "finalizer"]
    desk = hd.HandoffDesk(str(tmp_path / "handoffs.db"))
    monkeypatch.setattr(hd, "handoff_desk", desk, raising=False)
    monkeypatch.setattr(delegation_core, "handoff_desk", desk, raising=False)

    root_tid, root_sid = tc.start_trace()
    assert len(root_tid) == 32 and len(root_sid) == 16

    previous_signed: dict[str, Any] | None = None
    handoff_ids: list[str] = []
    with tc.use_trace_context(
        trace_id=root_tid,
        span_id=root_sid,
        traceparent=tc.format_traceparent(root_tid, root_sid, True),
        sampled=True,
    ):
        for hop in range(3):
            if previous_signed is not None:
                # Kind verifiziert die signierte Kante des Parents, BEVOR es
                # seinen eigenen, neuen Hop signiert (fail-closed).
                with tc.use_trace_context(
                    trace_id=previous_signed["trace_id"],
                    span_id=previous_signed["span_id"],
                    traceparent=previous_signed["traceparent"],
                    sampled=True,
                ):
                    received = dc.canonicalize_delegation_payload(
                        dict(previous_signed), task_id="T-DEEP-01",
                        session_id="session-deep-01", require_signature=True,
                    )
                assert received["payload_signature"] == previous_signed["payload_signature"]
            with tc.child_span() as (active_tid, active_sid, parent_sid):
                assert active_tid == root_tid
                assert parent_sid is not None
                raw = _payload(hop, agents, root_tid, active_sid)
                signed = dc.canonicalize_delegation_payload(
                    raw, task_id="T-DEEP-01", session_id="session-deep-01",
                    require_signature=False,
                )
                assert signed["ziel_agent"] == agents[hop + 1]
                assert signed["trace_id"] == root_tid
                assert signed["span_id"] == active_sid
                assert dc._core().verify_delegation_payload(signed) is True
                # Kind validiert die signierte Kante des Parents erneut (strict).
                revalidated = dc.canonicalize_delegation_payload(
                    dict(signed), task_id="T-DEEP-01", session_id="session-deep-01",
                    require_signature=True,
                )
                assert revalidated["payload_signature"] == signed["payload_signature"]
                assert revalidated["span_id"] == active_sid
                previous_signed = signed

                envelope = desk.create_handoff(
                    task_id="T-DEEP-01",
                    from_agent=agents[hop],
                    to_agent=agents[hop + 1],
                    deliverables={
                        "result": f"Ergebnis {hop}", "status": "ok",
                        "accepted_criteria": signed["auftrag"],
                    },
                    acceptance_criteria=signed["auftrag"],
                    trace_id=root_tid,
                    session_id="session-deep-01",
                    phase="dispatched",
                )
                assert envelope["phase"] == "dispatched"
                assert envelope["trace_id"] == root_tid
                assert envelope["to_agent"] == agents[hop + 1]
                assert desk.verify_payload_hash(envelope["handoff_id"]) is True
                # Ein signierter dispatched-Auftrag darf NIEMALS als Ergebnis quittiert werden.
                premature = desk.accept_handoff(envelope["handoff_id"], agents[hop + 1])
                assert premature["status"] == "error"
                assert "dispatched" in premature["message"]

                result_envelope = desk.create_handoff(
                    task_id="T-DEEP-01",
                    from_agent=agents[hop + 1],
                    to_agent=agents[hop],
                    deliverables={"result": f"Ergebnis {hop}", "status": "done"},
                    acceptance_criteria=signed["auftrag"],
                    trace_id=root_tid,
                    session_id="session-deep-01",
                    phase="result",
                )
                assert desk.verify_payload_hash(result_envelope["handoff_id"]) is True
                accepted = desk.accept_handoff(result_envelope["handoff_id"], agents[hop])
                assert accepted["status"] == "accepted"
                assert accepted["trace_id"] == root_tid
                assert accepted["receiving_agent"] == agents[hop]
                handoff_ids.append(envelope["handoff_id"])
                handoff_ids.append(result_envelope["handoff_id"])

    assert previous_signed is not None
    assert len(set(handoff_ids)) == 6
    rows = []
    with sqlite3.connect(str(tmp_path / "handoffs.db")) as conn:
        rows = conn.execute(
            "SELECT from_agent, to_agent, trace_id, payload_hash FROM agent_handoffs ORDER BY rowid"
        ).fetchall()
    assert len(rows) == 6
    assert [(r[0], r[1]) for r in rows[::2]] == [
        (agents[0], agents[1]), (agents[1], agents[2]), (agents[2], agents[3])
    ]
    assert {r[2] for r in rows} == {root_tid}
    assert len({r[3] for r in rows}) == 6  # jede Kante separat signiert


def test_multihop_schema_rejects_shadow_fields_control_chars_and_tampering() -> None:
    """extra=forbid, Steuerzeichen-Schutz und Signaturfail-closed an der Kante."""
    base = {
        "ziel_agent": "specialist_a", "auftrag": "Auftrag",
        "trace_id": TRACE_A, "span_id": SPAN_ROOT,
    }
    with pytest.raises(ValidationError):
        delegation_core.HandoffDelegationPayload.model_validate({**base, "schattenfeld": 1})
    with pytest.raises(ValidationError):
        delegation_core.HandoffDelegationPayload.model_validate({**base, "auftrag": "böse\x00"})
    with pytest.raises(ValueError, match="Pflichtfeld"):
        dc.canonicalize_delegation_payload(
            {"auftrag": "nur Auftrag", "trace_id": TRACE_A},
            task_id="T-DEEP-02", session_id="s2",
        )

    signed = dc.canonicalize_delegation_payload(
        {**base, "task_id": "T-DEEP-02"}, task_id="T-DEEP-02", session_id="s2"
    )
    assert signed["payload_signature"].startswith("hmac-") or bool(signed["payload_signature"])
    tampered = dict(signed)
    tampered["auftrag"] = "manipuliert"
    assert dc._core().verify_delegation_payload(tampered) is False
    with pytest.raises(ValueError, match="Signatur"):
        dc.canonicalize_delegation_payload(
            tampered, task_id="T-DEEP-02", session_id="s2", require_signature=True
        )
    # Unbekannte Keys werden dokumentiert, nicht still verworfen.
    with_unknown = dc.canonicalize_delegation_payload(
        {**base, "task_id": "T-DEEP-02", "voellig_neu": "beleg"},
        task_id="T-DEEP-02", session_id="s2",
    )
    assert with_unknown["extensions"]["voellig_neu"] == "beleg"

    with pytest.raises(ValidationError):
        hd.HandoffEnvelope.model_validate({
            "task_id": "T", "from_agent": "a", "to_agent": "b",
            "deliverables": {}, "acceptance_criteria": "x",
            "message_id": "m", "reply_to": "", "trace_id": TRACE_A,
            "session_id": "s", "shadow": True,
        })


def test_child_envelope_helper_uses_signed_payload_and_phase(
    tmp_path: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    """_create_child_handoff_envelope: phase=dispatched, keine synthetische Korrelation."""
    desk = hd.HandoffDesk(str(tmp_path / "child-handoffs.db"))
    monkeypatch.setattr(hd, "handoff_desk", desk, raising=False)
    signed = dc.canonicalize_delegation_payload(
        _payload(0, ["orchestrator", "specialist_a", "specialist_b", "finalizer"],
                 TRACE_A, SPAN_ROOT),
        task_id="T-DEEP-03", session_id="s3",
    )
    signed["correlation_id"] = f"trace:{TRACE_A}"
    result = delegation_core._create_child_handoff_envelope(
        task_id="T-DEEP-03", from_agent="orchestrator", to_agent="specialist_a",
        deliverables={"result": "ok", "status": "done"},
        acceptance_criteria="Schema gilt", trace_id=TRACE_A,
        session_id="s3", signed_payload=signed,
    )
    assert result["phase"] == "dispatched"
    assert result["correlation_id"] == ""
    assert result["trace_id"] == TRACE_A
    assert desk.verify_payload_hash(result["handoff_id"]) is True


# ===========================================================================
# Szenario 2 — State-Machine-Vollstaendigkeit
# ===========================================================================

_ALL_STATES = [
    dek.PENDING, dek.RUNNING, dek.PAUSED,
    dek.SUSPENDED, dek.COMPLETED, dek.FAILED, dek.CANCELLED,
]
_TRANSITION_CASES = [
    (src, dst) for src in _ALL_STATES for dst in _ALL_STATES
]


@pytest.mark.parametrize("src,dst", _TRANSITION_CASES)
def test_transition_matrix_all_allowed_and_forbidden(
    tmp_path: Any, src: str, dst: str
) -> None:
    """Jede der 49 Kanten gegen VALID_TRANSITIONS messen (erlaubt vs. verweigert)."""
    kernel = dek.DurableExecutionKernel(str(tmp_path / "durable.db"))
    run_id = f"run-{src.lower()}-{dst.lower()}"
    _seed_run(str(tmp_path / "durable.db"), run_id, src)
    allowed = dst in dek.VALID_TRANSITIONS[src]
    if allowed:
        result = kernel.transition(run_id, dst, TOKEN, reason="matrix")
        assert result["from"] == src and result["to"] == dst
        assert _state(kernel, run_id) == dst
        assert kernel.command_log(run_id)[-1]["payload"]["to"] == dst
    else:
        with pytest.raises(dek.InvalidTransitionError):
            kernel.transition(run_id, dst, TOKEN, reason="matrix")
        assert _state(kernel, run_id) == src  # keinpartialer Schreibzugriff
        assert kernel.command_log(run_id) == []  # kein Command-Log-Muell


@pytest.mark.parametrize("terminal", [dek.COMPLETED, dek.FAILED, dek.CANCELLED])
def test_terminal_states_never_go_back_to_running(tmp_path: Any, terminal: str) -> None:
    """FAILED/COMPLETED/CANCELLED → RUNNING ist hart verboten (auch nach Re-Claim)."""
    db = str(tmp_path / "durable.db")
    kernel = dek.DurableExecutionKernel(db)
    run_id = f"run-{terminal.lower()}"
    _seed_run(db, run_id, terminal)
    with pytest.raises(dek.InvalidTransitionError):
        kernel.transition(run_id, dek.RUNNING, TOKEN, reason="late-callback")
    assert _state(kernel, run_id) == terminal
    claim = kernel.claim(run_id, fencing_token=TOKEN)
    assert claim["claimed"] is False
    assert _state(kernel, run_id) == terminal  # fehlgeschlagener Claim aendert nichts
    assert kernel.command_log(run_id) == []


def test_stale_fencing_token_cannot_transition(tmp_path: Any) -> None:
    db = str(tmp_path / "durable.db")
    kernel = dek.DurableExecutionKernel(db)
    with pytest.raises(KeyError, match="nicht gefunden"):
        kernel.transition("does-not-exist", dek.RUNNING, TOKEN)
    claimed = kernel.claim("run-fence", ttl_seconds=60, fencing_token=TOKEN)
    assert claimed["claimed"] is True
    with pytest.raises(dek.StaleFencingTokenError):
        kernel.transition("run-fence", dek.COMPLETED, "stale-token")
    assert _state(kernel, "run-fence") == dek.RUNNING


def test_suspend_resume_honours_checkpoint_and_state(tmp_path: Any) -> None:
    db = str(tmp_path / "durable.db")
    kernel = dek.DurableExecutionKernel(db)
    kernel.claim("run-suspend", fencing_token=TOKEN)
    kernel.checkpoint("run-suspend", 3, {"step": "a"}, TOKEN)
    suspended = kernel.suspend("run-suspend", TOKEN, 3, {"step": "a"})
    assert suspended["to"] == dek.SUSPENDED
    resumed = kernel.resume_suspended("run-suspend", TOKEN)
    assert resumed["status"] == "resumed"
    assert resumed["resume_from_step"] == 4
    assert _state(kernel, "run-suspend") == dek.RUNNING
    for forbidden in (dek.COMPLETED, dek.FAILED):
        _seed_run(db, f"resume-{forbidden.lower()}", forbidden)
        with pytest.raises(dek.InvalidTransitionError):
            kernel.resume_suspended(f"resume-{forbidden.lower()}", TOKEN)


@pytest.mark.parametrize(
    "old_status", ["done", "failed", "archived", "cancelled"]
)
@pytest.mark.parametrize("new_status", ["in_progress", "review", "done", "blocked"])
def test_kanban_terminal_guard_blocks_late_callbacks(
    tmp_path: Any, monkeypatch: pytest.MonkeyPatch, old_status: str, new_status: str
) -> None:
    """Terminaler Kanban-Status darf nicht nachtraeglich in Arbeitsstatus zurueck."""
    deps = _FakeKanbanDeps(str(tmp_path / "kanban.db"))
    _install_deps(monkeypatch, deps)
    deps.seed_task("t-terminal", old_status)
    with pytest.raises(HTTPException) as exc:
        okc._update_task_status_db("t-terminal", new_status, None, False, actor="late-agent")
    assert exc.value.status_code == 409
    with sqlite3.connect(deps.db_path) as conn:
        assert conn.execute(
            "SELECT status FROM tasks WHERE id = ?", ("t-terminal",)
        ).fetchone()[0] == old_status


def test_kanban_reopen_via_todo_is_legal_and_clears_timestamps(
    tmp_path: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    """R24-Reopen: done → todo → in_progress ist der dokumentierte Legalpfad."""
    deps = _FakeKanbanDeps(str(tmp_path / "kanban.db"))
    _install_deps(monkeypatch, deps)
    deps.seed_task("t-reopen", "done")
    with sqlite3.connect(deps.db_path) as conn:
        conn.execute(
            "UPDATE tasks SET started_at=?, completed_at=? WHERE id=?",
            ("2026-01-01T00:00:00", "2026-01-02T00:00:00", "t-reopen"),
        )
        conn.commit()
    okc._update_task_status_db("t-reopen", "todo", None, False, actor="owner")
    with sqlite3.connect(deps.db_path) as conn:
        row = conn.execute(
            "SELECT status, started_at, completed_at FROM tasks WHERE id=?", ("t-reopen",)
        ).fetchone()
    assert row[0] == "todo" and row[1] is None and row[2] is None
    okc._update_task_status_db("t-reopen", "in_progress", None, False, actor="owner")
    with sqlite3.connect(deps.db_path) as conn:
        row = conn.execute(
            "SELECT status, started_at FROM tasks WHERE id=?", ("t-reopen",)
        ).fetchone()
        kinds = [r[0] for r in conn.execute(
            "SELECT kind FROM task_events WHERE task_id=? ORDER BY created_at", ("t-reopen",)
        )]
    assert row[0] == "in_progress" and row[1]
    assert kinds == ["status_changed", "status_changed"]


# ===========================================================================
# Szenario 3 — Trace-Propagation (trace_id konstant, span_id hierarchisch)
# ===========================================================================

def test_three_hop_span_hierarchy_keeps_trace_id(
    tmp_path: Any, _isolated_otel_tracer: Any
) -> None:
    """Drei Child-Hops: gleiche trace_id, neue span_id, echte Parent-Kette."""
    root_tid, root_sid = tc.start_trace()
    seen: list[tuple[str, str, str | None]] = []
    with tc.child_span() as hop1:
        with tc.child_span() as hop2:
            with tc.child_span() as hop3:
                seen = [hop1, hop2, hop3]
    parents = [root_sid, seen[0][1], seen[1][1]]
    for (tid, sid, parent), expected_parent in zip(seen, parents):
        assert tid == root_tid
        assert parent == expected_parent
        assert sid != parent
        assert len(sid) == 16
        assert tc.parse_traceparent(tc.format_traceparent(tid, sid, True)) == (root_tid, sid)
    assert len({sid for _, sid, _ in seen}) == 3
    assert tc.current_trace_id() == root_tid
    assert tc.current_span_id() == root_sid  # ContextVars deterministisch zurueckgesetzt

    # Hop-Persistenz ebenfalls NUR in der isolierten Tracer-DB belegen.
    with sqlite3.connect(str(tmp_path / "otel_traces.db")) as conn:
        hops = conn.execute(
            "SELECT span_id, parent_span_id FROM otel_spans "
            "WHERE trace_id = ? AND span_type = 'hop' ORDER BY rowid",
            (root_tid,),
        ).fetchall()
    # Hop-Persistenz erfolgt beim Context-Exit (LIFO) — daher als Mengen pruefen.
    assert {h[0] for h in hops} == {sid for _, sid, _ in seen}
    assert {h[1] for h in hops} == {root_sid, seen[0][1], seen[1][1]}


def test_audit_trace_helpers_read_nested_context_and_reject_foreign_trace() -> None:
    """Audit-Helfer uebernehmen nur passende IDs, erfinden nie einen Root."""
    payload = {
        "event": {
            "trace_context": {
                "traceparent": tc.format_traceparent(TRACE_A, SPAN_ROOT, True),
            }
        }
    }
    assert audit_mod._trace_id_from_event_context(payload) == TRACE_A
    assert audit_mod._span_id_from_event_context(payload, TRACE_A) == SPAN_ROOT
    direct = {"trace_id": TRACE_A, "span_id": SPAN_ROOT}
    assert audit_mod._trace_id_from_event_context(direct) == TRACE_A
    assert audit_mod._span_id_from_event_context(direct, TRACE_A) == SPAN_ROOT
    # Fremder traceparent darf keine Schein-Kante in diesen Trace erzeugen.
    foreign = {"traceparent": tc.format_traceparent(TRACE_B, "f" * 16, True)}
    assert audit_mod._span_id_from_event_context(foreign, TRACE_A) == ""
    assert audit_mod._trace_id_from_event_context({}) == ""
    assert audit_mod._span_id_from_event_context({}, TRACE_A) == ""
    # Rekursionstiefe ist begrenzt (kein endloser Kontext-Scan).
    deep: dict[str, Any] = {"trace_id": TRACE_A}
    for _ in range(5):
        deep = {"context": deep}
    assert audit_mod._trace_id_from_event_context(deep) == ""


def test_delegation_context_prefers_server_trace_over_client_payload(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Aktiver Server-Kontext gewinnt; ohne Kontext nur validierte Upstream-IDs."""
    with tc.use_trace_context(
        trace_id=TRACE_A, span_id=SPAN_ROOT,
        traceparent=tc.format_traceparent(TRACE_A, SPAN_ROOT, True),
        sampled=True,
    ):
        active = dc._server_delegation_trace_context({
            "trace_id": TRACE_B, "span_id": "f" * 16,
            "traceparent": tc.format_traceparent(TRACE_B, "f" * 16, True),
        })
    assert active["trace_id"] == TRACE_A
    assert active["span_id"] == SPAN_ROOT
    assert tc.parse_traceparent(active["traceparent"]) == (TRACE_A, SPAN_ROOT)

    monkeypatch.setattr(tc, "current_trace_id", lambda: "")
    monkeypatch.setattr(tc, "current_span_id", lambda: "")
    fallback = dc._server_delegation_trace_context({
        "trace_id": TRACE_B, "span_id": "e" * 16,
        "traceparent": tc.format_traceparent(TRACE_B, "e" * 16, True),
    })
    assert fallback["trace_id"] == TRACE_B
    assert fallback["span_id"] == "e" * 16


def test_zero_id_traceparent_must_not_become_a_signed_root(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Zero-IDs duerfen nie als Root uebernommen werden (W3C, fail-closed)."""
    monkeypatch.setattr(tc, "current_trace_id", lambda: "")
    monkeypatch.setattr(tc, "current_span_id", lambda: "")
    zero_tid, zero_sid = "0" * 32, "0" * 16
    forged = dc._server_delegation_trace_context({
        "trace_id": zero_tid,
        "span_id": zero_sid,
        "traceparent": tc.format_traceparent(zero_tid, zero_sid, True),
    })
    assert forged["trace_id"] == ""
    assert forged["span_id"] == ""
    assert forged["traceparent"] == ""
    signed = dc.canonicalize_delegation_payload(
        {
            "ziel_agent": "specialist_a", "auftrag": "Bug-Repro",
            "trace_id": zero_tid, "span_id": zero_sid,
            "traceparent": tc.format_traceparent(zero_tid, zero_sid, True),
        },
        task_id="T-ZERO", session_id="s-zero",
    )
    assert signed["trace_id"] == ""


def test_audit_chain_records_trace_on_isolated_db(tmp_path: Any) -> None:
    """Trace-ID landet in der isolierten Audit-Kette (kein Produktiv-GoBD)."""
    log = audit_mod.ChainedAuditLog(db_path=str(tmp_path / "audit.db"))
    payload = {"trace_id": TRACE_A, "span_id": SPAN_ROOT, "event": "delegation.hop"}
    assert audit_mod._trace_id_from_event_context(payload) == TRACE_A
    result = log.record_event(
        category="delegation",
        action="hop",
        agent_id="agent-01",
        payload=payload,
        trace_id=audit_mod._trace_id_from_event_context(payload),
        span_id=audit_mod._span_id_from_event_context(payload, TRACE_A),
    )
    assert result.get("trace_id") in (TRACE_A, None)  # API liefert ID oder nur Hash
    entries = log.list_events(category="delegation")["entries"]
    assert len(entries) == 1
    assert str(entries[0].get("trace_id") or "") == TRACE_A
    assert log.verify_integrity().get("valid", True) is not False
