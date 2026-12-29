"""
Auth & Multi-User Router fuer Archon OS.
Verwaltet /api/auth/* Endpunkte (Status, Toggle, Login/Logout, Benutzerverwaltung, Passwort-Aenderung)
sowie rollenbasierte Autorisierungshelfer (get_current_user_from_request, require_admin).
Extrahiert aus main.py zur Modularisierung.
"""

from __future__ import annotations

import json
import os
import re
import sys
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Body, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict

from archon.core.config import config
from archon.core.paths import SETTINGS_FILE
from archon.core.runtime import atomic_write_json, logger
from backend.auth_service import auth_service
from utils.rate_limit import _resolve_proxy_name
from utils.rate_limit import client_ip as _client_ip

router = APIRouter(tags=["auth"])


def _audit_auth_event(
    action: str,
    *,
    actor: str,
    request: Optional[Request] = None,
    **payload_extra: Any,
) -> None:
    """H-05-3: signiertes Auth-Event — Actor + Hash-IP/User-Agent, keine Secrets.

    Bei ARCHON_AUDIT_STRICT=1 (Default) ist ein Audit-Schreibfehler eine
    Hartablehnung (HTTP 503); sonst wird er auf ERROR eskaliert, aber die
    Aktion nicht blockiert.
    """
    from backend.audit_log import (
        _require_audit_event,
        audit_actor_context,
        chained_audit_log,
        is_audit_strict,
    )

    client_ip = _client_ip(request) if request is not None and request.client else ""
    user_agent = request.headers.get("user-agent", "") if request is not None else ""
    # Defense-in-depth: auch versehentlich übergebene Secrets nie signieren.
    _SENSITIVE = (
        "password", "secret", "token", "credential", "authorization", "cookie",
        "session", "private_key", "otp", "code",
    )
    safe_extra = {
        k: v for k, v in payload_extra.items()
        if v not in ("", None)
        and not any(marker in k.lower() for marker in _SENSITIVE)
    }
    payload: Dict[str, Any] = {
        **audit_actor_context(ip_address=client_ip, user_agent=user_agent),
        **safe_extra,
    }
    strict = is_audit_strict()
    try:
        if strict:
            _require_audit_event("auth", action, str(actor or "unknown"), payload)
        else:
            chained_audit_log.record_event("auth", action, str(actor or "unknown"), payload)
    except Exception as exc:
        logger.error(f"[Auth] Audit-Event {action} nicht schreibbar: {exc}")
        if strict:
            raise HTTPException(
                status_code=503,
                detail={"status": "error", "reason": "audit_write_failed", "action": action},
            )


# --- Pydantic-v2 Request-Modelle (API_VALIDATION_ROADMAP, Etappe 2a — Auth) ---
# Kompatibilitaetsregel: extra="ignore" (Zusatzfelder wie created_by werden verworfen, nicht abgelehnt); Handler konvertieren das Modell zu Beginn in ein Dict.

class _AuthRequestBase(BaseModel):
    model_config = ConfigDict(extra="ignore")


class AuthToggleRequest(_AuthRequestBase):
    enabled: bool = False


class AuthLoginRequest(_AuthRequestBase):
    username: str = ""
    password: str = ""


class AuthCreateUserRequest(_AuthRequestBase):
    username: str
    password: str
    role: str = "operator"
    display_name: str = ""
    email: str = ""


class AuthUpdateUserRequest(_AuthRequestBase):
    role: Optional[str] = None
    display_name: Optional[str] = None
    email: Optional[str] = None
    is_active: Optional[bool] = None


class AuthChangePasswordRequest(_AuthRequestBase):
    user_id: Optional[str] = None
    new_password: str = ""
    current_password: str = ""


class PasskeyConfigRequest(_AuthRequestBase):
    user_id: Optional[str] = None
    enabled: Optional[bool] = None
    scope: Optional[str] = None
    categories: Optional[Dict[str, bool]] = None
    passkey_proof_token: Optional[str] = None


class PasskeyRegisterOptionsRequest(_AuthRequestBase):
    user_id: Optional[str] = None
    username: Optional[str] = None


class PasskeyRegisterVerifyRequest(_AuthRequestBase):
    user_id: Optional[str] = None
    id: str = ""
    clientDataJSON: str = ""
    publicKeySpki: str = ""
    alg: int = -7
    label: str = "Passkey"
    authenticatorData: Optional[str] = None
    attestationObject: Optional[str] = None
    passkey_proof_token: Optional[str] = None


class PasskeyHitlOptionsRequest(_AuthRequestBase):
    user_id: Optional[str] = None
    category: str = "all"
    force: bool = False
    action_label: str = ""
    resource: str = ""
    content_hash: str = ""
    task_id: str = ""
    request_id: str = ""


class PasskeyHitlVerifyRequest(_AuthRequestBase):
    user_id: Optional[str] = None
    id: str = ""
    clientDataJSON: str = ""
    authenticatorData: str = ""
    signature: str = ""


_DEPS: Dict[str, Any] = {}


def configure(**deps: Any) -> None:
    """Registriert injizierte Helfer aus main.py."""
    _DEPS.update(deps)


def _request_has_service_token(request: Request) -> bool:
    checker = _DEPS.get("_request_has_service_token")
    if checker:
        return checker(request)
    main_mod = sys.modules.get("main")
    if main_mod and hasattr(main_mod, "_request_has_service_token"):
        return main_mod._request_has_service_token(request)
    provided = request.headers.get("x-archon-service-token", "")
    expected = config.archon_service_token
    if not expected or not provided:
        return False
    import hmac
    return hmac.compare_digest(provided, expected)


def _load_json_helper(path: str, default: Any) -> Any:
    fn = _DEPS.get("_load_json")
    if fn:
        return fn(path, default)
    main_mod = sys.modules.get("main")
    if main_mod and hasattr(main_mod, "_load_json"):
        return main_mod._load_json(path, default)
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def _save_json_helper(path: str, data: Any) -> None:
    fn = _DEPS.get("_save_json")
    if fn:
        return fn(path, data)
    main_mod = sys.modules.get("main")
    if main_mod and hasattr(main_mod, "_save_json"):
        return main_mod._save_json(path, data)
    atomic_write_json(path, data)


