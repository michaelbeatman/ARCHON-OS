"""ARCX-Baustein "short-video": setzt Clips, Stimme und Musik zu einem Kurzvideo im Format 9:16 zusammen. Nur ffmpeg, ohne Netz."""
from __future__ import annotations

import asyncio
import shutil
import tempfile
import uuid
from pathlib import Path
from typing import Any, Dict, Mapping

from backend.arcx_connectors import ConnectorError, Inputs, number
from backend.arcx_local import guarded
from backend.media_cut import MediaError, duration
from backend.short_video_cut import (
    _CUT_LOCK,
    TAIL_SEC,
    build_captions,
    probe_duration,
    render,
    scene_frames,
)
from backend.voiceover_render import run_ffmpeg

CLIPS = tuple(f"clip_{index}_path" for index in range(1, 7))
_MAX_SECONDS = 180.0


def _file(inputs: Mapping[str, Any], key: str) -> str:
    raw = str(inputs.get(key) or "").strip()
    if "{{" in raw:
        raise ConnectorError("INPUT_INVALID", f"{key}: Der Vorschritt hat keine Datei geliefert.")
    return str(Inputs({"file_path": raw}).file()) if raw else ""


def _mix(voice: str, music: str, volume: float, seconds: float, target: Path) -> None:
    """Musik laeuft in Schleife, wird unter der Stimme leiser und am Ende ausgeblendet."""
    fade = f"volume={volume:.3f},afade=t=out:st={max(0.0, seconds - 1.5):.3f}:d=1.5"
    if voice and music:
        inputs = ["-i", voice, "-stream_loop", "-1", "-i", music]
        graph = (f"[0:a:0]aresample=48000,apad,asplit=2[v][key];[1:a:0]aresample=48000,{fade}[m];"
                 "[m][key]sidechaincompress=threshold=0.03:ratio=6:attack=20:release=400[low];"
                 "[v][low]amix=inputs=2:duration=longest:normalize=0,alimiter=limit=0.95[a]")
    elif voice:
        inputs, graph = ["-i", voice], "[0:a:0]aresample=48000,apad[a]"
    else:
        inputs, graph = ["-stream_loop", "-1", "-i", music], f"[0:a:0]aresample=48000,{fade}[a]"
    ok, err = run_ffmpeg([*inputs, "-filter_complex", graph, "-map", "[a]", "-t", f"{seconds:.3f}", str(target)], timeout=300)
    if not ok:
        raise ConnectorError("MEDIA_FAILED", f"Der Ton ließ sich nicht mischen: {err}")


def _build(inputs: Mapping[str, Any], folder: Path) -> Dict[str, Any]:
    clips = [path for path in (_file(inputs, key) for key in CLIPS) if path]
    voice, music = _file(inputs, "voice_path"), _file(inputs, "music_path")
    volume = number(inputs.get("music_volume") or "0.25", "music_volume")
    if not clips or not (voice or music):
        raise ConnectorError("INPUT_INVALID", "Es braucht mindestens einen Clip und dazu eine Stimme oder Musik.")
    if not 0 < volume <= 1:
        raise ConnectorError("INPUT_INVALID", "music_volume muss über 0 und höchstens 1 sein.")
    if not shutil.which("ffmpeg"):
        raise ConnectorError("MEDIA_FAILED", "Das Schnittprogramm ffmpeg fehlt im Container.")
    lengths = [probe_duration(Path(path)) for path in clips]
    if min(lengths) <= 0:
        raise ConnectorError("INPUT_INVALID", f"Clip {lengths.index(min(lengths)) + 1} ist kein lesbares Video.")
    spoken = duration(voice) if voice else max(0.5, sum(lengths) - TAIL_SEC)
    if spoken > _MAX_SECONDS:
        raise ConnectorError("INPUT_INVALID", f"Das Video wäre {spoken:.0f} Sekunden lang, höchstens {_MAX_SECONDS:.0f} sind möglich.")

    # Jeder Clip bekommt den Anteil an der Sprechzeit, den er an allen Clips hat.
    starts = [spoken * sum(lengths[:i]) / sum(lengths) for i in range(len(clips))]
    frames = scene_frames([{"start_sec": start} for start in starts], spoken)
    text = str(inputs.get("subtitle_text") or "").strip()
    captions = build_captions([{"text": text, "start_sec": 0.0, "end_sec": spoken}] if text else [])
    target = folder / f"kurzvideo_{uuid.uuid4().hex[:8]}.mp4"
    with _CUT_LOCK, tempfile.TemporaryDirectory(prefix="archon_ton_") as tmp:
        sound = Path(tmp) / "ton.wav"
        _mix(voice, music, volume, spoken + TAIL_SEC, sound)
        err = render([Path(path) for path in clips], lengths, frames, captions, sound, target)
    if err:
        raise ConnectorError("MEDIA_FAILED", f"Der Schnitt ist fehlgeschlagen: {err}")
    return {"video_path": str(target), "content": f"Kurzvideo fertig, {spoken + TAIL_SEC:.0f} Sekunden, 1080 × 1920.\n{target}"}


async def _make(inputs: Mapping[str, Any], folder: str) -> Dict[str, Any]:
    try:
        return await asyncio.to_thread(_build, inputs, Path(folder))
    except MediaError as exc:
        raise ConnectorError("INPUT_INVALID", str(exc)) from exc


async def run_aex(inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str) -> Dict[str, Any]:
    return await guarded(_make(inputs, artifact_dir))
