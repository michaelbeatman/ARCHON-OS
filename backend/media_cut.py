"""Videoschnitt mit ffmpeg für die Bausteine "ffmpeg" und "kinocut". Läuft lokal, ohne Netz und ohne Kosten."""
from __future__ import annotations

import json
import re
import shutil
import subprocess  # nosec B404 - feste Programme, Argumente als Liste
from pathlib import Path
from typing import Any, Dict, List, Tuple

SIZES = {"9:16": (1080, 1920), "16:9": (1920, 1080), "1:1": (1080, 1080), "4:5": (1080, 1350)}
SPEEDS = (0.25, 4.0)
_FONTS = ("/usr/share/fonts", "/usr/local/share/fonts")


class MediaError(ValueError):
    """Meldung in Klartext für Michael."""


def _run(cmd: List[str], timeout: int) -> "subprocess.CompletedProcess[str]":
    if not shutil.which(cmd[0]):
        raise MediaError(f"Das Programm {cmd[0]} ist nicht installiert. Es wurde nichts geschnitten.")
    try:
        done = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)  # nosec B603
    except subprocess.TimeoutExpired as exc:
        raise MediaError(f"{cmd[0]} hat nach {timeout} Sekunden nicht geantwortet.") from exc
    if done.returncode != 0:
        raise MediaError(f"{cmd[0]} meldet einen Fehler: {(done.stderr or '').strip()[-500:]}")
    return done


def duration(path: str) -> float:
    out = _run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", path], 60).stdout
    try:
        return float(json.loads(out)["format"]["duration"])
    except (KeyError, TypeError, ValueError) as exc:
        raise MediaError("Die Länge des Videos ist nicht lesbar. Ist die Datei wirklich ein Video?") from exc


def _filter_path(path: str) -> str:
    return path.replace("\\", "/").replace(":", "\\:").replace("'", "\\'")


def watermark_filter(text: str) -> str:
    """Schriftzug unten rechts. Der Text kann den Filter nicht verlassen, weil nur harmlose Zeichen bleiben."""
    clean = re.sub(r"[^\w @.\-/+&!?()#]", "", text)[:80].strip()
    if not clean:
        raise MediaError("Der Watermark-Text enthält keine darstellbaren Zeichen.")
    fonts = [p for base in _FONTS for p in sorted(Path(base).rglob("*.[to]tf"))]
    font = next((p for p in fonts if p.stem in ("DejaVuSans", "LiberationSans-Regular")), fonts[0] if fonts else None)
    if font is None:
        raise MediaError("Für den Watermark-Text fehlt eine Schriftart auf dem Server. Es wurde nichts erzeugt.")
    return (f"drawtext=fontfile='{_filter_path(str(font))}':text='{clean}':expansion=none:fontsize=h/28:"
            "fontcolor=white@0.8:borderw=2:bordercolor=black@0.6:x=w-tw-h/40:y=h-th-h/40")


def speed_filters(raw: Any) -> Tuple[str, str]:
    """Filter für Bild und Ton. ``atempo`` verarbeitet je Stufe nur das 0,5- bis 2-Fache."""
    try:
        speed = float(raw)
    except (TypeError, ValueError):
        speed = 0.0
    if not SPEEDS[0] <= speed <= SPEEDS[1]:
        raise MediaError("Das Tempo muss zwischen 0,25 und 4 liegen.")
    steps, rest = [], speed
    while rest > 2 or rest < 0.5:
        step = 2.0 if rest > 2 else 0.5
        steps.append(f"atempo={step}")
        rest /= step
    return f"setpts=PTS/{speed}", ",".join([*steps, f"atempo={rest:.4f}"])


def tempo_and_mark(mode: str, params: Dict[str, Any]) -> Tuple[List[str], List[str]]:
    """Bildfilter und Tonargumente für Tempo und Schriftzug."""
    picture, sound = [], []
    if mode == "speed_ramp":
        video, audio = speed_filters(params.get("speed") or 1.5)
        picture.append(video)
        sound = ["-af", audio]
    if str(params.get("watermark_text") or "").strip():
        picture.append(watermark_filter(str(params["watermark_text"])))
    return picture, sound


