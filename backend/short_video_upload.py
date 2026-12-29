# -*- coding: utf-8 -*-
"""Privater YouTube-Upload fertiger Kurzvideos ueber n8n.

Archon schickt Video, Titel, Beschreibung und Hashtags an den n8n-Workflow aus
`scripts/n8n_youtube_upload.json`. Die Google-Anmeldung liegt nur in n8n. Der
Workflow laedt immer privat hoch, veroeffentlicht wird von Hand.
Der Stand je Video steht in `upload.json` neben `fertig.mp4`.
"""
from __future__ import annotations

import asyncio
import json
import os
import re
import secrets
import threading
import time
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

import httpx

from backend import for_you
from backend.voiceover_render import WORKSPACE_DIR

WEBHOOK_PATH = "/webhook/archon-youtube-upload"
META_NAME = "upload.json"
MAX_TITLE, MAX_DESCRIPTION, MAX_TAGS = 100, 5000, 480
CATEGORY_ID = "22"  # „Menschen und Blogs", passt zu jedem Thema
UPLOAD_TIMEOUT_SEC = 900
# n8n nimmt je Aufruf hoechstens 200 MB an.
MAX_VIDEO_BYTES = 190 * 1024 * 1024
_LOCK = threading.Lock()
_LABEL_RE = re.compile(
    r"^[\s#*\d.)>-]*(?:(?:kurze|passende|prägnanter|praegnanter)\s+)?"
    r"(titel|beschreibung|hashtags?)\b[^:\n]{0,25}?(?::|\*\*|$)[\s*:]*(.*)$",
    re.IGNORECASE,
)
_TAG_LINE_RE = re.compile(r"^[\s*]*#\w+(?:[\s,]+#\w+)*[\s*]*$")


class UploadError(ValueError):
    """Fachlicher Fehler mit fertigem deutschen Text fuer die Oberflaeche."""

    def __init__(self, text: str, status: str = "failed") -> None:
        super().__init__(text)
        self.status = status


def upload_key() -> str:
    """Schluessel zwischen Archon und n8n; entsteht beim ersten Aufruf."""
    path = WORKSPACE_DIR / "data" / ".n8n_upload_key"
    if not path.is_file():
        path.parent.mkdir(parents=True, exist_ok=True)
        try:
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        except FileExistsError:
            pass
        else:
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                handle.write(secrets.token_urlsafe(32))
    return path.read_text(encoding="utf-8").strip()


# --------------------------------------------------------------------------
# Titel, Beschreibung, Hashtags
# --------------------------------------------------------------------------
def parse_package(text: str) -> Dict[str, str]:
    """Liest die drei Abschnitte aus dem Upload-Paket des Texters."""
    parts: Dict[str, List[str]] = {"titel": [], "beschreibung": [], "hashtag": []}
    current = ""
    for line in str(text or "").splitlines():
        match = _LABEL_RE.match(line)
        if match:
            current = match.group(1).lower().rstrip("s")
            line = match.group(2)
        if current == "beschreibung" and _TAG_LINE_RE.match(line):
            parts["hashtag"].append(line)
        elif current:
            parts[current].append(line.rstrip())
    title = next((ln.strip(' *"„“”#') for ln in parts["titel"] if ln.strip(' *"„“”#-')), "")
    description = re.sub(r"\*\*|^-{3,}$", "", "\n".join(parts["beschreibung"]), flags=re.MULTILINE).strip()
    return {"title": title, "description": description, "hashtags": _hashtags(" ".join(parts["hashtag"]))}


def _hashtags(text: str) -> str:
    words = [re.sub(r"[^\w]", "", w) for w in re.split(r"[\s,;]+", str(text or ""))]
    return " ".join(f"#{w}" for w in dict.fromkeys(w for w in words if w))


def clean_meta(title: str, description: str, hashtags: str) -> Dict[str, str]:
    """Haelt die Grenzen von YouTube ein (spitze Klammern sind dort verboten)."""
    tags = _hashtags(hashtags)
    while len(tags) > MAX_TAGS:
        tags = tags.rpartition(" ")[0]
    plain = {k: str(v or "").replace("<", "").replace(">", "").strip() for k, v in (("t", title), ("d", description))}
    return {
        "title": " ".join(plain["t"].split())[:MAX_TITLE].strip(),
        "description": plain["d"][: MAX_DESCRIPTION - len(tags) - 2],
        "hashtags": tags,
    }


