"""Tests fuer das persistente 3-Spur VoiceOver-Studio (Mini-DAW) in backend/voiceover_studio.py."""
from __future__ import annotations

import json
import math
import shutil
import struct
import wave
from pathlib import Path

import pytest

from backend.voiceover_studio import (
    delete_audio_item,
    list_sessions,
    load_or_create_session,
    render_session_mix,
    resolve_session_audio_file,
    save_take_audio,
    save_track_audio,
    split_script_into_takes,
    update_session_meta,
)


def _make_sine_wav(duration_sec: float = 0.6, freq: float = 440.0, rate: int = 48000) -> bytes:
    import io

    buf = io.BytesIO()
    n_frames = int(duration_sec * rate)
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(rate)
        frames = bytearray()
        for i in range(n_frames):
            val = int(12000 * math.sin(2.0 * math.pi * freq * i / rate))
            frames.extend(struct.pack("<h", val))
        wf.writeframes(bytes(frames))
    return buf.getvalue()


def test_split_script_into_takes():
    takes = split_script_into_takes(
        "Wusstest du das? Alte Winter-Rezepte nutzen Thymian und Ingwer. Probiere es aus!"
    )
    assert len(takes) >= 2
    assert "Wusstest du das?" in takes[0]


def test_persistent_session_never_overwrites_recordings(tmp_path: Path):
    if not shutil.which("ffmpeg"):
        pytest.skip("ffmpeg nicht installiert")

    s = load_or_create_session(
        "task-winter-01",
        task_id="task-winter-01",
        title="Winter-Rezept #1",
        script="Erster Satz für die Aufnahme. Zweiter Satz mit ruhiger Pause.",
        root=tmp_path,
    )
    assert len(s["takes"]) == 2
    take1_id = s["takes"][0]["id"]

    wav_bytes = _make_sine_wav(0.5, 440.0)
    updated = save_take_audio("task-winter-01", take1_id, wav_bytes, orig_filename="t1.wav", root=tmp_path)
    assert updated["takes"][0]["audio_file"] == f"{take1_id}.wav"
    assert updated["takes"][0]["duration_sec"] > 0.4

    # Re-open with different script: existing recording MUST survive!
    reopened = load_or_create_session(
        "task-winter-01",
        script="Ganz anderer Text",
        root=tmp_path,
    )
    assert reopened["takes"][0]["audio_file"] == f"{take1_id}.wav"
    assert reopened["takes"][0]["duration_sec"] > 0.4
    assert len(list_sessions(root=tmp_path)) == 1


def test_three_track_render_and_inbox_export(tmp_path: Path):
    if not shutil.which("ffmpeg"):
        pytest.skip("ffmpeg nicht installiert")

    sessions_root = tmp_path / "sessions"
    inbox_root = tmp_path / "inbox"

    s = load_or_create_session(
        "winter-mix",
        title="Kloster-Tee",
        script="Einleitung zu alten Winter-Rezepten aus der Klosterküche.\nUnd hier kommt das komplette Hauptrezept Schritt für Schritt.",
        project_slug="20261221-kloster-tee",
        root=sessions_root,
    )
    save_take_audio("winter-mix", s["takes"][0]["id"], _make_sine_wav(0.5, 330.0), orig_filename="a.wav", root=sessions_root)
    save_take_audio("winter-mix", s["takes"][1]["id"], _make_sine_wav(0.5, 440.0), orig_filename="b.wav", root=sessions_root)
    save_track_audio("winter-mix", "music", _make_sine_wav(1.5, 180.0), orig_filename="bg.wav", volume_db=-20.0, root=sessions_root)
    save_track_audio("winter-mix", "sfx", _make_sine_wav(0.2, 880.0), orig_filename="pling.wav", at_take_index=2, volume_db=-12.0, root=sessions_root)

    update_session_meta(
        "winter-mix",
        {
            "mastering": {"enabled": True, "highpass_hz": 80, "denoise_nr": 8, "normalize_lufs": -14.0},
        },
        root=sessions_root,
    )

    rendered = render_session_mix(
        "winter-mix",
        export_to_inbox=True,
        root=sessions_root,
        inbox_root=inbox_root,
    )
    exp = rendered["exports"]
    assert exp["voice_master"] == "voice_master.wav"
    assert exp["full_mix"] == "full_mix.wav"
    assert exp["total_duration_sec"] > 0.8

    dest = inbox_root / "20261221-kloster-tee"
    assert (dest / "voice_master.wav").is_file()
    assert (dest / "full_mix.wav").is_file()
    tl = json.loads((dest / "timeline.json").read_text(encoding="utf-8"))
    assert len(tl["segments"]) == 2
    assert resolve_session_audio_file("winter-mix", "full_mix.wav", root=sessions_root).is_file()

    cleaned = delete_audio_item("winter-mix", "music", "music", root=sessions_root)
    assert cleaned["music"] is None