def _verified_service_identity(request: Request) -> Optional[Dict[str, Any]]:
    """R3-04-01/HIGH: Service-Rolle NUR aus verifizierten Scope-Claims.

    Ein gültiger Service-Token ist kein Admin-Token. Die Rolle wird aus dem
    kleinsten bzw. dem verliehenen Scope abgeleitet; ein Legacy-Bearer ohne
    signierte Claims bleibt ``viewer`` (read_only).
    """
    token = ""
    if request is not None:
        token = str(request.headers.get("x-archon-service-token") or "").strip()
    if not token:
        return None
    main_mod = sys.modules.get("main")
    checker = getattr(main_mod, "_request_has_service_token", None)
    claims_fn = getattr(main_mod, "_service_token_claims", None)
    if not callable(checker) or not callable(claims_fn):
        return None
    try:
        valid = bool(checker(request, required_scope="read_only"))
    except TypeError:
        valid = bool(checker(request))
    if not valid:
        return None
    claims = claims_fn(token) or {}
    if not claims.get("verified"):
        return None
    scopes = [str(s).strip().lower() for s in (claims.get("scopes") or [])]
    if "admin_full" in scopes:
        role = "admin"
    elif "agent_execute" in scopes or "kanban_rw" in scopes:
        role = "operator"
    else:
        role = "viewer"
    return {
        "role": role,
        "scopes": scopes,
        "claims_verified": bool(claims.get("claims_verified")),
        "legacy": bool(claims.get("legacy")),
    }


def get_current_user_from_request(request: Request) -> dict:
    """Ermittelt die Identitaet aus der Session.

    Kandidaten in dieser Reihenfolge: ``Authorization``-Header,
    ``X-Archon-Session``, ``archon_session``-Cookie.
    """
    main_mod = sys.modules.get("main")
    if main_mod and hasattr(main_mod, "get_current_user_from_request"):
        fn = getattr(main_mod, "get_current_user_from_request")
        if fn is not get_current_user_from_request:
            return fn(request)

    state_obj = getattr(request, "state", None)
    state_user = getattr(state_obj, "user", None) if state_obj is not None else None
    if isinstance(state_user, dict) and state_user.get("role"):
        # Service-Principal ohne verifizierte Claims ist keine Autorität; Auflösung unten aus signierten Claims.
        if not (state_user.get("is_service") and not state_user.get("claims_verified")):
            return state_user

    is_enabled = auth_service.is_auth_enabled()
    if request is None:
        if not is_enabled:
            return auth_service.get_fallback_admin()
        raise HTTPException(status_code=401, detail="Nicht authentifiziert.")

    candidates: List[str] = []
    auth_header = request.headers.get("authorization", "")
    if auth_header.lower().startswith("bearer "):
        candidates.append(auth_header[7:].strip())
    header_session = request.headers.get("x-archon-session", "").strip()
    if header_session:
        candidates.append(header_session)
    cookie_session = (request.cookies.get("archon_session", "") or "").strip()
    if cookie_session:
        candidates.append(cookie_session)

    for candidate in candidates:
        if not candidate:
            continue
        try:
            user = auth_service.verify_session(candidate)
        except Exception:
            user = None
        if user:
            user["auth_enabled"] = is_enabled
            return user

    # Multi-User-Modus: ohne gueltige Session gibt es KEINE Admin-Rechte.
    if is_enabled:
        svc = _verified_service_identity(request)
        if svc is not None:
            return {
                "id": "usr_service",
                "username": "service",
                "display_name": "Interner Dienst",
                # R3-04-01: Rolle folgt den verifizierten Scopes, nie dem
                # blossen Besitz eines Service-Tokens.
                "role": svc["role"],
                "permissions": list(svc["scopes"]),
                "is_service": True,
                "claims_verified": svc["claims_verified"],
                "auth_enabled": True,
            }
        return {
            "id": "usr_anonymous",
            "username": "anonymous",
            "display_name": "Nicht angemeldet",
            "role": "anonymous",
            "permissions": [],
            "is_fallback": False,
            "auth_enabled": True,
        }

    fb = auth_service.get_fallback_admin()
    fb["auth_enabled"] = is_enabled
    return fb


def require_admin(request: Request) -> Dict[str, Any]:
    """Rollenzaun fuer destruktive Admin-Routen."""
    user = get_current_user_from_request(request)
    if user.get("role") != "admin":
        raise HTTPException(
            status_code=403,
            detail="Nur Administratoren duerfen diese Aktion ausfuehren "
                   f"(erkannte Rolle: {user.get('role') or 'unbekannt'}).",
        )
    if user.get("is_service"):
        # R3-04-01: auch eine qua User-Objekt gesetzte Admin-Rolle reicht für
        # Service-Principals nicht — zusätzlich admin_full + verifizierte Claims.
        scopes = {str(s).strip().lower() for s in (user.get("permissions") or [])}
        if not user.get("claims_verified") or "admin_full" not in scopes:
            raise HTTPException(
                status_code=403,
                detail="Service-Token ohne verifizierten admin_full-Scope darf keine Admin-Aktion ausfuehren.",
            )
    return user


def require_operator_or_admin(request: Request) -> Dict[str, Any]:
    """Rollenzaun fuer schreibende Fach-Routen: sperrt 'viewer' und 'anonymous'."""
    user = get_current_user_from_request(request)
    if user.get("role") not in ("admin", "operator"):
        raise HTTPException(
            status_code=403,
            detail="Keine Schreibberechtigung fuer diese Aktion "
                   f"(erkannte Rolle: {user.get('role') or 'unbekannt'}).",
        )
    return user


@router.get("/api/auth/status")
def api_auth_status():
    return {
        "status": "success",
        "auth_enabled": auth_service.is_auth_enabled()
    }


@router.post("/api/auth/toggle")
def api_auth_toggle(request: Request, payload: AuthToggleRequest = Body(...)):
    data = payload.model_dump()
    curr = get_current_user_from_request(request)
    if curr.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Nur Administratoren dürfen den Authentifizierungsmodus ändern.")
    enabled = bool(data.get("enabled", False))
    s = _load_json_helper(SETTINGS_FILE, {})
    if "auth" not in s or not isinstance(s["auth"], dict):
        s["auth"] = {}
    s["auth"]["enabled"] = enabled
    s["auth"]["mode"] = "multi_user" if enabled else "single_user"
    _save_json_helper(SETTINGS_FILE, s)

    repo_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    alt_paths = [
        os.path.join(repo_root, "agent_workspace", "settings.json"),
        "/app/agent_workspace/settings.json",
        os.path.join(repo_root, "settings.json"),
        "/app/settings.json",
    ]
    for alt in alt_paths:
        try:
            if os.path.exists(alt) and os.path.abspath(alt) != os.path.abspath(SETTINGS_FILE):
                alt_s = _load_json_helper(alt, {})
                if "auth" not in alt_s or not isinstance(alt_s["auth"], dict):
                    alt_s["auth"] = {}
                alt_s["auth"]["enabled"] = enabled
                alt_s["auth"]["mode"] = s["auth"]["mode"]
                _save_json_helper(alt, alt_s)
        except Exception as exc:
            logger.warning(f"[Auth] Spiegel-Sync fuer {alt} fehlgeschlagen: {exc}")
    return {
        "status": "success",
        "auth_enabled": enabled,
        "mode": s["auth"]["mode"],
        "message": "Multi-User-Modus aktiviert." if enabled else "Einzelplatz-Modus aktiviert (keine Anmeldung erforderlich)."
    }


