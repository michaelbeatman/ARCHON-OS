"""
Talent- & Skill-Marktplatz Router fuer Archon OS.
Verwaltet /api/marketplace/ Endpunkte (Sources, Templates, Skills, Recruiting).
Extrahiert aus main.py zur Modularisierung.
"""

import os
from typing import Any, Dict, Optional, cast

from fastapi import APIRouter, Body, HTTPException, Query, Request
from fastapi import Depends as _ArchonDepends
from pydantic import Field

from archon.core.paths import HERMES_PROFILES_BASE, HERMES_PROFILES_DIR
from archon.core.profiles import (
    DEFAULT_HERMES_TOOLS,
    api_get_hermes_profiles,
    invalidate_hermes_profiles_cache,
    resolve_wired_skills,
)
from archon.core.runtime import add_ticker, logger
from archon.routers._profile_lock import ensure_id_unlocked
from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes
from archon.routers._rbac import require_admin_or_503
from archon.routers._validated_body import PassthroughBody as PassthroughBody  # noqa: F401
from archon.routers._validated_body import TypedBody, as_payload

_DEPS: Dict[str, Any] = {}

def configure(**deps: Any) -> None:
    """Registriert Dependencies (z.B. save_all_agent_profiles)."""
    _DEPS.update(deps)


router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes)], tags=["marketplace"])


class MarketplaceAssignBody(TypedBody):
    profile_id: str = Field(default="", max_length=128)
    skill_name: Optional[str] = Field(default=None, max_length=128)
    skill_id: Optional[str] = Field(default=None, max_length=128)


class MarketplaceRecruitBody(TypedBody):
    source: str = Field(default="fabric", max_length=64)
    template_id: Optional[str] = Field(default=None, max_length=256)
    id: Optional[str] = Field(default=None, max_length=256)
    name: Optional[str] = Field(default=None, max_length=256)

_MARKETPLACE_IMPORT_ERRORS: Dict[str, str] = {}

try:
    from utils.repo_sync import (
        get_marketplace_sources,
        get_template_detail,
        list_templates_for_source,
    )
except Exception as _exc:
    # D01/MED: Importfehler nicht verschlucken und durch Fake-Quellen
    # ersetzen. Endpunkte melden explizit `not_configured` (HTTP 503).
    _MARKETPLACE_IMPORT_ERRORS["repo_sync"] = str(_exc)
    get_marketplace_sources = cast(Any, None)
    list_templates_for_source = cast(Any, None)
    get_template_detail = cast(Any, None)

try:
    from utils.skill_marketplace import (
        get_skill_detail,
        get_skill_marketplace_sources,
        list_skills_for_source,
    )
except Exception as _exc:
    _MARKETPLACE_IMPORT_ERRORS["skill_marketplace"] = str(_exc)
    get_skill_marketplace_sources = cast(Any, None)
    list_skills_for_source = cast(Any, None)
    get_skill_detail = cast(Any, None)


def _require_marketplace_backend(name: str) -> None:
    if name in _MARKETPLACE_IMPORT_ERRORS:
        raise HTTPException(status_code=503, detail={
            "status": "not_configured",
            "code": "MARKETPLACE_BACKEND_UNAVAILABLE",
            "module": name,
            "message": _MARKETPLACE_IMPORT_ERRORS[name],
        })


def _marketplace_negative_scope_guard(profile_id: str, prompt: str) -> Dict[str, Any]:
    """B7: derselbe Negativblock-Guard wie ``api_save_hermes_soul()``.

    Der Scope kommt ausschliesslich aus der Rollen-SSOT des Zielprofils, nie
    aus dem Template. Der Marker muss im EINGANGSTEXT stehen — ein stilles
    Ergänzen durch ``append_role_negative_scope`` wuerde die Sperre umgehen.
    """
    from scripts.sync_soul_modes import ARCHON_NEGATIVE_SCOPE_MARKER

    target = next(
        (
            p for p in api_get_hermes_profiles()
            if isinstance(p, dict) and p.get("id") == profile_id
        ),
        None,
    )
    expected_scope = str((target or {}).get("negative_scope") or "").strip()
    if (
        not isinstance(target, dict)
        or not expected_scope
        or ARCHON_NEGATIVE_SCOPE_MARKER not in prompt
        or f"- {expected_scope}" not in prompt
    ):
        raise HTTPException(status_code=422, detail={
            "error": "marketplace_negative_scope_required",
            "code": "negative_scope_required",
            "agent_id": profile_id,
        })
    return target


