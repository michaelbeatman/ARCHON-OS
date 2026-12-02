"""Service-Token-Ausstellung, HMAC-Scope-Verifikation und Datei-Loader (M8a/C8).

Ausgelagert aus ``main.py``. ``main.py`` re-exportiert alle Konstanten und
behaelt duenne Wrapper fuer ``_get_service_token``, ``_service_token_claims``
und ``_request_has_service_token``, damit bestehende Monkeypatches und der
D2c-Contract (``_request_has_service_token.__module__ == "main"``) unveraendert
bleiben.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import os
import time
from typing import Any, Callable, Dict, List, Optional

from fastapi import Request

logger = logging.getLogger("ArchonOS")

# M8a: Service-Tokens tragen signierte Scope-Claims ``<bearer>.<payload>.<sig>``
# mit domain-separatem HMAC gegen ``ARCHON_SERVICE_TOKEN_SCOPE_KEY``.
# Fehlt der Key, wird ein Claim-Token fail-closed abgelehnt. Reine Legacy-Bearer
# bleiben lesend kompatibel (``claims_verified=False``, nur ``read_only``).
_SERVICE_TOKEN_SCOPE_KEY_ENV = "ARCHON_SERVICE_TOKEN_SCOPE_KEY"
_SERVICE_TOKEN_CLAIM_ISSUER = "archon-service-token"
_SERVICE_TOKEN_SCOPES = ("read_only", "kanban_rw", "agent_execute", "admin_full")
_SERVICE_TOKEN_SCOPE_RANK = {scope: idx + 1 for idx, scope in enumerate(_SERVICE_TOKEN_SCOPES)}
_SERVICE_TOKEN_LEGACY_SCOPES = ["read_only"]
_SERVICE_TOKEN_SCOPE_DOMAIN = b"archon.service_token.scope.v1"


def _service_token_scope_allows(granted_scopes: List[str], required_scope: str) -> bool:
    """Scope-Hierarchie analog zum MCP-Gateway (admin_full > agent_execute > ...).

    H02: ein leerer ``required_scope`` ist KEIN Freibrief. Ohne explizite
    Anforderung gilt der geringste Scope ``read_only``; ein Token ohne
    verliehene Scopes wird deny-closed abgelehnt.
    """
    required = str(required_scope or "").strip().lower() or "read_only"
    clean = [str(s).strip().lower() for s in (granted_scopes or [])]
    if not clean:
        return False
    if "admin_full" in clean or required in clean:
        return True
    required_rank = _SERVICE_TOKEN_SCOPE_RANK.get(required, 99)
    granted_rank = max((_SERVICE_TOKEN_SCOPE_RANK.get(s, 0) for s in clean), default=0)
    return granted_rank >= required_rank


def _service_token_signing_key(signing_key: Optional[str] = None) -> str:
    key = str(signing_key or os.environ.get(_SERVICE_TOKEN_SCOPE_KEY_ENV) or "").strip()
    if not key:
        raise RuntimeError(
            _SERVICE_TOKEN_SCOPE_KEY_ENV
            + " fehlt — Service-Token-Scopes können nicht signiert werden."
        )
    return key


def _service_token_signature(bearer: str, payload_b64: str, key: str) -> str:
    domain_key = hmac.new(
        key.encode("utf-8"), _SERVICE_TOKEN_SCOPE_DOMAIN, hashlib.sha256
    ).digest()
    signing_input = (bearer + "." + payload_b64).encode("utf-8")
    digest = hmac.new(domain_key, signing_input, hashlib.sha256).digest()
    return base64.urlsafe_b64encode(digest).decode("ascii").rstrip("=")


def _issue_service_token(
    bearer: str,
    scopes: List[str],
    *,
    tenant_id: str = "",
    signing_key: Optional[str] = None,
) -> str:
    """Issuer für Service-Token mit signierten, geprüften Scope-Claims."""
    clean_bearer = str(bearer or "").strip()
    if not clean_bearer:
        raise ValueError("Service-Token ohne Bearer-Wert darf nicht ausgestellt werden.")
    key = _service_token_signing_key(signing_key)
    clean_scopes = sorted(
        {
            str(s).strip().lower()
            for s in (scopes or [])
            if str(s).strip().lower() in _SERVICE_TOKEN_SCOPES
        }
    )
    if not clean_scopes:
        raise ValueError("Service-Token ohne gültigen Scope darf nicht ausgestellt werden.")
    payload = {
        "v": 1,
        "iss": _SERVICE_TOKEN_CLAIM_ISSUER,
        "scopes": clean_scopes,
        "tenant_id": str(tenant_id or "").strip(),
        "iat": int(time.time()),
    }
    raw = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    payload_b64 = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    return (
        clean_bearer
        + "."
        + payload_b64
        + "."
        + _service_token_signature(clean_bearer, payload_b64, key)
    )


def _verify_service_token_claims(
    token: str, signing_key: Optional[str] = None
) -> Dict[str, Any]:
    """Prüft Scope-Claims eines Service-Tokens; nie blind den Payload-Text glauben."""
    result: Dict[str, Any] = {
        "verified": False,
        "claims_verified": False,
        "legacy": False,
        "scopes": [],
        "tenant_id": "",
        "reason": "",
    }
    raw_token = str(token or "").strip()
    if not raw_token:
        result["reason"] = "empty_token"
        return result
    if raw_token.count(".") < 2:
        result.update(
            {
                "verified": True,
                "legacy": True,
                "scopes": list(_SERVICE_TOKEN_LEGACY_SCOPES),
                "reason": "legacy_plain_token",
            }
        )
        return result
    bearer, payload_b64, signature = raw_token.rsplit(".", 2)
    if not bearer or not payload_b64 or not signature:
        result["reason"] = "malformed_token"
        return result
    try:
        key = _service_token_signing_key(signing_key)
    except RuntimeError:
        result["reason"] = "signing_key_missing"
        return result
    expected = _service_token_signature(bearer, payload_b64, key)
    if not hmac.compare_digest(signature, expected):
        result["reason"] = "invalid_signature"
        return result
    try:
        padded = payload_b64 + "=" * (-len(payload_b64) % 4)
        payload = json.loads(
            base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8")
        )
    except Exception:
        result["reason"] = "invalid_payload"
        return result
    if not isinstance(payload, dict):
        result["reason"] = "invalid_payload"
        return result
    if (
        int(payload.get("v") or 0) != 1
        or str(payload.get("iss") or "") != _SERVICE_TOKEN_CLAIM_ISSUER
    ):
        result["reason"] = "invalid_claim_metadata"
        return result
    scopes = payload.get("scopes")
    if (
        not isinstance(scopes, list)
        or not scopes
        or any(str(s).strip().lower() not in _SERVICE_TOKEN_SCOPES for s in scopes)
    ):
        result["reason"] = "invalid_scopes"
        return result
    result.update(
        {
            "verified": True,
            "claims_verified": True,
            "scopes": [str(s).strip().lower() for s in scopes],
            "tenant_id": str(payload.get("tenant_id") or "").strip(),
        }
    )
    return result


def _read_service_token_file(path: str) -> str:
    """Liest den Service-Token aus einer Datei (ausgelagert fuer Tests/Audit)."""
    with open(path, "r", encoding="utf-8") as f:
        return f.read().strip()


def _record_service_token_read_error(path: str, exc: BaseException) -> None:
    """C8 (07-06): Lesefehler des Service-Tokens NIE stumm verschlucken."""
    logger.error(
        f"[ServiceToken] Token-Datei nicht lesbar ({path}): {type(exc).__name__}: {exc}"
    )
    try:
        from backend.audit_log import _require_audit_event

        _require_audit_event(
            category="auth",
            action="service_token_read_error",
            agent_id="system",
            payload={"path": str(path), "error": f"{type(exc).__name__}: {exc}"},
        )
    except Exception as audit_exc:
        logger.error(
            f"[ServiceToken] Audit service_token_read_error fehlgeschlagen: {audit_exc}"
        )


def resolve_service_token(
    *,
    cache: Dict[str, Any],
    repo_root: str,
    read_fn: Callable[[str], str] = _read_service_token_file,
    error_fn: Callable[[str, BaseException], None] = _record_service_token_read_error,
) -> str:
    """Service-Token für interne Automaten (n8n, Adapter). Env hat Vorrang, sonst Datei."""
    now = time.time()
    cached_token = str(cache.get("token") or "")
    if cached_token and (now - float(cache.get("ts") or 0.0)) < 30.0:
        return cached_token
    tok = (os.environ.get("ARCHON_SERVICE_TOKEN") or "").strip()
    if not tok:
        for path in (
            "/app/data/.archon_service_token",
            os.path.join(repo_root, "data", ".archon_service_token"),
        ):
            try:
                tok = read_fn(path)
                if tok:
                    break
            except FileNotFoundError:
                continue
            except Exception as exc:
                error_fn(path, exc)
                continue
    if tok:
        cache.update({"ts": now, "token": tok})
    return tok


def verify_request_service_token(
    request: Request,
    required_scope: str = "",
    *,
    get_token_fn: Callable[[], str],
    claims_fn: Callable[[Optional[str]], Dict[str, Any]],
    scope_allows_fn: Callable[[List[str], str], bool] = _service_token_scope_allows,
) -> bool:
    """Prüft den Service-Token inklusive signierter Scope-Claims (M8a)."""
    expected = get_token_fn()
    provided = request.headers.get("x-archon-service-token", "")
    if not expected or not provided:
        return False
    if not hmac.compare_digest(provided, expected):
        return False
    claims = claims_fn(provided)
    if not claims.get("verified"):
        return False
    required = str(required_scope or "").strip().lower()
    if not claims.get("claims_verified"):
        if required and required != "read_only":
            return False
    granted = list(claims.get("scopes") or [])
    if not granted:
        return False
    return scope_allows_fn(granted, required)


__all__ = [
    "_SERVICE_TOKEN_CLAIM_ISSUER",
    "_SERVICE_TOKEN_LEGACY_SCOPES",
    "_SERVICE_TOKEN_SCOPES",
    "_SERVICE_TOKEN_SCOPE_DOMAIN",
    "_SERVICE_TOKEN_SCOPE_KEY_ENV",
    "_SERVICE_TOKEN_SCOPE_RANK",
    "_issue_service_token",
    "_read_service_token_file",
    "_record_service_token_read_error",
    "_service_token_scope_allows",
    "_service_token_signature",
    "_service_token_signing_key",
    "_verify_service_token_claims",
    "resolve_service_token",
    "verify_request_service_token",
]