@router.get("/api/auth/me")
def api_auth_me(request: Request):
    user = get_current_user_from_request(request)
    return {
        "status": "success",
        "user": user,
        "auth_enabled": auth_service.is_auth_enabled()
    }


def _is_trusted_proxy_peer(request: Request) -> bool:
    """True nur fuer lokal vorgeschaltete oder explizit erlaubte Proxys (z. B. Tailscale Serve)."""
    import ipaddress

    peer_raw = str(request.client.host if request is not None and request.client else "").strip().lower()
    if not peer_raw:
        return False
    explicit = str(os.environ.get("ARCHON_TRUSTED_PROXIES") or "").strip()
    rate_limit_raw = str(os.environ.get("ARCHON_RATE_LIMIT_TRUSTED_PROXIES") or "").strip()
    raw_entries: List[str] = []
    if explicit:
        raw_entries.extend(item.strip().lower() for item in explicit.split(",") if item.strip())
    else:
        raw_entries.extend(["127.0.0.1", "::1", "localhost"])
    if rate_limit_raw:
        raw_entries.extend(item.strip().lower() for item in rate_limit_raw.split(",") if item.strip())
    try:
        from backend.passkey_hitl import get_stored_mobile_access

        raw_entries.extend(get_stored_mobile_access()["trusted_proxies"])
    except Exception:
        pass
    entries: List[str] = []
    for item in raw_entries:
        entry = str(item or "").strip().lower()
        if not entry:
            continue
        if re.fullmatch(r"[a-z][a-z0-9_-]*", entry) and entry != "localhost":
            entries.extend(_resolve_proxy_name(entry))
        else:
            entries.append(entry)
    if peer_raw == "localhost":
        return "localhost" in entries
    try:
        peer_ip = ipaddress.ip_address(peer_raw)
    except ValueError:
        return False
    for entry in entries:
        if entry == "localhost":
            continue
        try:
            if peer_ip in ipaddress.ip_network(entry, strict=False):
                return True
        except ValueError:
            continue
    return False


def _is_https_request(request: Request) -> bool:
    """HTTPS-Erkennung: direktes TLS oder X-Forwarded-Proto nur vom vertrauten Proxy."""
    if request is None:
        return False
    if str(getattr(getattr(request, "url", None), "scheme", "") or "").lower() == "https":
        return True
    if not _is_trusted_proxy_peer(request):
        return False
    raw_proto = str(request.headers.get("x-forwarded-proto", "") or "")
    hops = [part.strip().lower() for part in raw_proto.split(",") if part.strip()]
    return bool(hops and hops[-1] == "https")


@router.post("/api/auth/login")
def api_auth_login(request: Request, payload: AuthLoginRequest = Body(...)):
    data = payload.model_dump()
    username = data.get("username", "")
    password = data.get("password", "")
    client_ip = _client_ip(request) if request.client else ""
    user_agent = request.headers.get("user-agent", "")
    try:
        session = auth_service.authenticate(username, password, ip_address=client_ip, user_agent=user_agent)
    except PermissionError as lock_err:
        raise HTTPException(status_code=429, detail=str(lock_err)) from lock_err
    if not session:
        # login_failed wird zentral in auth_service.authenticate/_record_failed_login
        # signiert (deckt auch Nicht-HTTP-Callers ab) — hier kein Doppel-Event.
        raise HTTPException(status_code=401, detail="Ungültiger Benutzername oder falsches Passwort.")
    _audit_auth_event(
        "login_success", actor=str(session.get("user", {}).get("username") or username),
        request=request,
        user_id=str(session.get("user", {}).get("id") or ""),
        role=str(session.get("user", {}).get("role") or ""),
        reason="credentials_valid",
    )
    res = JSONResponse(content={"status": "success", **session})
    is_https = _is_https_request(request)
    res.set_cookie(
        key="archon_session",
        value=session["token"],
        max_age=86400 * 30,
        httponly=True,
        samesite="lax",
        secure=is_https,
    )
    return res


@router.post("/api/auth/logout")
def api_auth_logout(request: Request):
    token = request.cookies.get("archon_session") or request.headers.get("x-archon-session", "")
    if not token:
        auth_hdr = request.headers.get("authorization", "")
        if auth_hdr.lower().startswith("bearer "):
            token = auth_hdr[7:].strip()
    if token:
        auth_service.logout(token)
    actor = "unknown"
    user_id = ""
    try:
        curr = get_current_user_from_request(request)
        actor = str(curr.get("username") or curr.get("id") or "unknown")
        user_id = str(curr.get("id") or "")
    except Exception as exc:
        logger.debug(f"[Auth] Logout-Aktor nicht lesbar: {exc}")
    _audit_auth_event(
        "logout", actor=actor, request=request,
        user_id=user_id, reason="explicit_logout",
    )
    res = JSONResponse(content={"status": "success", "message": "Erfolgreich abgemeldet."})
    res.delete_cookie(key="archon_session")
    return res


@router.get("/api/auth/users")
def api_auth_list_users(request: Request):
    curr = get_current_user_from_request(request)
    if curr.get("role") not in ("admin", "operator"):
        return {"status": "success", "users": [curr]}
    return {"status": "success", "users": auth_service.list_users()}


@router.post("/api/auth/users")
def api_auth_create_user(request: Request, payload: AuthCreateUserRequest = Body(...)):
    data = payload.model_dump()
    curr = get_current_user_from_request(request)
    if curr.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Nur Administratoren dürfen neue Benutzer anlegen.")
    try:
        new_u = auth_service.create_user(
            username=data["username"],
            password=data["password"],
            role=data.get("role", "operator"),
            display_name=data.get("display_name", ""),
            email=data.get("email", "")
        )
        _audit_auth_event(
            "user_created", actor=str(curr.get("username") or curr.get("id") or "admin"),
            request=request,
            user_id=str(new_u.get("id") or ""), role=str(new_u.get("role") or ""),
            target_username=str(new_u.get("username") or ""), reason="admin_created_user",
        )
        return {"status": "success", "user": new_u}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.patch("/api/auth/users/{user_id}")
def api_auth_update_user(user_id: str, request: Request, payload: AuthUpdateUserRequest = Body(...)):
    data = payload.model_dump()
    curr = get_current_user_from_request(request)
    if curr.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Nur Administratoren dürfen Benutzerrollen anpassen.")
    try:
        updated = auth_service.update_user(
            user_id=user_id,
            role=data.get("role"),
            display_name=data.get("display_name"),
            email=data.get("email"),
            is_active=data.get("is_active")
        )
        _audit_auth_event(
            "role_changed" if data.get("role") else "user_updated",
            actor=str(curr.get("username") or curr.get("id") or "admin"),
            request=request,
            user_id=str(updated.get("id") or user_id),
            role=str(updated.get("role") or ""),
            reason="admin_updated_user",
        )
        return {"status": "success", "user": updated}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


