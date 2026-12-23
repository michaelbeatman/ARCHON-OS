"""Router fuer Memory Operations (Stats, Consolidate, Evict, Chat-History & Learning)."""
from __future__ import annotations

import datetime
import logging
import os
import re
from pathlib import Path
from typing import Dict, Optional

from fastapi import APIRouter, Body, HTTPException, Request
from fastapi import Depends as _ArchonDepends
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from archon.core.paths import OBSIDIAN_VAULT, PERSONALAKTEN_DIR
from archon.routers._profile_lock import require_unlocked_path
from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes
from archon.routers._rbac import require_admin_or_503

logger = logging.getLogger("archon.routers.memory_ops")

router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes), _ArchonDepends(require_unlocked_path)], tags=["memory_ops"])


class MemoryConsolidateRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")


class MemoryEvictRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    threshold: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    dry_run: Optional[bool] = None


def _query_memory_stats() -> tuple[int, int, int]:
    from local_memory_bridge import LocalMemoryBridge

    bridge = LocalMemoryBridge()
    learnings_cnt = 0
    conv_cnt = 0
    stale_cnt = 0
    try:
        conn = bridge._get_conn()
        cur = conn.cursor()
        learnings_cnt = cur.execute("SELECT COUNT(*) FROM learnings").fetchone()[0]
        conv_cnt = cur.execute("SELECT COUNT(*) FROM conversations").fetchone()[0]
        stale_info = bridge.evict_stale_memories(threshold=0.1, table="learnings", dry_run=True)
        stale_cnt = stale_info.get("stale_count", 0)
        conn.close()
    except Exception as exc:
        logger.debug(f"Speicher-Statistiken konnten nicht gelesen werden: {exc}")
    return learnings_cnt, conv_cnt, stale_cnt


@router.get("/api/v1/memory/stats")
def api_get_memory_stats():
    from local_memory_bridge import LocalMemoryBridge

    bridge = LocalMemoryBridge()
    learnings_cnt, conv_cnt, stale_cnt = _query_memory_stats()
    vault_summary = bridge.scan_vault_summary()
    vault_notes = vault_summary.get("total_notes", 0) if isinstance(vault_summary, dict) else 0

    return {
        "status": "success",
        "learnings_count": learnings_cnt,
        "conversations_count": conv_cnt,
        "stale_count": stale_cnt,
        "vault_notes_count": vault_notes,
        "vault_path": bridge.vault_path,
    }


@router.get("/api/v1/agent/{agent_id}/stats")
def api_get_agent_real_stats(agent_id: str):
    """Liefert echte Leistungsdaten aus der Personalakte und den Datenbanken."""
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")
    from utils.path_jail import PathJailError, safe_identifier, safe_path_within

    try:
        clean_id = safe_identifier(agent_id, "agent_id")
    except PathJailError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    # WELLE-04: unbekannte agent_id ablehnen — sonst lieferte /stats fuer jede
    # erfundene ID 200 mit is_deployed=true (fail-open gegen Dispatch-Pfad 404).
    from archon.routers.telemetry import _require_bekannte_agent_id

    _require_bekannte_agent_id(clean_id)

    obsidian_vault = getattr(app_main, "OBSIDIAN_VAULT", OBSIDIAN_VAULT)
    vault_dir = Path(OBSIDIAN_VAULT) if Path(OBSIDIAN_VAULT).exists() else Path(obsidian_vault)
    personalakten_root = Path(PERSONALAKTEN_DIR) if Path(PERSONALAKTEN_DIR).exists() else (vault_dir / "00_HR_Agenten" / "Personalakten")
    try:
        akte = Path(safe_path_within(str(personalakten_root / f"{clean_id}.md"), [str(personalakten_root)], allow_dirs=False))
    except PathJailError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    tasks_completed = 0
    if akte.exists():
        try:
            txt = akte.read_text(encoding="utf-8")
            m = re.search(r"tasks_completed:\s*(\d+)", txt)
            if m:
                tasks_completed = int(m.group(1))
        except Exception as exc:
            logger.debug(f"Akte {akte} konnte nicht gelesen werden: {exc}")

    learnings_count = 0
    try:
        from local_memory_bridge import LocalMemoryBridge

        b = LocalMemoryBridge()
        with b._get_conn() as conn:
            c = conn.cursor()
            c.execute("SELECT COUNT(*) FROM learnings WHERE agent_id = ?", (clean_id,))
            learnings_count = c.fetchone()[0]
    except Exception as exc:
        logger.warning(f"Learnings fuer Agent {clean_id} konnten nicht gezaehlt werden: {exc}")

    return {
        "status": "ok",
        "agent_id": clean_id,
        "tasks_completed": tasks_completed,
        "learnings_count": learnings_count,
        "performance_rating": "100% nominal" if tasks_completed > 0 else "Bereit im Standby",
        # WELLE-04: nur noch fuer real existierende Rollen erreichbar (Guard oben).
        "is_deployed": True,
    }


