# -*- coding: utf-8 -*-
"""Shared harness for the Trading Desk suite (tests/test_trading_desk_*.py).

No tests live in this module. Binding contract: ``trading_desk/SPEC.md``.

Every helper keeps the suite hermetic: temp history file, stubbed dispatcher,
stubbed audit chain / decision store / workflow scheduler / vault writer.
No network, no LLM call, no write to ``data/``, ``agent_workspace/``,
``settings.json``, ``roles.json`` or the real ``boardroom_history.json``.
"""
from __future__ import annotations

import asyncio
import importlib
import json
import sys
from pathlib import Path
from types import SimpleNamespace
from typing import Any, Dict, List, Optional, Sequence

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

# ---------------------------------------------------------------- contract SSOT
# SPEC §2 — fixed seats, fixed order, fixed labels, default profile ids.
SEATS = ("lead", "orderflow", "news", "execution", "risk", "skeptic")
LABELS = {
    "lead": "Desk Lead / Moderator",
    "orderflow": "Volume & Orderflow Analyst",
    "news": "News & Catalyst Scout",
    "execution": "Setup & Execution Strategist",
    "risk": "Risk & Position Sizer",
    "skeptic": "Devil's Advocate / Skeptiker",
}
PROFILE_IDS = {
    "lead": "executive_decision_architect",
    "orderflow": "arbitrage_market_analyst",
    "news": "research_scout",
    "execution": "realestate_dcf_calculator",
    "risk": "liability_risk_analyst",
    "skeptic": "red_team_challenger",
}
DESK_PRESET = "trading_desk"

# SPEC §4b — every key of the wire ticket.
TICKET_KEYS = {
    "status", "decision", "bias", "entry_zone", "invalidation", "targets",
    "rr_model", "rr_computed", "rr_consistent", "confidence", "risk_score",
    "skeptic_objections", "skeptic_veto", "consensus_status", "execution",
    "provenance",
}

# Route set pinned before the desk feature (SPEC §0: "Add NO new HTTP route").
PINNED_ROUTES = [
    ("/api/boardroom/cancel", ("POST",)),
    ("/api/boardroom/frameworks", ("GET",)),
    ("/api/boardroom/frameworks", ("POST",)),
    ("/api/boardroom/frameworks/reset", ("POST",)),
    ("/api/boardroom/history", ("GET",)),
    ("/api/boardroom/history/{item_id}", ("DELETE",)),
    ("/api/boardroom/history/{item_id}", ("GET",)),
    ("/api/boardroom/parse-attachment", ("POST",)),
    ("/api/boardroom/run", ("POST",)),
    ("/api/boardroom/stream", ("POST",)),
]

TICKER = "DeskTkr7/USD"
# Distinctive base so a leak inside the archived entry cannot match by accident.
TICKER_BASE = "DeskTkr7"
USER_TEXT = "Breakout ueber 100k bewerten, bitte."


def own_prompt(profile_id: str) -> str:
    return f"OWN-PROFILE-PROMPT[{profile_id}]"


def make_roles(profile_ids: Optional[Sequence[str]] = None) -> List[Dict[str, Any]]:
    """Fake roles.json: the six desk profiles plus two bystanders.

    Each profile carries a unique prompt under both ``prompt`` and
    ``system_prompt`` so a seat can be traced back to exactly one profile.
    """
    ids = list(profile_ids if profile_ids is not None else PROFILE_IDS[s] for s in SEATS)
    ids += ["extra_role_a", "extra_role_b"]
    roles = []
    for index, pid in enumerate(ids):
        prompt = own_prompt(pid)
        roles.append({
            "id": pid, "name": f"Profile {pid}", "role": f"Role {index}",
            "prompt": prompt, "system_prompt": prompt,
            "model": "test/model", "provider": "openrouter", "reasoning_level": "medium",
        })
    return roles