class AuthTelegramChannelRequest(BaseModel):
    telegram_chat_id: str = ""
    telegram_bot_token: Optional[str] = None


@router.post("/api/auth/users/{user_id}/telegram")
def api_auth_set_user_telegram_channel(
    user_id: str,
    request: Request,
    payload: AuthTelegramChannelRequest = Body(...),
):
    """M95: Hinterlegt benutzerspezifische Telegram-Chat-ID (optional eigener Bot-Token)."""
    curr = get_current_user_from_request(request)
    if not curr or curr.get("id") in (None, "", "usr_anonymous"):
        raise HTTPException(status_code=401, detail="Nicht angemeldet.")
    is_self = str(curr.get("id") or "") == str(user_id) or str(curr.get("username") or "").lower() == str(user_id).lower()
    if not is_self and curr.get("role") != "admin":
        raise HTTPException(
            status_code=403,
            detail="Nur der Benutzer selbst oder ein Administrator darf den Telegram-Kanal aendern.",
        )
    try:
        updated = auth_service.set_user_telegram_channel(
            user_identifier=user_id,
            telegram_chat_id=payload.telegram_chat_id,
            telegram_bot_token=payload.telegram_bot_token,
        )
        _audit_auth_event(
            "telegram_channel_updated",
            actor=str(curr.get("username") or curr.get("id") or "admin"),
            request=request,
            user_id=str(updated.get("id") or user_id),
            role=str(updated.get("role") or ""),
            reason="self" if is_self else "admin_updated_telegram_channel",
        )
        return {"status": "success", "user": updated}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/api/auth/change-password")
def api_auth_change_password(request: Request, payload: AuthChangePasswordRequest = Body(...)):
    """Passwort ändern: eigener Account (mit aktuellem Passwort) oder als Admin für andere."""
    data = payload.model_dump()
    curr = get_current_user_from_request(request)
    if not curr or curr.get("id") in (None, "", "usr_anonymous"):
        raise HTTPException(status_code=401, detail="Nicht angemeldet.")

    target_id = str(data.get("user_id") or curr.get("id")).strip()
    new_pw = str(data.get("new_password") or "")
    if len(new_pw) < 8:
        raise HTTPException(status_code=400, detail="Das neue Passwort muss mindestens 8 Zeichen haben.")

    is_self = (target_id == curr.get("id"))
    if is_self:
        current_pw = str(data.get("current_password") or "")
        if not auth_service.verify_password(curr.get("username", ""), current_pw):
            raise HTTPException(status_code=400, detail="Das aktuelle Passwort ist falsch.")
    elif curr.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Nur Administratoren dürfen fremde Passwörter ändern.")

    try:
        ok = auth_service.change_password(target_id, new_pw)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    if not ok:
        raise HTTPException(status_code=404, detail="Benutzer nicht gefunden.")

    _audit_auth_event(
        "password_changed", actor=str(curr.get("username") or curr.get("id") or "unknown"),
        request=request, user_id=str(target_id), reason="self" if is_self else "admin_reset",
    )
    return {
        "status": "success",
        "message": "Passwort geändert.",
        "relogin_required": is_self,
    }


@router.delete("/api/auth/users/{user_id}")
def api_auth_delete_user(user_id: str, request: Request):
    curr = get_current_user_from_request(request)
    if curr.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Nur Administratoren dürfen Benutzer löschen.")
    try:
        auth_service.delete_user(user_id)
        _audit_auth_event(
            "user_deleted", actor=str(curr.get("username") or curr.get("id") or "admin"),
            request=request, user_id=str(user_id), reason="admin_deleted_user",
        )
        return {"status": "success", "message": "Benutzer gelöscht."}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


def _resolve_target_passkey_user(request: Request, explicit_user_id: Optional[str] = None) -> tuple[str, str]:
    curr = get_current_user_from_request(request)
    if auth_service.is_auth_enabled() and curr.get("role") == "anonymous":
        raise HTTPException(status_code=401, detail="Authentifizierung für Passkey-Verwaltung erforderlich.")
    curr_id = str(curr.get("id") or curr.get("username") or "admin")
    curr_name = str(curr.get("username") or curr_id)
    target_id = str(explicit_user_id or curr_id).strip() or curr_id
    if target_id != curr_id and curr.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Nur Administratoren dürfen Passkeys anderer Benutzer verwalten.")
    return target_id, curr_name


def _loopback_identity_fallback(
    origin_hdr: str,
    host_hdr: str,
    scheme: str,
) -> Optional[tuple[str, str]]:
    """Erlaubt localhost/127.0.0.1/::1 samt Port, wenn keine Env-Identitaet gesetzt ist."""
    from urllib.parse import urlparse

    host_name = (urlparse(f"http://{host_hdr}").hostname or "").strip().lower() if host_hdr else ""
    if host_name not in {"localhost", "127.0.0.1", "::1"}:
        return None
    if origin_hdr:
        parsed_origin = urlparse(origin_hdr)
        if (parsed_origin.hostname or "").strip().lower() != host_name:
            return None
    eff_scheme = scheme if scheme in ("http", "https") else "http"
    return host_name, f"{eff_scheme}://{host_hdr.strip().lower()}"