# --------------------------------------------------------------------------
# Stand je Video
# --------------------------------------------------------------------------
def _meta_path(session: Dict[str, Any]) -> Path:
    return for_you.video_path(session).with_name(META_NAME)


def _read(path: Path) -> Dict[str, Any]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def _write(path: Path, data: Dict[str, Any]) -> Dict[str, Any]:
    from backend.voiceover_studio import write_json_atomic

    write_json_atomic(path, data)
    return data


def load_meta(session: Dict[str, Any], package: str, fallback_title: str) -> Dict[str, Any]:
    """Gespeicherte Angaben, sonst der Vorschlag aus dem Upload-Paket."""
    saved = _read(_meta_path(session))
    if saved.get("title"):
        return saved
    draft = parse_package(package)
    return {
        **clean_meta(draft["title"] or fallback_title, draft["description"], draft["hashtags"]),
        "enabled": bool(saved.get("enabled", True)),
    }


def forget_texts(session: Dict[str, Any]) -> None:
    """Verwirft Titel und Texte vor dem Upload, damit der neue Vorschlag gilt."""
    path = _meta_path(session)
    saved = _read(path)
    if saved and not saved.get("video_id"):
        _write(path, {"enabled": bool(saved.get("enabled", True))})


def save_meta(session: Dict[str, Any], run_id: str, meta: Dict[str, Any]) -> Dict[str, Any]:
    clean = clean_meta(meta.get("title") or "", meta.get("description") or "", meta.get("hashtags") or "")
    if not clean["title"]:
        raise UploadError("Das Video braucht einen Titel.")
    path = _meta_path(session)
    old = _read(path)
    if old.get("video_id"):
        return old
    return _write(path, {**old, **clean, "enabled": bool(meta.get("enabled", True)), "run_id": run_id, "status": "waiting", "message": ""})


def _public(data: Dict[str, Any]) -> Dict[str, Any]:
    status = str(data.get("status") or "")
    message = str(data.get("message") or "")
    if status == "uploading" and time.time() - float(data.get("started_at") or 0) > UPLOAD_TIMEOUT_SEC + 60:
        status, message = "unclear", _UNCLEAR
    vid = str(data.get("video_id") or "")
    return {
        "run_id": data.get("run_id"), "title": data.get("title"), "status": status, "message": message,
        "url": f"https://studio.youtube.com/video/{vid}/edit" if vid else "",
        "updated_at": data.get("updated_at") or data.get("started_at") or 0,
    }


def list_uploads(limit: int = 5) -> List[Dict[str, Any]]:
    """Die letzten abgenommenen Videos mit Upload-Stand, neueste zuerst."""
    from backend import voiceover_render as render

    files = [p for p in Path(render.SHORTS_INBOX_DIR).glob(f"*/{META_NAME}") if p.is_file()]
    files.sort(key=lambda p: p.stat().st_mtime, reverse=True)
    out = [_public(d) for d in map(_read, files) if d.get("run_id") and d.get("enabled") and d.get("status") != "waiting"]
    return out[:limit]


# --------------------------------------------------------------------------
# Hochladen
# --------------------------------------------------------------------------
_UNCLEAR = (
    "Es kam keine Antwort von n8n. Schau zuerst in YouTube Studio nach, ob das Video schon da ist, "
    "sonst liegt es danach doppelt im Kanal."
)


def _explain(status_code: int, error: str) -> str:
    if status_code == 404:
        return "In n8n ist der YouTube-Upload noch nicht eingerichtet."
    if status_code == 403:
        return "n8n lehnt den Schlüssel von Archon ab. Die Einrichtung muss einmal neu laufen."
    low = error.lower()
    if any(word in low for word in ("access token", "refresh token", "invalid_grant", "unauthorized", "any credentials set")):
        return "In n8n fehlt die Anmeldung bei YouTube, oder sie ist abgelaufen."
    if "forbidden" in low:
        return "YouTube hat den Upload abgelehnt. Oft ist die Anmeldung abgelaufen oder das Tageslimit erreicht."
    return f"Der Upload ist fehlgeschlagen: {error or f'n8n meldet Fehler {status_code}'}"


