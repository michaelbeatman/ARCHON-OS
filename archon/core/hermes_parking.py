"""Inaktive Archon-Profile im Hermes-Container parken.

Hermes bedient im Multiplex-Betrieb jedes Profil unter ``profiles/`` und haelt
dessen Datenbank offen. Liegt im Profilordner eine Datei ``gateway.parked``,
laesst Hermes das Profil aus und gibt es frei; fehlt sie wieder, nimmt der
30-s-Abgleich des Gateways es ohne Neustart zurueck. Der Inhalt ist Hermes egal.
Archon schreibt eine Kennung hinein und entfernt nur eigene Marken: eine von
Hand gesetzte (``hermes -p X gateway stop``) bleibt stehen.
"""
from __future__ import annotations

import json
import os
import sys
from typing import Any, Iterable, Optional

from archon.core.runtime import logger

PARKED_MARKER = "gateway.parked"
# Fester Mount von Archons Hermes-Container. Bewusst nicht HERMES_HOME: ausserhalb
# von Docker koennte das der eigene Hermes des Nutzers sein, der unberuehrt bleibt.
CONTAINER_PROFILES = "" if sys.platform == "win32" else "/opt/data/profiles"
_ARCHON_MARK = "archon: Profil ist inaktiv\n"


def _is_own_marker(marker: str) -> bool:
    try:
        with open(marker, "r", encoding="utf-8", errors="ignore") as fh:
            return fh.read(len(_ARCHON_MARK) + 8).strip() == _ARCHON_MARK.strip()
    except OSError:
        return False


def _profile_dir(base: str, profile: Any) -> Optional[str]:
    """Vorhandener Ordner des Profils; ``default`` laesst sich in Hermes nicht parken."""
    pid = str(profile.get("id") or "").strip() if isinstance(profile, dict) else ""
    if not pid or pid == "default" or pid in (".", "..") or "/" in pid or "\\" in pid:
        return None
    path = os.path.join(base, pid)
    return path if os.path.isdir(path) else None


def _apply(prof_dir: str, inactive: bool) -> int:
    """Setzt oder entfernt die Marke. 1 = geparkt, -1 = freigegeben, 0 = unveraendert."""
    marker = os.path.join(prof_dir, PARKED_MARKER)
    present = os.path.exists(marker)
    if inactive and not present:
        with open(marker, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(_ARCHON_MARK)
        return 1
    if not inactive and present and _is_own_marker(marker):
        os.unlink(marker)
        return -1
    return 0


def sync_parked_profiles(profiles: Iterable[Any], base: Optional[str] = None) -> tuple[int, int]:
    """Gleicht die Marken mit dem Status ab; liefert (geparkt, freigegeben).

    Nur ``inactive`` parkt. Fehler betreffen einzelne Profile und brechen das
    Speichern nie ab, der naechste Abgleich holt sie nach.
    """
    root = base or CONTAINER_PROFILES
    if not os.path.isdir(root):
        return 0, 0
    parked = released = 0
    for profile in profiles or []:
        prof_dir = _profile_dir(root, profile)
        if prof_dir is None:
            continue
        inactive = str(profile.get("status") or "").strip().lower() == "inactive"
        try:
            change = _apply(prof_dir, inactive)
        except OSError as exc:
            logger.warning("[HermesParking] %s nicht abgeglichen: %s", os.path.basename(prof_dir), exc)
            continue
        parked += change == 1
        released += change == -1
    if parked or released:
        logger.info("[HermesParking] %d Profile geparkt, %d freigegeben.", parked, released)
    return parked, released


def sync_parked_profiles_on_startup(ssot_path: str) -> None:
    """Einmaliger Abgleich beim Start, damit bereits inaktive Profile geparkt werden."""
    try:
        with open(ssot_path, "r", encoding="utf-8") as fh:
            profiles = json.load(fh)
    except (OSError, ValueError) as exc:
        logger.warning("[HermesParking] Profilliste nicht lesbar, kein Abgleich: %s", exc)
        return
    if isinstance(profiles, list):
        sync_parked_profiles(profiles)
