# -*- coding: utf-8 -*-
"""
backend/tenant_db_registry.py
=============================
Zentrale Mandanten-DB-Registry fuer alle Archon-v2 SQLite-Datenbanken
inkl. DSGVO Art. 17 Loeschroutine ueber alle registrierten Tabellen.
"""

from __future__ import annotations

import hashlib
import logging
import os
import re
import sqlite3
import tempfile
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger("archon_os.tenant_db_registry")

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_DATA_DIR = os.path.join(WORKSPACE_DIR, "data")


def _snapshot_integrity_ok(db_path: str) -> bool:
    """D03/HIGH: Snapshot NUR uebernehmen, wenn er physisch konsistent ist.

    Ein beschaedigter oder unvollstaendiger Snapshot darf niemals ueber eine
    noch lesbare Zieldatenbank geschrieben werden. PRAGMA integrity_check und
    foreign_key_check sind die gleichen Gates wie im Restore-Gate.
    """
    try:
        con = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True, timeout=5.0)
        try:
            row = con.execute("PRAGMA integrity_check").fetchone()
            if not row or str(row[0]).strip().lower() != "ok":
                return False
            fk = con.execute("PRAGMA foreign_key_check").fetchall()
            return not fk
        finally:
            con.close()
    except Exception as exc:
        logger.error("[TenantDB] Snapshot-Verifikation %s fehlgeschlagen: %s", db_path, exc)
        return False

REGISTERED_V2_DBS: List[str] = [
    "taint_guard.db",
    "precedents.db",
    "workflow_dags.db",
    "flightlog.db",
    "compartment_vault.db",
    "frozen_workflows.db",
    "lcm_sessions.db",
    "eval_arena.db",
    "time_tracking.db",
    "watchdog_v2.db",
    "client_portal.db",
]


def sanitize_tenant_id(tenant_id: str) -> str:
    clean = re.sub(r"[^a-zA-Z0-9_-]+", "_", (tenant_id or "default").strip()).strip("_")
    return clean or "default"


# F0/D03-MED: EINZIGe Schutzliste für beide Art.17-Wege (Router /api/v2/gdpr/erase
# und GDPRComplianceEngine). Nur GoBD-Beleg-/Hashketten-Tabellen sind geschützt.
# `learnings` war hier falsch gelistet und blieb daher in der v2-Löschung
# unmaskiert, während der andere Weg es korrekt anonymisierte.
PROTECTED_ART17_TABLES = frozenset({
    "audit_log",
    "erp_documents",
    "erp_document_lines",
    "gdpr_audit_log",
    "receipts",
    "invoices",
    "treasury_transactions",
})


def resolve_tenant_db_path(db_name: str, tenant_id: str = "default", base_dir: Optional[str] = None) -> str:
    """Loest einen DB-Namen physisch isoliert pro Mandant auf (data/tenants/<tid>/<db>).

    Benutzerentscheidung 22.11.2026: auch 'default' bekommt ein eigenes
    Mandantenverzeichnis. Vorher wurde 'default' auf data/*.db geroutet,
    wodurch DSGVO Art. 17 fuer den Primaermandanten wirkungslos war.
    """
    safe_db = os.path.basename(db_name)
    root = base_dir or DEFAULT_DATA_DIR
    tid = sanitize_tenant_id(tenant_id)
    t_dir = os.path.join(root, "tenants", tid)
    os.makedirs(t_dir, exist_ok=True)
    return os.path.join(t_dir, safe_db)


def gdpr_erase_subject_data(
    subject_identifier: str,
    tenant_id: str = "default",
    base_dir: Optional[str] = None,
) -> Dict[str, Any]:
    """Art.17 unter EINEM Cross-Prozess-Lock ueber Snapshot, Mutation, Commit und Restore.

    D03/HIGH: der vorherige Lock war nur eine Transaktion pro DB. Ein zweiter
    Writer konnte nach dem Snapshot committen; der anschliessende Restore
    ueberschrieb dessen Aenderungen ohne Sperre und ohne Verifikation. Der
    Lock wird daher um den GESAMten Lauf gelegt; ohne Lock gibt es keine
    Quittung (hart fail-closed).
    """
    from backend.process_lock import try_acquire_loop_lock

    lock = try_acquire_loop_lock("gdpr_erase", timeout=5.0)
    if lock is None:
        raise RuntimeError(
            "DSGVO Art.17: Cross-Prozess-Lock 'gdpr_erase' nicht verfuegbar — "
            "kein Restore und keine Quittung ohne Sperre."
        )
    try:
        return _gdpr_erase_subject_data_unlocked(subject_identifier, tenant_id, base_dir)
    finally:
        lock.release()


