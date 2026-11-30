#!/usr/bin/env python3
"""
scripts/litestream_manager.py
Manager & Restore-Utility fuer kontinuierliche SQLite-Replikation (Litestream) in Archon OS.
Prueft WAL-Modus aller Datenbanken, Replikationsverzeichnisse und Restore-Integritaet.
"""

import os
import sys
import sqlite3
import argparse
import subprocess
from datetime import datetime
from typing import Any, Dict, List, Optional

try:
    import yaml  # PyYAML ist im Archon-Container und im .venv vorhanden
except ImportError:  # pragma: no cover - konservativer Fallback
    yaml = None

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HERMES_DIR = os.path.join(os.environ.get("USERPROFILE", os.path.expanduser("~")), ".hermes")
LITESTREAM_CONFIG_PATH = os.getenv(
    "ARCHON_LITESTREAM_CONFIG", os.path.join(WORKSPACE_DIR, "config", "litestream.yml")
).strip()

DATABASES = [
    {
        "name": "kanban.db",
        "path": os.path.join(HERMES_DIR, "kanban.db") if os.path.exists(HERMES_DIR) else "/opt/data/kanban.db",
        "desc": "Hermes Kanban Tasks (Single Source of Truth)"
    },
    {
        "name": "state.db",
        "path": os.path.join(HERMES_DIR, "state.db") if os.path.exists(HERMES_DIR) else "/opt/data/state.db",
        "desc": "Hermes Session Context & Dialog Logs"
    },
    {
        "name": "agentic_memory.db",
        "path": os.path.join(WORKSPACE_DIR, "data", "agentic_memory.db"),
        "desc": "Archon 5-Tabellen Langzeitgedaechtnis"
    }
]

def config_database_targets(config_path: Optional[str] = None) -> List[Dict[str, Any]]:
    """D03/MED: Replikationsziele aus der SSOT ``config/litestream.yml``.

    Der alte hartkodierte Katalog pruefte ``agentic_memory.db``, waehrend die
    SSOT ops.db/business.db/Hermes-DBs und den Tenant-Ordner repliziert. Ein
    --check gegen die falsche Datei behauptete Replikationsbereitschaft.
    Ohne lesbare Config/ohne Ziele ist der Check fail-closed (leere Liste).
    """
    path = str(config_path or LITESTREAM_CONFIG_PATH)
    try:
        with open(path, "r", encoding="utf-8") as fh:
            raw = fh.read()
    except OSError as exc:
        print(f"  [X] Litestream-Config nicht lesbar: {path}: {exc}")
        return []

    targets: List[Dict[str, Any]] = []
    seen = set()
    for entry in _config_entries(raw):
        configured = entry.get("path")
        if not configured:
            continue
        mapped = os.path.abspath(_resolve_config_path(configured))
        if mapped in seen:
            continue
        seen.add(mapped)
        targets.append({
            "name": os.path.basename(mapped),
            "path": mapped,
            "desc": f"Litestream-SSOT {configured}",
        })
    return targets


def check_wal_status(databases: Optional[List[Dict[str, Any]]] = None, config_path: Optional[str] = None):
    """Prueft WAL-Modus aller konfigurierten Replikationsziele (SSOT)."""
    print("=" * 65)
    print("  Archon OS – SQLite WAL & Litestream Bereitschafts-Prüfung")
    print("=" * 65)

    targets = list(databases) if databases is not None else config_database_targets(config_path)
    if not targets:
        print("  [X] Keine Replikationsziele aus der Litestream-SSOT — fail-closed.")
        return False

    all_ok = True
    for db in targets:
        p = db["path"]
        exists = os.path.exists(p)
        if not exists:
            print(f"  [-] {db['name']:<18}: DATEI FEHLT ({p})")
            all_ok = False
            continue

        try:
            conn = sqlite3.connect(p, timeout=5.0)
            cur = conn.cursor()
            mode = cur.execute("PRAGMA journal_mode;").fetchone()[0].upper()
            integrity = cur.execute("PRAGMA integrity_check;").fetchone()[0]
            size_kb = os.path.getsize(p) / 1024
            conn.close()

            status = "OK (WAL)" if mode == "WAL" else f"WARN ({mode})"
            if mode != "WAL":
                all_ok = False
            print(f"  [+] {db['name']:<18}: {status:<10} | Integrität: {integrity:<4} | {size_kb:.1f} KB")
        except Exception as e:
            print(f"  [X] {db['name']:<18}: FEHLER ({e})")
            all_ok = False

    print("=" * 65)
    if all_ok:
        print("[STATUS] Alle Datenbanken sind betriebsbereit für kontinuierliche Replikation.")
    else:
        print("[HINWEIS] Nicht alle Datenbanken sind im WAL-Modus. Führe 'enable-wal' aus.")
    return all_ok

