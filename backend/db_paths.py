"""Zentrale, deterministische Datenbank-Auflösung für Archon OS.

Problem vorher: Jedes Modul hatte eine eigene `_resolve_db()`, die den *ersten
existierenden* Pfad nahm. Lag irgendwo eine leere Datei gleichen Namens (z. B.
`/opt/data/agentic_memory.db`), band sich das Modul still an eine DB ohne
Tabellen — jede Query endete in `no such table: ...`, ohne sichtbare Ursache.

Regeln hier:
1. Pro Dateiname gibt es ein verbindliches Heimatverzeichnis (DB_HOME).
2. Ein Kandidat wird nur akzeptiert, wenn er tatsächlich Tabellen enthält.
3. Existiert kein brauchbarer Kandidat, wird der Heimatpfad zurückgegeben,
   damit das Modul sein Schema dort anlegen kann — nie ein fremder Leerling.
4. Jede verworfene Datei wird geloggt, damit Split-Brain auffällt.
5. Layer 0: kein Import von tenant_context/db_consolidation (siehe P20 unten).
"""

from __future__ import annotations

import logging
import os
import sqlite3
import threading
from typing import Callable, Optional

logger = logging.getLogger("archon.db_paths")

# P20: db_paths ist Layer 0 und importiert `tenant_context` /
# `db_consolidation` NIEMALS — beide registrieren stattdessen hier einen
# Callback. Unregistriert (Test, der nur db_paths importiert) gilt das alte
# Default-Verhalten: kein Tenant-/Konsolidierungs-Routing, data/-Fallback.
_TenantFn = Callable[[str, Optional[str]], Optional[str]]
_TENANT_RESOLVER: Optional[_TenantFn] = None
_CONSOLIDATION_RESOLVER: Optional[Callable[[str], Optional[str]]] = None


def register_tenant_resolver(fn: Optional[_TenantFn]) -> None:
    """P20: registriert den aktiven-Tenant-Resolver (Aufruf aus tenant_context)."""
    global _TENANT_RESOLVER
    _TENANT_RESOLVER = fn


def register_consolidation_resolver(fn: Optional[Callable[[str], Optional[str]]]) -> None:
    """P20: registriert den 28->3-Resolver (Aufruf aus db_consolidation)."""
    global _CONSOLIDATION_RESOLVER
    _CONSOLIDATION_RESOLVER = fn


# F-013 / D03: einzige autoritative busy_timeout für ALLE SQLite-Verbindungen
# (S-3.1). Früher standen 15000/10000/1500/5000 verstreut in den Modulen —
# Drift und Lock-Contention waren die Folge. Alle Module importieren diese
# Konstante; `audit_busy_timeout_ssot()` macht die SSOT-Behauptung prüfbar.
DB_BUSY_TIMEOUT_MS = 5000
DB_BUSY_TIMEOUT_S = DB_BUSY_TIMEOUT_MS / 1000.0

# WB-1: Memory-Mapped-I/O fuer WAL-Datenbanken (256 MB). mmap ist eine
# verbindungsbezogene Einstellung wie synchronous und muss daher an JEDER
# Verbindung gesetzt werden; bei Fehlern (z. B. eingeschraenktes Dateisystem)
# bleibt SQLite beim normalen I/O, ohne den Aufbau der Verbindung zu kippen.
DB_MMAP_SIZE_BYTES = 268435456

# F0/D03-MED (DEFERRED): busy_timeout-Ratchet ist bewusst datiert.
# 133 abweichende Setzer in 73 Dateien (Stichtag 28.11.2026) sind bis
# 2026-12-31 geduldet; `audit_log.py` / `api_key_manager.py` sind bekannte
# Drift und in dieser Welle NICHT aenderbar (nur dokumentiert, nicht gepatcht).
BUSY_TIMEOUT_RATCHET_DEADLINE = "2026-12-31"
BUSY_TIMEOUT_RATCHET_NOTES = (
    "DEFERRED: 133 Abweicher in 73 Dateien, Ratchet bis 2026-12-31.",
    "backend/audit_log.py:597 connect_timeout=30.0 — bekannte Drift, tabu in F0.",
    "backend/db_backup_manager.py:714 connect_timeout=2.0 — kurze Read-Only-Probe.",
    "probe_connection(path, timeout) fuer Proben einfuehren, danach Gate hart schalten.",
)

