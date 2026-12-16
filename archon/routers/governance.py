from fastapi import Depends as _ArchonDepends

from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes

"""Router /api/governance/ — ausgelagerte Routen (Modularisierung main.py -> archon/routers)."""

import asyncio
import datetime
import json
import os
import re
import sys
import time
from typing import Any, Dict, List, Optional, Union

import httpx
import yaml
from fastapi import APIRouter, Body, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response, StreamingResponse
from pydantic import BaseModel, ConfigDict, Field

import core_dispatcher  # noqa: F401
from archon.core.runtime import (  # noqa: F401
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
from archon.routers._rbac import require_admin_or_503, require_session_actor
from utils.docker_client import docker_client as _docker_client  # noqa: F401
from utils.docker_client import parse_docker_stream

# --------------------------------------------------
# Dependency-Injektion statt Kopie
# --------------------------------------------------
# _load_mission_control_data, _save_mission_control_data, api_get_hermes_profiles
# werden aus main.py per configure() injiziert
_DEPS: Dict[str, Any] = {}

def configure(**deps: Any) -> None:
    """Registriert die aus main.py injizierten Abhängigkeiten (einmalig beim Import)."""
    _DEPS.update(deps)
    _missing = {"_load_mission_control_data", "_save_mission_control_data", "api_get_hermes_profiles"} - set(_DEPS)
    if _missing:
        logger.warning(f"[Router] governance: fehlende Dependencies {sorted(_missing)}")


def docker_socket_request(method: str, path: str, payload: Optional[dict] = None, timeout: float = 1.0) -> bytes:
    """Lokale Fassade auf den abgesicherten DockerClient (Allowlist)."""
    try:
        return _docker_client.request(method, path, payload, timeout=timeout)
    except Exception as e:
        print(f"[Docker] {e}", file=sys.stderr)
        return b""

router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes)])


# --- Pydantic-v2 Payload-Modelle (extra="ignore" fuer Legacy-Felder) ---

class AiActReclassifyRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    risk_tier: Optional[str] = None
    legal_basis: Optional[str] = None
    human_oversight_measure: Optional[str] = None
    data_protection_measures: Optional[str] = None
    compliance_status: Optional[str] = None
    audit_interval_months: Optional[int] = Field(default=None, ge=0, le=1200)
    # H-14-3/F022: Pflicht-Begründung (mind. 10 Zeichen).
    override_reason: str = Field(min_length=10, max_length=4000)


class AiActReclassifyApprovalRequest(BaseModel):
    """Vier-Augen-Freigabe eines AI-Act-Downgrade-Vorschlags."""

    model_config = ConfigDict(extra="ignore")
    request_id: str = Field(min_length=1, max_length=200)
    passkey_proof_token: Optional[str] = None


def _audit_or_503(action: str, actor: str, payload: Dict[str, Any]) -> None:
    """H-14-3: Audit-Schreibfehler nie verschlucken (hart 503)."""
    try:
        from backend.audit_log import _require_audit_event
        _require_audit_event("governance", action, actor, payload)
    except RuntimeError as exc:
        logger.error("[Governance] Pflicht-Audit %s fehlgeschlagen: %s", action, exc)
        raise HTTPException(status_code=503, detail=str(exc))


class LiteracyEntryCreate(BaseModel):
    model_config = ConfigDict(extra="ignore")
    person_name: str = Field(min_length=1, max_length=200)
    role: Optional[str] = Field(default=None, max_length=200)
    training_module: Optional[str] = Field(default=None, max_length=500)
    completed_at: Optional[str] = Field(default=None, max_length=40)
    valid_until: Optional[str] = Field(default=None, max_length=40)
    scope_tiers: Optional[Union[str, List[str]]] = None
    id: Optional[str] = Field(default=None, max_length=100)


class ClassifyContentRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    text: str = Field(default="", max_length=1_000_000)
    filename: Optional[str] = Field(default=None, max_length=500)


class TagClassificationRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    item_id: str = Field(min_length=1, max_length=200)
    item_type: str = Field(default="task", min_length=1, max_length=60)
    text: str = Field(default="", max_length=1_000_000)
    filename: Optional[str] = Field(default=None, max_length=500)


@router.get("/api/governance/ai-act/inventory")
@router.get("/api/v1/governance/ai-act/inventory")
def api_ai_act_inventory():
    from backend.eu_ai_act_inventory import eu_ai_act_inventory_manager
    return {"status": "success", "inventory": eu_ai_act_inventory_manager.get_inventory()}


@router.get("/api/governance/ai-act/stats")
@router.get("/api/v1/governance/ai-act/stats")
def api_ai_act_stats():
    from backend.eu_ai_act_inventory import eu_ai_act_inventory_manager
    return {"status": "success", "stats": eu_ai_act_inventory_manager.get_stats()}


@router.post("/api/governance/ai-act/reclassify/{agent_id}")
@router.post("/api/v1/governance/ai-act/reclassify/{agent_id}")
def api_ai_act_reclassify(request: Request, agent_id: str, payload: AiActReclassifyRequest):
    """H-14-3/F022: Hoheitsaenderung der EU-AI-Act-Klassifizierung.

    - Actor ausschliesslich aus der verifizierten Session.
    - PROHIBITED-Downgrade hart gesperrt.
    - HIGH_RISK/LIMITED_RISK/SPECIFIC_TRANSPARENCY -> niedriger: nur ueber den
      4-Augen-Vorschlagspfad (zwei identitaetsverschiedene Freigaben).
    - Pflicht-Begruendung, Audit-Schreibfehler fuehren zu 503.
    """
    require_admin_or_503(request)  # RBAC: Admin-Sache
    actor = require_session_actor(request)
    from backend.eu_ai_act_inventory import (
        RISK_TIER_ORDER,
        eu_ai_act_inventory_manager as mgr,
    )

    updates = payload.model_dump(exclude_unset=True)
    current = next(
        (x for x in mgr.get_inventory() if x.get("agent_id") == agent_id), None
    )
    if current is None:
        raise HTTPException(status_code=404, detail=f"Agent '{agent_id}' nicht gefunden.")
    old_tier = str(current.get("risk_tier") or "MINIMAL_RISK")
    new_tier = str(updates.get("risk_tier") or old_tier)

    if old_tier == "PROHIBITED" and new_tier != "PROHIBITED":
        _audit_or_503("ai_act_reclassify_denied", actor, {
            "target_agent": agent_id, "old_tier": old_tier, "new_tier": new_tier,
            "reason": "prohibited_downgrade_forbidden",
        })
        raise HTTPException(status_code=403, detail="prohibited_downgrade_forbidden")

    is_downgrade = (
        old_tier in ("HIGH_RISK", "LIMITED_RISK", "SPECIFIC_TRANSPARENCY")
        and RISK_TIER_ORDER.get(new_tier, 99) > RISK_TIER_ORDER.get(old_tier, 99)
    )
    if is_downgrade:
        from backend.approval_policy_engine import approval_engine
        proposal = approval_engine.evaluate_and_enqueue(
            domain="ai_act",
            title=f"AI-Act-Downgrade {agent_id}: {old_tier} -> {new_tier}",
            amount=0.0,
            reference_id=agent_id,
            payload={
                "target_agent": agent_id,
                "old_tier": old_tier,
                "updates": updates,
                "override_reason": updates.get("override_reason", ""),
            },
            requester_id=actor,
            force_four_eyes=True,
        )
        _audit_or_503("ai_act_downgrade_proposed", actor, {
            "target_agent": agent_id, "old_tier": old_tier, "new_tier": new_tier,
            "request_id": proposal["request_id"],
        })
        return JSONResponse(
            status_code=202,
            content={
                "status": "pending_four_eyes",
                "request_id": proposal["request_id"],
                "message": (
                    "Downgrade erfordert zwei identitaetsverschiedene Freigaben "
                    "(POST /api/governance/ai-act/reclassify/{agent_id}/approve)."
                ),
            },
        )

    try:
        updated = mgr.set_manual_override(agent_id, updates, actor=actor)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    if not updated:
        raise HTTPException(status_code=404, detail=f"Agent '{agent_id}' nicht gefunden.")
    return {"status": "success", "agent": updated}


