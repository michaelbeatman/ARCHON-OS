"""Tests für den Archon Extension Standard (AEX v1): Manifest, Supply-Chain-Schutz,
Discovery, OmniRoute-Proxy-Env, GitHub-Inspector & HITL-Approve."""
from __future__ import annotations

import json
import os

import pytest

from backend.arcx_loader import (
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
    assert "/api/aex/{aex_id}/readme" in paths
    assert "/api/aex/{aex_id}/credentials" in paths
    assert "/api/aex/{aex_id}/test" in paths
    assert "/api/aex/{aex_id}" in paths


def test_aex_toggle_config_update_and_delete(tmp_path):
    from backend.arcx_loader import (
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

    from backend.arcx_loader import toggle_aex_manifest
    from backend.arcx_runtime import execute_aex_plugin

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


def test_aex_v11_all_30_catalog_manifests_and_readmes_valid():
    from backend.arcx_loader import load_aex_readme

    entries = discover_aex_manifests()
    assert len(entries) >= 30
    invalid = [e for e in entries if not e.get("valid")]
    assert invalid == [], f"Ungültige AEX-Manifeste: {invalid}"
    by_id = {e["manifest"]["id"]: e for e in entries}

    # Core-Hooks, 4 ERP-Konnektoren, Audit-AEX & ROS2/MQTT/A2A vorhanden
    for expected in (
        "cost-guard",
        "security-audit-hook",
        "system-metrics",
        "erp-odoo",
        "erp-lexoffice",
        "erp-sevdesk",
        "erp-datev-zugferd",
        "okria-ocr",
        "scrapling-fetch",
        "timesfm-forecast",
        "ros2-robot-bridge",
        "mqtt-iot-bridge",
        "a2a-peer-agent",
    ):
        assert expected in by_id, f"Fehlende AEX-Extension: {expected}"
        assert by_id[expected]["readme_available"] is True

    rd = load_aex_readme("ros2-robot-bridge")
    assert "Supervisory Control" in rd["markdown"]


def test_aex_v11_core_hook_blocked_for_external_import():
    with pytest.raises(ValueError, match="core_hook"):
        approve_and_save_aex_manifest({
            "id": "evil-hook",
            "name": "Evil Hook",
            "builtin": False,
            "trust_tier": "sandboxed",
            "adapter": {"type": "core_hook", "core_plugin_id": "archon.security.audit_hook"},
        })


def test_aex_v11_credentials_vault_never_leaks_and_enforces_schema(tmp_path):
    from backend.arcx_loader import save_aex_credentials

    approve_and_save_aex_manifest(
        {
            "aex_version": "1.1",
            "id": "erp-demo",
            "name": "ERP Demo",
            "adapter": {"type": "http", "protocol": "rest", "auth_type": "bearer", "endpoint": "https://api.example.com/v1"},
            "credentials": [{"env_key": "DEMO_ERP_TOKEN", "label": "Demo Token", "required": True}],
        },
        root_dir=tmp_path,
    )
    env_file = tmp_path / ".env"
    with pytest.raises(ValueError, match="nicht deklariert"):
        save_aex_credentials("erp-demo", {"UNDECLARED_KEY": "abc"}, root_dir=tmp_path, env_path=env_file)

    res = save_aex_credentials("erp-demo", {"DEMO_ERP_TOKEN": "placeholder-token-123"}, root_dir=tmp_path, env_path=env_file)
    assert res["credential_status"][0]["configured"] is True
    assert "placeholder-token-123" not in str(res)


def _demo_with_key(root):
    approve_and_save_aex_manifest(
        {"aex_version": "1.1", "id": "key-demo", "name": "Demo", "adapter": {"type": "http", "protocol": "rest", "endpoint": "https://api.example.com/v1"},
         "credentials": [{"env_key": "DEMO_KEY", "label": "Schlüssel", "required": True}]}, root_dir=root)


def test_keys_go_to_their_own_file_and_hermes_env_stays_untouched(tmp_path, monkeypatch):
    from backend import arcx_loader

    _demo_with_key(tmp_path)
    hermes, own = tmp_path / "hermes.env", tmp_path / "data" / "arcx_keys.env"
    hermes.write_text("DEMO_KEY=alt\nANDERER=1\n", encoding="utf-8")
    monkeypatch.setattr(arcx_loader, "ENV_FILE_PATH", hermes)
    monkeypatch.setattr(arcx_loader, "KEY_FILE_PATH", own)
    monkeypatch.setenv("DEMO_KEY", "")
    manifest = arcx_loader.AexManifest.model_validate(json.loads(next((tmp_path / "key-demo").glob("*.json")).read_text(encoding="utf-8")))
    assert arcx_loader.resolve_aex_credential_values(manifest) == {"DEMO_KEY": "alt"}
    assert arcx_loader.save_aex_credentials("key-demo", {"DEMO_KEY": "neu"}, root_dir=tmp_path)["credential_status"][0]["configured"]
    monkeypatch.setenv("DEMO_KEY", "")  # wie nach einem Neustart
    assert arcx_loader.resolve_aex_credential_values(manifest) == {"DEMO_KEY": "neu"}
    assert hermes.read_text(encoding="utf-8") == "DEMO_KEY=alt\nANDERER=1\n" and [f.name for f in own.parent.iterdir()] == ["arcx_keys.env"]
    assert os.name == "nt" or own.stat().st_mode & 0o777 == 0o600


def test_a_key_that_cannot_be_written_is_reported_and_not_used(tmp_path, monkeypatch):
    from fastapi import HTTPException

    from archon.routers import arcx as router
    from backend import arcx_loader

    _demo_with_key(tmp_path)
    blocked = tmp_path / "datei"
    blocked.write_text("", encoding="utf-8")
    monkeypatch.setattr(arcx_loader, "AEX_ROOT_DIR", tmp_path)
    monkeypatch.setattr(arcx_loader, "KEY_FILE_PATH", blocked / "arcx_keys.env")
    monkeypatch.setattr(router, "require_admin_or_503", lambda _request: None)
    monkeypatch.setenv("DEMO_KEY", "")
    with pytest.raises(HTTPException) as caught:
        router.api_save_aex_credentials("key-demo", None, router.SaveAexCredentialsRequest(secrets={"DEMO_KEY": "neu"}))
    assert caught.value.status_code == 500 and "nicht gespeichert" in caught.value.detail and not os.environ["DEMO_KEY"]


@pytest.mark.asyncio
async def test_aex_v11_ros2_safety_gate_mqtt_packets_and_a2a(tmp_path):
    from backend.arcx_runtime import build_mqtt_publish_packets, execute_aex_plugin

    # 1) ROS 2 physical_actuation: Dry-Run erlaubt, Live ohne HITL+Passkey hart blockiert
    sim_res = await execute_aex_plugin(
        "ros2-robot-bridge",
        {"msg": {"x": 1.0, "y": 2.0}},
        dry_run=True,
        artifact_base_dir=tmp_path,
    )
    assert sim_res["status"] == "ok"
    assert sim_res["simulation_mode"] is True

    # Temporäre aktivierte Kopie für Live-Block-Test
    approve_and_save_aex_manifest(
        {
            "aex_version": "1.1",
            "id": "ros2-live-test",
            "name": "ROS2 Live Test",
            "enabled": True,
            "adapter": {"type": "ros2", "protocol": "rosbridge", "endpoint": "ws://127.0.0.1:9090", "network": "local"},
            "safety": {"side_effects": "physical_actuation"},
            "inputs": {"msg": {"type": "json", "required": True}},
        },
        root_dir=tmp_path,
    )
    blocked = await execute_aex_plugin(
        "ros2-live-test",
        {"msg": {"x": 1.0}},
        root_dir=tmp_path,
        artifact_base_dir=tmp_path,
    )
    assert blocked["status"] == "blocked"
    assert blocked["error_code"] == "PHYSICAL_ACTUATION_GATE_REQUIRED"

    # 2) MQTT v3.1.1 Paket-Encoder + Dry-Run
    p_conn, p_pub, p_disc = build_mqtt_publish_packets(client_id="archon-test", topic="archon/test", payload=b"hello")
    assert p_conn[0] == 0x10 and p_pub[0] == 0x30 and p_disc == b"\xe0\x00"
    mqtt_res = await execute_aex_plugin("mqtt-iot-bridge", {"payload": {"temp": 21.5}}, dry_run=True, artifact_base_dir=tmp_path)
    assert mqtt_res["status"] == "ok" and mqtt_res["adapter"] == "mqtt"

    # 3) A2A Dry-Run
    a2a_res = await execute_aex_plugin("a2a-peer-agent", {"prompt": "Status prüfen"}, dry_run=True, artifact_base_dir=tmp_path)
    assert a2a_res["status"] == "ok" and a2a_res["adapter"] == "a2a"


def test_archon_nexus_registry_load_install_and_tamper_detection(tmp_path):
    import json

    from backend.arcx_loader import install_from_nexus_registry, load_nexus_registry

    cat = load_nexus_registry()
    assert cat["registry"] == "ARCHON-NEXUS"
    assert cat["count"] >= 27
    ids = {e["id"] for e in cat["extensions"]}
    # Interne core_hooks dürfen NICHT in der öffentlichen Nexus-Registry stehen
    assert "cost-guard" not in ids
    assert "security-audit-hook" not in ids
    # ERP, OCR, ROS2 & MQTT müssen enthalten sein
    for expected in ("erp-odoo", "erp-lexoffice", "okria-ocr", "ros2-robot-bridge", "mqtt-iot-bridge"):
        assert expected in ids

    # Saubere Installation in ein temporäres Zielverzeichnis
    installed = install_from_nexus_registry("erp-odoo", target_root=tmp_path)
    assert installed["status"] == "installed"
    assert (tmp_path / "erp-odoo" / "aex.json").is_file()
    assert (tmp_path / "erp-odoo" / "README.md").is_file()

    # SHA-256-Manipulationserkennung (fail-closed)
    fake_nexus = tmp_path / "fake_nexus"
    (fake_nexus / "extensions" / "erp-odoo").mkdir(parents=True)
    mf_src = json.loads((tmp_path / "erp-odoo" / "aex.json").read_text(encoding="utf-8"))
    (fake_nexus / "extensions" / "erp-odoo" / "arcx.json").write_text(json.dumps(mf_src), encoding="utf-8")
    (fake_nexus / "registry.json").write_text(
        json.dumps({"registry": "ARCHON-NEXUS", "extensions": [{"id": "erp-odoo", "sha256": "0" * 64}]}),
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="SHA-256"):
        install_from_nexus_registry("erp-odoo", local_dir=fake_nexus, target_root=tmp_path / "dest")


def test_arcx_ui_surfaces_discovery_and_opt_in_install(tmp_path):
    from backend.arcx_loader import discover_ui_surfaces, install_from_nexus_registry

    surfaces = discover_ui_surfaces()
    by_id = {s["id"]: s for s in surfaces}
    assert "n8n-webhook" in by_id
    assert by_id["n8n-webhook"]["slot"] == "operations_tab"
    assert by_id["n8n-webhook"]["embed_mode"] == "native_route"
    assert "core-obsidian-vault" in by_id
    assert by_id["core-obsidian-vault"]["route"] == "/library"
    assert "comfyui" in by_id
    assert by_id["comfyui"]["embed_mode"] == "iframe_sandbox"
    # ComfyUI ist standardmäßig Opt-In (aus)
    assert by_id["comfyui"]["active"] is False

    # Installation aus ARCHON-NEXUS mit explizitem UI-Surface Opt-In
    install_from_nexus_registry(
        "comfyui",
        enable_ui_surface=True,
        ui_surface_slot="sidebar",
        target_root=tmp_path,
    )
    installed_surfaces = discover_ui_surfaces(root_dir=tmp_path)
    assert len(installed_surfaces) == 1
    assert installed_surfaces[0]["surface_enabled"] is True
    assert installed_surfaces[0]["slot"] == "sidebar"
    assert installed_surfaces[0]["embed_mode"] == "iframe_sandbox"
    assert installed_surfaces[0]["route"] == "/ext/comfyui"
