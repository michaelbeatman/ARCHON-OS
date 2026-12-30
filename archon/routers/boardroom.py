from fastapi import Depends as _ArchonDepends

from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes

"""Router /api/boardroom — ausgelagerte Routen (Modularisierung main.py -> archon/routers)."""

import asyncio  # noqa: E402
import datetime  # noqa: E402
import json  # noqa: E402
import os  # noqa: E402
import re  # noqa: E402
import time  # noqa: E402
import uuid  # noqa: E402
from typing import Any, Dict, List, Optional, cast  # noqa: E402

from fastapi import APIRouter, Body, File, HTTPException, Request, UploadFile  # noqa: E402
from fastapi.responses import StreamingResponse  # noqa: E402
from pydantic import BaseModel, Field, RootModel  # noqa: E402

import core_dispatcher  # noqa: F401,E402
from archon.core.runtime import (  # noqa: F401,E402
    APP_ROOT,
    DATA_DIR,
    MEMORY_DIR,
    OBSIDIAN_VAULT_DIR,
    SETTINGS_FILE,
    WORKSPACE_DIR,
    _load_json,
    _save_json,
    add_ticker,
    atomic_write_json,
    broadcast_event,
    logger,
    ticker_entries,
)
from archon.routers._rbac import require_admin_or_503  # noqa: E402
from backend.cancellation import clear_scope, get_child_token  # noqa: E402
from backend.handoff_desk import mark_truncated  # D11-M4: nie still kuerzen  # noqa: E402

# --------------------------------------------------
# Dependency-Injektion statt Kopie
# --------------------------------------------------
# load_boardroom_frameworks, load_roles, api_get_hermes_profiles werden aus main.py per configure() injiziert
_DEPS: Dict[str, Any] = {}

def configure(**deps: Any) -> None:
    """Registriert die aus main.py injizierten Abhängigkeiten (einmalig beim Import)."""
    _DEPS.update(deps)
    _missing = {"load_boardroom_frameworks", "load_roles", "api_get_hermes_profiles"} - set(_DEPS)
    if _missing:
        logger.warning(f"[Router] boardroom: fehlende Dependencies {sorted(_missing)}")

from copy import deepcopy as _deepcopy  # noqa: E402

from archon.routers import boardroom_desk as _desk  # noqa: E402
from archon.routers._validated_body import as_payload  # noqa: E402

router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes)])


BOARDROOM_HISTORY_FILE = os.path.join(WORKSPACE_DIR, "boardroom_history.json")

FRAMEWORKS_FILE = os.path.join(WORKSPACE_DIR, "frameworks.json")


class BoardroomSlotItem(BaseModel):
    role_name: str = Field(max_length=120)
    profile_id: str = Field(max_length=120)
    model_id: Optional[str] = None
    provider: Optional[str] = None


# 13-02/14-01: harte Decken gegen die Kostenfalle "slots x rounds unbegrenzt".
# Zusammen mit ``rounds`` (<= MAX_ROUNDS) begrenzt das die LLM-Calls je Request.
MAX_SLOTS = 12
MAX_ROUNDS = 6
# Mehr Teilnehmer als Runden ist Kostenrauschen: pro Runde spricht hoechstens
# einer, der Rest bezahlt nur Kontext.
MAX_AGENT_CALLS = 12
MAX_DEBATE_AGENTS = 8


class BoardroomRequest(BaseModel):
    task: str
    # Audit 23.11.2026: ohne Obergrenze waren unbegrenzt kostenpflichtige
    # LLM-Runden moeglich (pro Runde N Agenten + optionales MoA).
    rounds: int = Field(default=2, ge=1, le=MAX_ROUNDS)
    # D02/D14: Default muss in der tier-geprueften EXECUTIVE|LEAD-Menge liegen.
    # "orchestrator" ist in keiner Profilquelle registriert und darf nicht
    # lngueltig ein erfundenes Profil erzeugen.
    chairman_id: Optional[str] = "executive_decision_architect"
    # Deprecated: Body-Overrides sind NICHT autorisiert und werden ignoriert.
    chairman_provider: Optional[str] = None
    chairman_model: Optional[str] = None
    framework: str = "Steffi Kieffer Boardroom"
    # 14-01: Obergrenze im Modell -> 422 statt spaeterer Kostenlawine.
    slots: Optional[List[BoardroomSlotItem]] = Field(default=None, max_length=MAX_SLOTS)
    reasoning_level: Optional[str] = "profile"
    use_moa: bool = False
    moa_reference_models: Optional[List[dict]] = None
    moa_aggregator: Optional[dict] = None
    # B3: optionale Kanban-Task-ID — wenn gesetzt, wird der Cancel-Token als
    # Kind von 'task:<id>' (selbst Kind von 'boardroom') verdrahtet.
    task_id: Optional[str] = None
    desk: Optional[_desk.TradingDeskContext] = None

def load_boardroom_history():
    hist = _load_json(BOARDROOM_HISTORY_FILE, None)
    # R-14: keinerlei erfundene Starter-Debatten mehr. Der GET erzeugt weder
    # Fiktion noch hat er einen Schreib-Seiteneffekt. Ein noch vorhandenes,
    # altes Sample-Artefakt wird beim ersten echten Speichern ueberschrieben.
    if hist is None:
        return []
    if not isinstance(hist, list):
        return []
    return hist


def _boardroom_run_cancel_token(task_id: Optional[str] = None):
    """B3: Kind-Token für den Nicht-Streaming-Pfad.

    Der Token hängt am globalen Scope ``boardroom`` (Kill-Switch) und — falls
    eine Task-ID vorhanden ist — zusätzlich an ``task:<id>``. Damit erreichen
    beide Cancel-Wege dieselbe laufende Debatte.
    """
    from backend.cancellation import get_child_token, task_scope

    raw = str(task_id or "").strip()
    if raw.startswith("task:"):
        raw = raw[5:]
    if raw:
        parent = get_child_token("boardroom", task_scope(raw))
        return get_child_token(parent.scope, f"boardroom:{raw}")
    return get_child_token("boardroom", f"boardroom:{uuid.uuid4().hex[:12]}")


def _audit_boardroom(action: str, actor_id: str, payload: Dict[str, Any]) -> None:
    """K5: jede Historie-Änderung zusätzlich in die HMAC-Kette schreiben."""
    try:
        from backend.audit_log import chained_audit_log
        chained_audit_log.record_event("boardroom", action, actor_id or "system", payload)
    except Exception as exc:
        # Audit-Ausfall darf die Debatte nicht beschädigen, muss aber auffallen.
        logger.error("[Boardroom] Audit-Spiegelung fehlgeschlagen (%s): %s", action, exc)


def _report_boardroom_write_failure(
    kind: str, exc: Exception, actor_id: str, target: Dict[str, Any]
) -> None:
    """D07/MED: Schreibfehler nie verschlucken, nie `approved` ohne Beleg."""
    detail = f"{type(exc).__name__}: {exc}"
    logger.error("[Boardroom] %s-Schreibfehler: %s", kind, detail)
    _audit_boardroom(
        "artifact_write_failed" if kind in ("vault", "artifact") else "history_write_failed",
        actor_id or "boardroom-service",
        {"kind": kind, "error": detail, "task": str(target.get("task") or "")[:140]},
    )
    target["artifact_write_failed"], target["write_error"] = True, detail
    if str(target.get("decision_status") or "") == "approved":
        target["decision_status"] = "incomplete"


def _boardroom_vault_file(file_name: str) -> str:
    """M5/D03: Vault-Ziel ist IMMER <vault-root>/<tenant>/<datei>.

    Kein Root-Fallback: der Mandant kommt aus dem Ingress-Kontext; nur
    explizite Hintergrundpfade ohne Ingress nutzen den konfigurierten
    aktiven Mandanten.
    """
    from backend.tenant_context import (
        get_request_tenant_id,
        has_request_tenant_context,
        resolve_vault_dir,
        sanitize_tenant_id,
        tenant_context,
    )

    tenant = get_request_tenant_id()
    if not tenant and not has_request_tenant_context():
        tenant = sanitize_tenant_id(tenant_context.get_active_tenant_id())
    if not tenant or tenant == "system":
        raise RuntimeError("Kein Mandant für das Boardroom-Vault-Ziel verifizierbar.")
    root = str(OBSIDIAN_VAULT_DIR)
    os.makedirs(root, exist_ok=True)
    return os.path.join(resolve_vault_dir(tenant_id=tenant, root=root), os.path.basename(file_name))