def _consolidate_internal(payload: Optional[Dict]) -> Dict:
    from local_memory_bridge import LocalMemoryBridge

    bridge = LocalMemoryBridge()
    payload = payload or {}

    with bridge._get_conn() as conn:
        cur = conn.cursor()
        cur.execute(
            """
            SELECT agent_id, role, content, timestamp 
            FROM conversations 
            ORDER BY id DESC LIMIT 40
        """
        )
        rows = cur.fetchall()

    if not rows:
        return {"status": "empty", "message": "Keine Chat-Einträge zur Konsolidierung gefunden."}

    facts = []
    for r in reversed(rows):
        txt = (r["content"] or "").strip().replace("\n", " ")
        if len(txt) > 20 and not txt.startswith("{") and not txt.startswith("["):
            facts.append(f"- [{r['agent_id']}] {txt[:120]}")

    facts_text = "\n".join(facts[:10])
    if not facts_text:
        facts_text = "- [general] Routinemäßiger Systemdurchlauf ohne kritische Vorfälle."

    vault_path = bridge.vault_path
    note_file = None
    today = datetime.datetime.now().strftime("%Y-%m-%d")

    if os.path.exists(vault_path):
        mem_dir = os.path.join(vault_path, "memories")
        os.makedirs(mem_dir, exist_ok=True)
        note_path = os.path.join(mem_dir, f"daily_consolidation_{today}.md")
        md_content = f"""---
title: "Tages-Konsolidierung: {today}"
date: {today}
tags: ["memory", "consolidated", "daily"]
source: "Archon OS Memory Bridge"
---

# Tages-Konsolidierung: {today}

## Extrahierte Erkenntnisse
{facts_text}

---
[[00_VAULT_KNOWLEDGE]] | [[Archiv-Hubs]]
"""
        try:
            with open(note_path, "w", encoding="utf-8") as f:
                f.write(md_content)
            note_file = note_path
        except Exception as e:
            note_file = str(e)

    with bridge._get_conn() as conn:
        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO learnings (agent_id, category, summary, obsidian_link, importance, accesses, last_accessed)
            VALUES (?, ?, ?, ?, 2.0, 1, CURRENT_TIMESTAMP)
        """,
            (
                "consolidator",
                "daily_summary",
                f"Tages-Zusammenfassung {today}: {len(facts)} Interaktionen analysiert",
                f"[[daily_consolidation_{today}]]",
            ),
        )
        conn.commit()

    return {
        "status": "success",
        "message": f"{len(facts)} Interaktionen konsolidiert.",
        "note_file": note_file,
        "facts_count": len(facts),
    }


@router.post("/api/v1/memory/consolidate")
def api_consolidate_memory(request: Request, payload: Optional[MemoryConsolidateRequest] = None):
    require_admin_or_503(request)
    return _consolidate_internal(payload.model_dump(exclude_unset=True) if payload else None)


@router.post("/api/v1/memory/evict")
def api_evict_stale_memory(request: Request, payload: Optional[MemoryEvictRequest] = None):
    require_admin_or_503(request)
    from local_memory_bridge import LocalMemoryBridge

    bridge = LocalMemoryBridge()
    threshold = float(payload.threshold) if payload and payload.threshold is not None else 0.1
    dry_run = bool(payload.dry_run) if payload and payload.dry_run is not None else False

    res_conv = bridge.evict_stale_memories(threshold=threshold, table="conversations", dry_run=dry_run)
    res_learn = bridge.evict_stale_memories(threshold=threshold, table="learnings", dry_run=dry_run)

    return {
        "status": "success",
        "conversations_pruned": res_conv.get("stale_count", 0),
        "learnings_pruned": res_learn.get("stale_count", 0),
        "threshold": threshold,
        "dry_run": dry_run,
    }


# --- CHAT HISTORY & VAULT SUMMARY ---


@router.get("/api/v1/chat/history")
def get_chat_history_api(agent_id: str, limit: int = 30, session_id: Optional[str] = None):
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    mb = getattr(app_main, "memory_bridge", None)
    if mb:
        history = mb.get_conversation_history(agent_id, limit=limit, session_id=session_id)
        return {"status": "success", "agent_id": agent_id, "history": history}
    # Leere Historie war nicht von einem kaputten Memory-Bridge zu
    # unterscheiden -> stiller Datenverlust im UI.
    raise HTTPException(status_code=503, detail="Memory-Bridge nicht verfügbar")


@router.delete("/api/v1/chat/history")
def clear_chat_history_api(request: Request, agent_id: str, session_id: Optional[str] = None):
    require_admin_or_503(request)
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    mb = getattr(app_main, "memory_bridge", None)
    if mb:
        mb.clear_conversation_history(agent_id, session_id=session_id)
        return {"status": "success", "message": f"History for {agent_id} cleared"}
    return JSONResponse(status_code=503, content={"status": "error", "message": "Memory bridge unavailable"})


@router.get("/api/v1/memory/context")
def api_memory_context(agent_id: str = "hermes_default", limit: int = 5):
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    mb = getattr(app_main, "memory_bridge", None)
    if not mb:
        raise HTTPException(status_code=500, detail="Memory bridge not initialized")
    return {"context": mb.get_agent_context_injection(agent_id, limit)}


@router.get("/api/v1/memory/profile")
def api_memory_profile():
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    mb = getattr(app_main, "memory_bridge", None)
    if not mb:
        raise HTTPException(status_code=500, detail="Memory bridge not initialized")
    return mb.get_user_profile()


@router.post("/api/v1/memory/learning")
def api_memory_learning(
    request: Request,
    agent_id: str = Body(...),
    category: str = Body(...),
    summary: str = Body(...),
    detailed_note: Optional[str] = Body(None),
):
    require_admin_or_503(request)
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    mb = getattr(app_main, "memory_bridge", None)
    if not mb:
        raise HTTPException(status_code=500, detail="Memory bridge not initialized")
    return mb.record_learning(agent_id, category, summary, detailed_note)


@router.get("/api/v1/memory/vault-summary")
def api_memory_vault_summary():
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    mb = getattr(app_main, "memory_bridge", None)
    if not mb:
        raise HTTPException(status_code=500, detail="Memory bridge not initialized")
    return mb.scan_vault_summary()
