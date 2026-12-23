"""Welle F2b / Domäne 11 — Context-Drift-Negativtests (TDD rot → grün).

Quelle: audit_reports/domain_11.md (14 Befunde), 00_SOLL_SPEC.md §12,
MASTER_PLAN.md §5.3. Jeder Test hier liegt im exklusiven Schreibbereich
dieser Welle. Vor dem Patch MÜSSEN diese Tests rot sein.

Tabu-Befunde (operations_execution.py, agent_router.py, delegation.py,
static/js, mesh.py, operations_prompts.py) liegen in
``test_f2b_domain11_other_agent_handoff.py`` und bleiben dort bewusst rot.
"""

from __future__ import annotations

import asyncio
import contextlib
import hashlib
import itertools
import re
import sqlite3
from pathlib import Path
from typing import Any

import pytest
from quelltext import bereich_text

ROOT = Path(__file__).resolve().parents[1]


def _src(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8", errors="replace")


# ---------------------------------------------------------------------------
# D11-01 (HIGH): Platzhalter-Handoff darf nie akzeptiert werden
# ---------------------------------------------------------------------------

@pytest.fixture()
def handoff_desk(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    from backend import handoff_desk as hd

    monkeypatch.setenv("ARCHON_HANDOFF_HMAC_KEY", "f2b-test-only-" + "b" * 48)
    return hd.HandoffDesk(db_path=str(tmp_path / "handoffs.db"))


def _create_placeholder(desk, *, result: str, status: str) -> str:
    """Envelope in der Form, wie sie der Dispatch-Gate derzeit vorlegt."""
    auftrag = "Auftrag: bitte den Bericht X erzeugen"
    created = desk.create_handoff(
        task_id="T-F2B-01",
        from_agent="orchestrator",
        to_agent="coder",
        deliverables={"result": result or auftrag, "status": status},
        acceptance_criteria=auftrag,
        trace_id="trace-f2b-01",
        session_id="session-f2b-01",
    )
    return str(created["handoff_id"])


def test_placeholder_result_is_rejected_by_accept_handoff(handoff_desk) -> None:
    """Soll §12: Annahme validiert Ergebnis/Status statt Formalie."""
    hid = _create_placeholder(
        handoff_desk, result="Auftrag: bitte den Bericht X erzeugen", status="delegated"
    )
    answer = handoff_desk.accept_handoff(hid, "coder")
    assert answer.get("status") == "error", (
        "Platzhalter (result == auftrag, status == delegated) wurde akzeptiert"
    )


def test_placeholder_envelope_never_passes_dispatch_gate(handoff_desk) -> None:
    """Soll: Gate darf nicht selbst akzeptieren; allowed=False, kein LLM-Call."""
    from backend.handoff_desk import require_accepted_handoff

    hid = _create_placeholder(
        handoff_desk, result="Auftrag: bitte den Bericht X erzeugen", status="delegated"
    )
    gate = require_accepted_handoff("T-F2B-01", "coder", desk=handoff_desk)
    assert gate.get("allowed") is False, "Gate hat den Platzhalter freigegeben"
    assert "placeholder" in str(gate.get("reason") or ""), gate
    # Der Gate darf den Envelope nicht still in 'accepted' umschreiben.
    row = handoff_desk.get_handoff(hid) or {}
    assert row.get("status") != "accepted", "Gate hat selbst akzeptiert"


def test_genuine_accepted_handoff_still_passes_gate(handoff_desk) -> None:
    """Regressionsschutz: echte Annahme bleibt erlaubt."""
    from backend.handoff_desk import require_accepted_handoff

    created = handoff_desk.create_handoff(
        task_id="T-F2B-OK",
        from_agent="researcher",
        to_agent="coder",
        deliverables={"result": "Bericht X wurde geprüft und veröffentlicht", "status": "done"},
        acceptance_criteria="Bericht X existiert und ist geprüft",
        confidence=0.9,
    )
    hid = str(created["handoff_id"])
    assert handoff_desk.accept_handoff(hid, "coder").get("status") == "accepted"
    gate = require_accepted_handoff("T-F2B-OK", "coder", desk=handoff_desk)
    assert gate.get("allowed") is True, gate


# ---------------------------------------------------------------------------
# D11-08 (MED): Kürzungsmarker nennt die tatsächlich verworfenen Zeichen
# ---------------------------------------------------------------------------

def test_truncation_marker_reports_real_dropped_character_count() -> None:
    from backend.handoff_desk import mark_truncated

    raw = "A" * 1000 + "B" * 1000 + "C" * 200  # 2200 Zeichen
    limit = 2000
    result = mark_truncated(raw, limit, artifact="deliverables_json")
    match = re.search(r"… \[gekürzt: (\d+) Zeichen; vollständig in [^\]]+\] …", result)
    assert match, f"Kein Kürzungsmarker im Ergebnis: {result[:200]!r}"
    marker = match.group(0)
    actually_dropped = len(raw) - (len(result) - len(marker))
    assert int(match.group(1)) == actually_dropped, (
        f"Marker meldet {match.group(1)}, tatsächlich verworfen: {actually_dropped}"
    )


# ---------------------------------------------------------------------------
# D11-09 (MED): koerzierende Rohwerte duerfen HMAC nicht gültig lassen
# ---------------------------------------------------------------------------

def _sign_valid_envelope(desk, *, confidence: float, attachments: list[str]) -> str:
    created = desk.create_handoff(
        task_id="T-F2B-09",
        from_agent="a",
        to_agent="b",
        deliverables={"result": "Ergebnis vorhanden", "status": "done"},
        acceptance_criteria="Ergebnis vorhanden",
        confidence=confidence,
        attachments=attachments,
    )
    return str(created["handoff_id"])


def test_corrupted_confidence_breaks_payload_hash(handoff_desk) -> None:
    hid = _sign_valid_envelope(handoff_desk, confidence=1.0, attachments=[])
    assert handoff_desk.verify_payload_hash(hid) is True
    with handoff_desk._get_conn() as conn:
        conn.execute("UPDATE agent_handoffs SET confidence = 9.9 WHERE id = ?", (hid,))
        conn.commit()
    assert handoff_desk.verify_payload_hash(hid) is False, (
        "Out-of-range-confidence wurde still auf 1.0 koerziert — HMAC bleibt gültig"
    )


def test_corrupted_attachments_json_breaks_payload_hash(handoff_desk) -> None:
    hid = _sign_valid_envelope(handoff_desk, confidence=1.0, attachments=[])
    assert handoff_desk.verify_payload_hash(hid) is True
    with handoff_desk._get_conn() as conn:
        conn.execute("UPDATE agent_handoffs SET attachments_json = 'kein-json' WHERE id = ?", (hid,))
        conn.commit()
    assert handoff_desk.verify_payload_hash(hid) is False, (
        "Ungültiges attachments_json wurde still zu [] koerziert — HMAC bleibt gültig"
    )


# ---------------------------------------------------------------------------
# D11-14 (MED): Annahme-Response traegt gepruften Entscheidungskontext
# ---------------------------------------------------------------------------

def test_accept_response_carries_verified_decision_context(handoff_desk) -> None:
    created = handoff_desk.create_handoff(
        task_id="T-F2B-14",
        from_agent="a",
        to_agent="b",
        deliverables={"result": "Geprüftes Ergebnis X", "status": "done"},
        acceptance_criteria="Kriterium Y muss erfüllt sein",
        confidence=0.75,
        attachments=["docs/x.md"],
    )
    hid = str(created["handoff_id"])
    answer = handoff_desk.accept_handoff(hid, "b")
    assert answer.get("status") == "accepted"
    assert isinstance(answer.get("deliverables"), dict), answer
    assert answer["deliverables"].get("result") == "Geprüftes Ergebnis X"
    assert answer.get("acceptance_criteria") == "Kriterium Y muss erfüllt sein"
    assert answer.get("confidence") == 0.75


# ---------------------------------------------------------------------------
# D11-04 (MED): Compaction darf keine Entscheidung erfinden
# ---------------------------------------------------------------------------

def test_hard_fact_extraction_is_lossless_and_non_inventive() -> None:
    from backend.context_compactor import _extract_hard_facts

    messages = [
        {"role": "user", "content": "Zwischenstand\nENTSCHEIDUNG: Wir nutzen QX-7, siehe docs/qx7.md"},
        {"role": "assistant", "content": "Fehler: Timeout im Dispatcher\nFixed durch Retry mit Backoff"},
    ]
    facts = _extract_hard_facts(messages)
    assert any("ENTSCHEIDUNG: Wir nutzen QX-7" in d for d in facts["decisions"]), facts
    assert any("Fehler: Timeout" in e for e in facts["errors_and_fixes"]), facts
    assert "docs/qx7.md" in facts["file_paths"], facts
    assert all("Bisherige Schritte erfolgreich" not in d for d in facts["decisions"]), facts
    assert all("Allgemeine Aufgabenbearbeitung" not in g for g in facts["goals"]), facts


def test_no_invented_success_for_neutral_input() -> None:
    from backend.context_compactor import _extract_hard_facts

    facts = _extract_hard_facts([{"role": "user", "content": "XY-42 bitte prüfen"}])
    assert facts["decisions"] == [], facts
    assert facts["goals"] == ["XY-42 bitte prüfen"], facts


# ---------------------------------------------------------------------------
# D11-05 (MED): keep_recent Default 20 in allen drei Schichten
# ---------------------------------------------------------------------------

def test_keep_recent_default_is_twenty(monkeypatch: pytest.MonkeyPatch) -> None:
    from backend import autonomy_settings, context_compactor
    from archon.services import session_compaction

    assert context_compactor.DEFAULT_KEEP_RECENT_TURNS == 20
    assert autonomy_settings.DEFAULT_AUTONOMY_SETTINGS["context_compactor"]["keep_recent_turns"] == 20
    monkeypatch.setattr(autonomy_settings, "get_module_config", lambda _section: {})
    assert session_compaction._compactor_keep_recent() == 20


def test_compaction_keeps_twenty_recent_messages_byte_identical() -> None:
    """00_SOLL_SPEC.md §12: letzte keep_recent_turns bleiben Original."""
    from backend.context_compactor import ContextCompactor

    messages = [
        {"role": "user" if i % 2 == 0 else "assistant", "content": f"Turn-{i:02d} eindeutig"}
        for i in range(32)
    ]
    result = ContextCompactor().compact_messages(messages, force=True)
    assert result["compacted"] is True, result
    assert result["keep_recent_turns"] == 20
    assert result["messages"][-20:] == messages[-20:], (
        "Die 20 juengsten Turns sind nicht bytegleich erhalten"
    )


# ---------------------------------------------------------------------------
# D11-03 (HIGH): Registry/Canary bestimmt den tatsaechlich injizierten Prompt
# ---------------------------------------------------------------------------

class _RegistryStub:
    def __init__(self, prompt: str, version: int = 2) -> None:
        self.payload = {
            "prompt": prompt,
            "version": str(version),
            "version_num": version,
            "prompt_hash": hashlib.sha256(prompt.encode("utf-8")).hexdigest(),
            "model": None,
            "is_canary": True,
            "canary": True,
            "canary_percentage": 100,
            "agent_id": "agent-f2b",
        }
        self.calls: list[tuple[str, Any]] = []

    def get_effective_prompt(self, agent_id: str, task_id: Any = None) -> dict[str, Any]:
        self.calls.append((agent_id, task_id))
        return dict(self.payload)


def test_effective_prompt_replaces_leading_system_message() -> None:
    from backend import llm_kernel as lk

    helper = getattr(lk, "apply_effective_prompt", None)
    assert helper is not None, "llm_kernel.apply_effective_prompt fehlt (Registry nicht verdrahtet)"
    registry = _RegistryStub("CANARY-PROMPT-X7")
    out = helper(
        [{"role": "system", "content": "ALTES-PROFIL"}, {"role": "user", "content": "hallo"}],
        "agent-f2b",
        "task-f2b-03",
        registry=registry,
    )
    assert out[0]["role"] == "system"
    assert out[0]["content"] == "CANARY-PROMPT-X7"
    assert out[1]["content"] == "hallo"
    assert registry.calls == [("agent-f2b", "task-f2b-03")]


def test_stream_dispatch_sends_registry_prompt_and_matching_hash(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from backend import llm_kernel as lk
    from backend import prompt_registry as pr

    helper = getattr(lk, "apply_effective_prompt", None)
    assert helper is not None, "llm_kernel.apply_effective_prompt fehlt"

    registry = _RegistryStub("CANARY-PROMPT-STREAM")
    monkeypatch.setattr(pr, "prompt_registry", registry)
    monkeypatch.setattr("api_provider.collect_keys", lambda: {})

    class _FakeRouter:
        def __init__(self) -> None:
            self.messages: list[dict[str, Any]] = []

        async def stream_chat_completion(self, **kwargs: Any):
            self.messages = [dict(m) for m in kwargs["messages"]]
            yield "ok"

    fake_router = _FakeRouter()
    monkeypatch.setattr("backend.agent_router.router_instance", fake_router)

    async def _fake_start(*_a: Any, **_k: Any) -> str:
        return "trace-f2b-stream"

    async def _fake_noop(*_a: Any, **_k: Any) -> None:
        return None

    monkeypatch.setattr(lk, "_otel_start", _fake_start)
    monkeypatch.setattr(lk, "_otel_span", _fake_noop)
    monkeypatch.setattr(lk, "_otel_end", _fake_noop)

    async def _run() -> Any:
        stream = await lk.dispatch_llm(
            agent_id="agent-f2b",
            messages=[{"role": "system", "content": "ALTES-PROFIL"}, {"role": "user", "content": "hallo"}],
            task_id="task-f2b-stream",
            provider="omniroute",
            model="some-model",
            stream=True,
        )
        chunks = [c async for c in stream]
        return stream, chunks

    stream, chunks = asyncio.run(_run())
    assert chunks == ["ok"]
    assert fake_router.messages[0]["content"] == "CANARY-PROMPT-STREAM", fake_router.messages
    info = stream.effective_prompt_info
    assert info["prompt_hash"] == hashlib.sha256(b"CANARY-PROMPT-STREAM").hexdigest()
    assert info["prompt_hash"] == registry.payload["prompt_hash"]


def test_chat_stream_uses_the_same_effective_prompt_seam(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verdrahtungsnachweis: Chat-Stream und Kernel teilen einen Chokepoint."""
    from archon.routers import chat as chat_router
    from backend import llm_kernel as lk

    resolver = getattr(chat_router, "resolve_effective_prompt_messages", None)
    assert resolver is not None, "chat.py verwendet keinen Registry-Chokepoint"
    seen: dict[str, Any] = {}

    def _spy(messages: Any, agent_id: str, task_id: Any) -> list[dict[str, Any]]:
        seen["args"] = (agent_id, task_id)
        return [{"role": "system", "content": "AUS-REGISTRY"}]

    monkeypatch.setattr(lk, "apply_effective_prompt", _spy)
    out = resolver([{"role": "system", "content": "ALT"}], "agent-f2b", "task-f2b-03")
    assert out[0]["content"] == "AUS-REGISTRY"
    assert seen["args"] == ("agent-f2b", "task-f2b-03")

    src = bereich_text("archon/routers/chat.py")
    assert src.count("resolve_effective_prompt_messages(") >= 2, (
        "Der Chokepoint ist definiert, aber nicht im Chat-Stream-Pfad aufgerufen"
    )


# ---------------------------------------------------------------------------
# D11-07 (MED): 50-Nachrichten-Grenze mit sichtbarem Marker
# ---------------------------------------------------------------------------

def test_chat_history_cut_carries_dropped_marker(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from archon.routers import chat as chat_router

    helper = getattr(chat_router, "load_recent_chat_history_with_marker", None)
    assert helper is not None, "chat.py hat keinen markierten History-Lader"
    db_file = tmp_path / "state.db"
    conn = sqlite3.connect(db_file)
    conn.execute(
        "CREATE TABLE messages (id INTEGER PRIMARY KEY, session_id TEXT, role TEXT, "
        "content TEXT, timestamp TEXT, token_count INTEGER, active INTEGER, compacted INTEGER)"
    )
    for i in range(55):
        conn.execute(
            "INSERT INTO messages (session_id, role, content, active) VALUES (?, ?, ?, 1)",
            ("s-f2b", "user", f"Nachricht-{i}"),
        )
    conn.commit()
    conn.close()

    @contextlib.contextmanager
    def _db():
        c = sqlite3.connect(db_file)
        c.row_factory = sqlite3.Row
        try:
            yield c
        finally:
            c.close()

    monkeypatch.setattr("archon.routers._chat_store._get_state_db", _db)
    history = helper("s-f2b", 50)
    assert len(history) == 51, len(history)
    assert history[0]["role"] == "system", history[0]
    assert "5 ältere Turns entfernt" in history[0]["content"], history[0]
    assert "state.db.messages" in history[0]["content"], history[0]

    src = bereich_text("archon/routers/chat.py")
    # Der Aufruf im Stream-Pfad steht ueber mehrere Zeilen; gezählt wird
    # daher der Bezeichner (Definition + Produktivaufruf).
    assert src.count("load_recent_chat_history_with_marker") >= 2, (
        "Der markierte History-Lader ist nicht im Stream-Pfad verdrahtet"
    )


# ---------------------------------------------------------------------------
# D11-11 (MED): MD5-Determinismus der Canary-Route ohne task_id
# ---------------------------------------------------------------------------

def test_canary_routing_without_task_id_is_deterministic(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from backend import prompt_registry as pr

    registry = pr.PromptRegistry(db_path=str(tmp_path / "prompts.db"))
    registry.save_version("agent-f2b", "PROMPT-STABLE", make_active=True)
    registry.set_canary("agent-f2b", 1, 50)

    # Erzwingt 10 verschiedene Zufalls-Keys im alten Pfad (os.urandom(8)).
    counter = itertools.count(1)

    def _rnd(n: int) -> bytes:
        return bytes([(next(counter) % 250) + 1]) * n

    with monkeypatch.context() as m:
        m.setattr(pr.os, "urandom", _rnd)
        routes = []
        for _ in range(10):
            eff = registry.get_effective_prompt("agent-f2b")
            routes.append((eff["version"], bool(eff["is_canary"])))

    assert len(set(routes)) == 1, f"Ohne task_id wechselt die Canary-Route: {routes}"
    assert routes[0][1] is False, "Ohne task_id darf kein Canary ausgeliefert werden (fail-closed)"


def test_canary_routing_with_task_id_is_repeatable(tmp_path: Path) -> None:
    from backend import prompt_registry as pr

    registry = pr.PromptRegistry(db_path=str(tmp_path / "prompts.db"))
    registry.save_version("agent-f2b", "PROMPT-STABLE", make_active=True)
    # M9/F7: 100 % ist eine Promotion und braucht ein Eval-Gate; eine echte
    # Canary-Route nutzt eine legale Percentage < 100 (task-hash 72 < 99).
    registry.set_canary("agent-f2b", 1, 99)
    first = registry.get_effective_prompt("agent-f2b", "task-identisch")
    second = registry.get_effective_prompt("agent-f2b", "task-identisch")
    assert first["version"] == second["version"]
    assert first["prompt_hash"] == second["prompt_hash"]
    assert first["is_canary"] is True


# ---------------------------------------------------------------------------
# D11-12 (MED): Eval-Gate vor Promotion
# ---------------------------------------------------------------------------

def test_promotion_without_eval_is_blocked(tmp_path: Path) -> None:
    from backend import prompt_registry as pr

    registry = pr.PromptRegistry(db_path=str(tmp_path / "prompts.db"))
    registry.save_version("agent-f2b", "PROMPT-V1", make_active=True)
    registry.save_version("agent-f2b", "PROMPT-V2", make_active=False)
    registry.set_canary("agent-f2b", 2, 10)
    with pytest.raises(ValueError, match="eval_gate"):
        registry.promote_canary("agent-f2b", 2)
    assert registry.get_version("agent-f2b", 2)["is_active"] == 0


def test_promotion_with_passing_eval_succeeds(tmp_path: Path) -> None:
    from backend import prompt_registry as pr

    registry = pr.PromptRegistry(db_path=str(tmp_path / "prompts.db"))
    registry.save_version("agent-f2b", "PROMPT-V1", make_active=True)
    registry.save_version("agent-f2b", "PROMPT-V2", make_active=False)
    registry.set_canary("agent-f2b", 2, 10)
    # Simuliert ein verifiziertes Eval-Ergebnis (Score in [0,1]).
    with registry._get_conn() as conn:
        conn.execute(
            "UPDATE prompt_versions SET performance_score = 0.95 WHERE agent_id = ? AND version_num = 2",
            ("agent-f2b",),
        )
        conn.commit()
    result = registry.promote_canary("agent-f2b", 2)
    assert result["active_version"] == 2
    assert registry.get_version("agent-f2b", 2)["is_active"] == 1