def _marketplace_wired_skill_path(skill_name: str) -> str:
    """N15-F05: EINZIG erlaubte Quelle ist der kanonische Skill-Datei-Index.

    Der Name des Clients wird nie als Pfad benutzt (Path-Jail); uebernommen
    wird ausschliesslich ein existierender Index-WERT. Fehlt er, bleibt der
    Pfad leer und der Aufruf wird fail-closed abgelehnt.
    """
    from archon.core.skill_index import build_skills_file_index

    clean = str(skill_name or "").strip()
    if not clean:
        return ""
    variants = [clean, clean[6:] if clean.startswith("skill-") else f"skill-{clean}"]
    index = build_skills_file_index()
    for variant in variants:
        path = index.get(variant)
        if (
            path
            and os.path.basename(str(path)) == "SKILL.md"
            and os.path.isfile(str(path))
        ):
            return str(path)
    return ""


@router.get("/api/marketplace/sources")
def api_get_marketplace_sources():
    _require_marketplace_backend("repo_sync")
    return get_marketplace_sources()


@router.get("/api/marketplace/templates")
def api_get_marketplace_templates(source: str = Query("fabric"), search: str = Query(None), category: str = Query(None)):
    _require_marketplace_backend("repo_sync")
    return list_templates_for_source(source, search=search, category=category)


@router.get("/api/marketplace/template")
def api_get_marketplace_template_detail(source: str = Query(...), id: str = Query(...)):
    _require_marketplace_backend("repo_sync")
    detail = get_template_detail(source, id)
    if not detail:
        raise HTTPException(status_code=404, detail="Template not found")
    return detail


@router.get("/api/marketplace/skills/sources")
def api_get_skill_sources():
    _require_marketplace_backend("skill_marketplace")
    return get_skill_marketplace_sources()


@router.get("/api/marketplace/skills")
def api_get_skills_list(source: str = Query("realestate"), search: str = Query(None), category: str = Query(None)):
    _require_marketplace_backend("skill_marketplace")
    return list_skills_for_source(source, search=search, category=category)


@router.get("/api/marketplace/skill")
def api_get_skill_detail(source: str = Query(...), id: str = Query(...)):
    _require_marketplace_backend("skill_marketplace")
    detail = get_skill_detail(source, id)
    if not detail:
        raise HTTPException(status_code=404, detail="Skill not found")
    return detail