# F0/D03-MED: leere Root-DB `data/memory.db` (4096 B, 0 Tabellen) ist kein
# gueltiges Litestream-/Backup-Ziel (echte Daten: data/tenants/<tid>/memory.db).
# Bis litestream.yml/backup_archon.py auf Tenant-Ziele zeigen, gilt: fail-closed.
LITESTREAM_MEMORY_DB_POLICY = (
    "data/memory.db (Root) ist leer und darf nicht primäres Replikationsziel sein; "
    "Art.15/17 und Backups adressieren data/tenants/<tid>/memory.db."
)

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# W6: Test-DB-Isolation. Wenn pytest und der laufende Container gleichzeitig
# auf dasselbe Bind-Mount ./data/*.db schreiben, entsteht WAL-Korruption
# (am 23.11. passiert). Mit ARCHON_DATA_DIR zeigt ALLE DB-Auflösung auf ein
# getrenntes Verzeichnis. Muss VOR dem Import der App-Module gesetzt sein.
APP_DATA_DIR = os.path.abspath(
    os.getenv("ARCHON_DATA_DIR", "").strip() or os.path.join(WORKSPACE_DIR, "data")
)

# Hermes-Heimat (Agenten-State, Sessions, Kanban) — bleibt getrennt vom App-Data-Ordner.
HERMES_DATA_DIR = "/opt/data" if os.path.isdir("/opt/data") else os.path.expanduser("~/.hermes")

# Die 3 konsolidierten Ziel-Datenbanken (Phase 2.1)
CONSOLIDATED_DB_FILENAMES = ("ops.db", "business.db", "memory.db")

# Verbindliche Zuordnung: Datei -> Heimatverzeichnis.
DB_HOME = {
    "ops.db": APP_DATA_DIR,
    "business.db": APP_DATA_DIR,
    "memory.db": APP_DATA_DIR,
    "agentic_memory.db": APP_DATA_DIR,
    "contracts.db": APP_DATA_DIR,
    "deals.db": APP_DATA_DIR,
    "corporate.db": APP_DATA_DIR,
    "content_machine.db": APP_DATA_DIR,
    "kanban.db": HERMES_DATA_DIR,
    "state.db": HERMES_DATA_DIR,
    "shared-state.db": HERMES_DATA_DIR,
    "projects.db": HERMES_DATA_DIR,
}


def resolve_tenant_db(filename: str, company_id: Optional[str] = None) -> str:
    """Mandantenspezifische DB ueber den registrierten Resolver, sonst resolve_db.

    P20: kein Import von tenant_context — der Resolver wird per
    ``register_tenant_resolver`` von ``backend.tenant_context`` gesetzt.
    """
    resolver, base = _TENANT_RESOLVER, os.path.basename(filename)
    if resolver is not None:
        try:
            resolved = resolver(base, company_id)
        except Exception:
            resolved = None
        if resolved is not None:
            return resolved
    return resolve_db(base)


def _has_tables(path: str) -> bool:
    """True, wenn die Datei existiert und mindestens eine Tabelle enthält (read-only)."""
    if not os.path.isfile(path):
        return False
    try:
        con = sqlite3.connect(f"file:{path}?mode=ro", uri=True, timeout=DB_BUSY_TIMEOUT_S)
        try:
            rows = con.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
            return len(rows) > 0
        finally:
            con.close()
    except Exception:
        return False


