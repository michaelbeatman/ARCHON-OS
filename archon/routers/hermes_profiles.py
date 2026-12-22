"""Hermes-Profil-Verwaltung (lesen, anlegen, Status, Modell, Favorit, löschen).

Die Fachlogik fuer Anlegen und Loeschen liegt in
``archon.services.profiles_service`` — dieser Router ist nur die HTTP-Fassade
(Rollenzaun + Uebersetzung der Domaenenfehler in HTTP-Antworten).
"""

import base64
import hashlib
import json
import os
import sqlite3
import time
from typing import Any, Dict, Optional

import yaml
from fastapi import APIRouter, HTTPException, Request
from fastapi import Depends as _ArchonDepends
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from archon.core.paths import OPT_DATA_DIR
from archon.core.profiles import (
    api_get_hermes_profiles,
    get_hermes_profiles_base_dirs,
    invalidate_hermes_profiles_cache,
    materialize_data_uri_avatar,
)
from archon.core.runtime import add_ticker, logger
from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes
from archon.routers._rbac import require_admin_or_503
from archon.services import profiles_service
from archon.services.profiles_service import (
    GateNotApproved,
    ProfileProtectedError,
    ProfileValidationError,
)
from utils.path_jail import PathJailError, safe_filename


class _ArchonClosingConn(sqlite3.Connection):
    def __enter__(self):
        super().__enter__()
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        try:
            super().__exit__(exc_type, exc_val, exc_tb)
        finally:
            self.close()

# --------------------------------------------------
# Dependency-Injektion statt Kopie
# --------------------------------------------------
# Die Funktionen save_all_agent_profiles, _sync_org_hierarchy_node,
# invalidate_paperclip_agents_cache leben in main.py und werden per
# configure() injiziert — kein main.py Import!
_DEPS: Dict[str, Any] = {}

def configure(**deps: Any) -> None:
    """Registriert die aus main.py injizierten Abhängigkeiten (einmalig beim Import)."""
    _DEPS.update(deps)
    _missing = {"save_all_agent_profiles", "_sync_org_hierarchy_node", "invalidate_paperclip_agents_cache"} - set(_DEPS)
    if _missing:
        logger.warning(f"[Router] hermes_profiles: fehlende Dependencies {sorted(_missing)}")

router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes)])


class SetProfileModelRequest(BaseModel):
    provider: str
    model: str
    reasoning_level: Optional[str] = None


class ProfileStatusUpdate(BaseModel):
    status: Optional[str] = "active"


class SetSoulModeRequest(BaseModel):
    soul_mode: str


class ProfileSaveRequest(BaseModel):
    """Profil-Payload ist bewusst durchreichig (viele optionale Legacy-Felder)."""
    model_config = ConfigDict(extra="allow")


class AvatarUploadRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    image: Optional[str] = Field(default=None, max_length=20_000_000)
    avatar: Optional[str] = Field(default=None, max_length=20_000_000)


@router.get("/api/hermes/profiles")
def api_get_hermes_profiles_route(active_only: bool = False):
    """Duenne Huelle: liefert Profile (inaktive Zzz ohne Prompt; active_only=true filtert sie aus)."""
    full = api_get_hermes_profiles()
    out = []
    for p in full:
        if isinstance(p, dict) and str(p.get("status", "")).lower() == "inactive":
            if active_only:
                continue
            slim = dict(p)
            slim.pop("prompt", None)
            slim.pop("system_prompt", None)
            out.append(slim)
        else:
            out.append(p)
    return out


@router.get("/api/hermes/profiles/lean")
def api_get_hermes_profiles_lean(active_only: bool = False):
    """Schlank fuer Chat-Pulldowns/Katalog: nur Kopfdaten, KEINE Prompt-Texte (active_only filtert Zzz aus)."""
    full = api_get_hermes_profiles()
    lean_keys = (
        "id", "name", "name_en", "person_name", "callsign", "category", "category_en",
        "description", "description_en", "avatar", "avatar_url", "status", "is_favorite",
        "skills", "provider", "model", "reasoning_level", "current_task_id", "soul_mode",
    )
    out = []
    for p in full:
        if isinstance(p, dict):
            if active_only and str(p.get("status", "")).lower() == "inactive":
                continue
            out.append({k: p.get(k) for k in lean_keys if k in p})
        else:
            out.append(p)
    return out


