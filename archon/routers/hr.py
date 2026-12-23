"""Router fuer HR-Personalakten und Hermes-SOUL-Direktiven."""
from __future__ import annotations

import datetime
import json
import logging
import os
import sys
from typing import Any, Dict, Optional

from fastapi import APIRouter, HTTPException, Request
from fastapi import Depends as _ArchonDepends
from pydantic import BaseModel

from archon.routers._profile_lock import ensure_id_unlocked, require_unlocked_path
from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes

logger = logging.getLogger("archon.routers.hr")

router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes), _ArchonDepends(require_unlocked_path)], tags=["hr"])


def _require_admin(request: Request):
    # Zentraler Rollenzaun: eine Pruefung, ein Injectionspunkt, fail-closed.
    from archon.routers._rbac import require_admin_or_503

    require_admin_or_503(request)


class SavePersonalakteReq(BaseModel):
    markdown: str


class SaveSoulReq(BaseModel):
    markdown: str


class SetSoulModeReq(BaseModel):
    mode: str = "compact"
    agent_id: Optional[str] = None
    refresh_soul_pin: bool = False
    guardrail_review_note: str = ""


class LogActivityReq(BaseModel):
    task_title: str
    task_id: Optional[str] = "heartbeat"
    status: Optional[str] = "Erledigt"
    summary: str
    artifacts: Optional[str] = "Keine Artefakte"


def _validate_agent_id(agent_id: str) -> str:
    import re as _re
    if not agent_id or ".." in agent_id or not _re.fullmatch(r"[A-Za-z0-9._\-]{1,128}", agent_id):
        raise HTTPException(status_code=400, detail="Ungueltige agent_id (Pfad-Traversal unzulaessig).")
    return agent_id


def _build_initial_personalakte_md(agent_id: str) -> str:
    prof = None
    try:
        from archon.core.profiles import api_get_hermes_profiles
        for p in api_get_hermes_profiles():
            if isinstance(p, dict) and p.get("id") == agent_id:
                prof = p
                break
    except Exception:
        prof = None
    if prof:
        person_name = prof.get("person_name") or agent_id
        role = prof.get("name") or agent_id
        cat = prof.get("category") or "—"
        provider = prof.get("provider") or "—"
        model = prof.get("model") or "—"
        status = prof.get("status") or "active"
        desc = (prof.get("description") or "").strip() or "Keine Kurzbeschreibung hinterlegt."
        skills = prof.get("skills") or []
        skills_md = ", ".join(str(s) for s in skills) if skills else "Keine zugewiesen"
        return (
            f"# Personalakte: {person_name}\n\n"
            f"- **Profil-ID:** `{agent_id}`\n"
            f"- **Rolle / Stelle:** {role}\n"
            f"- **Domäne:** {cat}\n"
            f"- **Status:** {status}\n"
            f"- **Provider / Modell:** `{provider}` / `{model}`\n\n"
            f"## Aufgabenprofil\n\n{desc}\n\n"
            f"## Zugewiesene Skills ({len(skills)})\n\n{skills_md}\n"
        )
    return f"# Personalakte für {agent_id}\n\nNoch keine Akte vorhanden."


def record_personalakte_activity(
    agent_id: str,
    task_title: str,
    summary: str,
    artifacts: Optional[str] = "",
    status: Optional[str] = "completed",
    task_id: Optional[str] = "chat",
) -> Dict[str, Any]:
    """Protokolliert eine Agenten-Aktivität persistent in der Personalakte (Vault)."""
    _validate_agent_id(agent_id)
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    vault_dir = app_main.OBSIDIAN_VAULT_DIR
    personalakten_dir = os.path.join(vault_dir, "00_HR_Agenten", "Personalakten")
    os.makedirs(personalakten_dir, exist_ok=True)
    file_path = os.path.join(personalakten_dir, f"{agent_id}.md")

    now_str = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    clean_title = " ".join(str(task_title or "Aktivität").splitlines()).strip()[:120]
    clean_summary = " ".join(str(summary or "").splitlines()).strip()[:400]
    entry = (
        f"\n\n### [{now_str}] {clean_title} (ID: `{task_id}`)\n"
        f"- **Status:** `{status}`\n"
        f"- **Zusammenfassung:** {clean_summary}\n"
    )
    if artifacts:
        entry += f"- **Erzeugte Artefakte & Notizen:** {artifacts}\n"

    if os.path.exists(file_path):
        try:
            with open(file_path, "r", encoding="utf-8") as f:
                content = f.read()
        except Exception:
            content = _build_initial_personalakte_md(agent_id)
    else:
        content = _build_initial_personalakte_md(agent_id)

    content += entry
    with open(file_path, "w", encoding="utf-8") as f:
        f.write(content)

    if os.path.exists(app_main.OBSIDIAN_VAULT):
        c_dir = os.path.join(app_main.OBSIDIAN_VAULT, "00_HR_Agenten", "Personalakten")
        os.makedirs(c_dir, exist_ok=True)
        mirror = os.path.join(c_dir, f"{agent_id}.md")
        if os.path.abspath(mirror) != os.path.abspath(file_path):
            with open(mirror, "w", encoding="utf-8") as f2:
                f2.write(content)

    return {"status": "success", "agent_id": agent_id, "logged_at": now_str, "file_path": file_path}


