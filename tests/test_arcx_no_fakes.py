"""Erkennt Attrappen unter den mitgelieferten ARCX-Bausteinen: Manifeste, die etwas versprechen, das kein Code einlöst."""
from __future__ import annotations

import asyncio
import importlib
import inspect
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

import backend.workflow_node_plugins as wnp
from backend import media_cut
from backend.arcx_loader import AexManifest, discover_aex_manifests, toggle_aex_manifest
from backend.arcx_runtime import execute_aex_plugin
from backend.delegation_isolation import PolicyEngine
from backend.workflow_nodes.plugin_nodes import execute_plugin_node

ROOT = Path(__file__).resolve().parents[1]
RAW = {p.parent.name: json.loads(p.read_text(encoding="utf-8")) for p in sorted((ROOT / "plugins" / "arcx").glob("*/arcx.json"))}
MANIFESTS = {k: AexManifest.model_validate(v) for k, v in RAW.items()}
USABLE = {k: m for k, m in MANIFESTS.items() if m.verification.state != "broken"}
# Der allgemeine HTTP-Umschlag {"inputs", "settings", ...} ist Archons eigenes Format. Kein fremdes Programm versteht ihn.
OWN_PROTOCOLS = {"jsonrpc", "graphql"}


@pytest.mark.parametrize("aex_id", RAW)
def test_manifest_has_no_unknown_fields_and_says_how_far_it_was_checked(aex_id):
    unknown = set(RAW[aex_id]) - set(AexManifest.model_fields)
    unknown |= {f"adapter.{k}" for k in set(RAW[aex_id]["adapter"]) - set(type(MANIFESTS[aex_id].adapter).model_fields)}
    unknown |= {f"safety.{k}" for k in set(RAW[aex_id].get("safety") or {}) - set(type(MANIFESTS[aex_id].safety).model_fields)}
    assert not unknown, f"Diese Felder liest niemand: {unknown}"
    check = MANIFESTS[aex_id].verification
    assert check.state, "verification.state fehlt: real, simulated oder broken"
    assert check.state != "broken" or (check.note and not RAW[aex_id].get("enabled", True))


@pytest.mark.parametrize("aex_id", USABLE)
def test_code_behind_the_manifest_exists(aex_id):
    manifest = USABLE[aex_id]
    adapter = manifest.adapter
    if adapter.type == "python_module":
        module = importlib.import_module(adapter.module_path)
        if "workflow_node" in manifest.expose_as:
            assert callable(getattr(module, "run_aex", None)), f"{adapter.module_path} hat kein run_aex()"
        if adapter.module_path == "backend.arcx_core_nodes":
            node = manifest.settings["workflow_node"]
            assert node == manifest.workflow_node_id
            assert node in wnp._CORE_HANDLERS or (ROOT / "plugins" / "workflow_nodes" / f"{node}.json").is_file()
    elif adapter.type == "core_hook":
        found = [json.loads(p.read_text(encoding="utf-8"))["id"] for p in (ROOT / "plugins").glob("*/plugin.json")]
        assert adapter.core_plugin_id in found
    elif adapter.type == "http":
        assert adapter.protocol in OWN_PROTOCOLS, "Der allgemeine HTTP-Umschlag erreicht kein fremdes Programm"
    elif adapter.type == "cli":
        assert adapter.protocol, "Kommandozeilen-Bausteine brauchen einen Treiber, der Programm und Anmeldung prüft"


