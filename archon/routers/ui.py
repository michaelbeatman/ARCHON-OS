"""Router fuer Live UI Editor und Design Studio (Text Replacement, HTML Freeze)."""
from __future__ import annotations

import asyncio
import logging
import os
import time
from pathlib import Path
from typing import List, Optional
from urllib.parse import quote

from fastapi import APIRouter, File, HTTPException, Request, UploadFile
from fastapi import Depends as _ArchonDepends
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse
from pydantic import BaseModel

from archon.core.constants import STUDIO_BG_UPLOAD_DIR
from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes

logger = logging.getLogger("archon.routers.ui")

router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes)], tags=["ui"])


def _require_admin(request: Request):
    # Zentraler Rollenzaun: eine Pruefung, ein Injectionspunkt, fail-closed.
    from archon.routers._rbac import require_admin_or_503

    require_admin_or_503(request)


def _full_html_target_files() -> list:
    """Die Zieldateien fuer "HTML einfrieren" (existierende Kandidaten)."""
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    workspace_dir = getattr(app_main, "WORKSPACE_DIR", "/app")
    candidates = [
        "/app/static/index.html",
        "static/index.html",
        os.path.join(os.path.dirname(os.path.abspath(app_main.__file__)), "static", "index.html"),
        os.path.join(workspace_dir, "static", "index.html"),
    ]
    return [p for p in set(candidates) if os.path.exists(p)]


class TextReplacementItem(BaseModel):
    original: str
    replacement: str


class TextReplacementsRequest(BaseModel):
    replacements: List[TextReplacementItem]


@router.post("/api/v1/ui/save-text-replacements")
def api_save_text_replacements(request: Request, req: TextReplacementsRequest):
    _require_admin(request)
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    workspace_dir = getattr(app_main, "WORKSPACE_DIR", "/app")
    candidates = [
        "/app/static/index.html",
        "static/index.html",
        os.path.join(os.path.dirname(os.path.abspath(app_main.__file__)), "static", "index.html"),
        os.path.join(workspace_dir, "static", "index.html"),
    ]
    target_files = [p for p in set(candidates) if os.path.exists(p)]
    if not target_files:
        raise HTTPException(status_code=404, detail="Keine static/index.html Datei gefunden.")

    total_replaced = 0
    for target_path in target_files:
        try:
            with open(target_path, "r", encoding="utf-8") as f:
                content = f.read()

            file_replaced = 0
            for item in req.replacements:
                orig = item.original
                repl = item.replacement
                if orig and repl and orig != repl and orig in content:
                    content = content.replace(orig, repl)
                    file_replaced += 1

            with open(target_path, "w", encoding="utf-8") as f:
                f.write(content)
            total_replaced = max(total_replaced, file_replaced)
        except Exception as err:
            logger.warning(f"Error saving replacements to {target_path}: {err}")

    if hasattr(app_main, "add_ticker"):
        app_main.add_ticker(
            "Live UI Editor",
            f"{total_replaced} Texte dauerhaft in index.html eingefroren & gespeichert.",
        )
    return {"status": "success", "replaced_count": total_replaced}


class FullHtmlSaveRequest(BaseModel):
    html: Optional[str] = None
    custom_css: Optional[str] = None