def _request_rp_id_and_origin(request: Request) -> tuple[str, Optional[str]]:
    """R3-04-04/HIGH + Paket 1: WebAuthn-Parameter aus serverseitiger SSOT.

    Bei gesetzter ``ARCHON_PASSKEY_ORIGINS``-Allowlist oder gespeicherten
    ``mobile_origins`` waehlt die Anfrage ausschliesslich aus dieser festen
    Liste aus; unbekannte Adressen werden hart mit 403 abgelehnt.
    """
    from backend.passkey_hitl import (
        get_stored_mobile_access,
        passkey_server_identity,
        resolve_passkey_identity,
        trusted_passkey_hosts,
    )

    env_origins = str(os.environ.get("ARCHON_PASSKEY_ORIGINS") or "").strip()
    env_single = bool(
        str(os.environ.get("ARCHON_PASSKEY_RP_ID") or "").strip()
        or str(os.environ.get("ARCHON_PASSKEY_ORIGIN") or "").strip()
    )
    stored_mobile = get_stored_mobile_access()["mobile_origins"]
    if env_origins or stored_mobile:
        origin_hdr = str((request.headers.get("origin") or "") if request is not None else "").strip()
        host_hdr = str((request.headers.get("host") or "") if request is not None else "").strip()
        if request is not None and _is_trusted_proxy_peer(request):
            xf_host = str(request.headers.get("x-forwarded-host") or "").strip()
            if xf_host and not host_hdr:
                host_hdr = xf_host.split(",")[-1].strip()
        scheme = "https" if _is_https_request(request) else "http"
        try:
            return resolve_passkey_identity(
                origin_header=origin_hdr,
                host_header=host_hdr,
                scheme=scheme,
            )
        except ValueError as exc:
            if not env_origins and not env_single:
                loopback = _loopback_identity_fallback(origin_hdr, host_hdr, scheme)
                if loopback is not None:
                    return loopback
            raise HTTPException(status_code=403, detail=str(exc)) from exc

    rp_id, origin = passkey_server_identity()
    raw_host = str((request.headers.get("host") or "") if request is not None else "").strip()
    host_name = raw_host.rsplit(":", 1)[0].strip().lower() if raw_host else ""
    # Loopback-Default ohne Env-Identität: RP-ID/Origin nur aus allowlisted Loopback-Host ableiten (sonst Browser-„invalid domain“); fremde Hosts bleiben SSOT (R3-04-04).
    if not env_single and host_name.strip("[]") in {"localhost", "127.0.0.1", "::1"}:
        scheme = str(getattr(getattr(request, "url", None), "scheme", "") or "http").lower()
        return host_name.strip("[]"), f"{scheme if scheme in ('http', 'https') else 'http'}://{raw_host.strip().lower()}"
    if host_name and host_name not in trusted_passkey_hosts():
        logger.warning(
            "[Auth] WebAuthn: nicht vertrauenswürdiger Host-Header %s — SSOT %s/%s unverändert verwendet.",
            host_name, rp_id, origin,
        )
    return rp_id, origin


@router.get("/api/auth/passkey/config")
def api_get_passkey_config(request: Request, user_id: Optional[str] = None):
    from backend.passkey_hitl import get_user_passkey_config
    target_id, _ = _resolve_target_passkey_user(request, user_id)
    return {"status": "success", **get_user_passkey_config(target_id)}


@router.post("/api/auth/passkey/config")
def api_update_passkey_config(request: Request, payload: PasskeyConfigRequest = Body(...)):
    data = payload.model_dump()
    from backend.passkey_hitl import (
        consume_hitl_proof_token,
        is_disable_protected,
        update_user_passkey_config,
    )
    target_id, _ = _resolve_target_passkey_user(request, data.get("user_id"))
    if data.get("enabled") is False and is_disable_protected(target_id):
        proof = str(data.get("passkey_proof_token") or request.headers.get("x-passkey-proof") or "").strip()
        if not proof or not consume_hitl_proof_token(
            proof, target_id, "system",
            action="Passkey-HITL deaktivieren", resource=target_id,
        ):
            raise HTTPException(status_code=403, detail="Passkey-Verifizierung erforderlich, um die Passkey-Pflicht auszuschalten. Bitte die Seite neu laden und mit dem Passkey bestaetigen.")
    cfg = update_user_passkey_config(
        target_id,
        enabled=data.get("enabled"),
        scope=data.get("scope"),
        categories=data.get("categories"),
    )
    return {"status": "success", **cfg}


@router.post("/api/auth/passkey/register/options")
def api_passkey_register_options(request: Request, payload: PasskeyRegisterOptionsRequest = Body(default=PasskeyRegisterOptionsRequest())):
    """PUBLIC-ALLOWED Registrierungs-Route (nur normale Session-Auth, KEIN Step-up).

    is_passkey_required() darf hier niemals angewendet werden — sonst Lockout
    bei der Erstregistrierung.
    """
    data = payload.model_dump()
    from backend.passkey_hitl import create_registration_options
    target_id, curr_name = _resolve_target_passkey_user(request, data.get("user_id"))
    rp_id, _ = _request_rp_id_and_origin(request)
    username = str(data.get("username") or curr_name or target_id)
    opts = create_registration_options(target_id, username, rp_id)
    return {"status": "success", "options": opts}


@router.post("/api/auth/passkey/register/verify")
def api_passkey_register_verify(request: Request, payload: PasskeyRegisterVerifyRequest = Body(...)):
    data = payload.model_dump()
    from backend.passkey_hitl import (
        consume_hitl_proof_token,
        get_user_passkey_config,
        is_additional_passkey_registration_protected,
        verify_and_store_registration,
    )
    target_id, _ = _resolve_target_passkey_user(request, data.get("user_id"))
    existing_cfg = get_user_passkey_config(target_id)
    # Registrierungs-Route: bewusst NICHT is_passkey_required() — die
    # Erstregistrierung (keine Credentials) bleibt immer moeglich.
    if (existing_cfg.get("credentials") or []) and is_additional_passkey_registration_protected(target_id):
        proof = str(data.get("passkey_proof_token") or request.headers.get("x-passkey-proof") or "").strip()
        if not proof or not consume_hitl_proof_token(
            proof, target_id, "system",
            action="Weiteren Passkey registrieren", resource=target_id,
        ):
            raise HTTPException(
                status_code=403,
                detail="Passkey-Verifizierung erforderlich, um einen weiteren Passkey zu registrieren. Passkey-Registrierung erforderlich: /api/auth/passkey/register/options",
            )
    _, origin = _request_rp_id_and_origin(request)
    try:
        cfg = verify_and_store_registration(
            user_id=target_id,
            credential_id=str(data.get("id") or ""),
            client_data_b64=str(data.get("clientDataJSON") or ""),
            public_key_spki_b64=str(data.get("publicKeySpki") or ""),
            alg=int(data.get("alg", -7)),
            label=str(data.get("label") or "Passkey"),
            expected_origin=origin,
            authenticator_data_b64=str(data.get("authenticatorData") or ""),
            attestation_object_b64=str(data.get("attestationObject") or ""),
        )
        return {"status": "success", **cfg}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.delete("/api/auth/passkey/credentials/{cred_id}")
def api_passkey_delete_credential(cred_id: str, request: Request, user_id: Optional[str] = None):
    from backend.passkey_hitl import (
        consume_hitl_proof_token,
        delete_user_credential,
        is_passkey_required,
    )
    target_id, _ = _resolve_target_passkey_user(request, user_id)
    if is_passkey_required(target_id, "system"):
        proof = str(request.headers.get("x-passkey-proof") or request.query_params.get("passkey_proof_token") or "").strip()
        if not proof or not consume_hitl_proof_token(
            proof, target_id, "system",
            action="Passkey entfernen", resource=f"{target_id}:{cred_id}",
        ):
            raise HTTPException(status_code=403, detail="Passkey-Verifizierung erforderlich, um Passkey-Zugangsdaten zu loeschen. Passkey-Registrierung erforderlich: /api/auth/passkey/register/options")
    cfg = delete_user_credential(target_id, cred_id)
    return {"status": "success", **cfg}