def validate_litestream_target(db_path: str) -> dict:
    """F0/D03-MED: Replikationsziel darf keine leere SQLite-Datei sein.

    Die leere Root-`data/memory.db` wurde mit 10-s-Intervall repliziert,
    obwohl alle Memory-Daten in Tenant-DBs liegen. Fail-closed Ersatz fuer die
    Konfigaenderung in `litestream.yml` / `backup_archon.py` (tabu hier).
    """
    path = os.path.abspath(str(db_path or ""))
    if not os.path.isfile(path):
        raise RuntimeError(f"Litestream-Ziel fehlt: {path} — Replikation abgebrochen.")
    if os.path.getsize(path) == 0:
        raise RuntimeError(f"Litestream-Ziel ist leer: {path} — Replikation abgebrochen.")
    try:
        con = sqlite3.connect(f"file:{path}?mode=ro", uri=True, timeout=DB_BUSY_TIMEOUT_S)
        try:
            count = int(con.execute(
                "SELECT COUNT(*) FROM sqlite_master WHERE type='table'"
            ).fetchone()[0])
        finally:
            con.close()
    except sqlite3.Error as exc:
        raise RuntimeError(f"Litestream-Ziel nicht lesbar: {path}: {exc}") from exc
    if count == 0:
        raise RuntimeError(f"Litestream-Ziel '{path}' hat 0 Tabellen — leere Root-DB, kein Ziel.")
    return {"path": path, "table_count": count, "policy": LITESTREAM_MEMORY_DB_POLICY}


def db_candidates(filename: str) -> list[str]:
    # APP_DATA_DIR zur Laufzeit aus dem Modul-Global lesen (Tests monkeypatchen es).
    home = DB_HOME.get(filename, APP_DATA_DIR)
    other = HERMES_DATA_DIR if home == APP_DATA_DIR else APP_DATA_DIR
    raw = [
        os.path.join(home, filename),
        os.path.join(other, filename),
        os.path.join(HERMES_DATA_DIR, ".hermes", filename),
        os.path.expanduser(f"~/.hermes/{filename}"),
    ]
    seen: set[str] = set()
    ordered: list[str] = []
    for c in (os.path.abspath(r) for r in raw):
        if c not in seen:
            seen.add(c)
            ordered.append(c)
    return ordered


_RESOLVED_DB_CACHE: dict[str, str] = {}
_DB_PRAGMA_INITIALIZED: set[str] = set()
# D08/MED: Prüfung, PRAGMA und Cache-Mutation müssen atomar sein. Ohne Lock
# führen zwei parallele First-Connections denselben `journal_mode = WAL` aus;
# der zweite erhält SQLITE_BUSY und die "einmalige" Initialisierung ist
# faktisch mehrfach (und die Warnung irreführend).
_DB_PRAGMA_LOCK = threading.Lock()


def _route_via_callbacks(base: str) -> Optional[str]:
    """P20: Tenant-/Konsolidierungs-Routing ueber registrierte Callbacks.

    ``None`` = kein Callback zustaendig -> Aufrufer nutzt den Heimat-Resolver
    (ARCHON_DATA_DIR / data/-Fallback, unveraendert). Ein Fehler im
    Tenant-Resolver wird bei FULL_TENANT_ISOLATION NICHT geschluckt: sonst
    fiele die Aufloesung still auf einen nicht-Mandanten-Pfad (D03/HIGH).
    """
    tenant_fn, cons_fn = _TENANT_RESOLVER, _CONSOLIDATION_RESOLVER
    if tenant_fn is not None:
        try:
            tenant_path = tenant_fn(base, None)
        except Exception as exc:
            full_iso = os.environ.get("ARCHON_TENANT_FULL_ISOLATION", "1").strip().lower()
            if full_iso not in ("0", "false", "no", "off"):
                raise RuntimeError(
                    f"[db_paths] Tenant-Resolver fehlgeschlagen bei FULL_TENANT_ISOLATION "
                    f"für {base}: {exc}"
                ) from exc
            logger.debug(f"[db_paths] Tenant-Resolver nicht verfuegbar: {exc}")
        else:
            if tenant_path is not None:  # None = DB ist nicht mandantenfaehig
                return tenant_path
    if cons_fn is not None and base not in CONSOLIDATED_DB_FILENAMES:
        try:
            consolidated_path = cons_fn(base)
        except Exception as exc:
            logger.debug(f"[db_paths] Konsolidierungs-Check fuer {base} uebersprungen: {exc}")
        else:
            if consolidated_path is not None:  # None = keine Zieldatei mit Tabellen
                return os.path.abspath(consolidated_path)
    return None