def _n8n_base_url() -> str:
    # Wie workflow_node_plugins.n8n_default_base_url; ein Import von dort waere ein Zyklus.
    return str(os.environ.get("N8N_URL") or "").strip().rstrip("/") or "http://n8n:5678"


def _send(video: Path, meta: Dict[str, Any]) -> Dict[str, Any]:
    from backend.privacy_router import get_privacy_config

    if bool(get_privacy_config().get("zero_egress_strict")):
        raise UploadError("Der strenge Datenschutz-Modus ist an, deshalb verlässt kein Video den Rechner.")
    if video.stat().st_size > MAX_VIDEO_BYTES:
        raise UploadError("Das Video ist größer als 190 MB und passt nicht durch n8n.")
    tags = str(meta["hashtags"])
    fields = {
        "title": meta["title"],
        "description": f"{meta['description']}\n\n{tags}".strip(),
        "tags": tags.replace("#", "").replace(" ", ","),
        "category_id": CATEGORY_ID,
        "language": "de",
    }
    try:
        with video.open("rb") as handle, httpx.Client(trust_env=False, timeout=httpx.Timeout(UPLOAD_TIMEOUT_SEC, connect=10)) as client:
            res = client.post(
                f"{_n8n_base_url()}{WEBHOOK_PATH}",
                headers={"X-Archon-Upload-Key": upload_key()},
                data=fields,
                files={"video": ("video.mp4", handle, "video/mp4")},
            )
    except (httpx.ConnectError, httpx.ConnectTimeout) as exc:
        raise UploadError("n8n antwortet nicht. Läuft der Container n8n?") from exc
    except httpx.HTTPError as exc:
        raise UploadError(_UNCLEAR, "unclear") from exc
    try:
        body = res.json()
    except ValueError:
        body = {}
    body = body if isinstance(body, dict) else {}
    if res.status_code == 200 and body.get("video_id"):
        return body
    if res.status_code == 200:
        raise UploadError(_UNCLEAR, "unclear")
    raise UploadError(_explain(res.status_code, str(body.get("error") or "")))


def upload_video(run_id: str) -> Dict[str, Any]:
    """Laedt das abgenommene Video des Laufs privat hoch, hoechstens einmal erfolgreich."""
    session = for_you._read_session(run_id)
    if not session:
        raise UploadError("Zu diesem Lauf gibt es keine Aufnahme.")
    return _upload_once(_meta_path(session), for_you.video_path(session))


def _upload_once(path: Path, video: Path) -> Dict[str, Any]:
    """``path`` haelt den Stand fest, damit dasselbe Video nicht zweimal hochgeladen wird."""
    with _LOCK:
        meta = _read(path)
        if meta.get("video_id"):
            return _public(meta)
        if not meta.get("title") or not meta.get("enabled"):
            raise UploadError("Dieses Video ist nicht für den Upload freigegeben.")
        if not video.is_file():
            raise UploadError("Zu diesem Lauf gibt es kein fertiges Video.")
        if _public(meta)["status"] == "uploading":
            raise UploadError("Der Upload läuft schon.")
        meta = _write(path, {**meta, "status": "uploading", "message": "", "started_at": time.time()})
    try:
        body = _send(video, meta)
    except (UploadError, OSError) as exc:
        status = getattr(exc, "status", "failed")
        return _public(_write(path, {**meta, "status": status, "message": str(exc), "updated_at": time.time()}))
    note = "" if body.get("ai_label") else "Bitte setze in YouTube Studio noch das Häkchen für KI-Inhalte, das hat nicht geklappt."
    return _public(
        _write(path, {**meta, "status": "done", "message": note, "video_id": str(body["video_id"]), "updated_at": time.time()})
    )