def _resolve_hitl_content_hash(data: Dict[str, Any]) -> str:
    import hmac as _hmac

    client_ch = str(data.get("content_hash") or "").strip().lower()
    task_id = str(data.get("task_id") or "").strip()
    request_id = str(data.get("request_id") or "").strip()
    resource = str(data.get("resource") or "").strip()
    action_label = str(data.get("action_label") or "").strip()
    needs_hash = bool(task_id or request_id or (resource and action_label.startswith("Gate-Freigabe ")))
    server_ch = ""
    try:
        from backend.approval_content_hash import (
            resolve_decision_content_hash,
            resolve_request_content_hash,
        )

        if task_id:
            server_ch = resolve_decision_content_hash(task_id)
        elif request_id:
            server_ch = resolve_request_content_hash(request_id)
        elif resource and action_label.startswith("Gate-Freigabe "):
            server_ch = resolve_request_content_hash(resource)
    except Exception as exc:
        if needs_hash:
            raise HTTPException(
                status_code=503,
                detail={
                    "code": "content_hash_unavailable",
                    "message": "Inhalts-Prüfwert konnte nicht berechnet werden.",
                },
            ) from exc
        server_ch = ""
    if needs_hash and not server_ch:
        raise HTTPException(
            status_code=409,
            detail={
                "code": "content_hash_unavailable",
                "message": "Inhalts-Prüfwert der Freigabe nicht ermittelbar — bitte neu laden.",
            },
        )
    if client_ch and server_ch and not _hmac.compare_digest(client_ch, server_ch):
        raise HTTPException(
            status_code=409,
            detail={
                "code": "content_changed",
                "message": "Der Inhalt dieser Freigabe hat sich geändert. Bitte neu laden und erneut freigeben.",
                "content_hash": server_ch,
            },
        )
    return server_ch or client_ch


@router.post("/api/auth/passkey/hitl/options")
def api_passkey_hitl_options(request: Request, payload: PasskeyHitlOptionsRequest = Body(default=PasskeyHitlOptionsRequest())):
    data = payload.model_dump()
    from backend.passkey_hitl import create_hitl_assertion_options, is_passkey_required
    target_id, _ = _resolve_target_passkey_user(request, data.get("user_id"))
    category = str(data.get("category") or "all")
    content_hash = _resolve_hitl_content_hash(data)
    if not is_passkey_required(target_id, category) and not data.get("force"):
        return {"status": "success", "required": False, "content_hash": content_hash}
    rp_id, origin = _request_rp_id_and_origin(request)
    try:
        opts = create_hitl_assertion_options(
            target_id,
            rp_id,
            category=category,
            action_label=str(data.get("action_label") or ""),
            resource=str(data.get("resource") or ""),
            expected_origin=origin,
            content_hash=content_hash,
        )
        return {"status": "success", "required": True, "options": opts, "content_hash": content_hash}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/api/auth/passkey/hitl/verify")
def api_passkey_hitl_verify(request: Request, payload: PasskeyHitlVerifyRequest = Body(...)):
    data = payload.model_dump()
    from backend.agent_authenticator import hardware_key_enforced
    from backend.passkey_hitl import is_trusted_hardware_credential, verify_hitl_assertion
    target_id, _ = _resolve_target_passkey_user(request, data.get("user_id"))
    if hardware_key_enforced(target_id) and not is_trusted_hardware_credential(target_id, str(data.get("id") or "")):
        raise HTTPException(status_code=403, detail="Eingestellt ist: nur geprüfte Hardware-Schlüssel. Bitte den USB- oder NFC-Schlüssel benutzen.")
    _, origin = _request_rp_id_and_origin(request)
    try:
        proof = verify_hitl_assertion(
            user_id=target_id,
            credential_id=str(data.get("id") or ""),
            client_data_b64=str(data.get("clientDataJSON") or ""),
            authenticator_data_b64=str(data.get("authenticatorData") or ""),
            signature_b64=str(data.get("signature") or ""),
            expected_origin=origin,
        )
        return {"status": "success", "proof": proof}
    except Exception as exc:
        raise HTTPException(status_code=403, detail=str(exc))


class AgentAuthPolicyRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    profile: Optional[str] = None
    hardware_key_only: Optional[bool] = None
    challenge_ttl_seconds: Optional[int] = None
    extra_categories: Optional[List[str]] = None


class AgentAuthChallengeRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    agent_id: str = "agent"
    on_behalf_of: str = ""
    action_category: str = "destructive_actions"
    tool_name: str = ""
    target: str = ""
    payload_hash: str = ""


class AgentAuthVerifyRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    challenge_id: str
    signed_action_hash: str
    credential_id: str = ""
    clientDataJSON: str = ""
    authenticatorData: str = ""
    signature: str = ""


@router.get("/api/auth/agent-authenticator/policy")
def api_get_agent_authenticator_policy():
    """M66 Phase 1: Liefert das aktive FIDO2/Hardware-Schutzprofil (off/guard/strict/paranoid)."""
    from backend.agent_authenticator import get_authenticator_policy

    return {"status": "success", "policy": get_authenticator_policy()}


@router.post("/api/auth/agent-authenticator/policy")
def api_save_agent_authenticator_policy(
    request: Request,
    payload: AgentAuthPolicyRequest = Body(...),
):
    """M66 Phase 1: Speichert Schutz-Stufe & USB/NFC Hardware-Key-Zwang (Admin-geschuetzt)."""
    from archon.routers._rbac import require_admin_or_503
    from backend.agent_authenticator import (
        PROTECTION_PROFILES,
        get_authenticator_policy,
        has_trusted_hardware_key,
        save_authenticator_policy,
        weakens_policy,
    )
    from backend.passkey_hitl import (
        consume_hitl_proof_token,
        get_user_passkey_config,
        is_additional_passkey_registration_protected,
    )

    require_admin_or_503(request)
    user_id, _ = _resolve_target_passkey_user(request)
    current = get_authenticator_policy()
    requested = PROTECTION_PROFILES.get(str(payload.profile or "").strip().lower())
    # Nicht in eine Sperre laufen: erst Schluessel, dann hoehere Stufe.
    if requested and requested["level"] > current["level"] and not get_user_passkey_config(user_id)["has_credentials"]:
        raise HTTPException(status_code=409, detail="Bitte zuerst einen Passkey registrieren. Sonst könntest du nichts mehr freigeben.")
    if payload.hardware_key_only and not current["hardware_key_only"] and not has_trusted_hardware_key(user_id):
        raise HTTPException(
            status_code=409,
            detail="Dafür fehlt ein geprüfter Hardware-Schlüssel. Bitte erst einen registrieren und seine Bauart in "
            "ARCHON_PASSKEY_AAGUID_ALLOWLIST eintragen.",
        )
    if weakens_policy(current, payload.model_dump()) and is_additional_passkey_registration_protected(user_id):
        proof = str(request.headers.get("x-passkey-proof") or "").strip()
        if not proof or not consume_hitl_proof_token(
            proof, user_id, "system", action="Schutzstufe senken", resource=user_id,
        ):
            raise HTTPException(status_code=403, detail="Passkey-Verifizierung erforderlich, um die Schutzstufe zu senken.")
    try:
        updated = save_authenticator_policy(
            profile=payload.profile,
            hardware_key_only=payload.hardware_key_only,
            challenge_ttl_seconds=payload.challenge_ttl_seconds,
            extra_categories=payload.extra_categories,
        )
        return {"status": "success", "policy": updated}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/api/auth/agent-authenticator/challenge")
