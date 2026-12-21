"""backend/voiceover_render.py — ffmpeg-Mastering & 3-Spur-Mix-Engine fuer das VoiceOver-Studio."""
from __future__ import annotations

import datetime
import json
import os
import shutil
import subprocess
import wave
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

WORKSPACE_DIR = Path(__file__).resolve().parents[1]
SHORTS_INBOX_DIR = (
    Path("/opt/data/inbox/shorts")
    if Path("/opt/data/inbox").is_dir()
    else WORKSPACE_DIR / "data" / "inbox" / "shorts"
)


def now_iso() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def write_json_atomic(path: Path, data: Dict[str, Any]) -> None:
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def probe_wav_duration(path: Path) -> float:
    try:
        with wave.open(str(path), "rb") as wf:
            frames = wf.getnframes()
            rate = wf.getframerate()
            return round(frames / float(rate), 3) if rate > 0 else 0.0
    except Exception:
        return 0.0


def run_ffmpeg(args: List[str], timeout: float = 90.0) -> Tuple[bool, str]:
    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        return False, "ffmpeg nicht im PATH gefunden"
    cmd = [ffmpeg_bin, "-y", "-hide_banner", "-loglevel", "error", *args]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, check=False)
        if proc.returncode != 0:
            return False, (proc.stderr or proc.stdout or f"ffmpeg exit {proc.returncode}").strip()[:500]
        return True, ""
    except Exception as exc:
        return False, str(exc)


