# -*- coding: utf-8 -*-
"""H1-Finalwelle (D08/D07): gezielte rot/gruen-Beweise fuer vier Handoffs.

Abdeckung:
  H1-1  decisions.py:820  boardroom-Followup: create_decision in to_thread
  H1-2  decisions.py:930  CAS: kein globaler Lock ueber Selbst-HTTP, Timeout <= 2 s
  H1-3  orchestration.py:1200/1845 Vault-fsync/replace/SHA in sync-Helfern
  H1-4  main.py:928        Exception-Handler-Registrierung bricht hart ab

Async-Bodies laufen bewusst SYNC via asyncio.run (pytest-asyncio ist nicht
Bestandteil von requirements.txt). Es werden keine fremden Dateien beschrieben;
main.py wird nur per AST geprueft (Import haette Startup-Seiteneffekte).
"""
from __future__ import annotations

import ast
import asyncio
import hashlib
import json
import sys
import threading
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


class _Req:
    """Minimaler Request: Actor wird in den Tests immer monkeypatcht."""

    def __init__(self):
        self.state = SimpleNamespace(user={"id": "usr-approver", "role": "admin"})


def _source(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8")


def _async_source(rel: str, name: str) -> str:
    src = _source(rel)
    tree = ast.parse(src)
    node = next(
        n for n in ast.walk(tree)
        if isinstance(n, ast.AsyncFunctionDef) and n.name == name
    )
    return ast.get_source_segment(src, node) or ""


# ---------------------------------------------------------------- H1-1
def test_h1_1_boardroom_followup_creates_decision_in_worker_thread(monkeypatch):
    """decisions.py:820 — create_decision darf nicht im Event-Loop blockieren."""
    import archon.core.provider_registry as pr
    import archon.routers.decisions as decisions
    from backend.audit_log import chained_audit_log

    monkeypatch.setattr(pr, "get_provider", lambda name: SimpleNamespace())
    monkeypatch.setattr(
        chained_audit_log, "record_event", lambda **kwargs: {"id": "audit-h1"}
    )

    seen = {}

    def fake_create(*args, **kwargs):
        seen["thread"] = threading.get_ident()
        seen["created_by"] = kwargs.get("created_by")
        return {"id": "dec-h1"}

    monkeypatch.setattr(decisions, "create_decision", fake_create)

    async def flow():
        return await decisions._decision_followup(
            "boardroom_no_consensus",
            {"ref_id": "board-h1", "extra": {"synthesis": "Synthese-Text"}},
            "approve",
            "",
            "approver-h1",
        )

    ergebnis = asyncio.run(flow())

    assert seen.get("thread") not in (None, threading.get_ident()), (
        "create_decision lief im Event-Loop (kein asyncio.to_thread): %r" % seen
    )
    assert seen.get("created_by") == "approver-h1"
    assert "archiviert" in ergebnis


# ---------------------------------------------------------------- H1-2
def test_h1_2_cas_self_calls_are_bounded_and_do_not_hold_global_lock(monkeypatch):
    """decisions.py:930 — kein globaler Lock ueber Selbst-HTTP, Timeout <= 2 s."""
    import archon.core.provider_registry as pr
    import archon.routers._rbac as rbac
    import archon.routers.decisions as decisions

    tid = "t-h1-cas"
    meta_path = "/api/operations/kanban/meta"
    calls = []

    def fake_api(method, path, payload=None, timeout=15.0):
        calls.append({
            "method": method,
            "path": path,
            "timeout": timeout,
            "global_lock": decisions._DECIDE_RACE_LOCK._is_owned(),
        })
        if method == "GET" and path == meta_path:
            return {"tasks": {tid: {"decision": {
                "status": "offen",
                "typ": "synthesis_freigabe",
                "created_by": "creator-h1",
            }}}}
        if method == "POST" and path == meta_path:
            raise RuntimeError("CAS-Marker absichtlich blockiert")
        return {}

    monkeypatch.setattr(
        pr, "get_provider",
        lambda name: SimpleNamespace(_decision_self_api=fake_api),
    )
    monkeypatch.setattr(rbac, "require_session_actor", lambda request: "executive_decision_architect")
    # decisions.py:1116-1131 — zusätzlich zur Session prueft der Decide-
    # Endpoint die Freigabeautorität aus der Organigramm-SSOT. Der Test
    # simuliert den autorisierten CEO, damit der CAS-Fehlerpfad erreichbar ist.
    monkeypatch.setattr(
        "archon.routers._decision_api._decision_authority_check", lambda actor: (True, "org_authority")
    )
    # M5: der Organigram-Approver braucht zusaetzlich einen verifizierten
    # HITL-Proof; der CAS-Pfad darf nicht vor der Passkey-Pruefung greifen.
    monkeypatch.setattr(
        "archon.routers._decision_api._decision_hitl_proof",
        lambda request, body, typ, ref: ("proof-h1", "executive_decision_architect"),
    )
    from backend import passkey_hitl as _pk
    from backend.approval_content_hash import resolve_decision_content_hash

    _ch = resolve_decision_content_hash(
        tid, {"status": "offen", "typ": "synthesis_freigabe", "created_by": "creator-h1"}
    )
    with _pk._LOCK:
        _pk._PROOF_TOKENS["proof-h1"] = {
            "user_id": "executive_decision_architect", "category": "system",
            "uv_verified": True, "created_ts": 9e12, "action": "test",
            "resource": "", "content_hash": _ch,
        }
    try:
        with pytest.raises(HTTPException) as exc:
            asyncio.run(decisions.api_decide_decision(
                _Req(), {"task_id": tid, "decision": "approve", "content_hash": _ch}
            ))
        assert exc.value.status_code == 502
    finally:
        with _pk._LOCK:
            _pk._PROOF_TOKENS.pop("proof-h1", None)
    assert "decisions_cas_write_failed" in json.dumps(exc.value.detail)

    meta_calls = [c for c in calls if c["path"] == meta_path]
    assert len(meta_calls) >= 2, f"CAS-Selbstaufrufe fehlen: {calls!r}"
    assert all(
        c["timeout"] is not None and c["timeout"] <= 2.0 for c in meta_calls
    ), f"Selbst-HTTP-Timeout ueber 2 s: {meta_calls!r}"
    assert all(not c["global_lock"] for c in meta_calls), (
        f"Globaler Lock waehrend Selbst-HTTP gehalten: {meta_calls!r}"
    )


# ---------------------------------------------------------------- H1-2 (Fehlerpfad)
def test_h1_2_rollback_self_calls_run_in_worker(monkeypatch):
    """Fehlerpfad: CAS-Rollback blockiert den Event-Loop nicht."""
    import archon.core.provider_registry as pr
    import archon.routers._rbac as rbac
    import archon.routers.decisions as decisions

    tid = "t-h1-rollback"
    calls = []

    def fake_api(method, path, payload=None, timeout=15.0):
        calls.append({
            "method": method, "path": path, "payload": payload or {},
            "timeout": timeout, "thread": threading.get_ident(),
            "global_lock": decisions._DECIDE_RACE_LOCK._is_owned(),
        })
        if method == "GET" and path == "/api/operations/kanban/meta":
            return {"tasks": {tid: {"decision": {
                "status": "offen", "typ": "boardroom_no_consensus",
                "created_by": "creator-h1",
            }}}}
        if method == "GET" and path.endswith(tid):
            return {"status": "todo"}  # != 'archived' -> Rollback-Pfad
        return {}

    monkeypatch.setattr(
        pr, "get_provider",
        lambda name: SimpleNamespace(_decision_self_api=fake_api),
    )
    monkeypatch.setattr(rbac, "require_session_actor", lambda request: "approver-h1")

    with pytest.raises(HTTPException) as exc:
        asyncio.run(decisions.api_decide_decision(
            _Req(), {"task_id": tid, "decision": "reject"}
        ))
    assert exc.value.status_code == 502

    rollback = [
        c for c in calls
        if c["method"] == "PATCH" and c["payload"].get("status") == "review"
    ]
    assert rollback, f"CAS-Rollback wurde nicht ausgefuehrt: {calls!r}"
    hauptthread = threading.get_ident()
    assert all(c["thread"] != hauptthread for c in calls), (
        f"Selbst-HTTP im Event-Loop: {calls!r}"
    )
    assert all(c["timeout"] <= 2.0 and not c["global_lock"] for c in calls)


# ---------------------------------------------------------------- H1-3
def test_h1_3_final_synthesis_write_runs_in_worker_thread(monkeypatch, tmp_path):
    """orchestration.py:1200 — Final-Artefakt wird nicht im Event-Loop geschrieben."""
    import archon.core.orchestration as orch

    sentinel = RuntimeError("H1-SENTINEL-FINAL")
    seen = {}

    def fake_writer(*args, **kwargs):
        seen["thread"] = threading.get_ident()
        raise sentinel

    monkeypatch.setattr(orch, "_write_final_artifacts_sync", fake_writer, raising=False)
    monkeypatch.setattr(orch, "PROJEKTE_DIR", str(tmp_path / "projekte"))

    daten = {"tasks": [{
        "id": "p-h1", "title": "Projekt H1", "status": "in_progress",
        "synthesis_finalized": False,
    }]}
    paths = {
        "OBSIDIAN_VAULT_DIR": str(tmp_path / "vault"),
        "WORKSPACE_DIR": str(tmp_path / "ws"),
    }

    asyncio.run(orch._finalize_synthesis_after_approval(
        "p-h1", "draft.md", "Synthese", "Freigabe", daten=daten,
        dispatcher=SimpleNamespace(), ticker=lambda *a: None, paths=paths,
        folder_namer=lambda task: "../blocked", update_mc=lambda fn: None,
        set_status=lambda *a, **k: None, tg_ping=lambda *a, **k: None,
    ))

    # Der Sentinel wird vom bestehenden Finalisierungs-Guard geloggt; entscheidend
    # ist, dass der Schreiber ueberhaupt aufgerufen wurde — und zwar im Worker.
    assert seen.get("thread") not in (None, threading.get_ident()), (
        "Final-Schreibpfad lief nicht im Worker-Thread: %r" % seen
    )


def test_h1_3_vault_writes_are_delegated_to_sync_helpers():
    """AST-Beweis fuer BEIDE Betroffenen Stellen (1200 und 1845)."""
    rel = "archon/core/orchestration.py"
    for func, helper in (
        ("_finalize_synthesis_after_approval", "_write_final_artifacts_sync"),
        ("_run_synthesis_cascade", "_write_synthesis_draft_sync"),
    ):
        src = _async_source(rel, func)
        assert "await asyncio.to_thread(" in src and helper in src, (
            f"{func} ruft {helper} nicht via asyncio.to_thread"
        )
        for direkter_io in ("os.fsync(", "os.replace(", "hashlib.sha256("):
            assert direkter_io not in src, (
                f"{func} enthaelt blockierendes {direkter_io} direkt im Event-Loop"
            )


def test_h1_3_draft_writer_is_atomic_and_verifies_sha(tmp_path):
    """Echter sync-Helfer: zwei Replikate + Manifest mit SHA-256."""
    import archon.core.orchestration as orch

    helper = getattr(orch, "_write_synthesis_draft_sync", None)
    assert callable(helper), "sync-Helfer _write_synthesis_draft_sync fehlt"

    ziele = [str(tmp_path / "vault1"), str(tmp_path / "vault2")]
    inhalt = "# Synthese-Entwurf\nH1-Test\n"
    written, errors, last = helper(ziele, "ord-h1", "entwurf.md", inhalt, "p-h1")

    assert errors == [], f"Schreibfehler: {errors!r}"
    assert len(written) == 2 and all(Path(p).is_file() for p in written)
    assert all(Path(p).read_text(encoding="utf-8") == inhalt for p in written)
    manifest = json.loads((Path(last + ".sync_manifest.json")).read_text(encoding="utf-8"))
    assert manifest["content_sha256"] == hashlib.sha256(inhalt.encode("utf-8")).hexdigest()
    assert manifest["task_id"] == "p-h1" and manifest["status"] == "ok"


# ---------------------------------------------------------------- H1-4
def test_h1_4_main_registers_exception_handlers_fail_fast():
    """main.py:928 — kein logger.warning-Fallback bei Handler-Registrierung."""
    src = _source("main.py")
    tree = ast.parse(src)

    strict_calls = [
        n for n in ast.walk(tree)
        if isinstance(n, ast.Call)
        and isinstance(n.func, ast.Name)
        and n.func.id == "register_exception_handlers_strict"
    ]
    assert strict_calls, "main.py nutzt nicht register_exception_handlers_strict"

    for node in ast.walk(tree):
        if isinstance(node, ast.Try):
            block = ast.get_source_segment(src, node) or ""
            if "register_exception_handlers" in block:
                pytest.fail(
                    "Exception-Handler-Registrierung ist weiterhin in try/except "
                    "eingepackt und verschluckt den Fehler"
                )
    assert "Exception-Handler nicht aktiv" not in src


def test_h1_4_strict_helper_propagates_registration_error():
    """Die vorhandene strikte Variante muss den Fehler wirklich weiterwerfen."""
    from archon.core import exceptions as ex

    class BrokenApp:
        def add_exception_handler(self, kind, handler):
            raise RuntimeError("handler-registration-h1")

    with pytest.raises(RuntimeError, match="handler-registration-h1"):
        ex.register_exception_handlers_strict(BrokenApp())
