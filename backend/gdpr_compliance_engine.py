"""
backend/gdpr_compliance_engine.py
DSGVO- / GDPR-Compliance Engine für Archon OS 2026.
Implementiert Betroffenenrechte nach:
- Art. 15 DSGVO: Recht auf Auskunft (Datenexport über alle Datenquellen)
- Art. 17 DSGVO: Recht auf Löschung / Recht auf Vergessenwerden (Audit-sichere Anonymisierung/Löschung)
- Art. 30 DSGVO: Manipulationssicheres Verzeichnis von Verarbeitungstätigkeiten & Löschquittungen
"""
import datetime
import glob
import hashlib
import hmac
import json
import logging
import os
import re
import sqlite3
import sys
import tempfile
import urllib.parse
import urllib.request
from dataclasses import dataclass
from typing import Any, Callable, Dict, List, Optional, Tuple

_archon_exc_logger = logging.getLogger("gdpr_compliance_engine")


# R3/F3 05-06: Identifikatoren sind personenbezogene Daten. Ein nacktes
# SHA-256 des kleingeschriebenen Terms ist woerterbuchbar. Eigener Key-Namespace
# mit Domain-Separation; ohne Key wird die Quittung verweigert (fail-closed).
_GDPR_IDENTIFIER_KEY_ENV = "ARCHON_GDPR_IDENTIFIER_KEY"
_GDPR_IDENTIFIER_DOMAIN = b"archon-gdpr-identifier:v1:"


