# -*- coding: utf-8 -*-
"""F3-Neustart: gezielte Regressionschecks fuer BLOCKER B5 und B6.

Kein Gesamt-Suite-Lauf: genau ein Test pro Fokus. Alle DB-Zugriffe auf tmp_path.
"""
from __future__ import annotations


def test_b5_client_trajectory_id_never_becomes_budget_key(tmp_path, monkeypatch):
    """B5: fremde traj-* aus dem LLM-Block darf keine Caps zuruecksetzen."""
    import backend.trajectory_budget as tb

    db = str(tmp_path / "b5_restart.db")
    monkeypatch.setattr(tb, "resolve_trajectory_db_path", lambda db_path=None: db)
    root = "ticket-f3-restart"
    tid = tb.stable_trajectory_id(root)
    tb.ensure_trajectory(tid, root, db_path=db)
    with tb._connect(db) as conn:
        conn.execute(
            "UPDATE trajectory_budgets SET hops_used = 3, replans_used = 2, "
            "tokens_used = 9000, visited_agents = ? WHERE trajectory_id = ?",
            ('["a", "b", "c"]', tid),
        )
        conn.commit()

    from archon.core.delegation import _resolve_trajectory_id

    payload = {
        "ziel_agent": "default", "auftrag": "x", "root_ticket_id": root,
        "trajectory_id": "traj-FRESH-llm-minted",
    }
    assert _resolve_trajectory_id(payload, None) == tid
    row = tb.get_trajectory(tid, db_path=db)
    assert (row["hops_used"], row["replans_used"], row["tokens_used"]) == (3, 2, 9000)
    # Ein `traj-*` ist kein signiertes Ticket: auch als Root-Ticket verworfen.
    assert tb.server_trajectory_id(root_ticket_id="traj-FRESH-llm-minted", session_id="sess-f3") == (
        tb.stable_trajectory_id("sess-f3")
    )


def test_b6_created_by_is_never_blank(monkeypatch):
    """B6: leerer created_by wird durch benannten Principal ersetzt; Actor gewinnt."""
    import archon.core.delegation as d

    captured: dict = {}

    def _fake(*args, **kwargs):
        captured["args"] = args
        captured["kwargs"] = kwargs
        return {"ok": True}

    monkeypatch.setitem(d._DEPS, "register_decision", _fake)
    args = ("task-f3", "delegation_review", "Titel", "Kurz", "ref", None, "", None, None)

    d._register_decision(*args, created_by="   ")
    assert captured["kwargs"]["created_by"] == "service:delegation-review"

    d._register_decision(*args, created_by="verifizierter-session-actor")
    assert captured["kwargs"]["created_by"] == "verifizierter-session-actor"
