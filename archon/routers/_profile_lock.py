"""Inaktive Profile sind gesperrt: kein Chat, kein Zugang zu Soul, Akte oder Prompt.

Ein Profil mit Status ``inactive`` bleibt im Kader sichtbar, gibt aber nur seine
Kopfdaten preis. Erst nach dem Aktivieren (``/api/hermes/profiles/{id}/status``)
ist es wieder nutzbar. ``default`` ist nie gesperrt, ``standby`` auch nicht.
"""
from __future__ import annotations

from typing import Any, Dict

from fastapi import HTTPException, Request

HEAD_KEYS = (
    "id", "name", "name_en", "person_name", "callsign", "category", "category_en",
    "description", "description_en", "avatar", "avatar_url", "status", "runtime_status",
    "is_favorite", "skills", "provider", "model", "reasoning_level", "soul_mode",
)


def is_locked(prof: Any) -> bool:
    return (
        isinstance(prof, dict)
        and prof.get("id") != "default"
        and str(prof.get("status") or "").strip().lower() == "inactive"
    )


def ensure_unlocked(prof: Any) -> None:
    """423, wenn das bereits geladene Profil inaktiv ist."""
    if is_locked(prof):
        raise HTTPException(status_code=423, detail={
            "code": "PROFILE_INACTIVE",
            "agent_id": prof["id"],
            "detail": f"Profil '{prof['id']}' ist inaktiv und gesperrt. Bitte zuerst aktivieren.",
        })


def locked_ids() -> set[str]:
    from archon.core.profiles import api_get_hermes_profiles

    return {str(p["id"]) for p in api_get_hermes_profiles() if is_locked(p)}


def ensure_id_unlocked(profile_id: Any) -> None:
    """Wie ``ensure_unlocked``, wenn nur die ID bekannt ist. Unbekannte IDs passieren."""
    pid = str(profile_id or "").strip()
    if pid and pid in locked_ids():
        ensure_unlocked({"id": pid, "status": "inactive"})


def require_unlocked_path(request: Request) -> None:
    """Router-Dependency: prueft ``agent_id`` bzw. ``profile_id`` aus dem Pfad."""
    ensure_id_unlocked(request.path_params.get("agent_id") or request.path_params.get("profile_id"))


def head_only(prof: Any) -> Any:
    """Kopfdaten eines inaktiven Profils, alle anderen Profile unveraendert."""
    if not is_locked(prof):
        return prof
    head: Dict[str, Any] = {k: prof[k] for k in HEAD_KEYS if k in prof}
    head["tools"] = []
    return head
