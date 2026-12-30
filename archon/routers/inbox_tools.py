"""Router fuer Inbox Watcher und Robert Tool Permissions (Batch 3)."""
from __future__ import annotations
from fastapi import Depends as _ArchonDepends
from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes
from archon.routers._rbac import require_session_actor as _require_session_actor

import asyncio
import logging
import os
from typing import Dict, Optional

from fastapi import APIRouter, Body, HTTPException, Request
from pydantic import Field

logger = logging.getLogger("archon.routers.inbox_tools")

from archon.routers._validated_body import TypedBody, as_payload
router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes)], tags=["inbox_tools"])


class InboxWatcherConfigBody(TypedBody):
    enabled: Optional[bool] = None
    watch_folder: Optional[str] = Field(default=None, max_length=1024)
    processed_folder: Optional[str] = Field(default=None, max_length=1024)
    interval_seconds: Optional[int] = Field(default=None, ge=1, le=86_400)
    auto_assignee: Optional[str] = Field(default=None, max_length=128)


class ToolProposalCreateBody(TypedBody):
    tool_name: str = Field(default="", max_length=256)
    tool_type: str = Field(default="pip", max_length=64)
    reason: str = Field(default="", max_length=20_000)
    command: str = Field(default="", max_length=4_000)


class ToolProposalResolveBody(TypedBody):
    action: str = Field(default="grant", max_length=32)


def _require_admin(request: Request):
    # Zentraler Rollenzaun: eine Pruefung, ein Injectionspunkt, fail-closed.
    from archon.routers._rbac import require_admin_or_503

    require_admin_or_503(request)


@router.get("/api/inbox-watcher/config")
def api_get_inbox_watcher_config():
    from backend.inbox_watcher import get_inbox_config

    cfg = get_inbox_config()
    watch_dir = cfg.get("watch_folder")
    exists = os.path.exists(watch_dir) if watch_dir else False
    file_count = len(os.listdir(watch_dir)) if exists else 0
    return {"status": "success", "config": cfg, "folder_exists": exists, "file_count": file_count}


@router.post("/api/inbox-watcher/config")
def api_save_inbox_watcher_config(request: Request, payload: InboxWatcherConfigBody = Body(...)):
    _require_admin(request)
    data = as_payload(payload, exclude_none=True)
    from backend.inbox_watcher import get_inbox_config, save_inbox_config

    current = get_inbox_config()
    current.update(data)
    ok = save_inbox_config(current)
    return {"status": "success" if ok else "error", "config": current}


@router.post("/api/inbox-watcher/scan-now")
async def api_scan_inbox_watcher_now():
    from backend.inbox_watcher import scan_and_process_inbox

    res = await scan_and_process_inbox()
    try:
        from backend.internet_watchdog import run_watchdog_scan

        wd_res = await asyncio.to_thread(run_watchdog_scan, True)
        res["internet_watchdog"] = wd_res
    except Exception as e:
        res["internet_watchdog_error"] = str(e)
    return res


@router.get("/api/tools/proposals")
def api_list_tool_proposals(status: Optional[str] = None):
    from backend.tool_permission_manager import tool_permission_manager

    return {"status": "success", "proposals": tool_permission_manager.list_proposals(status=status)}


@router.post("/api/tools/proposals")
def api_create_tool_proposal(request: Request, payload: ToolProposalCreateBody = Body(...)):
    _require_admin(request)
    data = as_payload(payload)
    from backend.tool_permission_manager import request_owner_approval, tool_permission_manager

    # D04/MED: kein Body-Actor in Freigabe-/Protokollpfaden. Der Actor kommt
    # ausschließlich aus der verifizierten Session (require_session_actor).
    actor = _require_session_actor(request)
    proposal = tool_permission_manager.propose_tool_installation(
        tool_name=data.get("tool_name", ""),
        tool_type=data.get("tool_type", "pip"),
        reason=data.get("reason", ""),
        command=str(data.get("command") or ""),
        requested_by=actor,
    )
    request_owner_approval(proposal, actor)
    return proposal


