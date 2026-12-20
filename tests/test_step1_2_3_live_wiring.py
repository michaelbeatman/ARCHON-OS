"""Tests für Schritte 1, 2 und 3: Live-Wiring (Napkin/Cache-Hygiene), Tool-Minimalismus (agent_profiles.json),
Media Storyboard-HITL- & Lizenz-Gate sowie Distribution-/GEO-Loops & § 7 UWG-Guard."""
from __future__ import annotations

import asyncio
import json
from pathlib import Path

from backend.distribution_loops import (
    build_google_forums_geo_targets,
    enforce_uwg_outreach_guard,
    filter_gsc_page2_and_buying_intent,
    match_haro_sos_queries,
)
from backend.workflow_nodes.media_nodes import (
    execute_media_node,
    validate_storyboard_and_license_gate,
)


def test_agent_profiles_tool_minimalism_enforced():
    p = Path("agent_profiles.json")
    data = json.loads(p.read_text(encoding="utf-8"))
    items = data.values() if isinstance(data, dict) else data
    tool_counts = [len(it.get("tools") or []) for it in items if isinstance(it, dict) and "tools" in it]
    assert tool_counts, "agent_profiles.json muss Profile enthalten"
    assert max(tool_counts) <= 8, f"Max Tools pro Profil muss <= 8 sein, gefunden: {max(tool_counts)}"


def test_media_storyboard_hitl_and_commercial_license_gate():
    # Unapproved storyboard + non-commercial voice model must block
    sb_bad = {
        "storyboard_id": "sb-1",
        "commercial_use": True,
        "hitl_status": "pending_review",
        "scenes": [{"index": 1, "voice_model": "voicestudio-default", "license_tier": "non_commercial"}],
    }
    res_bad = validate_storyboard_and_license_gate(sb_bad)
    assert res_bad["ok"] is False
    assert res_bad["requires_hitl"] is True
    assert any("STORYBOARD_HITL_REQUIRED" in e for e in res_bad["errors"])
    assert any("NON_COMMERCIAL_LICENSE_BLOCKED" in e for e in res_bad["errors"])

    # Approved storyboard with commercial model passes
    sb_ok = {
        "storyboard_id": "sb-2",
        "commercial_use": True,
        "hitl_status": "approved",
        "scenes": [{"index": 1, "voice_model": "omnivoice-commercial-de", "license_tier": "commercial"}],
    }
    res_ok = validate_storyboard_and_license_gate(sb_ok)
    assert res_ok["ok"] is True
    assert res_ok["errors"] == []

    # execute_media_node blocks cleanly via kanban_update when storyboard is unapproved
    events = []
    out = asyncio.run(
        execute_media_node(
            node={"id": "n1", "media_config": {"storyboard": sb_bad}},
            upstream={},
            node_type="media_render",
            kanban_task_id="t-1",
            kanban_update=lambda *a, **kw: events.append((a, kw)),
        )
    )
    assert out["status"] == "blocked"
    assert any(a[1] == "blocked" for a, _ in events)


def test_distribution_loops_haro_gsc_forums_and_uwg_guard(tmp_path):
    # UWG § 7 blocks unsolicited cold email without opt-in
    uwg_block = enforce_uwg_outreach_guard("cold_email", has_opt_in=False)
    assert uwg_block["allowed"] is False
    assert uwg_block["error_code"] == "UWG_PARAGRAPH_7_BLOCKED"

    # HARO/SoS matcher against pitch bank
    bank = tmp_path / "pitch.md"
    bank.write_text("Archon OS bietet Zero-Egress Governance, Audit-Chain und lokale KI-Agenten für KMU.", encoding="utf-8")
    matches = match_haro_sos_queries(
        [
            {"id": "q1", "publication": "WSJ", "subject": "Zero-Egress Governance for AI Agents", "body": "Looking for founders building local audit-chain systems."},
            {"id": "q2", "publication": "FoodMag", "subject": "Best pasta recipes", "body": "Tomato sauce tips."},
        ],
        pitch_bank_path=bank,
    )
    assert len(matches) == 1
    assert matches[0]["query_id"] == "q1"
    assert matches[0]["requires_hitl"] is True

    # GSC page 2 + buying intent filter
    gsc = filter_gsc_page2_and_buying_intent([
        {"query": "archon os vs langgraph", "position": 14.2, "impressions": 420, "clicks": 3},
        {"query": "self-hosted ai agent alternative", "position": 6.5, "impressions": 300, "clicks": 15},
        {"query": "random low impr", "position": 15.0, "impressions": 10, "clicks": 0},
    ])
    assert len(gsc) == 2
    assert gsc[0]["buying_intent"] is True
    assert gsc[0]["page2_opportunity"] is True

    # Google Forums GEO target builder
    targets = build_google_forums_geo_targets(["best self-hosted agentic os"])
    assert len(targets) == 1
    assert "udm=18" in targets[0]["google_forums_url"]
    assert targets[0]["evidence_required"] is True