class _FakeRequest:
    """Minimal Starlette-like request for direct handler calls."""

    def __init__(self):
        self.headers = {"host": "localhost"}
        self.cookies = {}
        self.state = SimpleNamespace(user={"id": "tester", "username": "tester", "role": "admin"})

        class _URL:
            scheme = "http"

        self.url = _URL()

    async def is_disconnected(self):
        return False


def fake_request():
    return _FakeRequest()


def request(task: str = USER_TEXT, **kwargs):
    import archon.routers.boardroom as br

    return br.BoardroomRequest(task=task, **kwargs)


def desk(**overrides) -> Dict[str, Any]:
    payload = {"ticker": TICKER, "timeframe": "15m", "mode": "paper_analysis"}
    payload.update(overrides)
    return payload


def prepare(req):
    import archon.routers.boardroom as br

    return br._prepare_boardroom_agents(req)


# ------------------------------------------------------------------- isolation
def isolate(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Path:
    """Temp history file + dispatchers that FAIL the test when awaited.

    Tests that need a dispatcher install their own recording stub on top.
    """
    import archon.routers.boardroom as br

    history_file = tmp_path / "boardroom_history.json"
    monkeypatch.setattr(br, "BOARDROOM_HISTORY_FILE", str(history_file))

    async def _forbidden_stream(**kwargs):
        raise AssertionError("stream_boardroom_debate must not be awaited in this test")

    async def _forbidden_run(**kwargs):
        raise AssertionError("run_boardroom_debate must not be awaited in this test")

    monkeypatch.setattr(br.core_dispatcher, "stream_boardroom_debate", _forbidden_stream)
    monkeypatch.setattr(br.core_dispatcher, "run_boardroom_debate", _forbidden_run)
    return history_file


class DeskEnv:
    """Recorders for everything the desk run touches outside the router."""

    def __init__(self, tmp_path: Path):
        self.tmp_path = tmp_path
        self.history_file = tmp_path / "boardroom_history.json"
        self.roles: List[Dict[str, Any]] = make_roles()
        self.stream_calls: List[Dict[str, Any]] = []
        self.run_calls: List[Dict[str, Any]] = []
        self.audit: List[Dict[str, Any]] = []
        self.workflow_events: List[Dict[str, Any]] = []
        self.decisions: List[Dict[str, Any]] = []
        self.vault_notes: List[Any] = []

    def read_history(self) -> Optional[List[Dict[str, Any]]]:
        if not self.history_file.exists():
            return None
        return json.loads(self.history_file.read_text(encoding="utf-8"))

    def entry(self, history_id: str) -> Dict[str, Any]:
        matches = [e for e in (self.read_history() or []) if e.get("id") == history_id]
        assert len(matches) == 1, f"expected one archive entry for {history_id!r}, got {len(matches)}"
        return matches[0]


@pytest.fixture
def desk_env(monkeypatch, tmp_path) -> DeskEnv:
    """Isolated boardroom router with the six desk profiles registered."""
    import archon.routers._rbac as rbac
    import archon.routers.boardroom as br
    import archon.routers.decisions as decisions
    import backend.audit_log as audit_log
    import backend.workflow_scheduler as scheduler

    env = DeskEnv(tmp_path)
    isolate(monkeypatch, tmp_path)
    monkeypatch.setitem(br._DEPS, "load_roles", lambda: [dict(r) for r in env.roles])
    monkeypatch.setitem(br._DEPS, "api_get_hermes_profiles", lambda: [])
    monkeypatch.setattr(br, "require_admin_or_503", lambda request: None)
    monkeypatch.setattr(br, "add_ticker", lambda *a, **k: None)
    monkeypatch.setattr(br, "OBSIDIAN_VAULT_DIR", str(tmp_path / "vault"))
    monkeypatch.setattr(rbac, "get_session_actor", lambda request, fallback="": "test-actor")

    async def _fake_vault_note(file_name, text):
        env.vault_notes.append((file_name, text))
        return str(tmp_path / "vault" / file_name)

    async def _fake_storm_panel(res, agents, chairman):
        return {"question": "", "perspectives": {}, "synthesis": "",
                "requires_human_gate": True, "human_gate_consumed": True}

    def _record(*args, **kwargs):
        env.audit.append({"args": args, "kwargs": kwargs})
        return {"id": len(env.audit)}

    def _create_decision(typ, **kwargs):
        env.decisions.append({"typ": typ, **kwargs})
        return {"task_id": "DEC-desk-test", "decision": {"status": "offen"}}

    monkeypatch.setattr(br, "_write_boardroom_vault_note", _fake_vault_note)
    monkeypatch.setattr(br, "_run_no_consensus_storm_panel", _fake_storm_panel)
    monkeypatch.setattr(audit_log.chained_audit_log, "record_event", _record)
    monkeypatch.setattr(decisions, "create_decision", _create_decision)
    monkeypatch.setattr(
        scheduler, "dispatch_workflow_event",
        lambda **kwargs: env.workflow_events.append(dict(kwargs)),
    )
    return env


@pytest.fixture
def client(admin_rbac_bypass):
    """HTTP surface of the boardroom router only — never imports ``main``."""
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    import archon.routers.boardroom as br

    app = FastAPI()
    app.include_router(br.router)
    return TestClient(app)


# --------------------------------------------------------------- fake producer
def _agent_frame(agent: Dict[str, Any], content: str) -> Dict[str, Any]:
    # Same shape as archon/core/dispatch_boardroom_rounds.py::_agent_event.
    return {
        "type": "agent_response", "round": 1,
        "agent_id": agent["id"], "agent_name": agent["name"],
        "role": agent.get("role", "Expert"), "model": agent.get("model") or "deepseek/deepseek-chat",
        "tier": agent.get("tier"), "content": content,
    }


def _critique_frame() -> Dict[str, Any]:
    return {
        "type": "critique", "agent_id": "boardroom-critic", "agent_name": "Boardroom Critic",
        "role": "Adversarial Reviewer", "tier": "specialist", "content": "Kritik am Setup.",
    }


def _lead_frames(chair: Dict[str, Any], synthesis: str, verdict: str, is_final: bool):
    common = {
        "agent_id": chair["id"], "agent_name": chair["name"],
        "role": chair.get("role", "Orchestrator"),
        "model": chair.get("model") or "deepseek/deepseek-chat",
    }
    return [
        dict(common, type="final_synthesis", content=synthesis,
             consensus_status=verdict, is_final_decision=is_final),
        {
            "type": "done", "transcript": f"Protokoll fuer {TICKER}.", "synthesis": synthesis,
            "consensus_status": verdict, "consensus_verdict": verdict,
            "consensus_reached": is_final, "veto_by": None, "veto_marker": None,
            "critique": "Kritik am Setup.", "critique_error": False,
            "is_final_decision": is_final, "evidence": [],
        },
    ]


def _seat_contents(agents, contents) -> Dict[str, str]:
    return {a["id"]: (contents or {}).get(a["id"], f"Beitrag von {a['name']}.") for a in agents[1:]}


def install_stream(
    monkeypatch: pytest.MonkeyPatch, env: DeskEnv, *,
    synthesis: str = "",
    contents: Optional[Dict[str, str]] = None,
    verdict: str = "CONSENSUS_REACHED",
    is_final: bool = True,
    after_start=None,
    tail: Optional[Sequence[Any]] = None,
) -> None:
    """Replace ``core_dispatcher.stream_boardroom_debate`` with a recorder.

    Yields the real frame sequence of ``dispatch_boardroom_stream``:
    start, chairman_init, round_start, agent_response x seats, critique,
    final_synthesis, done. ``agent_id`` of every frame is taken from the
    ``active_agents`` the router handed over.

    ``after_start`` runs once the router has consumed the first frame (used to
    fire the kill switch mid-run). ``tail`` replaces the normal ending; an
    exception instance in it is raised by the producer.
    """
    import archon.routers.boardroom as br

    async def fake_stream(**kwargs):
        env.stream_calls.append(dict(kwargs))
        agents = kwargs["active_agents"]
        chair, seats = agents[0], agents[1:]
        yield {
            "type": "start", "task": kwargs["task"], "framework": kwargs["framework"],
            "chairman": chair, "max_rounds": kwargs["max_rounds"],
        }
        if after_start is not None:
            await after_start()
        yield {
            "type": "chairman_init", "round": 0, "agent_id": chair["id"],
            "agent_name": chair["name"], "role": chair.get("role", "Orchestrator"),
            "model": chair.get("model") or "deepseek/deepseek-chat", "content": "Rahmen.",
        }
        yield {"type": "round_start", "round": 1, "max_rounds": kwargs["max_rounds"]}
        for agent in seats:
            yield _agent_frame(agent, _seat_contents(agents, contents)[agent["id"]])
        if tail is not None:
            # Circuit-Breaker wird zu Rundenbeginn geprueft: die naechste Runde
            # startet, dann bricht der Producer ab (statt Synthese/Done).
            if kwargs["max_rounds"] > 1:
                yield {"type": "round_start", "round": 2, "max_rounds": kwargs["max_rounds"]}
            for item in tail:
                if isinstance(item, BaseException):
                    raise item
                yield item
            return
        # Rundenausgang wie in dispatch_boardroom_stream: Konsens oder kein
        # Konsens wird VOR Critique/Synthese als eigener Frame gemeldet.
        if str(verdict).upper().startswith("CONSENSUS_REACHED"):
            yield {
                "type": "consensus_reached", "round": 1, "verdict": verdict,
                "content": "Konsens in Runde 1 erzielt.", "yes_votes": len(seats),
                "total_votes": len(seats), "required_votes": 1, "evidence": [],
            }
        else:
            yield {
                "type": "no_consensus", "round": kwargs["max_rounds"], "verdict": verdict,
                "veto_by": None,
                "content": "Kein Konsens nach der letzten Debattenrunde — Eskalation an HITL.",
            }
        yield _critique_frame()
        for frame in _lead_frames(chair, synthesis, verdict, is_final):
            yield frame

    monkeypatch.setattr(br.core_dispatcher, "stream_boardroom_debate", fake_stream)


def install_run(
    monkeypatch: pytest.MonkeyPatch, env: DeskEnv, *,
    synthesis: str = "",
    contents: Optional[Dict[str, str]] = None,
    verdict: str = "CONSENSUS_REACHED",
    is_final: bool = True,
    cancelled: bool = False,
) -> None:
    """Replace ``core_dispatcher.run_boardroom_debate`` (result of the ``done`` frame)."""
    import archon.routers.boardroom as br

    async def fake_run(**kwargs):
        env.run_calls.append(dict(kwargs))
        agents = kwargs["active_agents"]
        chair = agents[0]
        texts = _seat_contents(agents, contents)
        events = [_agent_frame(a, texts[a["id"]]) for a in agents[1:]]
        if not cancelled:
            # run_boardroom_debate_impl collects every frame except
            # start/round_start/done; a cancelled run stops before critique.
            if str(verdict).upper().startswith("CONSENSUS_REACHED"):
                events.append({"type": "consensus_reached", "round": 1, "verdict": verdict,
                               "content": "Konsens in Runde 1 erzielt.", "evidence": []})
            else:
                events.append({"type": "no_consensus", "round": kwargs["max_rounds"],
                               "verdict": verdict, "veto_by": None, "content": "Kein Konsens."})
            events.append(_critique_frame())
            events.append({
                "type": "final_synthesis", "agent_id": chair["id"], "agent_name": chair["name"],
                "role": chair.get("role", "Orchestrator"),
                "model": chair.get("model") or "deepseek/deepseek-chat", "content": synthesis,
                "consensus_status": verdict, "is_final_decision": is_final,
            })
        result = {
            "status": "incomplete", "task": kwargs["task"], "framework": kwargs["framework"],
            "chairman": chair, "max_rounds": kwargs["max_rounds"], "events": events,
            "transcript": f"Protokoll fuer {TICKER}.", "synthesis": synthesis,
            "consensus_status": verdict, "consensus_verdict": verdict,
            "consensus_reached": is_final, "veto_by": None, "critique": "Kritik am Setup.",
            "critique_error": False, "is_final_decision": is_final, "evidence": [],
        }
        if cancelled:
            # Shape of run_boardroom_debate_impl on a ``cancelled`` frame.
            return dict(result, status="cancelled", cancelled=True,
                        cancel_reason="boardroom_kill_switch", cancel_scope="boardroom",
                        is_final_decision=False)
        if not is_final:
            result["status"] = "no_consensus"
        else:
            result["status"] = "success"
        return result

    monkeypatch.setattr(br.core_dispatcher, "run_boardroom_debate", fake_run)


# ------------------------------------------------------------------- SSE tools
def run_stream(req) -> List[Dict[str, Any]]:
    """Drive ``api_stream_boardroom`` directly and parse every SSE payload."""
    import archon.routers.boardroom as br

    async def _consume():
        response = await br.api_stream_boardroom(req, _FakeRequest())  # type: ignore[arg-type]
        return [chunk async for chunk in response.body_iterator]

    frames = []
    for chunk in asyncio.run(_consume()):
        text = chunk.decode("utf-8") if isinstance(chunk, bytes) else str(chunk)
        assert text.startswith("data: ") and text.endswith("\n\n"), repr(text)
        frames.append(json.loads(text[len("data: "):]))
    return frames


def one(frames: Sequence[Dict[str, Any]], frame_type: str) -> Dict[str, Any]:
    hits = [f for f in frames if f.get("type") == frame_type]
    assert len(hits) == 1, f"expected exactly one {frame_type!r} frame, got {len(hits)}"
    return hits[0]


def key_paths(obj: Any, key: str, path: str = "$") -> List[str]:
    """Every JSON path at which ``key`` occurs anywhere inside ``obj``."""
    found: List[str] = []
    if isinstance(obj, dict):
        for k, value in obj.items():
            if k == key:
                found.append(f"{path}.{k}")
            found += key_paths(value, key, f"{path}.{k}")
    elif isinstance(obj, (list, tuple)):
        for index, value in enumerate(obj):
            found += key_paths(value, key, f"{path}[{index}]")
    return found


def number_paths(obj: Any, path: str = "$") -> List[str]:
    """Every JSON path holding an int/float (bool excluded)."""
    if isinstance(obj, bool) or obj is None:
        return []
    if isinstance(obj, (int, float)):
        return [path]
    if isinstance(obj, dict):
        return [p for k, v in obj.items() for p in number_paths(v, f"{path}.{k}")]
    if isinstance(obj, (list, tuple)):
        return [p for i, v in enumerate(obj) for p in number_paths(v, f"{path}[{i}]")]
    return []


# --------------------------------------------------------------- ticket inputs
def ticket_block(**overrides) -> str:
    """One well-formed fenced json block as the SPEC asks the Lead to emit."""
    body = {
        "decision": "GO_PAPER", "bias": "long", "entry_zone": [99, 101],
        "invalidation": 95, "targets": [110, 120], "rr": 2.0,
        "confidence": 0.62, "risk_score": 3,
    }
    body.update(overrides)
    return "```json\n" + json.dumps({"trade_ticket": body}) + "\n```"


def synthesis_with(block: str, *, final_heading: bool = True) -> str:
    head = "### 1. Key Consensus Points\nKonsens.\n"
    if final_heading:
        head += (
            "### 2. Unresolved Risks / Counterarguments\nRisiko.\n"
            "### 3. Final Actionable Decision\n"
        )
    return head + block + "\nTicket Ende."


def ticket_of(frames: Sequence[Dict[str, Any]]) -> Dict[str, Any]:
    return one(frames, "done")["desk_ticket"]


def audit_actions(env: DeskEnv):
    return [a["args"][1] if len(a["args"]) > 1 else a["kwargs"].get("action") for a in env.audit]


def load_module(name: str):
    return importlib.import_module(name)
