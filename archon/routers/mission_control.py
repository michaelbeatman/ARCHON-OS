from fastapi import Depends as _ArchonDepends

from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes

"""
Mission Control Router — Mission-Control-Endpunkte (State, Capture, Move, Artifact).

Extrahiert aus main.py. Nutzt Core-Module für alle Dependencies.
"""

import asyncio  # noqa: E402
import datetime  # noqa: E402
import hashlib  # noqa: E402
import itertools  # noqa: E402
import os  # noqa: E402
import re  # noqa: E402
import time  # noqa: E402
import uuid  # noqa: E402
from typing import Any, Dict, List, Optional  # noqa: E402,F401

from fastapi import APIRouter, HTTPException, Request  # noqa: E402
from pydantic import BaseModel  # noqa: E402

# Externe Dependencies (wie in main.py)
import core_dispatcher  # noqa: E402

# Core-Module (kein main.py Import!)
from archon.core.mission_control import (  # noqa: E402
    _MC_CACHE_LOCK,
    _MC_STATE_CACHE,
    _load_mission_control_data,
    _save_mission_control_data,  # noqa: F401
    invalidate,
    update_mission_control_data,
)
from archon.core.profiles import api_get_hermes_profiles  # noqa: E402
from archon.core.runtime import (  # noqa: E402
    OBSIDIAN_VAULT_DIR,  # noqa: F401
    WORKSPACE_DIR,  # noqa: F401
    add_ticker,
    broadcast_event,
    logger,
)
from backend.cancellation import cancel_scope, get_child_token, get_token, reset_scope  # noqa: E402

# --------------------------------------------------
# Dependency-Injektion statt Kopie
# --------------------------------------------------
# Die Helfer (_get_live_telemetry_metrics, _sync_task_to_obsidian) und die
# Orchestrierungs-Wrapper leben weiterhin in main.py. Ihre Kopien in
# archon/core/runtime.py sind NICHT verhaltensgleich: die Telemetrie filtert
# dort 15 Minuten statt Tagesbeginn, und _sync_task_to_obsidian erzeugt ueber
# eine eigene _slugify()-Hilfe andere Dateinamen. Ein Direktimport wuerde
# Telemetriezahlen und Obsidian-Pfade still veraendern. main.py registriert
# deshalb seine eigenen Funktionen per configure() — das Muster aus
# references/modularisierung-monolith.md §2b.
_DEPS: Dict[str, Any] = {}

# D08/MED: Request-Reihenfolge als Sequenz. Ein spaeter gestarteter, schnellerer
# Request darf nicht von einem frueher gestarteten, langsameren ueberschrieben
# werden — ein reiner Timestamp-Vergleich greift hier zu kurz.
_MC_CACHE_SEQ = itertools.count()


def configure(**deps: Any) -> None:
    """Registriert die aus main.py injizierten Abhaengigkeiten (einmalig beim Import)."""
    _DEPS.update(deps)
    _missing = {"telemetry", "sync_obsidian", "execute", "finalize_approval", "fan_in"} - set(_DEPS)
    if _missing:
        logger.warning(f"[Router] mission_control: fehlende Dependencies {sorted(_missing)}")


router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes)])


# --------------------------------------------------
# P5: kausale Fehlerkette (read-only, keine Kanban-Schreibpfade)
# --------------------------------------------------


# M9/F9: drei ehrliche Zustände statt bool `complete`. `complete` bleibt als
# kompatibles Alias für "alle Hops verifiziert", ist aber nicht mehr die
# einzige Aussage über die Korrelation.
_TRACE_CORRELATION_LABELS = {
    "verified": "verifiziert",
    "best_effort": "Best-Effort",
    "missing": "nicht belegt",
}


def _correlation_state_of(chain: Dict[str, Any]) -> str:
    state = str(chain.get("correlation_state") or "").strip()
    if state in _TRACE_CORRELATION_LABELS:
        return state
    # Alte Ketten ohne Dreizustands-Feld dürfen nicht als "verifiziert" gelten.
    return "missing"


