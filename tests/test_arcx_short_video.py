"""Baustein "short-video" mit echtem ffmpeg und die Vorlage "Aus Notizen ein Kurzvideo" von der Notiz bis zum Upload."""
from __future__ import annotations

import base64
import json
import shutil
import subprocess

import pytest

from backend import arcx_runtime, workflow_node_plugins
from backend import role_budget_engine as budget
from backend import short_video_upload as upload
from backend.arcx_local import short_video
from backend.dag_execution import default_agent_node_executor
from backend.dag_run import run_workflow_dag
from backend.node_plugin_params import resolve_upstream_templates
from backend.workflow_node_plugins import validate_node_config
from backend.workflow_templates import _build_dag_def_from_template, get_workflow_template
from tests.test_arcx_no_fakes import MANIFESTS

pytestmark = pytest.mark.skipif(not shutil.which("ffmpeg"), reason="ffmpeg fehlt")


def _make(target, *args):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *args, str(target)], check=True, timeout=60)
    return str(target)


@pytest.fixture
def media(tmp_path, monkeypatch):
    monkeypatch.setattr("backend.arcx_harness.workspace_roots", lambda: [tmp_path])
    clip = ("-f", "lavfi", "-i", "color=c={}:s=320x240:d={}:r=10", "-pix_fmt", "yuv420p")
    tone = ("-f", "lavfi", "-i", "sine=frequency={}:duration={}")
    return {
        "clip_1_path": _make(tmp_path / "rot.mp4", *(a.format("red", 1) for a in clip)),
        "clip_2_path": _make(tmp_path / "blau.mp4", *(a.format("blue", 3) for a in clip)),
        "voice_path": _make(tmp_path / "stimme.wav", *(a.format(300, 2) for a in tone)),
        "music_path": _make(tmp_path / "musik.wav", *(a.format(900, 1) for a in tone)),
    }


def _probe(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration", "-of", "json", path],
                         capture_output=True, text=True, check=True).stdout
    data = json.loads(out)
    return float(data["format"]["duration"]), {s["codec_type"]: (s.get("width"), s.get("height")) for s in data["streams"]}


def _colour(path, second):
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-ss", str(second), "-i", path, "-frames:v", "1", "-vf", "scale=1:1",
                          "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
    return "rot" if raw[0] > raw[2] else "blau"


async def test_voice_sets_the_length_and_clips_keep_their_share(media, tmp_path):
    res = await short_video.run_aex({**media, "subtitle_text": "Hallo {Welt}, wie geht es dir?"}, {}, str(tmp_path))
    assert res["status"] == "ok", res
    seconds, streams = _probe(res["video_path"])
    assert seconds == pytest.approx(2.6, abs=0.15) and streams["video"] == (1080, 1920) and "audio" in streams
    assert [_colour(res["video_path"], at) for at in (0.2, 1.0, 2.4)] == ["rot", "blau", "blau"]


async def test_music_alone_uses_the_clip_length(media, tmp_path):
    res = await short_video.run_aex({**media, "voice_path": ""}, {}, str(tmp_path))
    assert _probe(res["video_path"])[0] == pytest.approx(4.0, abs=0.15)


@pytest.mark.parametrize("change", [
    {"clip_1_path": "", "clip_2_path": ""}, {"voice_path": "", "music_path": ""}, {"music_volume": "2"},
    {"clip_1_path": "/etc/passwd"}, {"music_path": "{{upstream.ks_music.audio_path}}"}])
async def test_bad_input_makes_no_video(media, tmp_path, change):
    res = await short_video.run_aex({**media, **change}, {}, str(tmp_path / "aus"))
    assert res["status"] == "error" and res["error_code"] == "INPUT_INVALID" and not (tmp_path / "aus").exists()


def _template() -> dict:
    template = get_workflow_template("notizen_kurzvideo")
    assert template
    return template


def _collector(sent: list, pick):
    def send(video, meta):
        sent.append(pick(video, meta))
        return {"video_id": "abc", "ai_label": True}

    return send


def test_template_fits_the_blocks_and_every_paid_step_waits():
    nodes = {n["id"]: n for n in _template()["nodes"]}
    fields = nodes["ks_script"]["output_schema"]["required"]
    upstream = {"ks_script": {"parsed_output": {k: f"wert {k}" for k in fields}}, "ks_voice": {"audio_path": "/v.mp3"},
                "ks_music": {"audio_path": "/m.mp3"}, **{f"ks_clip_{i}": {"video_path": f"/{i}.mp4"} for i in (1, 2, 3)}}
    for node in nodes.values():
        if "plugin_params" not in node:
            continue
        params = node["plugin_params"]
        if node["type"].startswith("aex:"):  # Ausgeschaltete Bausteine kennt der Planer nicht, daher das Manifest.
            assert set(params) <= set(MANIFESTS[node["type"][4:]].inputs), node["id"]
        else:
            assert not validate_node_config(node["type"], params), node["id"]
        seen = {k: v for k, v in upstream.items() if k in node["depends_on"]}
        assert "{{upstream" not in json.dumps(resolve_upstream_templates(params, seen)), node["id"]
        assert node["require_hitl"] is (node["type"] == "aex:google-media")
    assert nodes["ks_upload"]["require_hitl"] is True