async def _write_boardroom_vault_note(file_name: str, text: str) -> str:
    """Atomarer, gelockter Schreiber im Worker-Thread (kein fsync im Event-Loop)."""
    from archon.routers.vault import _atomic_write_text

    target = _boardroom_vault_file(file_name)
    await asyncio.to_thread(_atomic_write_text, target, text)
    return target


async def _archive_cancelled_boardroom(
    req: "BoardroomRequest", chairman_agent: Dict[str, Any], all_debate_agents: list,
    reason: str, scope: str, transcript: str, actor_id: str,
) -> Dict[str, Any]:
    """D07/HIGH: Abbruch genau einmal als `cancelled` archivieren."""
    hist_entry: Dict[str, Any] = {
        "id": f"deb_{int(time.time())}_{uuid.uuid4().hex[:6]}",
        "timestamp": datetime.datetime.now().isoformat(),
        "date_display": datetime.datetime.now().strftime("%d.%m.%Y · %H:%M Uhr"),
        "task": req.task,
        "framework": req.framework,
        "chairman": chairman_agent.get("name", "Moderator"),
        "use_moa": req.use_moa,
        "rounds": req.rounds,
        "status": "cancelled",
        "consensus_status": "CANCELLED",
        "consensus_verdict": "CANCELLED",
        "consensus": _consensus_audit_object({
            "consensus_verdict": "CANCELLED",
            "cancel_reason": reason,
        }),
        "storm_panel": None,
        "requires_human_gate": False,
        "decision_status": "cancelled",
        "slots_count": max(0, len(all_debate_agents) - 1),
        "slots": [
            {"name": a.get("name", ""), "role": a.get("role", ""), "model": a.get("model", "")}
            for a in all_debate_agents[1:]
        ],
        "transcript": transcript,
        "synthesis": "",
        "vault_file": "",
        "cancel_reason": reason,
        "cancel_scope": scope,
        "_actor_id": actor_id, **_desk.desk_history_fields(req, None),
    }
    try:
        await asyncio.to_thread(
            _persist_boardroom_result_sync, hist_entry,
            actor_id=actor_id,
            task=req.task, framework=req.framework,
            dispatch_workflow=False,
            consensus_status="CANCELLED",
            escalate=False,
            res={"status": "cancelled", "cancel_reason": reason},
        )
    except Exception as exc:
        _report_boardroom_write_failure("history", exc, actor_id, hist_entry)
    return hist_entry


def _boardroom_utc_now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z")


def save_boardroom_history_item(item: dict, actor_id: str = "system"):
    """K5: Historie ist revisionssicher gespiegelt, nicht mehr nur eine JSON-Datei.

    - Actor und Korrelations-ID kommen aus der verifizierten Session (siehe
      Call-Sites), nie aus dem JSON-Body.
    - UTC-Zeitstempel mit Offset (GoBD).
    - verdrängte Einträge (>100) werden vor dem Verwerfen in die Kette
      übernommen — keine stille Spurenlöschung mehr.
    """
    entry = dict(item)
    # Abwärtskompatibel: Actor kann im Dict liegen, damit bestehende
    # 1-Argument-Mocks/Call-Sites weiter funktionieren (kein neues Keyword).
    actor_id = str(entry.pop("_actor_id", "") or actor_id or "system")
    entry["actor_id"] = actor_id
    entry.setdefault("correlation_id", entry.get("id"))
    entry["timestamp"] = _boardroom_utc_now()
    hist = load_boardroom_history()
    hist.insert(0, entry)
    if len(hist) > 100:
        for old in hist[100:]:
            _audit_boardroom("decision_evicted", actor_id, {
                "id": old.get("id"), "timestamp": old.get("timestamp")})
        hist = hist[:100]
    # atomar statt "komplett neu schreiben" (D3): kein halber JSON-Stand.
    atomic_write_json(BOARDROOM_HISTORY_FILE, hist)
    _audit_boardroom("decision_saved", actor_id, {
        "id": entry.get("id"),
        "correlation_id": entry.get("correlation_id"),
        "task": str(entry.get("task", ""))[:500],
        "framework": entry.get("framework"),
        "timestamp": entry.get("timestamp"),
        "decision_status": entry.get("decision_status"),
        "consensus_verdict": entry.get("consensus_verdict"),
        # D14/M3: die Begründung gehoert in die signierte Kette, nicht nur
        # in die History-JSON-Datei.
        "consensus": entry.get("consensus") or _consensus_audit_object(entry),
        "storm_panel": entry.get("storm_panel"),
        "requires_human_gate": bool(entry.get("requires_human_gate")),
        "cancel_reason": entry.get("cancel_reason") or "",
        "cancel_scope": entry.get("cancel_scope") or "",
    })
    return hist


@router.post("/api/boardroom/cancel")
async def api_cancel_boardroom(request: Request):
    """Globaler Kill-Switch: bricht alle laufenden Boardroom-Debatten ab und
    setzt den Root-Scope zurueck, damit kuenftige Debatten nicht dauerhaft
    blockiert bleiben (d07)."""
    from archon.routers._rbac import require_admin_or_503
    require_admin_or_503(request)
    from backend.cancellation import cancel_and_reset_scope
    ok = cancel_and_reset_scope("boardroom", reason="global_kill_switch")
    return {"status": "success" if ok else "not_running", "cancelled": bool(ok)}


@router.get("/api/boardroom/history")
def api_get_boardroom_history():
    return load_boardroom_history()


@router.get("/api/boardroom/history/{item_id}")
def api_get_boardroom_history_item(item_id: str):
    hist = load_boardroom_history()
    for item in hist:
        if item.get("id") == item_id:
            return item
    raise HTTPException(status_code=404, detail="Debatte nicht gefunden")


@router.delete("/api/boardroom/history/{item_id}")
def api_delete_boardroom_history_item(request: Request, item_id: str):
    require_admin_or_503(request)
    from archon.routers._rbac import get_session_actor
    actor = get_session_actor(request, fallback="admin")
    hist = load_boardroom_history()
    found = False
    for h in hist:
        if h.get("id") != item_id:
            continue
        found = True
        # K5 / Zielkonflikt Z3: DSGVO-Recht auf Vergessen erfüllen, ohne die
        # GoBD-Kette zu beschädigen. Tombstone statt physischem Löschen.
        h["redacted"] = True
        h["redacted_at"] = _boardroom_utc_now()
        h["redacted_by"] = actor
        # storm_panel haelt rohe Seat-Texte (Levels) + Desk-Task — sonst ueberlebt der Ticker.
        for key in (
            "task", "transcript", "synthesis", "slots", "vault_file",
            "desk_ticket", "desk", "storm_panel",
        ):
            h.pop(key, None)
    if not found:
        raise HTTPException(status_code=404, detail="Debatte nicht gefunden")
    atomic_write_json(BOARDROOM_HISTORY_FILE, hist)
    _audit_boardroom("decision_redacted", actor, {"id": item_id})
    return {"status": "success", "redacted": True}


def _resolve_boardroom_lang(lang: Optional[str] = None, request: Request = cast(Request, None)) -> str:
    if isinstance(lang, str) and lang.strip():
        return "en" if lang.strip().lower().startswith("en") else "de"
    if request is not None:
        st_lang = getattr(getattr(request, "state", None), "lang", None)
        if isinstance(st_lang, str) and st_lang.strip():
            return "en" if st_lang.strip().lower().startswith("en") else "de"
        acc = (request.headers.get("accept-language") or "").strip().lower()
        if acc:
            first_tag = acc.split(",")[0].split(";")[0].strip()
            if first_tag.startswith("en"):
                return "en"
            if first_tag.startswith("de"):
                return "de"
    env_lang = (os.environ.get("ARCHON_LANGUAGE") or "").strip().lower()
    return "en" if env_lang.startswith("en") else "de"


