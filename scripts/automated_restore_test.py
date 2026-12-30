"""
scripts/automated_restore_test.py
Automatisierter Restore- & Integritätstest für SQLite-Backups und Litestream-Replikate.
Führt einen wöchentlichen oder On-Demand Prüflauf in einer isolierten Wegwerf-Sandbox aus:
1. Restore echter Backup-Artefakte der konsolidierten DBs (ops/business/memory.db)
2. PRAGMA integrity_check & foreign_key_check
3. Smoke-Tests auf Kern-Tabellen & Datensätze
4. Alarmierung via NotificationHub (Telegram-Push bei Fehlern)
"""

import datetime
import glob
import gzip
import hashlib
import json
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
from typing import Any, Dict, List, Optional, Set

try:
    import yaml  # PyYAML 6.x ist im Archon-Container verfügbar
except ImportError:  # Fallback: minimale Textprüfung ohne PyYAML
    yaml = None

try:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if WORKSPACE_DIR not in sys.path:
    sys.path.insert(0, WORKSPACE_DIR)

HISTORY_FILE = os.path.join(WORKSPACE_DIR, "data", "restore_test_history.json")

# Audit 23.11.2026 / Härtung: Verzeichnis UND Namensmuster kommen aus dem
# Backup-Manager (SSOT). Der alte Test suchte unter ~/.hermes/backups/db nach
# `ops.db`/`ops.db.gz`, während der Job `<name>_YYYYmmdd_HHMMSS.db.gz` unter
# <workspace>/.hermes/backups/db schreibt — dadurch griff er stets auf die
# Live-DB zurück und meldete grün. Keine Duplizierung der Konstanten mehr.
from backend.db_backup_manager import BACKUP_DIR, BACKUP_GLOB_PATTERN  # noqa: E402
from backend.db_paths import DB_BUSY_TIMEOUT_S  # D03/MED (F015): SSOT busy_timeout  # noqa: E402

BACKUP_DIRS = (
    BACKUP_DIR,
    os.path.join(WORKSPACE_DIR, "data", "backups"),  # nur Legacy-Ziel, niemals Live-Quelle
)

# D10-M2: Litestream-Replikate sind eine ZWEITE, unabhaengige Quelle. Der
# fruehere Test pruefte nur die Konfigurationspraesenz von `dir: /app/data/tenants`
# und meldete "PASSED" — ohne je ein Replikat materialisiert zu haben. Jetzt
# wird `litestream restore` in der Sandbox ausgefuehrt und die Frische gegen
# den juengsten Replikat-Timestamp geprueft. Ohne Artefakt: FAILED (nie SKIPPED).
LITESTREAM_REPLICA_DIR = os.getenv(
    "ARCHON_LITESTREAM_REPLICA_DIR", os.path.join(WORKSPACE_DIR, "dr_replicas")
).strip()
LITESTREAM_BIN = os.getenv("ARCHON_LITESTREAM_BIN", "litestream").strip()
LITESTREAM_CONFIG = os.getenv(
    "ARCHON_LITESTREAM_CONFIG", os.path.join(WORKSPACE_DIR, "config", "litestream.yml")
).strip()
LITESTREAM_MAX_AGE_S = max(30.0, float(os.getenv("ARCHON_LITESTREAM_MAX_AGE_S", "120")))
LITESTREAM_SETTLE_S = 12.0  # etwas mehr als der laengste sync-interval (10 s)
LITESTREAM_RESTORE_TIMEOUT_S = max(
    10.0, float(os.getenv("ARCHON_LITESTREAM_RESTORE_TIMEOUT_S", "120"))
)

# Bekannte Replikat-Ziele aus config/litestream.yml (SSOT der Quellpfade).
_LITESTREAM_SOURCE_PATHS = {
    "ops.db": "/app/data/ops.db",
    "business.db": "/app/data/business.db",
    # D03-B2: /app/data/memory.db hat 0 Tabellen und ist aus der Config
    # entfernt; echte Memory-Replikate liegen unter /app/data/tenants/<tid>/.
    "kanban.db": "/opt/data/kanban.db",
    "state.db": "/opt/data/state.db",
}


def find_latest_backup(name: str) -> str:
    """Neuestes echtes Backup-Artefakt für 'name' (Muster aus db_backup_manager)."""
    found = []
    for base in BACKUP_DIRS:
        found.extend(glob.glob(os.path.join(base, BACKUP_GLOB_PATTERN.format(db_name=name))))
        # Ältere Hermes-Ringpuffer-Artefakte nur ergänzend berücksichtigen.
        for pattern in (f"archon_*/{name}.db.gz", f"archon_*/{name}.gz"):
            found.extend(glob.glob(os.path.join(base, pattern)))
    found = [p for p in found if os.path.isfile(p) and os.path.getsize(p) > 0]
    return max(found, key=os.path.getmtime) if found else ""


def _tenant_dbs_present() -> List[str]:
    """Physisch isolierte Mandanten-DBs (APP_DATA_DIR + Workspace-Legacy)."""
    try:
        from backend.db_paths import APP_DATA_DIR
    except Exception:
        APP_DATA_DIR = os.path.join(WORKSPACE_DIR, "data")
    found = set(
        glob.glob(os.path.join(APP_DATA_DIR, "tenants", "*", "*.db"))
        + glob.glob(os.path.join(WORKSPACE_DIR, "data", "tenants", "*", "*.db"))
    )
    return sorted(os.path.abspath(p) for p in found)


def _is_tenant_target(value: Any) -> bool:
    """True für Pfade wie /app/data/tenants oder /app/data/tenants/<tid>/x.db."""
    if not isinstance(value, str):
        return False
    normalized = value.strip().replace("\\", "/").strip("\"'")
    return "/tenants/" in normalized or normalized.endswith("/tenants")


def _litestream_covers_tenants() -> bool:
    """True, wenn litestream.yml Tenant-DBs tatsächlich repliziert.

    Zwei gleichwertige Formen zählen:
      1) explizite `path:`-Einträge unter .../tenants/ (v0.3-Stil),
      2) ein `dir:`-Eintrag auf das Tenant-Verzeichnis (v0.5 Directory
         Replication). `pattern:`/`recursive:` sind dabei erlaubt und dürfen
         die Erkennung nicht verhindern.

    Kommentarzeilen zählen bewusst nicht: ein hingewiesener
    `# TENANT_DBS: ...`-Hinweis darf den Test nicht grün färben.
    """
    config_path = os.path.join(WORKSPACE_DIR, "config", "litestream.yml")
    try:
        with open(config_path, "r", encoding="utf-8") as f:
            raw = f.read()
    except OSError:
        return False

    if yaml is not None:
        try:
            cfg = yaml.safe_load(raw) or {}
            dbs = cfg.get("dbs") or []
            for db in dbs:
                if not isinstance(db, dict):
                    continue
                # dir: (v0.5) ODER path: (explizit) — pattern/recursive ignorieren
                if _is_tenant_target(db.get("dir")) or _is_tenant_target(db.get("path")):
                    return True
            return False
        except Exception:
            pass  # Defektes/unkonventionelles YAML -> Text-Fallback

    # Fallback ohne PyYAML: nur kommentarfreie Zeilen, keine value-Abhängigkeit.
    for line in raw.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        # YAML-Listeneintraege beginnen mit "- "; das Prefix entfernen.
        candidate = stripped[2:].strip() if stripped.startswith("- ") else stripped
        if (candidate.startswith("path:") or candidate.startswith("dir:")) and "/tenants" in candidate:
            return True
    return False


