"""
views_core.py - Zentraler Code-Contract & API-Provider für Archon OS Frontend Views

Stellt Backend-Endpunkte und Datenstrukturen für:
- View 1: Eingang (view_inbox) - Intern (System-Events / Approvals), E-Mails, Telegram
- View 2: Zentralbibliothek (view_library) - AnythingLLM RAG Index & Obsidian Vault Tree/Content
- View 3: Showroom (view_showroom) - Berichte (.md/.txt) & Web-Artefakte (.html)
"""

import asyncio
import datetime
import html
import json
import logging
import os
import re
import shutil
import sys
import tempfile
import threading
import time
from pathlib import Path
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request

logger = logging.getLogger("archon.views_core")

from pydantic import BaseModel, Field  # noqa: E402

from archon.routers._rbac import forbid_viewer_writes, require_admin_or_503  # noqa: E402

try:
    from utils.path_jail import PathJailError, safe_filename, safe_path_within
except ImportError:  # pragma: no cover - direkter Aufruf ausserhalb des Repo-Roots
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from utils.path_jail import PathJailError, safe_filename, safe_path_within

router = APIRouter(prefix="/api/views", tags=["views_core"])

# Pfad-SSOT: archon.core.runtime ist die einzige Wahrheit für Host/Docker-Pfade.
from archon.core import runtime as _runtime  # noqa: E402
from backend.document_author import report_author  # noqa: E402

WORKSPACE_DIR = _runtime.WORKSPACE_DIR
MEMORY_DIR = _runtime.MEMORY_DIR

def get_inbox_email_dir() -> str:
    candidates = ["/opt/data/inbox/emails", os.path.join(MEMORY_DIR, "inbox", "emails"), "data/inbox/emails"]
    for c in candidates:
        if os.path.exists(c):
            return c
    path = os.path.join(MEMORY_DIR, "inbox", "emails")
    os.makedirs(path, exist_ok=True)
    return path

def get_inbox_telegram_dir() -> str:
    candidates = ["/opt/data/inbox/telegram", os.path.join(MEMORY_DIR, "inbox", "telegram"), "data/inbox/telegram"]
    for c in candidates:
        if os.path.exists(c):
            return c
    path = os.path.join(MEMORY_DIR, "inbox", "telegram")
    os.makedirs(path, exist_ok=True)
    return path

def get_inbox_webhook_dir() -> str:
    candidates = ["/opt/data/inbox/webhooks", os.path.join(MEMORY_DIR, "inbox", "webhooks"), "data/inbox/webhooks"]
    for c in candidates:
        if os.path.exists(c):
            return c
    path = os.path.join(MEMORY_DIR, "inbox", "webhooks")
    os.makedirs(path, exist_ok=True)
    return path

def get_reports_dir() -> str:
    candidates = ["/projects/builds/reports", os.path.join(WORKSPACE_DIR, "builds", "reports"), "agent_workspace/builds/reports"]
    for c in candidates:
        if os.path.exists(c):
            return c
    path = os.path.join(WORKSPACE_DIR, "builds", "reports")
    os.makedirs(path, exist_ok=True)
    return path

def get_apps_dir() -> str:
    candidates = ["/projects/builds/apps", os.path.join(WORKSPACE_DIR, "builds", "apps"), "agent_workspace/builds/apps"]
    for c in candidates:
        if os.path.exists(c):
            return c
    path = os.path.join(WORKSPACE_DIR, "builds", "apps")
    os.makedirs(path, exist_ok=True)
    return path

def resolve_obsidian_vault_dir() -> str:
    # Einziger Resolver: archon.core.runtime.resolve_obsidian_vault_path.
    resolved = _runtime.resolve_obsidian_vault_path()
    if resolved and os.path.exists(resolved):
        return resolved
    default_path = os.path.join(WORKSPACE_DIR, "obsidian_vault")
    os.makedirs(default_path, exist_ok=True)
    return default_path

# =========================================================================
# 1. VIEW: EINGANG (/api/views/inbox)
# =========================================================================

@router.get("/inbox/items")
async def get_inbox_items():
    """
    Liefert die 3 Spalten gemäß Architektur:
    - internal: System-Events, Freigaben, Logs (mit Badges ERROR, GATE, SYSTEM)
    - emails: Dateien aus /opt/data/inbox/emails/ (.json / .txt)
    - telegram: Dateien aus /opt/data/inbox/telegram/ (.json mit Typ-Badges)
    Sortiert: Neueste oben.
    """
    try:
        from views.view_inbox import (
            load_email_messages,
            load_internal_events,
            load_telegram_messages,
            load_webhook_events,
        )
        wh = load_webhook_events()
        intern = load_internal_events()
        emails = load_email_messages()
        tg = load_telegram_messages()
        return {
            "webhooks": wh,
            "webhook": wh,
            "internal": intern,
            "intern": intern,
            "emails": emails,
            "email": emails,
            "telegram": tg,
            "messenger": tg
        }
    except Exception:
        # Defensiver Fallback falls Import scheitert: ehrlicher Leerzustand
        # (FINAL-HIGH-01-01: keine erfundenen System-Events mehr).
        return {
            "internal": [],
            "emails": [],
            "telegram": []
        }