_MILESTONE_RULES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("Regel / Verbot", ("verbot", "verboten", "niemals", "nie wieder", "ab sofort", "merke dir", "wichtige regel", "nicht mehr", "darf nicht", "strengstens")),
    ("Neugelerntes", ("gelernt", "erkenntnis", "learning", "beachte künftig", "merksatz", "lesson learned")),
    ("Misserfolg / Korrektur", ("fehlgeschlagen", "gescheitert", "misserfolg", "abgelehnt", "korrektur:", "fehler:", "blocked")),
    ("Erfolg / Ergebnis", ("bewerbung", "anschreiben", "lebenslauf", "dossier", "bericht", "vertrag", "gespeichert unter", "erstellt:", "abgeschlossen", "erfolgreich")),
)


def maybe_record_personalakte_milestone(
    agent_id: str,
    user_msg: str,
    reply_text: str,
    source_id: str = "chat",
) -> Optional[Dict[str, Any]]:
    """Schreibt nur echte Meilensteine (Ergebnisse, Erfolge/Misserfolge, Lernpunkte, Verbote) in die Personalakte."""
    combined = f"{user_msg}\n{reply_text}".lower()
    if len((reply_text or "").strip()) < 60:
        return None
    matched_kind: Optional[str] = None
    for kind, keywords in _MILESTONE_RULES:
        if any(kw in combined for kw in keywords):
            matched_kind = kind
            break
    if not matched_kind:
        return None
    title = f"{matched_kind}: {(' '.join((user_msg or '').splitlines())).strip()[:70]}"
    return record_personalakte_activity(
        agent_id=agent_id,
        task_title=title,
        summary=reply_text[:320],
        status=matched_kind.lower(),
        task_id=source_id,
    )


