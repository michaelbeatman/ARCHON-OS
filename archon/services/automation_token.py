"""Eigener Schluessel fuer n8n, der nur die Aufrufe der mitgelieferten Workflows darf.

Der allgemeine Service-Token gilt fuer alle Automaten zugleich. Ein Schreibrecht darauf
waere viel weiter als noetig. Dieser Schluessel oeffnet genau die Routen aus ``ALLOWED``,
alles andere bleibt gesperrt. Angelegt wird er mit ``scripts/n8n_zugang_einrichten.py``.
"""
from __future__ import annotations

import hmac
import logging
import os
from typing import Any, Dict, FrozenSet, Optional, Tuple

from fastapi import Request
from fastapi.responses import JSONResponse

logger = logging.getLogger("archon_os")

TOKEN_NAME = ".archon_n8n_token"
MIN_LENGTH = 32

# Methode und genauer Pfad, abgeglichen mit den Workflows in scripts/n8n_*.json (Test).
ALLOWED: FrozenSet[Tuple[str, str]] = frozenset({
    ("POST", "/api/system/standup/run"),
    ("POST", "/api/system/backup-db"),
    ("GET", "/api/system/health"),
    ("POST", "/api/telegram/send"),
    ("POST", "/api/inbox-watcher/scan-now"),
    ("POST", "/api/v2/research/triangulate"),
    ("POST", "/api/corporate/render-template"),
    ("GET", "/api/crm/contacts"),
})


def _expected_token() -> str:
    from backend.db_paths import APP_DATA_DIR

    try:
        with open(os.path.join(APP_DATA_DIR, TOKEN_NAME), encoding="utf-8") as handle:
            token = handle.read().strip()
    except FileNotFoundError:
        return ""
    except (OSError, ValueError) as exc:
        logger.error("[n8n-Zugang] Schluesseldatei nicht lesbar: %s", exc)
        return ""
    return token if len(token) >= MIN_LENGTH else ""


def is_automation_token(provided: str) -> bool:
    expected = _expected_token() if provided else ""
    return bool(expected) and hmac.compare_digest(provided.encode("utf-8"), expected.encode("utf-8"))


def principal() -> Dict[str, Any]:
    """Identitaet fuer genau diesen Aufruf. ``is_service`` sperrt weiterhin jede Freigabe."""
    return {
        "id": "usr_n8n", "username": "n8n", "display_name": "n8n", "role": "admin",
        "is_service": True, "claims_verified": True, "permissions": ["admin_full"], "auth_enabled": True,
    }


def check(request: Request) -> Optional[bool]:
    """None: kein n8n-Schluessel. Sonst, ob dieser Aufruf erlaubt ist, nie mit Mandantenwechsel."""
    if not is_automation_token(request.headers.get("x-archon-service-token", "")):
        return None
    if (
        (request.method, request.url.path) not in ALLOWED
        or request.headers.get("x-tenant-id")
        or request.headers.get("x-company-id")
    ):
        return False
    request.state.user = principal()
    return True


def denied() -> JSONResponse:
    return JSONResponse(
        status_code=403,
        content={"error": "forbidden", "detail": "Der n8n-Zugang darf diese Aktion nicht ausfuehren."},
    )