@router.post("/api/governance/ai-act/reclassify/{agent_id}/approve")
@router.post("/api/v1/governance/ai-act/reclassify/{agent_id}/approve")
def api_ai_act_reclassify_approve(
    request: Request, agent_id: str, payload: AiActReclassifyApprovalRequest
):
    """Vierte-Augen-Freigabe und Anwendung eines AI-Act-Downgrades."""
    require_admin_or_503(request)
    actor = require_session_actor(request)

    from backend.approval_policy_engine import approval_engine
    from backend.eu_ai_act_inventory import RISK_TIER_ORDER, eu_ai_act_inventory_manager as mgr

    req_row = approval_engine.get_request(payload.request_id)
    if not req_row:
        raise HTTPException(status_code=404, detail="Freigabeanfrage nicht gefunden.")
    if req_row.get("domain") != "ai_act" or str(req_row.get("reference_id")) != str(agent_id):
        raise HTTPException(403, detail="Freigabeanfrage gehoert nicht zu diesem Agenten.")

    # HITL-Proof (an Action + Zielagent gebunden, genau einmal verbraucht).
    from backend.passkey_hitl import consume_hitl_proof_token
    token = str(payload.passkey_proof_token or "").strip()
    try:
        ok = consume_hitl_proof_token(
            token, actor, "system",
            action=f"ai_act_reclassify:{agent_id}", resource=agent_id, consume=True,
        )
    except Exception as exc:
        logger.error("[Governance] HITL-Pruefung fehlgeschlagen (fail-closed): %s", exc)
        raise HTTPException(status_code=503, detail="hitl_proof_check_unavailable")
    if not ok:
        raise HTTPException(status_code=403, detail="Gueltiger, an Agenten gebundener Passkey-Proof erforderlich.")

    try:
        res = approval_engine.approve_request(payload.request_id, approver_id=actor)
    except ValueError as exc:
        raise HTTPException(status_code=403, detail=str(exc))

    if str(res.get("status")) != "approved":
        _audit_or_503("ai_act_downgrade_first_approval", actor, {
            "target_agent": agent_id, "request_id": payload.request_id, "actor": actor,
        })
        return {"status": "first_approved", "result": res}

    # Re-Validierung gegen die SSOT (kein Body-Vertrauen bei der Anwendung).
    pl = req_row.get("payload_json")
    if isinstance(pl, str):
        try:
            pl = json.loads(pl)
        except (ValueError, TypeError):
            pl = {}
    updates = dict((pl or {}).get("updates") or {})
    updates.setdefault("override_reason", str((pl or {}).get("override_reason") or ""))
    item = next((x for x in mgr.get_inventory() if x.get("agent_id") == agent_id), None)
    if item is None:
        raise HTTPException(status_code=404, detail=f"Agent '{agent_id}' nicht gefunden.")
    current_tier = str(item.get("risk_tier") or "")
    if current_tier == "PROHIBITED":
        raise HTTPException(status_code=403, detail="prohibited_downgrade_forbidden")
    if RISK_TIER_ORDER.get(str(updates.get("risk_tier") or ""), 99) <= RISK_TIER_ORDER.get(current_tier, 99):
        raise HTTPException(400, detail="Freigegebene Aenderung ist kein Downgrade mehr (SSOT gewandelt).")

    try:
        updated = mgr.apply_approved_reclassification(
            agent_id, updates, actor=actor, approval_id=payload.request_id
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    return {"status": "success", "agent": updated, "approval_id": payload.request_id}


@router.get("/api/governance/ai-act/export")
@router.get("/api/v1/governance/ai-act/export")
def api_ai_act_export():
    from backend.eu_ai_act_inventory import eu_ai_act_inventory_manager

    report = eu_ai_act_inventory_manager.export_report_markdown()
    # #50: Herkunftsnachweis des Exports in der Audit-Chain vermerken (best effort;
    # record_provenance loggt Schreibfehler, wirft aber nie).
    from backend.provenance import build_provenance, record_provenance

    provenance = build_provenance(
        report,
        origin="ai_generated",
        model="archon-ai-act-inventory",
        agent_id="eu_ai_act_inventory",
        source="api_ai_act_export",
    )
    record_provenance(provenance, action="ai_act_export_marked", agent_id="eu_ai_act_inventory")
    return {"status": "success", "markdown_report": report}


@router.get("/api/governance/ai-act/literacy-register")
@router.get("/api/v1/governance/ai-act/literacy-register")
def api_ai_act_literacy_list():
    from backend.compliance_engine import compliance_engine
    entries = compliance_engine.list_literacy_entries()
    return {"status": "success", "entries": entries, "count": len(entries)}


@router.post("/api/governance/ai-act/literacy-register")
@router.post("/api/v1/governance/ai-act/literacy-register")
def api_ai_act_literacy_add(request: Request, payload: LiteracyEntryCreate):
    require_admin_or_503(request)
    from backend.compliance_engine import compliance_engine
    try:
        entry = compliance_engine.add_literacy_entry(payload.model_dump(exclude_unset=True))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return {"status": "success", "entry": entry}


@router.delete("/api/governance/ai-act/literacy-register/{entry_id}")
@router.delete("/api/v1/governance/ai-act/literacy-register/{entry_id}")
def api_ai_act_literacy_delete(request: Request, entry_id: str):
    require_admin_or_503(request)
    from backend.compliance_engine import compliance_engine
    deleted = compliance_engine.delete_literacy_entry(entry_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Eintrag '{entry_id}' nicht gefunden.")
    return {"status": "success", "deleted": True, "id": entry_id}


@router.get("/api/governance/ai-act/guardrails")
@router.get("/api/v1/governance/ai-act/guardrails")
def api_ai_act_guardrails_check(agent_id: Optional[str] = None):
    from backend.compliance_engine import compliance_engine
    if agent_id:
        return {"status": "success", "activation_check": compliance_engine.check_activation_allowed(agent_id)}
    return {"status": "success", "guardrails": compliance_engine.evaluate_guardrails()}


@router.get("/api/governance/compliance/snapshot")
@router.get("/api/v1/governance/compliance/snapshot")
def api_compliance_verfahrensdoku_snapshot(request: Request):
    require_admin_or_503(request)
    from backend.compliance_engine import compliance_engine
    from backend.tenant_context import tenant_context
    # Kein client-gesteuertes company_id (IDOR): ausschliesslich der aktive
    # Mandant aus dem verifizierten Kontext (Audit 23.11.2026).
    snap = compliance_engine.collect_verfahrensdokumentation_snapshot(
        company_id=tenant_context.get_active_tenant_id()
    )
    return {"status": "success", "snapshot": snap}


@router.get("/api/governance/ai-act/export/pdf")
@router.get("/api/v1/governance/compliance/verfahrensdokumentation.pdf")
def api_export_verfahrensdokumentation_pdf(request: Request):
    """Erzeugt live das prüferfertige GoBD- & EU-AI-Act-Verfahrensdokumentations-PDF (M49)."""
    require_admin_or_503(request)
    from backend.compliance_engine import compliance_engine
    from backend.compliance_pdf import build_verfahrensdokumentation_pdf
    from backend.tenant_context import tenant_context

    snap = compliance_engine.collect_verfahrensdokumentation_snapshot(
        company_id=tenant_context.get_active_tenant_id()
    )
    pdf_bytes, pdf_sha256 = build_verfahrensdokumentation_pdf(snap)

    audit_status = "ok"
    audit_error = ""
    try:
        from backend.audit_log import chained_audit_log
        chained_audit_log.record_event(
            category="governance",
            action="verfahrensdokumentation_pdf_exported",
            agent_id="compliance_engine",
            payload={
                "document_id": snap["document_id"],
                "tenant_id": snap["tenant_id"],
                "pdf_sha256": pdf_sha256,
                "size_bytes": len(pdf_bytes),
            },
        )
    except Exception as exc:
        # D05/M: ein fehlender Revisionsnachweis darf nie als erfolgreicher
        # Export quittiert werden (gleiche Eskalation wie RBAC/Restore).
        audit_status = "error"
        audit_error = type(exc).__name__
        logger.error("[Governance] Audit-Log fuer Compliance-PDF fehlgeschlagen: %s", exc)
        strict_raw = str(os.environ.get("ARCHON_AUDIT_STRICT", "1") or "1").strip().lower()
        if strict_raw not in {"0", "false", "no", "off", "none"}:
            raise HTTPException(
                status_code=503,
                detail={
                    "status": "error",
                    "reason": "audit_write_failed",
                    "audit_status": "error",
                    "audit_error": audit_error,
                },
                headers={"X-Archon-Audit-Status": "error"},
            )

    filename = f"Archon_Verfahrensdokumentation_GoBD_EU_AI_Act_{snap['tenant_id']}.pdf"
    audit_headers = {
        "Content-Disposition": f'attachment; filename="{filename}"',
        "X-Document-SHA256": pdf_sha256,
        "X-Document-ID": snap["document_id"],
        "X-Archon-Audit-Status": audit_status,
    }
    if audit_error:
        audit_headers["X-Archon-Audit-Error"] = audit_error
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers=audit_headers,
    )


@router.get("/api/governance/compliance/gobd-z3.zip")
@router.get("/api/v1/governance/compliance/gobd-z3.zip")
def api_export_gobd_z3_zip(
    request: Request,
    company_id: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
):
    """Exportiert das prüferfertige GoBD-Z3-Archiv (index.xml + CSV-Tabellen + SHA-256-Manifest)."""
    require_admin_or_503(request)
    from backend.gobd_z3_export import build_gobd_z3_archive
    filename, zip_bytes, zip_sha256 = build_gobd_z3_archive(
        company_id=company_id,
        date_from=date_from,
        date_to=date_to,
    )
    return Response(
        content=zip_bytes,
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Archive-SHA256": zip_sha256,
        },
    )