async def test_upload_of_a_finished_file_needs_approval_and_happens_once(media, monkeypatch):
    sent: list = []
    monkeypatch.setattr(upload, "_send", _collector(sent, lambda video, meta: (video.name, meta["title"])))
    upstream = {"ks_cut": {"video_path": media["clip_1_path"]}, "ks_script": {"parsed_output": {
        "titel": "Kardamom", "beschreibung": "Text", "hashtags": "#a #b"}}}

    async def go(**node):
        return await upload.execute_upload_node({"id": "ks_upload", **node}, upstream, None, lambda *a, **k: None)

    assert (await go())["uploaded"] is False and not sent
    assert (await go(hitl_approved=True))["uploaded"] is True
    assert "abc" in (await go(hitl_approved=True))["content"] and sent == [("rot.mp4", "Kardamom")]


async def test_switched_off_block_fails_instead_of_being_played_by_a_model():
    res = await default_agent_node_executor({"id": "x", "type": "aex:google-media", "agent_id": "default"}, {})
    assert res["status"] == "error" and "ausgeschaltet" in res["error"]


async def test_whole_template_from_note_to_upload(media, tmp_path, monkeypatch):
    """Nur Google, das Sprachmodell, die Stimme und YouTube sind nachgestellt."""
    (tmp_path / "vault").mkdir()
    (tmp_path / "vault" / "kardamom.md").write_text("Kardamom wächst in Guatemala.", encoding="utf-8")
    clip = base64.b64encode((tmp_path / "blau.mp4").read_bytes()).decode()
    song = base64.b64encode(open(_make(tmp_path / "m.mp3", "-f", "lavfi", "-i", "sine=duration=1"), "rb").read()).decode()
    prompts: list = []
    sent: list = []

    def google(url, *, data=None, **_kw):
        body = json.loads(data)
        prompts.append(body["input"])
        part = {"type": "audio", "data": song} if "lyria" in body["model"] else {"type": "video", "data": clip}
        return 200, {}, json.dumps({"id": "i", "status": "completed", "steps": [{"type": "model_output", "content": [part]}]}).encode()

    roots = [tmp_path, arcx_runtime.WORKSPACE_DIR / "agent_workspace"]
    monkeypatch.setattr("backend.arcx_harness.workspace_roots", lambda: roots)
    monkeypatch.setattr("utils.safe_http.safe_http_request", google)
    monkeypatch.setattr("backend.arcx_media._strict_privacy", lambda: False)
    monkeypatch.setattr("backend.daily_budget._budget_config", lambda: {"daily_budget": 50})
    monkeypatch.setattr(budget, "budget_bank", budget.BudgetBank(db_path=str(tmp_path / "budget.db")))
    monkeypatch.setattr("backend.post_task_pipeline.get_vault_dir", lambda: str(tmp_path / "vault"))
    monkeypatch.setattr("backend.workflow_node_plugins._showroom_media_dir", lambda *_a, **_k: str(tmp_path))
    monkeypatch.setenv("GEMINI_API_KEY", "geheim")
    monkeypatch.setattr(upload, "_send", _collector(sent, lambda video, _meta: _probe(str(video))[0]))
    load = arcx_runtime._load_manifest_by_id
    monkeypatch.setattr(arcx_runtime, "_load_manifest_by_id", lambda i, *a, **k: load(i, *a, **k).model_copy(update={"enabled": True}))
    real = workflow_node_plugins.get_workflow_node_plugin

    def switched_on(kind):
        return real(kind) or kind.startswith("aex:") and {**(real("aex:core-obsidian-vault") or {}), "plugin_id": kind, "aex_id": kind[4:], "params_schema": []} or None

    monkeypatch.setattr(workflow_node_plugins, "get_workflow_node_plugin", switched_on)

    async def step(node, upstream):
        if node["id"] == "ks_script":
            assert "Guatemala" in upstream["ks_notes"]["content"]
            return {"status": "success", "content": "{}", "parsed_output": {
                "titel": "Kardamom", "sprechtext": "Kennst du Kardamom?", "clip_1": "a/b", "clip_2": "c", "clip_3": "d",
                "musik": "e", "beschreibung": "f", "hashtags": "#g"}}
        if node["id"] == "ks_voice":
            return {"status": "success", "content": "x", "audio_path": media["voice_path"]}
        return await default_agent_node_executor(node, upstream)

    dag = _build_dag_def_from_template(_template(), {"topic": "Kardamom", "audience": "x"}, {})
    paid = [n["id"] for n in dag["nodes"] if n.get("require_hitl")]
    res = await run_workflow_dag(dag, executor_fn=step, run_id="kurz", gate_approvals=dict.fromkeys(paid, True), db_path=str(tmp_path / "dag.db"))
    assert res["status"] == "completed", {k: v["error"] for k, v in res["outputs"].items() if isinstance(v, dict) and v.get("error")}
    assert sorted(prompts) == ["a/b", "c", "d", "e\nInstrumental only, no vocals."]
    assert sent == [pytest.approx(2.6, abs=0.15)]
