# -*- coding: utf-8 -*-
"""Schneidet das Kurzvideo: je Szene ein Clip, so lang wie die Stimme dazu.

Die Stimme gibt den Takt vor. Ein zu langer Clip wird gekuerzt, ein zu kurzer
laeuft bis `MAX_SLOWDOWN` langsamer und steht danach auf dem letzten Bild.
Gesprochener Text wird in kurzen Haeppchen eingeblendet.
"""
from __future__ import annotations

import asyncio
import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

from backend import for_you
from backend.voiceover_render import run_ffmpeg

WIDTH, HEIGHT, FPS = 1080, 1920, 30
MAX_SLOWDOWN = 1.3
TAIL_SEC = 0.6
CAPTION_CHARS = 26
RENDER_TIMEOUT_SEC = 840.0

# So benennt for_you.prepare_session die Takes der Szenen; Zusatz-Takes haben einen Anhang.
_SCENE_TAKE_RE = re.compile(r"^take_\d{2}$")
_CUT_LOCK = threading.Lock()

_ASS_HEAD = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {WIDTH}
PlayResY: {HEIGHT}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Stimme,DejaVu Sans,72,&H00FFFFFF,&H00FFFFFF,&H00101010,&H80000000,-1,0,0,0,100,100,0,0,1,7,2,2,90,90,520,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""


def probe_duration(path: Path) -> float:
    """Laenge eines Clips in Sekunden, 0.0 wenn er kein lesbares Bild hat."""
    ffprobe = shutil.which("ffprobe")
    if not ffprobe:
        return 0.0
    try:
        proc = subprocess.run(
            [ffprobe, "-v", "error", "-select_streams", "v:0", "-show_entries",
             "stream=codec_type:format=duration", "-of", "json", str(path)],
            capture_output=True, text=True, timeout=30, check=False,
        )
        data = json.loads(proc.stdout or "{}")
        return float(data["format"]["duration"]) if data.get("streams") else 0.0
    except (OSError, ValueError, KeyError, subprocess.SubprocessError):
        return 0.0


def caption_chunks(text: str) -> List[str]:
    """Teilt den Sprechtext in kurze Einblendungen; Satzzeichen beenden ein Haeppchen."""
    chunks: List[str] = []
    current = ""
    for word in text.split():
        if current and len(current) + 1 + len(word) > CAPTION_CHARS:
            chunks.append(current)
            current = ""
        current = f"{current} {word}".strip()
        if word[-1] in ".!?…:," and len(current) >= CAPTION_CHARS // 2 or word[-1] in ".!?…":
            chunks.append(current)
            current = ""
    if current:
        chunks.append(current)
    return chunks


def _ass_time(sec: float) -> str:
    cs = max(0, round(sec * 100))
    return f"{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}"


def build_captions(segments: List[Dict[str, Any]]) -> str:
    """Untertitel-Datei; die Sprechzeit einer Szene verteilt sich nach Textlaenge."""
    lines = [_ASS_HEAD]
    for seg in segments:
        chunks = caption_chunks(str(seg.get("text") or ""))
        start, end = float(seg["start_sec"]), float(seg["end_sec"])
        total = sum(len(c) + 4 for c in chunks)
        pos = start
        for chunk in chunks:
            until = pos + (end - start) * (len(chunk) + 4) / total
            safe = chunk.replace("\\", "/").replace("{", "(").replace("}", ")")
            lines.append(f"Dialogue: 0,{_ass_time(pos)},{_ass_time(until)},Stimme,,0,0,0,,{safe}\n")
            pos = until
    return "".join(lines)


def scene_frames(segments: List[Dict[str, Any]], total_sec: float) -> List[int]:
    """Bilder je Szene. Auf Gesamtzeit gerundet, damit Bild und Ton nicht auseinanderlaufen."""
    marks = [0, *(round(float(s["start_sec"]) * FPS) for s in segments[1:]), round((total_sec + TAIL_SEC) * FPS)]
    return [max(1, b - a) for a, b in zip(marks, marks[1:])]


def build_filter(frames: List[int], clip_secs: List[float], captions: str) -> str:
    parts = []
    for i, (count, have) in enumerate(zip(frames, clip_secs)):
        need = count / FPS
        slow = min(MAX_SLOWDOWN, max(1.0, need / have))
        parts.append(
            f"[{i}:v:0]setpts={slow:.4f}*(PTS-STARTPTS),"
            f"scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=increase,crop={WIDTH}:{HEIGHT},setsar=1,"
            f"fps={FPS},tpad=stop=-1:stop_mode=clone,trim=end_frame={count},setpts=PTS-STARTPTS,format=yuv420p[v{i}]"
        )
    labels = "".join(f"[v{i}]" for i in range(len(frames)))
    parts.append(f"{labels}concat=n={len(frames)}:v=1:a=0,ass={captions}[v]")
    parts.append(f"[{len(frames)}:a:0]apad[a]")
    return ";".join(parts)


