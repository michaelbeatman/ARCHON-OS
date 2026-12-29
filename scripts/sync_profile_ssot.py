#!/usr/bin/env python3
"""
scripts/sync_profile_ssot.py
============================
K-4: Profil-SSOT bereinigen.

Kanonische Quelle (SSOT) ist ``agent_profiles.json``. Abgeleitete Artefakte:
  * ``.hermes/profiles/<id>/profile.yaml`` + ``SOUL.md`` (Hermes-Laufzeit)
  * ``roles.json`` (Rollen-Projektion fuer Boardroom / MCP-Gateway)

Usage:
    python scripts/sync_profile_ssot.py --check   # nur Drift melden (CI)
    python scripts/sync_profile_ssot.py --check --allow-missing-hermes --json
                                                 # CI: fehlendes .hermes/profiles tolerieren
    python scripts/sync_profile_ssot.py           # abgeleitete Dateien regenerieren
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import sys
from typing import Any, Dict, List, Optional

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if WORKSPACE_DIR not in sys.path:
    sys.path.insert(0, WORKSPACE_DIR)

PROFILES_JSON = os.path.join(WORKSPACE_DIR, "agent_profiles.json")
ROLES_JSON = os.path.join(WORKSPACE_DIR, "roles.json")
HERMES_PROFILES = os.path.join(WORKSPACE_DIR, ".hermes", "profiles")

# Felder, die roles.json als Projektion aus agent_profiles.json fuehrt.
# D15: Negativ-Abgrenzung und EN-Felder gehoeren zwingend dazu — sonst verliert
# jeder Konsument, der auf roles.json zurueckfaellt, die Rollensperren.
ROLE_FIELDS = (
    "id", "name", "name_en", "person_name", "callsign", "category", "category_en",
    "description", "description_en", "prompt", "prompt_en", "system_prompt",
    "system_prompt_en", "negative_scope", "negative_scope_en", "soul_mode",
    "skills", "status", "tools", "avatar", "avatar_url", "model", "provider",
    "reasoning_level", "is_favorite",
)


def _load_json(path: str) -> Any:
    with open(path, "r", encoding="utf-8") as fh:
        return json.load(fh)


def _profile_ids() -> List[str]:
    data = _load_json(PROFILES_JSON)
    if not isinstance(data, list):
        raise RuntimeError("agent_profiles.json muss eine Liste sein.")
    return [str(p.get("id") or "").strip() for p in data if isinstance(p, dict) and p.get("id")]


def _disk_ids() -> List[str]:
    if not os.path.isdir(HERMES_PROFILES):
        return []
    return sorted(
        name for name in os.listdir(HERMES_PROFILES)
        if os.path.isdir(os.path.join(HERMES_PROFILES, name)) and not name.startswith(".")
    )


def _role_ids() -> List[str]:
    data = _load_json(ROLES_JSON)
    if isinstance(data, dict):
        data = data.get("roles", [])
    if not isinstance(data, list):
        return []
    return [str(r.get("id") or "").strip() for r in data if isinstance(r, dict) and r.get("id")]


def _projection_hashes(path: str, fields: tuple[str, ...] = ROLE_FIELDS) -> Dict[str, str]:
    """D15: Feld-Hash je ID — ID-Mengen allein erkennen keine Divergenz.

    Der Hash deckt die komplette Rollen-Projektion ab (inkl. negative_scope,
    system_prompt und EN-Felder), nicht nur den Prompt.
    """
    data = _load_json(path)
    if isinstance(data, dict):
        data = data.get("roles", [])
    if not isinstance(data, list):
        return {}
    return {
        str(r.get("id")): hashlib.sha256(
            json.dumps(
                {field: r.get(field) for field in fields},
                ensure_ascii=False, sort_keys=True, default=str,
            ).encode("utf-8")
        ).hexdigest()
        for r in data if isinstance(r, dict) and r.get("id")
    }


def _prompt_hashes(path: str) -> Dict[str, str]:
    """Rueckwaertskompatible Prompt-Hashes (prompt_mismatch im Report)."""
    return _projection_hashes(path, ("prompt",))


def detect_drift(allow_missing_hermes: bool = False) -> Dict[str, Any]:
    """Liefert einen maschinenlesbaren Drift-Report (SSOT = agent_profiles.json).

    ``allow_missing_hermes`` greift nur, wenn ``.hermes/profiles`` gar nicht
    existiert oder leer ist (gitignored in einem sauberen CI-Checkout, Archon legt
    den leeren Ordner beim ersten Lesen an): fehlende Profilordner zaehlen dann
    nicht als Drift. Rollen-Drift und verwaiste Ordner bleiben
    weiterhin hart. Sobald ein Profilordner da ist, wird voll geprueft.
    """
    src = set(_profile_ids())
    disk = set(_disk_ids())
    roles = set(_role_ids())
    missing_dirs = sorted(src - disk)
    orphan_dirs = sorted(disk - src)
    missing_roles = sorted(src - roles)
    stale_roles = sorted(roles - src)
    src_prompts = _prompt_hashes(PROFILES_JSON)
    role_prompts = _prompt_hashes(ROLES_JSON)
    prompt_mismatch = sorted(
        k for k in src_prompts
        if k in role_prompts and src_prompts[k] != role_prompts[k]
    )
    src_fields = _projection_hashes(PROFILES_JSON)
    role_fields = _projection_hashes(ROLES_JSON)
    field_mismatch = sorted(
        k for k in src_fields
        if k in role_fields and src_fields[k] != role_fields[k]
    )
    disk_skipped = not disk and allow_missing_hermes
    effective_missing_dirs: List[str] = [] if disk_skipped else missing_dirs
    drift = bool(
        effective_missing_dirs or orphan_dirs or missing_roles or stale_roles
        or prompt_mismatch or field_mismatch
    )
    return {
        "ssot": "agent_profiles.json",
        "counts": {"ssot": len(src), "disk": len(disk), "roles": len(roles)},
        "missing_dirs": missing_dirs,
        "orphan_dirs": orphan_dirs,
        "missing_roles": missing_roles,
        "stale_roles": stale_roles,
        "prompt_mismatch": prompt_mismatch,
        "field_mismatch": field_mismatch,
        "disk_skipped": disk_skipped,
        "drift": drift,
    }


def _keep_chosen_avatar(pdir: str, prof: Dict[str, Any]) -> Dict[str, Any]:
    """Ein im Profil gewaehlter Avatar gewinnt vor dem Projektstand (Vorfall 29.12.2026)."""
    path = os.path.join(pdir, "profile.yaml")
    if not os.path.exists(path):
        return prof
    import yaml
    try:
        with open(path, "r", encoding="utf-8") as fh:
            existing = yaml.safe_load(fh)
    except (OSError, yaml.YAMLError):
        return prof
    chosen = (existing.get("avatar") or existing.get("avatar_url")) if isinstance(existing, dict) else None
    return {**prof, "avatar": chosen, "avatar_url": chosen} if chosen else prof


def _write_profile_yaml(pdir: str, prof: Dict[str, Any]) -> None:
    """Nutze den etablierten Schreiber aus sync_soul_modes, falls importierbar."""
    prof = _keep_chosen_avatar(pdir, prof)
    try:
        from scripts.sync_soul_modes import write_hermes_profile_yaml
        write_hermes_profile_yaml(pdir, prof, lang="de")
        return
    except Exception:
        pass
    # Fallback: minimaler, aber gueltiger profile.yaml-Inhalt.
    import yaml
    payload = {
        "name": prof.get("name") or prof.get("id"),
        "name_en": prof.get("name_en") or prof.get("name") or prof.get("id"),
        "person_name": prof.get("person_name") or prof.get("name") or prof.get("id"),
        "category": prof.get("category") or "1. Strategie, Führung & Lebensplanung",
        "description": prof.get("description") or "",
        "description_en": prof.get("description_en") or prof.get("description") or "",
        "role_id": prof.get("id"),
        "avatar": prof.get("avatar") or "/static/avatars/hermes_default_avatar.png",
        "avatar_url": prof.get("avatar_url") or prof.get("avatar") or "",
        "tools": list(prof.get("tools") or ["web_search"]),
        "skills": list(prof.get("skills") or []),
        "status": prof.get("status") or "active",
        "provider": prof.get("provider") or "omniroute",
        "model": prof.get("model") or "deepseek/deepseek-chat",
    }
    with open(os.path.join(pdir, "profile.yaml"), "w", encoding="utf-8") as fh:
        yaml.safe_dump(payload, fh, allow_unicode=True, sort_keys=False)


# Provider -> zugehoerige Env-Schluessel, die Hermes pro Profil isoliert
# liest (_scoped_key_env: kein "Borgen" fremder Profil-Keys, kein globaler
# Fallback). Ohne diese Datei scheitert ein Profil schon bei der Provider-
# Aufloesung ("No LLM provider configured"), bevor ein Modell antwortet.
PROVIDER_ENV_KEYS: Dict[str, List[str]] = {
    "omniroute": ["OMNIROUTE_API_KEY"],
    "openrouter": ["OPENROUTER_API_KEY"],
    "anthropic": ["ANTHROPIC_API_KEY"],
    "openai": ["OPENAI_API_KEY"],
    "deepseek": ["DEEPSEEK_API_KEY"],
    "google": ["GOOGLE_API_KEY", "GEMINI_API_KEY"],
    "gemini": ["GEMINI_API_KEY", "GOOGLE_API_KEY"],
    "groq": ["GROQ_API_KEY"],
    "mistral": ["MISTRAL_API_KEY"],
    "nvidia": ["NVIDIA_API_KEY"],
    "opencode": ["OPENCODE_GO_API_KEY", "OPENCODE_ZEN_API_KEY"],
    "opencode-go": ["OPENCODE_GO_API_KEY"],
    "opencode-zen": ["OPENCODE_ZEN_API_KEY"],
}
_ALL_PROVIDER_KEYS = sorted({k for keys in PROVIDER_ENV_KEYS.values() for k in keys})


def ensure_profile_env_file(
    pdir: str,
    provider: Optional[str] = None,
    source: Optional[Dict[str, str]] = None,
) -> bool:
    """Trägt die zum Provider gehörenden Schlüssel aus der Umgebung in die
    profil-eigene ``.env`` ein (fehlende ergänzen, vorhandene nie überschreiben).

    ``source`` erlaubt Backfills aus einer .env-Datei (Repo/Desktop), statt
    nur aus os.environ. Werte werden nie geloggt. Rueckgabe: Datei aktiv.
    """
    vals = dict(os.environ)
    if source:
        vals.update({k: v for k, v in source.items() if v})
    wanted = PROVIDER_ENV_KEYS.get(str(provider or "").strip().lower()) or _ALL_PROVIDER_KEYS
    to_add = {k: vals[k] for k in wanted if vals.get(k) and "\n" not in vals[k] and "\r" not in vals[k]}
    if not to_add:
        return False
    env_path = os.path.join(pdir, ".env")
    existing_names = set()
    prefix = ""
    if os.path.exists(env_path):
        with open(env_path, "r", encoding="utf-8", errors="ignore") as fh:
            content = fh.read()
        prefix = content if content.endswith("\n") or not content else content + "\n"
        for line in content.splitlines():
            stripped = line.strip()
            if stripped and not stripped.startswith("#") and "=" in stripped:
                existing_names.add(stripped.split("=", 1)[0].strip().removeprefix("export ").strip())
    missing = {k: v for k, v in to_add.items() if k not in existing_names}
    if not missing and os.path.exists(env_path):
        return True
    header = prefix or "# Archon: Provider-Schluessel (vom Server uebernommen, nicht committen)\n"
    with open(env_path, "w", encoding="utf-8") as fh:
        fh.write(header)
        for key in sorted(missing):
            fh.write(f"{key}={missing[key]}\n")
    try:
        os.chmod(env_path, 0o600)
    except OSError:
        pass
    return True


def sync_profile_skills(pdir: str, assigned: List[str]) -> int:
    """Profil-Skills spiegeln: Nicht-zugewiesene Einträge entfernen, fehlende
    zugewiesene Skills per Skill-Index (rekursiv, inkl. verschachtelter
    Kategorie-Ordner wie autonomous-ai-agents/<id>) in den Profilordner
    kopieren. Rueckgabe: Anzahl neu kopierter Skills."""
    skills_sub = os.path.join(pdir, "skills")
    os.makedirs(skills_sub, exist_ok=True)
    assigned_set = set(assigned) | {s.replace("skill-", "") for s in assigned} | {f"skill-{s}" for s in assigned}
    for entry in sorted(os.listdir(skills_sub)):
        if entry.startswith("."):
            continue
        if entry not in assigned_set and os.path.splitext(entry)[0] not in assigned_set:
            full = os.path.join(skills_sub, entry)
            try:
                shutil.rmtree(full, ignore_errors=True) if os.path.isdir(full) else os.unlink(full)
            except OSError:
                pass
    try:
        from archon.core.skill_index import build_skills_file_index
        index = build_skills_file_index()
    except Exception:
        index = {}
    copied = 0
    for sk_id in assigned:
        dst = os.path.join(skills_sub, sk_id)
        if os.path.exists(dst):
            continue
        src_file = index.get(sk_id)
        if src_file and os.path.exists(src_file):
            try:
                shutil.copytree(os.path.dirname(src_file), dst)
                copied += 1
            except OSError:
                pass
    return copied


def sync() -> Dict[str, Any]:
    """Regeneriert alle abgeleiteten Artefakte aus agent_profiles.json."""
    before = detect_drift()
    profiles = _load_json(PROFILES_JSON)
    if not isinstance(profiles, list):
        raise RuntimeError("agent_profiles.json muss eine Liste sein.")

    # D15-H1: AUS NAHRUNG DER SCHREIBER. _write_profile_yaml() ruft
    # enrich_profile_english_fields() und mutiert dabei die Profil-Dicts
    # (name_en, category_en, negative_scope ...). Wuerde man die Projektion
    # danach bauen, entstaenden Felder, die in der SSOT gar nicht existieren
    # -> kuenstlicher field_mismatch trotz identischem Inhalt.
    role_rows: List[Dict[str, Any]] = [
        {field: prof.get(field) for field in ROLE_FIELDS if field in prof}
        for prof in profiles
        if isinstance(prof, dict) and prof.get("id")
    ]

    created_dirs: List[str] = []
    for prof in profiles:
        pid = str(prof.get("id") or "").strip()
        if not pid:
            continue
        pdir = os.path.join(HERMES_PROFILES, pid)
        os.makedirs(pdir, exist_ok=True)
        if not os.path.exists(os.path.join(pdir, "profile.yaml")):
            created_dirs.append(pid)
        _write_profile_yaml(pdir, prof)
        ensure_profile_env_file(pdir, prof.get("provider"))
        sync_profile_skills(pdir, list(prof.get("skills") or []))
        soul = os.path.join(pdir, "SOUL.md")
        if not os.path.exists(soul):
            with open(soul, "w", encoding="utf-8") as fh:
                fh.write(
                    f"# {prof.get('person_name') or prof.get('name') or pid}\n\n"
                    f"{prof.get('system_prompt') or prof.get('prompt') or ''}\n"
                )

    # roles.json als reine Projektion neu schreiben (mit Backup).
    # Die Zeilen wurden VOR allen Mutationen durch _write_profile_yaml erstellt.
    if os.path.exists(ROLES_JSON):
        shutil.copy2(ROLES_JSON, ROLES_JSON + ".ssot_backup")
    with open(ROLES_JSON + ".tmp", "w", encoding="utf-8") as fh:
        json.dump(role_rows, fh, indent=2, ensure_ascii=False)
    os.replace(ROLES_JSON + ".tmp", ROLES_JSON)

    after = detect_drift()
    return {"before": before, "after": after, "created_dirs": created_dirs}


def main() -> int:
    parser = argparse.ArgumentParser(description="Archon OS Profile-SSOT Sync/Check")
    parser.add_argument("--check", action="store_true", help="Nur Drift melden, nichts schreiben")
    parser.add_argument("--json", action="store_true", help="Report als JSON ausgeben")
    parser.add_argument(
        "--allow-missing-hermes", action="store_true",
        help="Fehlendes .hermes/profiles in der Drift-Entscheidung ignorieren (CI)",
    )
    args = parser.parse_args()

    report = detect_drift(allow_missing_hermes=args.allow_missing_hermes) if args.check else sync()
    display = report if args.check else report.get("after", report)
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        c = display.get("counts", {})
        print(f"SSOT (agent_profiles.json): {c.get('ssot')}")
        print(f"  Hermes-Profile:          {c.get('disk')}")
        print(f"  roles.json:              {c.get('roles')}")
        if report.get("drift"):
            for key in ("missing_dirs", "orphan_dirs", "missing_roles", "stale_roles", "prompt_mismatch", "field_mismatch"):
                vals = report.get(key) or []
                if vals:
                    print(f"  [!] {key}: {', '.join(vals[:10])}" + (" ..." if len(vals) > 10 else ""))
        else:
            print("  [OK] Keine Drift — alle drei Quellen konsistent.")

    if args.check and report.get("drift"):
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
