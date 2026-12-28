"""M137 Hot-Path-Verdrahtung: Regressionstests fuer alle 11 Core-Module."""

from __future__ import annotations

import asyncio
from unittest.mock import AsyncMock, patch

import backend.dry_run_simulator as dry_mod
import backend.tool_permission_manager as tpm_mod
from backend.corrective_rag import corrective_rag_engine
from backend.tool_runtime import enforce_tool_execution, execute_agent_tool


def test_tool_runtime_intercepts_unapproved_install_via_permission_manager(tmp_path, monkeypatch):
    db_file = str(tmp_path / "perm.db")
    orig_cls = tpm_mod.ToolPermissionManager

    def _isolated_mgr():
        return orig_cls(db_path=db_file)

    monkeypatch.setattr(tpm_mod, "ToolPermissionManager", _isolated_mgr)
    monkeypatch.setattr(tpm_mod, "request_owner_approval", lambda *a: "")

    with (
        patch("backend.delegation_isolation.policy_engine.decide", return_value={"allowed": True, "privileged": False}),
        patch("backend.tool_runtime._emit_tool_event", return_value=True),
    ):
        res = enforce_tool_execution(
            agent_id="dev_agent",
            session_id="sess-m137",
            tool_name="execute_bash",
            args={"command": "pip install requests"},
            requested_by="robert",
        )

    assert res["allowed"] is False
    assert res["blocked"] is True
    assert res["gate"] == "tool_permission_manager"
    assert res["reason"] == "tool_install_pending_permission"
    assert res["permission_id"].startswith("tool-perm-")


def test_tool_runtime_intercepts_mutation_in_dry_run_shadow_mode(tmp_path, monkeypatch):
    db_file = str(tmp_path / "shadow.db")
    monkeypatch.setattr(dry_mod, "DB_PATH", db_file)
    dry_mod._init_db()

    with (
        patch("backend.delegation_isolation.policy_engine.decide", return_value={"allowed": True, "privileged": False}),
        patch("backend.tool_runtime._emit_tool_event", return_value=True),
    ):
        res = enforce_tool_execution(
            agent_id="dev_agent",
            session_id="sess-m137",
            tool_name="write_file",
            args={"path": "notes/test.md", "content": "hello"},
            dry_run=True,
        )

    assert res["allowed"] is False
    assert res["blocked"] is True
    assert res["gate"] == "dry_run_shadow"
    assert res["shadow_plan"]["real_side_effects_executed"] == 0


def test_tool_runtime_allows_read_only_tool_in_dry_run_mode():
    with (
        patch("backend.delegation_isolation.policy_engine.decide", return_value={"allowed": True, "privileged": False}),
        patch("backend.tool_runtime._emit_tool_event", return_value=True),
    ):
        res = enforce_tool_execution(
            agent_id="dev_agent",
            session_id="sess-m137",
            tool_name="read_file",
            args={"path": "README.md"},
            dry_run=True,
        )

    assert res["allowed"] is True


def test_corrective_rag_wires_citation_pinner_when_response_text_given():
    with (
        patch("backend.corrective_rag.hybrid_search_engine.search", return_value={"results": []}),
        patch("backend.corrective_rag.knowledge_graph_store.query_subgraph", return_value={"edges": []}),
    ):
        out = corrective_rag_engine.retrieve_and_verify(
            "Welche Kosten fallen an?",
            response_text="Die Kosten betragen 100 EUR.",
        )

    assert out["citation_report"]["status"] == "NO_SOURCES"
    assert out["citation_report"]["meets_policy"] is False


def test_post_task_pipeline_runs_epistemic_hygiene_scan(tmp_path):
    project_dir = tmp_path / "proj"
    project_dir.mkdir()
    (project_dir / "a.md").write_text("Tagessatz: 1000 EUR\n", encoding="utf-8")
    (project_dir / "b.md").write_text("Tagessatz: 1500 EUR\n", encoding="utf-8")

    from backend.post_task_pipeline import execute_post_task_pipeline

    with (
        patch(
            "backend.post_task_pipeline.write_project_folder_artifact",
            return_value={
                "final_doc_path": str(project_dir / "a.md"),
                "project_dir": str(project_dir),
                "file_stem": "demo",
            },
        ),
        patch("backend.post_task_pipeline.update_agent_personalakte"),
        patch("backend.post_task_pipeline.extract_and_record_learning", return_value={"saved": False}),
        patch("backend.post_task_pipeline.get_smtp_config", return_value={"enabled": False}),
    ):
        res = execute_post_task_pipeline({"id": "t-1", "title": "Demo", "agent_id": "dev", "refresh_vault_index": False})

    assert res["status"] == "success"
    assert res["epistemic_hygiene"]["conflict_count"] == 1