@router.post("/api/tools/proposals/{permission_id}/resolve")
def api_resolve_tool_proposal(request: Request, permission_id: str, payload: ToolProposalResolveBody = Body(...)):
    _require_admin(request)
    data = as_payload(payload)
    from backend.tool_permission_manager import tool_permission_manager

    action = str(data.get("action") or "grant")
    if action.lower() == "grant":
        # Installiert wird nur ueber die Freigabe mit Passkey (Rechte-Gate).
        raise HTTPException(
            status_code=403,
            detail="Installationen bitte unter „Autonomie & Freigaben“ mit Passkey freigeben.",
        )
    return tool_permission_manager.resolve_proposal(permission_id, action=action)


def _extract_meeting_action_items(transcript: str) -> list[str]:
    """Deterministische Action-Item-Extraktion aus lokalen Meeting-Transkripten (z. B. Cicada)."""
    import re
    items: list[str] = []
    patterns = (
        re.compile(r"^\s*[-*]\s*\[\s*\]\s*(.+)$", re.IGNORECASE),
        re.compile(r"^\s*(?:TODO|ACTION|AUFGABE|NEXT\s*STEP)\s*[:\-]\s*(.+)$", re.IGNORECASE),
    )
    for line in (transcript or "").splitlines():
        for pat in patterns:
            m = pat.match(line)
            if m:
                txt = m.group(1).strip()
                if txt and txt not in items:
                    items.append(txt)
                break
    return items


from pydantic import BaseModel, Field


class MeetingTranscriptRequest(BaseModel):
    title: str = Field(default="meeting", max_length=160)
    transcript: str = Field(..., min_length=1, max_length=200_000)
    source: str = Field(default="cicada", max_length=48)
    speakers: list[str] = Field(default_factory=list)


@router.post("/api/inbox/meetings")
def api_ingest_meeting_transcript(request: Request, payload: MeetingTranscriptRequest):
    """Block 3A: Lokaler Meeting-Transkript-Ingest (Cicada / Handy / lokale Mitschriften).

    Speichert das Transkript 100 % lokal unter `data/inbox/meetings/` und extrahiert
    deterministisch Action-Items ohne Cloud-LLM-Call (Zero-Egress-tauglich).
    """
    import datetime
    import re
    from pathlib import Path

    transcript = payload.transcript.strip()
    if not transcript:
        return {"status": "error", "detail": "transcript darf nicht leer sein."}

    title = payload.title.strip() or "meeting"
    source = payload.source.strip().lower() or "cicada"
    speakers = payload.speakers
    actor = _require_session_actor(request)

    slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", title).strip("_")[:48] or "meeting"
    ts = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    out_dir = Path("data") / "inbox" / "meetings"
    out_dir.mkdir(parents=True, exist_ok=True)
    out_file = out_dir / f"{ts}_{slug}.md"

    action_items = _extract_meeting_action_items(transcript)
    md_lines = [
        f"# {title}",
        f"- **Quelle:** {source}",
        f"- **Zeitstempel (UTC):** {ts}",
        f"- **Erfasst von:** {actor}",
    ]
    if speakers:
        md_lines.append(f"- **Teilnehmer:** {', '.join(str(s) for s in speakers)}")
    if action_items:
        md_lines.append("\n## Extrahierte Action-Items")
        md_lines.extend(f"- [ ] {item}" for item in action_items)
    md_lines.append("\n## Transkript\n")
    md_lines.append(transcript)
    out_file.write_text("\n".join(md_lines) + "\n", encoding="utf-8")

    return {
        "status": "success",
        "source": source,
        "title": title,
        "file_path": str(out_file),
        "action_items": action_items,
        "action_item_count": len(action_items),
        "chars": len(transcript),
    }


@router.get("/api/operations/projects/index")
def api_query_operations_project_index(
    q: str = "",
    status: str = "",
    limit: int = 50,
    offset: int = 0,
):
    """M139: Serverseitig paginierte FTS5-Suche über indizierte Operations-Projekte (ops.db)."""
    from backend.project_index import operations_project_index

    return operations_project_index.query_projects(q=q, status=status, limit=limit, offset=offset)


@router.post("/api/operations/projects/index/sync")
def api_sync_operations_project_index(request: Request):
    """M139: Indiziert Projekt-Metadaten aus dem Obsidian-Vault inkrementell in ops.db."""
    _require_admin(request)
    from backend.project_index import operations_project_index

    vault_dir = os.getenv("ARCHON_OBSIDIAN_DIR", "./obsidian_vault")
    return operations_project_index.sync_vault_projects(vault_dir)