@pytest.mark.parametrize("aex_id", USABLE)
def test_settings_are_read_by_the_code(aex_id):
    manifest = USABLE[aex_id]
    adapter = manifest.adapter
    if adapter.module_path == "backend.arcx_core_nodes":
        spec = wnp.CORE_NODE_PLUGINS.get(manifest.settings["workflow_node"]) or {}
        assert set(manifest.settings) <= {p["key"] for p in spec.get("params_schema") or []} | {"workflow_node"}
        return
    if adapter.type == "python_module":
        files = [Path(inspect.getfile(importlib.import_module(adapter.module_path)))]
        package = adapter.module_path.split(".")[1]
        if package in ("arcx_connectors", "arcx_local", "arcx_media"):
            files += (ROOT / "backend" / package).glob("*.py")
    elif adapter.type == "core_hook":
        files = [*(ROOT / "plugins").glob("*/plugin.py")]
    else:
        files = [ROOT / "backend" / "arcx_runtime.py", *(ROOT / "backend").glob("arcx_harness*.py")]
    code = "\n".join(p.read_text(encoding="utf-8") for p in files)
    unread = [k for k in manifest.settings if not re.search(rf"[\"']{re.escape(k)}[\"']", code)]
    assert not unread, f"Diese Einstellungen haben keine Wirkung: {unread}"


@pytest.mark.parametrize("aex_id", [k for k, m in USABLE.items() if "workflow_node" in m.expose_as])
def test_workflow_step_is_not_silently_blocked_by_the_file_jail(aex_id):
    manifest = USABLE[aex_id]
    node = (manifest.workflow_node_id or f"aex:{aex_id}").lower()
    spec = wnp.CORE_NODE_PLUGINS.get(node) or {"params_schema": [{"key": k, "default": v.default} for k, v in manifest.inputs.items()]}
    args = {p["key"]: p.get("default") or "wert" for p in spec["params_schema"]}
    assert PolicyEngine._enforce_file_jail(f"node_plugin:{node}", args, wnp._BUILTIN_PATH_ARGS.get(node)) is None


@pytest.mark.parametrize("aex_id", [k for k, m in USABLE.items() if m.adapter.type != "core_hook"])
def test_dry_run_says_that_nothing_happened(aex_id, tmp_path):
    res = asyncio.run(execute_aex_plugin(aex_id, {}, dry_run=True, artifact_base_dir=tmp_path))
    assert "nichts" in res["content"] and "nicht geprüft" in res["content"], res


def test_broken_blocks_cannot_start_and_cannot_be_switched_on(tmp_path):
    broken = [k for k, m in MANIFESTS.items() if m.verification.state == "broken"]
    offered = {p["plugin_id"] for p in wnp.list_workflow_node_plugins()}
    for aex_id in broken:
        assert asyncio.run(execute_aex_plugin(aex_id, {}, dry_run=True, artifact_base_dir=tmp_path))["error_code"] == "NOT_WORKING"
        assert f"aex:{aex_id}" not in offered
        target = tmp_path / "arcx" / aex_id
        target.mkdir(parents=True)
        (target / "arcx.json").write_text(json.dumps(RAW[aex_id]), encoding="utf-8")
        with pytest.raises(ValueError, match="funktioniert noch nicht"):
            toggle_aex_manifest(aex_id, True, root_dir=tmp_path / "arcx")
    assert all(e["valid"] for e in discover_aex_manifests())


def test_datei_jail_still_guesses_for_unknown_blocks_and_checks_declared_paths():
    unknown = PolicyEngine._enforce_file_jail("node_plugin:fremd", {"location": "../.env"})
    assert unknown and unknown["gate"] == "path_jail_no_path_arg"
    declared = PolicyEngine._enforce_file_jail("node_plugin:kinocut", {"source_video": "/app/.env"}, ("source_video",))
    assert declared and declared["gate"] == "rbac_jail"


# --- Verhalten im Workflow ---------------------------------------------------------------------------------------------


@pytest.fixture
def step(tmp_path, monkeypatch):
    monkeypatch.setattr("backend.tool_runtime.enforce_tool_execution", lambda **_kw: {"allowed": True})
    monkeypatch.setattr(wnp, "_showroom_media_dir", lambda *_a: str(tmp_path))
    monkeypatch.setattr(wnp, "_safe_media_input_path", lambda p: str(p))
    monkeypatch.setattr("backend.arcx_feed_reader.strict_privacy", lambda: False)

    def _go(kind, params):
        seen = []
        node = {"id": "s1", "plugin_params": params}
        res = asyncio.run(execute_plugin_node(
            node=node, upstream={}, node_type=kind, kanban_task_id="t",
            kanban_update=lambda _task, status, **_kw: seen.append(status)))
        return res, seen[-1]

    return _go