def test_post_task_pipeline_wires_vault_hygiene_skill_synthesizer_and_sla(tmp_path):
    project_dir = tmp_path / "proj2"
    project_dir.mkdir()
    (project_dir / "out.md").write_text("# Result\n[[Index]]\n", encoding="utf-8")

    from backend.post_task_pipeline import execute_post_task_pipeline

    with (
        patch(
            "backend.post_task_pipeline.write_project_folder_artifact",
            return_value={
                "final_doc_path": str(project_dir / "out.md"),
                "project_dir": str(project_dir),
                "file_stem": "demo2",
            },
        ),
        patch("backend.post_task_pipeline.update_agent_personalakte"),
        patch("backend.post_task_pipeline.extract_and_record_learning", return_value={"saved": True}),
        patch("backend.post_task_pipeline.get_smtp_config", return_value={"enabled": False}),
        patch("backend.vault_hygiene.generate_vault_index_and_hygiene", return_value={"indexed": 4}) as mock_vh,
        patch(
            "backend.skill_synthesizer.skill_synthesizer.propose_new_skill",
            return_value={"status": "proposed", "proposal_id": "sk-1"},
        ) as mock_sk,
        patch(
            "backend.sla_contract_enforcer.sla_contract_enforcer.validate_delivery",
            return_value={"passed": True, "contract_id": "sla-99"},
        ) as mock_sla,
    ):
        res = execute_post_task_pipeline({
            "id": "t-2",
            "title": "Market Research",
            "agent_id": "researcher",
            "result_summary": "All criteria met.",
            "tools_used": ["web_search", "rag_query", "write_file"],
            "sla_contract_id": "sla-99",
        })

    assert mock_vh.called and mock_sk.called and mock_sla.called
    assert res["vault_hygiene"] == {"indexed": 4}
    assert res["skill_proposal"]["proposal_id"] == "sk-1"
    assert res["sla_validation"]["passed"] is True


def test_execute_agent_tool_dispatches_native_core_tools_and_records_time_travel():
    with (
        patch("backend.tool_runtime.enforce_tool_execution", return_value={"allowed": True}),
        patch("backend.tool_runtime._record_tool_flight_event", return_value=True),
        patch("backend.tool_runtime.record_tool_read_side_effect"),
        patch("backend.tool_runtime.guard_result", side_effect=lambda name, res, with_status=True: {"status": "ok", "result": res}),
        patch("backend.time_travel_debugger.time_travel_debugger.record_step") as mock_tt,
        patch("backend.visual_web_agent.visual_web_agent.browse_and_capture", return_value={"status": "ok", "url": "https://example.com"}) as mock_web,
        patch("backend.ephemeral_team_spawner.ephemeral_team_spawner.spawn_task_force", new=AsyncMock(return_value={"status": "spawned", "members": 3})) as mock_team,
        patch("backend.vision_pipeline.analyze_image_file", return_value={"status": "ok", "summary": "chart"}) as mock_vis,
    ):
        r1 = asyncio.run(execute_agent_tool(tool_name="visual_web_browse", args={"url": "https://example.com"}, agent_id="a1", session_id="s-tt"))
        r2 = asyncio.run(execute_agent_tool(tool_name="ephemeral_team_spawn", args={"title": "Audit", "brief": "Check"}, agent_id="a1", session_id="s-tt"))
        r3 = asyncio.run(execute_agent_tool(tool_name="vision_analyze_image", args={"image_path": "img.png"}, agent_id="a1", session_id="s-tt"))

    assert r1["status"] == "success" and r1["source"] == "core" and mock_web.called
    assert r2["status"] == "success" and r2["source"] == "core" and mock_team.called
    assert r3["status"] == "success" and r3["source"] == "core" and mock_vis.called
    assert mock_tt.call_count == 3