def _litestream_config_text() -> str:
    """Inhalt der litestream.yml ohne Kommentarzeilen, leer wenn nicht lesbar."""
    try:
        with open(LITESTREAM_CONFIG, "r", encoding="utf-8", errors="replace") as fh:
            return "\n".join(ln for ln in fh.read().splitlines() if not ln.lstrip().startswith("#"))
    except OSError:
        return ""


def _smoke_table(cur: sqlite3.Cursor, candidates: List[str], tables: List[str]) -> Optional[str]:
    """Erste Pflichttabelle mit Inhalt, sonst die erste vorhandene."""
    present = [t for t in candidates if t in tables] if candidates else tables[:1]
    for table in present:
        if cur.execute(f'SELECT 1 FROM "{table}" LIMIT 1').fetchone():
            return table
    return present[0] if present else None


def _required_replica_keys(required_dbs: List[str], tenant_dbs: List[str]) -> Dict[str, Set[str]]:
    """03-02: Pflichtmenge — je Kern-DB und je Tenant-DB ein eigener Replikat-Beleg.

    Kern-DBs werden auf den ``*.db``-Namensstamm gemappt (Litestream-Ziele heissen
    wie die Quelle), Tenant-DBs auf ``tenants:<tid>/<db>``. Die Forderung gilt pro
    Eintrag: ein einzelnes verifiziertes Replikat deckt die uebrigen nie mit ab.
    """
    required: Dict[str, Set[str]] = {
        f"db:{os.path.basename(name)}": {os.path.basename(name)}
        for name in required_dbs
        if not str(name).startswith("tenant:")
    }
    for path in tenant_dbs:
        rel = path.replace("\\", "/").split("/tenants/")
        if len(rel) == 2:
            required[f"tenants:{rel[1]}"] = {os.path.basename(rel[1])}
    return required


def _replica_key(source_path: str) -> str:
    """Gruppiert ein Replikat-/Restore-Artefakt auf seine Pflicht-Quelle."""
    norm = str(source_path or "").replace("\\", "/").rstrip("/")
    if "/tenants/" in norm:
        return "tenants:" + norm.split("/tenants/", 1)[1]
    name = os.path.basename(norm)
    for suffix in (".db.gz", ".db"):
        if name.endswith(suffix):
            name = name[: -len(suffix)]
            break
    return f"db:{name}.db"


def _verified_replica_keys(results: Dict[str, Any]) -> Dict[str, Dict[str, Any]]:
    """Belastbarer Restore-Beleg je Pflicht-Quelle (03-02).

    Gezaehlt wird ausschliesslich ein vollstaendig verifizierter
    ``LITESTREAM_RESTORE``-Eintrag (returncode 0, integrity=ok, FK=OK, frisch).
    Ein entferntes Quell-Artefakt (``source_exists`` False) zaehlt nie.
    """
    verified: Dict[str, Dict[str, Any]] = {}
    for entry in results.get("details") or []:
        if not isinstance(entry, dict) or not str(
            entry.get("database", "")
        ).startswith("LITESTREAM_RESTORE:"):
            continue
        if entry.get("status") != "PASSED" or entry.get("restore_returncode") != 0:
            continue
        if str(entry.get("integrity_check", "")).strip().lower() != "ok":
            continue
        if str(entry.get("foreign_key_check", "")) != "OK":
            continue
        if entry.get("source_exists") is not True:
            continue
        age = entry.get("replica_lag_sec", entry.get("replica_age_sec"))
        if not isinstance(age, (int, float)) or age > LITESTREAM_MAX_AGE_S:
            continue
        verified.setdefault(_replica_key(str(entry.get("source_path") or "")), entry)
    return verified


def _find_litestream_replicas() -> List[str]:
    """Alle Replikat-Kandidaten unter ``ARCHON_LITESTREAM_REPLICA_DIR``.

    Litestream legt Datei-Replikate als Verzeichnisse ``<name>.db`` an; in
    Wegwerf-/Test-Setups koennen es auch ".db"-Dateien sein. Tenant-Replikate
    liegen unter ``<dir>/tenants/<tid>/<db>``. Beides wird erfasst.
    """
    found: List[str] = []
    if not os.path.isdir(LITESTREAM_REPLICA_DIR):
        return found
    for root, dirs, files in os.walk(LITESTREAM_REPLICA_DIR):
        for name in dirs:
            if name.endswith(".db"):
                found.append(os.path.join(root, name))
        for name in files:
            if name.endswith(".db") or name.endswith(".db.gz"):
                found.append(os.path.join(root, name))
    return sorted(found)


def _litestream_source_path(replica: str) -> str:
    """Konfigurierten DB-Quellpfad aus ``config/litestream.yml`` ableiten.

    ``litestream restore`` braucht den in der Config registrierten DB-Pfad,
    nicht das Replikat-Verzeichnis. Die Config ist SSOT; die eingebaute Tabelle
    ist nur Fallback fuer defektes YAML (und deckt die 5 Bestandseintraege ab).
    """
    normalized = replica.replace("\\", "/")
    base = os.path.basename(replica.rstrip("/").rstrip(os.sep))
    if "/tenants/" in normalized:
        return "/app/data/tenants/" + normalized.split("/tenants/", 1)[1].rstrip("/")
    if yaml is not None:
        try:
            with open(LITESTREAM_CONFIG, "r", encoding="utf-8") as fh:
                cfg = yaml.safe_load(fh) or {}
            for db in cfg.get("dbs") or []:
                if isinstance(db, dict) and str(db.get("path") or "").endswith("/" + base):
                    return str(db["path"])
        except Exception:
            pass  # defektes YAML -> Fallback-Tabelle
    return _LITESTREAM_SOURCE_PATHS.get(base, f"/app/data/{base}")


def _litestream_replica_age_s(replica: str) -> Optional[float]:
    """Alter des juengsten Replikat-Artefakts (WAL-Segment/Snapshot)."""
    newest = 0.0
    if os.path.isfile(replica):
        newest = os.path.getmtime(replica)
    elif os.path.isdir(replica):
        for root, dirs, files in os.walk(replica):
            for name in dirs + files:
                path = os.path.join(root, name)
                try:
                    newest = max(newest, os.path.getmtime(path))
                except OSError:
                    pass
    if newest <= 0.0:
        return None
    return max(0.0, time.time() - newest)


