# -*- coding: utf-8 -*-
"""B6 — wirksame Freigabe-Identitaeten (menschliche Principals).

Die Autoritaets-IDs kommen aus der Organigramm-SSOT
``archon.core.profiles.get_approval_authority_ids()``. Dieses Modul ergaenzt
ausschliesslich *aktive, verifiziert menschliche* Stellvertretungen aus der
Policy-Engine. Es schreibt nichts: Delegationen werden ueber den
RBAC-gesicherten ``ApprovalPolicyEngine.set_delegation(...)`` gepflegt und
auditiert. Jeder Fehler ist fail-closed (kein Stellvertreter wird hinzugefuegt).
"""

from __future__ import annotations

import logging
from typing import Any, Iterable, Optional

logger = logging.getLogger("archon.approval_engine")


def active_delegated_principals(
    authority_ids: Iterable[Any],
    *,
    domain: str = "governance",
    engine: Optional[Any] = None,
) -> frozenset:
    """Nur aktive, verifizierte menschliche Stellvertreter der Autoritaeten.

    Die Engine wird erst beim Aufruf importiert, damit die Profil-Registry
    ohne Policy-Engine importierbar bleibt. Ein uebergebener ``engine`` wird
    bevorzugt (Isolation in Tests, kein Zugriff auf die Produktiv-DB).
    """
    from backend.approval_policy_engine import approval_engine as _default_engine
    from backend.approval_policy_engine import is_agent_or_system_identity
    engine = engine or _default_engine

    principals = {
        clean
        for value in (authority_ids or ())
        if (clean := str(value or "").strip())
    }
    delegates: set[str] = set()
    for authority in sorted(principals):
        try:
            delegation = engine.get_delegation(user_id=authority) or {}
            if not bool(delegation.get("is_active")):
                continue
            substitute = str(delegation.get("substitute_id") or "").strip()
            if not substitute or is_agent_or_system_identity(substitute):
                continue
            if not engine.validate_human_deputy(
                substitute, delegating_user_id=authority, domain=domain
            ):
                continue
            delegates.add(substitute)
        except Exception as exc:
            logger.warning(
                "[ApprovalEngine] Delegation von '%s' nicht verifiziert (fail-closed): %s",
                authority,
                exc,
            )
    return frozenset(delegates)


__all__ = ["active_delegated_principals"]