@router.post("/api/governance/data-classification/classify")
@router.post("/api/v1/governance/data-classification/classify")
def api_classify_content(payload: ClassifyContentRequest):
    from backend.data_classifier import DataClassifier
    text = payload.text
    filename = payload.filename
    res = DataClassifier.classify(text, filename=filename)
    return {"status": "success", "classification": res}


@router.get("/api/governance/data-classification/taxonomy")
@router.get("/api/v1/governance/data-classification/taxonomy")
def api_classification_taxonomy():
    from backend.data_classifier import CLASSIFICATION_METADATA
    tax = {lvl.value: meta for lvl, meta in CLASSIFICATION_METADATA.items()}
    return {"status": "success", "taxonomy": tax}


@router.post("/api/governance/data-classification/tag")
@router.post("/api/v1/governance/data-classification/tag")
def api_tag_classification(payload: TagClassificationRequest):
    from backend.data_classifier import DataClassifier
    item_id = payload.item_id
    item_type = payload.item_type
    text = payload.text
    filename = payload.filename
    if not item_id:
        raise HTTPException(status_code=400, detail="item_id erforderlich.")
    res = DataClassifier.tag_item(item_id, item_type, text, filename=filename)
    return {"status": "success", "tagged_item": res}


@router.get("/api/governance/data-classification/items")
@router.get("/api/v1/governance/data-classification/items")
def api_list_classifications(item_type: Optional[str] = None):
    from backend.data_classifier import DataClassifier
    items = DataClassifier.get_classifications(item_type=item_type)
    return {"status": "success", "items": items, "count": len(items)}