def _gdpr_identifier_hash(term: Any) -> str:
    key = str(os.environ.get(_GDPR_IDENTIFIER_KEY_ENV, "") or "").strip()
    if not key:
        # Legacy-Fallback für Bestands-Quittungen: domain-getrennter HMAC mit
        # dem Zentral-Key. Ohne jeden Key fail-closed, nie nacktes SHA-256.
        key = str(os.environ.get("ARCHON_AUDIT_HMAC_KEY", "") or "").strip()
    if not key:
        raise RuntimeError(
            "[gdpr] ARCHON_GDPR_IDENTIFIER_KEY fehlt — Art.-17-Quittung ohne "
            "gesalzten Identifikator ist nicht zulaessig (fail-closed)."
        )
    from backend.audit_log import HMAC_PREFIX

    digest = hmac.new(
        key.encode("utf-8"),
        _GDPR_IDENTIFIER_DOMAIN + str(term or "").strip().lower().encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    # Epochen-Marker: bestehende Quittungen mit nacktem SHA-256 bleiben im
    # Verify-Pfad lesbar (dort wird der gespeicherte Wert geprueft, nicht
    # neu berechnet); neue Quittungen sind eindeutig als HMAC markiert.
    return f"{HMAC_PREFIX}{digest}"


def _pocketbase_trace_headers(base: Optional[Dict[str, str]] = None) -> Dict[str, str]:
    """F5e/D16: W3C-Kontext über die PocketBase-Grenze des Art.-15-Exports.

    Der Browser-Helper aus ``frontend/src/lib/pocketbase.ts`` greift hier nicht.
    Ein echter Child-Span wird persistiert, die Hop-ID in traceparent/
    tracestate/X-Trace-Id injiziert und im Export dokumentiert.
    """
    from backend.trace_context import child_span, inject_headers

    with child_span() as (trace_id, span_id, _parent_span_id):
        headers = inject_headers(base, trace_id=trace_id, span_id=span_id)
    headers["X-Trace-Id"] = trace_id
    return headers


class _ArchonClosingConn(sqlite3.Connection):
    def __enter__(self):
        super().__enter__()
        return self
    def __exit__(self, exc_type, exc_val, exc_tb):
        try:
            super().__exit__(exc_type, exc_val, exc_tb)
        finally:
            self.close()

# B3/D05: Diese Ketten sind nach Art. 17 Abs. 3 lit. b DSGVO i.V.m. § 257
# Abs. 4 HGB / § 147 Abs. 3 AO nicht löschbar (GoBD, 8 Jahre). Eine
# Art.-17-Quittung muss die verbleibenden Ketten samt Rechtsgrundlage offenlegen.
RETAINED_SIGNED_CHAINS: Tuple[Dict[str, str], ...] = (
    {
        "chain": "audit_log",
        "legal_basis": "§ 257 Abs. 4 HGB / § 147 Abs. 3 AO (8 Jahre)",
        "reason": "signierte GoBD-Auditkette, append-only (Trigger-Schutz)",
    },
    {
        "chain": "event_ledger",
        "legal_basis": "§ 257 Abs. 4 HGB / § 147 Abs. 3 AO (8 Jahre)",
        "reason": "signiertes Ereignisjournal der Vorgangsverfolgung",
    },
    {
        "chain": "execution_receipts_ledger",
        "legal_basis": "§ 257 Abs. 4 HGB / § 147 Abs. 3 AO (8 Jahre)",
        "reason": "signierte Ausfuehrungsquittungen mit Eigenschlüssel",
    },
    {
        "chain": "api_key_audit_log",
        "legal_basis": "§ 257 Abs. 4 HGB / § 147 Abs. 3 AO (8 Jahre)",
        "reason": "signierte Zugriffs-/Schluessel auditing-Kette",
    },
    {
        "chain": "approval_policy_audit_chain",
        "legal_basis": "§ 257 Abs. 4 HGB / § 147 Abs. 3 AO (8 Jahre)",
        "reason": "signierte Freigabekette (Vier-Augen-Nachweis)",
    },
)


def _sql_quote(identifier: str) -> str:
    return '"' + str(identifier).replace('"', '""') + '"'


def _atomic_vault_write(
    path: str, content: str, expected_hash: Optional[str] = None
) -> None:
    """D03/HIGH: vault_write-Lock + mkstemp/fsync/os.replace + Hash-Konflikt.

    Die Art.-17-Vault-Schreibweise darf weder Obsidian-Puffer verlieren noch
    eine Aenderung eines parallelen Schreibers ueberschreiben.
    """
    from backend.process_lock import try_acquire_loop_lock

    lock = try_acquire_loop_lock("vault_write", timeout=5.0)
    if lock is None:
        raise RuntimeError("Vault-Schreiben verweigert: vault_write-Lock gehalten")
    try:
        directory = os.path.dirname(os.path.abspath(path)) or "."
        os.makedirs(directory, exist_ok=True)
        if expected_hash is not None and os.path.exists(path):
            with open(path, "rb") as fh:
                actual = hashlib.sha256(fh.read()).hexdigest()
            if actual != expected_hash:
                raise RuntimeError(
                    f"Vault-Konflikt: {path} wurde zwischen Lesen und Schreiben geaendert"
                )
        fd, tmp = tempfile.mkstemp(dir=directory, prefix=".vault_", suffix=".tmp")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                fh.write(content)
                fh.flush()
                os.fsync(fh.fileno())
            os.replace(tmp, path)
        except BaseException:
            try:
                os.unlink(tmp)
            except OSError:
                pass
            raise
    finally:
        lock.release()


class _EraseUndoLog:
    """Kompensierende Rollback-Liste über alle Art.-17-Stores."""

    def __init__(self) -> None:
        self._sql: List[Tuple[Any, str, str, Any, Dict[str, Any]]] = []
        self._text: List[Tuple[str, str]] = []
        self._connections: List[Any] = []

    def track_conn(self, conn: Any) -> Any:
        if conn is not None and conn not in self._connections:
            self._connections.append(conn)
        return conn

    def record_sql(
        self, conn: Any, table: str, id_col: str, row_id: Any, before: Dict[str, Any]
    ) -> None:
        self._sql.append((conn, table, id_col, row_id, dict(before)))

    def record_text(self, path: str, text: str) -> None:
        self._text.append((str(path), text))

    def rollback(self) -> List[str]:
        failures: List[str] = []
        for conn, table, id_col, row_id, before in reversed(self._sql):
            try:
                assignments = ", ".join(
                    f"{_sql_quote(col)} = ?" for col in before
                )
                params = list(before.values()) + [row_id]
                conn.execute(
                    f"UPDATE {_sql_quote(table)} SET {assignments} "
                    f"WHERE {_sql_quote(id_col)} = ?",
                    params,
                )
                conn.commit()
            except Exception as exc:
                failures.append(f"{table}:{row_id}: {exc}")
        for path, text in reversed(self._text):
            try:
                _atomic_vault_write(path, text)
            except Exception as exc:
                failures.append(f"{path}: {exc}")
        return failures

    def commit(self) -> None:
        self._sql.clear()
        self._text.clear()

    def close(self) -> None:
        for conn in self._connections:
            try:
                conn.close()
            except Exception:
                pass
        self._connections.clear()


WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# D03/HIGH: APP_DATA_DIR aus db_paths ist die kanonische Datenwurzel
# (respektiert ARCHON_DATA_DIR). Der Workspace-Pfad bleibt nur als
# Legacy-Zweig — exakt wie in db_backup_manager._tenant_roots().
try:
    from backend.db_paths import APP_DATA_DIR as _APP_DATA_DIR
except Exception:  # pragma: no cover - Modul wird standalone importiert
    _APP_DATA_DIR = os.path.join(WORKSPACE_DIR, "data")

# Epochen-Migration (block_id): neue Quittungen werden mit
# _chain_hash(canonical, next_id) signiert; die ID steht explizit in der Tabelle.
# CUTOFF markiert die erste ID der id-bewussten Epoche. Stabile, persistente
# Variante: ARCHON_GDPR_HMAC_EPOCH_FROM. Ohne ENV wird CUTOFF zur Laufzeit aus
# MAX(id)+1 der DB abgeleitet (siehe _chain_migration_cutoff).
_GDPR_CUTOFF_ENV = "ARCHON_GDPR_HMAC_EPOCH_FROM"
_GDPR_AUDIT_TABLE = "gdpr_audit_log"


def _chain_migration_cutoff(conn, table: str, env_name: str) -> int:
    """Erste Block-ID, ab der der id-bewusste Signaturpfad gilt.

    Die ENV-Variable ist die empfohlene Variante: sie ist ueber Neustarts
    hinweg stabil und kann zusammen mit ARCHON_AUDIT_HMAC_EPOCHS/..._FROM eine
    Key-Rotation ab genau diesem Block markieren. Ohne ENV wird MAX(id)+1 aus
    der DB gelesen — alle heute vorhandenen Bloecke sind dann Legacy und
    bleiben (auch mit altem Verfahren) verifizierbar. Es wird keine Tabelle,
    keine Spalte und keine Zeile hinzugefuegt oder veraendert.
    """
    raw = os.environ.get(env_name, "").strip()
    if raw:
        try:
            return int(raw)
        except ValueError:
            pass
    return int(conn.execute(
        f"SELECT COALESCE(MAX(id), 0) + 1 FROM {table}"
    ).fetchone()[0])


def _resolve_db(name: str) -> str:
    """Delegiert an die zentrale, validierende Auflösung (backend/db_paths.py)."""
    from backend.db_paths import resolve_db
    return resolve_db(name)


def _scope_tenant_id(tenant_id: Optional[str]) -> Optional[str]:
    """B1: Mandant aus Ingress-Kontext, niemals aus einem Request-Body.

    Ohne Ingress-Kontext (direkte interne/Backup-Aufrufe) bleibt die
    historische Gesamtsicht erhalten. Sobald der Ingress den Kontext gesetzt
    hat, ist ein fehlender Mandant ein harter Fehler.
    """
    if tenant_id is not None:
        from backend.tenant_context import sanitize_tenant_id
        return sanitize_tenant_id(tenant_id)
    from backend.tenant_context import has_request_tenant_context, require_active_tenant_id
    if has_request_tenant_context():
        return require_active_tenant_id()
    return None


def _resolve_obsidian_dir() -> str:
    candidates = [
        "/opt/data/obsidian",
        os.path.join(WORKSPACE_DIR, "obsidian_vault"),
        os.path.expanduser("~/Documents/Obsidian Vault")
    ]
    for c in candidates:
        if os.path.exists(c):
            return c
    return candidates[1]


def _pocketbase_db_files() -> List[str]:
    """D03/HIGH: ALLE physisch vorhandenen PocketBase-DBs, unabhängig vom
    `POCKETBASE_ENABLED`-Sync-Flag. Das Flag steuert nur den HTTP-Sync —
    personenbezogene Daten in pb_data/*.db bleiben auch bei deaktiviertem
    PocketBase Art.15/17-pflichtig (und werden regulär gesichert).
    """
    pb_dir = (
        os.getenv("ARCHON_POCKETBASE_DATA_DIR", "").strip()
        or os.path.join(
            os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
            "pocketbase",
            "pb_data",
        )
    )
    if not os.path.isdir(pb_dir):
        return []
    return sorted(
        p for p in glob.glob(os.path.join(pb_dir, "*.db"))
        if os.path.isfile(p) and os.path.getsize(p) > 0
    )


def _db_copy_kind(name: str) -> Optional[str]:
    """D03/M3 (W1-D): Klassifiziert DB-Dateien fuer die gemeinsame SSOT-Liste.

    Erlaubt: ``<basis>.db``, ``<basis>.db.bak``, ``<basis>.db.before_<tag>``,
    ``<basis>.db-wal``, ``<basis>.db-shm``. Alles andere (``.db-journal``,
    ``.db.json``, ``*.json.bak``, …) wird bewusst abgelehnt, damit Art.15/17
    keine Fremddateien als SQLite oeffnet.

    ``-wal``/``-shm`` sind keine eigenen SQLite-Datenbanken; sie werden in
    Art.15/17 ueber ihre Basis-DB mitbehandelt (WAL-Checkpoint).
    """
    low = name.lower()
    if low.endswith("-wal") or low.endswith("-shm"):
        return "sidecar" if ".db" in low else None
    if low.endswith(".bak") or ".before_" in low:
        return "db" if ".db" in low else None
    if low.endswith(".db"):
        return "db"
    return None


def _tenant_roots() -> List[str]:
    """D03/HIGH + D03/M3: kanonischer Tenant-Root + Workspace-Legacy-Zweig
    + ehemalige Root-DB-Verzeichnisse (``_legacy_root_dbs_*``).

    Die Datenwurzel selbst ist keine "Tenant-Wurzel"; Root-Alt-Kopien
    (``ops.db.before_*``) werden in ``_tenant_db_files()`` ueber das Eltern-
    verzeichnis dieser Wurzeln erfasst.
    """
    # Dynamisch lesen, damit monkeypatch/ARCHON_DATA_DIR zur Laufzeit wirkt.
    try:
        from backend.db_paths import APP_DATA_DIR as canonical
    except Exception:
        canonical = _APP_DATA_DIR
    # __file__ dynamisch auswerten: Tests und Container-Mounts koennen den
    # Workspace-Pfad zur Laufzeit ersetzen (Legacy-Zweig darf nicht hart am
    # Import-Zeitpunkt haengen).
    workspace = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    data_roots = [os.path.abspath(canonical)]
    legacy_data = os.path.abspath(os.path.join(workspace, "data"))
    if legacy_data not in data_roots:
        data_roots.append(legacy_data)

    roots: List[str] = []
    for data_root in data_roots:
        tenant_root = os.path.abspath(os.path.join(data_root, "tenants"))
        if tenant_root not in roots:
            roots.append(tenant_root)
        # D03/M3: ehemalige Root-DBs liegen unter _legacy_root_dbs_<ts>/ direkt
        # im Datenroot — als weitere, gleichberechtigte Wurzel aufnehmen.
        for legacy_dir in sorted(glob.glob(os.path.join(data_root, "_legacy_root_dbs_*"))):
            abs_legacy = os.path.abspath(legacy_dir)
            if os.path.isdir(abs_legacy) and abs_legacy not in roots:
                roots.append(abs_legacy)
    return roots


def _tenant_db_files(tenant_id: Optional[str] = None) -> List[str]:
    """SSOT-Liste aller physisch vorhandenen DB-Dateien.

    F0/BLOCKER B1 (User-Entscheidung 3): wird ein Mandant uebergeben,
    liefert die Liste AUSSCHLIESSLICH Dateien aus dessen
    ``data/tenants/<tid>/``-Verzeichnis. Ein Art.15/17-Aufruf im Mandanten A
    darf die Dateien des Mandanten B weder lesen noch schreiben. Ohne
    Argument bleibt die historische Gesamtsicht fuer Diagnose/Backup intakt.
    """
    seen: set = set()
    found: List[str] = []

    def _add(path: str) -> None:
        full = os.path.abspath(path)
        if full in seen or not os.path.isfile(full) or os.path.getsize(full) == 0:
            return
        if _db_copy_kind(os.path.basename(full)) is None:
            return
        seen.add(full)
        found.append(full)

    roots = _tenant_roots()
    for root in roots:
        # Tenant-DBs eine Ebene tief + DBs direkt im Root (Legacy-Root-Verzeichnis).
        for pattern in ("*.db*", os.path.join("*", "*.db*")):
            for path in sorted(glob.glob(os.path.join(root, pattern))):
                _add(path)
    # D03/M3: Root-Alt-Kopien (ops.db.before_*) liegen direkt im Datenroot,
    # ausserhalb der Tenant-Verzeichnisse. Live-DBs (*.db) werden hier bewusst
    # nicht erneut gescannt — die erreicht Art.15/17 ueber resolve_db().
    for parent in sorted({os.path.dirname(r) for r in roots}):
        for pattern in ("*.db.bak", "*.db.before_*", "*.db-wal", "*.db-shm"):
            for path in sorted(glob.glob(os.path.join(parent, pattern))):
                _add(path)
    if tenant_id is not None:
        # Nur das Verzeichnis des aktiven Mandanten; Root-Legacy-Kopien sind
        # nicht tenant-zuordenbar und deshalb fuer Art.15/17 gesperrt.
        from backend.tenant_context import sanitize_tenant_id, tenant_context
        tid = sanitize_tenant_id(tenant_id)
        allowed_dirs = {
            os.path.realpath(os.path.join(root, tid))
            for root in roots if os.path.basename(root) == "tenants"
        }
        allowed_dirs.add(
            os.path.realpath(tenant_context.get_tenant_dir(tid, create=False))
        )
        found = [
            p for p in found
            if os.path.realpath(os.path.dirname(p)) in allowed_dirs
        ]
    return found


def _maskable_db_files(tenant_id: Optional[str] = None) -> List[str]:
    """D03/M3: aus der SSOT-Liste die als SQLite oeffnenden Ziele (ohne
    ``-wal``/``-shm`` — deren Inhalt wird ueber die Basis-DB mitbehandelt)."""
    return [
        p for p in _tenant_db_files(tenant_id)
        if _db_copy_kind(os.path.basename(p)) == "db"
    ]


def _tenant_resolution_errors() -> List[str]:
    """Fail-Closed: ein vorhandener, aber unbenutzbarer Tenant-Root ist ein Fehler."""
    errors: List[str] = []
    for root in _tenant_roots():
        if os.path.exists(root) and not os.path.isdir(root):
            errors.append(f"Tenant-Root ist keine Directory: {root}")
    return errors


_TENANT_TARGETS: Dict[str, List[str]] = {
    "crm_contacts": [
        "first_name", "last_name", "full_name", "email",
        "phone_direct", "phone_mobile", "linkedin_url", "notes",
    ],
    "crm_entities": [
        "display_name", "billing_email", "phone_main", "street", "iban", "notes",
    ],
    "crm_interactions": [
        "sender_name", "sender_email", "subject", "body_text",
    ],
    "contracts": ["contract_name", "partner_name", "notes"],
    "deals": ["title", "partner_name", "contact_email", "notes"],
    "kontakte": [
        "name", "email", "telefon_1", "telefon_2", "unternehmen", "firma",
        "kommentar", "nachrichtenverlauf", "linkedin_url", "adresse", "naechster_schritt",
    ],
    # D03/HIGH: PocketBase-Auth-Tabellen enthalten ebenfalls personenbezogene
    # Daten (v. a. email) und liegen im gleichen physischen Bestand.
    "users": ["email", "username", "name"],
    "_superusers": ["email", "username", "name"],
    "erp_bank_transactions": ["counterparty_name", "counterparty_iban", "remittance_info"],
    "bank_transactions": ["counterparty_name", "counterparty_iban", "remittance_info", "purpose"],
    # D03/MED (F012): unter FULL_TENANT_ISOLATION liegt die echte memory.db
    # unter data/tenants/<tid>/memory.db. Diese Tabellen wurden vorher nie
    # gescannt -> Learnings/Chats/Entwuerfe blieben ungeschwaerzt.
    # GoBD-geschuetzte Tabellen (erp_documents, receipts, invoices, ...) bleiben
    # bewusst ausgenommen und werden ueber die Sperrpruefung behandelt.
    "learnings": ["summary", "content", "title"],
    "conversations": ["content", "summary", "title"],
    "human_feedback": ["comment", "corrected_text", "task_prompt"],
    "email_drafts": ["subject", "recipient", "body_text"],
}

# F0/D03-MED: EINZIGe Schutzliste aus der Registry — dieselbe, die auch
# /api/v2/gdpr/erase verwendet. Kein Ziel darf eine GoBD-Schutztable sein.
try:
    from backend.tenant_db_registry import PROTECTED_ART17_TABLES as _ART17_PROTECTED_TABLES
except Exception:  # pragma: no cover - Standalone-Import
    _ART17_PROTECTED_TABLES = frozenset({
        "audit_log", "erp_documents", "erp_document_lines",
        "gdpr_audit_log", "receipts", "invoices", "treasury_transactions",
    })

_OVERLAPPING_TARGETS = frozenset(_TENANT_TARGETS) & _ART17_PROTECTED_TABLES
if _OVERLAPPING_TARGETS:  # pragma: no cover - Konfigurationsfehler
    raise RuntimeError(
        f"Art.17-Schutzlisten widersprüchlich: {sorted(_OVERLAPPING_TARGETS)}"
    )

_DEFAULT_ROPA_ACTIVITIES: List[Dict[str, str]] = [
    {
        "activity_id": "vvt-crm-erp",
        "name": "Kunden-, Lieferanten- und Auftragsverwaltung (ERP & CRM)",
        "purpose": "Vertragsanbahnung, Auftragsabwicklung, Stammdaten- und Kontaktpflege",
        "legal_basis": "Art. 6 Abs. 1 lit. b, c DSGVO",
        "data_categories": "Name, Anschrift, E-Mail, Telefon, USt-IdNr., Bankverbindung, Kommunikationshistorie",
        "data_subjects": "Kunden, Interessenten, Lieferanten, Ansprechpartner",
        "recipient_categories": "Interne Fachabteilungen, Steuerberater, ggf. Zahlungsdienstleister",
        "third_country_transfers": "Keine (lokale Datenhaltung / On-Premise)",
        "retention_period": "8 Jahre ab Jahresschluss für Buchungsbelege (BEG IV / § 147 Abs. 3 AO); 6 Jahre für Handelsbriefe",
        "technical_organizational_measures": "Mandantenisolation (SQLite WAL je Tenant), RBAC, Audit-Hashkette, PII-Scrubber",
    },
    {
        "activity_id": "vvt-finance-gobd",
        "name": "Finanzbuchhaltung, Rechnungslegung & Zahlungsabgleich (GoBD / EN 16931)",
        "purpose": "Rechnungsstellung, E-Rechnung (XRechnung/ZUGFeRD), DATEV-/GoBD-Z3-Export, Bankabgleich",
        "legal_basis": "Art. 6 Abs. 1 lit. c DSGVO i.V.m. §§ 14, 14b UStG, § 147 AO, § 257 HGB",
        "data_categories": "Rechnungsdaten, Leistungspositionen, IBAN, Transaktionsdaten, Belegempfänger-Snapshots",
        "data_subjects": "Geschäftspartner, Debitoren, Kreditoren",
        "recipient_categories": "Steuerberatung, Finanzbehörden (GoBD Z3 / Betriebsprüfung)",
        "third_country_transfers": "Keine",
        "retention_period": "8 Jahre für Buchungsbelege (BEG IV seit 01.01.2025); 10 Jahre für Jahresabschlüsse & steuerliche Sonderfristen",
        "technical_organizational_measures": "GoBD-Unveränderbarkeit, Storno-Gegenbuchung (381), SHA-256-Hashkette",
    },
    {
        "activity_id": "vvt-dunning",
        "name": "Forderungsmanagement & Mahnwesen (§§ 286, 288 BGB)",
        "purpose": "Überwachung offener Posten, Zahlungserinnerungen und Mahnläufe mit HITL-Freigabe",
        "legal_basis": "Art. 6 Abs. 1 lit. b, f DSGVO",
        "data_categories": "Name, Rechnungsnummer, E-Mail, Anschrift, Fälligkeit, Mahnhistorie",
        "data_subjects": "Säumige Geschäftskunden und Privatkunden",
        "recipient_categories": "Interne Buchhaltung, ggf. Rechtsberatung / Inkasso nach HITL-Freigabe",
        "third_country_transfers": "Keine",
        "retention_period": "3 Jahre Regelverjährung (§ 195 BGB) bzw. 8 Jahre bei Verknüpfung mit Buchungsbelegen",
        "technical_organizational_measures": "Human-in-the-Loop-Freigabe vor Versand, B2B/B2C-Trennung",
    },
    {
        "activity_id": "vvt-contracts-esign",
        "name": "Vertragsmanagement & elektronische Signatur (DocuSeal)",
        "purpose": "Vertragsprüfung, Fristenüberwachung (§§ 187, 188 BGB) und digitale Signaturarchivierung",
        "legal_basis": "Art. 6 Abs. 1 lit. b, c DSGVO",
        "data_categories": "Vertragsinhalte, Unterzeichnername, E-Mail, Signatur-PDF, Zeitstempel",
        "data_subjects": "Vertragspartner, Bevollmächtigte, Mitarbeitende",
        "recipient_categories": "Interne Rechtsabteilung, Vertragspartner, lokal gehosteter DocuSeal-Dienst",
        "third_country_transfers": "Keine (lokales DocuSeal-Deployment)",
        "retention_period": "6 Jahre nach Vertragsende (§ 257 HGB) bzw. 10 Jahre bei steuerlich relevanten Urkunden",
        "technical_organizational_measures": "Mandantengetrennte PDF-Ablage, HMAC-/Webhook-Prüfung, RBAC",
    },
    {
        "activity_id": "vvt-ai-assistant",
        "name": "KI-Assistenz, Wissensspeicher & Kommunikationsverarbeitung",
        "purpose": "Bearbeitung interner Aufgaben, E-Mail-/Chat-Auswertung und Wissensmanagement",
        "legal_basis": "Art. 6 Abs. 1 lit. a, b, f DSGVO",
        "data_categories": "Chat-Nachrichten, Aufgabeninhalte, Feedback, Notizen",
        "data_subjects": "Nutzende, Ansprechpartner, Projektbeteiligte",
        "recipient_categories": "Lokale KI-Modelle (Zero-Egress); externe KI-APIs nur nach PII-Maskierung/Freigabe",
        "third_country_transfers": "Nur bei expliziter Freigabe externer APIs mit Art. 46 DSGVO Standardvertragsklauseln",
        "retention_period": "Bis Zweckerfüllung oder Widerruf / Art. 17 DSGVO-Löschung",
        "technical_organizational_measures": "Zero-Egress-Guard, PII-Scrubber, Dual-LLM-Sanitizer, Audit-Log",
    },
]


def _compile_subject_regex(term: str) -> re.Pattern:
    """Erstellt ein Wortgrenzen-/Token-Regex, damit kurze Suchbegriffe keine Fremddaten leaken."""
    escaped = re.escape(term)
    if "@" in term:
        return re.compile(rf"(?<![A-Za-z0-9._%+-]){escaped}(?![A-Za-z0-9._%+-])", re.IGNORECASE)
    return re.compile(rf"(?<!\w){escaped}(?!\w)", re.IGNORECASE)


def _matches_subject(value: Any, pattern: re.Pattern) -> bool:
    if value is None:
        return False
    return bool(pattern.search(str(value)))


def _is_within_retention_period(
    date_str: Optional[str],
    retention_years: int = 8,
    as_of: Optional[datetime.date] = None,
) -> bool:
    """Prüft gesetzliche Aufbewahrung (§ 147 Abs. 3, 4 AO / § 257 HGB / BEG IV: 8J bzw. 10J Sonderfristen)."""
    today = as_of or datetime.date.today()
    raw = str(date_str or "").strip()
    m = re.match(r"^(\d{4})", raw)
    if not m:
        return True
    year = int(m.group(1))
    # Beginn am Schluss des Kalenderjahres (§ 147 Abs. 4 AO)
    expiry = datetime.date(year + int(retention_years), 12, 31)
    return today <= expiry



@dataclass(frozen=True)
class ErasureStore:
    """Deklarativer Art.-17-Store: Name plus Handler fuer den Loeschkontext."""

    name: str
    handler: Callable[["_ErasureContext"], None]


class _ErasureContext:
    """Gemeinsamer Zustand aller Art.-17-Stores (Ergebnis, Undo, Fehler)."""

    def __init__(
        self,
        engine: Any,
        term: str,
        term_pat: re.Pattern,
        replacement: str,
        dry_run: bool,
        scope_tid: Optional[str],
        results: Dict[str, Any],
        undo: _EraseUndoLog,
    ) -> None:
        self.engine = engine
        self.term = term
        self.term_pat = term_pat
        self.replacement = replacement
        self.dry_run = dry_run
        self.scope_tid = scope_tid
        self.results = results
        self.undo = undo
        self.errors: List[str] = []
        self.legal_holds: List[Dict[str, Any]] = results["legal_holds"]
        self.like_pat = f"%{term}%"
        self.tenant_db_files: List[str] = []
        self.dag_db_files: List[str] = []

    def open_store(self, db_path: str, readonly: Optional[bool] = None) -> Any:
        use_readonly = self.dry_run if readonly is None else readonly
        return self.undo.track_conn(self.engine._get_conn(db_path, readonly=use_readonly))

    def capture(
        self, conn: Any, table: str, id_col: str, row_id: Any, cols: List[str]
    ) -> None:
        select_sql = ", ".join(_sql_quote(c) for c in cols)
        row = conn.execute(
            f"SELECT {select_sql} FROM {_sql_quote(table)} "
            f"WHERE {_sql_quote(id_col)} = ?",
            (row_id,),
        ).fetchone()
        if row is not None:
            self.undo.record_sql(conn, table, id_col, row_id, dict(zip(cols, row)))

    def redact(self, val: Any) -> str:
        # Art. 17: das GANZE Feld anonymisieren, nicht nur das gematchte Token.
        text = str(val or "")
        return self.replacement if _matches_subject(text, self.term_pat) else text

    def add_legal_hold(
        self, table: str, record_id: Any, retention_years: int, legal_basis: str
    ) -> None:
        affected = self.results["affected"]
        affected["legal_hold_restricted"] = affected.get("legal_hold_restricted", 0) + 1
        self.legal_holds.append({
            "table": table,
            "record_id": str(record_id),
            "retention_years": retention_years,
            "legal_basis": legal_basis,
        })


def _build_erasure_results(
    term: str, scope_tid: Optional[str], dry_run: bool, anonymize: bool
) -> Dict[str, Any]:
    return {
        "requested_identifier": term,
        "tenant_id": scope_tid,
        "dry_run": dry_run,
        "mode": "anonymize" if anonymize else "purge",
        "timestamp": datetime.datetime.now().isoformat(),
        "retention_policy": {
            "beg_iv_accounting_years": 8,
            "tax_special_years": 10,
            "commercial_letters_years": 6,
        },
        "affected": {
            "kanban_tasks": 0,
            "chat_messages": 0,
            "memory_conversations": 0,
            "memory_learnings": 0,
            "feedback_entries": 0,
            "crm_contacts": 0,
            "tenant_records": 0,
            # W1-B: tenant-scoped lossless Session-DAG (Turns/Summaries)
            "lossless_turns": 0,
            "lossless_summaries": 0,
            "receipts": 0,
            "esign_contracts": 0,
            "invoices": 0,
            "obsidian_notes": 0,
        },
        "legal_holds": [],
        # B3: keine Erfolgsquittung ohne Offenlegung der nicht loeschbaren
        # signierten Ketten und ihrer Aufbewahrungsrechtsgrundlage.
        "retained_chains": [dict(entry) for entry in RETAINED_SIGNED_CHAINS],
        "total_affected": 0,
        "receipt": None,
    }


def _erase_kanban(ctx: _ErasureContext) -> None:
    db_path = ctx.engine.kanban_db
    if not os.path.exists(db_path):
        return
    try:
        with ctx.open_store(db_path, readonly=ctx.dry_run) as conn:
            cur = conn.cursor()
            cur.execute("""
                SELECT id, title, body, result FROM tasks
                WHERE title LIKE ? OR body LIKE ? OR result LIKE ?
            """, (ctx.like_pat, ctx.like_pat, ctx.like_pat))
            rows = [
                r for r in cur.fetchall()
                if any(_matches_subject(r[idx], ctx.term_pat) for idx in (1, 2, 3))
            ]
            ctx.results["affected"]["kanban_tasks"] = len(rows)

            if not ctx.dry_run and rows:
                for tid, t_title, t_body, t_res in rows:
                    ctx.capture(conn, "tasks", "id", tid, ["title", "body", "result"])
                    cur.execute("""
                        UPDATE tasks SET title = ?, body = ?, result = ?
                        WHERE id = ?
                    """, (ctx.redact(t_title), ctx.redact(t_body), ctx.redact(t_res), tid))
                conn.commit()
    except Exception as e:
        print(f"[GDPR] Fehler bei Kanban-Löschung: {e}", file=sys.stderr)
        ctx.errors.append(f"Kanban: {e}")


def _erase_chat(ctx: _ErasureContext) -> None:
    db_path = ctx.engine.state_db
    if not os.path.exists(db_path):
        return
    try:
        with ctx.open_store(db_path, readonly=ctx.dry_run) as conn:
            cur = conn.cursor()
            cur.execute(
                "SELECT id, content FROM messages WHERE content LIKE ?",
                (ctx.like_pat,),
            )
            rows = [r for r in cur.fetchall() if _matches_subject(r[1], ctx.term_pat)]
            ctx.results["affected"]["chat_messages"] = len(rows)

            if not ctx.dry_run and rows:
                for mid, cont in rows:
                    ctx.capture(conn, "messages", "id", mid, ["content"])
                    cur.execute(
                        "UPDATE messages SET content = ? WHERE id = ?",
                        (ctx.redact(cont), mid),
                    )
                conn.commit()
    except Exception as e:
        print(f"[GDPR] Fehler bei Chat-Löschung: {e}", file=sys.stderr)
        ctx.errors.append(f"Chat: {e}")


def _table_exists(cur: Any, table: str) -> bool:
    cur.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name=?",
        (table,),
    )
    return cur.fetchone() is not None