def _litestream_replica_lag_s(replica: str, age_s: Optional[float]) -> Optional[float]:
    """Rueckstand des Replikats gegenueber der Live-DB.

    Litestream schreibt nur, wenn sich die Quelle aendert. Das reine Alter
    meldete deshalb jede zwei Minuten ruhende DB als veraltet. Ohne lesbare
    Quelle bleibt das Alter der strengere Massstab.
    """
    source = _litestream_source_path(replica)
    changed = [os.path.getmtime(p) for p in (source, source + "-wal") if os.path.isfile(p)]
    if age_s is None or not changed:
        return age_s
    return max(0.0, min(age_s, max(changed) - (time.time() - age_s)))


def _same_pages(left: str, right: str) -> bool:
    """Vergleicht zwei SQLite-Dateien seitenweise, ohne die Zaehler im Kopf."""
    if os.path.getsize(left) != os.path.getsize(right):
        return False
    with open(left, "rb") as fa, open(right, "rb") as fb:
        a, b = bytearray(fa.read(4096)), bytearray(fb.read(4096))
        for start, end in ((18, 20), (24, 28), (40, 44), (92, 100)):  # Journalmodus, Zaehler
            a[start:end] = b[start:end] = bytes(end - start)
        if a != b:
            return False
        while True:
            chunk = fa.read(1 << 20)
            if chunk != fb.read(1 << 20):
                return False
            if not chunk:
                return True


def _replica_matches_live(replica: str, restored: str) -> bool:
    """True, wenn die zurueckgespielte Kopie der Live-DB Seite fuer Seite gleicht.

    Ein Checkpoint oder blosses Oeffnen kann das Dateidatum der Live-DB
    erneuern, ohne dass neue Daten entstehen. Dann ist das Replikat aktuell.
    """
    source = _litestream_source_path(replica)
    snapshot = restored + ".live"
    try:
        live = sqlite3.connect(f"file:{source}?mode=ro", uri=True, timeout=DB_BUSY_TIMEOUT_S)
        try:
            copy = sqlite3.connect(snapshot)
            try:
                live.backup(copy)
            finally:
                copy.close()
        finally:
            live.close()
        return _same_pages(restored, snapshot)
    except (OSError, sqlite3.Error):
        return False
    finally:
        if os.path.exists(snapshot):
            os.unlink(snapshot)


def _confirmed_lag_s(replica: str, restored: str, lag_s: float) -> float:
    """Prueft einen auffaelligen Rueckstand am Inhalt nach, bevor er als Fehler gilt."""
    if _replica_matches_live(replica, restored):
        return 0.0
    # Vielleicht kam gerade eben ein Eintrag dazu: Litestream Zeit zum Abgleich geben.
    time.sleep(LITESTREAM_SETTLE_S)
    fresh = _litestream_replica_lag_s(replica, _litestream_replica_age_s(replica))
    return lag_s if fresh is None else fresh


def _is_private_foreign_replica(replica: str) -> bool:
    """Hermes haelt seine state.db nur fuer sich lesbar, das Replikat erbt die Rechte.

    Archon kann es deshalb nicht pruefen. Der Lauf nennt es offen als ungeprueft.
    Bei jeder anderen Datenbank bleibt fehlendes Leserecht ein Fehler.
    """
    if _litestream_source_path(replica) != "/opt/data/state.db" or not os.path.isdir(replica):
        return False
    return any(
        not os.access(os.path.join(root, name), os.R_OK)
        for root, _dirs, files in os.walk(replica) for name in files
    )


def _empty_sandbox(sandbox_dir: str) -> None:
    """Gepruefte Kopien sofort entfernen: /tmp ist im Container nur 256 MB gross."""
    for name in os.listdir(sandbox_dir):
        path = os.path.join(sandbox_dir, name)
        try:
            shutil.rmtree(path) if os.path.isdir(path) else os.unlink(path)
        except OSError:
            pass


def _has_tables(path: str) -> bool:
    """False nur bei einer nachweislich leeren SQLite-Datei ohne Tabellen."""
    if not path.endswith(".db"):
        return True
    try:
        conn = sqlite3.connect(f"file:{path}?mode=ro", uri=True, timeout=DB_BUSY_TIMEOUT_S)
        try:
            return conn.execute("SELECT 1 FROM sqlite_master WHERE type='table'").fetchone() is not None
        finally:
            conn.close()
    except sqlite3.Error:
        return True  # unlesbar: Pflicht bleibt, der Lauf meldet den Fehler


def _is_orphaned_tenant_replica(replica: str) -> bool:
    """Replikat einer archivierten Mandanten-DB: keine Pflichtquelle mehr.

    Gibt es gar keine Mandanten-DB, gilt nichts als verwaist: Dann koennten die
    Live-Daten fehlen, und das darf der Test nicht verschweigen.
    """
    present = {_replica_key(path) for path in _tenant_dbs_present()}
    return "/tenants/" in _litestream_source_path(replica) and bool(present) and (
        _replica_key(replica) not in present
    )


def _tenant_restore_config(replica: str, db_path: str) -> Optional[str]:
    """Litestream 0.5 `dir:` gilt nur fuer replicate, nicht fuer restore.

    Die Produktions-Config bleibt SSOT (Tenant-Directory-Replikation). Fuer den
    Restore eines einzelnen Tenants wird eine Wegwerf-Config mit demselben
    Replikatpfad und einem expliziten `path:` erzeugt. Ohne diesen Schritt
    bricht `litestream restore` mit `database not found in config` ab, obwohl
    das Replikat physisch vorhanden ist.
    """
    if yaml is None or "/tenants/" not in db_path.replace("\\", "/"):
        return None
    try:
        with open(LITESTREAM_CONFIG, "r", encoding="utf-8") as fh:
            cfg = yaml.safe_load(fh) or {}
        base = ""
        for db in cfg.get("dbs") or []:
            if isinstance(db, dict) and db.get("dir"):
                rep = db.get("replica") or {}
                if isinstance(rep, dict) and str(rep.get("path") or "").strip():
                    base = str(rep["path"]).rstrip("/")
                    break
        if not base:
            return None
        rel = db_path.replace("\\", "/").split("/tenants/", 1)[1].lstrip("/")
        out = tempfile.NamedTemporaryFile(
            "w", suffix=".yml", delete=False, encoding="utf-8"
        )
        yaml.safe_dump(
            {"dbs": [{"path": db_path, "replica": {"type": "file", "path": base + "/" + rel}}]},
            out,
        )
        out.close()
        return out.name
    except Exception:
        return None


def _litestream_output(completed: Any) -> str:
    """Meldungen beider Kanaele: je nach Aufruf landet der Fehler in stdout."""
    return "\n".join(
        part for part in (str(getattr(completed, key, None) or "").strip() for key in ("stderr", "stdout")) if part
    )