def test_step_without_program_or_key_is_not_done(step, monkeypatch):
    for name in ("SUNO_API_KEY", "SUNO_API_ENDPOINT"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setattr(wnp.shutil, "which", lambda _name: None)
    for kind, params in (("suno", {"prompt": "x"}), ("tts", {"text": "Hallo"}), ("ffmpeg", {"input_path": "a.mp4"})):
        res, card = step(kind, params)
        assert (res["status"], card) == ("error", "blocked"), kind
        assert "nichts ausgeführt" in res["error"]


def test_failed_core_step_is_reported_as_failed(step, monkeypatch):
    async def broken(*_a):
        return {"status": "error", "error": "kaputt", "content": ""}

    monkeypatch.setitem(wnp._CORE_HANDLERS, "tts", broken)
    res, card = step("tts", {"text": "Hallo"})
    assert (res["status"], card) == ("error", "blocked")
    assert "kaputt" in res["error"]


def test_tts_never_calls_mp3_a_wav_and_refuses_too_long_text(step, monkeypatch, tmp_path):
    calls = []

    def fake(cmd, **_kw):
        calls.append(cmd)
        out = cmd[-1].removeprefix("--write-media=")
        Path(out).write_bytes(b"ton")
        return subprocess.CompletedProcess(cmd, 0, "", "")

    monkeypatch.setattr(wnp.shutil, "which", lambda name: name)
    monkeypatch.setattr(wnp.subprocess, "run", fake)
    res, _ = step("tts", {"text": "Hallo", "output_format": "wav", "rate": "-10%"})
    assert res["status"] == "success" and res["audio_path"].endswith(".wav")
    assert [c[0] for c in calls] == ["edge-tts", "ffmpeg"] and "--rate=-10%" in calls[0]
    assert not list(tmp_path.glob("*.wav.mp3"))
    res, _ = step("tts", {"text": "x" * 50_001})
    assert res["status"] == "error" and len(calls) == 2


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="ffmpeg fehlt")
def test_kinocut_really_cuts_a_video(step, tmp_path):
    source = tmp_path / "quelle.mp4"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc=s=320x180:d=12:r=10", str(source)], check=True)
    res, card = step("kinocut", {"source_video": str(source), "clip_count": 2, "min_duration_sec": 2, "max_duration_sec": 3, "aspect_ratio": "1:1"})
    assert (res["status"], card, res["clip_count"]) == ("success", "done", 2)
    cut = sorted(tmp_path.glob("kinocut_*.mp4"))
    assert len(cut) == 2 and all(2.5 < media_cut.duration(str(c)) < 3.6 for c in cut)
    assert res["video_path"] == str(cut[0])  # der naechste Schritt braucht den Pfad im Original


def test_clip_plan_prefers_the_end_of_a_pause():
    assert media_cut.plan_clips(100, 3, 10, 20, [35.0, 70.0]) == [(0, 20), (35.0, 20), (70.0, 20)]
    assert media_cut.plan_clips(30, 5, 20, 58, []) == [(0, 30.0)]


def test_n8n_receivers_answer_through_their_response_node():
    for flow in json.loads((ROOT / "scripts" / "n8n_workflows_bundle.json").read_text(encoding="utf-8")):
        kinds = {n["type"] for n in flow["nodes"]}
        for node in flow["nodes"]:
            if node["type"].endswith(".webhook"):
                mode = node["parameters"].get("responseMode", "onReceived")
                assert mode in {"onReceived", "lastNode", "responseNode"}, flow["name"]
                assert mode != "responseNode" or "n8n-nodes-base.respondToWebhook" in kinds