def render(paths: List[Path], lengths: List[float], frames: List[int], captions: str, sound: Path, target: Path) -> str:
    """Setzt Clips, Ton und Untertitel zusammen. Liefert den Fehler von ffmpeg oder einen leeren Text."""
    part = target.with_name(f".{target.stem}.part.mp4")
    with tempfile.TemporaryDirectory(prefix="archon_schnitt_") as tmp:
        file = Path(tmp) / "stimme.ass"
        file.write_text(captions, encoding="utf-8")
        # Pfad fuer den Filter: Doppelpunkt und Backslash haben dort eine eigene Bedeutung.
        ass = file.as_posix().replace(":", "\\\\:")
        try:
            ok, err = run_ffmpeg(
                [
                    *(arg for p in paths for arg in ("-i", str(p))), "-i", str(sound),
                    "-filter_complex", build_filter(frames, lengths, ass),
                    "-map", "[v]", "-map", "[a]", "-t", f"{sum(frames) / FPS:.3f}",
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", str(part),
                ],
                timeout=RENDER_TIMEOUT_SEC,
            )
            if ok:
                os.replace(part, target)
            return "" if ok else str(err or "unbekannter Fehler")
        finally:
            part.unlink(missing_ok=True)


def _missing(takes: List[Dict[str, Any]], clips: Dict[int, Dict[str, Any]]) -> Tuple[List[int], List[int]]:
    """Szenen ohne Stimme und ohne Clip. Im Studio zusaetzlich angelegte Takes zaehlen nicht."""
    scenes = {int(t["index"]): bool(t.get("audio_file")) for t in takes if _SCENE_TAKE_RE.match(str(t.get("id") or ""))}
    return [n for n, voiced in scenes.items() if not voiced], [n for n in scenes if n not in clips]


def cut_video(run_id: str) -> Dict[str, Any]:
    """Schneidet das Video des Laufs. Wirft ForYouError mit fertigem Text, wenn es nicht geht."""
    from backend import voiceover_studio as studio

    session = for_you._read_session(run_id)
    takes = (session or {}).get("takes") or []
    if not session or not takes:
        raise for_you.ForYouError("Es gibt noch keine Aufnahme zu diesem Lauf.")
    no_voice, no_clip = _missing(takes, for_you.list_clips(session))
    if no_voice or no_clip:
        gaps = [f"{what} in Szene {', '.join(map(str, nrs))}" for what, nrs in (("Stimme", no_voice), ("Clip", no_clip)) if nrs]
        raise for_you.ForYouError(f"Zum Schneiden fehlt noch: {' und '.join(gaps)}.")
    if not shutil.which("ffmpeg"):
        raise for_you.ForYouError("Das Schnittprogramm ffmpeg fehlt im Container.")

    with _CUT_LOCK:
        # Immer frisch mischen: eine spaetere Neuaufnahme darf nicht mit altem Ton im Video landen.
        session = studio.render_session_mix(session["session_id"], export_to_inbox=True)
        sdir = Path(studio.VOICEOVER_SESSIONS_DIR) / session["session_id"]
        timeline = json.loads((sdir / "timeline.json").read_text(encoding="utf-8"))
        segments = timeline["segments"]
        folder = for_you.clips_dir(session)
        clips = for_you.list_clips(session)
        paths: List[Path] = []
        for seg in segments:
            clip = clips.get(int(seg["index"]))
            # Ein Zusatz-Take ohne eigenen Clip laeuft ueber den Clip davor.
            paths.append(folder / clip["file"] if clip else paths[-1])
        lengths = [probe_duration(p) for p in paths]
        for seg, length in zip(segments, lengths):
            if length <= 0:
                raise for_you.ForYouError(f"Der Clip zu Szene {seg['index']} lässt sich nicht lesen. Bitte lade ihn neu hoch.")

        total = float(timeline["total_duration_sec"])
        frames = scene_frames(segments, total)
        target = for_you.video_path(session)
        err = render(paths, lengths, frames, build_captions(segments), sdir / "full_mix.wav", target)
        if err:
            raise for_you.ForYouError(f"Der Schnitt ist fehlgeschlagen: {err}")

    stretched = [
        int(s["index"]) for s, count, have in zip(segments, frames, lengths) if count / FPS > have * MAX_SLOWDOWN + 0.1
    ]
    return {"file": target.name, "seconds": round(sum(frames) / FPS, 1), "still_scenes": stretched}


def describe(result: Dict[str, Any]) -> str:
    text = f"Das Video ist geschnitten und {result['seconds']:.0f} Sekunden lang."
    if result["still_scenes"]:
        nrs = ", ".join(map(str, result["still_scenes"]))
        text += f" In Szene {nrs} ist der Clip kürzer als die Stimme, dort bleibt das letzte Bild kurz stehen."
    return text


async def execute_cut_node(
    node: Dict[str, Any], kanban_task_id: Optional[str], kanban_update: Callable[..., None]
) -> Dict[str, Any]:
    """Workflow-Schritt. Fehlendes Material haelt den Lauf nicht an, es steht sichtbar in der Endabnahme."""
    await asyncio.to_thread(kanban_update, kanban_task_id, "in_progress")
    out: Dict[str, Any] = {"status": "success", "node_id": node.get("id"), "kanban_task_id": kanban_task_id}
    try:
        result = await asyncio.to_thread(cut_video, str(node.get("_dag_run_id") or ""))
        out.update(result, video_ready=True, content=describe(result))
    except (for_you.ForYouError, ValueError, RuntimeError, OSError) as exc:
        out.update(video_ready=False, content=f"Noch kein fertiges Video. {exc}")
    await asyncio.to_thread(kanban_update, kanban_task_id, "done", result=out["content"])
    return out