@router.get("/api/boardroom/frameworks")
def api_get_boardroom_frameworks(lang: Optional[str] = None, request: Request = cast(Request, None)):
    resolved_lang = _resolve_boardroom_lang(lang=lang, request=request)
    if resolved_lang == "en":
        return core_dispatcher.CATEGORIZED_FRAMEWORKS_EN
    if "load_boardroom_frameworks" in _DEPS:
        return _DEPS["load_boardroom_frameworks"]()
    return core_dispatcher.CATEGORIZED_FRAMEWORKS


class BoardroomFrameworksBody(RootModel[Dict[str, Dict[str, Any]]]):
    """Body fuer POST /api/boardroom/frameworks: Kategorie -> Name -> Prompt/Objekt."""


@router.post("/api/boardroom/frameworks")
def api_save_boardroom_frameworks(request: Request, frameworks: BoardroomFrameworksBody = Body(...)):
    require_admin_or_503(request)  # RBAC: Admin-Sache
    frameworks = as_payload(frameworks)  # type: ignore[assignment]
    core_dispatcher.CATEGORIZED_FRAMEWORKS = frameworks  # type: ignore[assignment]
    _save_json(FRAMEWORKS_FILE, frameworks)
    return {"status": "success"}


@router.post("/api/boardroom/frameworks/reset")
def api_reset_boardroom_frameworks(request: Request):
    require_admin_or_503(request)  # RBAC: Admin-Sache
    try:
        os.remove(FRAMEWORKS_FILE)
    except OSError as exc:  # fehlende Datei ist Normalfall; Rest bleibt sichtbar
        logger.warning("Frameworks %s nicht entfernt (%s): %s", FRAMEWORKS_FILE, type(exc).__name__, exc)
    core_dispatcher.CATEGORIZED_FRAMEWORKS = _deepcopy(core_dispatcher.DEFAULT_CATEGORIZED_FRAMEWORKS)
    core_dispatcher.CATEGORIZED_FRAMEWORKS_EN = _deepcopy(core_dispatcher.DEFAULT_CATEGORIZED_FRAMEWORKS_EN)
    _save_json(FRAMEWORKS_FILE, core_dispatcher.CATEGORIZED_FRAMEWORKS)
    return {"status": "success"}


@router.post("/api/boardroom/parse-attachment")
async def api_boardroom_parse_attachment(file: UploadFile = File(...)):
    from archon.core.runtime import read_upload_capped

    filename = file.filename or "attachment"
    content = await read_upload_capped(
        file, max_bytes=25 * 1024 * 1024, status_code=413,
        detail="Anhang ueberschreitet das 25-MB-Limit.",
    )
    extracted_text = ""
    lower_name = filename.lower()
    if lower_name.endswith(".pdf"):
        try:
            import io

            import pypdf
            reader = pypdf.PdfReader(io.BytesIO(content))
            pages_text = []
            for i, page in enumerate(reader.pages[:25]):
                t = page.extract_text() or ""
                if t.strip():
                    pages_text.append(f"--- Seite {i+1} ---\n{t.strip()}")
            extracted_text = "\n\n".join(pages_text)
            if not extracted_text.strip():
                extracted_text = f"[Hinweis: Keine extrahierbare Textebene in PDF '{filename}' gefunden (z.B. gescanntes Dokument ohne OCR).]"
        except Exception as e:
            extracted_text = f"[Fehler beim Lesen der PDF-Datei '{filename}': {str(e)}]"
    else:
        try:
            extracted_text = content.decode("utf-8", errors="replace")
        except Exception as e:
            extracted_text = f"[Konnte Datei '{filename}' nicht als Text dekodieren: {str(e)}]"

    max_chars = 30000
    is_truncated = len(extracted_text) > max_chars
    final_text = extracted_text[:max_chars]
    if is_truncated:
        final_text += f"\n\n[... Inhalt nach {max_chars} Zeichen für Prompt-Budget gekürzt ...]"

    return {
        "filename": filename,
        "size": len(content),
        "text": final_text,
        "is_truncated": is_truncated
    }


# D14/MED (Re-Audit): eine textuelle Prompt-Directive allein verhindert nicht,
# dass ein nicht konformes Modell bei NO_CONSENSUS doch eine finale Entscheidung
# in Vault/History schreibt. Die folgenden Helfer pruefen das deterministisch.
_FINAL_DECISION_MARKERS = (
    "final actionable decision",
    "final decision",
    "finale entscheidung",
    "entscheidung getroffen",
    "### 3. final",
)


def _has_final_consensus(result: Dict[str, Any]) -> bool:
    """Nur ein explizites CONSENSUS_REACHED berechtigt zur finalen Synthese."""
    verdict = str(
        result.get("consensus_verdict") or result.get("consensus_status") or ""
    ).strip().upper()
    return verdict.startswith("CONSENSUS_REACHED")


def _conflict_analysis_synthesis(text: Any) -> str:
    """Entfernt Final-Decision-Abschnitte aus NO_CONSENSUS-Artefakten."""
    raw = str(text or "")
    kept: List[str] = []
    dropping = False
    for line in raw.splitlines():
        lowered = line.lower()
        if any(marker in lowered for marker in _FINAL_DECISION_MARKERS):
            dropping = True
            continue
        if dropping:
            # Eine neue Ueberschrift beendet den zu entfernenden Abschnitt.
            if re.match(r"^#{1,6}\s", line.strip()):
                dropping = False
            else:
                continue
        kept.append(line)
    cleaned = "\n".join(kept).strip()
    if not cleaned:
        return (
            "Keine finale Entscheidung — kein Konsens erreicht. "
            "Siehe Diskussionsprotokoll und HITL-Eskalation."
        )
    return cleaned


def _consensus_audit_object(res: Dict[str, Any]) -> Dict[str, Any]:
    """D14/M3: vollstaendige, revisionssichere Konsens-Begruendung.

    Die Felder stammen aus dem ``done``-Event des Boardroom-Dispatches. Felder,
    die der Dispatcher (noch) nicht mitliefert, werden explizit als ``None``
    bzw. aus der Rollen-SSOT abgeleitet — nie still erfunden.
    """
    verdict = str(
        res.get("consensus_verdict") or res.get("consensus_status") or "NO_CONSENSUS"
    ).upper()
    evidence: List[Dict[str, Any]] = []
    for item in (res.get("evidence") or []):
        if isinstance(item, dict):
            rec = {k: item.get(k) for k in ("agent_id", "marker", "tier", "weight") if k in item}
        elif isinstance(item, (list, tuple)):
            rec = {
                "agent_id": str(item[0]) if len(item) > 0 else "",
                "marker": str(item[1]) if len(item) > 1 else "",
            }
        elif hasattr(item, "_asdict"):
            rec = {k: v for k, v in dict(item._asdict()).items() if k in ("agent_id", "marker", "tier", "weight")}
        else:
            rec = {"agent_id": "", "marker": str(item)[:200]}
        rec.setdefault("agent_id", "")
        rec.setdefault("marker", "")
        if not rec.get("tier") and rec["agent_id"]:
            rec["tier"] = _verified_tier(str(rec["agent_id"])) or None
        evidence.append(rec)

    applied = str(res.get("applied_tie_break") or "")
    veto_by = res.get("veto_by")
    if not applied and verdict == "NO_CONSENSUS_BY_AUTHORITY":
        tier = str(res.get("veto_tier") or "")
        if not tier and veto_by:
            tier = _verified_tier(str(veto_by))
        applied = f"highest_tier:{tier}:no" if tier else "authority_no"

    try:
        from backend.consensus_gate import _DEFAULT_TIE_BREAK_RULE, _TIER_WEIGHTS

        rule = str(res.get("tie_break_rule") or _DEFAULT_TIE_BREAK_RULE)
        weights = dict(res.get("authority_weights") or _TIER_WEIGHTS)
    except Exception:
        rule = str(res.get("tie_break_rule") or "executive>lead>specialist>no_consensus")
        weights = dict(res.get("authority_weights") or {})

    return {
        "verdict": verdict,
        "consensus_reached": bool(res.get("consensus_reached")),
        "yes_votes": res.get("yes_votes"),
        "total_votes": res.get("total_votes"),
        "required_votes": res.get("required_votes"),
        "evidence": evidence,
        "applied_tie_break": applied or None,
        "tie_break_rule": rule,
        "authority_weights": weights,
        "severity": res.get("severity"),
        "veto_by": str(veto_by) if veto_by else None,
        "critique_error": bool(res.get("critique_error")),
    }