@router.post("/api/marketplace/skills/assign")
def api_assign_skill_to_profile(request: Request, data: MarketplaceAssignBody = Body(...)):
    require_admin_or_503(request)  # RBAC: Admin-Sache
    data_payload = as_payload(data)
    import re as _re
    profile_id = data_payload.get("profile_id")
    skill_name = data_payload.get("skill_name") or data_payload.get("skill_id")
    if not profile_id or not skill_name:
        raise HTTPException(status_code=400, detail="profile_id and skill_name are required")
    if (
        ".." in profile_id
        or ".." in skill_name
        or not _re.fullmatch(r"[A-Za-z0-9._\-]{1,128}", profile_id)
        or not _re.fullmatch(r"[A-Za-z0-9._\-]{1,128}", skill_name)
    ):
        raise HTTPException(status_code=400, detail="Ungueltige profile_id oder skill_name.")
        
    # N15-F05: fail-closed gegen den Skill-Index, NOCH VOR invalidate/save_fn.
    # Ein unbekannter Name darf weder in die SSOT noch als Platzhalterdatei
    # in einen Profilordner gelangen.
    ensure_id_unlocked(profile_id)
    wired, unresolved = resolve_wired_skills([skill_name])
    canonical_path = _marketplace_wired_skill_path(skill_name) if wired else ""
    if unresolved or not wired or not canonical_path:
        raise HTTPException(status_code=422, detail={
            "error": "marketplace_skill_scope_violation",
            "code": "skills_unresolved",
            "profile_id": profile_id,
            "skill_name": skill_name,
            "unresolved": list(unresolved),
        })

    # Nur existierende Rollen der SSOT sind erlaubt — kein anonymes Profil
    # aus einem Marktplatz-Payload erfinden.
    invalidate_hermes_profiles_cache()
    roles_list = api_get_hermes_profiles()
    target_prof = next(
        (p for p in roles_list if isinstance(p, dict) and p.get("id") == profile_id),
        None,
    )
    if target_prof is None:
        raise HTTPException(status_code=422, detail={
            "error": "marketplace_skill_scope_violation",
            "code": "unknown_profile",
            "profile_id": profile_id,
        })

    cur_skills = list(target_prof.get("skills") or [])
    if skill_name not in cur_skills:
        cur_skills.append(skill_name)
    target_prof["skills"] = cur_skills

    try:
        # 1. SSOT zuerst; die Skill-Mirror dateien kommen nur aus dem
        #    kanonischen Index-Pfad — nie als erfundener Platzhalter.
        save_fn = _DEPS.get("save_all_agent_profiles")
        if save_fn:
            save_fn(roles_list)
        invalidate_hermes_profiles_cache()

        with open(canonical_path, "r", encoding="utf-8") as src:
            canonical_skill_md = src.read()
        for p_base in (
            HERMES_PROFILES_DIR, HERMES_PROFILES_BASE,
            os.path.expanduser("~/.hermes/profiles"),
        ):
            prof_dir = os.path.join(p_base, profile_id)
            if os.path.isdir(prof_dir):
                prof_skills_dir = os.path.join(prof_dir, "skills")
                os.makedirs(prof_skills_dir, exist_ok=True)
                with open(
                    os.path.join(prof_skills_dir, f"{skill_name}.md"), "w", encoding="utf-8"
                ) as f:
                    f.write(canonical_skill_md)

        # 2. SOUL-Artefakte und Inventar-Pin nachziehen (sonst bleibt die
        #    Zuweisung im Dispatch unsichtbar bzw. der Pin stale).
        from scripts.sync_soul_modes import (
            refresh_soul_pin_for_agents,
            sync_single_agent_capabilities_to_soul,
        )
        sync_single_agent_capabilities_to_soul(profile_id, updated_prof=target_prof)
        pin_info = refresh_soul_pin_for_agents(target_agent_id=profile_id)
        if not pin_info.get("pin_refreshed"):
            raise RuntimeError("refresh_soul_pin_for_agents meldete keinen aktualisierten Pin")
    except Exception as exc:
        logger.error("[MARKETPLACE] Skill-Zuweisung %s/%s fehlgeschlagen: %s", profile_id, skill_name, exc)
        raise HTTPException(status_code=500, detail={
            "error": "marketplace_skill_assign_failed",
            "profile_id": profile_id,
            "skill_name": skill_name,
            "detail": str(exc),
        }) from exc

    return {"status": "success", "profile_id": profile_id, "assigned_skill": skill_name}


