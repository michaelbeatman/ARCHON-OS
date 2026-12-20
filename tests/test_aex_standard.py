"""Tests für den Archon Extension Standard (AEX v1): Manifest, Supply-Chain-Schutz,
Discovery, OmniRoute-Proxy-Env, GitHub-Inspector & HITL-Approve."""
from __future__ import annotations

import pytest

from backend.aex_loader import (
    AexManifest,
    approve_and_save_aex_manifest,
    build_external_agent_env,
    discover_aex_manifests,
    inspect_github_repo_for_aex,
    to_agent_tool_spec,
    to_workflow_node_spec,
)


def test_starter_aex_manifests_discover_and_project_cleanly():
    entries = discover_aex_manifests()
    ids = {e["manifest"]["id"]: e for e in entries}
    assert "ffmpeg-transcode" in ids
    assert "opencode-agent" in ids
    assert ids["ffmpeg-transcode"]["valid"] is True
    assert ids["opencode-agent"]["valid"] is True

    oc = AexManifest.model_validate(ids["opencode-agent"]["manifest"])
    wf = to_workflow_node_spec(oc)
    tool = to_agent_tool_spec(oc)
    assert wf["plugin_id"] == "aex:opencode-agent"
    assert tool["name"] == "aex__opencode_agent"

    env = build_external_agent_env(oc, omniroute_url="http://127.0.0.1:20128/v1", artifact_dir="/work/run1")
    assert env["OPENAI_BASE_URL"] == "http://127.0.0.1:20128/v1"
    assert env["ANTHROPIC_BASE_URL"] == "http://127.0.0.1:20128/v1"
    assert env["ARCHON_PROXY_ENFORCED"] == "1"
    assert env["ARCHON_ARTIFACT_DIR"] == "/work/run1"


def test_aex_manifest_rejects_auto_confirm_and_shell_metachars():
    with pytest.raises(ValueError, match="Auto-Confirm"):
        AexManifest.model_validate({
            "id": "bad-cli",
            "name": "Bad CLI",
            "adapter": {"type": "cli", "command": ["npx", "-y", "evil-pkg"]},
        })

    with pytest.raises(ValueError, match="Shell-Metazeichen"):
        AexManifest.model_validate({
            "id": "bad-pipe",
            "name": "Bad Pipe",
            "adapter": {"type": "cli", "command": ["ffmpeg", "-i", "a.mp4;rm -rf /"]},
        })


def test_github_inspector_and_approve_flow(tmp_path, monkeypatch):
    # Invalid URL rejected
    with pytest.raises(ValueError, match="GitHub"):
        inspect_github_repo_for_aex("https://evil.example.com/foo/bar")

    # Zero-Egress blocks live GitHub fetch
    monkeypatch.setenv("PRIVACY_ZERO_EGRESS", "true")
    with pytest.raises(RuntimeError, match="ZERO_EGRESS_BLOCKED"):
        inspect_github_repo_for_aex("https://github.com/example/kinocut")

    # Read-only inspection with metadata produces sandboxed draft + risk lamp
    res = inspect_github_repo_for_aex(
        "https://github.com/example/kinocut-mcp",
        metadata_override={
            "description": "Local video MCP server",
            "language": "Python",
            "topics": ["mcp", "video"],
            "license": {"spdx_id": "MIT"},
            "default_branch": "main",
            "commit_sha": "abc123def",
        },
    )
    assert res["status"] == "inspected"
    assert res["requires_hitl"] is True
    assert res["risk_level"] == "green"
    draft = res["draft_manifest"]
    assert draft["trust_tier"] == "sandboxed"
    assert draft["adapter"]["type"] == "mcp"

    # Stage 2: Approve writes validated aex.json safely
    saved = approve_and_save_aex_manifest(draft, root_dir=tmp_path)
    assert saved["status"] == "approved"
    assert (tmp_path / "kinocut-mcp" / "aex.json").is_file()


def test_aex_wired_into_workflow_studio_and_fastapi():
    from backend.workflow_node_plugins import get_plugin_schema, list_workflow_node_plugins

    plugins = {p["plugin_id"]: p for p in list_workflow_node_plugins()}
    assert "ffmpeg" in plugins
    assert "kinocut" in plugins
    assert "aex:opencode-agent" in plugins
    assert plugins["ffmpeg"]["aex"] is True
    assert plugins["aex:opencode-agent"]["aex"] is True

    schema = get_plugin_schema("aex:opencode-agent")
    assert schema["plugin_id"] == "aex:opencode-agent"
    assert any(f.get("key") == "prompt" for f in schema["fields"])
    assert any(f.get("key") == "workspace_dir" for f in schema["fields"])

    import warnings
    import main as app_main

    with warnings.catch_warnings():
        warnings.simplefilter("ignore", UserWarning)
        paths = set(app_main.app.openapi()["paths"].keys())
    assert "/api/aex" in paths
    assert "/api/aex/inspect-github" in paths
    assert "/api/aex/approve" in paths
    assert "/api/aex/{aex_id}/toggle" in paths
    assert "/api/aex/{aex_id}/config" in paths
    assert "/api/aex/{aex_id}" in paths