def send_test_video() -> str:
    """Laedt ein Testbild von drei Sekunden privat hoch und liefert den Link (Probe der Einrichtung)."""
    import tempfile

    from backend.voiceover_render import run_ffmpeg

    with tempfile.TemporaryDirectory(prefix="archon_upload_") as tmp:
        video = Path(tmp) / "test.mp4"
        ok, err = run_ffmpeg(["-f", "lavfi", "-i", "testsrc=duration=3:size=1080x1920:rate=30", "-pix_fmt", "yuv420p", str(video)])
        if not ok:
            raise UploadError(f"Das Testvideo ließ sich nicht erzeugen: {err}")
        meta = clean_meta("Archon Testvideo, bitte löschen", "Probe der Verbindung zwischen Archon und YouTube.", "")
        return f"https://studio.youtube.com/video/{_send(video, meta)['video_id']}/edit"


async def execute_upload_node(
    node: Dict[str, Any], upstream: Dict[str, Any], kanban_task_id: Optional[str], kanban_update: Callable[..., None]
) -> Dict[str, Any]:
    """Workflow-Schritt nach der Endabnahme. Ein Fehler beendet den Lauf nicht, er steht in Human Interaction."""
    await asyncio.to_thread(kanban_update, kanban_task_id, "in_progress")
    run_id = str(node.get("_dag_run_id") or "")
    out: Dict[str, Any] = {"status": "success", "node_id": node.get("id"), "kanban_task_id": kanban_task_id, "uploaded": False}
    try:
        video = _upstream_video(upstream)
        if video:
            out.update(await asyncio.to_thread(_upload_file, video, node, upstream))
        else:
            out.update(await asyncio.to_thread(_upload_after_approval, run_id, upstream))
    except (UploadError, for_you.ForYouError, OSError) as exc:
        out["content"] = f"Nicht hochgeladen. {exc}"
    await asyncio.to_thread(kanban_update, kanban_task_id, "done", result=out["content"])
    return out


def _upstream_video(upstream: Dict[str, Any]) -> str:
    """Video eines Vorschritts, zum Beispiel vom Baustein "short-video"."""
    return next((str(v["video_path"]) for v in upstream.values() if isinstance(v, dict) and v.get("video_path")), "")


def _upload_file(raw: str, node: Dict[str, Any], upstream: Dict[str, Any]) -> Dict[str, Any]:
    from backend.arcx_connectors import ConnectorError, Inputs

    if node.get("hitl_approved") is not True:
        raise UploadError("Dieser Schritt braucht deine Freigabe.")
    try:
        video = Inputs({"file_path": raw}).file()
    except ConnectorError as exc:
        raise UploadError(str(exc)) from exc
    fields = next((v["parsed_output"] for v in upstream.values()
                   if isinstance(v, dict) and isinstance(v.get("parsed_output"), dict) and v["parsed_output"].get("titel")), None)
    if not fields:
        raise UploadError("Es fehlt ein Vorschritt mit Titel, Beschreibung und Hashtags.")
    clean = clean_meta(str(fields["titel"]), str(fields.get("beschreibung") or ""), str(fields.get("hashtags") or ""))
    path = video.with_suffix(".upload.json")
    if not _read(path):
        _write(path, {**clean, "enabled": True, "status": "waiting"})
    return _outcome(_upload_once(path, video))


def _outcome(result: Dict[str, Any]) -> Dict[str, Any]:
    if result["status"] == "done":
        return {"uploaded": True, "content": f"Privat auf YouTube hochgeladen: {result['url']} {result['message']}".strip()}
    return {"content": f"Nicht hochgeladen. {result['message']}"}


def _upload_after_approval(run_id: str, upstream: Dict[str, Any]) -> Dict[str, Any]:
    session = for_you._read_session(run_id)
    if not session or not for_you.video_path(session).is_file():
        raise UploadError("Zu diesem Lauf gibt es kein fertiges Video.")
    if not _read(_meta_path(session)):
        # Abnahme ausserhalb von Human Interaction: der Vorschlag des Texters gilt.
        package = str((upstream.get("kv_package") or {}).get("content") or "")
        title = for_you.parse_script(upstream.get("kv_script"))["titel"]
        save_meta(session, run_id, load_meta(session, package, title))
    if not _read(_meta_path(session)).get("enabled"):
        return {"content": "Nicht hochgeladen, so hast du es bei der Abnahme gewählt."}
    return _outcome(upload_video(run_id))
