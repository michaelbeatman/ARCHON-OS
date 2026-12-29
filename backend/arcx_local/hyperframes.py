"""ARCX-Baustein "hyperframes": macht aus kurzen Texten ein animiertes Video, ueber einen lokalen HyperFrames-Server.

Der Baustein baut die Seite selbst. Fremdes HTML nimmt er nicht an, weil der Server es in einem echten Browser ausfuehrt.
"""
from __future__ import annotations

import html
import re
import uuid
from pathlib import Path
from typing import Any, Dict, List, Mapping, Tuple

from backend.arcx_connectors import ConnectorError, number
from backend.arcx_local import guarded, local_url, server
from backend.media_cut import SIZES

_MAX_SCENES, _MAX_LINES, _MAX_SECONDS = 12, 6, 180.0
_COLOUR = re.compile(r"#[0-9a-fA-F]{6}")
Scene = Tuple[str, List[str], float]

_CSS = """
*{{box-sizing:border-box;margin:0}}
body{{background:{back}}}
#film{{position:relative;width:{width}px;height:{height}px;overflow:hidden;background:{back};color:{text};
 font-family:Inter,"Segoe UI","DejaVu Sans",Arial,sans-serif}}
.clip{{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;padding:{pad}px;gap:{gap}px}}
.bar{{width:{bar}px;height:{thin}px;background:{accent};transform-origin:left;animation:grow .6s ease-out both}}
h1{{font-size:{big}px;line-height:1.1;font-weight:800;overflow-wrap:anywhere;hyphens:auto}}
p{{font-size:{small}px;line-height:1.35;overflow-wrap:anywhere;hyphens:auto}}
h1,p{{animation:rise .7s cubic-bezier(.2,.8,.2,1) both}}
@keyframes rise{{from{{opacity:0;transform:translateY({gap}px)}}to{{opacity:1;transform:none}}}}
@keyframes grow{{from{{transform:scaleX(0)}}to{{transform:none}}}}
"""


def _scenes(raw: str, fixed: float) -> List[Scene]:
    """Leerzeile trennt die Bilder. Erste Zeile ist die Ueberschrift, der Rest sind Stichpunkte."""
    found = []
    for block in re.split(r"\n\s*\n", raw.replace("\r\n", "\n").strip()):
        lines = [re.sub(r"^\s*(#+|[-*•])\s+", "", line).strip() for line in block.split("\n") if line.strip()]
        if not lines:
            continue
        if len(lines) > _MAX_LINES + 1:
            raise ConnectorError("INPUT_INVALID", f"Ein Bild darf höchstens {_MAX_LINES} Zeilen unter der Überschrift haben: „{lines[0][:60]}“.")
        seconds = fixed or min(10.0, max(3.0, 1.5 + 0.4 * len(" ".join(lines).split())))
        found.append((lines[0], lines[1:], round(seconds, 2)))
    if not found or len(found) > _MAX_SCENES:
        raise ConnectorError("INPUT_INVALID", f"Es braucht 1 bis {_MAX_SCENES} Bilder, getrennt durch eine Leerzeile.")
    if sum(scene[2] for scene in found) > _MAX_SECONDS:
        raise ConnectorError("INPUT_INVALID", f"Das Video darf höchstens {_MAX_SECONDS:.0f} Sekunden lang sein.")
    return found


def _colour(settings: Mapping[str, Any], key: str, default: str) -> str:
    value = str(settings.get(key) or default).strip()
    if not _COLOUR.fullmatch(value):
        raise ConnectorError("INPUT_INVALID", f"{key} muss eine Farbe wie {default} sein.")
    return value


def page(scenes: List[Scene], size: Tuple[int, int], settings: Mapping[str, Any]) -> str:
    unit = min(size) / 1080
    css = _CSS.format(
        width=size[0], height=size[1], back=_colour(settings, "background", "#0f172a"), text=_colour(settings, "text_color", "#f8fafc"),
        accent=_colour(settings, "accent", "#f59e0b"), pad=round(110 * unit), gap=round(36 * unit), bar=round(140 * unit),
        thin=round(12 * unit), big=round(96 * unit), small=round(52 * unit))
    parts, start = [], 0.0
    for title, lines, seconds in scenes:
        # HyperFrames zaehlt CSS-Animationen ab Beginn des jeweiligen Bildes.
        rows = ['<div class="bar"></div>', f'<h1 style="animation-delay:.1s">{html.escape(title)}</h1>']
        rows += [f'<p style="animation-delay:{0.5 + 0.35 * i:.2f}s">{html.escape(line)}</p>' for i, line in enumerate(lines)]
        parts.append(f'<section class="clip" data-start="{start:.2f}" data-duration="{seconds:.2f}" data-track-index="0">{"".join(rows)}</section>')
        start += seconds
    return (f'<!doctype html><html lang="de"><head><meta charset="utf-8"><style>{css}</style></head><body>'
            f'<div id="film" data-composition-id="film" data-width="{size[0]}" data-height="{size[1]}" data-start="0" data-duration="{start:.2f}">'
            f'{"".join(parts)}</div></body></html>')


async def _render(
    inputs: Mapping[str, Any], settings: Mapping[str, Any], folder: str, node: Mapping[str, Any], credentials: Mapping[str, str],
) -> Dict[str, Any]:
    shape = str(inputs.get("aspect_ratio") or "9:16").strip()
    if shape not in SIZES:
        raise ConnectorError("INPUT_INVALID", f"aspect_ratio kann nur {', '.join(SIZES)} sein.")
    fixed = number(inputs.get("seconds_per_scene") or 0, "seconds_per_scene")
    if fixed and not 1 <= fixed <= 30:
        raise ConnectorError("INPUT_INVALID", "seconds_per_scene muss zwischen 1 und 30 liegen.")
    scenes = _scenes(str(inputs.get("scenes") or ""), fixed)
    api = server("HyperFrames", local_url(settings.get("server_url")), node,
                 {"Authorization": f"Bearer {credentials.get('HYPERFRAMES_TOKEN', '')}"}, max_bytes=300 * 1024 * 1024)
    answer = await api.post_json("render", {"html": page(scenes, SIZES[shape], settings), "fps": 30, "quality": "standard", "format": "mp4"})
    token = str(answer.get("outputToken") or "")
    if not re.fullmatch(r"[A-Za-z0-9_-]{8,100}", token):
        raise ConnectorError("MEDIA_FAILED", f"HyperFrames hat kein Video geliefert. {str(answer.get('error') or '')[:300]}".strip())
    data = await api.get(f"outputs/{token}", accept="video/mp4")
    if data[4:8] != b"ftyp":
        raise ConnectorError("DOWNLOAD_FAILED", "HyperFrames hat keine brauchbare MP4-Datei geliefert.")
    target = Path(folder) / f"animation_{uuid.uuid4().hex[:8]}.mp4"
    target.write_bytes(data)
    seconds = sum(scene[2] for scene in scenes)
    return {"video_path": str(target), "content": f"Animiertes Video fertig: {len(scenes)} Bilder, {seconds:.0f} Sekunden, ohne Ton.\n{target}"}


async def run_aex(
    inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any], credentials: Mapping[str, str],
) -> Dict[str, Any]:
    return await guarded(_render(inputs, settings, artifact_dir, node, credentials))