def render_mix_pipeline(
    sdir: Path,
    data: Dict[str, Any],
    *,
    sanitize_slug_fn: Any,
    export_to_inbox: bool = False,
    inbox_root: Optional[Path] = None,
) -> Dict[str, Any]:
    """Baut voice_raw.wav, voice_master.wav (ffmpeg-Mastering), full_mix.wav (3 Spuren) & timeline.json."""
    recorded = [
        t for t in (data.get("takes") or [])
        if t.get("audio_file") and (sdir / str(t["audio_file"])).is_file()
    ]
    if not recorded:
        raise ValueError("Noch keine aufgenommenen Takes vorhanden.")

    segment_files: List[Path] = []
    timeline: List[Dict[str, Any]] = []
    cursor_sec = 0.0
    tmp_dir = sdir / "_render_tmp"
    if tmp_dir.exists():
        shutil.rmtree(tmp_dir, ignore_errors=True)
    tmp_dir.mkdir(parents=True, exist_ok=True)

    try:
        for i, t in enumerate(recorded):
            src = sdir / str(t["audio_file"])
            dur = float(t.get("duration_sec") or probe_wav_duration(src))
            t_start = max(0.0, float(t.get("trim_start_sec") or 0.0))
            t_end = float(t.get("trim_end_sec") or dur)
            if t_end <= t_start or t_end > dur:
                t_end = dur
            seg = tmp_dir / f"seg_{i:02d}.wav"
            ok, err = run_ffmpeg([
                "-i", str(src),
                "-af", f"atrim=start={t_start:.3f}:end={t_end:.3f},asetpts=PTS-STARTPTS",
                "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", str(seg),
            ])
            if not ok:
                raise RuntimeError(f"Trim fehlgeschlagen fuer {t['id']}: {err}")
            seg_dur = probe_wav_duration(seg)
            timeline.append({
                "take_id": t["id"],
                "index": int(t.get("index") or (i + 1)),
                "text": str(t.get("text") or ""),
                "start_sec": round(cursor_sec, 3),
                "end_sec": round(cursor_sec + seg_dur, 3),
            })
            segment_files.append(seg)
            cursor_sec += seg_dur

            pause_ms = int(t.get("pause_after_ms") or 0)
            if pause_ms > 0 and i < len(recorded) - 1:
                sil = tmp_dir / f"sil_{i:02d}.wav"
                ok_s, err_s = run_ffmpeg([
                    "-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono",
                    "-t", f"{pause_ms / 1000.0:.3f}", "-c:a", "pcm_s16le", str(sil),
                ])
                if not ok_s:
                    raise RuntimeError(f"Pause fehlgeschlagen: {err_s}")
                segment_files.append(sil)
                cursor_sec += pause_ms / 1000.0

        concat_txt = tmp_dir / "concat.txt"
        concat_txt.write_text(
            "\n".join(f"file '{p.resolve().as_posix()}'" for p in segment_files) + "\n",
            encoding="utf-8",
        )
        voice_raw = sdir / "voice_raw.wav"
        ok_c, err_c = run_ffmpeg([
            "-f", "concat", "-safe", "0", "-i", str(concat_txt),
            "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", str(voice_raw),
        ])
        if not ok_c:
            raise RuntimeError(f"Concat fehlgeschlagen: {err_c}")

        voice_master = sdir / "voice_master.wav"
        m_cfg = data.get("mastering") or {}
        if m_cfg.get("enabled", True):
            hp = int(m_cfg.get("highpass_hz") or 80)
            nr = int(m_cfg.get("denoise_nr") or 12)
            lufs = float(m_cfg.get("normalize_lufs") or -14.0)
            filters = [f"highpass=f={hp}"]
            if nr > 0:
                filters.append(f"afftdn=nr={nr}:nf=-25")
            filters.extend([
                "equalizer=f=180:t=q:w=1.2:g=2",
                "equalizer=f=3200:t=q:w=1.5:g=2.5",
                "acompressor=threshold=-20dB:ratio=3:attack=10:release=120",
                f"loudnorm=I={lufs:.1f}:TP=-1.5:LRA=11",
            ])
            ok_m, err_m = run_ffmpeg([
                "-i", str(voice_raw), "-af", ",".join(filters),
                "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le", str(voice_master),
            ])
        else:
            ok_m, err_m = run_ffmpeg([
                "-i", str(voice_raw), "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le", str(voice_master),
            ])
        if not ok_m:
            raise RuntimeError(f"Mastering fehlgeschlagen: {err_m}")

        full_mix = sdir / "full_mix.wav"
        music_cfg = data.get("music")
        sfx_list = [s for s in (data.get("sfx") or []) if s.get("file") and (sdir / str(s["file"])).is_file()]
        has_music = isinstance(music_cfg, dict) and bool(music_cfg.get("file")) and (sdir / str(music_cfg["file"])).is_file()

        if not has_music and not sfx_list:
            shutil.copy2(voice_master, full_mix)
        else:
            inputs: List[str] = ["-i", str(voice_master)]
            filter_parts: List[str] = ["[0:a]asplit=2[v_mix][v_sc]"]
            mix_labels: List[str] = ["[v_mix]"]
            in_idx = 1

            if has_music and isinstance(music_cfg, dict):
                inputs.extend(["-stream_loop", "-1", "-i", str(sdir / str(music_cfg["file"]))])
                vol_db = float(music_cfg.get("volume_db", -18.0))
                if music_cfg.get("ducking", True):
                    filter_parts.append(
                        f"[{in_idx}:a]volume={vol_db:.1f}dB,atrim=0:{cursor_sec + 0.5:.3f}[m_vol];"
                        f"[m_vol][v_sc]sidechaincompress=threshold=0.04:ratio=6:attack=15:release=250[m_duck]"
                    )
                    mix_labels.append("[m_duck]")
                else:
                    filter_parts.append(f"[{in_idx}:a]volume={vol_db:.1f}dB,atrim=0:{cursor_sec + 0.5:.3f}[m_vol]")
                    mix_labels.append("[m_vol]")
                in_idx += 1

            take_start_by_idx = {int(item["index"]): float(item["start_sec"]) for item in timeline}
            for s_i, sfx in enumerate(sfx_list):
                inputs.extend(["-i", str(sdir / str(sfx["file"]))])
                base_sec = take_start_by_idx.get(int(sfx.get("at_take_index") or 1), 0.0)
                delay_ms = max(0, int((base_sec + float(sfx.get("offset_sec") or 0.0)) * 1000))
                svol = float(sfx.get("volume_db", -10.0))
                lbl = f"[sfx{s_i}]"
                filter_parts.append(f"[{in_idx}:a]volume={svol:.1f}dB,adelay={delay_ms}|{delay_ms}{lbl}")
                mix_labels.append(lbl)
                in_idx += 1

            filter_parts.append(
                f"{''.join(mix_labels)}amix=inputs={len(mix_labels)}:duration=first:normalize=0[out_a]"
            )
            ok_x, err_x = run_ffmpeg([
                *inputs, "-filter_complex", ";".join(filter_parts), "-map", "[out_a]",
                "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le", str(full_mix),
            ])
            if not ok_x:
                raise RuntimeError(f"3-Spur-Mix fehlgeschlagen: {err_x}")

        timeline_path = sdir / "timeline.json"
        write_json_atomic(timeline_path, {
            "session_id": data["session_id"],
            "project_slug": data["project_slug"],
            "total_duration_sec": round(cursor_sec, 3),
            "segments": timeline,
        })

        exports: Dict[str, Any] = {
            "voice_raw": voice_raw.name,
            "voice_master": voice_master.name,
            "full_mix": full_mix.name,
            "timeline": timeline_path.name,
            "total_duration_sec": round(cursor_sec, 3),
            "rendered_at": now_iso(),
        }
        if export_to_inbox:
            ibox_base = (inbox_root or SHORTS_INBOX_DIR).resolve()
            slug = sanitize_slug_fn(str(data.get("project_slug") or data["session_id"]), data["session_id"])
            dest = (ibox_base / slug).resolve()
            if not str(dest).startswith(str(ibox_base)):
                raise ValueError("Ungueltiger Projekt-Ordner")
            dest.mkdir(parents=True, exist_ok=True)
            shutil.copy2(voice_master, dest / "voice_master.wav")
            shutil.copy2(full_mix, dest / "full_mix.wav")
            shutil.copy2(timeline_path, dest / "timeline.json")
            exports["inbox_dir"] = (
                str(dest.relative_to(WORKSPACE_DIR).as_posix())
                if str(dest).startswith(str(WORKSPACE_DIR))
                else str(dest)
            )
            exports["exported_at"] = now_iso()

        data["exports"] = exports
        data["updated_at"] = now_iso()
        write_json_atomic(sdir / "session.json", data)
        return data
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)
