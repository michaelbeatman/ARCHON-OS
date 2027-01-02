"""Freigabeanfragen der Domain ``system`` (z. B. Agenten-Modell per MCP aendern)
verlangen immer denselben Passkey wie Rechte-Gates. Fuer alle anderen entscheidet
die eingestellte Schutzstufe (``backend.agent_authenticator``)."""

from __future__ import annotations

from typing import Any, Mapping, Optional

from fastapi import HTTPException, Request

from archon.routers._decision_api import _PK_REG_HINT, _decision_session_actor_uid

PASSKEY_DOMAIN = "system"


def _is_passkey_domain(record: Optional[Mapping[str, Any]]) -> bool:
    return str((record or {}).get("domain") or "").strip().lower() == PASSKEY_DOMAIN


def _needs_passkey(record: Optional[Mapping[str, Any]]) -> bool:
    if _is_passkey_domain(record):
        return True
    if not record:
        return False
    from backend.agent_authenticator import approval_category, approval_needs_passkey

    return approval_needs_passkey(approval_category(record))


def require_passkey(request: Request, record: Optional[Mapping[str, Any]], *, consume: bool = True) -> None:
    """Prueft (und verbraucht optional) den an die Anfrage gebundenen Einmal-Nachweis."""
    if not _needs_passkey(record):
        return
    from backend.passkey_hitl import consume_hitl_proof_token, decision_proof_action

    request_id = str((record or {}).get("id") or "")
    proof = str(request.headers.get("x-passkey-proof") or "").strip()
    if not proof or not consume_hitl_proof_token(
        proof, _decision_session_actor_uid(request), "system",
        action=decision_proof_action("permission_gate", request_id), resource=request_id,
        consume=consume,
    ):
        raise HTTPException(
            status_code=403,
            detail="Passkey-Verifizierung erforderlich, um diese Anfrage freizugeben." + _PK_REG_HINT,
        )


def deny_without_passkey(record: Optional[Mapping[str, Any]]) -> None:
    """Fuer Wege ohne Passkey (Telegram-Knopf, Freigabe-Token)."""
    if _needs_passkey(record):
        raise HTTPException(
            status_code=403,
            detail="Diese Anfrage braucht einen Passkey. Bitte in Archon unter „Autonomie & Freigaben“ entscheiden.",
        )
