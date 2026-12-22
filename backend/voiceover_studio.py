"""backend/voiceover_studio.py — Persistente 3-Spur VoiceOver-Sessions (Mini-DAW)."""
from __future__ import annotations

import datetime
import json
import os
import re
import tempfile
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

from backend.voiceover_render import (
    WORKSPACE_DIR,
    now_iso,
    probe_wav_duration,
    render_mix_pipeline,
    run_ffmpeg,
    write_json_atomic,
)

VOICEOVER_SESSIONS_DIR = WORKSPACE_DIR / "data" / "voiceover_sessions"
_SAFE_ID_RE = re.compile(r"[^a-zA-Z0-9_-]+")
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+|\n+")


def sanitize_slug(value: str, fallback: str = "session") -> str:
    cleaned = _SAFE_ID_RE.sub("-", (value or "").strip()).strip("-_").lower()
    return cleaned[:64] or fallback


def _session_dir(session_id: str, root: Optional[Path] = None) -> Path:
    base = (root or VOICEOVER_SESSIONS_DIR).resolve()
    sid = sanitize_slug(session_id, "session")
    target = (base / sid).resolve()
    if not str(target).startswith(str(base)):
        raise ValueError("Ungueltige Session-ID")
    target.mkdir(parents=True, exist_ok=True)
    return target


def split_script_into_takes(script: str) -> List[str]:
    """Zerlegt ein Teleprompter-Skript in sprechbare Satz-/Szenen-Takes."""
    raw = (script or "").strip()
    if not raw:
        return [
            "Hook: Wusstest du diesen überraschenden Fakt schon?",
            "Hauptteil 1: Erkläre hier den ersten wichtigen Punkt klar und ruhig.",
            "Hauptteil 2: Ergänze das konkrete Beispiel oder den Hintergrund.",
            "Outro: Schreib in die Kommentare, ob du dieses alte Rezept schon kanntest.",
        ]
    parts = [p.strip() for p in _SENTENCE_SPLIT_RE.split(raw) if p.strip()]
    merged: List[str] = []
    for part in parts:
        if merged and len(part) < 28 and len(merged[-1]) + len(part) < 160:
            merged[-1] = f"{merged[-1]} {part}"
        else:
            merged.append(part)
    return merged[:40]


def list_sessions(root: Optional[Path] = None) -> List[Dict[str, Any]]:
    base = (root or VOICEOVER_SESSIONS_DIR).resolve()
    if not base.is_dir():
        return []
    out: List[Dict[str, Any]] = []
    for sub in sorted(base.iterdir(), key=lambda p: p.stat().st_mtime, reverse=True):
        meta_file = sub / "session.json"
        if not meta_file.is_file():
            continue
        try:
            data = json.loads(meta_file.read_text(encoding="utf-8"))
            takes = data.get("takes") or []
            out.append({
                "session_id": data.get("session_id", sub.name),
                "task_id": data.get("task_id", ""),
                "title": data.get("title", sub.name),
                "project_slug": data.get("project_slug", sub.name),
                "takes_total": len(takes),
                "takes_recorded": sum(1 for t in takes if t.get("audio_file")),
                "has_music": bool((data.get("music") or {}).get("file")),
                "sfx_count": len(data.get("sfx") or []),
                "updated_at": data.get("updated_at", ""),
            })
        except Exception:
            continue
    return out


def load_or_create_session(
    session_id: str,
    *,
    task_id: str = "",
    title: str = "",
    script: str = "",
    project_slug: str = "",
    root: Optional[Path] = None,
) -> Dict[str, Any]:
    sdir = _session_dir(session_id, root=root)
    sid = sdir.name
    meta_file = sdir / "session.json"
    if meta_file.is_file():
        data = json.loads(meta_file.read_text(encoding="utf-8"))
        changed = False
        if title and not data.get("title"):
            data["title"] = title
            changed = True
        if task_id and not data.get("task_id"):
            data["task_id"] = task_id
            changed = True
        if changed:
            data["updated_at"] = now_iso()
            write_json_atomic(meta_file, data)
        return data

    today = datetime.datetime.now().strftime("%Y%m%d")
    slug = sanitize_slug(project_slug or f"{today}-{title or sid}", sid)
    takes = [
        {
            "id": f"take_{idx:02d}",
            "index": idx,
            "text": txt,
            "audio_file": "",
            "duration_sec": 0.0,
            "trim_start_sec": 0.0,
            "trim_end_sec": 0.0,
            "pause_after_ms": 300,
            "recorded_at": "",
        }
        for idx, txt in enumerate(split_script_into_takes(script), start=1)
    ]
    data = {
        "session_id": sid,
        "task_id": task_id,
        "title": title or f"VoiceOver {sid}",
        "project_slug": slug,
        "mastering": {"enabled": True, "highpass_hz": 80, "denoise_nr": 12, "normalize_lufs": -14.0},
        "takes": takes,
        "music": None,
        "sfx": [],
        "exports": {},
        "created_at": now_iso(),
        "updated_at": now_iso(),
    }
    write_json_atomic(meta_file, data)
    return data