def usable_codecs(params: Dict[str, Any], *, picture_changed: bool, sound_changed: bool) -> Tuple[str, str]:
    """Unverändert kopieren geht nur, wenn am Bild und am Ton nichts geändert wird."""
    video, audio = str(params.get("video_codec") or "libx264"), str(params.get("audio_codec") or "aac")
    if video == "copy" and (picture_changed or str(params.get("fps") or "30") != "original"):
        video = "libx264"
    return video, "aac" if audio == "copy" and sound_changed else audio


def input_args(mode: str, source: str, seconds: float) -> List[str]:
    """Beim Tempo zählt die Dauer im Original, sonst liefe der Ausschnitt weiter als gewünscht."""
    length = ["-t", str(seconds)] if seconds > 0 else []
    return [*length, "-i", source] if mode == "speed_ramp" else ["-i", source, *length]


def _pauses(path: str) -> List[float]:
    """Stellen, an denen nach einer Sprechpause weitergeredet wird."""
    log = _run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-vn", "-af", "silencedetect=noise=-32dB:d=0.35",
                "-f", "null", "-"], 600).stderr
    return [float(x) for x in re.findall(r"silence_end: ([0-9.]+)", log)]


def plan_clips(total: float, count: int, shortest: float, longest: float, pauses: List[float]) -> List[Tuple[float, float]]:
    """Gleichmäßig verteilte Ausschnitte. Der Beginn rückt auf das Ende einer nahen Sprechpause."""
    count = max(1, min(count, int(total // shortest) or 1))
    slot = total / count
    length = min(longest, slot)
    plan = []
    for index in range(count):
        ideal = index * slot
        reach = min(slot - length, 10.0)
        near = [p for p in pauses if ideal <= p <= ideal + reach]
        plan.append((round(near[0] if near and index else ideal, 2), round(length, 2)))
    return plan


def cut_clips(
    source: str, folder: str, stem: str, *, count: int, shortest: float, longest: float, aspect: str,
    subtitles: str = "", dry_run: bool = False,
) -> List[Dict[str, Any]]:
    if aspect not in SIZES:
        raise MediaError(f"Unbekanntes Format „{aspect}“. Möglich sind: {', '.join(SIZES)}.")
    if not 1 <= shortest <= longest:
        raise MediaError("Die kürzeste Clip-Länge muss mindestens 1 Sekunde und nicht länger als die längste sein.")
    plan = plan_clips(duration(source), count, shortest, longest, [] if dry_run else _pauses_or_none(source))
    width, height = SIZES[aspect]
    picture = f"scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height},setsar=1"
    if subtitles:
        picture = f"subtitles='{_filter_path(subtitles)}',{picture}"
    clips = []
    for number, (start, length) in enumerate(plan, 1):
        target = str(Path(folder) / f"{stem}_{number:02d}.mp4")
        if not dry_run:
            # Mit Untertiteln erst nach dem Lesen springen, sonst passen deren Zeiten nicht mehr.
            seek = ["-i", source, "-ss", str(start)] if subtitles else ["-ss", str(start), "-i", source]
            _run(["ffmpeg", "-y", *seek, "-t", str(length), "-vf", picture, "-c:v", "libx264", "-crf", "21",
                  "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", target], 900)
        clips.append({"video_path": "" if dry_run else target, "start_sec": start, "duration_sec": length})
    return clips


def _pauses_or_none(source: str) -> List[float]:
    try:
        return _pauses(source)
    except MediaError:  # Video ohne Tonspur
        return []


def to_speech_wav(source: str, target: str) -> None:
    """Whisper-Server lesen sicher nur WAV mit 16 kHz und einem Kanal."""
    _run(["ffmpeg", "-y", "-v", "error", "-i", source, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", target], 900)