def _fetch_matching_rows(
    cur: Any,
    table: str,
    id_col: str,
    match_cols: List[str],
    select_cols: List[str],
    like_pat: str,
    term_pat: re.Pattern,
) -> Optional[List[Tuple[Any, ...]]]:
    if not _table_exists(cur, table):
        return None
    where_sql = " OR ".join(f"{c} LIKE ?" for c in match_cols)
    select_sql = ", ".join([id_col] + select_cols)
    rows = cur.execute(
        f"SELECT {select_sql} FROM {table} WHERE {where_sql}",
        [like_pat] * len(match_cols),
    ).fetchall()
    return [
        row for row in rows
        if any(_matches_subject(row[idx + 1], term_pat) for idx in range(len(match_cols)))
    ]


def _apply_table_redactions(
    ctx: _ErasureContext,
    conn: Any,
    cur: Any,
    table: str,
    id_col: str,
    columns: List[str],
    rows: List[Tuple[Any, ...]],
) -> None:
    if ctx.dry_run or not rows:
        return
    set_sql = ", ".join(f"{c} = ?" for c in columns)
    upd_sql = f"UPDATE {table} SET {set_sql} WHERE {id_col} = ?"
    for row in rows:
        rid = row[0]
        ctx.capture(conn, table, id_col, rid, columns)
        vals = [ctx.redact(row[idx + 1]) for idx in range(len(columns))]
        cur.execute(upd_sql, vals + [rid])


def _erase_memory_simple_tables(ctx: _ErasureContext, conn: Any, cur: Any) -> None:
    specs = (
        ("learnings", "id", ["summary"], "memory_learnings"),
        ("conversations", "id", ["content"], "memory_conversations"),
        ("human_feedback", "id", ["comment", "corrected_text"], "feedback_entries"),
        ("email_drafts", "draft_id", ["subject", "recipient", "body_text"], "email_drafts"),
    )
    for table, id_col, columns, affected_key in specs:
        rows = _fetch_matching_rows(
            cur, table, id_col, columns, columns, ctx.like_pat, ctx.term_pat
        )
        if rows is None:
            continue
        ctx.results["affected"][affected_key] = len(rows)
        _apply_table_redactions(ctx, conn, cur, table, id_col, columns, rows)