@router.post("/api/marketplace/recruit")
def api_marketplace_recruit(request: Request, data: MarketplaceRecruitBody = Body(...)):
    require_admin_or_503(request)  # RBAC: Admin-Sache
    data_payload = as_payload(data)
    source = data_payload.get("source", "fabric")
    template_id = str(data_payload.get("template_id") or data_payload.get("id") or "")
    custom_name = data_payload.get("name")

    _require_marketplace_backend("repo_sync")
    tpl = get_template_detail(source, template_id)
    if not tpl:
        raise HTTPException(status_code=404, detail="Template not found")
        
    import re as _re
    profile_id = template_id.lower().replace("-", "_").replace(" ", "_")
    if ".." in profile_id or not _re.fullmatch(r"[A-Za-z0-9._\-]{1,128}", profile_id):
        raise HTTPException(status_code=400, detail="Ungueltige profile_id.")
    profile_name = custom_name or tpl.get("name") or profile_id.replace("_", " ").title()
    category = tpl.get("category", "1. Strategie, Führung & Lebensplanung")
    description = tpl.get("description") or f"Aus Marktplatz ({source}) rekrutiertes Profil."
    prompt = str(tpl.get("system_prompt") or "")
    # B7: identischer Guard zu api_save_hermes_soul() (hr.py:314-326) und
    # VOR JEDEM Schreibvorgang. Bei 422 bleiben SSOT, Runtime-Caches, Spiegel,
    # kanonisches SOUL und Inventar unberuehrt (kein mkdir, kein save_fn,
    # kein Pin-Refresh). Der Scope stammt aus der Rollen-SSOT, nicht aus dem
    # Marktplatz-Template.
    _guard_profile = _marketplace_negative_scope_guard(profile_id, prompt)

    raw_skills = tpl.get("skills", ["Research", "Tool Execution"])
    skills = [str(s).strip() for s in raw_skills] if isinstance(raw_skills, (list, tuple, set)) else []
    # M8/D15-F05: derselbe fail-closed Skill-Scope wie im assign-Endpunkt.
    # Externe Marktplatz-Templates duerfen keine unverdrahteten Namen in die
    # Profil-SSOT schreiben; 422 VOR jedem mkdir/save_fn/Pin-Refresh.
    wired_skills, unresolved_skills = resolve_wired_skills(skills)
    if unresolved_skills or not wired_skills:
        raise HTTPException(status_code=422, detail={
            "error": "marketplace_skill_scope_violation",
            "code": "skills_unresolved",
            "profile_id": profile_id,
            "skills": skills,
            "unresolved": list(unresolved_skills),
        })
    skills = list(wired_skills)

    prof_dir = os.path.join(HERMES_PROFILES_DIR, profile_id)
    host_profiles_dir = os.path.expanduser("~/.hermes/profiles")
    host_prof_folder = os.path.join(host_profiles_dir, profile_id)

    # Seit M9 ist souls/<id>/SOUL.md die einzige Pin-Quelle. Ohne Synchonisierung
    # dieses Artefakts bliebe der Inventar-Pin trotz ersetztem Prompt gruen.
    from backend import eu_ai_act_inventory as _inventory
    canonical_soul_path = os.path.join(
        _inventory.WORKSPACE_DIR, "souls", profile_id, "SOUL.md"
    )
    soul_text = prompt.strip() + "\n"
    written_files = [
        os.path.join(prof_dir, "SOUL.md"),
        os.path.join(prof_dir, "profile.yaml"),
        os.path.join(host_prof_folder, "SOUL.md"),
        os.path.join(host_prof_folder, "profile.yaml"),
        canonical_soul_path,
    ]
    old_files: Dict[str, Optional[str]] = {}
    for path in written_files:
        try:
            with open(path, "r", encoding="utf-8") as fh:
                old_files[path] = fh.read()
        except (OSError, UnicodeError):
            old_files[path] = None

    invalidate_hermes_profiles_cache()
    roles_list = api_get_hermes_profiles()
    from copy import deepcopy as _deepcopy
    old_profiles = _deepcopy(roles_list)

    def _rollback() -> None:
        for path, old_text in old_files.items():
            try:
                if old_text is None:
                    if os.path.isfile(path):
                        os.remove(path)
                else:
                    os.makedirs(os.path.dirname(path), exist_ok=True)
                    with open(path, "w", encoding="utf-8") as fh:
                        fh.write(old_text)
            except OSError as exc:
                logger.error("[MARKETPLACE] Rollback %s fehlgeschlagen: %s", path, exc)
        try:
            restore_fn = _DEPS.get("save_all_agent_profiles")
            if restore_fn:
                restore_fn(old_profiles)
            invalidate_hermes_profiles_cache()
            from scripts.sync_soul_modes import refresh_soul_pin_for_agents as _repin
            _repin(target_agent_id=profile_id)
        except Exception as exc:
            logger.error("[MARKETPLACE] Rollback SSOT/Pin fehlgeschlagen: %s", exc)

    try:
        # Save as Hermes Profile
        os.makedirs(prof_dir, exist_ok=True)

        # Write SOUL.md in den Runtime-Cache (dispatchter Text).
        with open(os.path.join(prof_dir, "SOUL.md"), "w", encoding="utf-8") as f:
            f.write(prompt + "\n")

        # Write profile.yaml
        with open(os.path.join(prof_dir, "profile.yaml"), "w", encoding="utf-8") as f:
            f.write(f'name: "{profile_name}"\ncategory: "{category}"\ndescription: "{description}"\nrole_id: "{profile_id}"\n')

        # Write skills
        skills_sub = os.path.join(prof_dir, "skills")
        os.makedirs(skills_sub, exist_ok=True)

        # Also write to host ~/.hermes/profiles (optional; skipped on read-only container rootfs)
        if os.path.exists(host_profiles_dir):
            try:
                os.makedirs(host_prof_folder, exist_ok=True)
                with open(os.path.join(host_prof_folder, "SOUL.md"), "w", encoding="utf-8") as f:
                    f.write(prompt + "\n")
                with open(os.path.join(host_prof_folder, "profile.yaml"), "w", encoding="utf-8") as f:
                    f.write(f'name: "{profile_name}"\ncategory: "{category}"\ndescription: "{description}"\nrole_id: "{profile_id}"\n')
                os.makedirs(os.path.join(host_prof_folder, "skills"), exist_ok=True)
            except OSError:
                pass

        # Kanonisches SOUL-Artefakt = Pin-Quelle auf denselben Text setzen,
        # der auch in die Prompt-SSOT und in den Runtime-Cache geschrieben wird.
        os.makedirs(os.path.dirname(canonical_soul_path), exist_ok=True)
        with open(canonical_soul_path, "w", encoding="utf-8") as f:
            f.write(soul_text)

        # Invalidate and fetch current profiles (SSOT)
        invalidate_hermes_profiles_cache()
        existing_r = False
        for r in roles_list:
            if r["id"] == profile_id:
                r["name"] = profile_name
                r["person_name"] = profile_name
                r["category"] = category
                r["description"] = description
                r["prompt"] = prompt
                # Beide Dispatch-Pfade (chat.py / agent_chat.py) lesen denselben
                # Text; sonst waere der Pin nur auf einen von zwei Pfaden gueltig.
                r["system_prompt"] = prompt
                r["skills"] = skills
                existing_r = True
                break
        if not existing_r:
            roles_list.append({
                "id": profile_id,
                "name": profile_name,
                "person_name": profile_name,
                "category": category,
                "description": description,
                "prompt": prompt,
                "system_prompt": prompt,
                "skills": skills,
                "tools": DEFAULT_HERMES_TOOLS,
                "status": "active",
                "is_favorite": False,
            })

        save_fn = _DEPS.get("save_all_agent_profiles")
        if save_fn:
            save_fn(roles_list)
        invalidate_hermes_profiles_cache()

        # Pflicht-Pin-Refresh NACH dem SSOT-/SOUL-Edit — bei Fehler hart ablehnen.
        from scripts.sync_soul_modes import refresh_soul_pin_for_agents
        pin_info = refresh_soul_pin_for_agents(target_agent_id=profile_id)
        if not pin_info.get("pin_refreshed"):
            raise RuntimeError("refresh_soul_pin_for_agents meldete keinen aktualisierten Pin")

        import hashlib
        normalized = "\n".join(str(prompt).splitlines()).strip()
        expected_hash = hashlib.sha256(normalized.encode("utf-8")).hexdigest()
        live_hash = _inventory.compute_live_soul_sha256(profile_id)
        if not live_hash or live_hash != expected_hash:
            raise RuntimeError("SOUL-Pin deckt den dispatchten Prompt nicht ab")

        add_ticker("Talent-Marktplatz", f"Rolle '{profile_name}' ({profile_id}) aus {source} rekrutiert!")
        return {
            "status": "success",
            "profile": {
                "id": profile_id,
                "name": profile_name,
                "person_name": profile_name,
                "category": category,
                "description": description,
                "prompt": prompt,
                "skills": skills
            },
            "skills_wired": list(wired_skills),
            "skills_unresolved": [],
            "pin_refreshed": True,
            "soul_sha256": live_hash,
        }
    except HTTPException:
        raise
    except Exception as exc:
        _rollback()
        logger.error("[MARKETPLACE] Recruit/Pin-Refresh fehlgeschlagen: %s", exc)
        raise HTTPException(
            status_code=500,
            detail={
                "error": "marketplace_recruit_failed",
                "code": "SOUL_PIN_REFRESH_FAILED",
                "agent_id": profile_id,
                "detail": str(exc),
            },
        ) from exc