@router.post("/api/v1/ui/save-full-html")
def api_save_full_html(request: Request, req: FullHtmlSaveRequest):
    _require_admin(request)
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    fn_targets = getattr(app_main, "_full_html_target_files", _full_html_target_files)
    target_files = fn_targets()
    if not target_files:
        raise HTTPException(status_code=404, detail="Keine static/index.html Datei gefunden.")

    if not req.html or len(req.html.strip()) <= 100:
        raise HTTPException(
            status_code=400,
            detail="HTML fehlt oder ist zu kurz (< 100 Zeichen) — es wurde nichts geschrieben.",
        )

    written, failed = [], {}
    for target_path in target_files:
        tmp_path = f"{target_path}.tmp.{os.getpid()}"
        try:
            with open(tmp_path, "w", encoding="utf-8") as f:
                f.write(req.html)
                f.flush()
                os.fsync(f.fileno())
            os.replace(tmp_path, target_path)
            written.append(target_path)
        except Exception as err:
            failed[target_path] = str(err)
            if os.path.exists(tmp_path):
                try:
                    os.unlink(tmp_path)
                except OSError as _exc:
                    logger.debug("[ui] Ignorierte Ausnahme (Z.135): %s", _exc)

    if not written:
        raise HTTPException(
            status_code=500,
            detail={"code": "ui_html_save_failed", "params": {"failed": failed}},
        )
    if failed:
        logger.warning(f"[Design Studio] HTML nur teilweise gespeichert: {failed}")

    if hasattr(app_main, "add_ticker"):
        app_main.add_ticker("Design Studio", "HTML & Design-Stand erfolgreich eingefroren und gespeichert.")
    return {"status": "success", "written_to": written, "failed": failed}


@router.post("/api/studio/upload-bg", dependencies=[_ArchonDepends(_require_admin)])
async def api_studio_upload_bg(file: UploadFile = File(...)):
    """Lädt ein Hintergrundbild (JPG/PNG/WebP) für das CSS Live Studio hoch.
    Speichert unter /static/uploads/ und liefert die URL zurück."""
    allowed_ext = {
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
        ".gif": "image/gif",
    }
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in allowed_ext:
        raise HTTPException(status_code=400, detail={"code": "ui_file_type_not_allowed", "params": {"ext": ext}})
    from archon.core.runtime import read_upload_capped

    content = await read_upload_capped(
        file,
        max_bytes=8 * 1024 * 1024,
        status_code=400,
        detail="Bild zu groß (max. 8 MB).",
    )
    os.makedirs(STUDIO_BG_UPLOAD_DIR, exist_ok=True)
    ts = int(time.time() * 1000)
    safe_ext = ext if ext else ".jpg"
    out_name = f"studio-bg_{ts}{safe_ext}"
    out_path = os.path.join(STUDIO_BG_UPLOAD_DIR, out_name)
    def _write_studio_bg(path: str, data: bytes) -> None:
        with open(path, "wb") as f:
            f.write(data)
    await asyncio.to_thread(_write_studio_bg, out_path, content)
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    if hasattr(app_main, "add_ticker"):
        app_main.add_ticker("CSS Studio", f"Hintergrundbild hochgeladen: {out_name}")
    return {"status": "success", "url": f"/static/uploads/{out_name}", "filename": out_name, "size": len(content)}


@router.get("/hud")
def get_hud_page():
    hud_file = os.path.join("static", "hermes-hud", "index.html")
    if os.path.exists(hud_file):
        return FileResponse(hud_file)
    return FileResponse(os.path.join("static", "index.html"))


@router.get("/mobile")
@router.get("/m")
def get_mobile_cockpit():
    return FileResponse(
        os.path.join("static", "mobile.html"),
        headers={
            "Cache-Control": "no-cache, no-store, must-revalidate, max-age=0",
            "Pragma": "no-cache",
            "Expires": "0",
        },
    )


@router.get("/manifest.json")
def get_manifest():
    manifest_path = os.path.join("static", "manifest.json")
    if os.path.exists(manifest_path):
        return FileResponse(manifest_path, media_type="application/manifest+json")
    return JSONResponse(
        {"name": "Archon Mobile", "short_name": "Archon", "start_url": "/mobile", "display": "standalone"}
    )


@router.get("/v2")
def get_index_v2():
    return RedirectResponse(url="/app", status_code=302)