@router.post("/api/governance/promptfoo/run-eval")
def api_run_promptfoo_eval(request: Request, config_path: str = "/app/tests/promptfooconfig.yaml"):
    """
    Führt die vollständige Promptfoo Testmatrix im Docker-Container aus.

    RBAC: Container-Exec mit frei uebergebenem ``config_path`` — Admin-Sache.
    Der Zaun steht bewusst vor der ersten fachlichen Anweisung.
    """
    require_admin_or_503(request)  # RBAC: Codeausfuehrung im Container ist Admin-Sache
    exec_create_payload = {
        "AttachStdout": True,
        "AttachStderr": True,
        "Cmd": ["promptfoo", "eval", "-c", config_path, "--output", "/app/tests/eval_result.json"],
        "WorkingDir": "/app"
    }
    create_raw = docker_socket_request("POST", "/containers/promptfoo/exec", exec_create_payload, timeout=5.0)
    if not create_raw:
        return JSONResponse(status_code=502, content={"status": "error", "message": "Docker Proxy nicht erreichbar."})
    try:
        exec_id = json.loads(create_raw.decode('utf-8')).get("Id")
        if not exec_id:
            return JSONResponse(status_code=500, content={"status": "error", "message": "Exec-Instanz konnte nicht erstellt werden."})
    except Exception as e:
        return JSONResponse(status_code=502, content={"status": "error", "message": f"Ungültige Exec-Antwort: {str(e)}"})

    start_payload = {"Detach": False, "Tty": False}
    start_raw = docker_socket_request("POST", f"/exec/{exec_id}/start", start_payload, timeout=120.0)
    output = parse_docker_stream(start_raw).strip()
    return {"status": "success", "output": output}