@router.get("/api/agents/profiles")
def api_get_agents_profiles():
    """Liefert die Agenten-Profile mit Runtime-Status (active/standby) aus agent_profiles.json."""
    profiles = list(api_get_hermes_profiles())  # liefert cached list
    enriched = []
    for p in profiles:
        p = dict(p)
        file_status = p.get("status", "active")
        p["runtime_status"] = file_status if file_status in ("active", "standby", "inactive") else "standby"
        # Frontend liest avatar_url — immer mitliefern, sonst springt das Bild zurueck
        if not p.get("avatar_url"):
            p["avatar_url"] = p.get("avatar") or ""
        enriched.append(p)
    return enriched


@router.post("/api/hermes/profiles")
def api_save_hermes_profile(request: Request, profile_data: ProfileSaveRequest):
    """Legt ein Profil an bzw. schreibt es fort.

    Duenne Fassade: der Rollenzaun steht hier, die Fachlogik liegt in
    ``archon.services.profiles_service`` (ohne HTTP-Abhaengigkeit, damit der
    Gate-Pfad in ``main.py`` sie direkt aufrufen kann).
    """
    require_admin_or_503(request)  # RBAC: Admin-Sache
    # R3-14-02/HIGH: Gate-Aktivierung, Bestehens-Schwelle und Gold-Dataset
    # dürfen nicht aus dem Client-Payload stammen. Die Felder werden verworfen,
    # bevor die Fachlogik (und damit das serverseitige SSOT-Gate) läuft.
    payload = profile_data.model_dump()
    for _client_only in ("require_eval_gate", "min_eval_score", "gold_dataset"):
        payload.pop(_client_only, None)
    try:
        return profiles_service.save_profile(payload)
    except ProfileValidationError as val_err:
        raise HTTPException(
            status_code=422,
            detail={"code": "profiles_schema_validation_failed", "params": {"error": str(val_err)}}
        )
    except GateNotApproved as gate_err:
        raise HTTPException(status_code=403, detail=str(gate_err))