def enable_wal_mode():
    """Aktiviert WAL-Modus auf allen erreichbaren Datenbanken."""
    print("[Aktion] Aktiviere PRAGMA journal_mode=WAL auf allen Datenbanken...")
    for db in DATABASES:
        p = db["path"]
        if os.path.exists(p):
            try:
                conn = sqlite3.connect(p, timeout=10.0)
                cur = conn.cursor()
                res = cur.execute("PRAGMA journal_mode=WAL;").fetchone()[0]
                conn.commit()
                conn.close()
                print(f"  -> {db['name']}: journal_mode={res}")
            except Exception as e:
                print(f"  -> {db['name']}: Fehler ({e})")

def _resolve_config_path(value: Any) -> str:
    """Mappt Container-Pfade aus litestream.yml auf den lokalen Host-Pfad.

    Im Container sind `/app/data` und `/opt/data` echte Mounts; auf dem
    Windows-Host/tests muessen dieselben Eintraege auf APP_DATA_DIR bzw.
    HERMES_DIR abgebildet werden, sonst prueft der Validator eine Datei,
    die es gar nicht gibt (false-positive statt fail-closed).
    """
    raw = str(value or "").strip().strip("\"'")
    if not raw:
        return ""
    if raw.startswith("/app/data/"):
        from backend.db_paths import APP_DATA_DIR
        return os.path.join(APP_DATA_DIR, raw[len("/app/data/"):])
    if raw.startswith("/opt/data/"):
        hermes_root = "/opt/data" if os.path.isdir("/opt/data") else HERMES_DIR
        return os.path.join(hermes_root, raw[len("/opt/data/"):])
    if os.path.isabs(raw):
        return raw
    return os.path.join(WORKSPACE_DIR, raw)


def _config_entries(raw: str) -> List[Dict[str, Any]]:
    """Liest die `dbs`-Liste der Config (YAML oder konservativer Text-Fallback)."""
    if yaml is not None:
        try:
            cfg = yaml.safe_load(raw) or {}
            return [d for d in (cfg.get("dbs") or []) if isinstance(d, dict)]
        except Exception:
            pass
    entries: List[Dict[str, Any]] = []
    for line in raw.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or not stripped.startswith("- "):
            continue
        body = stripped[2:].strip()
        if ":" not in body:
            continue
        key, _, value = body.partition(":")
        entries.append({key.strip(): value.strip().strip("\"'")})
    return entries


def validate_config_targets(config_path: Optional[str] = None) -> Dict[str, Any]:
    """D03-B2: jeder konfigurierte Replikationspfad muss echte Tabellen haben.

    Der fail-closed Validator `backend.db_paths.validate_litestream_target`
    war bisher toter Code. Diese Funktion verdrahtet ihn fuer alle
    `dbs[*].path`-Eintraege und wird von `main()` vor jeder Aktion gerufen.
    """
    path = str(config_path or LITESTREAM_CONFIG_PATH)
    result: Dict[str, Any] = {
        "config_path": path,
        "ok": True,
        "targets": [],
        "errors": [],
    }
    try:
        with open(path, "r", encoding="utf-8") as fh:
            raw = fh.read()
    except OSError as exc:
        result["ok"] = False
        result["errors"].append(f"Litestream-Config nicht lesbar: {path}: {exc}")
        return result

    from backend.db_paths import validate_litestream_target

    for entry in _config_entries(raw):
        configured = entry.get("path")
        if configured:
            mapped = _resolve_config_path(configured)
            try:
                result["targets"].append(validate_litestream_target(mapped))
            except Exception as exc:
                result["errors"].append(f"{configured}: {exc}")
            continue
        directory = entry.get("dir")
        if directory:
            mapped_dir = _resolve_config_path(directory)
            if not os.path.isdir(mapped_dir):
                result["errors"].append(
                    f"Litestream-Verzeichnis fehlt: {directory} -> {mapped_dir}"
                )
    result["ok"] = not result["errors"]
    return result


def main():
    parser = argparse.ArgumentParser(description="Archon OS Litestream Manager")
    parser.add_argument("--check", action="store_true", default=True, help="Status und WAL-Modus pruefen")
    parser.add_argument("--enable-wal", action="store_true", help="WAL-Modus auf allen Datenbanken erzwingen")
    parser.add_argument(
        "--config", default=LITESTREAM_CONFIG_PATH,
        help="Pfad zu litestream.yml (Default:ARCHON_LITESTREAM_CONFIG)",
    )
    args = parser.parse_args()

    validation = validate_config_targets(args.config)
    if not validation["ok"]:
        print("[FEHLER] Litestream-Replikationsziele ungueltig — Abbruch:", file=sys.stderr)
        for error in validation["errors"]:
            print(f"  - {error}", file=sys.stderr)
        raise SystemExit(1)
    print(
        f"[Litestream] {len(validation['targets'])} Replikationsziele validiert "
        f"({validation['config_path']})."
    )

    if args.enable_wal:
        enable_wal_mode()
        check_wal_status(config_path=args.config)
    else:
        check_wal_status(config_path=args.config)

if __name__ == "__main__":
    main()