def _verified_tier(agent_id: str) -> str:
    """Tier aus der Rollen-SSOT, nie aus einem frei waehlbaren Body-Wert."""
    try:
        from backend.role_budget_engine import get_default_role_budget
        return str(get_default_role_budget(agent_id).get("tier") or "")
    except Exception as exc:
        logger.warning("[Boardroom] Tier-SSOT nicht verfuegbar (%s) — kein Tier-Gewicht.", exc)
        return ""


async def _run_no_consensus_storm_panel(
    res: Dict[str, Any],
    all_debate_agents: List[Dict[str, Any]],
    chairman_agent: Dict[str, Any],
) -> Dict[str, Any]:
    """D14/M2: STORM-Panel M94 im echten NO_CONSENSUS-Pfad konsumieren.

    Die Seats sind die registrierten Debatten-Teilnehmer, ihre Perspektiven
    stammen aus deren echten ``agent_response``-Events der gerade beendeten
    Debatte; der Judge ist der Chairman-Synthese-Dispatch. Damit entstehen
    keine erfundenen Meinungen und keine zusaetzlichen LLM-Kosten — das Panel
    verdichtet die bereits produzierten, multiperspektiven Ergebnisse und
    sein ``requires_human_gate`` wird von den Routern als HITL-Eskalation
    konsumiert (Produzent + Konsument + Effekt + Test).
    """
    from backend.lossless_session_dag import run_storm_panel

    by_agent: Dict[str, str] = {}
    for ev in (res.get("events") or []):
        if str(ev.get("type") or "") == "agent_response" and ev.get("agent_id"):
            by_agent[str(ev["agent_id"])] = str(ev.get("content") or "")
    chairman_id = str(chairman_agent.get("id") or "")
    seats = [
        str(a.get("id") or "")
        for a in (all_debate_agents or [])
        if a.get("id") and str(a["id"]) != chairman_id
    ]
    if not seats:
        seats = [f"seat-{i}" for i in range(1, 3)]
    judge_text = str(res.get("synthesis") or "")

    _boardroom_task = str(res.get("task") or "unknown")

    async def _seat_runner(seat: str, question: str) -> str:
        # Keine neue LLM-Anfrage: die Perspektive ist das reale Ergebnis des
        # Seats aus dieser Debatte (fallback: explizit leerer Beleg).
        # D11-M4: jede Kuerzung traegt Marker + Artefaktpfad.
        return mark_truncated(
            by_agent.get(seat, ""), 1500,
            artifact=f"boardroom.debate/{_boardroom_task}/agent/{seat}",
        )

    async def _judge_runner(question: str, perspectives: Dict[str, str]) -> str:
        return mark_truncated(
            judge_text, 1500,
            artifact=f"boardroom.debate/{_boardroom_task}/synthesis",
        )

    try:
        panel = await run_storm_panel(
            str(res.get("task") or "Boardroom-Konflikt"), seats,
            _seat_runner, _judge_runner,
        )
    except Exception as exc:
        # Fehler im Panel darf niemals eine finale Entscheidung erlauben.
        logger.error("[Boardroom] STORM-Panel fehlgeschlagen (fail-closed): %s", exc)
        panel = {
            "question": str(res.get("task") or ""),
            "perspectives": {},
            "synthesis": "",
            "requires_human_gate": True,
            "error": str(exc)[:500],
        }
    panel["human_gate_consumed"] = bool(panel.get("requires_human_gate"))
    panel["perspectives"] = {
        str(k): str(v)[:500] for k, v in (panel.get("perspectives") or {}).items()
    }
    panel["synthesis"] = mark_truncated(
        panel.get("synthesis"), 1500,
        artifact=f"boardroom.panel/{_boardroom_task}/synthesis",
    )
    return panel


def _prepare_boardroom_agents(req: BoardroomRequest):
    req = _desk.desk_prepare(req, _DEPS["load_roles"])
    roles = _DEPS["load_roles"]()
    # D14: case-normalisierte Map — Vergleich und Lookup nutzen exakt denselben
    # Key, damit "Lead" und "lead" nicht auseinanderfallen.
    roles_map = {str(r["id"]).strip().lower(): r for r in roles}
    try:
        hermes_profiles = _DEPS["api_get_hermes_profiles"]()
        for hp in hermes_profiles:
            pid = hp.get("id")
            if pid:
                roles_map[str(pid).strip().lower()] = {
                    "id": pid, "name": hp.get("name", pid),
                    "role": hp.get("role", "Expert"),
                    "prompt": hp.get("system_prompt") or hp.get("prompt") or "",
                    "model": hp.get("model") or "deepseek/deepseek-chat",
                    "provider": hp.get("provider") or "openrouter",
                    "reasoning_level": hp.get("reasoning_level") or "medium"
                }
    except Exception as exc:
        logger.debug("Hot-Profile nicht ladbar, nutze Defaults: %s", exc)

    override_reasoning = (req.reasoning_level or "profile").strip().lower()

    def _resolve_reasoning(prof_dict: dict) -> str:
        if override_reasoning and override_reasoning != "profile":
            return override_reasoning
        return prof_dict.get("reasoning_level") or "medium"

    # Chairman-Hoheit (D02/HIGH + D14/HIGH): NUR tier-gepruefte IDs, auch wenn
    # die ID in roles_map liegt — ein Specialist bekommt keine Synthese-Hoheit.
    # Der historische Default "orchestrator" wird auf die registrierte
    # EXECUTIVE-Rolle abgebildet (kein erfundenes Fallback-Profil).
    _CHAIRMAN_ALIASES = {"orchestrator": "executive_decision_architect"}
    requested_chairman = (req.chairman_id or "executive_decision_architect").strip().lower()
    chairman_id = _CHAIRMAN_ALIASES.get(requested_chairman, requested_chairman)
    try:
        from backend.role_budget_engine import EXECUTIVE_ROLE_IDS, LEAD_ROLE_IDS
        allowed_chairmen = {str(x).strip().lower() for x in (EXECUTIVE_ROLE_IDS | LEAD_ROLE_IDS)}
    except Exception as exc:
        logger.error("[Boardroom] Tier-SSOT nicht verfuegbar — Chairman abgelehnt: %s", exc)
        allowed_chairmen = set()
    if chairman_id not in allowed_chairmen:
        raise HTTPException(
            status_code=400,
            detail=f"Chairman-Rolle '{chairman_id}' ist nicht in EXECUTIVE|LEAD autorisiert.",
        )
    chairman_prof = roles_map.get(chairman_id)
    if not chairman_prof:
        raise HTTPException(
            status_code=400,
            detail=f"Chairman-Rolle '{chairman_id}' ist nicht als Profil registriert.",
        )
    # D02/D14: Provider/Model ausschliesslich aus dem tier-geprueften Profil —
    # Body-Overrides (req.chairman_model/-provider) werden bewusst ignoriert.
    chairman_agent = {
        "id": chairman_id,
        "name": chairman_prof.get("name", "Chairman"),
        "role": "Moderator & Chairman",
        "prompt": chairman_prof.get("prompt", ""),
        "model": str(chairman_prof.get("model") or "deepseek/deepseek-chat"),
        "provider": str(chairman_prof.get("provider") or "openrouter"),
        "reasoning_level": _resolve_reasoning(chairman_prof),
        "tier": _verified_tier(chairman_id),
        "active": True
    }

    # Participant Slots
    participant_agents: List[Dict[str, Any]] = []
    _seen_slots: Dict[str, int] = {}
    if req.slots and len(req.slots) > 0:
        for idx, s in enumerate(req.slots):
            p_id = str(s.profile_id or "senior_coder").strip().lower()
            r_name = s.role_name or f"Experte {idx+1}"
            # 13-02: dieselbe profile_id doppelt = derselbe Agent zweimal im
            # Prompt und doppelt bezahlt -> 400, keine stille Dublette.
            if p_id in _seen_slots:
                raise HTTPException(
                    status_code=400,
                    detail=f"Profil '{p_id}' ist doppelt besetzt (Slots "
                           f"{_seen_slots[p_id] + 1} und {idx + 1}) — je Debatte nur einmal.",
                )
            _seen_slots[p_id] = idx
            # D14/MED: unbekanntes Slot-Profil darf kein leeres Profil und damit
            # keine frei waehlbare Executive-ID mit Tier-Gewicht 3 erzeugen.
            prof = roles_map.get(p_id)
            if not prof:
                raise HTTPException(
                    status_code=400,
                    detail=f"Slot-Profil '{p_id}' ist nicht als registriertes Profil bekannt.",
                )
            chosen_model = (s.model_id or "").strip() or prof.get("model") or "deepseek/deepseek-chat"
            chosen_provider = (s.provider or "").strip() or prof.get("provider") or "openrouter"
            participant_agents.append({
                "id": p_id,
                "name": prof.get("name", p_id),
                "role": r_name,
                "prompt": prof.get("prompt", ""),
                "model": chosen_model,
                "provider": chosen_provider,
                "reasoning_level": _resolve_reasoning(prof),
                # Tier stammt aus der geprueften Rollen-SSOT, nicht aus dem Body.
                "tier": _verified_tier(p_id),
                "active": True
            })
    else:
        # Standard-Fallback aus Rollen
        for r in roles[1:4]:
            prof = roles_map.get(str(r["id"]).strip().lower(), r)
            participant_agents.append({
                "id": r["id"], "name": prof.get("name", r["name"]),
                "role": prof.get("role", r.get("name", "Experte")),
                "prompt": prof.get("prompt", r.get("prompt", "")),
                "model": prof.get("model") or "deepseek/deepseek-chat",
                "provider": prof.get("provider") or "openrouter",
                "reasoning_level": _resolve_reasoning(prof),
                "tier": _verified_tier(str(r["id"]).strip().lower()), "active": True
            })

    all_debate_agents = [chairman_agent] + participant_agents
    # 13-02/14-01: Decke auf dem PRODUKT — 12 Slots x 6 Runden waeren selbst mit
    # Feldgrenzen 72 Agenten-Calls. Fail-closed vor dem ersten LLM-Call.
    _calls = len(all_debate_agents) * max(1, int(req.rounds or 1))
    if len(all_debate_agents) > MAX_DEBATE_AGENTS or _calls > MAX_AGENT_CALLS:
        raise HTTPException(
            status_code=400,
            detail=f"Debatte zu gross: {len(all_debate_agents) - 1} Slots x {req.rounds} "
                   f"Runden = {_calls} Agenten-Calls (max. {MAX_DEBATE_AGENTS - 1} Slots, "
                   f"{MAX_AGENT_CALLS} Calls).",
        )
    return _desk.desk_finalize(req, chairman_agent, all_debate_agents)