@router.get("/inbox/file")
async def get_inbox_file_content(request: Request, path: str = Query(...)):
    """Liest den vollen Dateiinhalt eines Inbox-Elements.

    M-02(a): Vorher wurde jeder Pfad roh geoeffnet. Jetzt: Rollenzaun plus Jail
    auf die beiden Inbox-Verzeichnisse.
    """
    require_admin_or_503(request)  # RBAC: Rohdatei-Lesen ist Admin-Sache
    try:
        real_path = safe_path_within(
            path, [get_inbox_email_dir(), get_inbox_telegram_dir(), get_inbox_webhook_dir()],
            must_exist=False, allow_dirs=False,
        )
    except PathJailError as exc:
        raise HTTPException(status_code=403, detail=f"Pfad nicht erlaubt: {exc}")
    if not os.path.isfile(real_path):
        raise HTTPException(status_code=404, detail="Datei nicht gefunden.")
    try:
        content = await asyncio.to_thread(_view_io_sync, real_path, "text")
        return {
            "path": real_path,
            "filename": os.path.basename(real_path),
            "content": content
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Fehler beim Lesen: {str(e)}")


# =========================================================================
# 2. VIEW: ZENTRALBIBLIOTHEK (/api/views/library)
# =========================================================================

VAULT_CACHE_FILE = os.path.join(MEMORY_DIR, "obsidian_vault_tree_cache.json")
_vault_tree_in_memory_cache = None
_vault_tree_cache_time = 0
_vault_is_scanning = False
# N-09: Check-then-Act ueber Threads. Ohne Sperre starten N gleichzeitige
# Cold-Requests N Scans und schreiben alle in dieselbe Cache-Datei; mit
# ``open(...,"w")`` kann ein Abbruch sie abschneiden (halber JSON-File).
# Der Lock deckt die Belegung des Scan-Flags ab, der atomare Write
# (tmp + os.replace) die Datei.
_vault_scan_lock = threading.Lock()

def _write_cache_atomic(path: str, payload: Dict[str, Any]) -> None:
    """Schreibt den Vault-Cache atomar (tmp + replace) — nie ein halbes JSON."""
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    tmp_path = f"{path}.tmp.{os.getpid()}.{threading.get_ident()}"
    try:
        with open(tmp_path, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_path, path)
    finally:
        if os.path.exists(tmp_path):
            try:
                os.unlink(tmp_path)
            except OSError as rm_exc:
                logger.debug(f"[ViewsCore] Temp-Datei {tmp_path} nicht entfernt: {rm_exc}")

def _atomic_write_text(path: str, content: str) -> None:
    """D03/MED: Text atomar schreiben (tmp + fsync + os.replace + dir-fsync)."""
    directory = os.path.dirname(os.path.abspath(path)) or "."
    os.makedirs(directory, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=directory, prefix=".tmp_", suffix=".css")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(content)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
        try:
            dir_fd = os.open(directory, os.O_RDONLY)
            try:
                os.fsync(dir_fd)
            finally:
                os.close(dir_fd)
        except OSError:
            pass
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise

def _build_vault_tree_fast(current_dir, rel_path="", depth=0, max_depth=4):
    if depth > max_depth:
        return []
    items = []  # type: ignore[var-annotated]
    try:
        with os.scandir(current_dir) as it:
            entries = sorted(it, key=lambda e: e.name)
    except Exception:
        return items

    for entry in entries:
        name = entry.name
        if name.startswith(".") or name in ["node_modules", ".git", ".obsidian", ".trash", "AgenticOS-2026", ".flatnotes"]:
            continue
        entry_rel = f"{rel_path}/{name}" if rel_path else name
        try:
            is_dir = entry.is_dir(follow_symlinks=False)
        except OSError:
            continue

        if is_dir:
            children = _build_vault_tree_fast(entry.path, entry_rel, depth=depth + 1, max_depth=max_depth)
            items.append({
                "name": name,
                "path": entry_rel,
                "type": "directory",
                "children": children
            })
        else:
            lower = name.lower()
            if lower.endswith((".md", ".txt", ".canvas", ".json", ".pdf", ".epub")):
                try:
                    sz = entry.stat(follow_symlinks=False).st_size
                except OSError:
                    sz = 0
                items.append({
                    "name": name,
                    "path": entry_rel,
                    "type": "file",
                    "extension": os.path.splitext(name)[1].lower(),
                    "size": sz
                })
    return items

def _refresh_vault_cache_worker(vault_dir):
    global _vault_tree_in_memory_cache, _vault_tree_cache_time, _vault_is_scanning
    # N-09: Das Scan-Flag wird unter dem Lock gesetzt (Check-then-Act ueber
    # Threads). Ein Thread, der den Lock nicht bekommt, bricht ab, statt
    # parallel zu scannen und dieselbe Datei zu schreiben.
    with _vault_scan_lock:
        if _vault_is_scanning:
            return None
        _vault_is_scanning = True
    try:
        tree = _build_vault_tree_fast(vault_dir)
        _vault_tree_in_memory_cache = tree
        _vault_tree_cache_time = time.time()  # type: ignore[assignment]
        # N-09: atomarer Write — die Cache-Datei kann nie halb geschrieben sein.
        _write_cache_atomic(
            VAULT_CACHE_FILE,
            {"vault_path": vault_dir, "tree": tree, "updated_at": _vault_tree_cache_time},
        )
        return tree
    except Exception as e:
        print(f"Fehler im Vault-Cache Worker: {e}")
        return None
    finally:
        with _vault_scan_lock:
            _vault_is_scanning = False

@router.get("/library/vault/tree")
async def get_vault_tree(force_refresh: bool = False):
    """Liefert den Verzeichnisbaum des Obsidian Vaults mit sofortigem Cache & Background-Sync."""
    global _vault_tree_in_memory_cache, _vault_tree_cache_time
    vault_dir = resolve_obsidian_vault_dir()
    now = time.time()

    # 1. In-Memory Cache prüfen
    if not force_refresh and _vault_tree_in_memory_cache and (now - _vault_tree_cache_time < 300):
        return {
            "vault_path": vault_dir,
            "tree": _vault_tree_in_memory_cache,
            "cached": True,
            "source": "memory"
        }

    # 2. Persistenter Disk-Cache prüfen
    if not force_refresh and os.path.exists(VAULT_CACHE_FILE):
        try:
            disk_cache = await asyncio.to_thread(_view_io_sync, VAULT_CACHE_FILE, "json")
            cached_tree = disk_cache.get("tree", [])
            _vault_tree_in_memory_cache = cached_tree
            _vault_tree_cache_time = disk_cache.get("updated_at", now)

            with _vault_scan_lock:  # D08/MED: Check+Start atomar
                if (now - _vault_tree_cache_time > 600) and not _vault_is_scanning:
                    threading.Thread(target=_refresh_vault_cache_worker, args=(vault_dir,), daemon=True).start()

            return {
                "vault_path": vault_dir,
                "tree": cached_tree,
                "cached": True,
                "source": "disk"
            }
        except (OSError, ValueError) as exc:
            logger.debug(f"[ViewsCore] Disk-Cache nicht lesbar: {exc}")

    # 3. Wenn kein Cache existiert: erstellen & cachen.
    # P-01: Der Vault-Walk dauert gemessen ~10 s. Inline im ``async def``
    # friert er den Event-Loop ein (SSE-Streams, laufende Chats). Der Scan
    # laeuft deshalb in einem Thread; der Handler wartet await auf das Ergebnis.
    # Der Worker selbst entscheidet per Lock, ob ueberhaupt gescannt wird.
    await asyncio.to_thread(_refresh_vault_cache_worker, vault_dir)

    return {
        "vault_path": vault_dir,
        "tree": _vault_tree_in_memory_cache or [],
        "cached": False,
        "source": "live"
    }


_VIEW_FILE_MAX_BYTES = int(os.environ.get("ARCHON_VIEW_MAX_BYTES", str(1024 * 1024)))


def _view_io_sync(path: str, kind: str) -> Any:
    # D08/HIGH-02: samtliche View-Datei-I/O NUR via to_thread, nie im Loop.
    if kind == "json":
        with open(path, "r", encoding="utf-8") as fh:
            return json.load(fh)
    if kind == "base64":
        import base64
        with open(path, "rb") as fh:
            return base64.b64encode(fh.read(_VIEW_FILE_MAX_BYTES)).decode("utf-8")
    data = Path(path).read_text(encoding="utf-8", errors="ignore")
    return data[:_VIEW_FILE_MAX_BYTES] if len(data) > _VIEW_FILE_MAX_BYTES else data


def _read_capped(path: str, limit: Optional[int] = None) -> tuple[str, bool]:
    """D08-MED: synchroner, hart gekappter Dateileser (nur via to_thread)."""
    cap = max(1, int(limit or _VIEW_FILE_MAX_BYTES))
    with open(path, "r", encoding="utf-8", errors="ignore") as fh:
        data = fh.read(cap + 1)
    if len(data) <= cap:
        return data, False
    return data[:cap] + f" … [gekürzt: {cap} Zeichen, Original im Vault]", True


@router.get("/library/vault/file")
async def get_vault_file(request: Request, path: str = Query(...)):
    """Liest den Inhalt einer gewählten Datei im Vault."""
    require_admin_or_503(request)
    vault_dir = resolve_obsidian_vault_dir()
    clean_rel = path.replace("\\", "/").lstrip("/")
    vault_abs = os.path.abspath(vault_dir)
    try:
        safe_path = safe_path_within(
            os.path.join(vault_abs, clean_rel),
            [vault_abs],
            must_exist=False,
            allow_dirs=False,
        )
    except PathJailError as exc:
        raise HTTPException(status_code=403, detail=f"Unzulässiger Pfad außerhalb des Vaults: {exc}")

    if not os.path.exists(safe_path) or not os.path.isfile(safe_path):
        raise HTTPException(status_code=404, detail="Dokument im Vault nicht gefunden.")

    try:
        content, _truncated = await asyncio.to_thread(_read_capped, safe_path)
        return {
            "path": clean_rel,
            "filename": os.path.basename(safe_path),
            "content": content,
            "truncated": _truncated,
            "mtime": os.path.getmtime(safe_path)
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Fehler beim Laden der Datei: {str(e)}")

# Suche, Verweise und Fragen: dieselbe Vault-Wurzel wie der Baum oben.
class LibraryAskBody(BaseModel):
    question: str = Field(..., min_length=2, max_length=2000)
    scope: str = Field("", max_length=500)


@router.get("/library/search")
def library_search_notes(request: Request, q: str = Query(..., max_length=300), scope: str = Query("", max_length=300)):
    require_admin_or_503(request)
    from backend import library_search

    return {"results": library_search.search(resolve_obsidian_vault_dir(), q, scope)}


@router.get("/library/recent")
def library_recent_notes(request: Request):
    require_admin_or_503(request)
    from backend import library_search

    return {"results": library_search.recent(resolve_obsidian_vault_dir())}


@router.get("/library/links")
def library_note_links(request: Request, path: str = Query(..., max_length=500)):
    require_admin_or_503(request)
    from backend import library_search

    return library_search.links(resolve_obsidian_vault_dir(), path)


@router.get("/library/ask-model")
def library_ask_model(request: Request):
    require_admin_or_503(request)
    from backend import library_ask

    return library_ask.describe_route()


@router.post("/library/ask", dependencies=[Depends(forbid_viewer_writes)])
async def library_ask_question(request: Request, body: LibraryAskBody):
    require_admin_or_503(request)
    from backend import library_ask, watchdog_digest

    try:
        return await library_ask.ask(resolve_obsidian_vault_dir(), body.question, body.scope)
    except watchdog_digest.NoFreeModel as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except (RuntimeError, ValueError) as exc:
        raise HTTPException(status_code=502, detail=str(exc)[:300])


class VcSuggestBody(BaseModel):
    name: str = Field("", max_length=300)
    oneLiner: str = Field("", max_length=600)
    icp: str = Field("", max_length=300)
    pricing: str = Field("", max_length=300)
    traction: str = Field("", max_length=600)
    ask: str = Field("", max_length=300)
    factors: list[dict[str, str]] = Field(..., min_length=1, max_length=20)


@router.post("/boardroom/vc-suggest", dependencies=[Depends(forbid_viewer_writes)])
async def boardroom_vc_suggest(request: Request, body: VcSuggestBody):
    require_admin_or_503(request)
    from backend import vc_suggest, watchdog_digest

    if any(not f.get("id") or not f.get("label") for f in body.factors):
        raise HTTPException(status_code=422, detail="Jeder Punkt braucht id und label.")
    try:
        return await vc_suggest.suggest(body.model_dump(exclude={"factors"}), body.factors)
    except watchdog_digest.NoFreeModel as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except (RuntimeError, ValueError) as exc:
        raise HTTPException(status_code=502, detail=str(exc)[:300])


@router.post("/budgets/{agent_id}/resume", dependencies=[Depends(forbid_viewer_writes)])
def resume_role_budget(request: Request, agent_id: str):
    """Hebt eine ausdrückliche Pause auf. Ein erreichtes Limit sperrt weiterhin."""
    require_admin_or_503(request)
    from backend.role_budget_engine import get_role_usage_today, set_role_budget_status

    set_role_budget_status(agent_id, "active")
    return {"status": "success", "usage": get_role_usage_today(agent_id)}


# =========================================================================
# 3. VIEW: SHOWROOM (/api/views/showroom)
# =========================================================================

_showroom_tree_cache = {"data": None, "ts": 0}

@router.get("/showroom/tree")
async def get_showroom_tree():
    """
    Liefert den hierarchischen Windows-Explorer-Baum für alle Projekte:
    Projekte -> 01_Zwischenberichte, 02_Medien, 03_Endprodukte
    """
    now = datetime.datetime.now().timestamp()
    if _showroom_tree_cache["data"] and (now - _showroom_tree_cache["ts"] < 15):  # type: ignore[operator]
        return {"status": "ok", "cached": True, "tree": _showroom_tree_cache["data"]}

    vault_dir = resolve_obsidian_vault_dir()
    projects_dir = Path(vault_dir) / "01_PROJEKTE"
    tree = []

    if projects_dir.exists():
        for p_dir in sorted(projects_dir.iterdir()):
            if not p_dir.is_dir() or p_dir.name.startswith((".", "_")):
                continue

            # User-Vorgabe 09.10.2026: Datum immer als Orientierungspräfix im
            # Showroom-Titel (wie in Obsidian), auch wenn PROJEKT.md einen
            # eigenen # Titel liefert.
            _date_m = re.match(r"^(\d{8})", p_dir.name)
            _date_part = _date_m.group(1) if _date_m else None
            proj_info = {
                "id": p_dir.name,
                "title": p_dir.name.replace("-", " ").replace("_", " ").title(),
                "folder": p_dir.name,
                "path": str(p_dir),
                "sections": {
                    "zwischenberichte": [],
                    "medien": [],
                    "endprodukte": [],
                    "auftraege": []
                },
                "root_files": []
            }

            proj_md = p_dir / "PROJEKT.md"
            if proj_md.exists():
                try:
                    txt = proj_md.read_text(encoding="utf-8")
                    for line in txt.splitlines():
                        if line.startswith("# "):
                            proj_info["title"] = line.replace("# ", "").replace("📂 Projekt:", "").strip()
                            break
                except OSError as exc:
                    logger.debug(f"[ViewsCore] PROJEKT.md Titel nicht lesbar: {exc}")
            if _date_part and not proj_info["title"].startswith(_date_part):  # type: ignore[attr-defined]
                proj_info["title"] = f"{_date_part} · {proj_info['title']}"

            for sec, subname in [("zwischenberichte", "01_Zwischenberichte"), ("medien", "02_Medien"), ("endprodukte", "03_Endprodukte"), ("auftraege", "04_Auftraege")]:
                s_path = p_dir / subname
                if s_path.exists():
                    for f in sorted(s_path.iterdir()):
                        if f.is_file():
                            proj_info["sections"][sec].append({  # type: ignore[index]
                                "name": f.name,
                                "path": str(f),
                                "ext": f.suffix.lower(),
                                "size": f.stat().st_size,
                                "date": datetime.datetime.fromtimestamp(f.stat().st_mtime).strftime("%d.%m.%Y %H:%M")
                            })
                        elif f.is_dir() and sec == "auftraege":
                            # Sub-Auftragsordner (z.B. AP1/AP2/AP3) als Knoten auflisten
                            try:
                                sz = sum(x.stat().st_size for x in f.rglob('*') if x.is_file())
                            except Exception:
                                sz = 0
                            proj_info["sections"][sec].append({  # type: ignore[index]
                                "name": f.name,
                                "path": str(f),
                                "ext": "[Ordner]",
                                "is_dir": True,
                                "size": sz,
                                "date": datetime.datetime.fromtimestamp(f.stat().st_mtime).strftime("%d.%m.%Y %H:%M")
                            })

            if p_dir.name == "Papierkorb":
                for item in sorted(p_dir.iterdir()):
                    if item.name.startswith((".", "_")) or item.name == "PROJEKT.md":
                        continue
                    is_dir = item.is_dir()
                    try:
                        sz = sum(f.stat().st_size for f in item.rglob('*') if f.is_file()) if is_dir else item.stat().st_size
                    except Exception:
                        sz = 0
                    proj_info["root_files"].append({  # type: ignore[attr-defined]
                        "name": item.name,
                        "path": str(item),
                        "ext": "[Ordner]" if is_dir else item.suffix.lower(),
                        "is_dir": is_dir,
                        "size": sz,
                        "date": datetime.datetime.fromtimestamp(item.stat().st_mtime).strftime("%d.%m.%Y %H:%M")
                    })
            else:
                for f in sorted(p_dir.iterdir()):
                    if f.is_file():
                        proj_info["root_files"].append({  # type: ignore[attr-defined]
                            "name": f.name,
                            "path": str(f),
                            "ext": f.suffix.lower(),
                            "is_dir": False,
                            "size": f.stat().st_size,
                            "date": datetime.datetime.fromtimestamp(f.stat().st_mtime).strftime("%d.%m.%Y %H:%M")
                        })

            tree.append(proj_info)

    _showroom_tree_cache["data"] = tree  # type: ignore[assignment]
    _showroom_tree_cache["ts"] = now  # type: ignore[assignment]
    return {"status": "ok", "cached": False, "tree": tree}

@router.get("/showroom/file-content")
async def get_showroom_file_content(request: Request, path: str = Query(...)):
    """Lädt den Inhalt einer Datei für die Showroom-Vorschau.

    F3/M-02: Frueher erlaubte die Pruefung ``startswith("/app")`` den gesamten
    Code-Baum (``.env.archon``, Service-Tokens). Erlaubt ist jetzt ausschliesslich
    die Vault-Wurzel — dort liegt der Showroom-Baum.
    """
    require_admin_or_503(request)  # RBAC: Rohdatei-Lesen ist Admin-Sache
    vault_dir = Path(resolve_obsidian_vault_dir()).resolve()
    try:
        target = Path(safe_path_within(
            path, [str(vault_dir)], must_exist=True, allow_dirs=False,
        ))
    except PathJailError as exc:
        raise HTTPException(status_code=403, detail=f"Unzulässiger Pfad: {exc}")

    if not target.exists() or not target.is_file():
        raise HTTPException(status_code=404, detail="Datei nicht gefunden.")

    ext = target.suffix.lower()
    mtime_str = datetime.datetime.fromtimestamp(target.stat().st_mtime).strftime("%d.%m.%Y %H:%M")
    size_bytes = target.stat().st_size

    if ext in [".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"]:
        b64 = await asyncio.to_thread(_view_io_sync, str(target), "base64")
        mime = "image/svg+xml" if ext == ".svg" else f"image/{ext.replace('.', '')}"
        return {
            "type": "image",
            "name": target.name,
            "path": str(target),
            "size": size_bytes,
            "mtime": mtime_str,
            "data_url": f"data:{mime};base64,{b64}"
        }

    if ext == ".pdf":
        b64 = await asyncio.to_thread(_view_io_sync, str(target), "base64")
        return {
            "type": "pdf",
            "name": target.name,
            "path": str(target),
            "size": size_bytes,
            "mtime": mtime_str,
            "data_url": f"data:application/pdf;base64,{b64}"
        }

    try:
        content = await asyncio.to_thread(_view_io_sync, str(target), "text")
    except Exception as e:
        content = f"(Fehler beim Lesen: {e})"

    return {
        "type": "markdown" if ext in [".md", ".markdown"] else ("html" if ext == ".html" else "text"),
        "name": target.name,
        "path": str(target),
        "size": size_bytes,
        "mtime": mtime_str,
        "content": content
    }


class DesktopExportPayload(BaseModel):
    filepath: str


@router.post("/showroom/export-desktop")
async def export_showroom_to_desktop(request: Request, payload: DesktopExportPayload):
    """Kopiert eine Datei direkt auf den Desktop.

    M-02(b): Der Handler nahm kein ``Request`` entgegen und konnte deshalb
    keinen Rollenzaun pruefen; die Quelle war ein beliebiger Pfad. Beides ist
    behoben — Quelle nur noch innerhalb der Vault-Wurzel.
    """
    require_admin_or_503(request)  # RBAC: Export ist Admin-Sache
    vault_dir = Path(resolve_obsidian_vault_dir()).resolve()
    try:
        source = Path(safe_path_within(
            payload.filepath, [str(vault_dir)], must_exist=True, allow_dirs=False,
        ))
    except PathJailError as exc:
        raise HTTPException(status_code=403, detail=f"Unzulässiger Pfad: {exc}")

    if not source.exists() or not source.is_file():
        raise HTTPException(status_code=404, detail="Datei nicht gefunden.")

    if sys.platform != "win32":
        desktop_candidates = [
            Path("/opt/desktop"),
            Path("/opt/data/Desktop"),
            Path(os.path.expanduser("~/Desktop"))
        ]
        desktop = desktop_candidates[0] if desktop_candidates[0].exists() else desktop_candidates[1]
    else:
        desktop = Path(os.environ.get("USERPROFILE", os.path.expanduser("~"))) / "Desktop"
    
    try:
        desktop.mkdir(parents=True, exist_ok=True)
        target = desktop / source.name
        shutil.copy2(str(source), str(target))
        return {
            "status": "success",
            "message": f"Datei '{source.name}' erfolgreich exportiert nach: {target}",
            "desktop_path": str(target)
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Export-Fehler: {e}")


class FileActionPayload(BaseModel):
    filepath: str


def _resolve_showroom_projects_dir(vault_dir: Path, filepath: str = "") -> Path:
    """Bestimmt den passenden Projekt-Root (01_PROJEKTE oder Legacy-Projects)."""
    primary = (vault_dir / "01_PROJEKTE").resolve()
    legacy = (vault_dir / "Projects").resolve()
    norm = str(filepath or "").replace("\\", "/")
    if "/Projects/" in norm or norm.endswith("/Projects"):
        return legacy
    if "/01_PROJEKTE/" in norm or norm.endswith("/01_PROJEKTE"):
        return primary
    if primary.exists():
        return primary
    if legacy.exists():
        return legacy
    return primary


@router.post("/showroom/file/delete")
async def delete_showroom_file(request: Request, payload: FileActionPayload):
    """Verschiebt eine Datei oder einen gesamten Projektordner in den Papierkorb."""
    require_admin_or_503(request)  # RBAC: Admin-Sache

    vault_dir = Path(resolve_obsidian_vault_dir()).resolve()
    allowed_roots = [str((vault_dir / "01_PROJEKTE").resolve()), str((vault_dir / "Projects").resolve())]
    try:
        source = Path(safe_path_within(
            payload.filepath, allowed_roots, must_exist=True, allow_dirs=True,
        ))
    except PathJailError as exc:
        raise HTTPException(status_code=403, detail=f"Unzulässiger Pfad: {exc}")

    projects_dir = _resolve_showroom_projects_dir(vault_dir, str(source))
    trash_dir = (projects_dir / "Papierkorb").resolve()
    trash_dir.mkdir(parents=True, exist_ok=True)

    if source == projects_dir or source == trash_dir or source == (projects_dir / "Einzelberichte").resolve():
        raise HTTPException(status_code=400, detail="System-Ordner können nicht gelöscht werden.")

    target = trash_dir / source.name
    if target.exists():
        if target.is_dir():
            shutil.rmtree(str(target))
        else:
            target.unlink()

    try:
        shutil.move(str(source), str(target))
        global _showroom_tree_cache
        _showroom_tree_cache["data"] = None
        kind = "Projektordner" if target.is_dir() else "Datei"
        return {"status": "success", "message": f"{kind} '{source.name}' in den Papierkorb verschoben.", "trash_path": str(target)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Fehler beim Verschieben in den Papierkorb: {e}")


@router.post("/showroom/file/restore")
async def restore_showroom_file(request: Request, payload: FileActionPayload):
    """Stellt eine Datei oder einen Ordner aus dem Papierkorb wieder her."""
    require_admin_or_503(request)  # RBAC: Admin-Sache

    vault_dir = Path(resolve_obsidian_vault_dir()).resolve()
    projects_dir = _resolve_showroom_projects_dir(vault_dir, payload.filepath)
    trash_dir = (projects_dir / "Papierkorb").resolve()
    trash_dir.mkdir(parents=True, exist_ok=True)

    allowed_trash = [
        str((vault_dir / "01_PROJEKTE" / "Papierkorb").resolve()),
        str((vault_dir / "Projects" / "Papierkorb").resolve()),
    ]
    try:
        source = Path(safe_path_within(
            payload.filepath, allowed_trash, must_exist=True, allow_dirs=True,
        ))
    except PathJailError as exc:
        raise HTTPException(status_code=403, detail=f"Unzulässiger Pfad: {exc}")

    if source == trash_dir or source.name == "Papierkorb":
        raise HTTPException(status_code=400, detail="Der Papierkorb selbst kann nicht wiederhergestellt werden.")

    if source.is_dir():
        target = projects_dir / source.name
    else:
        restore_dir = projects_dir / "Einzelberichte" / "03_Endprodukte"
        restore_dir.mkdir(parents=True, exist_ok=True)
        target = restore_dir / source.name

    if target.exists():
        if target.is_dir():
            shutil.rmtree(str(target))
        else:
            target.unlink()

    try:
        shutil.move(str(source), str(target))
        global _showroom_tree_cache
        _showroom_tree_cache["data"] = None
        kind = "Projektordner" if target.is_dir() else "Datei"
        return {"status": "success", "message": f"{kind} '{source.name}' wiederhergestellt.", "target_path": str(target)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Fehler bei der Wiederherstellung: {e}")


@router.post("/showroom/file/purge")
async def purge_showroom_file(request: Request, payload: FileActionPayload):
    """Löscht eine Datei oder einen Ordner endgültig aus dem Papierkorb."""
    require_admin_or_503(request)  # RBAC: Admin-Sache

    vault_dir = Path(resolve_obsidian_vault_dir()).resolve()
    projects_dir = _resolve_showroom_projects_dir(vault_dir, payload.filepath)
    trash_dir = (projects_dir / "Papierkorb").resolve()
    allowed_trash = [
        str((vault_dir / "01_PROJEKTE" / "Papierkorb").resolve()),
        str((vault_dir / "Projects" / "Papierkorb").resolve()),
    ]
    if not any(os.path.exists(t) for t in allowed_trash):
        raise HTTPException(status_code=404, detail="Papierkorb nicht gefunden.")

    try:
        source = Path(safe_path_within(
            payload.filepath, allowed_trash, must_exist=True, allow_dirs=True,
        ))
    except PathJailError as exc:
        raise HTTPException(status_code=403, detail=f"Endgültiges Löschen ist nur für Objekte im Papierkorb zulässig: {exc}")

    if source == trash_dir or source.name == "Papierkorb":
        raise HTTPException(status_code=400, detail="Der Papierkorb selbst kann nicht gelöscht werden.")

    try:
        kind = "Projektordner" if source.is_dir() else "Datei"
        if source.is_dir():
            shutil.rmtree(str(source))
        else:
            source.unlink()
        global _showroom_tree_cache
        _showroom_tree_cache["data"] = None
        return {"status": "success", "message": f"{kind} '{source.name}' endgültig gelöscht."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Fehler beim endgültigen Löschen: {e}")


_SHOWROOM_MAX_ENTRIES = 1000


def _scan_showroom_reports(vault_dir: str, reports_dir: str) -> list:
    """D08/MED: kompletter Showroom-FS-Scan in einem Worker-Thread."""
    projects_dir = Path(vault_dir) / "01_PROJEKTE"
    reports_root = Path(reports_dir)
    reports = []  # type: ignore[var-annotated]
    seen = set()

    # 1. Scanne Obsidian Projects Endprodukte (begrenzt, kein Full-Read)
    if projects_dir.exists():
        for ep in projects_dir.glob("*/03_Endprodukte/*.md"):
            if len(reports) >= _SHOWROOM_MAX_ENTRIES:
                break
            if ep.name in seen:
                continue
            seen.add(ep.name)
            try:
                stat = ep.stat()
            except OSError:
                continue
            reports.append({
                "filename": ep.name,
                "title": ep.stem.replace("-", " ").replace("_", " ").title(),
                "mtime": stat.st_mtime,
                "date": datetime.datetime.fromtimestamp(stat.st_mtime).strftime("%Y-%m-%d %H:%M"),
                "size": stat.st_size,
                "path": str(ep),
                "author": report_author(ep),
                "project": ep.parent.parent.name,
            })

    # 2. Scanne builds/reports (begrenzt)
    if reports_root.exists():
        for fname in os.listdir(reports_root):
            if len(reports) >= _SHOWROOM_MAX_ENTRIES:
                break
            if fname.lower().endswith((".md", ".txt")) and fname not in seen:
                seen.add(fname)
                fpath = reports_root / fname
                try:
                    stat = fpath.stat()
                except OSError:
                    continue
                reports.append({
                    "filename": fname,
                    "title": fname.replace(".md", "").replace(".txt", "").replace("_", " ").title(),
                    "mtime": stat.st_mtime,
                    "date": datetime.datetime.fromtimestamp(stat.st_mtime).strftime("%Y-%m-%d %H:%M"),
                    "size": stat.st_size,
                    "path": str(fpath),
                    "author": report_author(fpath),
                })

    reports.sort(key=lambda x: x["mtime"], reverse=True)  # type: ignore[arg-type, return-value]
    return reports


@router.get("/showroom/reports")
async def get_showroom_reports():
    """Liefert alle Berichte aus Projects/ und builds/reports/."""
    reports = await asyncio.to_thread(
        _scan_showroom_reports,
        resolve_obsidian_vault_dir(), get_reports_dir(),
    )
    return {"reports": reports}


def _load_showroom_report_content(vault_dir: str, reports_dir: str, clean_name: str):
    """D08/MED: Datei-Lesen und Glob aus dem Event-Loop auslagern."""
    projects_dir = Path(vault_dir) / "01_PROJEKTE"
    if projects_dir.exists():
        for cand in projects_dir.glob(f"*/03_Endprodukte/{clean_name}"):
            if cand.exists() and cand.is_file():
                return {"filename": clean_name,
                        "content": cand.read_text(encoding="utf-8", errors="ignore")}
    safe_path = Path(reports_dir) / clean_name
    if safe_path.exists() and safe_path.is_file():
        return {"filename": safe_path.name,
                "content": safe_path.read_text(encoding="utf-8", errors="ignore")}
    return None


@router.get("/showroom/report-content")
async def get_showroom_report_content(filename: str = Query(...)):
    """Liest den Markdown-/Text-Inhalt eines gewählten Berichts (auch aus Projects)."""
    try:
        clean_name = safe_filename(filename)
    except PathJailError as exc:
        raise HTTPException(status_code=403, detail=f"Unzulässiger Dateiname: {exc}")

    result = await asyncio.to_thread(
        _load_showroom_report_content,
        resolve_obsidian_vault_dir(), get_reports_dir(), clean_name,
    )
    if result is None:
        raise HTTPException(status_code=404, detail="Bericht nicht gefunden.")
    return result


def _scan_showroom_apps(apps_dir: str) -> list:
    """D08/MED: os.listdir/stat im Worker-Thread, begrenzt auf 1000 Einträge."""
    apps = []  # type: ignore[var-annotated]
    if not os.path.exists(apps_dir):
        return apps
    for item in os.listdir(apps_dir):
        if len(apps) >= _SHOWROOM_MAX_ENTRIES:
            break
        full_item_path = os.path.join(apps_dir, item)
        if os.path.isdir(full_item_path):
            index_path = os.path.join(full_item_path, "index.html")
            if os.path.exists(index_path):
                mtime = os.path.getmtime(index_path)
                apps.append({
                    "id": item,
                    "name": item.replace("-", " ").replace("_", " ").title(),
                    "url": f"/builds/apps/{item}/index.html",
                    "folder": item,
                    "mtime": mtime,
                    "date": datetime.datetime.fromtimestamp(mtime).strftime("%Y-%m-%d %H:%M")
                })
        elif item.lower().endswith(".html"):
            mtime = os.path.getmtime(full_item_path)
            apps.append({
                "id": item,
                "name": item.replace(".html", "").replace("-", " ").replace("_", " ").title(),
                "url": f"/builds/apps/{item}",
                "folder": None,
                "mtime": mtime,
                "date": datetime.datetime.fromtimestamp(mtime).strftime("%Y-%m-%d %H:%M")
            })
    apps.sort(key=lambda x: x["mtime"], reverse=True)  # type: ignore[arg-type, return-value]
    return apps


@router.get("/showroom/apps")
async def get_showroom_apps():
    """
    Liefert alle HTML-Apps aus agent_workspace/builds/apps/.
    Erkennt Ordner mit einer index.html oder direkte .html Dateien.
    """
    apps = await asyncio.to_thread(_scan_showroom_apps, get_apps_dir())
    return {"apps": apps}


@router.get("/showroom/preview/app/{app_name}")
async def get_showroom_app_preview_frame(app_name: str):
    """
    Liefert einen interaktiven Responsive-Preview-Frame mit Device-Switcher
    (Desktop, Tablet, Mobile) für die angegebene lokale Webanwendung.
    """
    from urllib.parse import quote

    from fastapi.responses import HTMLResponse
    try:
        clean_app = safe_filename(app_name)
    except PathJailError as exc:
        raise HTTPException(status_code=403, detail=f"Unzulässiger App-Name: {exc}")

    apps_dir = get_apps_dir()
    app_dir = os.path.join(apps_dir, clean_app)
    index_file = os.path.join(app_dir, "index.html")
    single_file = os.path.join(apps_dir, f"{clean_app}.html")
    encoded_app = quote(clean_app, safe="")

    if os.path.exists(index_file):
        app_url = f"/builds/apps/{encoded_app}/index.html"
    elif os.path.exists(single_file):
        app_url = f"/builds/apps/{encoded_app}.html"
    elif os.path.exists(app_dir) and clean_app.endswith(".html"):
        app_url = f"/builds/apps/{encoded_app}"
    else:
        raise HTTPException(status_code=404, detail=f"Web-App '{html.escape(clean_app)}' besitzt keine index.html.")

    safe_app_label = html.escape(clean_app, quote=True)
    safe_app_url = html.escape(app_url, quote=True)
    html_content = f"""<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <title>Showroom Preview: {safe_app_label}</title>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
    * {{ box-sizing: border-box; margin: 0; padding: 0; }}
    html, body {{ height: 100%; background: #09090b; color: #f4f4f5; font-family: ui-sans-serif, system-ui, sans-serif; overflow: hidden; display: flex; flex-direction: column; }}
    header {{ height: 48px; border-bottom: 1px solid #27272a; background: #18181b; padding: 0 16px; display: flex; align-items: center; justify-content: space-between; flex-shrink: 0; }}
    .title {{ font-size: 12px; font-weight: 700; font-family: ui-monospace, monospace; color: #e4e4e7; }}
    .title span {{ color: #38bdf8; }}
    .switcher {{ display: flex; gap: 4px; background: #27272a; padding: 3px; border-radius: 10px; }}
    .btn {{ border: 0; padding: 5px 10px; border-radius: 7px; font-size: 11px; font-family: ui-monospace, monospace; cursor: pointer; background: transparent; color: #a1a1aa; text-decoration: none; display: inline-flex; align-items: center; }}
    .btn.active {{ background: #3f3f46; color: #ffffff; font-weight: 700; }}
    .btn-primary {{ background: #0284c7; color: #ffffff; font-weight: 700; }}
    main {{ flex: 1; display: flex; align-items: center; justify-content: center; padding: 8px; overflow: hidden; }}
    iframe {{ background: #ffffff; border: 1px solid #27272a; transition: all 0.25s ease; }}
    .device-desktop {{ width: 100%; height: 100%; border-radius: 0; }}
    .device-tablet {{ width: 768px; height: 92%; border-radius: 20px; }}
    .device-mobile {{ width: 375px; height: 85%; border-radius: 36px; border: 8px solid #27272a; }}
  </style>
</head>
<body>
  <header>
    <div class="title">Showroom Live Preview: <span>{safe_app_label}</span></div>
    <div class="switcher">
      <button onclick="setDevice('desktop')" id="btn-desktop" class="btn active">Desktop</button>
      <button onclick="setDevice('tablet')" id="btn-tablet" class="btn">Tablet</button>
      <button onclick="setDevice('mobile')" id="btn-mobile" class="btn">Mobile</button>
    </div>
    <div style="display:flex;gap:8px;align-items:center;">
      <button onclick="document.getElementById('preview-frame').contentWindow.location.reload()" class="btn" title="Neu laden">Reload</button>
      <a href="{safe_app_url}" target="_blank" rel="noopener noreferrer" class="btn btn-primary">In neuem Tab</a>
    </div>
  </header>
  <main>
    <iframe id="preview-frame" src="{safe_app_url}" sandbox="allow-scripts allow-forms" class="device-desktop"></iframe>
  </main>
  <script>
    function setDevice(mode) {{
      const frame = document.getElementById('preview-frame');
      ['desktop', 'tablet', 'mobile'].forEach(b => {{
        const btn = document.getElementById('btn-' + b);
        if (btn) btn.className = b === mode ? 'btn active' : 'btn';
      }});
      if (frame) frame.className = 'device-' + mode;
    }}
  </script>
</body>
</html>"""
    return HTMLResponse(content=html_content)


@router.post("/showroom/archive-to-obsidian")
async def archive_showroom_report(request: Request, filename: str = Query(...)):
    """Archiviert einen Bericht nach /opt/data/obsidian/00_Notebook_Synthesen/."""
    require_admin_or_503(request)
    try:
        from views.view_showroom import archive_report_to_obsidian
        res = archive_report_to_obsidian(filename)
        return res
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class CodeRunPayload(BaseModel):
    filepath: Optional[str] = None
    code: Optional[str] = None
    language: Optional[str] = "python"
    stdin: Optional[str] = ""


@router.post("/showroom/run-code")
async def run_showroom_code(request: Request, payload: CodeRunPayload):
    """
    Fuehrt Code-Snippets oder Skripte aus dem Showroom in einer isolierten Sandbox aus.
    Gibt stdout, stderr, Exit-Code und Laufzeit zurueck.
    """
    require_admin_or_503(request)  # RBAC: Admin-Sache
    import time

    code_to_run = payload.code or ""
    lang = (payload.language or "python").lower()

    if payload.filepath:
        allowed_roots = [
            str(Path(resolve_obsidian_vault_dir()).resolve()),
            str(Path(WORKSPACE_DIR).resolve()),
        ]
        try:
            target_path = Path(safe_path_within(
                payload.filepath, allowed_roots, must_exist=True, allow_dirs=False,
            ))
        except PathJailError as exc:
            raise HTTPException(status_code=403, detail=f"Unzulässiger Ausführungspfad: {exc}")
        if not target_path.exists():
            raise HTTPException(status_code=404, detail="Datei fuer Ausfuehrung nicht gefunden.")
        if target_path.suffix.lower() == ".py":
            lang = "python"
        elif target_path.suffix.lower() in (".js", ".ts"):
            lang = "javascript"
        elif target_path.suffix.lower() in (".sh", ".bash"):
            lang = "bash"
        if not code_to_run:
            try:
                code_to_run = target_path.read_text(encoding="utf-8", errors="ignore")
            except Exception as e:
                raise HTTPException(status_code=400, detail=f"Datei konnte nicht gelesen werden: {e}")

    if not code_to_run.strip():
        raise HTTPException(status_code=400, detail="Kein Quellcode zur Ausfuehrung uebergeben.")

    if lang in ("python", "bash", "sh"):
        from backend.ephemeral_sandbox import ephemeral_sandbox

        sbx_lang = "python" if lang == "python" else "bash"
        start_time = time.perf_counter()

        def _run_in_ephemeral_sandbox():
            return ephemeral_sandbox.execute_in_sandbox(
                code=code_to_run,
                language=sbx_lang,
                timeout_seconds=12,
                network_enabled=False,
            )

        try:
            sbx_res = await asyncio.to_thread(_run_in_ephemeral_sandbox)
        except Exception as ex:
            raise HTTPException(
                status_code=501,
                detail=f"Isolierte Docker-Sandbox nicht verfuegbar (S6 Fail-Closed): {ex}",
            )

        if sbx_res.get("engine") == "unavailable" or sbx_res.get("status") == "disabled":
            raise HTTPException(
                status_code=501,
                detail=sbx_res.get("error") or "Showroom-Codeausfuehrung ohne Docker-Sandbox blockiert (S6 Fail-Closed).",
            )

        elapsed_ms = round((time.perf_counter() - start_time) * 1000, 1)
        sbx_status = sbx_res.get("status", "error")
        return {
            "status": "success" if sbx_status == "success" else ("timeout" if sbx_status == "timeout" else "error"),
            "exit_code": sbx_res.get("exit_code", 1 if sbx_status != "timeout" else 124),
            "stdout": sbx_res.get("stdout", ""),
            "stderr": sbx_res.get("stderr") or sbx_res.get("error") or "",
            "duration_ms": elapsed_ms,
            "language": lang,
            "engine": sbx_res.get("engine", "docker_micro_container"),
        }

    return {
        "status": "error",
        "exit_code": 1,
        "stdout": "",
        "stderr": f"Sprache '{lang}' wird im Backend-Runner nicht direkt unterstuetzt.",
        "duration_ms": 0,
        "language": lang
    }


# =========================================================================
# THEME & CSS LIVE STUDIO PERSISTENCE ENDPOINTS
# =========================================================================

THEME_OVERRIDES_FILE = os.path.join(MEMORY_DIR, "live_theme_overrides.json")

class ThemeOverridesPayload(BaseModel):
    rules: Optional[Dict[str, Any]] = {}
    textOverrides: Optional[Dict[str, Any]] = {}

@router.get("/theme/live-overrides")
async def get_theme_live_overrides():
    """Liefert gespeicherte CSS Live Studio Regeln & Text-Overrides."""
    if os.path.exists(THEME_OVERRIDES_FILE):
        try:
            return await asyncio.to_thread(_view_io_sync, THEME_OVERRIDES_FILE, "json")
        except (OSError, ValueError) as exc:
            logger.warning(f"[ViewsCore] Theme-Overrides nicht lesbar ({THEME_OVERRIDES_FILE}): {exc}")
    return {"rules": {}, "textOverrides": {}}

@router.post("/theme/live-overrides")
async def save_theme_live_overrides(request: Request, payload: ThemeOverridesPayload):
    """Speichert CSS Live Studio Regeln & Text-Overrides persistent."""
    require_admin_or_503(request)
    try:
        data = {
            "rules": payload.rules or {},
            "textOverrides": payload.textOverrides or {},
            "updated_at": datetime.datetime.now().isoformat()
        }
        # D03/MED: atomar statt direkter open("w")-Schreibvorgang.
        _runtime.atomic_write_json(THEME_OVERRIDES_FILE, data, indent=2)

        # [ARCHIVED] Überschreiben von static/custom_studio.css deaktiviert zugunsten
        # der zentralen 15-Bausteine-Engine (/api/design/themes).
        return {"status": "success", "message": "Theme Overrides archiviert (15-Bausteine-Engine aktiv)."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Fehler beim Speichern: {str(e)}")

@router.delete("/theme/live-overrides")
async def delete_theme_live_overrides(request: Request):
    """Löscht alle gespeicherten CSS Live Studio Regeln & Text-Overrides."""
    require_admin_or_503(request)
    try:
        data = {"rules": {}, "textOverrides": {}, "updated_at": datetime.datetime.now().isoformat()}
        _runtime.atomic_write_json(THEME_OVERRIDES_FILE, data, indent=2)
        # D03/MED: CSS-Ziele über safe_path_within auf WORKSPACE_DIR/static
        # jailen und atomar schreiben (kein direkter open("w"), kein Pfad
        # ausserhalb der erlaubten Wurzel).
        static_root = os.path.join(WORKSPACE_DIR, "static")
        css_candidates = (
            "static/custom_studio.css",
            "/app/static/custom_studio.css",
            os.path.join(WORKSPACE_DIR, "static", "custom_studio.css"),
        )
        written: set[str] = set()
        for target_css in css_candidates:
            try:
                safe_css = safe_path_within(
                    target_css, [static_root], allow_write=True, allow_dirs=False,
                )
            except (PathJailError, ValueError, OSError) as exc:
                logger.warning(
                    f"[ViewsCore] Custom-Studio-CSS Ziel abgelehnt ({target_css}): {exc}"
                )
                continue
            if safe_css in written:
                continue
            written.add(safe_css)
            try:
                _atomic_write_text(safe_css, "/* Custom Studio CSS Reset */\n")
            except OSError as exc:
                logger.warning(f"[ViewsCore] Custom-Studio-CSS Reset fehlgeschlagen ({safe_css}): {exc}")
        return {"status": "success", "message": "Theme Overrides erfolgreich zurückgesetzt."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Fehler beim Zurücksetzen: {str(e)}")