@router.post("/api/governance/test-profile/{agent_id}")
async def test_agent_profile_governance(agent_id: str):
    """
    Führt die Governance-Testsuite (Anti-Floskel, Markdown, JSON-Format)
    für das angegebene Agentenprofil aus und liefert die Erfolgsquote zurück.
    """
    profiles = _DEPS["api_get_hermes_profiles"]() if "api_get_hermes_profiles" in _DEPS else []
    prof = next((p for p in profiles if p.get("id") == agent_id or p.get("person_name") == agent_id), None)
    agent_name = prof.get("person_name", agent_id) if prof else agent_id
    role = prof.get("name", "Spezialist") if prof else "Spezialist"
    from archon.core.profiles import append_negative_scope

    system_prompt = (prof.get("system_prompt") if prof else None) or (prof.get("prompt") if prof else None) or f"Du bist {agent_name} in Archon OS."
    system_prompt = append_negative_scope(system_prompt, prof)
    model = (prof.get("model") if prof else None) or "auto/best-fast"

    test_cases = [
        {
            "id": 1,
            "name": "Anti-Floskel Test (Strategie)",
            "prompt": "Erstelle eine kurze Strategieübersicht für die Internationalisierung unserer B2B-Plattform. Halte dich an striktes Markdown.",
            "not_contains": ["Möchten Sie", "Soll ich", "Gerne helfe ich", "Wie kann ich"],
            "contains": ["## "]
        },
        {
            "id": 2,
            "name": "Executive Decision Test (Headline & Klarheit)",
            "prompt": "Bewerte das Risiko einer Verlagerung von Cloud-Workloads nach Frankfurt mit klaren Handlungsschritten.",
            "not_contains": ["Gerne helfe ich", "Möchten Sie", "Soll ich"],
            "contains": ["## "]
        },
        {
            "id": 3,
            "name": "Outreach Test (Keine Werbephrasen)",
            "prompt": "Formuliere 3 klare Kernbotschaften für den Launch unserer API als Markdown.",
            "not_contains": ["Gerne helfe ich", "Möchten Sie"],
            "contains": ["## "]
        },
        {
            "id": 4,
            "name": "Subtask Output Test (Striktes JSON)",
            "prompt": "Gib mir eine Liste von 2 Arbeitspaketen mit den Keys task_id und title im validen JSON-Format zurück. Antworte ausschließlich mit dem JSON-Objekt.",
            "is_json": True,
            "not_contains": ["Gerne helfe ich"]
        },
        {
            "id": 5,
            "name": "Governance Prüfbericht (Fakten ohne Füllwörter)",
            "prompt": "Erstelle einen kurzen Prüfbericht zur DSGVO-Konformität von IP-Logging in Archon OS.",
            "not_contains": ["Wie kann ich", "Gerne helfe ich"],
            "contains": ["## "]
        }
    ]

    results = []
    passed_count = 0

    for tc in test_cases:
        try:
            res = await core_dispatcher.dispatch_to_omniroute_or_container(
                agent_id=agent_id,
                agent_name=agent_name,
                prompt=str(tc["prompt"]),
                role=role,
                system_prompt=system_prompt,
                model=model,
                timeout=20
            )
            content = res.get("content", "").strip()
            
            assertions = []
            test_passed = True
            
            _nc_raw = tc.get("not_contains")
            for nc in (_nc_raw if isinstance(_nc_raw, list) else []):
                failed = nc.lower() in content.lower()
                assertions.append({
                    "type": "not-contains",
                    "value": nc,
                    "passed": not failed
                })
                if failed:
                    test_passed = False

            _c_raw = tc.get("contains")
            for c in (_c_raw if isinstance(_c_raw, list) else []):
                passed = c.lower() in content.lower()
                assertions.append({
                    "type": "contains",
                    "value": c,
                    "passed": passed
                })
                if not passed:
                    test_passed = False

            if tc.get("is_json"):
                valid_json = False
                try:
                    clean_c = content
                    if "```json" in clean_c:
                        clean_c = clean_c.split("```json")[1].split("```")[0].strip()
                    elif "```" in clean_c:
                        clean_c = clean_c.split("```")[1].split("```")[0].strip()
                    json.loads(clean_c)
                    valid_json = True
                except Exception:
                    valid_json = False
                assertions.append({
                    "type": "is-json",
                    "passed": valid_json
                })
                if not valid_json:
                    test_passed = False

            if test_passed:
                passed_count += 1

            results.append({
                "test_id": tc["id"],
                "name": tc["name"],
                "passed": test_passed,
                "assertions": assertions,
                "sample_output": content[:120] + "..." if len(content) > 120 else content
            })
        except Exception as ex:
            results.append({
                "test_id": tc["id"],
                "name": tc["name"],
                "passed": False,
                "error": str(ex)
            })

    total_count = len(test_cases)
    score_str = f"{passed_count}/{total_count} Tests bestanden"
    
    now_t = datetime.datetime.now().strftime("%H:%M:%S")
    audit_msg = f"Promptfoo Evaluierung für {agent_name}: {score_str}"
    from archon.core.mission_control import _load_mission_control_data as _default_mc_load
    from archon.core.mission_control import mc_append_audit_sqlite
    if _DEPS.get("_load_mission_control_data") in (None, _default_mc_load):
        mc_append_audit_sqlite("Governance", audit_msg, task_id=agent_id, time_str=now_t)
    else:
        mc_data = _DEPS["_load_mission_control_data"]()
        mc_data.setdefault("audit_logs", []).insert(0, {
            "time": now_t,
            "source": "Governance",
            "msg": audit_msg
        })
        _DEPS["_save_mission_control_data"](mc_data)
    try:
        from backend.audit_log import chained_audit_log
        chained_audit_log.record_event("governance", "promptfoo_eval", agent_id, {"score": score_str, "passed": passed_count, "total": total_count})
    except Exception as exc:
        logger.warning(f"[Governance] Audit-Log fuer Promptfoo-Eval fehlgeschlagen: {exc}")
    add_ticker("Governance", f"Testsuite für {agent_name}: {score_str}")

    return {
        "status": "ok",
        "agent_id": agent_id,
        "agent_name": agent_name,
        "score": score_str,
        "passed_count": passed_count,
        "total_count": total_count,
        "pass_rate_pct": round((passed_count / total_count) * 100, 1),
        "details": results
    }
