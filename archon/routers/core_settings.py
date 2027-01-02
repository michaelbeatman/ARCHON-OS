"""Router fuer Core Settings, Ticker, Agents & Roles."""
from __future__ import annotations

import asyncio
import logging
from typing import Dict, List, Optional

from fastapi import APIRouter, Body, HTTPException, Request
from fastapi import Depends as _ArchonDepends
from pydantic import Field, model_validator

from archon.core.paths import SETTINGS_FILE
from archon.core.profiles import materialize_role_avatars
from archon.core.runtime import (
    WORKSPACE_DIR,
    _load_json,
    _save_json,
    ticker_entries,
)
from archon.routers._profile_lock import locked_ids
from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes
from archon.routers._validated_body import (
    StrictSettingsBody,
    TypedBody,
    as_payload,
)
from backend.platform_paths import OBSIDIAN_VAULT

logger = logging.getLogger("archon.routers.core_settings")

router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes)], tags=["core_settings"])


class JevTestBody(TypedBody):
    base_url: Optional[str] = Field(default=None, max_length=2048)
    api_key: Optional[str] = Field(default=None, max_length=512)


class TopLevelSettingsBody(StrictSettingsBody):
    """D09/M11: StrictSettingsBody mit kompatibler Legacy-Eingabe.

    Bestehende Clients schicken die Settings zuoberst im JSON-Objekt. Der
    Vor-Validator fasst diese Form in das kanonische ``settings``-Feld;
    ``extra="forbid"`` bleibt dabei aktiv und weist fremde Steuerungsfelder
    ausserhalb von ``settings`` mit 422 zurueck.
    """

    @model_validator(mode="before")
    @classmethod
    def _wrap_legacy_settings(cls, value):
        if isinstance(value, dict) and "settings" not in value:
            return {"settings": value}
        return value


def _require_admin(request: Request):
    # Zentraler Rollenzaun: eine Pruefung, ein Injectionspunkt, fail-closed.
    from archon.routers._rbac import require_admin_or_503

    require_admin_or_503(request)


@router.get("/api/settings")
async def get_settings(request: Request):
    if "x-hermes-session-token" in request.headers or "x-hermes-csrf-token" in request.headers:
        _require_admin(request)
        from archon.core.provider_registry import get_provider
        app_main = get_provider("app_main")
        return await app_main.forward_to_hermes(request)

    s = _load_json(SETTINGS_FILE, {})
    gw_url = s.get("gateway_url") if isinstance(s, dict) else None
    if not gw_url:
        gw_url = "http://localhost:20128/v1"
    jev_cfg = s.get("jev", {}) if isinstance(s, dict) else {}
    mem_cfg = s.get("memory", {
        "enabled": True,
        "auto_learn": True,
        "apply_lessons": True,
        "max_injected_lessons": 3,
        "half_life_days": 14,
        "auto_evict": False,
        "eviction_threshold": 0.1,
        "vault_path": OBSIDIAN_VAULT,
        "daily_consolidation": True,
        "hours_back": 24,
    }) if isinstance(s, dict) else {}
    email_guard_cfg = s.get("email_guard", {
        "enabled": True,
        "protect_email": True,
        "protect_telegram": True,
        "protect_crm": True,
        "sensitivity": "moderate",
        "use_llm": False,
        "model": "omniroute/free-forever",
    }) if isinstance(s, dict) else {}
    validate_cfg = s.get("validate", {
        "enabled": True,
        "min_score": 7,
        "on_failure": "warn",
        "check_hallucinations": True,
        "check_cutoff": True,
        "use_llm": False,
        "judge_model": "omniroute/free-forever",
    }) if isinstance(s, dict) else {}
    return {
        "gateway_url": gw_url,
        "workspace_dir": WORKSPACE_DIR,
        "jev": jev_cfg,
        "memory": mem_cfg,
        "email_guard": email_guard_cfg,
        "validate": validate_cfg,
    }


