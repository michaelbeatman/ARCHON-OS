"""Hermes-Profil-Registry (Cache, Pfade, Auflösung).

Aus main.py ausgelagert, damit Router und Services Profile lesen können, ohne
main.py zu importieren. Haelt den 300-Sekunden-Cache und den Pre-Warm beim
Import (spart beim ersten Request ~20s Kaltaufbau).
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import shutil
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import yaml
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

from archon.core.config import config
from archon.core.paths import HERMES_PROFILES_BASE, OPT_DATA_DIR
from archon.core.profile_sources import (
    list_profile_dirs,
    load_first_json,
    load_yaml_cached,
    read_text_cached,
)
from archon.core.runtime import APP_ROOT, MEMORY_DIR, PROFILE_SSOT_LOCK, logger


class LiabilityAckRequest(BaseModel):
    """D15-H3: cockpit-seitige Bestaetigung (Actor kommt aus der Session)."""

    model_config = ConfigDict(extra="ignore")
    agent_id: str = Field(min_length=1, max_length=120)
    actor: str = Field(min_length=1, max_length=120)
    confirmation_phrase: str = Field(default="", max_length=500)
    disclaimer_sha256: str = Field(default="", max_length=64)


# D01-M3 (W7-A): `computer_use` wurde als direkt ausführbares Tool beworben,
# obwohl keine CUA-Runtime angebunden ist (der Bot-Screen-Endpoint meldet
# ausdruecklich `simulated`). Das Tool bleibt als bekannt registriert, wird aber
# nicht mehr automatisch zugewiesen und ist zentral als unavailable markiert.
DEFAULT_HERMES_TOOLS = [
    "web_search", "browser", "terminal", "filesystem", "execute_code", "vision_analyze",
    "image_generate", "bfl_flux3", "text_to_speech", "speech_to_text", "skills", "task_planning",
    "memory", "session_search", "clarify", "delegate_task", "cronjob"
]

# Zentrale SSOT fuer Tool-Verfuegbarkeit. Weitere nicht ausfuehrbare Tools
# hier ergaenzen — niemals in den einzelnen Consumern duplizieren.
UNAVAILABLE_TOOLS: Dict[str, str] = {
    "computer_use": (
        "Keine Computer-Use-Runtime angebunden — "
        "Maus/Klick/Tastatur werden nicht ausgeführt."
    ),
}
COMPUTER_USE_UNAVAILABLE_REASON = UNAVAILABLE_TOOLS["computer_use"]


def is_tool_available(tool_id: str) -> bool:
    """D01-M3: False fuer Tools ohne angebundene Runtime."""
    return tool_id not in UNAVAILABLE_TOOLS


def tool_availability(tool_id: str) -> Dict[str, Any]:
    """Maschinenlesbarer Verfuegbarkeitsstatus (UI-Katalog und API-Response)."""
    reason = UNAVAILABLE_TOOLS.get(tool_id)
    if reason is None:
        return {"id": tool_id, "available": True}
    return {
        "id": tool_id,
        "available": False,
        "runtime": "unavailable",
        "reason": reason,
    }

# --------------------------------------------------
# Avatare: data:-URI -> Datei unter /static/avatars
# --------------------------------------------------
# Der Profil-Editor speichert hochgeladene Bilder als Base64 im profile.yaml.
# Im Listen-Endpunkt kostete das gemessen 1,25 MB pro Antwort (5 Profile, jedes
# Bild zweimal als `avatar` und `avatar_url` gesendet) — 96 % der 2,6 MB. Die
# Datei ist eine reine Ableitung des YAML-Werts: identische Bytes, nur ueber
# /static ausgeliefert. Das YAML bleibt unveraendert die Quelle der Wahrheit.
_AVATAR_MIME_EXT = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/webp": ".webp",
    "image/gif": ".gif",
}
_AVATAR_ID_RE = re.compile(r"^[A-Za-z0-9_-]+$")


# Env-Override fuer das Laufzeit-Ablageverzeichnis der Avatare.
AVATARS_DIR_ENV = "ARCHON_AVATARS_DIR"

# Im Container ist OPT_DATA_DIR der beschreibbare Laufzeitspeicher (= Host ~/.hermes).
# Auf dem Host gibt es /opt/data nicht, dort ist ~/.hermes das Pendant.
_CONTAINER_DATA_DIR = "/opt/data"
_CONTAINER_AVATARS_DIR = "/opt/data/webui/static_avatars"
_HOST_AVATARS_DIR = "~/.hermes/webui/static_avatars"


def _container_data_available() -> bool:
    """True, wenn dieser Prozess im Container-Kontext mit /opt/data laeuft.

    Eigene Funktion als Test-Seam: die Pfad-Aufloesung soll ohne echtes
    /opt/data-Verzeichnis pruefbar sein (die Testsuite laeuft auf dem Host).
    """
    return os.path.isdir(_CONTAINER_DATA_DIR)


def avatars_dir() -> str:
    """Beschreibbares Laufzeit-Verzeichnis der Avatare (NICHT der versionierte Baum).

    Aufloesung, erster Treffer gewinnt:

    1. ``ARCHON_AVATARS_DIR`` (Env) — gewinnt immer, auch gegen /opt/data.
    2. ``/opt/data/webui/static_avatars``, wenn ``/opt/data`` existiert (Container).
    3. ``~/.hermes/webui/static_avatars`` (Host-Pendant).

    Angelegt wird das Verzeichnis vom Schreibpfad
    (:func:`materialize_data_uri_avatar`), nicht hier — diese Funktion bleibt
    billig und lesbar, damit Lesepfade sie ohne Nebenwirkung rufen koennen.
    """
    env = config.avatars_dir
    if env:
        return os.path.expanduser(env)
    if _container_data_available():
        return _CONTAINER_AVATARS_DIR
    return os.path.expanduser(_HOST_AVATARS_DIR)


def avatars_legacy_dir() -> str:
    """Versionierter Katalog samt Alt-Avataren — nur noch lesend.

    Hier liegen die kuratierten ``avatar_NNN.jpg`` und die historischen
    ``custom_*``-PNGs. Geschrieben wird dorthin nicht mehr (siehe
    :func:`avatars_dir`), gelesen schon: Auslieferung und Datenbank-Sync
    fallen auf dieses Verzeichnis zurueck.
    """
    return os.path.join(APP_ROOT, "static", "avatars")


def resolve_avatar_file(filename: str) -> Optional[str]:
    """Liefert den ersten existierenden Dateipfad zu einem Avatarnamen.

    Kette: Laufzeitverzeichnis (:func:`avatars_dir`) -> versionierter Bestand
    (:func:`avatars_legacy_dir`). ``None``, wenn der Name unbrauchbar ist oder
    nirgends eine Datei liegt. Der Name wird auf einen Basisnamen reduziert,
    damit kein Aufrufer einen Pfad-Ausbruch durchreichen kann.
    """
    name = os.path.basename(filename or "").strip()
    if not name or name.startswith(".") or not re.fullmatch(r"[A-Za-z0-9_.-]+", name):
        return None
    for directory in (avatars_dir(), avatars_legacy_dir()):
        candidate = os.path.join(directory, name)
        if os.path.isfile(candidate):
            return candidate
    return None


def materialize_data_uri_avatar(profile_id: str, data_url: str) -> Optional[str]:
    """Schreibt einen data:-URI-Avatar als Datei und liefert den /static-Pfad.

    Gibt None zurueck, wenn der Wert kein verwertbarer data:-URI ist — der
    Aufrufer behaelt dann den Originalwert (nie stillschweigend ein anderes Bild).
    """
    if not isinstance(data_url, str) or not data_url.startswith("data:image"):
        return None
    if not _AVATAR_ID_RE.match(profile_id or ""):
        return None
    try:
        header, b64 = data_url.split(",", 1)
        mime = header.split(";")[0].replace("data:", "").strip().lower()
        ext = _AVATAR_MIME_EXT.get(mime)
        if not ext:
            return None
        raw = base64.b64decode(b64, validate=False)
        if not raw:
            return None
        target_dir = avatars_dir()
        os.makedirs(target_dir, exist_ok=True)
        target = os.path.join(target_dir, f"custom_{profile_id}{ext}")
        unchanged = False
        if os.path.exists(target):
            try:
                with open(target, "rb") as fh:
                    unchanged = fh.read() == raw
            except OSError:
                unchanged = False
        if not unchanged:
            tmp = f"{target}.tmp"
            with open(tmp, "wb") as fh:
                fh.write(raw)
            os.replace(tmp, target)
            logger.info(f"[Profiles] Avatar von '{profile_id}' aus data:-URI materialisiert ({len(raw)} B)")
        return f"/static/avatars/custom_{profile_id}{ext}"
    except Exception as e:  # Base64 kaputt, Rechte, Platte voll
        logger.warning(f"[Profiles] Avatar-Materialisierung fuer '{profile_id}' fehlgeschlagen: {e}")
        return None


_ROLE_AVATAR_FIELDS = ("avatar", "avatar_url")


def materialize_role_avatars(roles: Any) -> Any:
    """Ersetzt data:-URI-Avatare einer Rollen-Liste durch die /static-Pfade.

    `roles.json` bleibt die Quelle der Wahrheit: die data-URI wird nur fuer die
    Antwort materialisiert (Datei anlegen, Pfad ausliefern). Die Eingabe wird
    nicht verandert — `load_roles()` liefert ein gecachtes Objekt, das auch
    interne Leser (Prompt-Aufbau, Boardroom) benutzen und das seinen data-URI
    behalten muss.

    Je Ziel-Feld wird der vorhandene, idempotente `materialize_data_uri_avatar`
    benutzt; liefert er None (ungueltiger Wert), bleibt der Originalwert stehen
    — es wird nie ein Feld geleert.
    """
    if not isinstance(roles, list):
        return roles
    # Ein Bild steckt in der Datei zweimal (avatar + avatar_url): einmal
    # materialisieren genuegt, sonst wird dieselbe halbe Megabyte-Base64
    # doppelt decodiert und gehasht.
    resolved: Dict[tuple, Optional[str]] = {}
    result: List[Any] = []
    for role in roles:
        if not isinstance(role, dict):
            result.append(role)
            continue
        item = dict(role)
        for field in _ROLE_AVATAR_FIELDS:
            value = item.get(field)
            if not isinstance(value, str) or not value.startswith("data:image"):
                continue
            key = (str(item.get("id") or ""), value)
            if key not in resolved:
                resolved[key] = materialize_data_uri_avatar(key[0], value)
            if resolved[key]:
                item[field] = resolved[key]
        result.append(item)
    return result


# Rueckweg: /static-Pfad -> data:-URI (Schutz gegen den Rundlauf GET -> POST).
# Nur Dateinamen direkt unter static/avatars, keine Verzeichniswechsel.
_STATIC_AVATAR_RE = re.compile(r"^/static/avatars/[A-Za-z0-9_.-]+$")


def restore_data_uri_avatars(roles: Any, stored: Any = None) -> Any:
    """Dreht nur die selbst materialisierten Avatare vor dem Speichern zurueck.

    `GET /api/roles` liefert materialisierte Pfade; das Frontend postet die
    Antwort unveraendert zurueck (`prompt_studio.js`: loadRolesFromServer ->
    saveRolesToServer). Ohne Umkehrung stuende nach dem ersten Speichern im UI
    der Pfad in `roles.json` und die data-URI — fuer Rollen ohne eigenes Profil
    die einzige Kopie des Bildes — waere verloren.

    Die Regel ist selbstbegrenzend: zurueckgedreht wird nur, wenn der eingehende
    Pfad **genau** der ist, den `materialize_data_uri_avatar` aus dem aktuell
    gespeicherten data-URI derselben Rolle erzeugt. Damit bleiben die rund 100
    `/static`-Pfade, die schon heute in der Datei stehen (geteilte Katalog-
    Avatare), unangetastet — sonst blaehte ein Speichern die Datei um ~3,7 MB
    auf Base64 auf.

    :param roles: eingehende Rollenliste (z. B. aus dem POST-Body).
    :param stored: aktuell gespeicherter Stand (dieselbe Datei, die geschrieben
                   wird). Ohne Vorlage wird nichts zurueckgedreht.
    """
    if not isinstance(roles, list):
        return roles
    vorlage: Dict[str, Dict[str, Any]] = {}
    if isinstance(stored, list):
        for eintrag in stored:
            if isinstance(eintrag, dict) and eintrag.get("id") is not None:
                vorlage[str(eintrag.get("id"))] = eintrag
    if not vorlage:
        return roles
    # Ein Bild steht zweimal drin (avatar + avatar_url): einmal pruefen genuegt.
    geprueft: Dict[tuple, bool] = {}
    result: List[Any] = []
    for role in roles:
        if not isinstance(role, dict):
            result.append(role)
            continue
        item = dict(role)
        role_id = str(item.get("id") or "")
        alt = vorlage.get(role_id)
        if alt is None:
            result.append(item)
            continue
        for field in _ROLE_AVATAR_FIELDS:
            wert = item.get(field)
            gespeichert = alt.get(field)
            if not isinstance(wert, str) or not _STATIC_AVATAR_RE.match(wert):
                continue
            if not (isinstance(gespeichert, str) and gespeichert.startswith("data:image")):
                continue
            key = (role_id, gespeichert)
            if key not in geprueft:
                geprueft[key] = materialize_data_uri_avatar(role_id, gespeichert) == wert
            if geprueft[key]:
                item[field] = gespeichert
        result.append(item)
    return result


def get_hermes_profiles_base_dirs() -> List[str]:
    """Liefert alle aktiven Hermes-Profil-Pfade (Container-Mounts und Host-Pfade)."""
    candidates = [
        HERMES_PROFILES_BASE,
        os.path.expanduser("~/.hermes/profiles"),
        os.path.join(APP_ROOT, "data", "profiles")
    ]
    valid_dirs = []
    for c in candidates:
        if c and os.path.exists(c) and c not in valid_dirs:
            valid_dirs.append(c)
    if not valid_dirs:
        primary = HERMES_PROFILES_BASE if os.path.exists(OPT_DATA_DIR) else os.path.expanduser("~/.hermes/profiles")
        try:
            os.makedirs(primary, exist_ok=True)
        except OSError as exc:
            logger.warning(f"[Profiles] Profil-Basisverzeichnis {primary} konnte nicht erstellt werden: {exc}")
        valid_dirs.append(primary)
    return valid_dirs

def get_primary_hermes_profiles_dir() -> str:
    return get_hermes_profiles_base_dirs()[0]

_HERMES_PROFILES_CACHE = None
_HERMES_PROFILES_CACHE_TIME = 0.0
_HERMES_PROFILES_CACHE_MTIME = 0.0
_HERMES_PROFILES_CACHE_TTL = 300.0

def _compute_profiles_mtime() -> float:
    max_m = 0.0
    try:
        for p in (get_primary_hermes_profiles_dir(), os.path.join(MEMORY_DIR, "agent_profiles.json"), os.path.join(APP_ROOT, "agent_profiles.json")):
            if os.path.exists(p):
                max_m = max(max_m, os.path.getmtime(p))
    except OSError as exc:
        logger.debug(f"[Profiles] mtime-Ermittlung fehlgeschlagen: {exc}")
    return max_m

try:
    _app_p, _mem_p = os.path.join(APP_ROOT, "agent_profiles.json"), os.path.join(MEMORY_DIR, "agent_profiles.json")
    _init_pfile = _app_p if (os.path.exists(_app_p) and os.access(_app_p, os.W_OK)) else (_mem_p if os.path.exists(_mem_p) else _app_p)
    _primary_dir = get_primary_hermes_profiles_dir()
    _disk_count = (
        sum(1 for d in os.listdir(_primary_dir) if os.path.isdir(os.path.join(_primary_dir, d)) and not d.startswith("."))
        if os.path.isdir(_primary_dir) else 0
    )
    if os.path.exists(_init_pfile):
        with open(_init_pfile, "r", encoding="utf-8") as _f_init:
            _init_data = json.load(_f_init)
            if isinstance(_init_data, list) and len(_init_data) > 0 and (_disk_count == 0 or len(_init_data) >= _disk_count):
                _HERMES_PROFILES_CACHE = _init_data
                _HERMES_PROFILES_CACHE_TIME = time.time()
                _HERMES_PROFILES_CACHE_MTIME = _compute_profiles_mtime()
                logger.info(f"[Profiles] Fast pre-warm cache loaded {len(_HERMES_PROFILES_CACHE)} profiles.")
except Exception as _e_init:
    logger.warning(f"[Profiles] Fast pre-warm warning: {_e_init}")

def invalidate_hermes_profiles_cache():
    global _HERMES_PROFILES_CACHE, _HERMES_PROFILES_CACHE_TIME, _HERMES_PROFILES_CACHE_MTIME
    _HERMES_PROFILES_CACHE = None
    _HERMES_PROFILES_CACHE_TIME = 0.0
    _HERMES_PROFILES_CACHE_MTIME = 0.0


from archon.core.profiles_ssot import register_profiles_cache_invalidator as _reg_prof_inv  # noqa: E402

_reg_prof_inv(invalidate_hermes_profiles_cache)

_CATEGORY_DE_TO_EN = {
    "1. Strategie, Führung & Lebensplanung": "1. Strategy, Leadership & Life Architecture",
    "2. Handel, Beschaffung & E-Commerce": "2. Commerce, Procurement & E-Commerce",
    "3. Recht, Steuern & Compliance": "3. Legal, Tax & Compliance",
    "4. Immobilien & Objektentwicklung": "4. Real Estate & Property Development",
    "5. Kreation, Medien & Content": "5. Creative, Media & Content",
    "6. Vertrieb, CRM & Growth": "6. Sales, CRM & Growth",
    "7. Tech, Software & Data": "7. Tech, Software & Data",
    "8. Medizin, Chemie, Wissenschaft & Ingenieurwesen": "8. Medicine, Chemistry, Science & Engineering",
}


def _resolve_profiles_lang(lang: Optional[str] = None) -> str:
    raw = (lang if lang is not None else os.environ.get("ARCHON_LANGUAGE", "")).strip().lower()
    return "en" if raw.startswith("en") else "de"


def _project_profiles_for_lang(profiles: List[Dict[str, Any]], lang: str) -> List[Dict[str, Any]]:
    if lang != "en":
        return profiles
    localized: List[Dict[str, Any]] = []
    for p in profiles:
        if not isinstance(p, dict):
            localized.append(p)
            continue
        item = dict(p)
        name_en = item.get("name_en") or item.get("name") or item.get("id", "")
        cat_de = item.get("category") or ""
        cat_en = item.get("category_en") or _CATEGORY_DE_TO_EN.get(cat_de) or cat_de or "1. Strategy, Leadership & Life Architecture"
        desc_en = item.get("description_en") or item.get("description") or ""
        prompt_en = item.get("prompt_en") or item.get("system_prompt_en") or ""  # D15/LANG: nie der deutsche Prompt
        sys_prompt_en = item.get("system_prompt_en") or prompt_en
        item["name"] = name_en
        item["name_en"] = name_en
        item["category"] = cat_en
        item["category_en"] = cat_en
        item["description"] = desc_en
        item["description_en"] = desc_en
        if prompt_en:
            # M8/D15-F07: historische Kategorie-Metadaten duerfen keine nicht
            # autorisierten Skill-IDs in den dispatchten Pavillon schreiben.
            prompt_en = _rewrite_prompt_skills_line(prompt_en, item.get("skills"))
            item["prompt"] = prompt_en
            item["prompt_en"] = prompt_en
        if sys_prompt_en:
            sys_prompt_en = _rewrite_prompt_skills_line(sys_prompt_en, item.get("skills"))
            item["system_prompt"] = sys_prompt_en
            item["system_prompt_en"] = sys_prompt_en
        localized.append(item)
    return localized


_SKILL_INDEX_SNAPSHOT: Dict[str, str] = {}
_SKILL_INDEX_SNAPSHOT_TIME = 0.0
_SKILL_INDEX_SNAPSHOT_TTL = 300.0
_VERIFIED_SKILL_PATHS: Dict[str, bool] = {}
_FILTERED_PROFILES_CACHE: Optional[tuple] = None


def _skill_index_snapshot() -> Dict[str, str]:
    """Frischer Skill-Datei-Index als gemeinsame Snapshot-SSOT."""
    global _SKILL_INDEX_SNAPSHOT, _SKILL_INDEX_SNAPSHOT_TIME, _VERIFIED_SKILL_PATHS, _FILTERED_PROFILES_CACHE
    now = time.time()
    if _SKILL_INDEX_SNAPSHOT and (now - _SKILL_INDEX_SNAPSHOT_TIME) < _SKILL_INDEX_SNAPSHOT_TTL:
        return _SKILL_INDEX_SNAPSHOT
    try:
        from archon.core.skill_index import build_skills_file_index
        _SKILL_INDEX_SNAPSHOT = dict(build_skills_file_index(force=False))
        _SKILL_INDEX_SNAPSHOT_TIME = now
        _VERIFIED_SKILL_PATHS.clear()
        _FILTERED_PROFILES_CACHE = None
    except Exception as exc:
        logger.warning("[Profiles] Skill-Index nicht verfügbar (fail-closed): %s", exc)
        _SKILL_INDEX_SNAPSHOT = {}
        _SKILL_INDEX_SNAPSHOT_TIME = now
    return _SKILL_INDEX_SNAPSHOT


def resolve_wired_skills(
    skills: Any, resolver: Optional[Any] = None
) -> tuple[List[str], List[str]]:
    """F2c/D15: nur gegen eine echte SKILL.md auflösbare Namen sind aktiv.

    Ohne ``resolver`` wird der zentrale Skill-Datei-Index konsultiert. Ein
    Name ohne SKILL.md ist NICHT aktiv, wird aber als ``skills_unresolved``
    gemeldet (kein stilles Verschwinden). Ein Fehler beim Auflösen ist
    fail-closed: der Name gilt als nicht verdrahtet.
    """
    if resolver is None:
        # F2c/D15: EIN Index-Snapshot pro Aufruf. `find_skill_file()` wuerde
        # fuer JEDEN nicht vorhandenen Namen alle Skill-Roots per Direktpfad
        # absuchen (gemessen ~1,5 s pro Name) — bei 71 Profiles × ~10 Skills
        # haengt die API damit minutenlang. Der Index ist dieselbe SSOT wie
        # `/api/hermes/skills`; ein Name ohne Eintrag darin ist fail-closed
        # nicht verdrahtet. Da nur Index-WERTE als Pfad benutzt werden, ist
        # die Auflösung zugleich path-jail-sicher (kein Name wird zum Pfad).
        try:
            index = _skill_index_snapshot()
        except Exception as exc:
            logger.warning("[Profiles] Skill-Index nicht verfügbar (fail-closed): %s", exc)
            index = {}

        def resolver(name: str):
            clean = str(name or "").strip()
            if not clean:
                return None
            variants = [
                clean,
                clean[6:] if clean.startswith("skill-") else f"skill-{clean}",
            ]
            for variant in variants:
                path = index.get(variant)
                if path:
                    ok = _VERIFIED_SKILL_PATHS.get(path)
                    if ok is None:
                        ok = os.path.exists(path)
                        _VERIFIED_SKILL_PATHS[path] = ok
                    if ok:
                        return path
            return None

    wired: List[str] = []
    unresolved: List[str] = []
    seen: set[str] = set()
    for raw in skills or []:
        name = str(raw or "").strip()
        if not name or name in seen:
            continue
        seen.add(name)
        try:
            path = resolver(name)
        except Exception as exc:
            logger.debug("[Profiles] Skill %s nicht auflösbar: %s", name, exc)
            path = None
        (wired if path else unresolved).append(name)
    return wired, unresolved


def _filter_cached_profile_skills(profiles: Any) -> List[Dict[str, Any]]:
    """F2c/D15: Fail-Closed-Skillfilter auch fuer den Fast-Prewarm-Cache."""
    global _FILTERED_PROFILES_CACHE
    _skill_index_snapshot()
    # Die Quelle selbst merken, nicht ihre id(): nach dem Verwerfen des Caches vergibt
    # Python dieselbe id neu, dann kaeme der alte Stand (z. B. "inactive") zurueck.
    cached = _FILTERED_PROFILES_CACHE
    if cached is not None and cached[0] is profiles and cached[1] == _SKILL_INDEX_SNAPSHOT_TIME:
        return [dict(p) if isinstance(p, dict) else p for p in cached[2]]
    filtered: List[Dict[str, Any]] = []
    for raw_prof in profiles or []:
        if not isinstance(raw_prof, dict):
            filtered.append(raw_prof)
            continue
        prof = dict(raw_prof)  # Copy-on-Write: der globale Cache bleibt roh
        if "skills_unresolved" not in prof:
            wired, unresolved = resolve_wired_skills(prof.get("skills"))
            prof["skills"] = wired
            prof["skills_unresolved"] = unresolved
        filtered.append(prof)
    _FILTERED_PROFILES_CACHE = (profiles, _SKILL_INDEX_SNAPSHOT_TIME, filtered)
    return [dict(p) if isinstance(p, dict) else p for p in filtered]


def _is_profiles_cache_fresh(now: float, cur_mtime: float) -> bool:
    return (
        _HERMES_PROFILES_CACHE is not None
        and (now - _HERMES_PROFILES_CACHE_TIME) < _HERMES_PROFILES_CACHE_TTL
        and (_HERMES_PROFILES_CACHE_MTIME == 0.0 or cur_mtime <= _HERMES_PROFILES_CACHE_MTIME)
    )


def _load_profiles_fallback_map() -> Dict[str, Any]:
    from archon.core.profiles_ssot import get_agent_profiles_ssot_path

    json_fallback_map: Dict[str, Any] = {}
    primary_ssot = get_agent_profiles_ssot_path(app_root=APP_ROOT, memory_dir=MEMORY_DIR)
    app_ssot = os.path.join(APP_ROOT, "agent_profiles.json")
    mem_ssot = os.path.join(MEMORY_DIR, "agent_profiles.json")
    candidates = list(dict.fromkeys([primary_ssot, mem_ssot, app_ssot, "agent_profiles.json"]))

    def _on_error(cand: str, exc: Exception) -> None:
        logger.warning(f"[Profiles] Error loading fallback {cand}: {exc}")

    j_data = load_first_json(candidates, on_error=_on_error)
    if isinstance(j_data, list):
        for item in j_data:
            if isinstance(item, dict) and item.get("id"):
                json_fallback_map[item["id"]] = item
    return json_fallback_map


def _list_profile_subdirs(profiles_dir: str) -> List[str]:
    if not os.path.exists(profiles_dir):
        return []
    return list_profile_dirs(profiles_dir, sort=False)


def _resolve_active_profile_ids(
    json_fallback_map: Dict[str, Any], subdirs: List[str]
) -> List[str]:
    # SSOT: die Rollenliste kommt aus der JSON-SSOT (agent_profiles.json). Die
    # Ordner im Hermes-Spiegel sind ABGELEITETE Artefakte: sie reichern Rollen
    # an, bestimmen aber nicht, welche Rollen es gibt.
    active_profile_ids = list(json_fallback_map.keys())
    if not active_profile_ids:
        # SSOT nicht lesbar -> konservativer Rueckfall auf die vorhandenen Ordner.
        active_profile_ids = subdirs
    _stale_dirs = sorted(set(subdirs) - set(active_profile_ids))
    if _stale_dirs:
        logger.warning(
            "[Profiles] Verwaiste Spiegel-Ordner ohne SSOT-Rolle (werden ignoriert): %s%s",
            ", ".join(_stale_dirs[:8]), " …" if len(_stale_dirs) > 8 else "",
        )
    return active_profile_ids


def _read_profile_yaml(yaml_path: str) -> Dict[str, Any]:
    if not os.path.exists(yaml_path):
        return {}
    try:
        data = load_yaml_cached(yaml_path)
        return data or {}
    except Exception as e:
        logger.warning(f"[Profiles] Error reading {yaml_path}: {e}")
        return {}


def _read_profile_config_yaml(cfg_path: str) -> Dict[str, Any]:
    if not os.path.exists(cfg_path):
        return {}
    try:
        data = load_yaml_cached(cfg_path)
        return data or {}
    except (OSError, yaml.YAMLError) as exc:
        logger.warning(f"[Profiles] YAML-Config {cfg_path} nicht lesbar: {exc}")
        return {}


def _read_soul_prompt(soul_path: str) -> str:
    if not os.path.exists(soul_path):
        return ""
    try:
        return read_text_cached(soul_path, errors="ignore").strip()
    except OSError as exc:
        logger.warning(f"[Profiles] SOUL-Datei {soul_path} nicht lesbar: {exc}")
        return ""


def _discover_skill_names(skills_sub: str) -> List[str]:
    discovered_in_folder = [
        d for d in os.listdir(skills_sub)
        if os.path.isdir(os.path.join(skills_sub, d)) and not d.startswith(".")
    ]
    discovered_files = [
        os.path.splitext(f)[0] for f in os.listdir(skills_sub)
        if os.path.isfile(os.path.join(skills_sub, f)) and f.endswith(".md") and not f.startswith(".")
    ]
    return discovered_in_folder + discovered_files


def _collect_profile_skills(
    skills_sub: str, ydata: Dict[str, Any], fallback: Dict[str, Any]
) -> Tuple[List[str], List[str], List[str]]:
    # Skills auflösen: Wenn profile.yaml explizit 'skills' definiert, ist das der SSOT
    active_skills: List[str] = []
    if "skills" in ydata and isinstance(ydata.get("skills"), list):
        active_skills = list(ydata["skills"])
    else:
        if os.path.exists(skills_sub):
            active_skills.extend(_discover_skill_names(skills_sub))
        if isinstance(fallback.get("skills"), list):
            active_skills.extend(fallback["skills"])
    active_skills = list(dict.fromkeys([s for s in active_skills if s]))
    declared_skills = list(active_skills)  # SSOT auf Disk bleibt unangetastet
    # F2c/D15: nur echt verdrahtete Skills sind aktiv; der Rest wird
    # sichtbar als "nicht verdrahtet" gemeldet statt Fake-Inhalte zu laden.
    active_skills, unresolved_skills = resolve_wired_skills(active_skills)
    return active_skills, unresolved_skills, declared_skills


def _resolve_identity_fields(
    p_id: str,
    ydata: Dict[str, Any],
    fallback: Dict[str, Any],
    soul_prompt: str,
) -> Tuple[str, str, str, str, str]:
    # Attribute auflösen (YAML -> Disk -> JSON Fallback -> Defaults)
    name = ydata.get("name") or fallback.get("name") or p_id.replace("_", " ").title()
    person_name = (
        ydata.get("person_name")
        or fallback.get("person_name")
        or fallback.get("display_name")
        or ydata.get("name")
        or fallback.get("name")
        or p_id
    )
    category = ydata.get("category") or fallback.get("category") or "1. Strategie, Führung & Lebensplanung"
    description = ydata.get("description") or fallback.get("description") or (
        soul_prompt[:140] + "..." if soul_prompt else ""
    )
    prompt = (
        soul_prompt
        or ydata.get("prompt")
        or fallback.get("prompt")
        or fallback.get("system_prompt")
        or f"Du bist {person_name} ({name})."
    )
    return name, person_name, category, description, prompt


def _resolve_profile_tools(ydata: Dict[str, Any], fallback: Dict[str, Any]) -> Any:
    return ydata.get("tools") or fallback.get("tools") or DEFAULT_HERMES_TOOLS


def _resolve_profile_favorite(
    p_id: str, ydata: Dict[str, Any], fallback: Dict[str, Any]
) -> bool:
    return bool(
        ydata.get("is_favorite")
        if "is_favorite" in ydata
        else fallback.get("is_favorite", (p_id in ["default", "founder"]))
    )


def _resolve_profile_avatar(
    p_id: str, ydata: Dict[str, Any], fallback: Dict[str, Any]
) -> Optional[str]:
    # Avatar-Auflösung. Vorrang hat der Eintrag im profile.yaml (er ist die
    # Quelle der Wahrheit und war faktisch schon vorher maßgeblich, weil die
    # Datei-Erkennung ins Leere lief); die Datei-Erkennung ist nur noch der
    # Fallback fuer Profile ohne Avatar-Eintrag.
    avatar_val: Optional[str] = None
    cand_y = ydata.get("avatar") or ydata.get("avatar_url")
    cand_fb = fallback.get("avatar") or fallback.get("avatar_url")
    if cand_y:
        # Ein data:-URI ist der neueste Upload: er wird als Datei materialisiert,
        # statt 1,25 MB Base64 in jede Listen-Antwort zu legen. Schlaegt das fehl,
        # bleibt der Originalwert stehen (nie stillschweigend ein anderes Bild).
        avatar_val = materialize_data_uri_avatar(p_id, cand_y) or (
            cand_y if "dicebear.com" not in cand_y else None)
    if not avatar_val and cand_fb and "dicebear.com" not in cand_fb:
        avatar_val = cand_fb
    if not avatar_val:
        # Automatische Erkennung vorhandener Custom-Avatare: Laufzeitverzeichnis
        # zuerst, dann der versionierte Altbestand (resolve_avatar_file).
        for _ext in [".png", ".jpg", ".jpeg", ".webp"]:
            if resolve_avatar_file(f"custom_{p_id}{_ext}"):
                avatar_val = f"/static/avatars/custom_{p_id}{_ext}"
                break
    if not avatar_val:
        # Z-19: Deterministischer Fallback aus dem Katalog via SHA256 (PYTHONHASHSEED-unabhaengig)
        _h = int(hashlib.sha256(str(p_id).encode("utf-8")).hexdigest(), 16) % 108 + 1
        if _h == 1:
            _h = 2
        avatar_val = f"/static/avatars/avatar_{_h:03d}.jpg"
    return avatar_val


def _resolve_profile_model_fields(
    ydata: Dict[str, Any], cdata: Dict[str, Any], fallback: Dict[str, Any]
) -> Tuple[Any, Any, Any]:
    model_cfg = cdata.get("model")
    provider = (
        ydata.get("provider")
        or (model_cfg.get("provider") if isinstance(model_cfg, dict) else None)
        or fallback.get("provider", "omniroute")
    )
    model = (
        ydata.get("model")
        or (model_cfg.get("default") if isinstance(model_cfg, dict) else None)
        or fallback.get("model", "auto/best-free")
    )
    llm_cfg = ydata.get("llm")
    reasoning_level = (
        ydata.get("reasoning_level")
        or (llm_cfg.get("reasoning_level") if isinstance(llm_cfg, dict) else None)
        or fallback.get("reasoning_level", "high")
    )
    return provider, model, reasoning_level


def _resolve_profile_callsign(
    p_id: str, ydata: Dict[str, Any], fallback: Dict[str, Any]
) -> str:
    callsign = ydata.get("callsign") or fallback.get("callsign") or ""
    if not callsign:
        if p_id == "executive_decision_architect":
            callsign = "robert"
        elif p_id == "founder":
            callsign = "alex"
    return str(callsign).strip().lower()


def _apply_special_profile_defaults(
    p_id: str,
    name: str,
    person_name: str,
    prompt: str,
    avatar_val: Optional[str],
    is_fav: bool,
    soul_prompt: str,
) -> Tuple[str, str, str, str, Optional[str], bool]:
    # Sonderbehandlung für default & founder
    if p_id in ["default", "hermes_default"]:
        p_id = "default"
        name = name or "Hermes Default (Root Engine)"
        person_name = person_name or "Hermes Orchestrator"
        is_fav = True
        if not (avatar_val and "avatar_001.jpg" not in avatar_val and "dicebear.com" not in avatar_val):
            avatar_val = "/static/avatars/hermes_default_avatar.png"
        if not soul_prompt:
            prompt = prompt or "You are Hermes Agent, an intelligent AI assistant created by Nous Research. You are helpful, knowledgeable, and direct. You assist users with a wide range of tasks including answering questions, writing and editing code, analyzing information, creative work, and executing actions via your tools."
    elif p_id == "founder":
        name = name or "Strategic Founder & System Architect"
        person_name = person_name or "Alex Rivera"
        is_fav = True
        if not soul_prompt:
            prompt = prompt or "Du bist Alex Rivera, der strategische Gründer und System-Architekt von Archon OS. Deine Aufgabe ist die strategische Gesamtausrichtung, Festlegung von Prioritäten und Koordination aller operativen Fachagenten."
    return p_id, name, person_name, prompt, avatar_val, is_fav


def _pick_english_candidate(de_text: str, candidates: Tuple[Any, ...]) -> Any:
    for candidate in candidates:
        text = str(candidate or "").strip()
        if text and text != de_text and _is_english_text(text):
            return candidate
    return ""


def _resolve_localized_fields(
    name: str,
    category: str,
    description: str,
    prompt: str,
    ydata: Dict[str, Any],
    fallback: Dict[str, Any],
) -> Tuple[Any, Any, Any, Any, Any]:
    name_en = ydata.get("name_en") or fallback.get("name_en") or name
    category_en = ydata.get("category_en") or fallback.get("category_en") or _CATEGORY_DE_TO_EN.get(category, category)
    description_en = ydata.get("description_en") or fallback.get("description_en") or description
    # D15/LANG-GUARD: englische Felder NIE aus dem DEUTSCHEN `prompt` ableiten
    # und den abgeleiteten Disk-Spiegel NICHT vor der SSOT-JSON bevorzugen.
    de_text = str(prompt or "").strip()
    prompt_en = _pick_english_candidate(
        de_text,
        (
            fallback.get("prompt_en"), fallback.get("system_prompt_en"),
            ydata.get("prompt_en"), ydata.get("system_prompt_en"),
        ),
    )
    system_prompt_en = _pick_english_candidate(
        de_text,
        (
            fallback.get("system_prompt_en"), fallback.get("prompt_en"),
            ydata.get("system_prompt_en"), ydata.get("prompt_en"),
        ),
    ) or prompt_en
    return name_en, category_en, description_en, prompt_en, system_prompt_en


def _build_profile_yaml_payload(
    p_id: str,
    name: str,
    name_en: Any,
    person_name: str,
    category: str,
    category_en: Any,
    description: str,
    description_en: Any,
    avatar_val: Optional[str],
    tools: Any,
    declared_skills: List[str],
    status_val: Any,
    is_fav: bool,
    provider: Any,
    model: Any,
) -> Dict[str, Any]:
    return {
        "name": name,
        "name_en": name_en,
        "person_name": person_name,
        "category": category,
        "category_en": category_en,
        "description": description,
        "description_en": description_en,
        "role_id": p_id,
        "avatar": avatar_val,
        "avatar_url": avatar_val,
        "tools": tools,
        "skills": declared_skills,
        "status": status_val,
        "is_favorite": is_fav,
        "provider": provider,
        "model": model
    }


def _write_profile_mirrors(
    soul_path: str, yaml_path: str, prompt: str, y_payload: Dict[str, Any]
) -> None:
    # Dateisystem auf Disk synchron halten
    if not os.path.exists(soul_path):
        try:
            with open(soul_path, "w", encoding="utf-8") as f:
                f.write(prompt + chr(10))
        except OSError as exc:
            logger.warning(f"[Profiles] SOUL-Datei {soul_path} konnte nicht geschrieben werden: {exc}")

    if not os.path.exists(yaml_path):
        try:
            with open(yaml_path, "w", encoding="utf-8") as f:
                yaml.dump(y_payload, f, allow_unicode=True, sort_keys=False)
        except (OSError, yaml.YAMLError) as exc:
            logger.warning(f"[Profiles] YAML-Profil {yaml_path} konnte nicht geschrieben werden: {exc}")


def _hydrate_profile(
    p_id: str, fallback: Dict[str, Any], profiles_dir: str
) -> Dict[str, Any]:
    prof_dir = os.path.join(profiles_dir, p_id)
    os.makedirs(prof_dir, exist_ok=True)
    yaml_path = os.path.join(prof_dir, "profile.yaml")
    cfg_path = os.path.join(prof_dir, "config.yaml")
    soul_path = os.path.join(prof_dir, "SOUL.md")
    ydata = _read_profile_yaml(yaml_path)
    cdata = _read_profile_config_yaml(cfg_path)
    soul_prompt = _read_soul_prompt(soul_path)
    skills_sub = os.path.join(prof_dir, "skills")
    active_skills, unresolved_skills, declared_skills = _collect_profile_skills(
        skills_sub, ydata, fallback
    )
    name, person_name, category, description, prompt = _resolve_identity_fields(
        p_id, ydata, fallback, soul_prompt
    )
    tools = _resolve_profile_tools(ydata, fallback)
    avatar_val = _resolve_profile_avatar(p_id, ydata, fallback)
    provider, model, reasoning_level = _resolve_profile_model_fields(ydata, cdata, fallback)
    status_val = fallback.get("status") or ydata.get("status", "active")
    is_fav = _resolve_profile_favorite(p_id, ydata, fallback)
    callsign = _resolve_profile_callsign(p_id, ydata, fallback)
    p_id, name, person_name, prompt, avatar_val, is_fav = _apply_special_profile_defaults(
        p_id, name, person_name, prompt, avatar_val, is_fav, soul_prompt
    )
    name_en, category_en, description_en, prompt_en, system_prompt_en = _resolve_localized_fields(
        name, category, description, prompt, ydata, fallback
    )
    y_payload = _build_profile_yaml_payload(
        p_id, name, name_en, person_name, category, category_en, description,
        description_en, avatar_val, tools, declared_skills, status_val, is_fav,
        provider, model,
    )
    _write_profile_mirrors(soul_path, yaml_path, prompt, y_payload)
    profile_data = dict(fallback)
    profile_data.update({
        "id": p_id,
        "name": name,
        "name_en": name_en,
        "person_name": person_name,
        "callsign": callsign,
        "category": category,
        "category_en": category_en,
        "description": description,
        "description_en": description_en,
        "prompt": prompt,
        "prompt_en": prompt_en,
        "system_prompt_en": system_prompt_en,
        "skills": active_skills,
        "skills_unresolved": unresolved_skills,
        "tools": tools,
        "avatar": avatar_val,
        "avatar_url": avatar_val,
        "provider": provider,
        "model": model,
        "reasoning_level": reasoning_level,
        "status": status_val,
        "is_favorite": is_fav
    })
    return profile_data


def _hydrate_all_profiles(
    active_profile_ids: List[str],
    json_fallback_map: Dict[str, Any],
    profiles_dir: str,
) -> List[Dict[str, Any]]:
    enriched_profiles: List[Dict[str, Any]] = []
    for p_id in active_profile_ids:
        fb_entry = json_fallback_map.get(p_id) or {}
        if p_id != "default" and str(fb_entry.get("status", "")).strip().lower() == "inactive":
            # Inaktive Profile beim Cold-Cache-Scan ueberspringen (kein Disk-I/O auf
            # profile.yaml/config.yaml/SOUL.md/skills), bleiben aber im Kader sichtbar.
            inactive_prof = dict(fb_entry)
            inactive_prof["id"] = p_id
            inactive_prof["status"] = "inactive"
            enriched_profiles.append(inactive_prof)
            continue
        fallback = json_fallback_map.get(p_id, {})
        enriched_profiles.append(_hydrate_profile(p_id, fallback, profiles_dir))
    return enriched_profiles


def _profile_sort_key(p: Dict[str, Any]) -> Tuple[int, Any]:
    pid = p.get("id", "")
    if pid == "default":
        return (0, "")
    if pid == "founder":
        return (1, "")
    return (2, p.get("category", "") + "_" + p.get("name", ""))


def api_get_hermes_profiles(lang: Optional[str] = None):
    global _HERMES_PROFILES_CACHE, _HERMES_PROFILES_CACHE_TIME, _HERMES_PROFILES_CACHE_MTIME
    resolved_lang = _resolve_profiles_lang(lang)
    now = time.time()
    cur_mtime = _compute_profiles_mtime()
    if _is_profiles_cache_fresh(now, cur_mtime):
        cached = _filter_cached_profile_skills(_HERMES_PROFILES_CACHE)
        try:
            from backend.domain_activation import filter_active_profiles
            cached = filter_active_profiles(cached)
        except Exception as _dom_exc:
            logger.debug("[Profiles] Domain-Filter (Cache) uebersprungen: %s", _dom_exc)
        return _project_profiles_for_lang(cached, resolved_lang)

    HERMES_PROFILES_DIR = get_primary_hermes_profiles_dir()
    os.makedirs(HERMES_PROFILES_DIR, exist_ok=True)

    # F-20: lokale _APP_ROOT-Schattenkopie entfernt — der Mirror landete so in
    # archon/core/agent_profiles.json (im git versioniert), statt in der SSOT
    # agent_profiles.json im Repo-Root (APP_ROOT aus archon.core.runtime).
    json_fallback_map = _load_profiles_fallback_map()
    subdirs = _list_profile_subdirs(HERMES_PROFILES_DIR)
    active_profile_ids = _resolve_active_profile_ids(json_fallback_map, subdirs)
    enriched_profiles = _hydrate_all_profiles(
        active_profile_ids, json_fallback_map, HERMES_PROFILES_DIR
    )

    # Sortierung: default zuerst, founder als zweiter, danach alphabetisch nach Kategorie & Name
    enriched_profiles.sort(key=_profile_sort_key)

    _HERMES_PROFILES_CACHE = enriched_profiles
    _HERMES_PROFILES_CACHE_TIME = now

    # D-01: Der Leser darf den SSOT nicht bei jedem GET überschreiben und dabei
    # Felder wie current_task_id oder system_prompt verwerfen. Nur wenn die SSOT-Datei
    # gar nicht existiert, wird sie initial aus den Profilen angelegt.
    try:
        _ssot = os.path.join(APP_ROOT, "agent_profiles.json")
        if not os.path.exists(_ssot):
            new_json_str = json.dumps(enriched_profiles, indent=2, ensure_ascii=False)
            create_rolling_backup(_ssot, max_backups=3)
            with open(_ssot, "w", encoding="utf-8") as f:
                f.write(new_json_str)
            cur_mtime = _compute_profiles_mtime()
        # Stand von VOR dem Einlesen: aendert jemand die Datei waehrenddessen, wird neu geladen.
        _HERMES_PROFILES_CACHE_MTIME = cur_mtime
    except Exception as e:
        logger.warning(f"[Profiles] Error initializing agent_profiles.json: {e}")

    # H-2: Domain-Aktivierung als Laufzeit-Consumer. Fail-open, wenn keine
    # active_domains gesetzt sind (Default = alle Profile sichtbar).
    try:
        from backend.domain_activation import filter_active_profiles
        enriched_profiles = filter_active_profiles(enriched_profiles)
    except Exception as _dom_exc:
        logger.debug("[Profiles] Domain-Filter uebersprungen: %s", _dom_exc)

    return _project_profiles_for_lang(enriched_profiles, resolved_lang)


def create_rolling_backup(filepath: str, max_backups: int = 3):
    """
    Creates a rolling backup chain for filepath:
    .bak.2 -> .bak.3
    .bak.1 -> .bak.2
    .bak   -> .bak.1
    filepath -> .bak
    """
    if not filepath or not os.path.exists(filepath):
        return
    try:
        for i in range(max_backups - 1, 0, -1):
            src_bak = f"{filepath}.bak.{i}"
            dst_bak = f"{filepath}.bak.{i+1}"
            if os.path.exists(src_bak):
                try:
                    shutil.copy2(src_bak, dst_bak)
                except OSError as exc:
                    logger.debug(f"[Profiles] Backup-Rotation {src_bak} -> {dst_bak} fehlgeschlagen: {exc}")
        primary_bak = f"{filepath}.bak"
        if os.path.exists(primary_bak):
            try:
                shutil.copy2(primary_bak, f"{filepath}.bak.1")
            except OSError as exc:
                logger.debug(f"[Profiles] Backup-Rotation {primary_bak} -> .bak.1 fehlgeschlagen: {exc}")
        shutil.copy2(filepath, primary_bak)
    except Exception as e:
        logger.warning(f"[Rolling Backup] Could not create backup for {filepath}: {e}")


ALL_HERMES_TOOLS = [
    "web_search", "browser", "terminal", "filesystem", "execute_code", "vision_analyze",
    "video_analyze", "image_generate", "video_generate", "bfl_flux3", "x_search", "text_to_speech",
    "speech_to_text", "skills", "task_planning", "memory", "context_engine", "session_search",
    "clarify", "delegate_task", "cronjob", "home_assistant", "spotify", "discord",
    # computer_use bleibt als bekanntes Tool gelistet, ist aber ueber
    # UNAVAILABLE_TOOLS / is_tool_available() als nicht ausfuehrbar markiert (D01-M3).
    "discord_admin", "yuanbao", "computer_use", "a2a"
]


class AgentProfileValidationSchema(BaseModel):
    id: str
    name: str
    person_name: str
    category: str
    model: str
    prompt: Optional[str] = None
    system_prompt: Optional[str] = None
    tools: List[str]

    def get_prompt_text(self) -> str:
        val = (self.prompt or self.system_prompt or "").strip()
        if not val:
            val = f"Du bist {self.person_name} ({self.name})."
        return val



def _sync_hermes_profile_files(profiles_list: List[Dict[str, Any]]) -> None:
    """SSOT-Rueckweg (Audit v3 2.1.4): schreibt profile.yaml und SOUL.md je Profil zurueck.

    Ohne diesen Rueckweg wird der Prompt/Metadaten im UI gespeichert, der naechste Reload
    aus profile.yaml/SOUL.md ueberschreibt die Aenderung aber wieder (Einbahn-SSOT).
    Weiches Verhalten: Fehler pro Profil werden geloggt, werfen den Save nicht.
    """
    import yaml as _yaml
    base = get_primary_hermes_profiles_dir()
    yaml_fields = ("name", "person_name", "category", "model", "tools", "skills", "status")
    for prof in profiles_list or []:
        pid = str((prof or {}).get("id") or "").strip()
        if not pid or "/" in pid or "\\" in pid or pid in (".", ".."):
            continue
        try:
            prof_dir = os.path.join(base, pid)
            os.makedirs(prof_dir, exist_ok=True)

            # 1) profile.yaml: Metadaten zurueckschreiben (unbekannte Keys erhalten)
            yaml_path = os.path.join(prof_dir, "profile.yaml")
            existing: Dict[str, Any] = {}
            if os.path.exists(yaml_path):
                try:
                    with open(yaml_path, "r", encoding="utf-8") as f:
                        existing = _yaml.safe_load(f) or {}
                except Exception as exc:
                    logger.warning(f"[Profiles-SSOT] profile.yaml {pid} nicht lesbar: {exc}")
            changed = False
            for key in yaml_fields:
                if key in prof and prof.get(key) is not None:
                    new_val = prof.get(key)
                    if existing.get(key) != new_val:
                        existing[key] = new_val
                        changed = True
            if changed or not os.path.exists(yaml_path):
                create_rolling_backup(yaml_path, max_backups=3)
                tmp_p = yaml_path + ".tmp"
                with open(tmp_p, "w", encoding="utf-8") as f:
                    _yaml.safe_dump(existing, f, allow_unicode=True, sort_keys=False)
                os.replace(tmp_p, yaml_path)

            # 2) SOUL.md: Prompt zurueckschreiben (nur bei nicht-leerem Prompt)
            prompt = str(prof.get("prompt") or "").strip()
            if prompt:
                soul_path = os.path.join(prof_dir, "SOUL.md")
                cur_soul = ""
                if os.path.exists(soul_path):
                    try:
                        with open(soul_path, "r", encoding="utf-8", errors="ignore") as f:
                            cur_soul = f.read().strip()
                    except OSError:
                        cur_soul = ""
                if cur_soul != prompt:
                    create_rolling_backup(soul_path, max_backups=3)
                    tmp_s = soul_path + ".tmp"
                    with open(tmp_s, "w", encoding="utf-8") as f:
                        f.write(prompt)
                    os.replace(tmp_s, soul_path)
        except Exception as exc:
            logger.warning(f"[Profiles-SSOT] Rueckschreiben fuer '{pid}' fehlgeschlagen: {exc}")


def _is_english_text(text: str) -> bool:
    """D15/LANG: True, wenn ein Prompt-Feld wie die ENGLISCHE Fassung aussieht.

    Belegt 30.11.2026: der Disk-Spiegel trug eine aeltere DEUTSCHE Fassung in
    `prompt_en`; sie unterschied sich vom deutschen `prompt` und rutschte daher
    durch die reine "!= prompt"-Pruefung. Marker/Umlaute sind das verlaessliche
    Unterscheidungsmerkmal.
    """
    markers = ("\u00e4", "\u00f6", "\u00fc", "\u00c4", "\u00d6", "\u00dc", "\u00df", "Dom\u00e4ne", "Rolle:", "F\u00fchrung")
    s = str(text or "")
    return bool(s.strip()) and not any(m in s for m in markers)

def known_role_ids() -> Optional[set[str]]:
    """IDs aller echten Rollen aus der SSOT-Projektion.

    WELLE-04: Telemetrie-/Statistikpfade muessen unbekannte agent_ids ablehnen
    koennen (wie /api/v1/agent/chat -> 404 UNKNOWN_AGENT_PROFILE). Rueckgabe
    `None` bedeutet ausdruecklich: Lookup nicht moeglich -> NICHT ablehnen
    (fail-soft), damit ein Profil-Fehler nicht alle Agenten unsichtbar macht.
    """
    try:
        profiles = api_get_hermes_profiles() or []
    except Exception as exc:  # pragma: no cover - defensiv
        logger.debug("[Profiles] known_role_ids Lookup fehlgeschlagen: %s", exc)
        return None
    ids = {str(p.get("id") or "").strip() for p in profiles if isinstance(p, dict)}
    ids.discard("")
    return ids or None


def save_all_agent_profiles(profiles_list: List[Dict[str, Any]]):
    import tempfile
    invalidate_hermes_profiles_cache()
    written_realpaths = set()

    def _atomic_write_json(target_path: str):
        abs_t = os.path.abspath(target_path)
        real_t = os.path.realpath(abs_t)
        if real_t in written_realpaths:
            return
        d = os.path.dirname(real_t)
        if d:
            os.makedirs(d, exist_ok=True)
        create_rolling_backup(real_t, max_backups=3)
        fd, tmp_p = tempfile.mkstemp(dir=d or ".", suffix=".tmp")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                json.dump(profiles_list, f, indent=2, ensure_ascii=False)
            os.replace(tmp_p, real_t)
            written_realpaths.add(real_t)
        except Exception:
            if os.path.exists(tmp_p):
                os.unlink(tmp_p)
            raise

    # 15-01: Gesamter SSOT-, Spiegel- und SOUL-Schreibpfad unter PROFILE_SSOT_LOCK.
    with PROFILE_SSOT_LOCK:
        # Beschreibbares DATA/MEMORY-Volume zuerst sichern (auch wenn Datei noch nicht existiert),
        # da APP_ROOT im read_only-Container nicht beschreibbar ist.
        last_ssot_error: Optional[Exception] = None
        try:
            _atomic_write_json(os.path.join(MEMORY_DIR, "agent_profiles.json"))
        except Exception as e:
            last_ssot_error = e
            logger.error(f"[Save Profiles] Error writing DATA agent_profiles.json: {e}")
        try:
            _atomic_write_json(os.path.join(APP_ROOT, "agent_profiles.json"))
        except Exception as e:
            if last_ssot_error is None:
                last_ssot_error = e
            logger.debug(f"[Save Profiles] APP_ROOT agent_profiles.json read-only/skipped: {e}")
        if not written_realpaths:
            raise OSError(f"Konnte agent_profiles.json nicht speichern: {last_ssot_error}")
        mirror_candidates = (
            "agent_profiles.json",
            "/app/agent_profiles.json",
            os.path.join(APP_ROOT, "agent_workspace", "agent_profiles.json"),
        )
        for cand in mirror_candidates:
            try:
                abs_c = os.path.abspath(cand)
                if os.path.exists(abs_c) and not os.path.islink(abs_c):
                    _atomic_write_json(cand)
            except OSError as exc:
                logger.warning(f"[Profiles] Konnte Profil-Spiegel {cand} nicht aktualisieren: {exc}")
        try:
            _sync_hermes_profile_files(profiles_list)
        except Exception as exc:
            logger.error(f"[Profiles] profile.yaml/SOUL.md-Rueckschreiben fehlgeschlagen: {exc}")
        from archon.core.hermes_parking import sync_parked_profiles
        sync_parked_profiles(profiles_list)
        # K-4/D15: Abgeleitete Rollen-Projektion (roles.json) direkt mitsynchronisieren,
        # damit agent_profiles.json und roles.json niemals auseinanderdriften.
        try:
            _role_fields = (
                "id", "name", "name_en", "person_name", "callsign", "category", "category_en",
                "description", "description_en", "prompt", "prompt_en", "system_prompt",
                "system_prompt_en", "negative_scope", "negative_scope_en", "soul_mode",
                "skills", "status", "tools", "avatar", "avatar_url", "model", "provider",
                "reasoning_level", "is_favorite",
            )
            projected_roles = [
                {k: p[k] for k in _role_fields if k in p}
                for p in profiles_list
                if isinstance(p, dict) and p.get("id")
            ]
            roles_target = os.path.join(APP_ROOT, "roles.json")
            if os.path.exists(roles_target) and os.access(roles_target, os.W_OK):
                roles_real = os.path.realpath(os.path.abspath(roles_target))
                fd_r, tmp_r = tempfile.mkstemp(dir=os.path.dirname(roles_real) or ".", suffix=".tmp")
                try:
                    with os.fdopen(fd_r, "w", encoding="utf-8") as fr:
                        json.dump(projected_roles, fr, indent=2, ensure_ascii=False)
                        fr.write("\n")
                    os.replace(tmp_r, roles_real)
                except Exception:
                    if os.path.exists(tmp_r):
                        os.unlink(tmp_r)
                    raise
        except Exception as exc:
            logger.debug(f"[Profiles] roles.json-Projektion uebersprungen: {exc}")


# ---------------------------------------------------------------------------
# D15-H3: Pflicht-Haftungs-/Berufsrechts-Hinweis (serverseitig, auditiert)
# ---------------------------------------------------------------------------
# Der Hinweis ist KEIN wegklickbares UI-Element: er wird in jedem Produktiv-
# Prompt-Pfad ueber `append_negative_scope()` injiziert (chat, agent_chat,
# quickchat, telegram, governance, orchestration) und ist nur durch eine
# signierte, im Audit-Log dokumentierte Bestaetigung freigeschaltet.
LIABILITY_MARKER = "ARCHON_LIABILITY_DISCLAIMER_v1"

_LIABILITY_LEGAL_IDS = frozenset({
    "commercial_jurist_contracts", "legal_counsel", "tax_holding_advisor",
    "vvgmbh_immo_tax_lead", "compliance_gdpr_auditor", "liability_risk_analyst",
    "labor_law_hr_governance", "ip_patent_analyst", "finance_lead",
    "debt_financing_specialist", "insurance_claims_manager",
})
_LIABILITY_MED_CHEM_IDS = frozenset({
    "clinical_medical_advisor", "medtech_regulatory_lead",
    "chemistry_materials_specialist", "pharma_biotech_scientist",
    "industrial_process_engineer",
})
_LIABILITY_CONSTRUCTION_IDS = frozenset({
    "baugb_permit_expert", "construction_project_manager",
    "urban_planning_architect", "realestate_concept_strategist",
    "realestate_dcf_calculator", "facility_asset_manager",
})

_LIABILITY_GROUPS: Dict[str, Dict[str, Any]] = {
    "legal_tax_finance": {
        "icon": "⚖️",
        "title": "Hinweis zu Rechts-, Steuer- & Finanz-Profilen",
        "law_pill": "Gemäß § 3 RDG, § 5 StBerG, § 2 WpHG & § 34d GewO",
        "bullets": (
            "Keine Rechts- oder Steuerberatung: Ausgaben ersetzen keine Prüfung durch zugelassene Rechtsanwälte, Steuerberater oder Wirtschaftsprüfer.",
            "Keine Finanz- oder Versicherungsvermittlung: Kalkulationen (DSCR, DCF, Policen-Prüfungen) sind unverbindliche Modellrechnungen.",
            "Freigabevorbehalt: Vertragsentwürfe, Klauseln und Schreiben dürfen erst nach fachlicher Endkontrolle im Rechtsverkehr verwendet werden.",
        ),
    },
    "med_chem_science": {
        "icon": "⚕️",
        "title": "Hinweis zu Medizin-, Chemie- & Ingenieur-Profilen",
        "law_pill": "Gemäß Art. 2 EU-MDR (2017/745), HWG, Heilberufsrecht & REACH/CLP",
        "bullets": (
            "Kein Medizinprodukt: Archon OS ist kein zugelassenes Medizinprodukt im Sinne der EU-MDR (2017/745) oder IVDR.",
            "Keine Heilbehandlung oder Diagnose: Ausgaben stellen keine ärztliche Diagnose, Therapieempfehlung oder Arzneimittelverordnung dar.",
            "Gefahrstoff- & Anlagensicherheit: Chemische Rezepturen, Sicherheitsdatenblätter (REACH/CLP) und CE-/Normenprüfungen erfordern zwingend die Freigabe durch befähigte Personen.",
        ),
    },
    "construction_permit": {
        "icon": "🏗️",
        "title": "Hinweis zu Baurechts- & Bauvorlage-Profilen",
        "law_pill": "Gemäß BauGB, Landesbauordnung (LBO) & HOAI",
        "bullets": (
            "Keine Bauvorlageberechtigung: Ausgaben ersetzen keinen bauvorlageberechtigten Entwurfsverfasser, Tragwerksplaner oder öffentlich bestellten Vermessungsingenieur.",
            "Behördliche Verbindlichkeit: Rechtsverbindliche Aussagen zur Bebaubarkeit erfolgen ausschließlich durch positiven Bauvorbescheid oder Baugenehmigung.",
        ),
    },
}

LIABILITY_CONFIRMATION_PHRASE = (
    "Ich habe den Haftungs- und Berufsrechts-Hinweis gelesen und bestätige "
    "die Nutzung ausschließlich als Entscheidungshilfe."
)


def liability_group_for_profile(prof: Optional[Dict[str, Any]]) -> Optional[str]:
    """D15-H3: Domäne 4 vollstaendig — `category.startswith('4.')` fuer alle Baurollen."""
    if not isinstance(prof, dict):
        return None
    pid = str(prof.get("id") or "")
    cat = str(prof.get("category") or "").lower()
    if cat.startswith("4.") or pid in _LIABILITY_CONSTRUCTION_IDS:
        return "construction_permit"
    if cat.startswith("3.") or pid in _LIABILITY_LEGAL_IDS:
        return "legal_tax_finance"
    if cat.startswith("8.") or pid in _LIABILITY_MED_CHEM_IDS:
        return "med_chem_science"
    return None


def liability_disclaimer_for_profile(prof: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """Liefert den kanonischen Hinweis inkl. SHA-256 ueber seinen Text."""
    group = liability_group_for_profile(prof)
    if group is None or not isinstance(prof, dict):
        return None
    data = _LIABILITY_GROUPS[group]
    canonical = "\n".join(
        [str(data["title"]), str(data["law_pill"]), *[str(b) for b in data["bullets"]]]
    )
    return {
        "group": group,
        "icon": str(data["icon"]),
        "title": str(data["title"]),
        "law_pill": str(data["law_pill"]),
        "bullets": tuple(str(b) for b in data["bullets"]),
        "confirmation_phrase": LIABILITY_CONFIRMATION_PHRASE,
        "sha256": hashlib.sha256(canonical.encode("utf-8")).hexdigest(),
    }


def _liability_store_path(store_path: Optional[str] = None) -> str:
    return str(store_path or os.environ.get("ARCHON_LIABILITY_ACK_STORE")
               or os.path.join(OPT_DATA_DIR, "liability_acknowledgements.json"))


def _load_liability_acks(store_path: Optional[str] = None) -> List[Dict[str, Any]]:
    path = _liability_store_path(store_path)
    if not os.path.isfile(path):
        return []
    try:
        with open(path, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        return [r for r in data if isinstance(r, dict)] if isinstance(data, list) else []
    except Exception as exc:
        # Korrupt/unlesbar => keine gueltige Bestaetigung (fail-closed).
        logger.error("[Liability] Ack-Store %s nicht lesbar: %s", path, exc)
        return []


def _write_liability_acks(records: List[Dict[str, Any]], store_path: Optional[str] = None) -> None:
    path = _liability_store_path(store_path)
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    tmp = f"{path}.tmp-{os.getpid()}"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(records, fh, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def _default_liability_audit_event(record: Dict[str, Any]) -> None:
    from backend.audit_log import chained_audit_log

    chained_audit_log.record_event(
        category="compliance",
        action="liability_disclaimer_acknowledged",
        agent_id=str(record["agent_id"]),
        payload={
            "approval_id": record["approval_id"],
            "actor": record["actor"],
            "agent_id": record["agent_id"],
            "group": record["group"],
            "disclaimer_sha256": record["disclaimer_sha256"],
            "confirmation_phrase": record["confirmation_phrase"],
        },
    )


def record_liability_acknowledgement(
    prof: Dict[str, Any],
    actor: str,
    *,
    store_path: Optional[str] = None,
    audit_event_fn: Optional[Any] = None,
) -> Dict[str, Any]:
    """Serverseitige, signierte Pflicht-Bestaetigung mit Audit-Event.

    Ein fehlgeschlagenes Audit-Event bricht die Bestaetigung ab (fail-closed):
    ohne Audit gibt es keinen acknowledgement record.
    """
    disclaimer = liability_disclaimer_for_profile(prof)
    if disclaimer is None:
        raise ValueError("Profil ist nicht haftungsrelevant — keine Bestaetigung noetig.")
    actor_clean = str(actor or "").strip()
    if not actor_clean:
        raise ValueError("Bestaetigung ohne verifizierten actor ist ungueltig (fail-closed).")
    record = {
        "approval_id": uuid.uuid4().hex,
        "agent_id": str(prof.get("id") or ""),
        "actor": actor_clean,
        "group": str(disclaimer["group"]),
        "disclaimer_sha256": str(disclaimer["sha256"]),
        "confirmation_phrase": LIABILITY_CONFIRMATION_PHRASE,
        "confirmed_at": datetime.now(timezone.utc).isoformat(),
    }
    event_fn = audit_event_fn if audit_event_fn is not None else _default_liability_audit_event
    try:
        event_fn(dict(record))
    except Exception as exc:
        raise RuntimeError(f"Haftungs-Bestaetigung nicht auditiert: {exc}") from exc
    records = _load_liability_acks(store_path)
    records.append(record)
    _write_liability_acks(records, store_path)
    return record


def active_liability_acknowledgement(
    prof: Dict[str, Any], store_path: Optional[str] = None
) -> Optional[Dict[str, Any]]:
    """Nur Bestaetigungen zum AKTUELLEN Hinweis-Text zaehlen (Drift = fail-closed)."""
    disclaimer = liability_disclaimer_for_profile(prof)
    if disclaimer is None:
        return None
    matches = [
        r for r in _load_liability_acks(store_path)
        if r.get("agent_id") == str(prof.get("id") or "")
        and r.get("disclaimer_sha256") == disclaimer["sha256"]
        and r.get("approval_id")
        and r.get("actor")
        and r.get("confirmed_at")
    ]
    return matches[-1] if matches else None


def require_liability_acknowledgement(
    prof: Dict[str, Any], store_path: Optional[str] = None
) -> Dict[str, Any]:
    """HITL-Gate: ohne audited acknowledgement hart ablehnen."""
    ack = active_liability_acknowledgement(prof, store_path=store_path)
    if ack is None:
        disclaimer = liability_disclaimer_for_profile(prof)
        raise PermissionError(
            "LIABILITY_ACK_REQUIRED: " + str((disclaimer or {}).get("title") or "Pflicht-Hinweis")
        )
    return ack


def liability_notice_block(
    prof: Dict[str, Any], store_path: Optional[str] = None
) -> str:
    """Prompt-Block mit Hinweis und maschinenlesbarem Ack-Status."""
    disclaimer = liability_disclaimer_for_profile(prof)
    if disclaimer is None:
        return ""
    ack = active_liability_acknowledgement(prof, store_path=store_path)
    lines = [
        LIABILITY_MARKER + " (Pflicht, nicht abdingbar): " + str(disclaimer["title"]),
        str(disclaimer["law_pill"]),
        *[f"- {b}" for b in disclaimer["bullets"]],
    ]
    if ack:
        lines.append(
            f"LIABILITY_ACK_OK approval_id={ack['approval_id']} actor={ack['actor']} "
            f"at={ack['confirmed_at']} sha256={disclaimer['sha256']}"
        )
    else:
        lines.append(
            f"LIABILITY_ACK_REQUIRED sha256={disclaimer['sha256']}: "
            "Keine substantielle Antwort, keine externally wirksame Aussage und keine Tool-Aktion, "
            "bevor die Bestaetigung im Server-Log vorliegt. Nur den Hinweis ausgeben."
        )
    return "\n".join(lines)


# M8/D15-H5: der Gate-Konsument liest den englischen Kanonik-Marker; die
# DE-SOUL-Templates fuehren ihn bilingual, damit Sprache und Tool-SSOT nicht
# auseinanderlaufen. Beide Formen muessen normalisiert werden koennen.
_PROMPT_TOOLS_LINE_RE = re.compile(
    r"^- \*\*[^\n]*(?:Authorized System Tools & MCP Servers|Autorisierte System-Tools & MCP-Server)[^\n]*$",
    re.MULTILINE,
)

_SKILLS_LINE_RE = re.compile(
    r"^- \*\*(?:Assigned Specialist Skills|Zugewiesene Fach-Skills[^\n]*):\*\*.*$",
    re.MULTILINE,
)


def _canonical_skills_line(skills: Any) -> str:
    """Einzige Quelle der Skill-Bewerbung ist das `skills`-Array des Profils."""
    values = [str(s).strip() for s in (skills or []) if str(s).strip()] if isinstance(skills, (list, tuple, set)) else []
    rendered = ", ".join(f"`{s}`" for s in values) if values else "Standard Capability Arsenal"
    return f"- **Assigned Specialist Skills:** {rendered}"


def _rewrite_prompt_skills_line(prompt: str, skills: Any) -> str:
    text = str(prompt or "")
    return _SKILLS_LINE_RE.sub(_canonical_skills_line(skills), text, count=1) if _SKILLS_LINE_RE.search(text) else text


def sanitize_prompt_tool_declaration(system_prompt: str, prof: Optional[Dict[str, Any]]) -> str:
    """D15-H5: Tool-Deklaration im Prompt aus der `tools`-SSOT neu erzeugen."""
    base = str(system_prompt or "")
    if not isinstance(prof, dict):
        return base
    try:
        from backend.delegation_isolation import declared_tools_from_prompt, effective_profile_tools

        actual = effective_profile_tools(prof)
        if declared_tools_from_prompt(base) == actual:
            return base
        matched = _PROMPT_TOOLS_LINE_RE.search(base)
        label = (
            "Autorisierte System-Tools & MCP-Server / Authorized System Tools & MCP Servers"
            if matched and "Autorisierte" in matched.group(0)
            else "Authorized System Tools & MCP Servers"
        )
        line = f"- **{label}:** " + ", ".join(f"`{t}`" for t in actual)
        if _PROMPT_TOOLS_LINE_RE.search(base):
            return _PROMPT_TOOLS_LINE_RE.sub(line, base, count=1)
    except Exception as exc:
        logger.error("[Profiles] Prompt-Tool-Deklaration nicht normalisiert: %s", exc)
    return base


_NEG_SCOPE_MARKER_DE = "NEGATIVE_SCOPE (Strikt verboten / Nicht-Zustaendigkeiten):"
_NEG_SCOPE_MARKER_EN = "NEGATIVE_SCOPE (Strictly forbidden / Out of scope):"


def _negative_scope_text(value: Any) -> str:
    if isinstance(value, (list, tuple, set)):
        return "; ".join(str(x).strip() for x in value if str(x).strip())
    return str(value or "").strip()


def _prompt_is_english(text: str, prof: Optional[Dict[str, Any]] = None) -> bool:
    """Sprachwahl am injizierten Prompt, nicht an der UI-Sprache."""
    low = str(text or "").lower()
    en_hits = len(re.findall(
        r"\b(you are|never|must not|shall not|without authorisation|responsibilities|competencies|authorized)\b",
        low,
    ))
    de_hits = len(re.findall(
        r"\b(du bist|sie sind|niemals|darf nicht|nicht zustaendig|zustaendigkeiten|verantwortlich|befugt)\b",
        low,
    ))
    if en_hits != de_hits:
        return en_hits > de_hits
    if isinstance(prof, dict):
        prompt_en = str(prof.get("prompt_en") or prof.get("system_prompt_en") or "").strip()
        return bool(prompt_en and prompt_en == str(text or "").strip())
    return False


def append_negative_scope(
    system_prompt: str, prof: Optional[Dict[str, Any]]
) -> str:
    """Haengt die passende Negativabgrenzung sprachkonsistent und genau einmal an.

    F2c/D15: der gespeicherte Prompt ist vielfach englisch und enthaelt schon
    ``negative_scope_en``. Frueher wurde trotzdem zusaetzlich die deutsche
    Variante aus dem JSON-Fallback angehaengt (zweisprachige Doppelabgrenzung).
    Jetzt: Sprache aus dem Prompt ableiten, DE/EN-Varianten als semantisch
    aequivalenten Schutz erkennen und nur einmal injizieren.
    """
    base = sanitize_prompt_tool_declaration(str(system_prompt or ""), prof)
    if not isinstance(prof, dict):
        return base
    neg_de = _negative_scope_text(prof.get("negative_scope"))
    neg_en = _negative_scope_text(prof.get("negative_scope_en"))
    english = _prompt_is_english(base, prof)
    chosen = neg_en if (english and neg_en) else (neg_de or neg_en)
    # Idempotenz: Marker ODER eine der beiden Sprachvarianten ist bereits da.
    already = (
        "NEGATIVE_SCOPE" in base
        or bool(neg_de and neg_de in base)
        or bool(neg_en and neg_en in base)
    )
    if chosen and not already:
        marker = _NEG_SCOPE_MARKER_EN if chosen == neg_en else _NEG_SCOPE_MARKER_DE
        sep = "\n\n" if base else ""
        base = f"{base}{sep}{marker}\n{chosen}"
    notice = liability_notice_block(prof)
    if notice and LIABILITY_MARKER not in base:
        base = f"{base}\n\n{notice}"
    return base


def effective_budget_for_profile(prof: Dict[str, Any]) -> Dict[str, Any]:
    """D15-M3: `status != active` bedeutet eine effektive Budget-NULL.

    Die Rohwerte in der SSOT bleiben als Aktivierungs-Vorlage erhalten; der
    Produktivpfad darf sie ohne `status=active` nicht ausgeben.
    """
    if str(prof.get("status") or "") == "active":
        return {
            "daily_token_budget": prof.get("daily_token_budget") or 0,
            "daily_cost_limit_eur": prof.get("daily_cost_limit_eur") or 0.0,
            "monthly_cost_limit_eur": prof.get("monthly_cost_limit_eur") or 0.0,
        }
    return {
        "daily_token_budget": 0,
        "daily_cost_limit_eur": 0.0,
        "monthly_cost_limit_eur": 0.0,
    }


def validate_status_budget_ssot(
    profiles: Optional[List[Dict[str, Any]]] = None,
    profiles_path: Optional[str] = None,
    org_path: Optional[str] = None,
) -> Dict[str, Any]:
    """D15-M3 CI-Gate: Status-SSOT und `status != active ⇒ budget = 0`."""
    if profiles is None:
        with open(profiles_path or os.path.join(APP_ROOT, "agent_profiles.json"),
                  "r", encoding="utf-8") as fh:
            profiles = json.load(fh)
    with open(org_path or os.path.join(APP_ROOT, "config", "org_hierarchy.json"),
              "r", encoding="utf-8") as fh:
        org = json.load(fh)
    org_nodes = {str(n.get("id")): n for n in org.get("nodes", []) if isinstance(n, dict)}
    status_mismatches = [
        str(p.get("id")) for p in profiles
        if str(p.get("id")) in org_nodes
        and str(p.get("status") or "") != str(org_nodes[str(p.get("id"))].get("status") or "")
    ]
    budget_violations = [
        str(p.get("id")) for p in profiles
        if any(effective_budget_for_profile(p)[key] for key in (
            "daily_token_budget", "daily_cost_limit_eur", "monthly_cost_limit_eur"
        )) and str(p.get("status") or "") != "active"
    ]
    return {
        "status_mismatches": status_mismatches,
        "budget_violations": budget_violations,
        "ok": not status_mismatches and not budget_violations,
    }


def get_approval_authority_ids() -> frozenset:
    """B6: nur verifizierte menschliche Principals als Freigabeinstanz.

    Der Autoritätsknoten im Organigramm bleibt die Rolle (HITL-Klassifikation),
    aber die tatsächlich freigabeberechtigten Principal-IDs stehen in
    ``approval_principal_ids``. Agentenprofil-IDs werden nie zurueckgegeben.
    Zusaetzlich zaehlen nur aktiv *und* verifiziert delegierte menschliche
    Stellvertreter (SSOT: backend.approval_engine / Policy-Engine).
    """
    path = os.path.join(APP_ROOT, "config", "org_hierarchy.json")
    try:
        from backend.approval_policy_engine import is_agent_or_system_identity

        with open(path, "r", encoding="utf-8") as fh:
            org = json.load(fh)
        principals: set[str] = set()
        for node in org.get("nodes", []):
            if not isinstance(node, dict):
                continue
            if node.get("is_approval_authority") is not True:
                continue
            if str(node.get("status") or "") != "active":
                continue
            for raw in node.get("approval_principal_ids") or []:
                principal = str(raw or "").strip()
                if principal and not is_agent_or_system_identity(principal):
                    principals.add(principal)
        if not principals:
            logger.error("[Profiles] Kein menschlicher Principal als Freigabeinstanz — fail-closed.")
            return frozenset()
        try:
            from backend.approval_engine import active_delegated_principals

            principals.update(active_delegated_principals(principals))
        except Exception as exc:
            logger.warning("[Profiles] Delegation nicht aufloesbar (fail-closed): %s", exc)
        return frozenset(principals)
    except Exception as exc:
        logger.error("[Profiles] Organigramm fuer Freigabeinstanz nicht lesbar: %s", exc)
        return frozenset()


def get_liability_router() -> Any:
    """D15-H3: HTTP-Fassade fuer die audited acknowledgement.

    Der Router wird bewusst hier (neben der Helper-SSOT) definiert und muss
    vom Router-Owner einmalig per ``app.include_router(get_liability_router())``
    eingebunden werden. Ohne Einbindung bleibt der Prompt-Gate aktiv: Es gibt
    keine Bestaetigung und damit keine Freigabe (fail-closed).
    """
    router = APIRouter()

    @router.post("/api/v1/profiles/liability-ack")
    def api_record_liability_ack(request: Request, req: LiabilityAckRequest) -> Dict[str, Any]:
        from backend.rbac_guards import require_session_actor

        # Actor NIE aus dem Body: nur die verifizierte Session ist quellhaft.
        actor = require_session_actor(request)
        prof = next(
            (p for p in api_get_hermes_profiles() if str(p.get("id") or "") == req.agent_id),
            None,
        )
        if prof is None:
            raise HTTPException(status_code=404, detail="Profil nicht gefunden.")
        disclaimer = liability_disclaimer_for_profile(prof)
        if disclaimer is None:
            raise HTTPException(status_code=422, detail="Profil ist nicht haftungsrelevant.")
        if req.confirmation_phrase.strip() != LIABILITY_CONFIRMATION_PHRASE:
            raise HTTPException(status_code=422, detail="Bestaetigungstext stimmt nicht.")
        if (
            req.disclaimer_sha256.strip()
            and req.disclaimer_sha256.strip() != disclaimer["sha256"]
        ):
            raise HTTPException(status_code=422, detail="Hinweis-Hash stimmt nicht.")
        record = record_liability_acknowledgement(prof, actor)
        return {
            "status": "success",
            "approval_id": record["approval_id"],
            "agent_id": record["agent_id"],
            "actor": record["actor"],
            "confirmed_at": record["confirmed_at"],
        }

    return router


__all__ = [
    "DEFAULT_HERMES_TOOLS", "ALL_HERMES_TOOLS", "AgentProfileValidationSchema",
    "UNAVAILABLE_TOOLS", "COMPUTER_USE_UNAVAILABLE_REASON",
    "is_tool_available", "tool_availability",
    "get_hermes_profiles_base_dirs", "get_primary_hermes_profiles_dir",
    "invalidate_hermes_profiles_cache", "api_get_hermes_profiles",
    "resolve_wired_skills", "append_negative_scope", "sanitize_prompt_tool_declaration",
    "liability_group_for_profile", "liability_disclaimer_for_profile",
    "liability_notice_block", "record_liability_acknowledgement",
    "active_liability_acknowledgement", "require_liability_acknowledgement",
    "effective_budget_for_profile", "validate_status_budget_ssot",
    "get_approval_authority_ids", "get_liability_router",
    "create_rolling_backup", "save_all_agent_profiles", "_HERMES_PROFILES_CACHE",
]