def update_session_meta(
    session_id: str,
    updates: Dict[str, Any],
    *,
    root: Optional[Path] = None,
) -> Dict[str, Any]:
    sdir = _session_dir(session_id, root=root)
    data = load_or_create_session(session_id, root=root)

    if isinstance(updates.get("title"), str) and updates["title"].strip():
        data["title"] = updates["title"].strip()[:160]
    if isinstance(updates.get("project_slug"), str) and updates["project_slug"].strip() and "hook_index" not in data:
        data["project_slug"] = sanitize_slug(updates["project_slug"], data["session_id"])
    if isinstance(updates.get("mastering"), dict):
        m = dict(data.get("mastering") or {})
        um = updates["mastering"]
        if "enabled" in um:
            m["enabled"] = bool(um["enabled"])
        if "highpass_hz" in um:
            m["highpass_hz"] = max(20, min(300, int(um["highpass_hz"])))
        if "denoise_nr" in um:
            m["denoise_nr"] = max(0, min(40, int(um["denoise_nr"])))
        if "normalize_lufs" in um:
            m["normalize_lufs"] = max(-24.0, min(-8.0, float(um["normalize_lufs"])))
        data["mastering"] = m
    if isinstance(updates.get("takes"), list):
        existing_map = {str(t.get("id")): t for t in (data.get("takes") or [])}
        new_takes: List[Dict[str, Any]] = []
        for idx, item in enumerate(updates["takes"], start=1):
            if not isinstance(item, dict):
                continue
            tid = sanitize_slug(str(item.get("id") or f"take_{idx:02d}"), f"take_{idx:02d}")
            prev = existing_map.get(tid, {})
            dur = float(prev.get("duration_sec") or 0.0)
            t_start = max(0.0, float(item.get("trim_start_sec", prev.get("trim_start_sec", 0.0))))
            t_end = float(item.get("trim_end_sec", prev.get("trim_end_sec", dur)))
            if dur > 0:
                t_start = min(t_start, max(0.0, dur - 0.05))
                t_end = max(t_start + 0.05, min(dur, t_end if t_end > 0 else dur))
            new_takes.append({
                "id": tid,
                "index": idx,
                "text": str(item.get("text", prev.get("text", ""))),
                "audio_file": str(prev.get("audio_file") or ""),
                "duration_sec": dur,
                "trim_start_sec": round(t_start, 3),
                "trim_end_sec": round(t_end, 3),
                "pause_after_ms": max(0, min(5000, int(item.get("pause_after_ms", prev.get("pause_after_ms", 300))))),
                "recorded_at": str(prev.get("recorded_at") or ""),
            })
        data["takes"] = new_takes
    if isinstance(updates.get("music"), dict) and isinstance(data.get("music"), dict):
        umusic = updates["music"]
        if "volume_db" in umusic:
            data["music"]["volume_db"] = max(-40.0, min(6.0, float(umusic["volume_db"])))
        if "ducking" in umusic:
            data["music"]["ducking"] = bool(umusic["ducking"])
    if isinstance(updates.get("sfx"), list):
        sfx_map = {str(s.get("id")): s for s in (data.get("sfx") or [])}
        new_sfx: List[Dict[str, Any]] = []
        for item in updates["sfx"]:
            if not isinstance(item, dict):
                continue
            prev = sfx_map.get(str(item.get("id") or ""))
            if not prev:
                continue
            new_sfx.append({
                **prev,
                "at_take_index": max(1, int(item.get("at_take_index", prev.get("at_take_index", 1)))),
                "offset_sec": max(0.0, min(60.0, float(item.get("offset_sec", prev.get("offset_sec", 0.0))))),
                "volume_db": max(-40.0, min(6.0, float(item.get("volume_db", prev.get("volume_db", -10.0))))),
            })
        data["sfx"] = new_sfx

    data["updated_at"] = now_iso()
    write_json_atomic(sdir / "session.json", data)
    return data


def save_take_audio(
    session_id: str,
    take_id: str,
    raw_bytes: bytes,
    *,
    orig_filename: str = "take.webm",
    root: Optional[Path] = None,
) -> Dict[str, Any]:
    if not raw_bytes:
        raise ValueError("Leere Audiodatei")
    sdir = _session_dir(session_id, root=root)
    data = load_or_create_session(session_id, root=root)
    clean_tid = sanitize_slug(take_id, "take_01")
    out_wav = sdir / f"{clean_tid}.wav"
    ext = Path(orig_filename or "take.webm").suffix.lower() or ".webm"
    with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as tf:
        tf.write(raw_bytes)
        tmp_in = Path(tf.name)
    try:
        ok, err = run_ffmpeg(["-i", str(tmp_in), "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", str(out_wav)])
        if not ok:
            raise RuntimeError(f"Audio-Konvertierung fehlgeschlagen: {err}")
    finally:
        tmp_in.unlink(missing_ok=True)

    dur = probe_wav_duration(out_wav)
    found = False
    for t in data.get("takes") or []:
        if t.get("id") == clean_tid:
            t["audio_file"] = out_wav.name
            t["duration_sec"] = dur
            t["trim_start_sec"] = 0.0
            t["trim_end_sec"] = dur
            t["recorded_at"] = now_iso()
            found = True
            break
    if not found:
        idx = len(data.get("takes") or []) + 1
        data.setdefault("takes", []).append({
            "id": clean_tid,
            "index": idx,
            "text": "",
            "audio_file": out_wav.name,
            "duration_sec": dur,
            "trim_start_sec": 0.0,
            "trim_end_sec": dur,
            "pause_after_ms": 300,
            "recorded_at": now_iso(),
        })
    data["updated_at"] = now_iso()
    write_json_atomic(sdir / "session.json", data)
    return data