def build_trace_error_event(task_id: str, chain: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """SSE-Nutzlast aus einem lokalen Trace-Baum — ohne erfundene Korrelation."""
    chains = chain.get("chains") or []
    if not chains:
        return None
    state = _correlation_state_of(chain)
    return {
        "type": "trace_error_chain",
        "data": {
            "task_id": str(task_id or ""),
            "trace_id": str(chain.get("trace_id") or ""),
            "chain": chains[0],
            "complete": state == "verified",
            "correlation_state": state,
            "tree_complete": bool(chain.get("tree_complete", False)),
            "verified_hops": int(chain.get("verified_hops") or 0),
            "hop_count": int(chain.get("hop_count") or 0),
            "error_count": int(chain.get("error_count") or 0),
            "notes": list(chain.get("notes") or []),
        },
    }


@router.get("/api/mission-control/tasks/{task_id}/trace-chain")
async def get_mission_control_trace_chain(task_id: str):
    """Liefert die kausale Kette Root → Fehler inkl. Hop-Korrelation."""
    from backend import trace_bridge

    try:
        chain = await asyncio.to_thread(trace_bridge.causal_error_chain, task_id)
    except Exception as exc:
        logger.warning("[MissionControl] Trace-Kette nicht lesbar: %s", exc)
        return {
            "status": "degraded", "task_id": task_id, "trace_id": "",
            "chains": [], "error_count": 0, "complete": False,
            "tree_complete": False, "correlation_state": "missing",
            "verified_hops": 0, "hop_count": 0,
            "notes": [f"Trace-Kette nicht verfuegbar: {exc}"],
        }
    return {"status": "ok", "task_id": task_id, **chain}


# --------------------------------------------------
# Request-Modelle (aus main.py übernommen)
# --------------------------------------------------

class NewTaskCaptureRequest(BaseModel):
    title: str
    token_budget: Optional[int] = None
    cost_limit_eur: Optional[float] = None
    allow_autonomous_hiring: Optional[bool] = False


class TaskMoveRequest(BaseModel):
    task_id: str
    target_status: str
    result_summary: Optional[str] = None


# --------------------------------------------------
# Endpunkte
# --------------------------------------------------

@router.get("/api/mission-control/state")
async def get_mission_control_state():
    now_mc = time.time()
    _seq = next(_MC_CACHE_SEQ)
    try:
        from backend.tenant_context import tenant_context
        _tenant_id = tenant_context.get_active_tenant_id()
    except Exception:
        _tenant_id = "default"
    # Audit 23.11.2026: Cache nur innerhalb desselben Mandanten trefferfähig.
    # D08/MED: ts/data/tenant unter Lock lesen, kein torn read mehr.
    with _MC_CACHE_LOCK:
        _cached = (
            _MC_STATE_CACHE.get("tenant") == _tenant_id
            and _MC_STATE_CACHE["data"] is not None
            and (now_mc - _MC_STATE_CACHE["ts"]) < 3.0
        )
        if _cached:
            return _MC_STATE_CACHE["data"]
    # SYNC-CALLS IM ASYNC-LOOP = BLOCKIERT BEI LANGSAMKEIT ALLES (gemessen:
    # health parallel 47ms -> 24.571ms). Deshalb aus dem Event-Loop auslagern.
    data = await asyncio.to_thread(_load_mission_control_data)
    tasks = data.get("tasks", [])

    # Wenn ein Legacy-Teststore (nicht kanban.db) genutzt wird, laufende Kanban-Tasks ergänzen
    if data.get("source") != "kanban.db":
        def _fetch_in_progress_from_kanban():
            try:
                from backend.operations_api import _get_kanban_connection
                conn = _get_kanban_connection()
                try:
                    cur = conn.cursor()
                    rows = cur.execute("SELECT id, title, assignee, status, started_at, model_override FROM tasks WHERE status = 'in_progress'").fetchall()
                    res = []
                    for r in rows:
                        res.append({
                            "id": r["id"],
                            "title": r["title"],
                            "agent_id": r["assignee"],
                            "agent_name": r["assignee"],
                            "model": r["model_override"] or "omniroute/best-coding",
                            "status": "in_progress",
                            "started_at": r["started_at"]
                        })
                    return res
                finally:
                    conn.close()
            except Exception:
                return []

        k_tasks = await asyncio.to_thread(_fetch_in_progress_from_kanban)
        if k_tasks:
            tasks = [t for t in tasks if t.get("status") != "in_progress"] + k_tasks

    # 1. Profile aus agent_profiles.json laden (51 reale Profile)
    profiles = await asyncio.to_thread(api_get_hermes_profiles)
    total_profiles = max(len(profiles), 12)

    in_progress_tasks = [t for t in tasks if t.get("status") == "in_progress"]
    active_agent_ids = {t.get("agent_id") for t in in_progress_tasks if t.get("agent_id")}
    active_count = len(active_agent_ids)

    pending_approvals = sum(1 for t in tasks if t.get("status") == "approval")

    # 2. Live Telemetrie (Original-Funktion aus main.py, per configure injiziert)
    telemetry = await asyncio.to_thread(_DEPS["telemetry"])

    # 3. Dynamischer Cadre (Aktive Agenten mit Projekt-Kontext)
    cadre = []
    for t in in_progress_tasks:
        a_id = t.get("agent_id")
        prof = next((p for p in profiles if p.get("id") == a_id or p.get("person_name") == t.get("agent_name")), None)
        _av_idx = (int(hashlib.sha256(str(a_id or 'micha').encode('utf-8')).hexdigest(), 16) % 8) + 1
        avatar = (prof.get("avatar") if prof else None) or f"/static/avatars/avatar_{_av_idx:03d}.jpg"
        cadre.append({
            "id": a_id or "worker",
            "name": t.get("agent_name") or (prof.get("person_name") if prof else "Hermes Worker"),
            "role": (prof.get("name") if prof else "Projekt-Spezialist"),
            "model": t.get("model") or (prof.get("model") if prof else "Claude 3.7 Sonnet"),
            "project": t.get("title", "Aktives Projekt"),
            "status": "Beschäftigt",
            "avatar": avatar
        })

    # Falls keine Tasks aktiv sind: Lead-Agenten im Bereitschaftsmodus
    if not cadre and profiles:
        for p in profiles[:2]:
            _lead_idx = (int(hashlib.sha256(str(p.get('id') or 'lead').encode('utf-8')).hexdigest(), 16) % 8) + 1
            cadre.append({
                "id": p.get("id"),
                "name": p.get("person_name") or p.get("name"),
                "role": p.get("name", "Projekt-Spezialist"),
                "model": p.get("model", "Claude 3.7 Sonnet"),
                "project": "Bereit",
                "status": "Bereit",
                "avatar": p.get("avatar") or f"/static/avatars/avatar_{_lead_idx:03d}.jpg"
            })

    # 4. Kürzlich abgeschlossene Tasks (für UI-History)
    recent_completed = [t for t in tasks if t.get("status") == "completed"][:5]

    live_logs = data.get("audit_logs", [])

    res_payload = {
        "tasks": tasks,
        "total_tasks": len(tasks),
        "in_progress": in_progress_tasks,
        "active_agents": active_count,
        "total_agents": total_profiles,
        "pending_approvals": pending_approvals,
        "cadre": cadre,
        "recent_completed": recent_completed,
        "telemetry": {
            "tokens_last_15m": telemetry.get("tokens_last_15m", 0),
            "today_cost": telemetry.get("today_cost", 0.0),
            "latest_model": telemetry.get("latest_model", "deepseek/deepseek-v4-flash-0731"),
            "latest_tokens": telemetry.get("latest_tokens", 0),
            "model_breakdown": telemetry.get("model_breakdown", {}),
            "sparkline_data": telemetry.get("sparkline_data", []),
        },
        "audit_logs": live_logs[:25]
    }
    with _MC_CACHE_LOCK:
        # D08/MED: Compare-and-Swap. Timestamp ERST hier nehmen (nicht beim
        # Request-Start), und nur schreiben, wenn dieser Request nicht aelter
        # ist als der bereits im Cache liegende.
        if _seq >= int(_MC_STATE_CACHE.get("seq", 0)):
            _MC_STATE_CACHE["ts"] = time.time()
            _MC_STATE_CACHE["seq"] = _seq
            _MC_STATE_CACHE["data"] = res_payload
            _MC_STATE_CACHE["tenant"] = _tenant_id
    return res_payload


# D15-H3: Rollenklassifikation über explizite Fachbegriffe, nicht über
# Substrings. "Sicherheitsaudit" und "Audit-Trail" sind keine HR-/CHRO-Fälle.
_CHRO_TERMS = re.compile(
    r"aufhebungsvertrag|abfindungs?|trennungsvertrag|trennung|kündigung|"
    r"kündigungsschutz|kschg|betrvg|betriebsrat|arbeitsvertrag|personalakte|"
    r"arbeitsrecht|hr.?governance|chro",
    re.IGNORECASE,
)
_AMBIGUOUS_TERMS = re.compile(r"\b(audit|audits|hr|personal|review|prüfung)\b", re.IGNORECASE)


def classify_mission_task(title: str) -> Dict[str, Any]:
    """D15-H3: validierte Klassifikation mit Positiv-/Negativ-Regel.

    Nur ein expliziter arbeitsrechtlicher Fachbegriff berechtigt zur CHRO-
    Rolle. Unbekannte oder mehrdeutige Titel landen beim Root-Orchestrator
    und werden für HITL-Triage markiert — nie still einer Fachrolle zugewiesen.
    """
    text = str(title or "").strip()
    if _CHRO_TERMS.search(text):
        return {
            "agent_id": "labor_law_hr_governance",
            "classification": "employment_law_governance",
            "triage_required": False,
            "reason": "explicit_employment_law_term",
        }
    return {
        "agent_id": "default",
        "classification": "unclassified",
        "triage_required": bool(_AMBIGUOUS_TERMS.search(text)),
        "reason": "no_validated_role_match",
    }


@router.post("/api/mission-control/tasks/capture")
async def capture_mission_control_task(req: NewTaskCaptureRequest):
    if not req.title or not req.title.strip():
        raise HTTPException(status_code=400, detail="Aufgabentitel darf nicht leer sein.")

    task_id = f"task-{int(time.time())}-{uuid.uuid4().hex[:6]}"
    # Intelligente Hermes Triage & Schätzung
    title = req.title.strip()
    is_large = any(k in title.lower() for k in ["audit", "refactor", "vollständig", "sicherheit", "pipeline", "db", "analyse"])

    est_tokens = int(req.token_budget) if (req.token_budget and req.token_budget > 0) else (120000 if is_large else 35000)
    est_cost = float(req.cost_limit_eur) if (req.cost_limit_eur and req.cost_limit_eur > 0) else (0.22 if is_large else 0.04)
    # D01/MED: `subagents_count` ist beim Capture eine Prognose und damit kein
    # Fakt. Wie im Chat-Pfad (chat.py:740-742) ehrlich 0 + Quellenmarker setzen;
    # nach dem Fan-Out ersetzt _execute_mission_control_task den Wert durch die
    # echte Subtask-Anzahl. Die Triageschaetzung bleibt als `estimated_subagents`
    # erhalten, wird aber nicht als gemessenes Ergebnis ausgegeben.
    estimated_subagents = 3 if (is_large or req.allow_autonomous_hiring) else 1
    # D15-H3: validierte Klassifikation statt Substring-"audit"/"hr".
    # Rolle UND Modell kommen ausschließlich aus der Profil-SSOT; ein
    # unauflösbares Profil führt zu leerer Modellangabe + HITL-Triage, nie zu
    # einem hart codierten Fallback-Modell.
    classification = classify_mission_task(title)
    _profiles: List[Dict[str, Any]] = []
    try:
        _profiles = list(await asyncio.to_thread(api_get_hermes_profiles) or [])
    except Exception as exc:
        logger.debug("[MissionControl] Profil-SSOT nicht aufloesbar: %s", exc)
    _prof = next(
        (p for p in _profiles if str(p.get("id") or "") == classification["agent_id"]),
        None,
    )
    if _prof is None and classification["agent_id"] != "default":
        # Zielrolle ist nicht in der SSOT registriert -> fail-closed auf Root.
        classification = dict(classification)
        classification.update(
            agent_id="default", triage_required=True,
            reason="classified_role_not_registered",
        )
        _prof = next(
            (p for p in _profiles if str(p.get("id") or "") == "default"), None
        )
    agent_id = classification["agent_id"]
    agent_name = (
        "Default Agent" if agent_id == "default"
        else str((_prof or {}).get("person_name") or (_prof or {}).get("name") or agent_id)
    )
    model = str((_prof or {}).get("model") or "")

    new_task = {
        "id": task_id,
        "title": title,
        "capture_input": title,
        "plan": [
            f"Hermes Triage: Anforderung '{title}' analysieren",
            f"Ressourcen- und Werkzeugallokation für {agent_name}",
            "Ausführung über OmniRoute & Dokumentation in Obsidian"
        ],
        "agent_id": agent_id,
        "agent_name": agent_name,
        "model": model,
        "model_source": "profile_ssot" if model else "unresolved",
        "task_classification": classification["classification"],
        "triage_required": bool(classification["triage_required"]),
        "triage_reason": classification["reason"],
        "estimated_tokens": est_tokens,
        "token_budget": est_tokens,
        "estimated_cost_eur": est_cost,
        "cost_limit_eur": est_cost,
        "allow_autonomous_hiring": bool(req.allow_autonomous_hiring),
        "subagents_count": 0,  # D01/MED: ehrlich — noch keine Subtasks erzeugt
        "subagents_count_source": "none_yet",
        "subagents_count_estimated": False,
        "estimated_subagents": estimated_subagents,  # nur Triageschaetzung, kein Fakt
        "status": "backlog",
        "created_at": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"),
        "result_summary": "",
        "artifact_path": "",
        "parent_project_id": None,
        "subtask_ids": [],
        "target_action": core_dispatcher.detect_target_action(title),
        "phase": "execution"
    }

    # Atomares Read-Modify-Write: laedt, aendert und schreibt unter EINEM Lock.
    # Vorher wurde data vorab geladen und am Ende separat gespeichert — parallele
    # Captures ueberschrieben einander (Lost Update, Audit B1). Der Aufruf
    # blockiert (Datei-I/O + fsync) und laeuft deshalb im Thread-Pool.
    def _mutate(data: dict) -> dict:
        data.setdefault("tasks", []).insert(0, new_task)
        now_t = datetime.datetime.now().strftime("%H:%M:%S")
        data.setdefault("audit_logs", []).insert(0, {
            "time": now_t,
            "source": "Capture",
            "msg": f"Neuer Task #{task_id} erfasst: '{title[:40]}...'"
        })
        data["audit_logs"] = data["audit_logs"][:25]
        return new_task

    await asyncio.to_thread(update_mission_control_data, _mutate)
    invalidate()  # Cache invalidieren (D08/MED: zentral, unter Lock)
    # Cancel-Kette: Root-Token pro Task, damit Boardroom/Dispatch/DAG später
    # als Kinder daran hängen und zentral abgebrochen werden können.
    get_token(f"task:{task_id}")
    broadcast_event("kanban_updated", {"action": "capture", "task_id": task_id, "status": "backlog"})
    # F-008: 'task_captured' hatte zwei Konsumenten (mission_control_cockpit.js,
    # appshell_architect.js), aber keinen Produzenten. Jetzt emittiert der
    # Capture-Pfad das Event zusätzlich zum kanban_updated, damit die Consumer
    # nicht nur zufällig über das andere Event aktualisiert werden.
    broadcast_event("task_captured", {
        "action": "capture",
        "task_id": task_id,
        "status": "backlog",
        "title": title,
    })
    return {"status": "ok", "task": new_task}


@router.post("/api/mission-control/tasks/move")
async def move_mission_control_task(req: TaskMoveRequest):
    """Verschiebt einen Task. Zustandswechsel atomar, Seiteneffekte danach.

    Aufbau in zwei Phasen (Audit B1): Phase 1 laedt, aendert und schreibt den
    Store unter EINEM Lock und laeuft im Thread-Pool (die Datei wird per fsync
    geschrieben). Phase 2 fuehrt alles aus, was awaiten muss (Synthese-
    Finalisierung) oder Zeit kostet (execute/fan_in) — NACH dem Schreiben, damit
    kein Lock ueber einem await gehalten wird und parallele Moves einander
    nicht mehr ueberschreiben.
    """
    # ---------------- Phase 1: atomarer Zustandswechsel ----------------
    def _apply(data: dict) -> dict:
        tasks = data.get("tasks", [])
        task = next((t for t in tasks if t.get("id") == req.task_id), None)
        if task is None:
            return {"found": False}

        if req.target_status not in ("backlog", "approval", "in_progress", "completed", "failed", "dismissed", "paused"):
            return {"found": True, "invalid_status": req.target_status, "task": task}

        prev_status = task.get("status", "")
        # D07/HIGH: Ein gecancelter Task ist terminal. reset_scope() gibt
        # spaeteren Laeufen zwar frische Tokens, der Zustandswechsel darf aber
        # nicht wieder eine Ausfuehrung ausloesen (Zombie-Wiederaufnahme).
        if prev_status == "cancelled" and req.target_status != "dismissed":
            return {"found": True, "cancelled_task": True, "task": task}
        # Verhindere direkten Sprung von 'approval'/'backlog' auf 'completed' ohne Ausfuehrung
        if req.target_status == "completed" and prev_status in ("approval", "backlog") and not req.result_summary:
            return {"found": True, "approval_required": True, "task": task}

        if req.target_status == "dismissed":
            tasks.remove(task)
            return {
                "found": True,
                "dismissed": True,
                "task": task,
                "ticker": ("Approval Gate", f"Task #{task['id']} wurde verworfen"),
            }

        task["status"] = req.target_status
        plan: dict = {"found": True, "task": task, "prev_status": prev_status}

        if req.target_status == "in_progress":
            task["started_at"] = time.time()
            task["active_tool"] = "Tool: web_search & core_dispatcher"
            plan["ticker"] = ("Approval Gate", f"Task #{task['id']} genehmigt & an {task['agent_name']} übergeben")
            plan["execute"] = True

        elif req.target_status == "completed":
            if req.result_summary:
                task["result_summary"] = req.result_summary
            elif not task.get("result_summary"):
                # D12/HIGH: keine Erfolgsbehauptung erfinden. Ohne
                # Ergebnisnachweis wird der Task als unverified markiert und
                # braucht eine echte HITL-Freigabe.
                task["status"] = "completed_unverified"
                task["verification_required"] = True
                task["hitl_required"] = True
                # `failure_reason` ist ein persistierter Extended-Key und
                # ueberlebt den SQLite-Reload (im Gegensatz zu neuen Feldern).
                task["failure_reason"] = "completed_unverified: kein Ergebnisnachweis"
                plan["unverified_completion"] = True
                plan["ticker"] = ("HITL", f"Task #{task['id']} ohne Ergebnisnachweis — Freigabe erforderlich")
                data.setdefault("audit_logs", []).insert(0, {
                    "time": time.strftime("%H:%M:%S"),
                    "source": "HITL",
                    "msg": f"Task #{task['id']} ohne result_summary: completed_unverified",
                })

            # N-10: sync_obsidian darf nicht unter _MC_DATA_LOCK ausgefuehrt werden (I/O-Blockade).
            # Plan markieren und Ausfuehrung in Phase 2 ausserhalb des Locks verlagern.
            plan["needs_sync_obsidian"] = not plan.get("unverified_completion")

            # FAN-IN (12.10.2026): Diese Task IST Lisas Entwurf-Freigabe
            # (synthesis_draft_path) -> beim Approved-Move finalisieren.
            if (task.get("synthesis_draft_path") and not task.get("synthesis_finalized")
                    and not plan.get("unverified_completion")):
                parent_pid_fin = task.get("parent_project_id") or req.task_id
                # Nur vorab markieren, wenn Gate-Task != Parent-Projekt; bei Selbst-Referenz
                # markiert Phase 2 nach _finalize_synthesis_after_approval, sonst Short-Circuit.
                if parent_pid_fin != req.task_id:
                    task["synthesis_finalized"] = True
                plan["finalize"] = {
                    "parent_pid": parent_pid_fin,
                    "draft_path": task.get("synthesis_draft_path"),
                    "text": task.get("result_summary") or "",
                    "self_ref": (parent_pid_fin == req.task_id),
                }

            parent_pid = task.get("parent_project_id") or task.get("parent_task_id")
            if parent_pid and parent_pid != req.task_id:
                plan["fan_in"] = parent_pid

        data["audit_logs"] = data.get("audit_logs", [])[:25]
        return plan

    plan = await asyncio.to_thread(update_mission_control_data, _apply)

    if not plan.get("found"):
        raise HTTPException(status_code=404, detail="Task nicht gefunden.")
    if plan.get("invalid_status"):
        raise HTTPException(status_code=400, detail=f"Ungueltiger Zielstatus: {plan['invalid_status']}")
    if plan.get("approval_required"):
        raise HTTPException(status_code=409, detail="Direkter Abschluss ohne vorherige Ausfuehrung oder Ergebnis nicht erlaubt.")
    if plan.get("cancelled_task"):
        raise HTTPException(status_code=409, detail="Abgebrochene Tasks sind nicht wieder startbar.")

    task = plan["task"]

    # ---------------- Phase 2: Seiteneffekte ohne Lock ----------------
    if plan.get("ticker"):
        add_ticker(*plan["ticker"])

    # P5: Bei Fehlern/unverifizierten Abschlüssen die kausale Kette sichtbar
    # machen, statt nur im Log zu stehen. Reine Lese-Operation + SSE-Push;
    # keine Entscheidung, kein Kanban-Schreibpfad, keine Live-Tests.
    if req.target_status == "failed" or plan.get("unverified_completion"):
        try:
            from backend import trace_bridge

            chain = await asyncio.to_thread(trace_bridge.causal_error_chain, req.task_id)
            event = build_trace_error_event(req.task_id, chain)
            if event is not None:
                broadcast_event(event["type"], event["data"])
                add_ticker(
                    "Trace-Kette",
                    f"Task #{req.task_id}: {chain.get('error_count', 0)} Fehler-Span(s), "
                    "Korrelation " + _TRACE_CORRELATION_LABELS.get(
                        _correlation_state_of(chain), "nicht belegt"
                    ),
                )
            else:
                add_ticker(
                    "Trace-Kette",
                    f"Task #{req.task_id}: kein lokaler Trace-Baum — keine Kette erfunden",
                )
        except Exception as exc:
            logger.warning("[MissionControl] Trace-Kette nicht veröffentlicht: %s", exc)
            add_ticker("Trace-Kette", f"Kette für #{req.task_id} nicht lesbar: {exc}")

    if plan.get("needs_sync_obsidian") and "sync_obsidian" in _DEPS:
        try:
            obs_path = await asyncio.to_thread(_DEPS["sync_obsidian"], task)
            if obs_path:
                task["artifact_path"] = obs_path
                plan["obs_path"] = obs_path

                def _update_artifact(d: dict):
                    t = next((x for x in d.get("tasks", []) if x.get("id") == task["id"]), None)
                    if t:
                        t["artifact_path"] = obs_path

                await asyncio.to_thread(update_mission_control_data, _update_artifact)
        except Exception as e:
            logger.warning(f"[MissionControl] sync_obsidian fehlgeschlagen: {e}")

    if plan.get("obs_path"):
        add_ticker("Obsidian", f"Projekt-Dokumentation {os.path.basename(plan['obs_path'])} geschrieben")

    if plan.get("finalize"):
        fin = plan["finalize"]
        # Ohne daten-Parameter: die Finalisierung laedt den Store selbst frisch.
        # Vorher wurde das Handler-dict durchgereicht, damit ein spaeteres
        # _save_mission_control_data(data) den Update nicht ueberschreibt — der
        # Zwang entfaellt, weil hier VOR dem await geschrieben wurde.
        await _DEPS["finalize_approval"](
            fin["parent_pid"],
            fin["draft_path"],
            fin["text"],
            "Freigabe per Board-Move (Approval-Gate)",
        )
        if fin.get("self_ref"):
            def _mark_fin(d: dict):
                t = next((x for x in d.get("tasks", []) if x.get("id") == task["id"]), None)
                if t:
                    t["synthesis_finalized"] = True
            await asyncio.to_thread(update_mission_control_data, _mark_fin)

    if plan.get("execute"):
        get_child_token(f"task:{req.task_id}", f"dispatch:{req.task_id}")
        get_child_token(f"task:{req.task_id}", f"run:{req.task_id}")
        from archon.core.task_registry import spawn as _spawn_tracked
        _spawn_tracked(_DEPS["execute"](task["id"]), name=f"mc_execute:{task['id']}")
    if plan.get("fan_in"):
        from archon.core.task_registry import spawn as _spawn_tracked
        _spawn_tracked(_DEPS["fan_in"](plan["fan_in"]), name=f"mc_fan_in:{plan['fan_in']}")

    invalidate()  # Cache invalidieren (D08/MED: zentral, unter Lock)
    broadcast_event("kanban_updated", {
        "action": "move", "task_id": req.task_id, "status": task.get("status", req.target_status)
    })

    if plan.get("dismissed"):
        return {"status": "ok", "message": "Task verworfen."}
    if plan.get("unverified_completion"):
        return {"status": "completed_unverified", "hitl_required": True, "task": task}
    return {"status": "ok", "task": task}


@router.post("/api/mission-control/tasks/{task_id}/cancel")
async def cancel_mission_control_task(request: Request, task_id: str, reason: str = ""):
    """Zentraler Abbruch: Task-Root → Dispatch → DAG (und deren Kinder)."""
    from archon.routers._rbac import require_admin_or_503
    require_admin_or_503(request)  # Abbruch ist eine Admin-Aktion
    return await cancel_task(task_id, reason)


async def cancel_task(task_id: str, reason: str = "") -> Dict[str, Any]:
    """Bricht einen Task ab. Aufrufer pruefen die Berechtigung."""
    why = str(reason or "operator_cancel")
    cancelled_at = datetime.datetime.now().isoformat(timespec="seconds")

    # D07/HIGH: Der zentrale Cancel-Endpoint ist der Schreibpfad. Ohne diesen
    # Store-Effekt bleibt ein nicht laufender Task (backlog/approval/scheduled)
    # im alten Status und ist nach dem Scope-Reset wieder startbar.
    # `cancel_reason`/`cancelled_at` werden zusaetzlich in die SQLite-
    # Whitelist-Keys `failure_reason`/`completed_at` gespiegelt, damit der
    # Beleg einen Reload ueberlebt (archon/core/mission_control.py:61-103).
    def _mark_cancelled(data: dict) -> dict:
        tasks = data.get("tasks", [])
        task = next((t for t in tasks if t.get("id") == task_id), None)
        if task is None:
            return {"found": False, "task_id": task_id}
        task["status"] = "cancelled"
        task["cancel_reason"] = why
        task["cancelled_at"] = cancelled_at
        task["failure_reason"] = f"cancelled:{why}@{cancelled_at}"
        task["completed_at"] = cancelled_at
        data.setdefault("audit_logs", []).insert(0, {
            "time": time.strftime("%H:%M:%S"),
            "source": "Cancel",
            "msg": f"Task #{task_id} abgebrochen: {why}",
        })
        data["audit_logs"] = data["audit_logs"][:25]
        return {"found": True, "task": task}

    persisted = False
    try:
        _write = await asyncio.to_thread(update_mission_control_data, _mark_cancelled)
        persisted = bool(_write.get("found"))
    except Exception as exc:
        # Keine stille Falle: der User muss sehen, dass der Status nicht
        # geschrieben wurde — die Tokens werden trotzdem abgebrochen.
        detail = f"{type(exc).__name__}: {exc}"
        logger.error("[MissionControl] Cancel-Status nicht persistiert: %s", detail)
        add_ticker("MissionControl", f"Abbruch-Status von #{task_id} nicht persistiert: {detail}")
        broadcast_event("cancel_status_persist_failed", {
            "task_id": task_id, "reason": why, "error": detail,
        })
    if persisted:
        invalidate()  # Cache darf keinen alten Status weiterliefern

    cancelled = []
    if cancel_scope(f"task:{task_id}", why):
        cancelled.append(f"task:{task_id}")
    for scope in (f"dispatch:{task_id}", f"run:{task_id}", task_id):
        if cancel_scope(scope, why):
            cancelled.append(scope)
    # E: gecancelte Tokens duerfen nicht dauerhaft in der Registry bleiben.
    # Der laufende Worker haelt seine Token-Referenz und registriert den Cancel
    # weiterhin; ein spaeter erneut gestarteter Task bekommt jedoch frische
    # Tokens (altes Verhalten: sofort CancelledError ohne Status-Update).
    try:
        for scope in (f"task:{task_id}", f"dispatch:{task_id}", f"run:{task_id}"):
            reset_scope(scope)
    except Exception as exc:
        logger.warning("[MissionControl] Cancel-Scope-Reset fehlgeschlagen: %s", exc)
    broadcast_event("task_status", {
        "task_id": task_id,
        "status": "cancelled",
        "reason": why,
        "cancel_reason": why,
        "cancelled_at": cancelled_at,
        "persisted": persisted,
    })
    broadcast_event("task_cancelled", {
        "task_id": task_id, "reason": why, "scopes": cancelled, "persisted": persisted,
    })
    return {
        "status": "ok",
        "task_id": task_id,
        "cancelled_scopes": cancelled,
        "persisted": persisted,
        "cancel_reason": why,
        "cancelled_at": cancelled_at,
    }


_ARTIFACT_MAX_BYTES = int(
    os.environ.get("ARCHON_ARTIFACT_MAX_BYTES", str(1024 * 1024))
)


def _read_file_content(path: str, limit: Optional[int] = None) -> tuple[str, bool]:
    """D08-MED: gekappter Artefakt-Read (sync, nur via to_thread)."""
    cap = max(1, int(limit or _ARTIFACT_MAX_BYTES))
    with open(path, "r", encoding="utf-8") as fh:
        data = fh.read(cap + 1)
    if len(data) <= cap:
        return data, False
    return data[:cap] + f"\n… [gekürzt: {cap} Zeichen, Volldatei auf Disk]", True


@router.get("/api/mission-control/task/{task_id}/artifact")
async def get_mission_control_task_artifact(task_id: str):
    data = await asyncio.to_thread(_load_mission_control_data)
    task = next((t for t in data.get("tasks", []) if t.get("id") == task_id), None)
    if not task:
        raise HTTPException(status_code=404, detail="Task nicht gefunden.")

    p = task.get("artifact_path")
    if p and os.path.exists(p) and os.path.isfile(p):
        content, truncated = await asyncio.to_thread(_read_file_content, p)
        return {"status": "ok", "content": content, "path": p, "truncated": truncated}

    # R-13: existiert kein Artefakt, wird KEIN synthetischer Erfolgsbericht
    # ("Aufgabe erfolgreich abgeschlossen.") erfunden — ein Task ohne Ergebnis
    # muss im Cockpit als ergebnislos erkennbar bleiben.
    raise HTTPException(status_code=404, detail="Artefakt nicht gefunden.")