def _erase_memory_receipts(ctx: _ErasureContext, conn: Any, cur: Any) -> None:
    match_cols = ["sender", "merchant", "details_json"]
    select_cols = match_cols + ["receipt_date", "created_at", "category"]
    rows = _fetch_matching_rows(
        cur, "receipts", "id", match_cols, select_cols, ctx.like_pat, ctx.term_pat
    )
    if rows is None:
        return
    for rid, snd, mrc, det, rdt, cdt, cat in rows:
        cat_low = str(cat or "").lower()
        ret_years = 10 if any(
            k in cat_low for k in ("abschluss", "bilanz", "steuer", "anlage", "special")
        ) else 8
        if _is_within_retention_period(rdt or cdt, retention_years=ret_years):
            basis = (
                "§ 147 Abs. 1 Nr. 1 AO (10J Sonderfrist)"
                if ret_years == 10
                else "§ 147 Abs. 3 AO / BEG IV (8J Buchungsbelege)"
            )
            ctx.add_legal_hold("receipts", rid, ret_years, basis)
            continue
        ctx.results["affected"]["receipts"] += 1
        if not ctx.dry_run:
            ctx.capture(conn, "receipts", "id", rid, ["sender", "merchant", "details_json"])
            cur.execute(
                "UPDATE receipts SET sender = ?, merchant = ?, details_json = ? WHERE id = ?",
                (ctx.redact(snd), ctx.redact(mrc), ctx.redact(det), rid),
            )


def _erase_memory_esign(ctx: _ErasureContext, conn: Any, cur: Any) -> None:
    columns = ["title", "signer_email", "signer_name"]
    rows = _fetch_matching_rows(
        cur, "esign_contracts", "id", columns, columns, ctx.like_pat, ctx.term_pat
    )
    if rows is None:
        return
    ctx.results["affected"]["esign_contracts"] = len(rows)
    if ctx.dry_run or not rows:
        return
    for eid, etitle, eemail, ename in rows:
        ctx.capture(conn, "esign_contracts", "id", eid, columns)
        cur.execute(
            "UPDATE esign_contracts SET title = ?, signer_email = ?, signer_name = ? WHERE id = ?",
            (ctx.redact(etitle), ctx.redact(eemail), ctx.redact(ename), eid),
        )


def _erase_memory_invoices(ctx: _ErasureContext, conn: Any, cur: Any) -> None:
    match_cols = ["customer_name", "customer_email", "recipient_address"]
    select_cols = match_cols + ["invoice_date", "status"]
    rows = _fetch_matching_rows(
        cur, "invoices", "id", match_cols, select_cols, ctx.like_pat, ctx.term_pat
    )
    if rows is None:
        return
    for iid, cname, cmail, raddr, idate, istat in rows:
        if _is_within_retention_period(idate, retention_years=8):
            ctx.add_legal_hold(
                "invoices", iid, 8,
                "§ 147 Abs. 3 AO / § 257 Abs. 4 HGB / BEG IV (8 Jahre)",
            )
            continue
        ctx.results["affected"]["invoices"] += 1
        if not ctx.dry_run:
            ctx.capture(
                conn, "invoices", "id", iid,
                ["customer_name", "customer_email", "recipient_address"],
            )
            cur.execute(
                "UPDATE invoices SET customer_name = ?, customer_email = ?, recipient_address = ? WHERE id = ?",
                (ctx.redact(cname), ctx.redact(cmail), ctx.redact(raddr), iid),
            )


def _erase_memory(ctx: _ErasureContext) -> None:
    db_path = ctx.engine.memory_db
    if not os.path.exists(db_path):
        return
    try:
        with ctx.open_store(db_path, readonly=ctx.dry_run) as conn:
            cur = conn.cursor()
            _erase_memory_simple_tables(ctx, conn, cur)
            _erase_memory_receipts(ctx, conn, cur)
            _erase_memory_esign(ctx, conn, cur)
            _erase_memory_invoices(ctx, conn, cur)
            if not ctx.dry_run:
                conn.commit()
    except Exception as e:
        print(f"[GDPR] Fehler bei Memory-Löschung: {e}", file=sys.stderr)
        ctx.errors.append(f"Memory: {e}")


def _record_protected_entity(
    reasons: Dict[str, Tuple[int, str]], row_map: Dict[str, Any]
) -> None:
    if row_map.get("status") == "cancelled" and not row_map.get("booked_at"):
        return
    doc_type_val = str(row_map.get("doc_type") or "")
    tax_reg_val = str(row_map.get("tax_regime") or "")
    ret_years = 10 if (
        doc_type_val in ("annual_statement", "tax_special", "balance_sheet", "inventory")
        or tax_reg_val == "tax_special_10y"
    ) else 8
    ref_date = row_map.get("issue_date") or row_map.get("booked_at")
    if not _is_within_retention_period(ref_date, retention_years=ret_years):
        return
    ent_key = str(row_map["entity_id"])
    prev_yr = reasons.get(ent_key, (0, ""))[0]
    if ret_years >= prev_yr:
        basis = (
            "§ 147 Abs. 1 Nr. 1 AO (10 Jahre Sonderfrist)"
            if ret_years == 10
            else "§ 147 Abs. 3 AO / § 257 Abs. 4 HGB / BEG IV (8 Jahre)"
        )
        reasons[ent_key] = (ret_years, basis)


def _collect_protected_entity_reasons(cur: Any) -> Dict[str, Tuple[int, str]]:
    reasons: Dict[str, Tuple[int, str]] = {}
    if not _table_exists(cur, "erp_documents"):
        return reasons
    cur.execute("PRAGMA table_info(erp_documents)")
    erp_cols = {r[1] for r in cur.fetchall()}
    sel_fields = ["entity_id", "status"]
    for opt_col in ("issue_date", "booked_at", "doc_type", "tax_regime"):
        if opt_col in erp_cols:
            sel_fields.append(opt_col)
    rows = cur.execute(
        f"SELECT {', '.join(sel_fields)} FROM erp_documents "
        "WHERE status IN ('booked', 'paid', 'cancelled') AND entity_id IS NOT NULL"
    ).fetchall()
    for erp_row in rows:
        row_map = dict(zip(sel_fields, erp_row))
        _record_protected_entity(reasons, row_map)
    return reasons


def _tenant_table_plan(
    cur: Any, tbl: str, cols: List[str]
) -> Optional[Tuple[str, List[str], List[str], set]]:
    if not _table_exists(cur, tbl):
        return None
    cur.execute(f"PRAGMA table_info({tbl})")
    avail = {r[1] for r in cur.fetchall()}
    use_cols = [c for c in cols if c in avail]
    # email_drafts nutzt draft_id statt id — sonst bleibt genau diese Tabelle
    # unter FULL_TENANT_ISOLATION ungeschwaerzt.
    id_col = "id" if "id" in avail else ("draft_id" if "draft_id" in avail else None)
    if not use_cols or not id_col:
        return None
    extra_cols = [
        c for c in ("booking_date", "value_date")
        if c in avail and c not in use_cols
    ]
    return id_col, use_cols, extra_cols, avail


def _apply_tenant_row(
    ctx: _ErasureContext,
    conn: Any,
    cur: Any,
    tbl: str,
    id_col: str,
    use_cols: List[str],
    extra_cols: List[str],
    avail: set,
    protected_entity_reasons: Dict[str, Tuple[int, str]],
    row: Tuple[Any, ...],
) -> None:
    if not any(_matches_subject(row[idx + 1], ctx.term_pat) for idx in range(len(use_cols))):
        return
    rid = str(row[0])
    if tbl == "crm_entities" and rid in protected_entity_reasons:
        ret_years, basis = protected_entity_reasons[rid]
        ctx.add_legal_hold(tbl, rid, ret_years, basis)
        if not ctx.dry_run and "notes" in avail:
            ctx.capture(conn, tbl, id_col, rid, ["notes"])
            cur.execute(
                "UPDATE crm_entities SET notes = ? WHERE id = ?",
                (f"[DSGVO Art. 18 Sperre: Aufbewahrungspflicht gem. {basis}]", rid),
            )
        return
    if tbl in ("erp_bank_transactions", "bank_transactions"):
        bdate = row[1 + len(use_cols)] if extra_cols else None
        if _is_within_retention_period(bdate, retention_years=8):
            ctx.add_legal_hold(
                tbl, rid, 8,
                "§ 147 Abs. 3 AO / § 257 Abs. 4 HGB / BEG IV (8 Jahre)",
            )
            return
    ctx.results["affected"]["tenant_records"] += 1
    if not ctx.dry_run:
        ctx.capture(conn, tbl, id_col, rid, use_cols)
        set_sql = ", ".join(f"{c} = ?" for c in use_cols)
        upd_sql = f"UPDATE {tbl} SET {set_sql} WHERE {id_col} = ?"
        vals = [ctx.redact(row[idx + 1]) for idx in range(len(use_cols))]
        cur.execute(upd_sql, vals + [rid])


def _erase_tenant_tables(
    ctx: _ErasureContext,
    conn: Any,
    cur: Any,
    protected_entity_reasons: Dict[str, Tuple[int, str]],
) -> None:
    for tbl, cols in _TENANT_TARGETS.items():
        plan = _tenant_table_plan(cur, tbl, cols)
        if plan is None:
            continue
        id_col, use_cols, extra_cols, avail = plan
        where_sql = " OR ".join(f"{c} LIKE ?" for c in use_cols)
        sel_sql = (
            f"SELECT {id_col}, {', '.join(use_cols + extra_cols)} "
            f"FROM {tbl} WHERE {where_sql}"
        )
        rows = cur.execute(sel_sql, [ctx.like_pat] * len(use_cols)).fetchall()
        for row in rows:
            _apply_tenant_row(
                ctx, conn, cur, tbl, id_col, use_cols, extra_cols, avail,
                protected_entity_reasons, row,
            )


def _wal_checkpoint(ctx: _ErasureContext, conn: Any, tdb: str) -> None:
    # D03/M3: -wal/-shm-Sidecars sind keine SQL-Ziele. Ein TRUNCATE-Checkpoint
    # schreibt die (geschwaerzten) Seiten zurueck in die DB und leert das WAL,
    # damit keine unmaskierte PII im Sidecar zurueckbleibt.
    try:
        mode = conn.execute("PRAGMA journal_mode;").fetchone()[0]
        if str(mode).lower() == "wal":
            conn.execute("PRAGMA wal_checkpoint(TRUNCATE);")
    except sqlite3.Error as exc:
        ctx.errors.append(f"WAL-Checkpoint({os.path.basename(tdb)}): {exc}")


def _erase_one_tenant_db(ctx: _ErasureContext, tdb: str) -> None:
    try:
        with ctx.open_store(tdb, readonly=ctx.dry_run) as conn:
            cur = conn.cursor()
            protected_entity_reasons = _collect_protected_entity_reasons(cur)
            _erase_tenant_tables(ctx, conn, cur, protected_entity_reasons)
            if not ctx.dry_run:
                conn.commit()
                _wal_checkpoint(ctx, conn, tdb)
    except Exception as e:
        print(f"[GDPR] Fehler bei Tenant-DB {os.path.basename(tdb)}: {e}", file=sys.stderr)
        ctx.errors.append(f"Tenant({os.path.basename(tdb)}): {e}")