def resolve_db(filename: str) -> str:
    """Liefert den Pfad zur richtigen DB-Datei. Erzeugt keine Datei.

    Ist die Phase-2-Konsolidierung (`ARCHON_DB_CONSOLIDATED=1` oder Manifest)
    aktiviert, werden Legacy-Dateinamen transparent auf `ops.db`, `business.db`
    oder `memory.db` umgeleitet, sobald die konsolidierte Zieldatei existiert.
    """
    # Cache-Treffer zuerst: ein bereits aufgeloester, existierender Pfad ist
    # autoritativ und loest keinen Resolver aus (kein Schema-Anlegen beim Lookup).
    cached = _RESOLVED_DB_CACHE.get(filename)
    if cached and os.path.isfile(cached):
        return cached
    routed = _route_via_callbacks(os.path.basename(str(filename or "").strip()))
    if routed is not None:
        return routed
    candidates = db_candidates(filename)
    preferred = candidates[0]

    # Test-Isolation: unter ARCHON_TEST_DB_ISOLATION=1 darf die Aufloesung NICHT
    # auf einen anderen Kandidaten ausweichen (z. B. ~/.hermes/<datei>). Sonst
    # lesen Tests die echten Laufzeit-DBs des Nutzers (Split-Brain; belegt:
    # 196 MB agentic_memory.db aus C:\Users\micha\.hermes kontaminierten Laeufe).
    if os.environ.get("ARCHON_TEST_DB_ISOLATION", "").strip().lower() in ("1", "true", "yes"):
        _RESOLVED_DB_CACHE[filename] = preferred
        return preferred

    for candidate in candidates:
        if _has_tables(candidate):
            if candidate != preferred:
                logger.warning(
                    "[db_paths] %s wird aus %s geladen (Heimat wäre %s). "
                    "Bitte Datei prüfen/migrieren, um Split-Brain zu vermeiden.",
                    filename, candidate, preferred,
                )
            _RESOLVED_DB_CACHE[filename] = candidate
            return candidate

    for candidate in candidates:
        if candidate != preferred and os.path.isfile(candidate):
            logger.error(
                "[db_paths] Verworfener Kandidat für %s: %s (%d Bytes, 0 Tabellen). "
                "Nutze stattdessen %s.",
                filename, candidate, os.path.getsize(candidate), preferred,
            )

    logger.info("[db_paths] %s wird unter %s neu initialisiert.", filename, preferred)
    return preferred


class ClosingConnection(sqlite3.Connection):
    """Verbindung, die sich am Ende eines with-Blocks deterministisch schliesst."""
    def __enter__(self):
        super().__enter__()
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        try:
            super().__exit__(exc_type, exc_val, exc_tb)
        finally:
            self.close()