@router.get("/api/v1/hr/personalakte/{agent_id}")
def api_get_personalakte(agent_id: str):
    _validate_agent_id(agent_id)
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    vault_dir = app_main.OBSIDIAN_VAULT_DIR
    candidates = [
        os.path.join(vault_dir, "00_HR_Agenten", "Personalakten", f"{agent_id}.md"),
        os.path.join(app_main.PERSONALAKTEN_DIR, f"{agent_id}.md"),
        os.path.join(app_main.OBSIDIAN_VAULT, "00_HR_Agenten", "Personalakten", f"{agent_id}.md"),
        os.path.join(getattr(app_main, "WORKSPACE_DIR", "/app/agent_workspace"), "personalakten", f"{agent_id}.md"),
    ]
    file_path = None
    for c in candidates:
        if os.path.exists(c) and os.path.isfile(c):
            file_path = c
            break

    if not file_path:
        initial_md = _build_initial_personalakte_md(agent_id)
        return {
            "status": "not_found",
            "agent_id": agent_id,
            "markdown": initial_md,
            "file_path": candidates[0],
        }

    try:
        with open(file_path, "r", encoding="utf-8") as f:
            raw_md = f.read()
        return {
            "status": "success",
            "agent_id": agent_id,
            "markdown": raw_md,
            "file_path": file_path,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/v1/hr/personalakte/{agent_id}")
def api_save_personalakte(request: Request, agent_id: str, req: SavePersonalakteReq):
    _require_admin(request)
    _validate_agent_id(agent_id)
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    vault_dir = app_main.OBSIDIAN_VAULT_DIR
    target_dirs = [
        os.path.join(vault_dir, "00_HR_Agenten", "Personalakten"),
        app_main.PERSONALAKTEN_DIR,
    ]
    if sys.platform == "win32" or os.path.exists(app_main.OBSIDIAN_VAULT):
        target_dirs.append(app_main.PERSONALAKTEN_DIR)

    saved_paths = []
    for p_dir in target_dirs:
        try:
            if os.path.exists(os.path.dirname(p_dir)):
                os.makedirs(p_dir, exist_ok=True)
                fp = os.path.join(p_dir, f"{agent_id}.md")
                with open(fp, "w", encoding="utf-8") as f:
                    f.write(req.markdown)
                saved_paths.append(fp)
        except OSError as exc:
            logger.warning(f"[HR] Spiegel-Speichern nach {fp} fehlgeschlagen: {exc}")

    return {"status": "success", "agent_id": agent_id, "file_paths": saved_paths}


@router.get("/api/v1/hermes/soul-mode")
def api_get_soul_mode():
    """Liefert den aktuell aktiven SOUL-Modus ('full' vs 'compact')."""
    from scripts.sync_soul_modes import get_current_soul_mode_status
    return get_current_soul_mode_status()


@router.post("/api/v1/hermes/soul-mode")
def api_set_soul_mode(request: Request, req: SetSoulModeReq):
    """Schaltet global oder pro Agent zwischen 'full', 'pro' und 'compact' um.

    F23 (D15): Ein Tier-Wechsel fuer HIGH_RISK-Agenten (oder global) aendert
    den SOUL-SHA-256-Hash und erfordert zwingend ``refresh_soul_pin=True`` nach
    fachlichem Guardrail-Review — sonst fail-closed HTTP 403.
    """
    _require_admin(request)
    ensure_id_unlocked(req.agent_id)
    from archon.core.profiles import invalidate_hermes_profiles_cache
    from backend.eu_ai_act_inventory import HIGH_RISK_AGENT_IDS
    from scripts.sync_soul_modes import apply_soul_mode

    is_high_risk_scope = (req.agent_id is None) or (str(req.agent_id).strip() in HIGH_RISK_AGENT_IDS)
    if is_high_risk_scope and not req.refresh_soul_pin:
        raise HTTPException(
            status_code=403,
            detail={
                "error": "agent_not_compliant",
                "code": "SOUL_PIN_REFRESH_REQUIRED",
                "agent_id": req.agent_id or "*",
                "detail": (
                    "SOUL-Tier-Wechsel fuer HIGH_RISK-Agenten erfordert zwingend "
                    "refresh_soul_pin=True nach fachlichem Guardrail-Review."
                ),
            },
        )

    try:
        res = apply_soul_mode(
            mode=req.mode,
            target_agent_id=req.agent_id,
            refresh_pin=bool(req.refresh_soul_pin),
            guardrail_review_note=req.guardrail_review_note,
        )
    except RuntimeError as exc:
        if "audit_write_failed" in str(exc):
            raise HTTPException(
                status_code=403,
                detail={
                    "error": "audit_write_failed",
                    "code": "AUDIT_WRITE_FAILED",
                    "agent_id": req.agent_id or "*",
                    "detail": (
                        "SOUL-Tier-Wechsel abgebrochen: Pflicht-Audit-Event konnte nicht "
                        "geschrieben werden (fail-closed)."
                    ),
                },
            ) from exc
        raise
    invalidate_hermes_profiles_cache()
    if req.agent_id:
        soul_data = api_get_hermes_soul(req.agent_id)
        res["agent_markdown"] = soul_data.get("markdown", "")
        res["agent_id"] = req.agent_id
    return res


@router.get("/api/v1/hermes/soul/{agent_id}")
def api_get_hermes_soul(agent_id: str):
    """Liest die echte SOUL.md Direktive des Hermes-Profils aus."""
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")
    from utils.path_jail import PathJailError, safe_identifier

    try:
        clean_id = safe_identifier(agent_id, "agent_id")
    except PathJailError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    candidates = [
        app_main.soul_path(clean_id),
        f"/root/.hermes/profiles/{clean_id}/SOUL.md",
        f"/home/streamlituser/.hermes/profiles/{clean_id}/SOUL.md",
    ]
    found_path = None
    for p in candidates:
        if os.path.exists(p):
            found_path = p
            break

    if not found_path:
        return {
            "status": "not_found",
            "agent_id": clean_id,
            "markdown": "",
            "file_path": candidates[0],
            "mode": "compact",
            "chars": 0,
        }

    try:
        with open(found_path, "r", encoding="utf-8") as f:
            content = f.read()
        pdir = os.path.dirname(found_path)
        full_content = pro_content = compact_content = None
        full_len = pro_len = compact_len = len(content)
        if os.path.exists(os.path.join(pdir, "SOUL_FULL.md")):
            with open(os.path.join(pdir, "SOUL_FULL.md"), "r", encoding="utf-8", errors="ignore") as ff:
                full_content = ff.read()
                full_len = len(full_content)
        if os.path.exists(os.path.join(pdir, "SOUL_PRO.md")):
            with open(os.path.join(pdir, "SOUL_PRO.md"), "r", encoding="utf-8", errors="ignore") as fp:
                pro_content = fp.read()
                pro_len = len(pro_content)
        if os.path.exists(os.path.join(pdir, "SOUL_COMPACT.md")):
            with open(os.path.join(pdir, "SOUL_COMPACT.md"), "r", encoding="utf-8", errors="ignore") as fc:
                compact_content = fc.read()
                compact_len = len(compact_content)

        if compact_content is not None and content == compact_content:
            detected_mode = "compact"
        elif pro_content is not None and content == pro_content:
            detected_mode = "pro"
        elif full_content is not None and content == full_content:
            detected_mode = "full"
        elif "SOUL-DIREKTIVE (FULL-EXPERT)" in content:
            detected_mode = "full"
        elif "SOUL-DIREKTIVE (PRO-MODUS)" in content:
            detected_mode = "pro"
        elif "SOUL-DIREKTIVE (KOMPAKT)" in content:
            detected_mode = "compact"
        else:
            clen = len(content)
            candidates_dist = [("compact", abs(clen - compact_len)), ("pro", abs(clen - pro_len)), ("full", abs(clen - full_len))]
            detected_mode = min(candidates_dist, key=lambda x: x[1])[0]
        return {
            "status": "success",
            "agent_id": agent_id,
            "markdown": content,
            "file_path": found_path,
            "mode": detected_mode,
            "chars": len(content),
            "full_chars": full_len,
            "pro_chars": pro_len,
            "compact_chars": compact_len,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/api/v1/hermes/soul/{agent_id}")
def api_save_hermes_soul(request: Request, agent_id: str, req: SaveSoulReq):
    """Speichert die SOUL.md und aktualisiert die EINE Prompt-SSOT inkl. Pin.

    D15-H2: ``agent_profiles.json.prompt`` ist die SSOT des tatsaechlich
    dispatchen Prompts. Der UI-Edit schreibt zwingend dorthin und muss im
    Anschluss ``refresh_soul_pin_for_agents(agent_id)`` ausfuehren, damit der
    EU-AI-Act-Pin (Inventar = Manifest der gepinnten Hashes) dem ausgefuehrten
    Prompt entspricht. Scheitert Sync oder Pin-Refresh, wird der Edit
    zurueckgerollt und hart abgelehnt (kein success bei veraltetem Pin).
    """
    _require_admin(request)
    _validate_agent_id(agent_id)

    # D15/B9 + M4: der Negativblock ist Pflichtteil des ausgefuehrten Prompts.
    # Er wird aus der Rollen-SSOT abgeleitet und darf nicht still aus dem
    # UI-Markdown entfernt werden. Die Pruefung steht VOR JEDEM Schreibvorgang
    # (SOUL.md, Spiegel, agent_profiles.json, Pin-Refresh).
    from archon.core.profiles import api_get_hermes_profiles
    from scripts.sync_soul_modes import (
        ARCHON_NEGATIVE_SCOPE_MARKER,
        append_role_negative_scope,
    )

    guard_profiles = api_get_hermes_profiles()
    target_profile = next(
        (p for p in guard_profiles if isinstance(p, dict) and p.get("id") == agent_id),
        None,
    )
    if not isinstance(target_profile, dict):
        raise HTTPException(
            status_code=404,
            detail={"error": "soul_pin_refresh_failed", "code": "PROFILE_NOT_FOUND", "agent_id": agent_id},
        )
    enforced_markdown = append_role_negative_scope(req.markdown, target_profile, "de")
    expected_scope = str(target_profile.get("negative_scope") or "").strip()
    # Strikt: der Marker muss im EINGANGSTEXT stehen. append_role_negative_scope
    # wuerde ihn sonst still ergaenzen — genau das waere die umgangene Sperre.
    if (
        ARCHON_NEGATIVE_SCOPE_MARKER not in req.markdown
        or not expected_scope
        or f"- {expected_scope}" not in req.markdown
    ):
        raise HTTPException(
            status_code=422,
            detail={
                "error": "soul_negative_scope_required",
                "code": "negative_scope_required",
                "agent_id": agent_id,
            },
        )

    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")
    from archon.core.profiles import (
        api_get_hermes_profiles,
        invalidate_hermes_profiles_cache,
        save_all_agent_profiles,
    )

    target_dir = app_main.profile_dir(agent_id)
    os.makedirs(target_dir, exist_ok=True)
    target_path = os.path.join(target_dir, "SOUL.md")

    # Rollback-Snapshot vor jeder Persistierung (fail-closed).
    old_markdown: Optional[str] = None
    if os.path.isfile(target_path):
        try:
            with open(target_path, "r", encoding="utf-8") as fh:
                old_markdown = fh.read()
        except Exception as exc:
            logger.warning("[HR SOUL] Rollback-Snapshot SOUL.md nicht lesbar: %s", exc)
    try:
        # Dieselbe SSOT, die auch der Negativblock-Pruefung zugrunde lag.
        profiles = guard_profiles
        old_profiles = json.loads(json.dumps(profiles))
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail={"error": "soul_pin_refresh_failed", "code": "PROFILE_SSOT_UNREADABLE", "detail": str(exc)},
        ) from exc

    def _rollback() -> None:
        try:
            if old_markdown is None:
                if os.path.isfile(target_path):
                    os.remove(target_path)
            else:
                with open(target_path, "w", encoding="utf-8") as fh:
                    fh.write(old_markdown)
            save_all_agent_profiles(old_profiles)
        except Exception as exc:
            logger.error("[HR SOUL] Rollback nach fehlgeschlagenem Pin-Refresh: %s", exc)

    try:
        with open(target_path, "w", encoding="utf-8") as f:
            f.write(enforced_markdown)
        from archon.core.profiles import get_hermes_profiles_base_dirs
        for mirror_root in get_hermes_profiles_base_dirs():
            if os.path.exists(mirror_root):
                m_dir = os.path.join(mirror_root, agent_id)
                os.makedirs(m_dir, exist_ok=True)
                m_path = os.path.join(m_dir, "SOUL.md")
                if os.path.realpath(m_path) != os.path.realpath(target_path):
                    try:
                        with open(m_path, "w", encoding="utf-8") as fm:
                            fm.write(enforced_markdown)
                    except OSError as exc:
                        logger.warning(f"[HR] HR-Spiegeldatei {m_path} konnte nicht geschrieben werden: {exc}")

        # SSOT-Sync ist Pflicht: ohne aktualisierten Prompt waere der Pin
        # zwar "frisch", wuerde aber den alten Dispatch-Text pinnen.
        changed = False
        for p in profiles:
            if isinstance(p, dict) and p.get("id") == agent_id:
                p["prompt"] = enforced_markdown
                p["system_prompt"] = enforced_markdown
                changed = True
        if changed:
            save_all_agent_profiles(profiles)
        else:
            raise RuntimeError(f"agent_profiles.json enthaelt keinen Eintrag fuer {agent_id}")
        invalidate_hermes_profiles_cache()

        # Pflicht-Pin-Refresh nach dem SSOT-Edit — bei Fehler hart ablehnen.
        from scripts.sync_soul_modes import refresh_soul_pin_for_agents
        pin_info = refresh_soul_pin_for_agents(target_agent_id=agent_id)
        if not pin_info.get("pin_refreshed"):
            raise RuntimeError("refresh_soul_pin_for_agents meldete keinen aktualisierten Pin")
        from backend.eu_ai_act_inventory import compute_live_soul_sha256
        new_pin = compute_live_soul_sha256(agent_id)
        if not new_pin:
            raise RuntimeError("Prompt-SSOT liefert nach dem Edit keinen SOUL-Hash")
        return {
            "status": "success",
            "agent_id": agent_id,
            "file_path": target_path,
            "pin_refreshed": True,
            "soul_sha256": new_pin,
        }
    except HTTPException:
        raise
    except Exception as exc:
        _rollback()
        logger.error("[HR SOUL] SOUL-Edit/Pin-Refresh fehlgeschlagen: %s", exc)
        raise HTTPException(
            status_code=500,
            detail={
                "error": "soul_pin_refresh_failed",
                "code": "SOUL_PIN_REFRESH_FAILED",
                "agent_id": agent_id,
                "detail": str(exc),
            },
        ) from exc


@router.post("/api/v1/hr/personalakte/{agent_id}/log_activity")
def api_log_personalakte_activity(request: Request, agent_id: str, req: LogActivityReq):
    _require_admin(request)
    try:
        return record_personalakte_activity(
            agent_id=agent_id,
            task_title=req.task_title,
            summary=req.summary,
            artifacts=req.artifacts,
            status=req.status,
            task_id=req.task_id,
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