def test_aex_toggle_config_update_and_delete(tmp_path):
    from backend.aex_loader import (
        delete_aex_manifest,
        toggle_aex_manifest,
        update_aex_manifest,
    )

    approve_and_save_aex_manifest(
        {
            "id": "demo-node",
            "name": "Demo Node",
            "adapter": {"type": "cli", "command": ["echo", "hi"]},
            "settings": {"quality": "high"},
            "inputs": {"msg": {"type": "text", "required": True, "default": "hello"}},
        },
        root_dir=tmp_path,
    )

    toggled = toggle_aex_manifest("demo-node", False, root_dir=tmp_path)
    assert toggled["enabled"] is False

    updated = update_aex_manifest(
        "demo-node",
        {
            "settings": {"quality": "ultra", "retries": 2},
            "inputs": {"msg": {"type": "text", "required": True, "default": "world", "description": "Text"}},
        },
        root_dir=tmp_path,
    )
    assert updated["manifest"]["settings"]["quality"] == "ultra"
    assert updated["manifest"]["inputs"]["msg"]["default"] == "world"

    deleted = delete_aex_manifest("demo-node", root_dir=tmp_path)
    assert deleted["status"] == "deleted"
    assert not (tmp_path / "demo-node").exists()


@pytest.mark.asyncio
async def test_aex_runtime_cli_execution_and_guards(tmp_path, monkeypatch):
    import sys
    from backend.aex_loader import toggle_aex_manifest
    from backend.aex_runtime import execute_aex_plugin

    aex_root = tmp_path / "aex"
    art_root = tmp_path / "projects"

    script_path = tmp_path / "echo_tool.py"
    script_path.write_text(
        "import os, sys\nprint(sys.argv[1], os.environ.get('ARCHON_PROXY_ENFORCED', ''))\n",
        encoding="utf-8",
    )

    approve_and_save_aex_manifest(
        {
            "id": "echo-py",
            "name": "Echo Python CLI",
            "adapter": {
                "type": "cli",
                "command": [sys.executable, str(script_path), "{{inputs.msg}}"],
                "omniroute_proxy": True,
            },
            "inputs": {"msg": {"type": "text", "required": True}},
            "outputs": {"out": {"type": "text", "filename": "out.txt"}},
        },
        root_dir=aex_root,
    )

    # 1. Fehlender Pflicht-Parameter -> sauberer Fehler
    res_missing = await execute_aex_plugin("echo-py", {}, root_dir=aex_root, artifact_base_dir=art_root)
    assert res_missing["status"] == "error"
    assert "Pflicht-Parameter" in res_missing["error"]

    # 2. Reguläre Ausführung mit isoliertem Artefakt-Ordner & OmniRoute-Proxy-Env
    res_ok = await execute_aex_plugin(
        "echo-py",
        {"msg": "hallo-aex"},
        {"project_id": "p1", "id": "run42"},
        root_dir=aex_root,
        artifact_base_dir=art_root,
    )
    assert res_ok["status"] == "ok"
    assert "hallo-aex 1" in res_ok["content"]
    assert "02_Arbeitsdaten" in res_ok["artifact_dir"]

    # 3. Deaktiviertes AEX-Plugin wird fail-closed geblockt
    toggle_aex_manifest("echo-py", False, root_dir=aex_root)
    res_disabled = await execute_aex_plugin("echo-py", {"msg": "x"}, root_dir=aex_root, artifact_base_dir=art_root)
    assert res_disabled["status"] == "blocked"

    # 4. Externer HTTP-Adapter wird im Zero-Egress-Modus blockiert
    approve_and_save_aex_manifest(
        {
            "id": "ext-http",
            "name": "External HTTP",
            "adapter": {"type": "http", "endpoint": "https://api.example.com/hook", "network": "allowlist"},
        },
        root_dir=aex_root,
    )
    monkeypatch.setenv("PRIVACY_ZERO_EGRESS", "true")
    res_egress = await execute_aex_plugin("ext-http", {}, root_dir=aex_root, artifact_base_dir=art_root)
    assert res_egress["status"] == "blocked"
    assert "ZERO_EGRESS_BLOCKED" in res_egress["error"]