def get_db_connection(db_name_or_path: str, timeout: Optional[float] = None) -> sqlite3.Connection:
    """Erzeugt eine gehärtete ClosingConnection mit busy_timeout und WAL-Modus.

    D03: `timeout` wird nur aus Kompatibilitätsgründen akzeptiert und ignoriert.
    connect()-Parameter und PRAGMA kommen ausschließlich aus der SSOT
    `DB_BUSY_TIMEOUT_MS` (5000 ms); ein abweichender Aufruferwert wird
    protokolliert, aber nie wirksam.
    """
    if timeout is not None and float(timeout) != DB_BUSY_TIMEOUT_S:
        logger.debug("[db_paths] Ignoriere timeout=%ss; SSOT=%s ms.", timeout, DB_BUSY_TIMEOUT_MS)
    if os.path.isabs(db_name_or_path) or "/" in db_name_or_path or "\\" in db_name_or_path:
        db_path = os.path.abspath(db_name_or_path)
    else:
        db_path = os.path.abspath(resolve_db(db_name_or_path))

    os.makedirs(os.path.dirname(db_path), exist_ok=True)
    conn = sqlite3.connect(db_path, timeout=DB_BUSY_TIMEOUT_S, factory=ClosingConnection)
    conn.execute(f"PRAGMA busy_timeout = {DB_BUSY_TIMEOUT_MS};")
    # W2: SQLite schaltet foreign_keys standardmässig AUS. Ohne dieses
    # PRAGMA wirkten deklarierte Relations und ON DELETE CASCADE nirgends
    # (verwaiste Zeilen in tasks/task_links, sessions/messages, ...).
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA cache_size = -32000;")
    conn.execute("PRAGMA temp_store = MEMORY;")
    wal_enabled = os.environ.get("ARCHON_DISABLE_WAL", "").strip().lower() not in ("1", "true", "yes")
    if db_path not in _DB_PRAGMA_INITIALIZED:
        # Der Lock schuetzt die gesamte Einmal-Initialisierung. `add()` darf
        # erst nach erfolgreichem PRAGMA erfolgen, damit ein Fehler beim
        # naechsten Verbindungsversuch erneut versucht wird.
        with _DB_PRAGMA_LOCK:
            if db_path not in _DB_PRAGMA_INITIALIZED:
                try:
                    if wal_enabled:
                        conn.execute("PRAGMA journal_mode = WAL;")
                    _DB_PRAGMA_INITIALIZED.add(db_path)
                except sqlite3.Error as exc:
                    logger.warning(f"[db_paths] WAL-PRAGMA fuer {db_path} fehlgeschlagen: {exc}")
    # D03/MED: `synchronous` ist verbindungsbezogen und GEHOERT AN JEDE
    # Connection — der Pfad-Cache darf ihn nicht ueberspringen (Folge-
    # Connections liefen sonst mit SQLite-Default FULL, erst recht nach einem
    # Restore-Cache-Reset). Nur journal_mode bleibt pfadbezogen gecached.
    if wal_enabled:
        try:
            conn.execute("PRAGMA synchronous = NORMAL;")
        except sqlite3.Error as exc:
            logger.warning(f"[db_paths] synchronous-PRAGMA fuer {db_path} fehlgeschlagen: {exc}")
        try:
            conn.execute(f"PRAGMA mmap_size = {DB_MMAP_SIZE_BYTES};")
        except sqlite3.Error as exc:
            logger.warning(f"[db_paths] mmap_size-PRAGMA fuer {db_path} fehlgeschlagen: {exc}")
    return conn