@router.post("/api/hermes/profiles/{profile_id}/avatar")
def api_upload_hermes_profile_avatar(request: Request, profile_id: str, data: AvatarUploadRequest):
    require_admin_or_503(request)  # RBAC: Admin-Sache (fail-closed, vor jedem Schreibpfad)
    # Direkte Python-Aufrufer (Tests, interne Automaten) uebergeben weiterhin
    # ein Dict. Pydantic v2 validiert es hier nach — kein 500er mehr.
    if isinstance(data, dict):
        data = AvatarUploadRequest(**data)
    if ".." in profile_id or "/" in profile_id or "\\" in profile_id:
        raise HTTPException(status_code=400, detail="Ungueltige profile_id (Pfad-Traversal unzulaessig).")
    try:
        profile_id = safe_filename(profile_id)
    except (PathJailError, ValueError) as e:
        raise HTTPException(status_code=400, detail={"code": "profiles_invalid_profile_id", "params": {"error": str(e)}})
    try:
        data_url = (data.image or data.avatar or "").strip()
        if not data_url.startswith("data:image"):
            raise HTTPException(status_code=400, detail="Ungültiges Bilddaten-Format (muss data:image/... sein).")

        # Ein Schreibpfad fuer alle: der atomare Helfer (tmp + os.replace) legt die
        # Datei im Laufzeitverzeichnis ab (avatars_dir) und liefert die /static-URL.
        # Frueher stand hier eine eigene Kopie dieser Logik ohne tmp+replace.
        avatar_url = materialize_data_uri_avatar(profile_id, data_url)
        if not avatar_url:
            raise HTTPException(status_code=400, detail="Bild konnte nicht gespeichert werden (Format/Inhalt ungueltig).")

        _, b64 = data_url.split(",", 1)
        mime = data_url.split(";")[0].replace("data:", "")
        raw_bytes = base64.b64decode(b64)

        # In profile.yaml aller aktiven Profile-Verzeichnisse aktualisieren
        yaml_updated = False
        for p_base in get_hermes_profiles_base_dirs():
            py_path = os.path.join(p_base, profile_id, "profile.yaml")
            if os.path.exists(py_path):
                try:
                    with open(py_path, "r", encoding="utf-8") as f:
                        ydata = yaml.safe_load(f) or {}
                    ydata["avatar"] = avatar_url
                    ydata["avatar_url"] = avatar_url
                    with open(py_path, "w", encoding="utf-8") as f:
                        yaml.dump(ydata, f, allow_unicode=True, sort_keys=False)
                    yaml_updated = True
                except Exception as py_err:
                    logger.warning(f"Could not update profile.yaml avatar for {profile_id}: {py_err}")

        # Kanonische SSOT (agent_profiles.json) synchronisieren, damit der Avatar nach F5 bleibt
        ssot_updated = False
        try:
            from archon.core.profiles_ssot import mutate_agent_profiles_ssot

            def _set_avatar(ap_list: list[dict[str, Any]]) -> bool:
                for item in ap_list:
                    if isinstance(item, dict) and item.get("id") == profile_id:
                        item["avatar"] = avatar_url
                        item["avatar_url"] = avatar_url
                        return True
                return False

            ssot_updated = mutate_agent_profiles_ssot(_set_avatar)
        except Exception as ssot_err:
            logger.warning(f"[upload_avatar] SSOT sync warning for {profile_id}: {ssot_err}")

        if not yaml_updated and not ssot_updated:
            logger.debug(f"[upload_avatar] Kein profile.yaml/SSOT-Eintrag fuer '{profile_id}' aktualisiert (Datei materialisiert).")
        
        # avatars.db aktualisieren
        try:
            avatars_db_path = os.path.expanduser("~/.hermes/webui/avatars.db")
            if not os.path.exists(avatars_db_path):
                avatars_db_path = os.path.join(OPT_DATA_DIR, "webui", "avatars.db")
            if os.path.exists(os.path.dirname(avatars_db_path)):
                with sqlite3.connect(avatars_db_path, factory=_ArchonClosingConn) as av_conn:
                    av_etag = '"' + hashlib.sha256(raw_bytes).hexdigest()[:32] + '"'
                    av_conn.execute(
                        "INSERT OR REPLACE INTO avatars (profile, mime, bytes, etag, updated_at) VALUES (?, ?, ?, ?, ?)",
                        (profile_id, mime, raw_bytes, av_etag, time.time())
                    )
                    av_conn.commit()
        except Exception as e_db:
            logger.warning(f"[upload_avatar] avatars.db sync warning: {e_db}")
            
        invalidate_hermes_profiles_cache()
        api_get_hermes_profiles()
        
        return {
            "status": "success",
            "profile_id": profile_id,
            "avatar_url": avatar_url,
            "revision": int(time.time())
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[upload_avatar] Error: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


class ProfileBatchStatusRequest(BaseModel):
    active_ids: list[str] = Field(default_factory=list)


@router.post("/api/hermes/profiles/batch-status")
def api_batch_update_hermes_profile_status(request: Request, body: ProfileBatchStatusRequest):
    """Setzt den Status aller Profile atomar anhand der Liste aktiver IDs (Rest -> inactive)."""
    require_admin_or_503(request)
    roles_list = api_get_hermes_profiles()
    active_set = set(body.active_ids or [])
    active_set.add("default")
    active_count = 0
    inactive_count = 0
    for prof in roles_list:
        if not isinstance(prof, dict):
            continue
        pid = str(prof.get("id", ""))
        new_status = "active" if pid in active_set else "inactive"
        prof["status"] = new_status
        prof["runtime_status"] = new_status
        if new_status == "active":
            active_count += 1
        else:
            inactive_count += 1
    try:
        _DEPS["save_all_agent_profiles"](roles_list)
    except Exception as exc:
        logger.error(f"[Status] Batch-Status-Update konnte nicht gespeichert werden: {exc}")
        add_ticker("Agenten-Kader", f"Batch-Aktivierung fehlgeschlagen: {exc}")
        return JSONResponse(
            status_code=500,
            content={"status": "error", "message": f"Profilstatus konnte nicht gespeichert werden: {exc}"},
        )
    _DEPS["invalidate_paperclip_agents_cache"]()
    invalidate_hermes_profiles_cache()
    add_ticker("Agenten-Kader", f"Setup-Wizard: {active_count} Profile aktiviert, {inactive_count} inaktiv (Zzz).")
    return {"status": "success", "active_count": active_count, "inactive_count": inactive_count}


@router.post("/api/hermes/profiles/{profile_id}/status")
def api_update_hermes_profile_status(request: Request, profile_id: str, body: Optional[ProfileStatusUpdate] = None):
    require_admin_or_503(request)  # RBAC: Admin-Sache
    roles_list = api_get_hermes_profiles()
    prof = next((r for r in roles_list if r["id"] == profile_id), None)
    if not prof:
        return JSONResponse(status_code=404, content={"status": "error", "message": f"Profil '{profile_id}' nicht gefunden."})
    
    new_status = (body.status if body and body.status else "active").lower().strip()
    if new_status not in ("active", "inactive", "standby"):
        new_status = "active"
        
    prof["status"] = new_status
    prof["runtime_status"] = new_status
    try:
        _DEPS["save_all_agent_profiles"](roles_list)
    except Exception as exc:
        logger.error(f"[Status] Profil '{profile_id}' konnte nicht gespeichert werden: {exc}")
        add_ticker("Agenten-Kader", f"Status-Update fuer '{profile_id}' fehlgeschlagen: {exc}")
        return JSONResponse(
            status_code=500,
            content={
                "status": "error",
                "profile_id": profile_id,
                "message": f"Profilstatus fuer '{profile_id}' konnte nicht gespeichert werden: {exc}",
            },
        )
    for p_base in get_hermes_profiles_base_dirs():
        py_path = os.path.join(p_base, profile_id, "profile.yaml")
        if os.path.exists(py_path):
            try:
                with open(py_path, "r", encoding="utf-8") as f:
                    yd = yaml.safe_load(f) or {}
                if isinstance(yd, dict):
                    yd["status"] = new_status
                    with open(py_path, "w", encoding="utf-8") as f:
                        yaml.safe_dump(yd, f, allow_unicode=True, sort_keys=False)
            except Exception as _yaml_err:
                logger.debug(f"[Status] profile.yaml sync fuer {profile_id} uebersprungen: {_yaml_err}")
    _DEPS["invalidate_paperclip_agents_cache"]()
    invalidate_hermes_profiles_cache()
    
    agent_label = prof.get('person_name', prof.get('name', profile_id)) if prof else profile_id
    action_text = "aktiviert" if new_status == "active" else "deaktiviert"
    add_ticker("Agenten-Kader", f"Agent '{agent_label}' {action_text}.")
    return {"status": "success", "profile_id": profile_id, "new_status": new_status}


@router.post("/api/hermes/profiles/{profile_id}/soul-mode")
def api_set_hermes_profile_soul_mode(request: Request, profile_id: str, req: SetSoulModeRequest):
    """Setzt nur ``soul_mode`` — ohne save_profile() die restlichen Felder zu clobbern."""
    require_admin_or_503(request)  # RBAC: Admin-Sache
    if ".." in profile_id or "/" in profile_id or "\\" in profile_id:
        raise HTTPException(status_code=400, detail="Ungueltige profile_id (Pfad-Traversal unzulaessig).")
    try:
        profile_id = safe_filename(profile_id)
    except (PathJailError, ValueError) as e:
        raise HTTPException(status_code=400, detail={"code": "profiles_invalid_profile_id", "params": {"error": str(e)}})

    # UI-Pill "standard" entspricht dem gespeicherten SOUL_COMPACT-Modus.
    mode_map = {"standard": "compact", "compact": "compact", "pro": "pro", "full": "full"}
    raw_mode = (req.soul_mode or "").strip().lower()
    new_mode = mode_map.get(raw_mode)
    if not new_mode:
        raise HTTPException(status_code=400, detail="soul_mode muss standard, pro oder full sein.")

    roles_list = api_get_hermes_profiles()
    prof = next((r for r in roles_list if r.get("id") == profile_id), None)
    if not prof:
        return JSONResponse(status_code=404, content={"status": "error", "message": f"Profil '{profile_id}' nicht gefunden."})

    prof["soul_mode"] = new_mode
    _DEPS["save_all_agent_profiles"](roles_list)
    invalidate_hermes_profiles_cache()
    add_ticker("Agenten-Kader", f"SOUL-Modus von '{profile_id}': {new_mode}.")
    return {"status": "success", "profile_id": profile_id, "soul_mode": new_mode}


@router.post("/api/hermes/profiles/{profile_id}/hire-paperclip")
def api_hire_hermes_profile_paperclip(request: Request, profile_id: str):
    require_admin_or_503(request)  # RBAC: Admin-Sache
    return api_update_hermes_profile_status(request, profile_id, ProfileStatusUpdate(status="active"))


@router.post("/api/hermes/profiles/{profile_id}/fire-paperclip")
def api_fire_hermes_profile_paperclip(request: Request, profile_id: str):
    require_admin_or_503(request)  # RBAC: Admin-Sache
    return api_update_hermes_profile_status(request, profile_id, ProfileStatusUpdate(status="inactive"))


@router.post("/api/hermes/profiles/{profile_id}/model")
def api_set_hermes_profile_model(request: Request, profile_id: str, req: SetProfileModelRequest):
    require_admin_or_503(request)  # RBAC: Admin-Sache
    if ".." in profile_id or "/" in profile_id or "\\" in profile_id:
        raise HTTPException(status_code=400, detail="Ungueltige profile_id (Pfad-Traversal unzulaessig).")
    try:
        profile_id = safe_filename(profile_id)
    except (PathJailError, ValueError) as e:
        raise HTTPException(status_code=400, detail={"code": "profiles_invalid_profile_id", "params": {"error": str(e)}})
    try:
        import api_provider
        prov = req.provider.strip().lower()
        mod = req.model.strip()
        reas = (req.reasoning_level or "").strip().lower()
        res = api_provider.set_profile_model(profile_id, mod, provider=prov)
        for p_base in get_hermes_profiles_base_dirs():
            py_path = os.path.join(p_base, profile_id, "profile.yaml")
            if os.path.exists(py_path):
                try:
                    with open(py_path, "r", encoding="utf-8") as f:
                        p_data = yaml.safe_load(f) or {}
                    p_data["provider"] = prov
                    p_data["model"] = mod
                    if reas:
                        p_data["reasoning_level"] = reas
                    with open(py_path, "w", encoding="utf-8") as f:
                        yaml.dump(p_data, f, allow_unicode=True, sort_keys=False)
                except Exception as py_err:
                    logger.warning(f"Could not update profile.yaml for {profile_id}: {py_err}")
            cfg_path = os.path.join(p_base, profile_id, "config.yaml")
            if os.path.exists(cfg_path):
                try:
                    with open(cfg_path, "r", encoding="utf-8") as f:
                        c_data = yaml.safe_load(f) or {}
                    if not isinstance(c_data.get("model"), dict):
                        c_data["model"] = {}
                    c_data["model"]["default"] = mod
                    c_data["model"]["provider"] = prov
                    with open(cfg_path, "w", encoding="utf-8") as f:
                        yaml.dump(c_data, f, allow_unicode=True, sort_keys=False)
                except Exception as cfg_err:
                    logger.warning(f"Could not update config.yaml for {profile_id}: {cfg_err}")

        try:
            from archon.core.runtime import APP_ROOT, atomic_write_json
            ap_file = os.path.join(APP_ROOT, "agent_profiles.json")
            if os.path.exists(ap_file):
                with open(ap_file, "r", encoding="utf-8") as f:
                    ap_list = json.load(f)
                if isinstance(ap_list, list):
                    for item in ap_list:
                        if isinstance(item, dict) and item.get("id") == profile_id:
                            item["model"] = mod
                            item["provider"] = prov
                            if reas:
                                item["reasoning_level"] = reas
                            break
                    atomic_write_json(ap_file, ap_list)
        except Exception as _ap_err:
            logger.warning(f"[set_profile_model] Error updating SSOT agent_profiles.json: {_ap_err}")

        invalidate_hermes_profiles_cache()

        return {"status": "ok", "provider": prov, "model": mod, "result": res}
    except Exception as e:
        logger.error(f"[set_profile_model] Error: {e}", exc_info=True)
        return JSONResponse(status_code=500, content={"status": "error", "message": str(e)})


@router.delete("/api/hermes/profiles/{profile_id}")
def api_delete_hermes_profile(request: Request, profile_id: str, gate_approved_id: str = ""):
    """Archiviert ein Profil (Loeschen braucht ein Owner-Gate).

    Duenne Fassade: Rollenzaun hier, Fachlogik in
    ``archon.services.profiles_service``.
    """
    require_admin_or_503(request)  # RBAC: Admin-Sache
    if ".." in profile_id or "/" in profile_id or "\\" in profile_id:
        raise HTTPException(status_code=400, detail="Ungueltige profile_id (Pfad-Traversal unzulaessig).")
    try:
        profile_id = safe_filename(profile_id)
    except (PathJailError, ValueError) as e:
        raise HTTPException(status_code=400, detail={"code": "profiles_invalid_profile_id", "params": {"error": str(e)}})
    try:
        return profiles_service.delete_profile(profile_id, approved_gate_id=gate_approved_id)
    except ProfileProtectedError as prot_err:
        raise HTTPException(status_code=400, detail=str(prot_err))
    except GateNotApproved as gate_err:
        raise HTTPException(status_code=403, detail=str(gate_err))


@router.post("/api/hermes/profiles/{profile_id}/favorite")
def api_toggle_hermes_profile_favorite(profile_id: str, is_fav: Optional[bool] = None, request: Request = None):  # type: ignore[assignment]
    if request is not None and isinstance(request, Request):
        require_admin_or_503(request)  # RBAC: Admin-Sache
    if ".." in profile_id or "/" in profile_id or "\\" in profile_id:
        raise HTTPException(status_code=400, detail="Ungueltige profile_id (Pfad-Traversal unzulaessig).")
    try:
        profile_id = safe_filename(profile_id)
    except (PathJailError, ValueError) as e:
        raise HTTPException(status_code=400, detail={"code": "profiles_invalid_profile_id_2", "params": {"error": str(e)}})
    # F-11: keine Erfolgsmeldung ohne Schreibbeleg. Vorher meldete der Endpoint
    # {"status": "success", "is_favorite": False}, wenn kein profile.yaml gefunden
    # oder der Write fehlschlug.
    updated_path = None
    new_fav_state = None
    for p_base in get_hermes_profiles_base_dirs():
        yaml_path = os.path.join(p_base, profile_id, "profile.yaml")
        if os.path.exists(yaml_path):
            try:
                with open(yaml_path, "r", encoding="utf-8") as f:
                    ydata = yaml.safe_load(f) or {}
                if is_fav is not None:
                    ydata["is_favorite"] = is_fav
                else:
                    ydata["is_favorite"] = not ydata.get("is_favorite", False)
                new_fav_state = ydata["is_favorite"]
                # F-11: Temp + os.replace statt direktem Write (kein Halbstand).
                tmp_path = yaml_path + ".tmp"
                with open(tmp_path, "w", encoding="utf-8") as f:
                    yaml.dump(ydata, f, allow_unicode=True, sort_keys=False)
                os.replace(tmp_path, yaml_path)
                updated_path = yaml_path
                break
            except Exception as e:
                logger.warning(f"[Profiles] Error updating favorite in {yaml_path}: {e}")

    if updated_path is None:
        # F-11: weder geschrieben noch gefunden -> ehrlicher Fehler (404), damit
        # das UI eine falsche Profil-ID nicht als Erfolg zeigt.
        raise HTTPException(status_code=404, detail={"code": "profiles_not_found_or_writable", "params": {"profile_id": profile_id}})

    invalidate_hermes_profiles_cache()
    api_get_hermes_profiles()
    return {"status": "success", "profile_id": profile_id, "is_favorite": new_fav_state, "path": updated_path}