@router.post("/api/settings")
async def api_save_settings(request: Request, settings: TopLevelSettingsBody = Body(...)):
    _require_admin(request)
    settings_data = as_payload(settings).get("settings", {})
    if "x-hermes-session-token" in request.headers or "x-hermes-csrf-token" in request.headers:
        from archon.core.provider_registry import get_provider
        app_main = get_provider("app_main")
        return await app_main.forward_to_hermes(request)

    current = _load_json(SETTINGS_FILE, {})
    if isinstance(current, dict) and isinstance(settings_data, dict):
        current.update(settings_data)
        _save_json(SETTINGS_FILE, current)
    elif settings_data is not None:
        _save_json(SETTINGS_FILE, settings_data)
    try:
        from backend.audit_log import chained_audit_log
        keys_changed = list(settings_data.keys()) if isinstance(settings_data, dict) else ["all"]
        await asyncio.to_thread(
            chained_audit_log.record_event,
            category="config",
            action="settings_saved",
            agent_id="operator",
            payload={"changed_keys": keys_changed},
        )
    except Exception as exc:
        logger.debug(f"Audit-Log fuer gespeicherte Einstellungen fehlgeschlagen: {exc}")
    return {"status": "success"}


@router.get("/api/ticker")
def get_ticker():
    return {"entries": ticker_entries}


@router.post("/api/ticker/clear")
def clear_ticker():
    # .clear() statt Neuzuweisung: die Liste wird mit archon.core.runtime geteilt
    ticker_entries.clear()
    return {"status": "cleared"}


@router.get("/api/agents")
def api_get_agents():
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")
    agents = app_main.load_agents()
    try:
        from archon.core.profiles import api_get_hermes_profiles
        profiles_list = api_get_hermes_profiles()
        p_map = {p.get("id"): p for p in profiles_list if isinstance(p, dict) and p.get("id")}
        for a in agents:
            aid = a.get("id")
            if aid in p_map:
                prof = p_map[aid]
                if not a.get("avatar_url") and prof.get("avatar_url"):
                    a["avatar_url"] = prof["avatar_url"]
                if "runtime_status" not in a and "runtime_status" in prof:
                    a["runtime_status"] = prof["runtime_status"]
    except Exception as exc:
        logger.debug(f"Profil-Anreicherung der Agent-Liste fehlgeschlagen: {exc}")
    return agents


@router.post("/api/agents")
def api_save_agents(request: Request, agents: List[Dict]):
    _require_admin(request)
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")
    app_main.save_agents(agents)
    return {"status": "success"}


@router.get("/api/roles")
def api_get_roles():
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")
    locked = locked_ids()
    roles = [
        {k: v for k, v in r.items() if not k.startswith(("prompt", "system_prompt"))}
        if str(r.get("id")) in locked else r
        for r in app_main.load_roles()
    ]
    return materialize_role_avatars(roles)


@router.post("/api/roles")
def api_save_roles(request: Request, roles: List[Dict]):
    _require_admin(request)
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")
    # Das Frontend schickt die ganze Liste zurueck. Gesperrte Rollen kamen ohne
    # Prompt an: hier gilt der gespeicherte Stand, sonst ginge der Prompt verloren.
    locked = locked_ids()
    stored = {str(r.get("id")): r for r in app_main.load_roles() if str(r.get("id")) in locked}
    app_main.save_roles([stored.get(str(r.get("id")), r) for r in roles])
    return {"status": "success"}


@router.post("/api/v1/jev/test")
def api_test_jev(request: Request, payload: Optional[JevTestBody] = Body(None)):
    _require_admin(request)
    data = as_payload(payload) if payload is not None else {}
    import jev_router
    from utils.egress_guard import EgressBlocked, check_public_url

    data = data or {}
    base_url = data.get("base_url")
    if base_url:
        try:
            base_url = check_public_url(str(base_url))
        except (EgressBlocked, ValueError) as exc:
            raise HTTPException(
                status_code=400, detail=f"Ungueltige JEV-URL blockiert: {exc}"
            ) from exc
    res = jev_router.test_jev_connection(
        api_key=data.get("api_key"),
        base_url=base_url,
    )
    # W4-B/D06: ein geblockter Redirect/IMDS-Ziel ist ein harter Client-Fehler,
    # kein 'connected'-Erfolg. Der Aufrufer darf daraus keine Gueltigkeit der
    # konfigurierten URL ableiten.
    if str(res.get("status") or "").lower() in ("blocked", "redirect_blocked"):
        raise HTTPException(
            status_code=400,
            detail={
                "code": str(res.get("error_code") or "REDIRECT_BLOCKED"),
                "message": str(res.get("message") or "JEV-Ziel blockiert"),
            },
        )
    return res