@router.get("/")
def get_index():
    """Wurzel leitet auf die React-UI unter /app um (M145 Batch 5, 10.12.2026).

    Die klassische Shell bleibt als dokumentierter Rückweg unter /legacy
    erreichbar (statt stillschweigend entfernt zu werden). Der frühere
    03.12.2026-Vorbehalt („React unvollständig") ist überholt: alle Bereiche
    sind als generierte React-Views vorhanden; verbleibende Legacy-Schuld
    (Aktionsbus/Classic-Skripte) wird per Roadmap M145 abgebaut.
    """
    return RedirectResponse(url="/app", status_code=302)


@router.get("/legacy")
@router.get("/legacy/{full_path:path}", include_in_schema=False)
def get_legacy_index(full_path: str = ""):
    """Klassische static/index.html als Fallback/Rueckweg."""
    return FileResponse(
        os.path.join("static", "index.html"),
        headers={
            "Cache-Control": "no-cache, no-store, must-revalidate, max-age=0",
            "Pragma": "no-cache",
            "Expires": "0",
        },
    )


@router.get("/login")
def get_login_index(request: Request):
    # React-App prüft die Session zentral (AppShell) und zeigt ggf. ihr
    # eigenes Login-Gate — die Classic-Shell wird dafür nicht mehr gebraucht.
    # `next` bleibt als Query erhalten (Auth-Gate wertet es nach dem Login aus).
    nxt = request.query_params.get("next") or ""
    target = f"/app?next={quote(nxt, safe='')}" if nxt else "/app"
    return RedirectResponse(url=target, status_code=302)


_UI_DIST_DIR = Path(__file__).resolve().parents[2] / "ui" / "dist"
_SPA_NO_CACHE_HEADERS = {
    "Cache-Control": "no-cache, no-store, must-revalidate, max-age=0",
    "Pragma": "no-cache",
    "Expires": "0",
}


def _serve_next_ui_spa(full_path: str = ""):
    """Liefert die gebaute React-SPA unter /app aus (Strangler-Fig parallel zu /).

    include_in_schema=False haelt den OpenAPI-Pfad-Ratchet unveraendert.
    """
    dist_root = _UI_DIST_DIR.resolve()
    index_file = dist_root / "index.html"
    if not index_file.is_file():
        return HTMLResponse(
            status_code=503,
            content=(
                "<!doctype html><html lang='de'><head><meta charset='utf-8'>"
                "<title>Archon OS Next UI — Nicht gebaut</title></head>"
                "<body style='font-family:system-ui,sans-serif;padding:2rem;max-width:600px'>"
                "<h1>Archon OS Next UI ist noch nicht gebaut</h1>"
                "<p>Bitte im Ordner <code>ui/</code> einmal <code>npm run build</code> ausführen.</p>"
                "<p><a href='/'>Zurück zum klassischen UI</a></p>"
                "</body></html>"
            ),
            headers=_SPA_NO_CACHE_HEADERS,
        )

    cleaned = (full_path or "").lstrip("/")
    if cleaned:
        try:
            candidate = (dist_root / cleaned).resolve()
            if os.path.commonpath([str(dist_root), str(candidate)]) == str(dist_root) and candidate.is_file():
                return FileResponse(str(candidate))
        except ValueError:
            pass

    return FileResponse(str(index_file), headers=_SPA_NO_CACHE_HEADERS)


@router.get("/app", include_in_schema=False)
def get_next_ui_root():
    return _serve_next_ui_spa("")


@router.get("/app/{full_path:path}", include_in_schema=False)
def get_next_ui_subpath(full_path: str):
    return _serve_next_ui_spa(full_path)


@router.get("/favicon.ico", include_in_schema=False)
def get_favicon_ico():
    icon = Path(__file__).resolve().parents[2] / "static" / "favicon.ico"
    if icon.is_file():
        return FileResponse(str(icon))
    return _serve_next_ui_spa("favicon.ico")


@router.get("/apple-touch-icon.png", include_in_schema=False)
def get_apple_touch_icon():
    icon = Path(__file__).resolve().parents[2] / "static" / "apple-touch-icon.png"
    if icon.is_file():
        return FileResponse(str(icon))
    return _serve_next_ui_spa("apple-touch-icon.png")