def _escalate_boardroom_no_consensus(
    *,
    task_id: str,
    task: str,
    consensus_status: str,
    res: Dict[str, Any],
    actor_id: str,
) -> Optional[Dict[str, Any]]:
    """D02/D14: NO_CONSENSUS ist ein HITL-Fall, KEINE finale Entscheidung.

    Der bevorzugte Typ ``boardroom_no_consensus`` wird zuerst versucht. Ist er
    in ``_DECISION_TYPEN`` (archon/core/constants.py — fremdes Territorium)
    noch nicht registriert, fallbacken wir auf den registrierten HITL-Gate-Typ
    und behalten den Grund explizit im Payload. Es entsteht auf jeden Fall ein
    sichtbarer Eskalations-Task — kein stilles return {}.
    """
    extra = {
        "reason_code": "boardroom_no_consensus",
        "consensus_status": consensus_status,
        "consensus_verdict": str(res.get("consensus_verdict") or consensus_status),
        "veto_by": res.get("veto_by"),
        "critique": mark_truncated(
            res.get("critique"), 1500, artifact=f"boardroom.hitl/{task_id}/critique"
        ),
        "synthesis": mark_truncated(
            res.get("synthesis"), 1500, artifact=f"boardroom.hitl/{task_id}/synthesis"
        ),
        # D14/M2+M3: Panel-Ergebnis und Konsens-Begruendung sind Teil der
        # HITL-Eskalation (nachvollziehbar, nicht nur ein Freitext).
        "consensus": res.get("consensus") or _consensus_audit_object(res),
        "storm_panel": res.get("storm_panel"),
        "requires_human_gate": bool(res.get("requires_human_gate")),
    }
    kurzfassung = (
        f"Boardroom ohne Konsens ({consensus_status}). "
        f"Keine finale Entscheidung — manuelles Review erforderlich."
    )
    try:
        from archon.routers.decisions import create_decision
        dec = create_decision(
            "boardroom_no_consensus",
            titel=f"[HITL] Boardroom-No-Consensus: {task[:110]}",
            kurzfassung=kurzfassung,
            ref_id=str(task_id or ""),
            extra=extra,
            created_by=actor_id or "boardroom-service",
        )
        if not dec:
            dec = create_decision(
                "workflow_hitl_gate",
                titel=f"[HITL] Boardroom-No-Consensus: {task[:110]}",
                kurzfassung=kurzfassung,
                ref_id=str(task_id or ""),
                extra=extra,
                created_by=actor_id or "boardroom-service",
            )
        if dec:
            _audit_boardroom("no_consensus_escalated", actor_id, {
                "consensus_status": consensus_status,
                "decision_id": dec.get("task_id") or dec.get("id"),
                "reason_code": "boardroom_no_consensus",
                "consensus": extra.get("consensus"),
                "storm_panel": extra.get("storm_panel"),
                "requires_human_gate": bool(extra.get("requires_human_gate")),
            })
        else:
            logger.error("[Boardroom] HITL-Eskalation fehlgeschlagen (kein Decision-Task angelegt).")
        return dec
    except Exception as exc:
        logger.error("[Boardroom] HITL-Eskalation fehlgeschlagen: %s", exc)
        return None


def _create_boardroom_final_decision(
    *,
    task_id: str,
    task: str,
    res: Dict[str, Any],
    actor_id: str,
) -> str:
    """C17/D14: ein als ``approved`` archivierter Boardroom-Konsens MUSS eine
    echte Kanban-Decision mit nicht-leerer ID quittieren. Gibt es keine
    Quittung, stuft der Aufrufer auf ``pending`` zurueck (keine stille Freigabe).
    """
    try:
        from archon.routers.decisions import create_decision
        extra = {
            "reason_code": "boardroom_consensus",
            "consensus_status": str(res.get("consensus_verdict") or res.get("consensus_status") or "CONSENSUS"),
            "consensus": res.get("consensus") or _consensus_audit_object(res),
            "requires_human_gate": bool(res.get("requires_human_gate")),
        }
        dec = create_decision(
            "mission_freigabe",
            titel=f"[Boardroom] Konsens: {task[:110]}",
            kurzfassung=str(res.get("synthesis") or "")[:1500],
            ref_id=str(task_id or ""),
            extra=extra,
            created_by=actor_id or "boardroom-service",
        )
        if not isinstance(dec, dict):
            return ""
        return str(dec.get("task_id") or dec.get("id") or "")
    except Exception as exc:
        logger.error("[Boardroom] Finale Decision konnte nicht angelegt werden: %s", exc)
        return ""