def audit_busy_timeout_ssot(
    root_dir: Optional[str] = None, *, include_connect_timeout: bool = True
) -> list[tuple[str, int, str]]:
    """Read-only Scan: findet vom SSOT abweichende busy_timeout-Setzer.

    Liefert ``[(relative_datei, zeile, literal), ...]``; leer = ausserhalb
    dieser Datei wird kein *abweichender* Wert gesetzt (5000 ms ist konform).

    D03/HIGH (F015): ``include_connect_timeout=True`` (DEFAULT AN) erkennt
    zusätzlich abweichende ``sqlite3.connect(..., timeout=<literal>)``-Werte
    (zweiter Setzer). Bekannte Altlasten sind per ``--allow-drift`` (datiert)
    tolerierbar; neue Drifts machen das Gate rot.
    """
    import re as _re

    root = os.path.abspath(root_dir or WORKSPACE_DIR)
    offenders: list[tuple[str, int, str]] = []
    # Nur Code-Verzeichnisse; Archive/Vaults/Backups/venvs sind irrelevant
    # und würden den Scan auf Windows minutenlang blockieren.
    code_dirs = ("backend", "archon", "scripts", "tests", "utils", "tools",
                 "views", "plugins", "config")
    files: list[str] = []
    for d in code_dirs:
        base = os.path.join(root, d)
        if not os.path.isdir(base):
            continue
        for dirpath, dirnames, filenames in os.walk(base):
            dirnames[:] = [x for x in dirnames if x != "__pycache__"]
            files.extend(os.path.join(dirpath, f) for f in filenames if f.endswith(".py"))
    files.extend(
        os.path.join(root, f) for f in os.listdir(root)
        if f.endswith(".py") and os.path.isfile(os.path.join(root, f))
    )
    pattern = _re.compile(r"busy_timeout\s*=\s*(\d+)", _re.I)
    connect_pattern = _re.compile(r"sqlite3\.connect\s*\([^)]*?\btimeout\s*=\s*(\d+(?:\.\d+)?)", _re.I)
    for full in files:
        rel = os.path.relpath(full, root).replace("\\", "/")
        if rel == "backend/db_paths.py":
            continue
        try:
            with open(full, "r", encoding="utf-8", errors="ignore") as fh:
                for lineno, line in enumerate(fh, 1):
                    match = pattern.search(line)
                    if match and int(match.group(1)) != DB_BUSY_TIMEOUT_MS:
                        offenders.append((rel, lineno, match.group(1)))
                    if include_connect_timeout:
                        c_match = connect_pattern.search(line)
                        if c_match and abs(float(c_match.group(1)) - DB_BUSY_TIMEOUT_S) > 1e-9:
                            offenders.append((rel, lineno, f"connect_timeout={c_match.group(1)}"))
        except OSError:
            continue
    return sorted(offenders)


def audit_busy_timeout_cli(argv: Optional[list[str]] = None) -> int:
    """D03/MED: echter Konsument des SSOT-Detektors (hartes Gate, exit!=0).

    Der Detektor war vorher toter Code. Dieser Einstieg macht die SSOT-Behauptung
    ``python -m backend.db_paths --audit-busy-timeout`` prüfbar. Bekannte
    Altlasten lassen sich einzeln über ``--allow-drift <pfad>`` tolerieren;
    neue Drifts machen den Exit-Code 1.
    """
    import argparse as _argparse
    import json as _json

    parser = _argparse.ArgumentParser(description="SSOT-Gate fuer SQLite busy_timeout")
    parser.add_argument("--audit-busy-timeout", action="store_true", help="Detektor ausfuehren")
    parser.add_argument("--root", default=None, help="Repo-Wurzel (Default: Workspace)")
    parser.add_argument(
        "--include-connect-timeout", action="store_true", default=True,
        help="Auch abweichende sqlite3.connect(timeout=...)-Literale melden (D03/HIGH, DEFAULT AN)",
    )
    parser.add_argument(
        "--no-include-connect-timeout", dest="include_connect_timeout", action="store_false",
        help="Connect-Timeout-Drift bewusst ignorieren (nur fuer Altlast-Diagnose)",
    )
    parser.add_argument(
        "--allow-drift", action="append", default=[],
        help="Bekannte Altlast als '<relative_datei>[:<zeile>]' tolerieren (mehrfach)",
    )
    args = parser.parse_args(argv)
    offenders = audit_busy_timeout_ssot(args.root, include_connect_timeout=bool(args.include_connect_timeout))
    allowed = set(args.allow_drift or ())
    unexpected = [
        (path, line, value) for path, line, value in offenders
        if path not in allowed and f"{path}:{line}" not in allowed
    ]
    print(_json.dumps({
        "ssot_ms": DB_BUSY_TIMEOUT_MS,
        "offenders": [{"file": p, "line": line_no, "value": v} for p, line_no, v in offenders],
        "unexpected": [{"file": p, "line": line_no, "value": v} for p, line_no, v in unexpected],
    }, ensure_ascii=False))
    return 1 if unexpected else 0


if __name__ == "__main__":  # pragma: no cover - CLI-Einstieg
    raise SystemExit(audit_busy_timeout_cli())