def api_create_agent_authenticator_challenge(
    request: Request,
    payload: AgentAuthChallengeRequest = Body(...),
):
    """M66 Phase 1: Erzeugt eine aktionsgebundene FIDO2/Dynamic-Linking-Challenge (Admin-geschuetzt)."""
    from archon.routers._rbac import require_admin_or_503
    from backend.agent_authenticator import create_action_challenge

    require_admin_or_503(request)
    actor_obj = getattr(request.state, "user", None) or getattr(request.state, "auth_user", None)
    verified_actor = ""
    if isinstance(actor_obj, dict):
        verified_actor = str(
            actor_obj.get("username") or actor_obj.get("user_id") or actor_obj.get("sub") or ""
        ).strip()
    elif isinstance(actor_obj, str):
        verified_actor = actor_obj.strip()

    user_id, _ = _resolve_target_passkey_user(request)
    rp_id, origin = _request_rp_id_and_origin(request)
    try:
        challenge = create_action_challenge(
            agent_id=payload.agent_id,
            on_behalf_of=verified_actor or payload.on_behalf_of,
            action_category=payload.action_category,
            tool_name=payload.tool_name,
            target=payload.target,
            payload_hash=payload.payload_hash,
            user_id=user_id,
            rp_id=rp_id,
            origin=str(origin or ""),
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"status": "success", **challenge}


@router.post("/api/auth/agent-authenticator/verify")
def api_verify_agent_authenticator_action(
    request: Request,
    payload: AgentAuthVerifyRequest = Body(...),
):
    """M66 Phase 1: Verifiziert die aktionsgebundene Hardware-Signatur & schreibt Audit-Record (Admin-geschuetzt)."""
    from archon.routers._rbac import require_admin_or_503
    from backend.agent_authenticator import verify_and_record_action

    require_admin_or_503(request)
    user_id, _ = _resolve_target_passkey_user(request)
    _, origin = _request_rp_id_and_origin(request)
    res = verify_and_record_action(
        challenge_id=payload.challenge_id,
        signed_action_hash=payload.signed_action_hash,
        credential_id=payload.credential_id,
        user_id=user_id,
        client_data_b64=payload.clientDataJSON,
        authenticator_data_b64=payload.authenticatorData,
        signature_b64=payload.signature,
        origin=str(origin or ""),
    )
    if not res.get("verified"):
        raise HTTPException(status_code=403, detail=res)
    return {"status": "success", **res}


class MobileAccessConfigRequest(_AuthRequestBase):
    mobile_origins: List[str] = []
    trusted_proxies: List[str] = []


def _mobile_access_response() -> Dict[str, Any]:
    from backend.passkey_hitl import (
        build_mobile_access_env_snippet,
        get_stored_mobile_access,
        is_tailscale_installed,
        passkey_allowed_identities,
    )

    stored = get_stored_mobile_access()
    allowed = [
        {"rp_id": rp_id, "origin": origin}
        for rp_id, origin in passkey_allowed_identities()
    ]
    return {
        "status": "success",
        "allowed_identities": allowed,
        "auth_forced": bool(auth_service._must_force_auth()),
        "auth_enabled": bool(auth_service.is_auth_enabled()),
        "tailscale_installed": is_tailscale_installed(),
        "mobile_origins": stored["mobile_origins"],
        "trusted_proxies": stored["trusted_proxies"],
        "env_origins_configured": bool(str(os.environ.get("ARCHON_PASSKEY_ORIGINS") or "").strip()),
        "env_snippet": build_mobile_access_env_snippet(
            stored["mobile_origins"],
            stored["trusted_proxies"],
        ),
    }


@router.get("/api/auth/passkey/mobile-access")
def api_get_mobile_access(request: Request):
    """Status und Konfiguration fuer den sicheren mobilen Zugang (Admin-geschuetzt)."""
    _resolve_target_passkey_user(request)
    require_admin(request)
    return _mobile_access_response()


@router.put("/api/auth/passkey/mobile-access")
def api_put_mobile_access(
    request: Request,
    payload: MobileAccessConfigRequest = Body(...),
):
    """Speichert mobile Passkey-Origins und vertraute Proxy-IPs in passkey_hitl.json (Admin)."""
    _resolve_target_passkey_user(request)
    require_admin(request)
    from backend.passkey_hitl import save_mobile_access

    try:
        save_mobile_access(payload.mobile_origins, payload.trusted_proxies)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return _mobile_access_response()


# --- Web Push fuer Archon Mobil (Paket 3) ---
# Bewusst am Dateiende, damit die Include-Reihenfolge und erste Route
# (`/api/auth/status`) unveraendert bleiben (`test_d2_include_sequence.py`).

class MobilPushKeysRequest(_AuthRequestBase):
    p256dh: str = ""
    auth: str = ""


class MobilPushSubscribeRequest(_AuthRequestBase):
    endpoint: str
    keys: Optional[MobilPushKeysRequest] = None
    p256dh: str = ""
    auth: str = ""
    device_label: str = ""


class MobilPushPrefsRequest(_AuthRequestBase):
    enabled: Optional[bool] = None
    categories: Optional[Dict[str, bool]] = None


class MobilPushTestRequest(_AuthRequestBase):
    device_id: Optional[str] = None


def _extract_mobil_session_hash(request: Request) -> str:
    from backend.auth_service import _hash_session_token

    token = ""
    auth_hdr = str(request.headers.get("authorization") or "")
    if auth_hdr.lower().startswith("bearer "):
        token = auth_hdr[7:].strip()
    if not token:
        token = str(request.headers.get("x-archon-session") or "").strip()
    if not token:
        token = str(request.cookies.get("archon_session") or "").strip()
    if not token:
        return ""
    return _hash_session_token(token)