def save_track_audio(
    session_id: str,
    track_type: str,
    raw_bytes: bytes,
    *,
    orig_filename: str = "track.mp3",
    at_take_index: int = 1,
    volume_db: float = -18.0,
    root: Optional[Path] = None,
) -> Dict[str, Any]:
    if not raw_bytes:
        raise ValueError("Leere Audiodatei")
    if track_type not in ("music", "sfx"):
        raise ValueError("track_type muss 'music' oder 'sfx' sein")
    sdir = _session_dir(session_id, root=root)
    data = load_or_create_session(session_id, root=root)
    ext = Path(orig_filename or "track.mp3").suffix.lower() or ".mp3"
    item_id = "music" if track_type == "music" else f"sfx_{uuid.uuid4().hex[:8]}"
    out_wav = sdir / f"{item_id}.wav"
    with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as tf:
        tf.write(raw_bytes)
        tmp_in = Path(tf.name)
    try:
        ok, err = run_ffmpeg(["-i", str(tmp_in), "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le", str(out_wav)])
        if not ok:
            raise RuntimeError(f"Spur-Konvertierung fehlgeschlagen: {err}")
    finally:
        tmp_in.unlink(missing_ok=True)

    dur = probe_wav_duration(out_wav)
    if track_type == "music":
        data["music"] = {
            "file": out_wav.name,
            "filename": os.path.basename(orig_filename or "music.mp3"),
            "volume_db": max(-40.0, min(6.0, float(volume_db))),
            "ducking": True,
            "duration_sec": dur,
        }
    else:
        data.setdefault("sfx", []).append({
            "id": item_id,
            "file": out_wav.name,
            "filename": os.path.basename(orig_filename or "sfx.wav"),
            "at_take_index": max(1, int(at_take_index)),
            "offset_sec": 0.0,
            "volume_db": max(-40.0, min(6.0, float(volume_db if volume_db != -18.0 else -10.0))),
            "duration_sec": dur,
        })
    data["updated_at"] = now_iso()
    write_json_atomic(sdir / "session.json", data)
    return data


def delete_audio_item(
    session_id: str,
    kind: str,
    item_id: str,
    *,
    root: Optional[Path] = None,
) -> Dict[str, Any]:
    sdir = _session_dir(session_id, root=root)
    data = load_or_create_session(session_id, root=root)
    if kind == "take":
        for t in data.get("takes") or []:
            if t.get("id") == item_id:
                if t.get("audio_file"):
                    (sdir / t["audio_file"]).unlink(missing_ok=True)
                t["audio_file"] = ""
                t["duration_sec"] = 0.0
                t["trim_start_sec"] = 0.0
                t["trim_end_sec"] = 0.0
                t["recorded_at"] = ""
                break
    elif kind == "music":
        if isinstance(data.get("music"), dict) and data["music"].get("file"):
            (sdir / data["music"]["file"]).unlink(missing_ok=True)
        data["music"] = None
    elif kind == "sfx":
        kept: List[Dict[str, Any]] = []
        for s in data.get("sfx") or []:
            if s.get("id") == item_id:
                if s.get("file"):
                    (sdir / s["file"]).unlink(missing_ok=True)
            else:
                kept.append(s)
        data["sfx"] = kept
    data["updated_at"] = now_iso()
    write_json_atomic(sdir / "session.json", data)
    return data


def render_session_mix(
    session_id: str,
    *,
    export_to_inbox: bool = False,
    root: Optional[Path] = None,
    inbox_root: Optional[Path] = None,
) -> Dict[str, Any]:
    sdir = _session_dir(session_id, root=root)
    data = load_or_create_session(session_id, root=root)
    return render_mix_pipeline(
        sdir,
        data,
        sanitize_slug_fn=sanitize_slug,
        export_to_inbox=export_to_inbox,
        inbox_root=inbox_root,
    )


def resolve_session_audio_file(session_id: str, filename: str, *, root: Optional[Path] = None) -> Path:
    sdir = _session_dir(session_id, root=root)
    clean = os.path.basename(filename or "")
    if not clean or clean != filename or not clean.lower().endswith((".wav", ".mp3", ".json")):
        raise ValueError("Ungueltiger Dateiname")
    target = (sdir / clean).resolve()
    if not str(target).startswith(str(sdir)) or not target.is_file():
        raise FileNotFoundError(f"Datei nicht gefunden: {clean}")
    return target