def _erase_tenant_erp(ctx: _ErasureContext) -> None:
    # 3b. Multi-Tenant-DBs (ERP, Contracts, Deals, CRM crm.db, Banktransaktionen)
    # mit BEG IV / § 147 AO Sperrpruefung; gleiche Root-Aufloesung wie Art.15.
    tenant_db_files = _tenant_db_files(ctx.scope_tid)
    ctx.tenant_db_files = tenant_db_files
    ctx.results["tenant_db_files_scanned"] = len(tenant_db_files)
    ctx.results["tenant_roots"] = _tenant_roots()
    ctx.errors.extend(_tenant_resolution_errors())
    mask_targets = [
        p for p in tenant_db_files
        if _db_copy_kind(os.path.basename(p)) == "db"
    ]
    # W1-B: die lossless Session-DAG liegt in memory.db/lcm_sessions.db —
    # sowohl pro Tenant als auch in der zentralen (konsolidierten) memory.db.
    ctx.dag_db_files = [
        p for p in mask_targets
        if os.path.basename(p) in ("memory.db", "lcm_sessions.db")
    ]
    if (
        os.path.isfile(ctx.engine.memory_db)
        and ctx.engine.memory_db not in ctx.dag_db_files
    ):
        ctx.dag_db_files.append(ctx.engine.memory_db)
    # D03/HIGH: PocketBase-Bestand unabhaengig vom POCKETBASE_ENABLED-Flag
    # in Art.15/17 einbeziehen (die DBs liegen physisch im Repo und werden
    # auch gesichert — "deaktiviert" darf nicht "unloeschbar" bedeuten).
    mask_targets += _pocketbase_db_files()
    for tdb in mask_targets:
        _erase_one_tenant_db(ctx, tdb)


def _lossless_tenant_id(dag_db: str) -> Optional[str]:
    base = os.path.basename(dag_db)
    parent = os.path.basename(os.path.dirname(dag_db))
    if base in ("memory.db", "lcm_sessions.db") and parent != "data":
        return parent
    return None


def _snapshot_lossless_dag(ctx: _ErasureContext, dag_db: str) -> None:
    if ctx.dry_run or not os.path.isfile(dag_db):
        return
    # D05/MED: die externe DAG schreibt in einer eigenen Connection.
    # Vorabbilder werden hier festgehalten, damit ein spaeterer Storefehler
    # auch diese Aenderungen kompensieren kann.
    snap = ctx.open_store(dag_db, readonly=False)
    for table, cols in (
        ("lcm_turns", ["content"]),
        ("lcm_summaries", ["summary_text", "integrity_hmac"]),
    ):
        exists = snap.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name=?",
            (table,),
        ).fetchone()
        if not exists:
            continue
        for row in snap.execute(
            f"SELECT id, {', '.join(_sql_quote(c) for c in cols)} "
            f"FROM {_sql_quote(table)} WHERE "
            f"{' OR '.join(_sql_quote(c) + ' LIKE ?' for c in cols)}",
            [ctx.like_pat] * len(cols),
        ).fetchall():
            ctx.undo.record_sql(snap, table, "id", row[0], dict(zip(cols, row[1:])))


def _erase_lossless_dag(ctx: _ErasureContext) -> None:
    # 3b-2. W1-B: tenant-scoped lossless Session-DAG (Turns + neu signierte
    # Summaries). Ohne diesen Aufruf bleiben personenbezogene Turns/Summaries
    # geschuetzt, obwohl Art.17 eine Quittung ausstellt.
    ctx.results["lossless_dag"] = {}
    for dag_db in ctx.dag_db_files:
        try:
            from backend.lossless_session_dag import (
                anonymize_subject_in_lossless_history,
            )
            tenant_id = _lossless_tenant_id(dag_db)
            _snapshot_lossless_dag(ctx, dag_db)
            dag_res = anonymize_subject_in_lossless_history(
                ctx.term, tenant_id=tenant_id, dry_run=ctx.dry_run, db_path=dag_db
            )
            key = tenant_id or "central"
            ctx.results["lossless_dag"][key] = dag_res
            ctx.results["affected"]["lossless_turns"] += int(dag_res.get("turns", 0))
            ctx.results["affected"]["lossless_summaries"] += int(dag_res.get("summaries", 0))
        except Exception as e:
            print(f"[GDPR] Fehler bei Lossless-DAG {dag_db}: {e}", file=sys.stderr)
            ctx.errors.append(f"LosslessDAG({os.path.basename(dag_db)}): {e}")


_OBSIDIAN_TARGET_SUBDIRS = {
    "00_HR_Agenten", "Bewerbung", "Bewerbungen", "01_PROJEKTE", "Kontakte",
}
_OBSIDIAN_IGNORED_DIRS = {
    "node_modules", ".git", "AgenticOS-2026", "__pycache__", ".venv",
    ".pytest_cache", "attachments", "Archiv", "02_Wissensbibliothek",
}


def _redact_obsidian_file(ctx: _ErasureContext, fpath: str, filename: str) -> None:
    try:
        with open(fpath, "r", encoding="utf-8", errors="ignore") as fh:
            content = fh.read()
        if _matches_subject(content, ctx.term_pat):
            ctx.results["affected"]["obsidian_notes"] += 1
            if not ctx.dry_run:
                expected_hash = hashlib.sha256(content.encode("utf-8")).hexdigest()
                ctx.undo.record_text(fpath, content)
                _atomic_vault_write(
                    fpath,
                    ctx.redact(content),
                    expected_hash=expected_hash,
                )
    except Exception as e_obs:
        ctx.errors.append(f"Obsidian({filename}): {e_obs}")


def _scan_obsidian_vault(ctx: _ErasureContext) -> None:
    opened = 0
    vault_dir = ctx.engine.obsidian_dir
    for root, dirs, files in os.walk(vault_dir):
        dirs[:] = [
            d for d in dirs
            if not d.startswith(".") and d not in _OBSIDIAN_IGNORED_DIRS
        ]
        rel = os.path.relpath(root, vault_dir)
        top = rel.split(os.sep)[0]
        is_relevant_dir = (rel == ".") or (top in _OBSIDIAN_TARGET_SUBDIRS)
        if not is_relevant_dir:
            continue
        for f in files:
            if f.endswith(".md") and opened < 250:
                opened += 1
                _redact_obsidian_file(ctx, os.path.join(root, f), f)


def _erase_obsidian_notes(ctx: _ErasureContext) -> None:
    # 3c. Obsidian Vault Notizen bereinigen
    # N03-F02: Art.17 darf NIE ueber die Vault-Root laufen. Die SSOT ist
    # backend.tenant_context.resolve_vault_dir(scope_tid) — nur das
    # Mandanten-Segment wird durchsucht. Die alte Root-Wurzel diente hier
    # als `root`, damit Env/Container-Pfade erhalten bleiben.
    from backend.tenant_context import resolve_vault_dir
    original_obsidian_dir = ctx.engine.obsidian_dir
    try:
        ctx.engine.obsidian_dir = resolve_vault_dir(
            ctx.scope_tid, root=original_obsidian_dir
        )
        if os.path.exists(ctx.engine.obsidian_dir):
            try:
                _scan_obsidian_vault(ctx)
            except Exception as e:
                ctx.errors.append(f"Obsidian: {e}")
    finally:
        ctx.engine.obsidian_dir = original_obsidian_dir


def _fail_erasure(ctx: _ErasureContext) -> None:
    rollback_failures = ctx.undo.rollback()
    if rollback_failures:
        ctx.errors.extend("Rollback: " + f for f in rollback_failures)
    ctx.undo.close()
    ctx.results["errors"] = ctx.errors
    ctx.results["status"] = "failed"
    ctx.results["receipt"] = None
    raise RuntimeError(
        f"DSGVO Art. 17 Löschung unvollständig, Fehler in Stores: {', '.join(ctx.errors)}"
    )


def _assert_erasure_hits(ctx: _ErasureContext, total: int) -> None:
    # D03/HIGH (F012): keine Erfolgs-Quittung ohne Treffer, wenn Mandanten-
    # DBs bekannt sind. Ein 0-Treffer-Lauf bei vorhandenen Tenant-DBs bedeutet
    # praktisch immer eine falsche Root-Auflösung (z. B. ignoriertes
    # ARCHON_DATA_DIR) — genau der Fall, der vorher still als Erfolg galt.
    if total == 0 and ctx.results.get("tenant_db_files_scanned", 0) > 0:
        ctx.undo.close()
        ctx.results["status"] = "failed"
        ctx.results["receipt"] = None
        raise RuntimeError(
            "DSGVO Art. 17: 0 Treffer bei "
            f"{ctx.results['tenant_db_files_scanned']} bekannten Tenant-DBs unter "
            f"{ctx.results.get('tenant_roots')} — keine Löschquittung ausgestellt "
            "(Tenant-Root/Resolver prüfen)."
        )


def _finalize_erasure_receipt(engine: Any, ctx: _ErasureContext, total: int) -> None:
    # 4. Audit-Log Quittung erstellen — erst nachdem ALLE Stores erfolgreich
    # sind. Bis dahin bleibt die kompensierende Liste aktiv.
    if not ctx.dry_run:
        receipt = engine._write_audit_receipt(
            ctx.term,
            total,
            ctx.results["affected"],
            ctx.results["mode"],
            ctx.scope_tid,
            retained_chains=ctx.results["retained_chains"],
        )
        ctx.undo.commit()
        ctx.undo.close()
        ctx.results["receipt"] = receipt

        # NotificationHub informieren
        try:
            from backend.notification_hub import get_notification_hub
            get_notification_hub().dispatch_notification(
                title="DSGVO-Löschung ausgeführt",
                message=f"Art. 17 DSGVO Löschung/Anonymisierung für Hash '{receipt['identifier_hash'][:12]}...': {total} Datensätze bereinigt. Quittung: {receipt['receipt_id']}",
                severity="WARNING",
                category="gdpr_compliance"
            )
        except Exception as _exc:
            _archon_exc_logger.debug("[gdpr_compliance_engine] Ignorierte Ausnahme (Z.857): %s", _exc)
    else:
        ctx.undo.close()
        ctx.results["receipt"] = {
            "receipt_id": "DRY-RUN-PREVIEW",
            "action": "dry_run_simulation",
            "identifier_hash": hashlib.sha256(ctx.term.encode("utf-8")).hexdigest(),
            "records_affected": total,
            "retained_chains": ctx.results["retained_chains"],
            "receipt_hash": "SIMULATION_NO_CHANGES_COMMITTED"
        }


_ERASURE_STORES: Tuple[ErasureStore, ...] = (
    ErasureStore("kanban", _erase_kanban),
    ErasureStore("chat", _erase_chat),
    ErasureStore("memory", _erase_memory),
    ErasureStore("tenant_erp", _erase_tenant_erp),
    ErasureStore("lossless_dag", _erase_lossless_dag),
    ErasureStore("obsidian", _erase_obsidian_notes),
)