def _persist_boardroom_result_sync(
    hist_entry: Dict[str, Any],
    *,
    actor_id: str,
    task: str,
    framework: str,
    dispatch_workflow: bool,
    workflow_summary: str = "",
    consensus_status: str = "NO_CONSENSUS",
    escalate: bool = False,
    res: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """D08/H-08-5: komplette Persistenzkette im Worker-Thread.

    ``save_boardroom_history_item`` liest die Historie, schreibt sie atomar
    (mkstemp + json.dump + flush + fsync + os.replace + Verzeichnis-fsync) und
    spiegelt den Eintrag in die HMAC-Auditkette. ``dispatch_workflow_event``
    oeffnet SQLite und enqueued Telemetrie. Beides lief vorher direkt im
    ``async`` Endpoint bzw. SSE-Generator und blockierte genau den SSE-Bus,
    ueber den diese Debatte gestreamt wurde.
    """
    # M5/D14: zuerst die echte Decision anlegen, damit die Quittung
    # (decision_id) im ARCHIVIERTEN Eintrag und nicht nur im Response steht.
    decision_id = ""
    if escalate:
        _esc = _escalate_boardroom_no_consensus(
            task_id=str(hist_entry.get("id") or ""),
            task=str(task or ""),
            consensus_status=str(consensus_status or "NO_CONSENSUS"),
            res=dict(res or {}),
            actor_id=str(actor_id or "boardroom-service"),
        )
        decision_id = str((_esc or {}).get("task_id") or "") if isinstance(_esc, dict) else ""
        hist_entry["decision_id"] = decision_id
    elif str(hist_entry.get("decision_status") or "") == "approved":
        # C17: der Konsenspfad legt ebenfalls eine echte Decision an — ein
        # "approved" traegt damit immer eine nicht-leere decision_id.
        decision_id = _create_boardroom_final_decision(
            task_id=str(hist_entry.get("id") or ""),
            task=str(task or ""),
            res=dict(res or {}),
            actor_id=str(actor_id or "boardroom-service"),
        )
        hist_entry["decision_id"] = decision_id
        if not decision_id:
            # Kriterium: approved ⇒ decision_id nicht leer, sonst Status pending.
            hist_entry["decision_status"] = "pending"
            dispatch_workflow = False
    else:
        hist_entry["decision_id"] = ""

    # D14/M3: kein Archiv-Eintrag ohne Konsens-Begruendung — auch wenn ein
    # Aufrufer ein hist_entry ohne `consensus` baut.
    if not isinstance(hist_entry.get("consensus"), dict):
        _fallback = dict(res or {})
        _fallback["consensus_verdict"] = (
            hist_entry.get("consensus_verdict") or hist_entry.get("consensus_status") or ""
        )
        hist_entry["consensus"] = _consensus_audit_object(_fallback)
    save_boardroom_history_item(hist_entry, actor_id=actor_id)
    result: Dict[str, Any] = {
        "history_id": str(hist_entry.get("id") or ""),
        "decision_id": decision_id,
    }

    if dispatch_workflow:
        try:
            from backend.workflow_scheduler import dispatch_workflow_event
            dispatch_workflow_event(
                source="boardroom",
                event_type="decision",
                title=str(task or "")[:140],
                summary=str(workflow_summary or "")[:600],
                payload={
                    "framework": framework,
                    "history_id": result["history_id"],
                    "decision_id": decision_id,
                },
                correlation_id=result["history_id"],
            )
            result["workflow_event"] = True
        except Exception as wf_err:
            logger.error("[Boardroom] Workflow-Event fehlgeschlagen: %s", wf_err)
            result["workflow_event"] = False

    result["escalation_id"] = decision_id
    return result


@router.post("/api/boardroom/run")
async def api_run_boardroom(req: BoardroomRequest, request: Request = None):  # type: ignore[assignment]
    if request is not None:
        require_admin_or_503(request)
    chairman_agent, all_debate_agents = _prepare_boardroom_agents(req)
    
    add_ticker("AI Boardroom", f"Debatte gestartet: '{req.task[:40]}...' ({req.framework}) mit {len(all_debate_agents)} Teilnehmern")
    
    # B3: derselbe Kind-Token wie im Stream-Pfad — der globale Kill-Switch
    # und (bei gesetzter task_id) cancel_scope("task:<id>") erreichen ihn.
    _task_id = str(getattr(req, "task_id", "") or "").strip()
    cancel_token = _boardroom_run_cancel_token(_task_id or None)
    cancel_scope_name = str(cancel_token.scope)
    try:
        res = await core_dispatcher.run_boardroom_debate(
            task=req.task,
            max_rounds=req.rounds,
            chairman_id=chairman_agent["id"],
            active_agents=all_debate_agents,
            framework=req.framework,
            use_moa=req.use_moa,
            moa_reference_models=req.moa_reference_models,
            moa_aggregator=req.moa_aggregator,
            cancel_token=cancel_token,
            task_id=_task_id or None,
        )
    finally:
        clear_scope(cancel_scope_name)


    # B3: ein Abbruch ist TERMINAL — kein Storm-Panel, keine HITL-Eskalation,
    # keine Erfolgs-Synthese. Genau ein cancelled-Archiv + Terminal-Audit-Event.
    if str(res.get("status") or "").strip().lower() in ("cancelled", "canceled", "aborted"):
        try:
            from archon.routers._rbac import get_session_actor
            cancel_actor = str(get_session_actor(request, fallback="boardroom-service"))
        except Exception:
            cancel_actor = "boardroom-service"
        reason = str(res.get("cancel_reason") or "boardroom_kill_switch")
        scope = str(res.get("cancel_scope") or cancel_scope_name)
        cancel_transcript = str(res.get("transcript") or "") or "\n\n".join(
            f"### {ev.get('agent_name') or ev.get('agent_id') or ''}: {ev.get('content', '')}"
            for ev in (res.get("events") or [])
            if str(ev.get("type")) == "agent_response"
        )
        archived = await _archive_cancelled_boardroom(
            req, chairman_agent, all_debate_agents,
            reason, scope, cancel_transcript, cancel_actor,
        )
        res["cancelled"] = True
        res["status"] = "cancelled"
        res["decision_status"] = "cancelled"
        res["cancel_reason"] = reason
        res["cancel_scope"] = scope
        res["history_id"] = str(archived.get("id") or "")
        _audit_boardroom("debate_cancelled", cancel_actor, {
            "history_id": res["history_id"],
            "task": str(req.task)[:500],
            "cancel_reason": reason,
            "cancel_scope": scope,
            "decision_status": "cancelled",
            "path": "non_streaming",
        })
        return res

    res.update(_desk.desk_run_fields(req, res))

    # D14/MED: Konsens deterministisch aus dem Verdict ableiten und die
    # Synthese vor jeder Archivierung bereinigen. Eine Prompt-Directive allein
    # haelt ein nicht konformes Modell nicht von einer Final Decision ab.
    _consensus_status = str(res.get("consensus_verdict") or res.get("consensus_status") or "").strip().upper()
    _has_consensus = _has_final_consensus(res)
    if not _has_consensus:
        res["synthesis"] = _conflict_analysis_synthesis(res.get("synthesis", ""))
        # D14/M2: M94-STORM-Panel ist im Produktivpfad verdrahtet. Seats sind
        # die echten Debattenbeiträge, der Judge die Chairman-Synthese. Das
        # Human-Gate des Panels wird unten als HITL-Eskalation konsumiert.
        res["storm_panel"] = await _run_no_consensus_storm_panel(
            res, all_debate_agents, chairman_agent
        )
        res["requires_human_gate"] = bool(res["storm_panel"].get("human_gate_consumed"))

    # Speichere finales Protokoll im Obsidian Vault
    ts_str = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    try:
        try:
            vault_file = f"boardroom_debatte_{ts_str}.md"
            md_content = f"# AI Boardroom Debatte: {req.task}\n\n"
            md_content += f"**Datum:** {datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')}\n"
            md_content += f"**Methodik-Framework:** {req.framework}\n"
            md_content += f"**Chairman:** {res.get('chairman', {}).get('name', 'Unbekannt')}\n"
            md_content += f"**Max Runden:** {req.rounds}\n\n"
            md_content += f"## Diskussionsprotokoll\n\n{res.get('transcript', '')}\n\n"
            _vault_heading = "## Finale Synthese" if _has_consensus else "## Konfliktanalyse / keine Entscheidung"
            md_content += f"{_vault_heading}\n\n{res.get('synthesis', '')}\n"
            # M5/D03: mandantengerechter Zielpfad + Temp/fsync/Lock/os.replace.
            await _write_boardroom_vault_note(vault_file, md_content)
            add_ticker("AI Boardroom", f"Protokoll im Vault gespeichert: {vault_file}")
        except Exception as e:
            _report_boardroom_write_failure("vault", e, "boardroom-service", res)

        # Speichere strukturierten Eintrag in boardroom_history
        try:
            _debate_status = str(res.get("status") or "").strip().lower()
            # D02/D14/BLOCKER: _consensus_status/_has_consensus wurden oben aus
            # dem Verdict berechnet. NO_CONSENSUS (inkl. Policy-Veto) darf nie
            # approved werden — auch nicht durch einen leeren Status.
            _is_final_decision = (
                _has_consensus
                and _debate_status not in ("cancelled", "canceled", "error", "aborted", "no_consensus")
                and not bool(res.get("cancelled"))
            )
            if _debate_status in ("cancelled", "canceled", "aborted"):
                # D02/HIGH: ein Abbruch ist ein eigener Terminalstatus und kein
                # „kein Konsens" — sonst ist er im Archiv nicht erkennbar.
                _decision_status = "cancelled"
            elif not _has_consensus:
                _decision_status = "no_consensus"
            elif _is_final_decision:
                _decision_status = "approved"
            else:
                _decision_status = _debate_status or "no_consensus"
            hist_entry = {
                "id": f"deb_{int(time.time())}_{uuid.uuid4().hex[:6]}",
                "timestamp": datetime.datetime.now().isoformat(),
                "date_display": datetime.datetime.now().strftime("%d.%m.%Y · %H:%M Uhr"),
                "task": req.task,
                "framework": req.framework,
                "chairman": chairman_agent.get("name", "Moderator"),
                "use_moa": req.use_moa,
                "rounds": req.rounds,
                "consensus_status": _consensus_status or "NO_CONSENSUS",
                "consensus_verdict": str(res.get("consensus_verdict") or _consensus_status or "NO_CONSENSUS"),
                # D14/M3: komplette Begründung (Evidence, Tier, Veto, Regel)
                # revisionssicher im Archiv UND in der HMAC-Kette.
                "consensus": _consensus_audit_object(res),
                "storm_panel": res.get("storm_panel") if not _has_consensus else None,
                "requires_human_gate": bool(res.get("requires_human_gate")),
                "decision_status": "incomplete" if res.get("artifact_write_failed") else _decision_status,
                "slots_count": max(0, len(all_debate_agents) - 1),
                "slots": [
                    {"name": a.get("name", ""), "role": a.get("role", ""), "model": a.get("model", "")}
                    for a in all_debate_agents[1:]
                ],
                "transcript": res.get("transcript", ""),
                "synthesis": res.get("synthesis", ""),
                "vault_file": "" if res.get("artifact_write_failed") else f"boardroom_debatte_{ts_str}.md",
                # D02/HIGH: ein Abbruch bleibt als solcher erkennbar — die
                # Begruendung gehoert in History UND Audit-Kette, nicht nur
                # in ein Metadatenfeld des Dispatch-Ergebnisses.
                "cancel_reason": str(res.get("cancel_reason") or ""),
                "cancel_scope": str(res.get("cancel_scope") or "") if _debate_status == "cancelled" else "",
                **_desk.desk_history_fields(req, res),
            }
            from archon.routers._rbac import get_session_actor
            hist_entry["_actor_id"] = get_session_actor(request, fallback="boardroom-service")
            # D08/H-08-5: Historie + HMAC-Audit + Workflow-Event + HITL-
            # Eskalation gebuendelt in einem Worker-Thread (ein SSE-Bus bleibt
            # responsiv, waehrend die JSON-Datei gefsynt wird).
            _persisted = await asyncio.to_thread(
                _persist_boardroom_result_sync, hist_entry,
                actor_id=str(hist_entry["_actor_id"]),
                task=req.task, framework=req.framework,
                dispatch_workflow=bool(_is_final_decision) and getattr(req, "desk", None) is None,
                workflow_summary=str(res.get("synthesis", "")),
                consensus_status=_consensus_status or "NO_CONSENSUS",
                escalate=not _is_final_decision,
                res=res,
            )
            res["history_id"] = _persisted["history_id"]
            res["decision_status"] = str(hist_entry.get("decision_status") or _decision_status)
            if not _is_final_decision:
                res["no_consensus_escalation_id"] = _persisted.get("escalation_id")
        except Exception as e:
            _report_boardroom_write_failure("history", e, "boardroom-service", res)
    except Exception as e:
        _report_boardroom_write_failure("vault", e, "boardroom-service", res)

    return res


@router.post("/api/boardroom/stream")
async def api_stream_boardroom(req: BoardroomRequest, request: Request):
    require_admin_or_503(request)
    chairman_agent, all_debate_agents = _prepare_boardroom_agents(req)
    add_ticker("AI Boardroom", f"Live-Debatte gestartet: '{req.task[:40]}...' ({req.framework}) mit {len(all_debate_agents)} Teilnehmern")

    # Cancel-Token: Kind von 'boardroom' (Global-Kill-Switch) und pro Debatte
    # eindeutig. Ein Disconnect bricht die laufende Debatte im Dispatch ab,
    # nicht nur den SSE-Consumer.
    cancel_token = get_child_token("boardroom", f"boardroom:{uuid.uuid4().hex[:12]}")

    async def sse_generator():
        running_transcript = ""
        synthesis_text = ""
        # D14/M2: echte Seat-Perspektiven aus dem Stream sammeln, damit das
        # NO_CONSENSUS-STORM-Panel nicht mit leeren Belegen arbeitet.
        running_perspectives: Dict[str, str] = {}
        cancelled_handled = False
        _desk_annotator = _desk.DeskStreamAnnotator(req, all_debate_agents)

        async def _archive_cancelled_once(reason: str, content: str) -> Dict[str, Any]:
            """Killswitch-Terminalpfad: genau ein Archiv-Eintrag + Frame."""
            nonlocal cancelled_handled
            cancelled_handled = True
            try:
                from archon.routers._rbac import get_session_actor
                cancel_actor = str(get_session_actor(request, fallback="boardroom-service"))
            except Exception:
                cancel_actor = "boardroom-service"
            # agent_response-Event koennen vor dem Abbruch eingegangen sein;
            # sie gehoeren als Beleg in das archivierte Protokoll.
            cancel_transcript = running_transcript or "\n\n".join(
                f"### {name}: {text}" for name, text in running_perspectives.items() if text
            )
            await _archive_cancelled_boardroom(
                req, chairman_agent, all_debate_agents,
                reason, cancel_token.scope, cancel_transcript, cancel_actor,
            )
            return {
                "type": "cancelled",
                "content": content,
                "cancel_reason": reason,
                "decision_status": "cancelled",
            }

        # KRITISCH (Audit 23.11.2026): clear_scope() muss auch bei
        # Client-Disconnect / Exception laufen, sonst bleibt der Token in der
        # Registry und der Killswitch wirkt auf verwaiste Scopes.
        try:
            async for ev in core_dispatcher.stream_boardroom_debate(
                task=req.task,
                max_rounds=req.rounds,
                chairman_id=chairman_agent["id"],
                active_agents=all_debate_agents,
                framework=req.framework,
                use_moa=req.use_moa,
                moa_reference_models=req.moa_reference_models,
                moa_aggregator=req.moa_aggregator,
                cancel_token=cancel_token,
            ):
                ev_type = str(ev.get("type") or "")
                _desk_annotator(ev, running_perspectives)
                if ev_type == "cancelled":
                    # D07/HIGH: Terminal-Event VOR cancel_token.check() an den
                    # Client liefern — der geworfene CancelledError verschluckt
                    # sonst genau dieses Event. Genau einmal archivieren.
                    cancel_reason = str(ev.get("cancel_reason") or cancel_token.reason or "")
                    cancel_event = await _archive_cancelled_once(
                        cancel_reason, str(ev.get("content") or "Debatte abgebrochen")
                    )
                    cancel_event["round"] = ev.get("round")
                    yield f"data: {json.dumps(cancel_event, ensure_ascii=False)}\n\n"
                    break
                if ev.get("type") == "agent_response" and ev.get("agent_id"):
                    running_perspectives[str(ev["agent_id"])] = str(ev.get("content") or "")
                cancel_token.check()
                if await request.is_disconnected():
                    print("[AI Boardroom] Client disconnected. Beende Debatten-Stream vorzeitig.")
                    cancel_token.cancel("client_disconnect")
                    break
                if ev.get("type") == "done":
                    running_transcript = ev.get("transcript", "")
                    _stream_verdict = str(
                        ev.get("consensus_verdict") or ev.get("consensus_status") or "NO_CONSENSUS"
                    ).upper()
                    synthesis_text = ev.get("synthesis", "")
                    # D14/MED: auch im Stream ist ein leerer/fehlgeschlagener
                    # Synthese-Text KEINE finale Entscheidung. Erst das
                    # konsistente Bündel aus Verdict + is_final_decision +
                    # nicht-leerem Text + nicht abgebrochenem Token darf
                    # decision_status="approved" und die Vault-Überschrift
                    # "Finale Synthese" erzeugen.
                    _stream_final = (
                        _stream_verdict.startswith("CONSENSUS_REACHED")
                        and bool(ev.get("is_final_decision"))
                        and bool(str(synthesis_text or "").strip())
                        and not cancel_token.cancelled
                        and not bool(ev.get("cancelled"))
                    )
                    if not _stream_final:
                        synthesis_text = _conflict_analysis_synthesis(synthesis_text)
                        ev["synthesis"] = synthesis_text
                        # D14/M2: auch im Stream konsumiert das NO_CONSENSUS-
                        # Panel sein Human-Gate (HITL-Eskalation statt Finale).
                        _panel = await _run_no_consensus_storm_panel(
                            {
                                "task": req.task,
                                "events": ev.get("events") or [
                                    {"type": "agent_response", "agent_id": k, "content": v}
                                    for k, v in running_perspectives.items()
                                ],
                                "synthesis": synthesis_text,
                                "consensus_verdict": _stream_verdict,
                            },
                            all_debate_agents, chairman_agent,
                        )
                        cancel_token.check()
                        ev["storm_panel"] = _panel
                        ev["requires_human_gate"] = bool(_panel.get("human_gate_consumed"))
                    ts_str = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
                    vault_file_name = f"boardroom_debatte_{ts_str}.md"
                    # Save to Obsidian Vault (mandantengerecht + atomar)
                    try:
                        md_content = f"# AI Boardroom Debatte: {req.task}\n\n"
                        md_content += f"**Datum:** {datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')}\n"
                        md_content += f"**Methodik-Framework:** {req.framework}\n"
                        md_content += f"**Chairman:** {chairman_agent.get('name', 'Unbekannt')}\n"
                        md_content += f"**Max Runden:** {req.rounds}\n\n"
                        md_content += f"## Diskussionsprotokoll\n\n{running_transcript}\n\n"
                        _vault_heading = (
                            "## Finale Synthese" if _stream_final else "## Konfliktanalyse / keine Entscheidung"
                        )
                        md_content += f"{_vault_heading}\n\n{synthesis_text}\n"
                        await _write_boardroom_vault_note(vault_file_name, md_content)
                        add_ticker("AI Boardroom", f"Protokoll im Vault gespeichert: {vault_file_name}")
                        ev["vault_file"] = vault_file_name
                    except Exception as e:
                        _report_boardroom_write_failure("vault", e, "boardroom-service", ev)

                    # Save structured debate entry to boardroom history
                    try:
                        # _stream_verdict/_stream_final bereits beim done-Event
                        # berechnet (siehe oben) — keine zweite, abweichende Lesart.
                        hist_entry = {
                            "id": f"deb_{int(time.time())}_{uuid.uuid4().hex[:6]}",
                            "timestamp": datetime.datetime.now().isoformat(),
                            "date_display": datetime.datetime.now().strftime("%d.%m.%Y · %H:%M Uhr"),
                            "task": req.task,
                            "framework": req.framework,
                            "chairman": chairman_agent.get("name", "Moderator"),
                            "use_moa": req.use_moa,
                            "rounds": req.rounds,
                            "consensus_status": _stream_verdict,
                            "consensus_verdict": _stream_verdict,
                            "consensus": _consensus_audit_object(ev),
                            "storm_panel": ev.get("storm_panel") if not _stream_final else None,
                            "requires_human_gate": bool(ev.get("requires_human_gate")),
                            "decision_status": (
                                "incomplete" if ev.get("artifact_write_failed") else
                                ("approved" if _stream_final else
                                 ("incomplete" if _stream_verdict.startswith("CONSENSUS_REACHED") else "no_consensus"))
                            ),
                            "slots_count": max(0, len(all_debate_agents) - 1),
                            "slots": [
                                {"name": a.get("name", ""), "role": a.get("role", ""), "model": a.get("model", "")}
                                for a in all_debate_agents[1:]
                            ],
                            "transcript": running_transcript,
                            "synthesis": synthesis_text,
                            "vault_file": vault_file_name,
                            "cancel_reason": str(cancel_token.reason or "") if cancel_token.cancelled else "",
                            "cancel_scope": cancel_token.scope if cancel_token.cancelled else "",
                            **_desk.desk_history_fields(req, ev),
                        }
                        from archon.routers._rbac import get_session_actor
                        hist_entry["_actor_id"] = get_session_actor(request, fallback="boardroom-service")
                        # D08/H-08-5: gleicher gebuendelter Worker wie im
                        # non-streaming Endpoint — der SSE-Heartbeat darf nicht
                        # auf den fsync der Historie-Datei warten.
                        _persisted = await asyncio.to_thread(
                            _persist_boardroom_result_sync, hist_entry,
                            actor_id=str(hist_entry["_actor_id"]),
                            task=req.task, framework=req.framework,
                            dispatch_workflow=False,
                            consensus_status=_stream_verdict,
                            escalate=not _stream_final,
                            res={"consensus_verdict": _stream_verdict,
                                 "veto_by": ev.get("veto_by"),
                                 "critique": ev.get("critique", ""),
                                 "synthesis": synthesis_text,
                                 "consensus": ev.get("consensus"),
                                 "storm_panel": ev.get("storm_panel"),
                                 "requires_human_gate": ev.get("requires_human_gate")},
                        )
                        ev["history_id"] = _persisted["history_id"]
                        if not _stream_final:
                            ev["no_consensus_escalation_id"] = _persisted.get("escalation_id")
                    except Exception as e:
                        logger.error("[Boardroom] History-Eintrag fehlgeschlagen: %s", e)

                payload = json.dumps(ev, ensure_ascii=False)
                yield f"data: {payload}\n\n"

            # Producer normal beendet, aber der Killswitch hat den Token
            # gesetzt (z. B. Client-Disconnect): trotzdem terminal archivieren.
            if cancel_token.cancelled and not cancelled_handled:
                _reason = str(cancel_token.reason or "stream_cancelled")
                _event = await _archive_cancelled_once(_reason, f"Debatte abgebrochen: {_reason}")
                yield f"data: {json.dumps(_event, ensure_ascii=False)}\n\n"
        except asyncio.CancelledError:
            # D07/HIGH: Der Consumer kann das CancelledError VOR dem
            # Producer-Event sehen (cancel_token.check()). Dann darf der
            # Abbruch weder stil verschwinden noch unarchiviert bleiben.
            if not cancel_token.cancelled or cancelled_handled:
                raise
            _reason = str(cancel_token.reason or "stream_cancelled")
            _event = await _archive_cancelled_once(_reason, f"Debatte abgebrochen: {_reason}")
            yield f"data: {json.dumps(_event, ensure_ascii=False)}\n\n"
        finally:
            cancel_token.cancel("stream_finished")
            clear_scope(cancel_token.scope)

    return StreamingResponse(
        sse_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    )