def _restore_litestream_replica(replica: str, dest_path: str) -> Dict[str, Any]:
    """Fuehrt den echten ``litestream restore`` in die Sandbox aus."""
    db_path = _litestream_source_path(replica)
    cmd = [LITESTREAM_BIN, "restore", "-o", dest_path, "-config", LITESTREAM_CONFIG, db_path]
    completed = subprocess.run(
        cmd, capture_output=True, text=True,
        timeout=LITESTREAM_RESTORE_TIMEOUT_S, check=False,
    )
    derived_config = ""
    if (completed.returncode != 0
            and "database not found in config" in _litestream_output(completed)
            and "/tenants/" in db_path.replace("\\", "/")):
        derived_config = _tenant_restore_config(replica, db_path) or ""
        if derived_config:
            try:
                retry_cmd = [
                    LITESTREAM_BIN, "restore", "-o", dest_path,
                    "-config", derived_config, db_path,
                ]
                retry = subprocess.run(
                    retry_cmd, capture_output=True, text=True,
                    timeout=LITESTREAM_RESTORE_TIMEOUT_S, check=False,
                )
                cmd = retry_cmd
                completed = retry
            finally:
                try:
                    os.unlink(derived_config)
                except OSError:
                    pass
    return {
        "cmd": cmd,
        "returncode": int(completed.returncode),
        "stderr": _litestream_output(completed)[:500],
        "restore_config_derived": bool(derived_config),
    }


def preflight_restore_environment() -> Dict[str, Any]:
    """B4: reale Voraussetzungen des Restore-Gates vor dem Lauf pruefen.

    Ein Cron in ``archon-os`` darf niemals still gruen werden, nur weil
    ``subprocess.run`` nicht sofort eine Exception wirft. Replikat-Verzeichnis,
    Binary und Config muessen physisch vorhanden sein; andernfalls ist das
    Gate FAILED — unabhaengig von allen anderen Pruefungen.
    """
    binary = (LITESTREAM_BIN or "").strip()
    if not binary:
        binary_available = False
    elif os.path.sep in binary or (os.path.altsep and os.path.altsep in binary):
        binary_available = os.path.isfile(binary) and os.access(binary, os.X_OK)
    else:
        binary_available = shutil.which(binary) is not None

    config = (LITESTREAM_CONFIG or "").strip()
    replica_dir = (LITESTREAM_REPLICA_DIR or "").strip()
    config_available = bool(config) and os.path.isfile(config)
    replica_dir_available = bool(replica_dir) and os.path.isdir(replica_dir)

    errors: List[str] = []
    if not binary_available:
        errors.append(f"litestream-Binary nicht ausfuehrbar: {binary or '<leer>'}")
    if not config_available:
        errors.append(f"litestream-Config nicht lesbar: {config or '<leer>'}")
    if not replica_dir_available:
        errors.append(f"Replikat-Verzeichnis nicht vorhanden: {replica_dir or '<leer>'}")

    return {
        "ready": not errors,
        "binary": binary,
        "binary_available": binary_available,
        "config": config,
        "config_available": config_available,
        "replica_dir": replica_dir,
        "replica_dir_available": replica_dir_available,
        "errors": errors,
    }


