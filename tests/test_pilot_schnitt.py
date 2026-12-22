"""Kurzvideo-Schnitt: Die Stimme gibt den Takt vor, fehlendes Material bleibt sichtbar."""
import asyncio
import json
import shutil
import subprocess

import pytest

from backend import for_you, voiceover_render, voiceover_studio
from backend import short_video_cut as cut

RUN = "wf-kurzvideo_pi-abc123"
SCRIPT = {
    "titel": "Mandeln",
    "einstiege": ["Nur drei Zutaten."],
    "szenen": [{"sprechtext": "Nur drei Zutaten. Mehr nicht."}, {"sprechtext": "Welche Sorte magst du?"}],
}
needs_ffmpeg = pytest.mark.skipif(not (shutil.which("ffmpeg") and shutil.which("ffprobe")), reason="ffmpeg fehlt")


@pytest.fixture()
def session(tmp_path, monkeypatch):
    monkeypatch.setattr(voiceover_studio, "VOICEOVER_SESSIONS_DIR", tmp_path / "sessions")
    monkeypatch.setattr(voiceover_render, "SHORTS_INBOX_DIR", tmp_path / "shorts")
    return for_you.prepare_session(RUN, "Mandeln", SCRIPT)


def _ffmpeg(*args):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *args], check=True)


def _voice(session, voices):
    sdir = voiceover_studio.VOICEOVER_SESSIONS_DIR / session["session_id"]
    for take, seconds in zip(session["takes"], voices):
        name = f"{take['id']}.wav"
        _ffmpeg("-f", "lavfi", "-i", f"sine=440:duration={seconds}", "-ar", "48000", str(sdir / name))
        take.update(audio_file=name, duration_sec=seconds, trim_end_sec=seconds)
    (sdir / "session.json").write_text(json.dumps(session), encoding="utf-8")


def _clip(session, scene, seconds, size):
    folder = for_you.clips_dir(session)
    folder.mkdir(parents=True, exist_ok=True)
    _ffmpeg("-f", "lavfi", "-i", f"testsrc=duration={seconds}:size={size}:rate=24", "-pix_fmt", "yuv420p",
            str(folder / f"szene_{scene:02d}.mp4"))


def _run_node():
    return asyncio.run(cut.execute_cut_node({"id": "kv_cut", "_dag_run_id": RUN}, None, lambda *a, **k: None))


def test_captions_follow_the_voice():
    assert cut.caption_chunks("Nur drei Zutaten. Und dann rühren, rühren, bis der Zucker wieder schmilzt!") == [
        "Nur drei Zutaten.", "Und dann rühren,", "rühren, bis der Zucker", "wieder schmilzt!",
    ]
    ass = cut.build_captions([{"text": "Eins. {Zwei}.", "start_sec": 1.0, "end_sec": 3.0}])
    events = [line for line in ass.splitlines() if line.startswith("Dialogue")]
    assert events[0].startswith("Dialogue: 0,0:00:01.00,") and "0:00:03.00" in events[-1]
    assert "{" not in "".join(events)


def test_scene_lengths_add_up_without_drift():
    segments = [{"start_sec": i * 1.017} for i in range(8)]
    frames = cut.scene_frames(segments, 8 * 1.017)
    assert sum(frames) == round((8 * 1.017 + cut.TAIL_SEC) * cut.FPS)


def test_missing_material_is_named_and_does_not_stop_the_run(session):
    out = _run_node()
    assert out["status"] == "success" and out["video_ready"] is False
    assert "Stimme in Szene 1, 2 und Clip in Szene 1, 2" in out["content"]
    assert for_you.video_info(session) is None


@needs_ffmpeg
def test_video_is_as_long_as_the_voice(session):
    _voice(session, (2.0, 3.0))
    _clip(session, 1, 6, "1280x720")  # Querformat und zu lang
    _clip(session, 2, 1, "360x640")  # zu kurz: langsamer, danach Standbild
    out = _run_node()
    assert out["video_ready"] is True, out["content"]
    assert out["still_scenes"] == [2] and "Szene 2" in out["content"]

    video = for_you.resolve_clip(session, out["file"])
    probe = json.loads(subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,width,height,duration", "-of", "json", str(video)],
        capture_output=True, text=True, check=True).stdout)["streams"]
    picture = next(s for s in probe if s["codec_type"] == "video")
    sound = next(s for s in probe if s["codec_type"] == "audio")
    # 2 s + 0,3 s Pause + 3 s + 0,6 s Ausklang
    assert (picture["width"], picture["height"]) == (1080, 1920)
    assert float(picture["duration"]) == pytest.approx(5.9, abs=0.05)
    assert float(sound["duration"]) == pytest.approx(5.9, abs=0.1)
    assert not list(video.parent.glob(".fertig*"))


@needs_ffmpeg
def test_broken_clip_keeps_the_previous_video(session):
    _voice(session, (1.0, 1.0))
    for scene in (1, 2):
        _clip(session, scene, 2, "360x640")
    assert _run_node()["video_ready"] is True
    before = for_you.video_info(session)
    (for_you.clips_dir(session) / "szene_02.mp4").write_bytes(b"kaputt")
    out = _run_node()
    assert out["video_ready"] is False and "Clip zu Szene 2" in out["content"]
    assert for_you.video_info(session) == before