class GDPRComplianceEngine:
    """Steuert Datenauskunft und Datenlöschung über alle Speicherschichten."""

    def __init__(self):
        self.memory_db = _resolve_db("agentic_memory.db")
        self.kanban_db = _resolve_db("kanban.db")
        self.state_db = _resolve_db("state.db")
        self.obsidian_dir = _resolve_obsidian_dir()
        self._init_audit_table()

    def _get_conn(self, db_path: str, readonly: bool = False) -> sqlite3.Connection:
        # D03/HIGH: FK-Integritaet und busy_timeout-SSOT auf JEDER Verbindung.
        # Bewusst KEIN journal_mode-Write-PRAGMA: PocketBase besitzt die WAL
        # seiner DBs; Art.17 darf dort nur die Zeilen aendern.
        from backend.db_paths import DB_BUSY_TIMEOUT_MS
        timeout = DB_BUSY_TIMEOUT_MS / 1000.0
        if readonly and os.path.exists(db_path):
            uri = f"file:{db_path}?mode=ro"
            conn = sqlite3.connect(uri, uri=True, timeout=timeout)
        else:
            conn = sqlite3.connect(db_path, timeout=timeout)
        conn.execute(f"PRAGMA busy_timeout={DB_BUSY_TIMEOUT_MS};")
        conn.execute("PRAGMA foreign_keys = ON;")
        return conn

    def _init_audit_table(self, db_path: Optional[str] = None):
        """Erstellt manipulationssichere Quittungs-Tabelle (optional pro Mandant)."""
        target = db_path or self.memory_db
        if os.path.exists(target):
            try:
                with sqlite3.connect(target, timeout=5.0, factory=_ArchonClosingConn) as conn:
                    conn.execute("""
                        CREATE TABLE IF NOT EXISTS gdpr_audit_log (
                            id INTEGER PRIMARY KEY AUTOINCREMENT,
                            receipt_id TEXT UNIQUE NOT NULL,
                            timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                            action TEXT NOT NULL,
                            identifier_hash TEXT NOT NULL,
                            records_affected INTEGER NOT NULL,
                            details_json TEXT,
                            prev_hash TEXT,
                            hash TEXT NOT NULL
                        )
                    """)
                    # H3 (Audit 23.11.2026): DSGVO-Löschquittungen sind
                    # revisionsrelevant -> append-only wie die Zentralkette.
                    conn.execute("""
                        CREATE TRIGGER IF NOT EXISTS gdpr_audit_no_update
                        BEFORE UPDATE ON gdpr_audit_log
                        BEGIN
                            SELECT RAISE(ABORT, 'gdpr_audit_log is append-only');
                        END
                    """)
                    conn.execute("""
                        CREATE TRIGGER IF NOT EXISTS gdpr_audit_no_delete
                        BEFORE DELETE ON gdpr_audit_log
                        BEGIN
                            SELECT RAISE(ABORT, 'gdpr_audit_log is append-only');
                        END
                    """)
                    conn.execute("""
                        CREATE TABLE IF NOT EXISTS gdpr_ropa_activities (
                            activity_id TEXT PRIMARY KEY,
                            name TEXT NOT NULL,
                            purpose TEXT NOT NULL,
                            legal_basis TEXT NOT NULL,
                            data_categories TEXT NOT NULL,
                            data_subjects TEXT NOT NULL,
                            recipient_categories TEXT NOT NULL,
                            third_country_transfers TEXT DEFAULT 'Keine',
                            retention_period TEXT NOT NULL,
                            technical_organizational_measures TEXT DEFAULT '',
                            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                        )
                    """)
                    cnt = conn.execute("SELECT COUNT(*) FROM gdpr_ropa_activities").fetchone()[0]
                    if cnt == 0:
                        for act in _DEFAULT_ROPA_ACTIVITIES:
                            conn.execute(
                                """
                                INSERT OR IGNORE INTO gdpr_ropa_activities (
                                    activity_id, name, purpose, legal_basis, data_categories,
                                    data_subjects, recipient_categories, third_country_transfers,
                                    retention_period, technical_organizational_measures
                                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                                """,
                                (
                                    act["activity_id"], act["name"], act["purpose"], act["legal_basis"],
                                    act["data_categories"], act["data_subjects"], act["recipient_categories"],
                                    act["third_country_transfers"], act["retention_period"],
                                    act["technical_organizational_measures"],
                                ),
                            )
                    conn.commit()
            except Exception as e:
                print(f"[GDPR] Audit-Tabellen-Initialisierung fehlgeschlagen: {e}", file=sys.stderr)

    @staticmethod
    def _build_art15_disclosures() -> Dict[str, Any]:
        """Pflichtangaben gemäß Art. 15 Abs. 1 & 2 DSGVO."""
        return {
            "purposes": [
                "Vertragsabwicklung, Angebotserstellung, Abrechnung und Zahlungsabgleich (Art. 6 Abs. 1 lit. b DSGVO)",
                "Erfüllung handels- und steuerrechtlicher Aufbewahrungspflichten (Art. 6 Abs. 1 lit. c DSGVO i.V.m. AO/HGB/UStG)",
                "IT-Sicherheit, Revisionssicherheit und Forderungsmanagement (Art. 6 Abs. 1 lit. f DSGVO)",
                "Kommunikation und KI-gestützte Assistenz auf Basis von Vertrag oder Einwilligung (Art. 6 Abs. 1 lit. a/b DSGVO)",
            ],
            "data_categories": [
                "Stammdaten & Kontaktdaten (Name, Anschrift, E-Mail, Telefon, USt-IdNr.)",
                "Vertrags-, Rechnungs- und Zahlungsdaten (inkl. IBAN, Belegpositionen, Signaturstatus)",
                "Kommunikations-, Aufgaben- und Protokolldaten (Chat, E-Mail-Entwürfe, Kanban, Notizen)",
            ],
            "recipient_categories": [
                "Interne Fachabteilungen (Vertrieb, Buchhaltung, Recht, Support)",
                "Steuerberatung sowie Finanz- und Aufsichtsbehörden im Rahmen gesetzlicher Vorlagepflichten (z. B. GoBD Z3)",
                "Auftragsverarbeiter / Zahlungs- und Versanddienstleister (z. B. SMTP-Provider, lokal betriebenes DocuSeal)",
            ],
            "retention_periods": {
                "accounting_records_beg_iv": "8 Jahre ab Schluss des Kalenderjahres für Buchungsbelege, Rechnungen und Zahlungsdaten (BEG IV seit 01.01.2025, § 147 Abs. 3 AO, § 257 Abs. 4 HGB)",
                "tax_special_and_statements": "10 Jahre ab Jahresschluss für Jahresabschlüsse, Bilanzen, Inventare und steuerliche Sonderfristen (§ 147 Abs. 1 Nr. 1 AO)",
                "commercial_correspondence_and_contracts": "6 Jahre ab Jahresschluss für Handelsbriefe und Vertragsunterlagen (§ 257 Abs. 1 Nr. 2 HGB)",
                "operational_chat_and_tasks": "Löschung bzw. Anonymisierung nach Zweckerfüllung, Widerruf oder Art. 17 DSGVO-Antrag",
            },
            "data_subject_rights": (
                "Recht auf Berichtigung (Art. 16 DSGVO), Löschung (Art. 17 DSGVO), Einschränkung der Verarbeitung "
                "(Art. 18 DSGVO), Datenübertragbarkeit (Art. 20 DSGVO), Widerspruch (Art. 21 DSGVO) sowie "
                "Widerruf erteilter Einwilligungen (Art. 7 Abs. 3 DSGVO)."
            ),
            "supervisory_authority_complaint": (
                "Sie haben gemäß Art. 77 DSGVO das Recht, sich bei einer Datenschutz-Aufsichtsbehörde über die "
                "Verarbeitung Ihrer personenbezogenen Daten zu beschweren."
            ),
            "automated_decision_making": (
                "Hinweis gemäß Art. 15 Abs. 1 lit. h i.V.m. Art. 22 DSGVO: Es findet keine ausschließlich "
                "automatisierte Entscheidungsfindung einschließlich Profiling mit rechtlicher Wirkung statt; "
                "kritische Vorgänge (z. B. Mahnwesen, E-Mail-Versand, Vertragsfreigaben) unterliegen einer "
                "menschlichen Prüfung (Human-in-the-Loop)."
            ),
            "data_source": "Direkterhebung bei der betroffenen Person, Vertrags-/Rechnungsverkehr sowie interne Projektkommunikation (Art. 15 Abs. 1 lit. g DSGVO).",
        }

    def export_subject_data(
        self,
        identifier: str,
        max_messages: Optional[int] = None,
        tenant_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Art. 15 DSGVO: Auszug im aktiven (oder explizit uebergebenen) Mandanten.

        B1: ohne ``tenant_id`` kommt der Wert aus dem Ingress-Kontext. Ein
        Body-Wert ist nicht zulaessig; der Router uebergibt ausschliesslich
        den kontextuellen Mandanten.
        """
        scope_tid = _scope_tenant_id(tenant_id)
        term = identifier.strip()
        if not term or len(term) < 3:
            raise ValueError("Suchbegriff muss mindestens 3 Zeichen lang sein.")
        term_pat = _compile_subject_regex(term)

        now_iso = datetime.datetime.now().isoformat()
        export: Dict[str, Any] = {
            "requested_identifier": term,
            "tenant_id": scope_tid,
            "export_timestamp": now_iso,
            "legal_basis": "Art. 15 DSGVO (Auskunftsrecht)",
            "mandatory_art15_disclosures": self._build_art15_disclosures(),
            "is_truncated": False,
            "sources": {
                "kanban_tasks": [],
                "chat_messages": [],
                "memory_learnings": [],
                "feedback_and_evals": [],
                "crm_contacts": [],
                "tenant_records": [],
                "receipts": [],
                "esign_contracts": [],
                "invoices": [],
                "obsidian_notes": [],
            },
            "total_records_found": 0,
        }

        # 1. Kanban Tasks (kanban.db)
        if os.path.exists(self.kanban_db):
            try:
                with self._get_conn(self.kanban_db, readonly=True) as conn:
                    conn.row_factory = sqlite3.Row
                    cur = conn.cursor()
                    cur.execute("""
                        SELECT id, title, body, assignee, status, created_at, result
                        FROM tasks
                        WHERE title LIKE ? OR body LIKE ? OR result LIKE ?
                    """, (f"%{term}%", f"%{term}%", f"%{term}%"))
                    for r in cur.fetchall():
                        d = dict(r)
                        if any(_matches_subject(d.get(k), term_pat) for k in ("title", "body", "result")):
                            export["sources"]["kanban_tasks"].append(d)
            except Exception as e:
                export["sources"]["kanban_tasks_error"] = str(e)

        # 2. Chat-Nachrichten (state.db) — standardmäßig paginierter Voll-Export (Art. 15 DSGVO)
        if os.path.exists(self.state_db):
            try:
                with self._get_conn(self.state_db, readonly=True) as conn:
                    conn.row_factory = sqlite3.Row
                    cur = conn.cursor()
                    matched_msgs: List[Dict[str, Any]] = []
                    page_size = 500
                    offset = 0
                    while True:
                        cur.execute("""
                            SELECT id, session_id, role, content, timestamp
                            FROM messages
                            WHERE content LIKE ?
                            ORDER BY id ASC
                            LIMIT ? OFFSET ?
                        """, (f"%{term}%", page_size, offset))
                        chunk = [dict(r) for r in cur.fetchall()]
                        if not chunk:
                            break
                        for row_d in chunk:
                            if _matches_subject(row_d.get("content"), term_pat):
                                matched_msgs.append(row_d)
                        if len(chunk) < page_size:
                            break
                        offset += page_size
                    total_count = len(matched_msgs)
                    if max_messages is not None and max_messages > 0:
                        msgs = matched_msgs[: int(max_messages)]
                        truncated = total_count > len(msgs)
                    else:
                        msgs = matched_msgs
                        truncated = False
                    export["sources"]["chat_messages"] = msgs
                    export["sources"]["chat_messages_truncated"] = truncated
                    export["sources"]["chat_messages_total_count"] = total_count
                    if truncated:
                        export["is_truncated"] = True
            except Exception as e:
                export["sources"]["chat_messages_error"] = str(e)

        # 3. Langzeitgedächtnis, Beleg-Scanner, E-Signatur & Mahnwesen (agentic_memory.db)
        if os.path.exists(self.memory_db):
            try:
                with self._get_conn(self.memory_db, readonly=True) as conn:
                    conn.row_factory = sqlite3.Row
                    cur = conn.cursor()
                    cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='learnings'")
                    if cur.fetchone():
                        cur.execute("SELECT * FROM learnings WHERE summary LIKE ?", (f"%{term}%",))
                        for r in cur.fetchall():
                            d = dict(r)
                            if _matches_subject(d.get("summary"), term_pat):
                                export["sources"]["memory_learnings"].append(d)

                    cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='human_feedback'")
                    if cur.fetchone():
                        cur.execute("SELECT * FROM human_feedback WHERE comment LIKE ? OR corrected_text LIKE ? OR task_prompt LIKE ?", (f"%{term}%", f"%{term}%", f"%{term}%"))
                        for r in cur.fetchall():
                            d = dict(r)
                            if any(_matches_subject(d.get(k), term_pat) for k in ("comment", "corrected_text", "task_prompt")):
                                export["sources"]["feedback_and_evals"].append(d)

                    cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='receipts'")
                    if cur.fetchone():
                        cur.execute("SELECT * FROM receipts WHERE sender LIKE ? OR merchant LIKE ? OR details_json LIKE ?", (f"%{term}%", f"%{term}%", f"%{term}%"))
                        for r in cur.fetchall():
                            d = dict(r)
                            if any(_matches_subject(d.get(k), term_pat) for k in ("sender", "merchant", "details_json")):
                                export["sources"]["receipts"].append(d)

                    cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='esign_contracts'")
                    if cur.fetchone():
                        cur.execute("SELECT * FROM esign_contracts WHERE signer_email LIKE ? OR signer_name LIKE ? OR title LIKE ?", (f"%{term}%", f"%{term}%", f"%{term}%"))
                        for r in cur.fetchall():
                            d = dict(r)
                            if any(_matches_subject(d.get(k), term_pat) for k in ("signer_email", "signer_name", "title")):
                                export["sources"]["esign_contracts"].append(d)

                    cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='invoices'")
                    if cur.fetchone():
                        cur.execute("SELECT * FROM invoices WHERE customer_name LIKE ? OR customer_email LIKE ? OR recipient_address LIKE ?", (f"%{term}%", f"%{term}%", f"%{term}%"))
                        for r in cur.fetchall():
                            d = dict(r)
                            if any(_matches_subject(d.get(k), term_pat) for k in ("customer_name", "customer_email", "recipient_address")):
                                export["sources"]["invoices"].append(d)
            except Exception as e:
                export["sources"]["memory_error"] = str(e)

        # 3b. Multi-Tenant-DBs (ERP, Contracts, Deals, CRM crm.db, Banktransaktionen)
        # D03/HIGH: APP_DATA_DIR (ARCHON_DATA_DIR) ist kanonisch, Workspace-Legacy
        # bleibt ergaenzend erhalten — kein stilles Leer-Globbing mehr.
        tenant_db_files = _tenant_db_files(scope_tid)
        export["sources"]["tenant_roots"] = _tenant_roots()
        export["sources"]["tenant_dbs_scanned"] = len(tenant_db_files)
        resolution_errors = _tenant_resolution_errors()
        if resolution_errors:
            export["sources"]["tenant_resolver_errors"] = resolution_errors
        # D03/HIGH: PocketBase-Bestand unabhaengig vom POCKETBASE_ENABLED-Flag
        # in Art.15/17 einbeziehen (die DBs liegen physisch im Repo und werden
        # auch gesichert — "deaktiviert" darf nicht "unloeschbar" bedeuten).
        # D03/M3: SQL-Ziele aus der gemeinsamen SSOT-Liste; -wal/-shm sind
        # keine DBs und werden ueber ihre Basis-DB (WAL-Checkpoint) behandelt.
        mask_targets = [
            p for p in tenant_db_files
            if _db_copy_kind(os.path.basename(p)) == "db"
        ] + _pocketbase_db_files()
        like_pat = f"%{term}%"
        for tdb in mask_targets:
            tenant_name = os.path.basename(os.path.dirname(tdb))
            db_name = os.path.basename(tdb)
            try:
                with self._get_conn(tdb, readonly=True) as conn:
                    conn.row_factory = sqlite3.Row
                    cur = conn.cursor()
                    for tbl, cols in _TENANT_TARGETS.items():
                        cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name=?", (tbl,))
                        if not cur.fetchone():
                            continue
                        cur.execute(f"PRAGMA table_info({tbl})")
                        avail = {r[1] for r in cur.fetchall()}
                        use_cols = [c for c in cols if c in avail]
                        if not use_cols:
                            continue
                        where_sql = " OR ".join(f"{c} LIKE ?" for c in use_cols)
                        sel_cols = (["id"] if "id" in avail else []) + use_cols
                        sel_sql = f"SELECT {', '.join(sel_cols)} FROM {tbl} WHERE {where_sql}"
                        for row in cur.execute(sel_sql, [like_pat] * len(use_cols)).fetchall():
                            d = dict(row)
                            if any(_matches_subject(d.get(c), term_pat) for c in use_cols):
                                d["_tenant"] = tenant_name
                                d["_db"] = db_name
                                d["_table"] = tbl
                                export["sources"]["tenant_records"].append(d)
            except Exception as e:
                export["sources"][f"tenant_error_{tenant_name}_{db_name}"] = str(e)

        # 4. PocketBase CRM Kontakte (nur aktiv, wenn explizit POCKETBASE_ENABLED=true)
        if os.getenv("POCKETBASE_ENABLED", "false").strip().lower() in ("1", "true", "yes"):
            pb_urls = [os.getenv("POCKETBASE_URL", "http://pocketbase:8090"), "http://127.0.0.1:8090"]
            for pb in pb_urls:
                try:
                    filter_q = urllib.parse.quote(f'name ~ "{term}" || email ~ "{term}" || firma ~ "{term}"')
                    url = f"{pb.rstrip('/')}/api/collections/kontakte/records?filter={filter_q}"
                    pb_headers = _pocketbase_trace_headers({"User-Agent": "ArchonGDPR/1.0"})
                    req = urllib.request.Request(url, headers=pb_headers)
                    with urllib.request.urlopen(req, timeout=1.0) as resp:
                        if resp.status == 200:
                            export["trace_context"] = {
                                "trace_id": pb_headers.get("X-Trace-Id", ""),
                                "span_id": pb_headers.get("traceparent", "")[36:52],
                            }
                            data = json.loads(resp.read().decode("utf-8"))
                            items = [
                                it for it in data.get("items", [])
                                if any(_matches_subject(it.get(k), term_pat) for k in ("name", "email", "firma"))
                            ]
                            export["sources"]["crm_contacts"] = items
                            break
                except Exception:
                    continue

        # 5. Obsidian Vault Notizen
        if os.path.exists(self.obsidian_dir):
            try:
                target_subdirs = {"00_HR_Agenten", "Bewerbung", "Bewerbungen", "01_PROJEKTE", "Kontakte"}
                opened = 0
                for root, dirs, files in os.walk(self.obsidian_dir):
                    dirs[:] = [d for d in dirs if not d.startswith(".") and d not in (
                        "node_modules", ".git", "AgenticOS-2026", "__pycache__", ".venv", ".pytest_cache", "attachments", "Archiv", "02_Wissensbibliothek"
                    )]
                    rel = os.path.relpath(root, self.obsidian_dir)
                    top = rel.split(os.sep)[0]
                    is_relevant_dir = (rel == ".") or (top in target_subdirs)

                    for f in files:
                        if f.endswith(".md"):
                            fpath = os.path.join(root, f)
                            if _matches_subject(f, term_pat):
                                export["sources"]["obsidian_notes"].append({
                                    "file": f,
                                    "path": fpath,
                                    "size_bytes": os.path.getsize(fpath),
                                    "match_type": "filename"
                                })
                                continue

                            if is_relevant_dir and opened < 150:
                                opened += 1
                                try:
                                    with open(fpath, "r", encoding="utf-8", errors="ignore") as fh:
                                        if _matches_subject(fh.read(), term_pat):
                                            export["sources"]["obsidian_notes"].append({
                                                "file": f,
                                                "path": fpath,
                                                "size_bytes": os.path.getsize(fpath),
                                                "match_type": "content"
                                            })
                                except Exception as _exc:
                                    _archon_exc_logger.debug("[gdpr_compliance_engine] Ignorierte Ausnahme (Z.510): %s", _exc)
            except Exception as e:
                export["sources"]["obsidian_error"] = str(e)

        total = sum(len(v) for k, v in export["sources"].items() if isinstance(v, list))
        # R-33: Gesamtanzahl beruecksichtigt ungedeckelte Zaehler
        if export.get("is_truncated") and "chat_messages_total_count" in export["sources"]:
            total = total - len(export["sources"]["chat_messages"]) + export["sources"]["chat_messages_total_count"]
        export["total_records_found"] = total
        return export

    def erase_subject_data(
        self,
        identifier: str,
        dry_run: bool = False,
        anonymize: bool = True,
        tenant_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Art. 17 DSGVO: Löscht/anonymisiert Daten im aktiven Mandanten.

        B1/BLOCKER: ``tenant_id`` ist NUR fuer den serverseitigen Kontext
        bestimmt; Router duerfen ausschliesslich den Ingress-Wert uebergeben.
        """
        scope_tid = _scope_tenant_id(tenant_id)
        term = identifier.strip()
        if not term or len(term) < 3:
            raise ValueError("Suchbegriff muss mindestens 3 Zeichen lang sein.")
        term_pat = _compile_subject_regex(term)

        replacement = "[ANONYMISIERT_DSGVO_ART17]" if anonymize else ""
        results = _build_erasure_results(term, scope_tid, dry_run, anonymize)
        # D05/MED: ein Fehler in einem spaeteren Store darf keine bereits
        # committete Teilloeschung hinterlassen.
        undo = _EraseUndoLog()
        ctx = _ErasureContext(
            self, term, term_pat, replacement, dry_run, scope_tid, results, undo
        )

        for store in _ERASURE_STORES:
            store.handler(ctx)

        if ctx.errors:
            _fail_erasure(ctx)

        total = sum(results["affected"].values())
        results["total_affected"] = total
        _assert_erasure_hits(ctx, total)
        _finalize_erasure_receipt(self, ctx, total)
        return results

    def list_processing_activities(self) -> List[Dict[str, Any]]:
        """Art. 30 DSGVO: Liefert das Verzeichnis von Verarbeitungstätigkeiten (VVT)."""
        if not os.path.exists(self.memory_db):
            return [dict(a) for a in _DEFAULT_ROPA_ACTIVITIES]
        self._init_audit_table()
        with self._get_conn(self.memory_db, readonly=True) as conn:
            conn.row_factory = sqlite3.Row
            rows = conn.execute("SELECT * FROM gdpr_ropa_activities ORDER BY activity_id ASC").fetchall()
            if not rows:
                return [dict(a) for a in _DEFAULT_ROPA_ACTIVITIES]
            return [dict(r) for r in rows]

    def upsert_processing_activity(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        """Art. 30 DSGVO: Legt eine Verarbeitungstätigkeit im VVT an oder aktualisiert sie."""
        import uuid
        aid = str(payload.get("activity_id") or f"vvt-{uuid.uuid4().hex[:8]}").strip()
        name = str(payload.get("name") or "").strip()
        purpose = str(payload.get("purpose") or "").strip()
        legal_basis = str(payload.get("legal_basis") or "").strip()
        if not name or not purpose or not legal_basis:
            raise ValueError("Art. 30 DSGVO: 'name', 'purpose' und 'legal_basis' sind Pflichtfelder.")
        if not os.path.exists(self.memory_db):
            open(self.memory_db, "a").close()
        self._init_audit_table()
        now_iso = datetime.datetime.now().isoformat()
        with self._get_conn(self.memory_db) as conn:
            conn.execute(
                """
                INSERT INTO gdpr_ropa_activities (
                    activity_id, name, purpose, legal_basis, data_categories,
                    data_subjects, recipient_categories, third_country_transfers,
                    retention_period, technical_organizational_measures, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(activity_id) DO UPDATE SET
                    name=excluded.name,
                    purpose=excluded.purpose,
                    legal_basis=excluded.legal_basis,
                    data_categories=excluded.data_categories,
                    data_subjects=excluded.data_subjects,
                    recipient_categories=excluded.recipient_categories,
                    third_country_transfers=excluded.third_country_transfers,
                    retention_period=excluded.retention_period,
                    technical_organizational_measures=excluded.technical_organizational_measures,
                    updated_at=excluded.updated_at
                """,
                (
                    aid,
                    name,
                    purpose,
                    legal_basis,
                    str(payload.get("data_categories") or "-"),
                    str(payload.get("data_subjects") or "-"),
                    str(payload.get("recipient_categories") or "-"),
                    str(payload.get("third_country_transfers") or "Keine"),
                    str(payload.get("retention_period") or "8 Jahre (BEG IV) bzw. nach Zweckerfüllung"),
                    str(payload.get("technical_organizational_measures") or ""),
                    now_iso,
                ),
            )
            conn.commit()
        return next((a for a in self.list_processing_activities() if a["activity_id"] == aid), {"activity_id": aid, "name": name})

    def export_processing_register(self, fmt: str = "json") -> Dict[str, Any]:
        """Art. 30 DSGVO: Exportiert das vollständige Verzeichnis von Verarbeitungstätigkeiten (JSON / CSV / Markdown)."""
        activities = self.list_processing_activities()
        controller: Dict[str, Any] = {}
        try:
            from backend.corporate_manager import corporate_manager
            comp = corporate_manager.get_company("archon-systems") or {}
            c_addr = comp.get("address") if isinstance(comp.get("address"), dict) else {}
            c_cnt = comp.get("contact") if isinstance(comp.get("contact"), dict) else {}
            c_reg = comp.get("registry") if isinstance(comp.get("registry"), dict) else {}
            controller = {
                "name": comp.get("name") or "Archon Systems GmbH",
                "address": f"{c_addr.get('street', '')}, {c_addr.get('postal_code', '')} {c_addr.get('city', '')}".strip(", "),  # type: ignore[union-attr]
                "representative": c_reg.get("managing_directors") or "Geschäftsführung",  # type: ignore[union-attr]
                "email": c_cnt.get("email") or "",  # type: ignore[union-attr]
            }
        except Exception:
            controller = {"name": "Archon Systems"}

        out: Dict[str, Any] = {
            "legal_basis": "Art. 30 DSGVO (Verzeichnis von Verarbeitungstätigkeiten)",
            "generated_at": datetime.datetime.now().isoformat(),
            "controller": controller,
            "activity_count": len(activities),
            "activities": activities,
        }
        fmt_low = str(fmt or "json").strip().lower()
        if fmt_low == "csv":
            import csv
            import io
            buf = io.StringIO()
            cols = [
                "activity_id", "name", "purpose", "legal_basis", "data_categories",
                "data_subjects", "recipient_categories", "third_country_transfers",
                "retention_period", "technical_organizational_measures",
            ]
            writer = csv.writer(buf, delimiter=";")
            writer.writerow(cols)
            for act in activities:
                writer.writerow([act.get(c, "") for c in cols])
            out["csv"] = buf.getvalue()
        elif fmt_low in ("md", "markdown"):
            lines = [
                "# Verzeichnis von Verarbeitungstätigkeiten (Art. 30 DSGVO)",
                f"Verantwortlicher: {controller.get('name', '')} ({controller.get('address', '')})",
                "",
            ]
            for act in activities:
                lines.extend([
                    f"## {act.get('name', '')} (`{act.get('activity_id', '')}`)",
                    f"- **Zweck:** {act.get('purpose', '')}",
                    f"- **Rechtsgrundlage:** {act.get('legal_basis', '')}",
                    f"- **Datenkategorien:** {act.get('data_categories', '')}",
                    f"- **Betroffene:** {act.get('data_subjects', '')}",
                    f"- **Empfänger:** {act.get('recipient_categories', '')}",
                    f"- **Drittlandtransfer:** {act.get('third_country_transfers', '')}",
                    f"- **Löschfristen:** {act.get('retention_period', '')}",
                    f"- **TOMs:** {act.get('technical_organizational_measures', '')}",
                    "",
                ])
            out["markdown"] = "\n".join(lines)
        return out

    def write_erase_receipt(
        self,
        identifier: str,
        count: int,
        breakdown: Dict[str, Any],
        mode: str = "anonymize",
        tenant_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """B3: signierte Art.-30-Quittung ohne Klartext-PII und mit Ketten-Offenlegung."""
        return self._write_audit_receipt(
            identifier,
            int(count),
            dict(breakdown),
            mode,
            tenant_id,
            retained_chains=[dict(entry) for entry in RETAINED_SIGNED_CHAINS],
        )

    def _write_audit_receipt(
        self,
        term: str,
        count: int,
        breakdown: Dict[str, int],
        mode: str,
        tenant_id: Optional[str] = None,
        retained_chains: Optional[List[Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        """Kryptografische Löschquittung — bei Scope in der Mandanten-DB."""
        import uuid
        receipt_db = self.memory_db
        if tenant_id:
            from backend.tenant_context import sanitize_tenant_id, tenant_context
            tid = sanitize_tenant_id(tenant_id)
            tenant_mem = os.path.join(
                tenant_context.get_tenant_dir(tid, create=False), "memory.db"
            )
            if os.path.isfile(tenant_mem):
                receipt_db = tenant_mem
        # Die Quittung muss auch bei noch nicht vorhandener Ziel-DB
        # schreibbar sein (v2-Endpunkt ohne vorherigen Engine-Lauf).
        os.makedirs(os.path.dirname(os.path.abspath(receipt_db)) or ".", exist_ok=True)
        if not os.path.exists(receipt_db):
            with sqlite3.connect(receipt_db):
                pass
        self._init_audit_table(receipt_db)

        receipt_id = f"gdpr-rcpt-{uuid.uuid4().hex[:8]}"
        id_hash = _gdpr_identifier_hash(term)
        # GoBD: eindeutige UTC-Zeitreferenz (früher naive Lokalzeit).
        now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z")
        # B3: die Quittung enthaelt die Aufbewahrungsgruende der nicht
        # loeschbaren signierten Ketten — kein Scheinerfolg, keine Klartext-PII.
        disclosed_chains = [
            dict(entry) for entry in (retained_chains or RETAINED_SIGNED_CHAINS)
        ]
        details_str = json.dumps(
            {
                "mode": mode,
                "breakdown": breakdown,
                "retained_chains": disclosed_chains,
            },
            ensure_ascii=False,
        )

        prev_hash = "GENESIS"
        with self._get_conn(receipt_db) as conn:
            cur = conn.cursor()
            cur.execute("SELECT hash FROM gdpr_audit_log ORDER BY id DESC LIMIT 1")
            row = cur.fetchone()
            if row:
                prev_hash = row[0]

            # Epochen-Migration: Schreib- und Pruefpfad muessen dieselbe ID
            # verwenden, sonst ist eine Key-Rotation mit EPOCH_FROM wirkungslos
            # (gleicher Fix wie in audit_log.record_event / api_key_manager).
            next_id = int(cur.execute(
                "SELECT COALESCE(MAX(id), 0) + 1 FROM gdpr_audit_log"
            ).fetchone()[0])
            record_payload = f"{receipt_id}|ERASE_ART17|{now_iso}|{id_hash}|{count}|{details_str}|{prev_hash}"
            # H3: HMAC mit zentralem Chain-Secret statt nacktem SHA-256.
            # id-bewusst: Epochen-Key des Blocks statt immer juengstem Key.
            from backend.audit_log import _chain_hash
            record_hash = _chain_hash(record_payload, next_id)

            # timestamp explizit schreiben: der kanonische String enthaelt
            # now_iso, der SQLite-Default CURRENT_TIMESTAMP hatte eine andere
            # Form und machte neue Quittungen nicht rekonstruierbar.
            cur.execute("""
                INSERT INTO gdpr_audit_log (id, receipt_id, action, identifier_hash, records_affected, details_json, prev_hash, hash, timestamp)
                VALUES (?, ?, 'ERASE_ART17', ?, ?, ?, ?, ?, ?)
            """, (next_id, receipt_id, id_hash, count, details_str, prev_hash, record_hash, now_iso))
            conn.commit()

        return {
            "receipt_id": receipt_id,
            "timestamp": now_iso,
            "identifier_hash": id_hash,
            "records_affected": count,
            "tamper_proof_hash": record_hash,
            "previous_receipt_hash": prev_hash,
            "retained_chains": disclosed_chains,
        }

    def verify_audit_chain(self) -> Dict[str, Any]:
        """Kryptografische Pruefung der DSGVO-Quittungskette (Legacy + Epoche)."""
        return verify_gdpr_audit_chain(self.memory_db)

    def list_audit_receipts(self, limit: int = 50) -> List[Dict[str, Any]]:
        """Gibt die gespeicherten DSGVO-Löschquittungen zurück."""
        if not os.path.exists(self.memory_db):
            return []
        with self._get_conn(self.memory_db, readonly=True) as conn:
            conn.row_factory = sqlite3.Row
            cur = conn.cursor()
            cur.execute("SELECT * FROM gdpr_audit_log ORDER BY id DESC LIMIT ?", (limit,))
            rows = []
            for r in cur.fetchall():
                d = dict(r)
                try:
                    d["details"] = json.loads(d["details_json"])
                except Exception:
                    d["details"] = {}
                rows.append(d)
            return rows


def _gdpr_production_anchor_required() -> bool:
    """H08: eine leere Nebenkette braucht in Produktion einen 0er-Anker."""
    from backend.audit_log import _allow_insecure_audit_dev, _is_production

    return bool(_is_production() and not _allow_insecure_audit_dev())


def _empty_gdpr_chain_result() -> Dict[str, Any]:
    result: Dict[str, Any] = {
        "valid": not _gdpr_production_anchor_required(),
        "count": 0,
        "message": "DSGVO-Kette ist leer.",
    }
    if not result["valid"]:
        result["reason"] = "Kein verifizierbarer Head-Anker fuer die leere DSGVO-Kette."
    return result


def verify_gdpr_audit_chain(db_path: Optional[str] = None) -> Dict[str, Any]:
    """d05 F-03: DSGVO-Kette + Head-Anker + Trigger."""
    from backend.audit_log import finalize_secondary_chain_verification
    return finalize_secondary_chain_verification(
        "gdpr_audit_log", _verify_gdpr_audit_chain_raw(db_path), db_path=db_path
    )


def _verify_gdpr_audit_chain_raw(db_path: Optional[str] = None) -> Dict[str, Any]:
    """Prueft die gdpr_audit_log-Kette inkl. Epochen-Migration.

    Strategie pro Block:
      * id >= CUTOFF: streng id-bewusst via _verify_hash(canonical, hash, id).
      * id <  CUTOFF: zuerst id-bewusst, danach als Fallback das alte Verfahren
        ohne ID. Der Fallback erhaelt Legacy-Quittungen auch nach einer
        Key-Rotation mit ARCHON_AUDIT_HMAC_EPOCHS / ..._EPOCH_FROM gueltig.

    CUTOFF = ARCHON_GDPR_HMAC_EPOCH_FROM (stabil, dokumentiert), sonst MAX(id)+1
    zur Laufzeit. Die prev_hash-Verkettung ist Verfahren-unabhaengig: der Hash
    einer neuen Quittung haengt vom gespeicherten prev_hash ab, nicht davon,
    wie der Vorgaenger signiert wurde — der Uebergang ist daher bruchfrei.
    """
    from backend.audit_log import HMAC_PREFIX, _hmac_epochs, _verify_hash
    from backend.db_paths import DB_BUSY_TIMEOUT_S
    conn = sqlite3.connect(db_path or _resolve_db("agentic_memory.db"), timeout=DB_BUSY_TIMEOUT_S)
    conn.row_factory = sqlite3.Row
    try:
        has_tbl = conn.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",
            (_GDPR_AUDIT_TABLE,),
        ).fetchone()
        if not has_tbl:
            return _empty_gdpr_chain_result()
        rows = conn.execute("SELECT * FROM gdpr_audit_log ORDER BY id ASC").fetchall()
        if not rows:
            return _empty_gdpr_chain_result()

        cutoff = _chain_migration_cutoff(conn, _GDPR_AUDIT_TABLE, _GDPR_CUTOFF_ENV)
        expected_prev = "GENESIS"
        hmac_blocks = 0
        for r in rows:
            if str(r["prev_hash"]) != expected_prev:
                return {
                    "valid": False, "broken_at_id": r["id"], "cutoff": cutoff,
                    "message": f"Kettenbruch bei DSGVO-Audit ID {r['id']}.",
                }
            # Exakt derselbe kanonische String wie im Schreibpfad.
            canonical = (
                f"{r['receipt_id']}|ERASE_ART17|{r['timestamp']}|"
                f"{r['identifier_hash']}|{int(r['records_affected'])}|"
                f"{r['details_json']}|{r['prev_hash']}"
            )
            stored = str(r["hash"] or "")
            if stored.startswith(HMAC_PREFIX):
                hmac_blocks += 1
            bid = int(r["id"])
            ok = _verify_hash(canonical, stored, bid)
            if not ok and bid < cutoff:
                ok = _verify_hash(canonical, stored, None)
            if not ok:
                return {
                    "valid": False, "broken_at_id": bid, "cutoff": cutoff,
                    "message": f"Payload-Manipulation bei DSGVO-Audit ID {bid}.",
                }
            expected_prev = stored

        key_active = bool(_hmac_epochs())
        first_hmac_id = next(
            (int(r["id"]) for r in rows if str(r["hash"] or "").startswith(HMAC_PREFIX)),
            None,
        )
        if first_hmac_id is not None and any(
            int(r["id"]) > first_hmac_id and not str(r["hash"] or "").startswith(HMAC_PREFIX)
            for r in rows
        ):
            return {
                "valid": False, "cutoff": cutoff, "hmac_active": key_active,
                "message": "HMAC-Signatur auf nacktes SHA-256 zurueckgesetzt (Downgrade).",
            }
        if hmac_blocks and not key_active:
            return {
                "valid": False, "cutoff": cutoff, "hmac_active": False,
                "message": "HMAC-Bloecke ohne passenden ARCHON_AUDIT_HMAC_KEY.",
            }
        return {
            "valid": True, "count": len(rows), "cutoff": cutoff,
            "hmac_active": key_active, "hmac_blocks": hmac_blocks,
            "latest_hash": expected_prev,
        }
    finally:
        conn.close()


gdpr_engine = GDPRComplianceEngine()