def _require_mobil_push_user(request: Request) -> tuple[Dict[str, Any], str]:
    user = get_current_user_from_request(request)
    auth_enabled = bool(auth_service.is_auth_enabled())
    if auth_enabled and str(user.get("role") or "") == "anonymous":
        raise HTTPException(status_code=401, detail="Nicht angemeldet.")
    uid = str(user.get("id") or user.get("username") or "").strip()
    if not uid:
        raise HTTPException(status_code=401, detail="Nicht angemeldet.")
    return user, _extract_mobil_session_hash(request)


@router.get("/api/mobil/push/status")
def api_mobil_push_status(request: Request):
    """Status, oeffentlicher VAPID-Schluessel, Zero-Egress-Hinweis und Geraeteliste."""
    from backend.notification_hub import get_notification_hub
    from backend.web_push import get_push_status

    user, sess_hash = _require_mobil_push_user(request)
    uid = str(user.get("id") or user.get("username"))
    try:
        quiet_active = bool(get_notification_hub().is_in_quiet_hours())
    except Exception:
        quiet_active = False
    return get_push_status(
        uid,
        current_session_hash=sess_hash,
        quiet_hours_active=quiet_active,
    )


@router.post("/api/mobil/push/subscribe")
def api_mobil_push_subscribe(
    request: Request,
    payload: MobilPushSubscribeRequest = Body(...),
):
    """Registriert eine Web-Push-Subscription gebunden an Nutzer und aktive Session."""
    from backend.web_push import is_zero_egress_strict, upsert_subscription

    user, sess_hash = _require_mobil_push_user(request)
    if is_zero_egress_strict():
        raise HTTPException(
            status_code=403,
            detail="Strenger Datenschutz (zero_egress_strict) ist aktiv. Web Push bleibt ausgeschaltet.",
        )
    if auth_service.is_auth_enabled() and not sess_hash:
        raise HTTPException(status_code=401, detail="Aktive Sitzung erforderlich.")
    uid = str(user.get("id") or user.get("username"))
    p256dh = (payload.keys.p256dh if payload.keys else "") or payload.p256dh
    auth_tok = (payload.keys.auth if payload.keys else "") or payload.auth
    try:
        device = upsert_subscription(
            user_id=uid,
            session_token_hash=sess_hash,
            endpoint=payload.endpoint,
            p256dh=p256dh,
            auth=auth_tok,
            device_label=payload.device_label,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"status": "success", "device": device}


@router.put("/api/mobil/push/preferences")
def api_mobil_push_preferences(
    request: Request,
    payload: MobilPushPrefsRequest = Body(...),
):
    """Speichert Push-Aktivierung und Kategorien fuer den angemeldeten Nutzer."""
    from backend.web_push import update_user_preferences

    user, _ = _require_mobil_push_user(request)
    uid = str(user.get("id") or user.get("username"))
    prefs = update_user_preferences(
        uid,
        enabled=payload.enabled,
        categories=payload.categories,
    )
    return {"status": "success", **prefs}


@router.post("/api/mobil/push/test")
def api_mobil_push_test(
    request: Request,
    payload: MobilPushTestRequest = Body(default=MobilPushTestRequest()),
):
    """Sendet eine sparsame Testmeldung an das gewaehlte Geraet oder alle Geraete des Nutzers."""
    from backend.web_push import send_notification_push

    user, _ = _require_mobil_push_user(request)
    uid = str(user.get("id") or user.get("username"))
    result = send_notification_push(
        who="Archon",
        kind="test",
        user_id=uid,
        device_id=payload.device_id or None,
        is_test=True,
    )
    return {"status": "blocked" if result.get("blocked_zero_egress") else "success", **result}


@router.delete("/api/mobil/push/devices/{device_id}")
def api_mobil_push_delete_device(device_id: str, request: Request):
    """Meldet ein Geraet ab: loescht Push-Subscription UND beendet dessen Session."""
    from backend.web_push import delete_device

    user, sess_hash = _require_mobil_push_user(request)
    uid = str(user.get("id") or user.get("username"))
    result = delete_device(uid, device_id, revoke_session=True)
    if not result.get("deleted"):
        raise HTTPException(status_code=404, detail="Gerät nicht gefunden.")
    is_current = bool(sess_hash and result.get("session_token_hash") == sess_hash)
    body = {
        "status": "success",
        "device_id": device_id,
        "deleted": True,
        "session_revoked": bool(result.get("session_revoked")),
        "is_current": is_current,
    }
    resp = JSONResponse(content=body)
    if is_current:
        resp.delete_cookie(key="archon_session")
    return resp


def _require_mobil_system_approver(request: Request) -> str:
    """Rollenzaun fuer Handy-Systembenachrichtigungen (nur admin/operator)."""
    from backend.needs_me_panel import is_agent_identity

    user = get_current_user_from_request(request)
    if bool(user.get("is_service")):
        raise HTTPException(status_code=403, detail="Service-Tokens duerfen diesen Endpunkt nicht nutzen.")
    role = str(user.get("role") or "").strip().lower()
    if role == "anonymous":
        raise HTTPException(status_code=401, detail="Nicht angemeldet.")
    if role not in {"admin", "operator"}:
        raise HTTPException(status_code=403, detail="Nur Administratoren oder Operatoren erlaubt.")
    actor = str(
        user.get("username") or user.get("user_id") or user.get("sub") or user.get("email") or ""
    ).strip()
    if not actor:
        raise HTTPException(status_code=401, detail="Nicht angemeldet.")
    if is_agent_identity(actor):
        raise HTTPException(status_code=403, detail="Agentenidentitaet nicht erlaubt.")
    return actor


@router.post("/api/mobil/system-notifications")
def api_mobil_post_system_notifications(
    request: Request,
    payload: Any = Body(...),
):
    """Nimmt gelesene Android-Systembenachrichtigungen als untrusted Daten entgegen."""
    from pydantic import ValidationError

    from backend import mobile_notifications

    actor = _require_mobil_system_approver(request)
    try:
        return mobile_notifications.validate_and_ingest(actor, payload)
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=exc.errors()) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/api/mobil/system-notifications")
def api_mobil_get_system_notifications(request: Request, limit: int = 50):
    """Liefert gespeicherte Handy-Benachrichtigungen des Nutzers als reine Daten."""
    from backend import mobile_notifications

    actor = _require_mobil_system_approver(request)
    return mobile_notifications.list_notifications(actor, limit=limit)


@router.delete("/api/mobil/system-notifications")
def api_mobil_delete_system_notifications(request: Request):
    """Loescht gespeicherte Handy-Benachrichtigungen des Nutzers sofort."""
    from backend import mobile_notifications

    actor = _require_mobil_system_approver(request)
    return mobile_notifications.delete_notifications(actor)

