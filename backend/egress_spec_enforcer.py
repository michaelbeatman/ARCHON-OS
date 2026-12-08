"""M119 (Phase 2) — Harte per-Agent/Workflow-Egress-Durchsetzung zur Laufzeit.

Nutzt die statische Host-Extraktion aus ``backend/egress_spec_extractor.py`` (Phase 1)
und prueft jeden ausgehenden Request eines Agenten- oder Workflow-Laufs fail-closed
gegen die aus der Spec abgeleitete Host-Allowlist.
"""

from __future__ import annotations

from typing import Any, Dict, Iterable, Optional, Set

from backend.egress_spec_extractor import (
    extract_egress_from_dag,
    extract_egress_from_profile,
    is_local_host,
    normalize_host,
)


class EgressSpecViolationError(PermissionError):
    """Fail-Closed: Ziel-Host ist nicht in der Spec-Allowlist des Laufs enthalten."""

    def __init__(self, message: str, *, host: str = "", error_code: str = "EGRESS_HOST_NOT_IN_SPEC") -> None:
        super().__init__(message)
        self.host = host
        self.error_code = error_code


def _extract_allowed_hosts_from_report(report: Dict[str, Any]) -> Set[str]:
    hosts: Set[str] = set()
    for key in ("external_hosts", "allowed_hosts", "hosts"):
        raw = report.get(key)
        if isinstance(raw, (list, set, tuple)):
            for item in raw:
                h = item.get("host") if isinstance(item, dict) else item
                norm, issue = normalize_host(str(h or ""))
                if norm and not issue:
                    hosts.add(norm.split(":", 1)[0])
                    hosts.add(norm)
    return hosts


def derive_run_egress_allowlist(
    *,
    profile: Optional[Dict[str, Any]] = None,
    dag_spec: Optional[Dict[str, Any]] = None,
    extra_hosts: Optional[Iterable[str]] = None,
) -> Set[str]:
    """Berechnet die vollstaendige erlaubte Host-Menge fuer einen konkreten Lauf."""
    allowed: Set[str] = set()
    if isinstance(profile, dict):
        allowed.update(_extract_allowed_hosts_from_report(extract_egress_from_profile(profile)))
    if isinstance(dag_spec, dict):
        allowed.update(_extract_allowed_hosts_from_report(extract_egress_from_dag(dag_spec)))
    if extra_hosts:
        for h in extra_hosts:
            norm, issue = normalize_host(str(h or ""))
            if norm and not issue:
                allowed.add(norm.split(":", 1)[0])
                allowed.add(norm)
    return allowed


def enforce_egress_for_run(
    target_url: str,
    *,
    allowed_hosts: Iterable[str],
    agent_id: str = "",
    workflow_id: str = "",
    allow_local: bool = True,
    raise_on_block: bool = False,
) -> Dict[str, Any]:
    """Prueft ``target_url`` fail-closed gegen die Lauf-spezifische Spec-Allowlist."""
    norm, issue = normalize_host(target_url)
    if not norm or issue:
        res = {
            "allowed": False,
            "blocked": True,
            "error_code": "EGRESS_INVALID_TARGET_URL",
            "reason": f"Ungueltige Ziel-URL ({issue or 'empty'})",
            "host": "",
            "agent_id": agent_id,
            "workflow_id": workflow_id,
        }
        if raise_on_block:
            raise EgressSpecViolationError(str(res["reason"]), host="", error_code=str(res["error_code"]))
        return res

    base_host = norm.split(":", 1)[0]
    if allow_local and is_local_host(norm):
        return {
            "allowed": True,
            "blocked": False,
            "host": norm,
            "reason": "local_on_prem_allowed",
            "agent_id": agent_id,
            "workflow_id": workflow_id,
        }

    normalized_allow: Set[str] = set()
    for item in allowed_hosts:
        nh, n_issue = normalize_host(str(item or ""))
        if nh and not n_issue:
            normalized_allow.add(nh)
            normalized_allow.add(nh.split(":", 1)[0])

    if norm in normalized_allow or base_host in normalized_allow:
        return {
            "allowed": True,
            "blocked": False,
            "host": norm,
            "reason": "spec_allowlist_match",
            "agent_id": agent_id,
            "workflow_id": workflow_id,
        }

    reason = (
        f"M119 Egress-Spec-Verletzung: Host '{norm}' ist fuer Agent '{agent_id or 'unknown'}' "
        f"/ Workflow '{workflow_id or 'default'}' nicht in der Spec-Allowlist freigegeben."
    )
    if raise_on_block:
        raise EgressSpecViolationError(reason, host=norm, error_code="EGRESS_HOST_NOT_IN_SPEC")
    return {
        "allowed": False,
        "blocked": True,
        "error_code": "EGRESS_HOST_NOT_IN_SPEC",
        "reason": reason,
        "host": norm,
        "agent_id": agent_id,
        "workflow_id": workflow_id,
    }