def _gdpr_erase_subject_data_unlocked(
    subject_identifier: str,
    tenant_id: str = "default",
    base_dir: Optional[str] = None,
) -> Dict[str, Any]:
    """
    DSGVO Art. 17 Loeschroutine: entfernt Zeilen mit `subject_identifier`
    (z. B. E-Mail oder Kundenname) aus allen vorhandenen registrierten v2-DBs
    des angegebenen Mandanten.
    """
    needle = (subject_identifier or "").strip()
    if len(needle) < 3:
        raise ValueError("subject_identifier muss mindestens 3 Zeichen enthalten.")

    deleted_summary: Dict[str, int] = {}
    # Audit v3 1.3.6: LIKE-Wildcards im Suchbegriff escapen — '%___%' darf nicht zum
    # Tabellenvolltreffer werden. ESCAPE-Konvention: Backslash.
    escaped_needle = (
        (subject_identifier or "").strip()
        .replace("\\", "\\\\")
        .replace("%", "\\%")
        .replace("_", "\\_")
    )
    like_val = f"%{escaped_needle}%"
    # Schutzliste aus EINER Quelle (siehe PROTECTED_ART17_TABLES).
    protected_tables = PROTECTED_ART17_TABLES

    # D03/HIGH: alle 11 REGISTERED_V2_DBS ueber den physischen
    # Mandanten-Resolver erreichen. `tenant_context.resolve_active_db()` lehnt
    # diese Namen ab (nur ISOLATED/CONSOLIDATED) — ein stilles `continue` liess
    # Art.17 bisher genau dort ins Leere laufen.
    # Resolve-Fehler werden gesammelt und am Ende als HARTER Fehler geworfen:
    # eine Art.17-Quittung darf niemals vorgetaeuscht werden (HTTP 500).
    from backend.db_paths import APP_DATA_DIR, DB_BUSY_TIMEOUT_MS, get_db_connection

    # N03-F04: SQLite kann nicht ueber Dateien hinweg atomar committen. Jede
    # Ziel-DB bekommt daher VOR der ersten Mutation einen Online-Backup-
    # Snapshot; der erste Fehler stellt ALLE bereits geoenderten DBs daraus
    # wieder her. Eine Quittung gibt es erst nach dem letzten Commit.
    snapshot_tmp = tempfile.TemporaryDirectory(prefix="archon_art17_")
    snapshot_dir = snapshot_tmp.name
    snapshots: Dict[str, str] = {}
    opened: List[Tuple[str, Any, str]] = []

    def _restore_snapshots() -> List[str]:
        failures: List[str] = []
        for db_name, snap_path in reversed(list(snapshots.items())):
            target = next((p for n, _c, p in opened if n == db_name), None)
            if not target:
                continue
            # D03/HIGH: NIE einen ungeprueften Snapshot ueber ein Ziel schreiben.
            if not _snapshot_integrity_ok(snap_path):
                failures.append(f"{db_name}: Snapshot-Integritaet fehlgeschlagen")
                continue
            try:
                src = sqlite3.connect(f"file:{snap_path}?mode=ro", uri=True)
                dst = sqlite3.connect(target, timeout=DB_BUSY_TIMEOUT_MS / 1000.0)
                try:
                    src.backup(dst)
                    dst.commit()
                    # Nach dem Restore muss der Zielstand exakt dem geprueften
                    # Snapshot entsprechen — sonst hart abbrechen, nicht
                    # still eine erfolgreiche Art.17-Quittung ausgeben.
                    if not _snapshot_integrity_ok(target):
                        failures.append(f"{db_name}: Restore-Ziel nicht konsistent")
                        continue
                    snap_rows = src.execute(
                        "SELECT COUNT(*) FROM sqlite_master WHERE type='table'"
                    ).fetchone()[0]
                    dst_rows = dst.execute(
                        "SELECT COUNT(*) FROM sqlite_master WHERE type='table'"
                    ).fetchone()[0]
                    if int(snap_rows) != int(dst_rows):
                        failures.append(
                            f"{db_name}: Restore verifiziert "
                            f"({dst_rows}/{snap_rows} Tabellen)"
                        )
                        continue
                finally:
                    dst.close()
                    src.close()
                logger.warning("[TenantDB] Art.17-Snapshot von %s zurueckgespielt", db_name)
            except Exception as exc:
                failures.append(f"{db_name}: {exc}")
        return failures

    def _rollback_all() -> None:
        for db_name, connection, _path in reversed(opened):
            try:
                connection.rollback()
            except Exception as exc:
                logger.warning("[TenantDB] Rollback %s fehlgeschlagen: %s", db_name, exc)

    v2_dbs = list(REGISTERED_V2_DBS)
    core_dbs = [
        "business.db", "ops.db", "memory.db", "crm.db", "erp.db",
        "contracts.db", "deals.db", "agentic_memory.db",
    ]
    scan_dbs = list(dict.fromkeys(v2_dbs + core_dbs))
    resolver_errors: List[str] = []

    def _abort() -> None:
        _rollback_all()
        restore_failures = _restore_snapshots()
        for _, connection, _path in opened:
            try:
                connection.close()
            except Exception as exc:
                logger.debug("[TenantDB] Close nach Abbruch: %s", exc)
        opened.clear()
        if restore_failures:
            raise RuntimeError(
                "DSGVO Art.17: Snapshot-Rueckspielung fehlgeschlagen: "
                + "; ".join(restore_failures)
            )

    # D03/HIGH: der explizite base_dir (Tests/Isolation) hat Vorrang vor der
    # globalen Datenwurzel — sonst laeuft Art.17 gegen die falschen Dateien.
    effective_base = base_dir or APP_DATA_DIR
    for db_name in scan_dbs:
        try:
            if db_name in v2_dbs:
                db_path = resolve_tenant_db_path(db_name, tenant_id, base_dir=effective_base)
            else:
                # Kern-/konsolidierte DBs: autoritativer Resolver (mit
                # Legacy-Migrationslogik). Kein Fallback auf eine falsche Datei.
                from backend.tenant_context import tenant_context
                if db_name == "agentic_memory.db":
                    # F0/D03-MED: der Legacy-Name ist nicht bei
                    # tenant_context registriert — frueher endete Art.17 hier
                    # in einem Resolverfehler und die Quittung wurde verweigert.
                    # Physisches Ziel ist die tenant-eigene memory.db.
                    db_path = resolve_tenant_db_path("memory.db", tenant_id, base_dir=effective_base)
                else:
                    resolved_name = db_name
                    try:
                        from backend.db_consolidation import is_consolidation_active
                        # F0: die Konsolidierung darf die physische Isolation
                        # nicht ueberstimmen; ein Checkfehler bleibt aber hart.
                        if is_consolidation_active(APP_DATA_DIR):
                            from backend.tenant_context import (
                                CONSOLIDATED_TENANT_DBS, ISOLATED_TENANT_DBS,
                            )
                            if resolved_name not in (CONSOLIDATED_TENANT_DBS + ISOLATED_TENANT_DBS):
                                raise ValueError(
                                    f"{resolved_name} ist nicht als Tenant-DB registriert"
                                )
                    except Exception as exc:
                        logger.error(
                            "[TenantDB] Konsolidierungscheck für %s fehlgeschlagen: %s",
                            db_name, exc,
                        )
                        resolver_errors.append(f"{db_name}: Konsolidierungscheck: {exc}")
                        continue
                    db_path = tenant_context.resolve_active_db(resolved_name, tenant_id)
        except Exception as exc:
            logger.error("[TenantDB] Art.17-Resolver %s fehlgeschlagen: %s", db_name, exc)
            resolver_errors.append(f"{db_name}: {exc}")
            continue
        if not os.path.exists(db_path):
            continue
        # D03/HIGH: zentrale Verbindung — setzt busy_timeout=5000 (SSOT) und
        # PRAGMA foreign_keys=ON (kein stiller Bruch von ON DELETE CASCADE).
        try:
            conn = get_db_connection(db_path)
        except Exception as exc:
            _abort()
            raise RuntimeError(
                f"DSGVO Art.17: DB {db_name} nicht erreichbar: {exc}"
            ) from exc
        opened.append((db_name, conn, db_path))
        # N03-F04: Online-Backup VOR der ersten Mutation. Ein spaeterer
        # Fehler kann damit auch bereits committete Ziele originalgetreu
        # zuruecksetzen (WAL inklusive).
        try:
            snap_path = os.path.join(snapshot_dir, f"{db_name}.snapshot.db")
            snap_conn = sqlite3.connect(snap_path)
            try:
                conn.backup(snap_conn)
            finally:
                snap_conn.close()
            snapshots[db_name] = snap_path
        except Exception as exc:
            _abort()
            raise RuntimeError(
                f"DSGVO Art.17: Snapshot von {db_name} fehlgeschlagen: {exc}"
            ) from exc
        # Schreibsperre erst bei der ersten echten Mutation: DBs ohne Treffer
        # duerfen den Lauf nicht durch eine fremde Writer-Sperre blockieren.
        write_locked = False
        try:
            tables = [
                r[0]
                for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").fetchall()
            ]
            total_del = 0
            for tbl in tables:
                safe_tbl = str(tbl).replace('"', '""')
                if str(tbl).lower() in protected_tables:
                    continue  # audit_log / erp_documents: GoBD-schutzwuerdig
                # KRITISCH: vorher nur TEXT/leer — VARCHAR, CHAR, CLOB, JSON
                # und NUMERIC-Spalten mit personenbezogenen Daten (IBAN,
                # Telefon, contact_email, nachrichtenverlauf JSON) wurden
                # uebersehen → Art.-17-Loeschung unvollstaendig.
                _text_types = ("TEXT", "VARCHAR", "CHAR", "CLOB", "JSON", "STRING", "NVARCHAR", "NCHAR", "")
                cols = [
                    r[1] for r in conn.execute(f'PRAGMA table_info("{safe_tbl}")').fetchall()
                    if any(str(r[2] or "").upper().startswith(t) for t in _text_types)
                ]
                if not cols:
                    continue
                # Art. 17: NUR die tatsächlich betroffenen TEXT-Spalten
                # anonymisieren. Ein DELETE ganzer Zeilen würde z. B.
                # erp_document_lines löschen, während erp_documents die
                # Beträge behält — GoBD-Bruch und Buchhaltungskorruptur.
                safe_cols = [str(c).replace('"', '""') for c in cols]
                esc = " ESCAPE '\\'"
                set_clause = ", ".join(
                    f'"{c}" = CASE WHEN "{c}" LIKE ?{esc} THEN ? ELSE "{c}" END'
                    for c in safe_cols
                )
                where_clause = " OR ".join(f'"{c}" LIKE ?{esc}' for c in safe_cols)
                anonymized = "[ANONYMISIERT_DSGVO_ART17]"
                params: list = []
                for _c in safe_cols:
                    params.extend([like_val, anonymized])
                params.extend([like_val] * len(safe_cols))
                if not write_locked:
                    try:
                        conn.execute("BEGIN IMMEDIATE")
                    except Exception as exc:
                        raise RuntimeError(
                            f"DSGVO Art.17: {db_name} nicht schreibbar: {exc}"
                        ) from exc
                    write_locked = True
                cur = conn.execute(
                    f'UPDATE "{safe_tbl}" SET {set_clause} WHERE {where_clause}',
                    params,
                )
                total_del += cur.rowcount
            # D03/HIGH: KEIN commit an dieser Stelle. Erst nachdem alle
            # Ziele erfolgreich vorbereitet wurden, committed der Koordinator.
            if total_del > 0:
                deleted_summary[db_name] = total_del
        except Exception as exc:
            _abort()
            raise RuntimeError(
                f"DSGVO Art.17: Loeschung in {db_name} fehlgeschlagen: {exc}"
            ) from exc
        finally:
            # Connections bleiben bis zum gemeinsamen Commit geoffnet.
            pass

    if resolver_errors:
        _abort()
        raise RuntimeError(
            "DSGVO Art.17 unvollständig — Resolverfehler: " + "; ".join(resolver_errors)
        )

    try:
        for db_name, conn, _path in opened:
            try:
                conn.commit()
            except Exception as exc:
                _abort()
                raise RuntimeError(
                    f"DSGVO Art.17: Commit von {db_name} fehlgeschlagen: {exc}"
                ) from exc
    finally:
        for _, conn, _path in opened:
            try:
                conn.close()
            except Exception as exc:
                logger.debug("[TenantDB] Close fehlgeschlagen: %s", exc)

    return {
        "tenant_id": sanitize_tenant_id(tenant_id),
        "subject_hash": hashlib.sha256(needle.encode("utf-8")).hexdigest(),
        "deleted_by_db": deleted_summary,
        "total_deleted_rows": sum(deleted_summary.values()),
    }