def _verified_litestream_restores(results: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Nur Restore-Eintraege mit echtem, verifiziertem Artefakt zaehlen."""
    verified: List[Dict[str, Any]] = []
    for entry in results.get("details") or []:
        if not isinstance(entry, dict):
            continue
        if not str(entry.get("database", "")).startswith("LITESTREAM_RESTORE:"):
            continue
        if entry.get("status") != "PASSED":
            continue
        if entry.get("restore_returncode") != 0 or not entry.get("source_exists"):
            continue
        if str(entry.get("integrity_check", "")).strip().lower() != "ok":
            continue
        if str(entry.get("foreign_key_check", "")) != "OK":
            continue
        verified.append(entry)
    return verified


def finalize_restore_gate(results: Dict[str, Any]) -> Dict[str, Any]:
    """B4: PASSED NUR mit verifiziertem Replikat — niemals Default-Erfolg."""
    verified = _verified_litestream_restores(results)
    results["litestream_restores_verified"] = len(verified)
    preflight_ok = bool((results.get("litestream_preflight") or {}).get("ready"))
    failed = int(results.get("databases_failed") or 0)
    skipped = int(results.get("databases_skipped") or 0)
    # D10/MED: uebersprungene Pflichtquellen duerfen den Gate nicht gruen
    # machen — ein SKIPPED ist ein Fehler.
    gate_ok = preflight_ok and bool(verified) and failed == 0 and skipped == 0
    results["overall_status"] = "PASSED" if gate_ok else "FAILED"

    reasons: List[str] = []
    if not preflight_ok:
        reasons.append(
            "Restore-Gate-Voraussetzungen fehlen: "
            + "; ".join((results.get("litestream_preflight") or {}).get("errors") or [])
        )
    if not verified:
        reasons.append(
            "kein verifiziertes LITESTREAM_RESTORE-Artefakt (returncode=0, integrity=ok)"
        )
    if failed:
        reasons.append(f"{failed} fehlgeschlagene Pruefung(en)")
    if skipped:
        reasons.append(f"{skipped} übersprungene Pflichtquellen")
    results["details"].append({
        "database": "RESTORE_GATE_VERDICT",
        "source_path": LITESTREAM_REPLICA_DIR,
        "source_exists": bool(verified),
        "source_size_bytes": 0,
        "integrity_check": "N/A",
        "foreign_key_check": "N/A",
        "smoke_test": (
            f"OK ({len(verified)} verifizierte(s) Replikat-Artefakt(e))"
            if gate_ok else "FEHLER (kein belastbarer Wiederherstellungsnachweis)"
        ),
        "source_kind": "litestream_replica" if gate_ok else "unverified",
        "status": results["overall_status"],
        "error": None if gate_ok else " | ".join(reasons),
    })
    return results



def _verify_sqlite_snapshot(path: str, req_table: Any, db_report: Dict[str, Any]) -> bool:
    """PRAGMA integrity/FK + Smoke auf einer wiederhergestellten SQLite-Datei.

    Dieselbe Verifikation wie beim Backup-Artefakt-Pfad — nur ausgelagert,
    damit der Litestream-Pfad nicht hinter einer Getrennt-Nachweis-Pruefung
    zurueckbleibt.
    """
    dest_conn = sqlite3.connect(path, timeout=DB_BUSY_TIMEOUT_S)
    try:
        cur = dest_conn.cursor()
        cur.execute("PRAGMA integrity_check;")
        int_res = str(cur.fetchone()[0])
        db_report["integrity_check"] = int_res

        cur.execute("PRAGMA foreign_key_check;")
        fk_res = cur.fetchall()
        db_report["foreign_key_check"] = "OK" if len(fk_res) == 0 else f"{len(fk_res)} Fehler"

        cur.execute("SELECT name FROM sqlite_master WHERE type='table';")
        tables = [r[0] for r in cur.fetchall()]
        db_report["tables_found"] = len(tables)
        if not tables:
            # D03-B2: die leere Root-memory.db wurde als Replikationsziel
            # quittiert. Ein Snapshot ohne eine einzige Tabelle ist kein
            # Restore-Beweis — unabhängig von integrity_check=ok.
            db_report["error"] = (
                f"Replikat hat 0 Tabellen ({path}) — leere DB ist kein "
                "gueltiges Restore-/Replikationsziel."
            )
            return False

        candidates = req_table if isinstance(req_table, (tuple, list)) else (req_table,)
        candidates = [c for c in candidates if c]
        smoke_table = _smoke_table(cur, candidates, tables)
        if smoke_table:
            cur.execute(f'SELECT COUNT(*) FROM "{smoke_table}";')
            cnt = cur.fetchone()[0]
            db_report["record_count"] = cnt
            db_report["smoke_test"] = f"OK ({cnt} Einträge in {smoke_table})"
        else:
            db_report["smoke_test"] = (
                f"FEHLER (keine Pflichttabelle {candidates} vorhanden, "
                f"tabellen: {len(tables)})"
            )
    finally:
        dest_conn.close()

    if fk_res:
        db_report["error"] = f"Foreign-Key-Check fehlgeschlagen: {len(fk_res)} Verletzung(en)."
        return False
    if candidates and (smoke_table is None or not db_report.get("record_count")):
        db_report["error"] = (
            f"Smoke-Test fehlgeschlagen: keine Pflichttabelle {candidates} vorhanden oder leer."
        )
        return False
    if int_res.lower() != "ok":
        db_report["error"] = f"Integritätsprüfung fehlgeschlagen: {int_res}"
        return False
    return True


def resolve_db_path(name: str) -> str:
    """Findet den Quellpfad einer Datenbank — Backup-Artefakte haben Vorrang."""
    backup = find_latest_backup(name)
    if backup:
        return backup
    # GRENZE (2026-11-30): PocketBase ist kein Archon-Backup-Ziel mehr —
    # der Restore-Tester prueft nur noch Archons eigene DBs.
    candidates = [
        f"/opt/data/{name}",
        os.path.expanduser(f"~/.hermes/{name}"),
        os.path.join(WORKSPACE_DIR, "data", name),
        os.path.join(WORKSPACE_DIR, name),
    ]
    for c in candidates:
        if os.path.exists(c) and os.path.getsize(c) > 0:
            return c
    return candidates[0]


class AutomatedRestoreTester:
    """Führt atomare Restore- und Integritätstests in einer Sandbox durch."""

    def __init__(self):
        # Konsolidierte Domänen-DBs (Audit 23.11.2026: die alten Namen
        # kanban.db/state.db/agentic_memory.db sind nur noch Legacy-Aliase).
        self.dbs_to_test: List[Dict[str, Any]] = [
            {"name": "ops.db", "source": resolve_db_path("ops.db"),
             "required_table": ("tasks", "task_events", "checkpoints", "workflow_events")},
            {"name": "business.db", "source": resolve_db_path("business.db"),
             "required_table": ("deals", "contracts", "invoices")},
        ]
        # Kein Eintrag ohne Inhalt: Die Root-memory.db ist seit der Mandanten-
        # trennung leer oder fehlt. Repliziert Litestream sie, bleibt sie Pflicht.
        # Hat sie Tabellen, aber keine Sicherung, meldet der Lauf unten FAILED.
        for name, tables in (
            ("agentic_memory.db", ("audit_log", "learnings")),
            ("memory.db", ("learnings", "prompt_versions")),
        ):
            source = resolve_db_path(name)
            if (os.path.exists(source) and _has_tables(source)) or (
                f"/app/data/{name}" in _litestream_config_text()
            ):
                self.dbs_to_test.append({"name": name, "source": source, "required_table": tables})
        # D03/HIGH: echte Mandanten-DBs nicht nur konfigurationsseitig
        # prüfen, sondern im Sandbox-Restore mit integrity/FK/Smoke testen.
        for _path in _tenant_dbs_present():
            _tid = os.path.basename(os.path.dirname(_path))
            _db_file = os.path.basename(_path)
            # D03/MED: echtes tenant_<tid>__<db>_<stamp>.db.gz-Artefakt
            # bevorzugen (Namensschema aus db_backup_manager). Nur wenn kein
            # Backup existiert, wird die Live-Kopie als SKIPPED vermerkt.
            _artifact = find_latest_backup(f"tenant_{_tid}__{_db_file}")
            self.dbs_to_test.append({
                "name": f"tenant:{_tid}/{_db_file}",
                "source": _artifact or _path,
                "required_table": (),  # kein festes Schema — erste Tabelle als Smoke
                "optional": False,  # B11: ohne Backup-Artefakt FAILED, nie SKIPPED
                "source_kind": "backup" if _artifact else "tenant_live",
                "tenant_tid": _tid,
            })

    def run_restore_test(self, notify: bool = True) -> Dict[str, Any]:
        """Führt den vollständigen Testlauf durch."""
        t_start = time.time()
        now_iso = datetime.datetime.now().isoformat()
        results: Dict[str, Any] = {
            "timestamp": now_iso,
            "overall_status": "FAILED",  # B4: fail-closed bis zur Artefakt-Verifikation
            "databases_checked": 0,
            "databases_failed": 0,
            "databases_skipped": 0,
            "details": [],
            "duration_seconds": 0.0
        }

        # B4: erst die reale Umgebung pruefen —fehlendes Binary/Replikat/Config ist
        # immer FAILED, auch wenn subprocess.run keine Exception liefert.
        preflight = preflight_restore_environment()
        results["litestream_preflight"] = preflight
        results["details"].append({
            "database": "LITESTREAM_PREFLIGHT",
            "source_path": LITESTREAM_REPLICA_DIR,
            "source_exists": preflight["replica_dir_available"],
            "source_size_bytes": 0,
            "integrity_check": "N/A",
            "foreign_key_check": "N/A",
            "smoke_test": (
                "OK (Binary, Config und Replikatverzeichnis vorhanden)"
                if preflight["ready"] else "FEHLER (Restore-Voraussetzungen fehlen)"
            ),
            "source_kind": "litestream_replica",
            "status": "PASSED" if preflight["ready"] else "FAILED",
            "error": None if preflight["ready"] else "; ".join(preflight["errors"]),
        })
        if not preflight["ready"]:
            results["databases_failed"] += 1

        with tempfile.TemporaryDirectory() as sandbox_dir:
            for item in self.dbs_to_test:
                _empty_sandbox(sandbox_dir)
                db_name = item["name"]
                src_path = item["source"]
                req_table = item["required_table"]

                db_report = {
                    "database": db_name,
                    "source_path": src_path,
                    "source_exists": os.path.exists(src_path),
                    "source_size_bytes": os.path.getsize(src_path) if os.path.exists(src_path) else 0,
                    "integrity_check": "FAILED",
                    "foreign_key_check": "FAILED",
                    "smoke_test": "FAILED",
                    "record_count": 0,
                    "status": "PASSED",
                    "error": None
                }

                if not os.path.exists(src_path):
                    if item.get("optional"):
                        db_report["status"] = "SKIPPED"
                        db_report["skip_reason"] = (
                            "Optionale Quelle nicht lokal verfuegbar — Quelle oder "
                            "Backup-Artefakt bereitstellen."
                        )
                        results["databases_skipped"] += 1
                    else:
                        db_report["status"] = "FAILED"
                        db_report["error"] = f"Quelldatenbank nicht gefunden: {src_path}"
                        results["databases_failed"] += 1
                    results["details"].append(db_report)
                    continue

                safe_dest_name = db_name.replace(":", "_").replace("/", "_").replace("\\", "_")
                dest_path = os.path.join(sandbox_dir, f"restored_{safe_dest_name}")
                if db_name.startswith("tenant:"):
                    # echtes Backup-Artefakt hat Vorrang vor der Live-Kopie
                    source_kind = item.get("source_kind") or "tenant_live"
                    db_report["source_kind"] = source_kind
                else:
                    source_kind = "backup" if find_latest_backup(db_name) else "live"
                    db_report["source_kind"] = source_kind
                # Pflichtbedingung (Audit A / B11): tenant_live ist exakt so
                # unzulaessig wie live. Eine Kopie der Live-Mandanten-DB
                # darf niemals als Restore-Beweis (PASSED) durchgehen.
                if source_kind != "backup":
                    db_report["status"] = "FAILED"
                    db_report["error"] = (
                        f"Kein echtes Backup-Artefakt für {db_name} gefunden "
                        f"({BACKUP_DIR}); {source_kind} als Quelle ist nicht zulässig."
                    )
                    results["databases_failed"] += 1
                    results["details"].append(db_report)
                    continue
                if src_path.endswith(".gz"):
                    # Reales Backup-Artefakt: erst in der Sandbox dekomprimieren.
                    raw_path = os.path.join(sandbox_dir, f"source_{safe_dest_name}")
                    with gzip.open(src_path, "rb") as f_src, open(raw_path, "wb") as f_dst:
                        shutil.copyfileobj(f_src, f_dst)
                    src_path = raw_path

                try:
                    # 1. Atomarer Online-Restore via SQLite Backup API.
                    # KRITISCH: immutable=1 ignorierte WAL-Sidecars komplett —
                    # der Test pruefte einen veralteten Snapshot und meldete
                    # PASSED, obwohl die letzten Commits fehlten.
                    try:
                        src_conn = sqlite3.connect(f"file:{src_path}?mode=ro", uri=True, timeout=DB_BUSY_TIMEOUT_S)
                    except Exception:
                        src_conn = sqlite3.connect(src_path, timeout=DB_BUSY_TIMEOUT_S)

                    dest_conn = sqlite3.connect(dest_path, timeout=DB_BUSY_TIMEOUT_S)
                    with dest_conn:
                        src_conn.backup(dest_conn, pages=200)
                    src_conn.close()

                    # 2. PRAGMA Prüfungen in der Sandbox
                    cur = dest_conn.cursor()
                    cur.execute("PRAGMA integrity_check;")
                    int_res = cur.fetchone()[0]
                    db_report["integrity_check"] = int_res

                    cur.execute("PRAGMA foreign_key_check;")
                    fk_res = cur.fetchall()
                    db_report["foreign_key_check"] = "OK" if len(fk_res) == 0 else f"{len(fk_res)} Fehler"

                    # 3. Smoke-Test: Tabellen- und Datensatz-Verifikation
                    cur.execute("SELECT name FROM sqlite_master WHERE type='table';")
                    tables = [r[0] for r in cur.fetchall()]
                    db_report["tables_found"] = len(tables)
                    if not tables:
                        db_report["status"] = "FAILED"
                        db_report["error"] = (
                            f"Snapshot hat 0 Tabellen ({src_path}) — kein Restore-Beweis."
                        )
                        results["databases_failed"] += 1
                        results["details"].append(db_report)
                        dest_conn.close()
                        continue

                    candidates = req_table if isinstance(req_table, (tuple, list)) else (req_table,)
                    candidates = [c for c in candidates if c]
                    # Tenant-DBs haben kein festes Pflicht-Schema: erste Tabelle.
                    smoke_table = _smoke_table(cur, candidates, tables)
                    if smoke_table:
                        cur.execute(f'SELECT COUNT(*) FROM "{smoke_table}";')
                        cnt = cur.fetchone()[0]
                        db_report["record_count"] = cnt
                        db_report["smoke_test"] = f"OK ({cnt} Einträge in {smoke_table})"
                    else:
                        db_report["smoke_test"] = (
                            f"FEHLER (keine Pflichttabelle {candidates} vorhanden, "
                            f"tabellen: {len(tables)})"
                        )

                    dest_conn.close()

                    if fk_res:
                        # Audit B: foreign_key_check wurde bisher gespeichert,
                        # aber nie in die Status-Entscheidung einbezogen.
                        db_report["status"] = "FAILED"
                        db_report["error"] = (
                            f"Foreign-Key-Check fehlgeschlagen: {len(fk_res)} Verletzung(en)."
                        )
                        results["databases_failed"] += 1
                    elif candidates and (smoke_table is None or not db_report.get("record_count")):
                        db_report["status"] = "FAILED"
                        db_report["error"] = (
                            f"Smoke-Test fehlgeschlagen: keine Pflichttabelle {candidates} "
                            "vorhanden oder leer."
                        )
                        results["databases_failed"] += 1
                    elif int_res.lower() != "ok":
                        db_report["status"] = "FAILED"
                        db_report["error"] = f"Integritätsprüfung fehlgeschlagen: {int_res}"
                        results["databases_failed"] += 1
                    else:
                        results["databases_checked"] += 1

                except Exception as e:
                    db_report["status"] = "FAILED"
                    db_report["error"] = str(e)
                    results["databases_failed"] += 1

                results["details"].append(db_report)

            # ------------------------------------------------------------------
            # D10-M2: echter Litestream-Replikat-Restore in derselben Sandbox.
            # Der fruehere Check las nur config/litestream.yml und meldete
            # "via Litestream abgedeckt", ohne je ein Replikat zu beruehren.
            # Jetzt: `litestream restore -config ... -o <sandbox> <db-path>`,
            # danach integrity/FK/Smoke und Frische gegen den Timestamp.
            # Fehlt das Artefakt -> FAILED, nie SKIPPED (Pflichtquelle).
            # ------------------------------------------------------------------
            replicas = _find_litestream_replicas() if preflight["ready"] else []
            orphaned = [r for r in replicas if _is_orphaned_tenant_replica(r)]
            results["litestream_replicas_orphaned"] = orphaned
            unreadable = [r for r in replicas if r not in orphaned and _is_private_foreign_replica(r)]
            results["litestream_replicas_unverified"] = unreadable
            replicas = [r for r in replicas if r not in orphaned and r not in unreadable]
            results["litestream_replicas_found"] = len(replicas)
            for replica in replicas:
                _empty_sandbox(sandbox_dir)
                rep_name = os.path.basename(replica.rstrip("/").rstrip(os.sep))
                rreport: Dict[str, Any] = {
                    "database": f"LITESTREAM_RESTORE:{rep_name}",
                    "source_path": replica,
                    "source_exists": True,
                    "source_size_bytes": 0,
                    "integrity_check": "FAILED",
                    "foreign_key_check": "FAILED",
                    "smoke_test": "FAILED",
                    "source_kind": "litestream_replica",
                    "status": "FAILED",
                    "error": None,
                }
                try:
                    age_s = _litestream_replica_age_s(replica)
                    rreport["replica_age_sec"] = round(age_s, 1) if age_s is not None else None
                    lag_s = _litestream_replica_lag_s(replica, age_s)
                    rreport["replica_lag_sec"] = round(lag_s, 1) if lag_s is not None else None
                    # Eindeutiger Zielname: ops.db/business.db existieren sowohl
                    # global als auch pro Tenant. Ohne Pfad-Hash kollidieren die
                    # Restore-Ziele und der zweite Restore bricht mit
                    # "output path already exists" ab (falsch-positive Gate-Rote).
                    dest_key = hashlib.sha1(replica.encode("utf-8")).hexdigest()[:8]
                    dest = os.path.join(
                        sandbox_dir,
                        "litestream_restored_"
                        + rep_name.replace(":", "_").replace("/", "_")
                        + "_" + dest_key,
                    )
                    cmd_result = _restore_litestream_replica(replica, dest)
                    rreport["restore_command"] = " ".join(cmd_result["cmd"][:5])
                    rreport["restore_returncode"] = cmd_result["returncode"]
                    if cmd_result["returncode"] != 0:
                        raise RuntimeError(
                            f"litestream restore exit {cmd_result['returncode']}: "
                            f"{cmd_result['stderr'][:200]}"
                        )
                    if not os.path.isfile(dest) or os.path.getsize(dest) == 0:
                        raise RuntimeError("litestream restore erzeugte keine Datenbankdatei")
                    verified = _verify_sqlite_snapshot(dest, (), rreport)
                    if age_s is None:
                        raise RuntimeError(
                            "Replikat-Alter nicht bestimmbar (keine Timestamp-Evidenz)"
                        )
                    if lag_s is not None and lag_s > LITESTREAM_MAX_AGE_S:
                        lag_s = _confirmed_lag_s(replica, dest, lag_s)
                        rreport["replica_lag_sec"] = round(lag_s, 1)
                    if lag_s is not None and lag_s > LITESTREAM_MAX_AGE_S:
                        raise RuntimeError(
                            f"Replikat veraltet: {lag_s:.1f}s > "
                            f"{LITESTREAM_MAX_AGE_S:.0f}s (sync-interval 5-10 s erwartet)"
                        )
                    if not verified:
                        raise RuntimeError(
                            str(rreport.get("error") or "Sandbox-Verifikation fehlgeschlagen")
                        )
                    rreport["status"] = "PASSED"
                    results["databases_checked"] += 1
                except Exception as exc:
                    rreport["status"] = "FAILED"
                    rreport["error"] = str(exc)
                    results["databases_failed"] += 1
                results["details"].append(rreport)

            if not replicas:
                results["details"].append({
                    "database": "LITESTREAM_REPLICA_SOURCE",
                    "source_path": LITESTREAM_REPLICA_DIR,
                    "source_exists": False,
                    "source_size_bytes": 0,
                    "integrity_check": "FAILED",
                    "foreign_key_check": "FAILED",
                    "smoke_test": "FAILED",
                    "source_kind": "litestream_replica",
                    "status": "FAILED",
                    "error": (
                        ("Restore-Gate-Voraussetzungen fehlen: " + "; ".join(preflight["errors"]))
                        if not preflight["ready"] else
                        f"Keine Litestream-Replikate unter {LITESTREAM_REPLICA_DIR} gefunden. "
                        "ARCHON_LITESTREAM_REPLICA_DIR auf das Replikat-Volume setzen; "
                        "Konfigurationspraesenz allein ist kein Restore-Beweis."
                    ),
                })
                results["databases_failed"] += 1

        # Audit D / v0.5-Härtung + D10-M2 + 03-02: Tenant-DBs liegen bei
        # FULL_TENANT_ISOLATION=1 unter data/tenants/<tid>/*.db. Config-Abdeckung
        # (`dir:`/`path:`) ist nur Teilbedingung. PASSED verlangt fuer JEDE
        # Pflicht-DB (Kern-DBs + jede entdeckte Tenant-DB) ein eigenes, in der
        # Sandbox restore-verifiziertes Replikat — ein einzelnes `any(...)`
        # genuegt nicht mehr. Kein SKIPPED, kein stilles Gruen.
        tenant_dbs = _tenant_dbs_present()
        litestream_cfg_text = _litestream_config_text()
        core_replica_dbs = [
            str(item["name"])
            for item in self.dbs_to_test
            if not str(item["name"]).startswith("tenant:")
            and (
                str(item["name"]) not in ("memory.db", "agentic_memory.db")
                or f"/{item['name']}" in litestream_cfg_text
            )
        ]
        required_replicas = _required_replica_keys(core_replica_dbs, tenant_dbs)
        verified_replicas = _verified_replica_keys(results)
        missing_replicas = sorted(set(required_replicas) - set(verified_replicas))
        if tenant_dbs or missing_replicas or verified_replicas:
            tenant_covered = _litestream_covers_tenants()
            tenant_ok = tenant_covered and not missing_replicas
            results["details"].append({
                "database": "TENANT_REPLICATION",
                "source_path": os.path.join(WORKSPACE_DIR, "data", "tenants"),
                "source_exists": True,
                "source_size_bytes": 0,
                "integrity_check": "N/A",
                "foreign_key_check": "N/A",
                "smoke_test": (
                    f"OK ({len(required_replicas)} Pflicht-DBs: Config vorhanden, "
                    "eigene Replikate in Sandbox restore-verifiziert)"
                    if tenant_ok else
                    f"FEHLER (Pflichtmenge verletzt: {', '.join(missing_replicas)})"
                ),
                "source_kind": "litestream_replica" if tenant_ok else "unreplicated",
                "litestream_config_present": tenant_covered,
                "litestream_restore_verified": not missing_replicas,
                "required_replicas": sorted(required_replicas),
                "verified_replicas": sorted(verified_replicas),
                "missing_replicas": missing_replicas,
                "status": "PASSED" if tenant_ok else "FAILED",
                "error": None if tenant_ok else (
                    f"{len(missing_replicas)} von {len(required_replicas)} Pflicht-DBs ohne "
                    f"verifiziertes Replikat ({', '.join(missing_replicas)}). Eine einzelne "
                    "verifizierte DB oder Config-Praesenz (`dir: /app/data/tenants`) genuegt nicht."
                ),
            })
            if not tenant_ok:
                results["databases_failed"] += 1

        # D03/MED: Secret-Restores waren bisher gar nicht getestet. Dry-run gegen ein
        # vorhandenes .secret.gz-Artefakt (kein Schreiben, kein Confirm).
        secret_artifacts = sorted(glob.glob(os.path.join(BACKUP_DIR, "*.secret.gz")))
        if secret_artifacts:
            try:
                from backend.db_backup_manager import db_backup_manager
                secret_name = os.path.basename(secret_artifacts[-1])
                secret_res = db_backup_manager.restore_secret_files(
                    secret_name, dry_run=True, confirm=False
                )
                results["details"].append({
                    "database": "SECRET_RESTORE_DRY_RUN",
                    "source_path": secret_artifacts[-1],
                    "source_exists": True,
                    "source_size_bytes": os.path.getsize(secret_artifacts[-1]),
                    "integrity_check": "N/A",
                    "foreign_key_check": "N/A",
                    "smoke_test": f"OK ({secret_res.get('secret')})",
                    "source_kind": "backup",
                    "status": "PASSED",
                    "error": None,
                })
            except Exception as exc:
                results["details"].append({
                    "database": "SECRET_RESTORE_DRY_RUN",
                    "source_path": secret_artifacts[-1],
                    "source_exists": True,
                    "source_size_bytes": 0,
                    "integrity_check": "FAILED",
                    "foreign_key_check": "FAILED",
                    "smoke_test": "FAILED",
                    "status": "FAILED",
                    "error": str(exc),
                })
                results["databases_failed"] += 1

        results["duration_seconds"] = round(time.time() - t_start, 2)
        # B4: einzige Status-Autoritaet — PASSED nur mit verifiziertem Artefakt.
        finalize_restore_gate(results)

        # Verlauf speichern
        self._save_history(results)

        # Benachrichtigung über NotificationHub
        if notify:
            self._dispatch_notification(results)

        return results

    def _save_history(self, report: Dict[str, Any]):
        """Hängt das Testergebnis an die Historie an (max 30 Einträge)."""
        history = []
        if os.path.exists(HISTORY_FILE):
            try:
                with open(HISTORY_FILE, "r", encoding="utf-8") as f:
                    history = json.load(f)
            except Exception:
                history = []

        history.insert(0, report)
        history = history[:30]

        os.makedirs(os.path.dirname(HISTORY_FILE), exist_ok=True)
        # D03/MED: atomic write + sichtbarer Fehler (frueher open("w") mit
        # verschluckter Exception — die Historie war bei Abbruch weg).
        tmp_path = None
        try:
            fd, tmp_path = tempfile.mkstemp(
                dir=os.path.dirname(HISTORY_FILE), prefix=".restore_history_", suffix=".tmp"
            )
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                json.dump(history, f, indent=2, ensure_ascii=False)
                f.flush()
                os.fsync(f.fileno())
            os.replace(tmp_path, HISTORY_FILE)
            tmp_path = None
        except Exception as exc:
            print(f"[RestoreTest] FEHLER beim Speichern der Historie: {exc}", file=sys.stderr)
            raise
        finally:
            if tmp_path and os.path.exists(tmp_path):
                try:
                    os.unlink(tmp_path)
                except OSError:
                    pass

    def _dispatch_notification(self, report: Dict[str, Any]):
        """Sendet einen Alarm via NotificationHub / Telegram."""
        try:
            from backend.notification_hub import get_notification_hub
            hub = get_notification_hub()

            passed = (report["overall_status"] == "PASSED")
            sev = "INFO" if passed else "CRITICAL"
            icon = "✅" if passed else "🚨"

            details_lines = []
            for d in report["details"]:
                st_icon = "✓" if d["status"] == "PASSED" else ("–" if d["status"] == "SKIPPED" else "✗")
                details_lines.append(f"{st_icon} {d['database']}: {d['integrity_check']} ({d['smoke_test']})")

            body_msg = (
                f"Automatisierter Restore- & Integritätstest: {report['overall_status']}\n"
                f"Geprüfte Datenbanken: {report['databases_checked']}/{len(self.dbs_to_test)} "
                f"(übersprungen: {report['databases_skipped']})\n"
                f"Dauer: {report['duration_seconds']}s\n\n" +
                "\n".join(details_lines)
            )

            hub.dispatch_notification(
                title=f"{icon} SQLite Restore-Test: {report['overall_status']}",
                message=body_msg,
                severity=sev,
                category="backup_restore"
            )
        except Exception as e:
            print(f"[RestoreTester] Fehler beim Senden der Benachrichtigung: {e}", file=sys.stderr)


restore_tester = AutomatedRestoreTester()


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(
        description="Archon OS – automatisierter Restore- & Integritätstest (Sandbox)."
    )
    parser.add_argument("--notify", action="store_true",
                        help="Ergebnis via NotificationHub / Telegram melden (default: aus)")
    parser.add_argument("--json", action="store_true",
                        help="Roh-Report als JSON ausgeben")
    args = parser.parse_args()

    tester = AutomatedRestoreTester()
    res = tester.run_restore_test(notify=args.notify)
    if args.json:
        print(json.dumps(res, indent=2, ensure_ascii=False))
        sys.exit(0 if res["overall_status"] == "PASSED" else 1)
    print("=" * 65)
    print("  Archon OS – Automatisierter Restore- & Integritäts-Report")
    print("=" * 65)
    print(f"Status:      {res['overall_status']}")
    print(f"Zeitpunkt:   {res['timestamp']}")
    print(f"Dauer:       {res['duration_seconds']}s")
    print("-" * 65)
    for d in res["details"]:
        status_symbol = {"PASSED": "[OK]", "SKIPPED": "[SKIP]"}.get(d["status"], "[FAIL]")
        print(f"  {status_symbol} {d['database']:<18}: Integrität={d['integrity_check']} | Smoke={d['smoke_test']}")
        if d.get("error"):
            print(f"      Fehler: {d['error']}")
        if d.get("skip_reason"):
            print(f"      Hinweis: {d['skip_reason']}")
    print("=" * 65)
    if res["overall_status"] == "PASSED":
        print("[ERFOLG] Alle SQLite-Datenbanken wurden fehlerfrei in der Sandbox wiederhergestellt.")
        sys.exit(0)
    else:
        print("[WARNUNG] Mindestens eine Datenbank konnte nicht wiederhergestellt werden.")
        sys.exit(1)
