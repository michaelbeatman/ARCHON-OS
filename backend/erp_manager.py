"""
backend/erp_manager.py
Archon OS 2026 — Multi-Tenant CRM & Mini-ERP Engine (Säule 3: WIRTSCHAFT & ERP).

Kern-Architektur:
- Physische Mandantentrennung (DSGVO & GoBD): Jede Company (`company_id`) erhält ihre eigene
  isolierte SQLite-WAL-Datenbank unter `data/tenants/{company_id}/erp.db`.
- Party-Modell (`crm_entities`) mit Rollen-Flags (`is_customer`, `is_supplier`, `is_partner`)
  und automatischen DATEV-Nummernkreisen (`10001+` Debitoren, `70001+` Kreditoren).
- 1:n Ansprechpartner (`crm_contacts`) inkl. LinkedIn-CRM-Feldern (0-5 Sterne Rating,
  Verbindungsstatus, DSGVO-Opt-In) und Kommunikations-Timeline (`crm_interactions`).
- Artikel- & Leistungsstamm (`erp_items`) mit VK/EK-Margenkalkulation und optionalem Lagerbestand.
- Belegfluss-Engine (`erp_documents` & `erp_document_lines`): Angebot (ANG) -> Auftrag (AB) ->
  Rechnung (RE) -> Gutschrift (GS) mit GoBD-Adress-Snapshot und 1-Klick-Belegumwandlung.
- Laptop-PocketBase-Synchronisation (`kontakte` Collection) pro Mandant.
"""

import collections
import csv
import datetime
import hashlib
import io
import json
import logging
import os
import re
import sqlite3
import uuid
import xml.etree.ElementTree as ET
from typing import Any, Dict, List, Optional, Tuple, cast
from urllib.parse import urlsplit
from xml.sax.saxutils import escape as _xml_escape

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# E (dieses Audits): kein eigener, harter TENANTS_BASE_DIR mehr. Die
# autoritative Wurzel liegt in backend.db_paths.APP_DATA_DIR (respektiert
# ARCHON_DATA_DIR); der Alias bleibt nur für bestehende Importe (Tests)
# erhalten und ist jetzt aus der SSOT abgeleitet.
from backend.db_paths import APP_DATA_DIR as _APP_DATA_DIR  # noqa: E402
from backend.db_paths import DB_BUSY_TIMEOUT_MS  # noqa: E402 — F-013: SSOT busy_timeout

TENANTS_BASE_DIR = os.path.join(_APP_DATA_DIR, "tenants")
_DEFAULT_TENANTS_BASE_DIR = TENANTS_BASE_DIR

logger = logging.getLogger("archon.erp_manager")


def _as_dict(value: Any) -> Dict[str, Any]:
    """Verschachtelte Stammdaten als Dict garantieren (None/Fremdtyp -> {})."""
    return value if isinstance(value, dict) else {}


def _sanitize_company_id(company_id: Optional[str]) -> str:
    if not company_id:
        try:
            from backend.corporate_manager import corporate_manager
            active = corporate_manager.get_company()
            if active and active.get("id"):
                company_id = active["id"]
        except Exception as exc:
            logger.debug("Standard-Firma aus Corporate-Manager nicht ermittelbar, nutze übergebene company_id: %s", exc)
    try:
        from backend.tenant_context import sanitize_tenant_id
        # Default-ID ist "default" (identisch mit tenant_context/db_paths).
        return sanitize_tenant_id(company_id or "default")
    except Exception:
        cid = (company_id or "default").strip()
        cid = re.sub(r"[^a-zA-Z0-9_-]", "_", cid).strip("_")
        return cid or "default"


_POCKETBASE_LOOPBACK_HOSTS = frozenset(
    {"127.0.0.1", "localhost", "::1", "host.docker.internal"}
)


def _pocketbase_trace_headers(
    base: Optional[Dict[str, str]] = None,
) -> Dict[str, str]:
    """F5e/D16: W3C-Kontext über die PocketBase-Grenze (Serverpfad).

    Die Browser-Injektion in ``frontend/src/lib/pocketbase.ts`` erreicht den
    Serverpfad nicht. Hier wird ein echter Child-Span im aktiven Trace
    geöffnet (damit die Kante im OTel-Baum persistiert) und dessen ID in
    ``traceparent``/``tracestate``/``X-Trace-Id`` injiziert.
    """
    from backend.trace_context import child_span, inject_headers

    with child_span() as (trace_id, span_id, _parent_span_id):
        headers = inject_headers(base, trace_id=trace_id, span_id=span_id)
    headers["X-Trace-Id"] = trace_id
    return headers


def _persist_pocketbase_trace(conn: sqlite3.Connection, headers: Dict[str, str]) -> None:
    """Letzten PocketBase-Hop bestandskompatibel in erp_sync_config spiegeln."""
    tid = str(headers.get("X-Trace-Id") or "")
    tp = str(headers.get("traceparent") or "")
    sid = tp[36:52] if len(tp) >= 52 else ""
    try:
        cols = {str(r[1]) for r in conn.execute("PRAGMA table_info(erp_sync_config)").fetchall()}
        for col in ("last_trace_id", "last_span_id"):
            if col not in cols:
                conn.execute(f"ALTER TABLE erp_sync_config ADD COLUMN {col} TEXT DEFAULT ''")
        with conn:
            conn.execute(
                "UPDATE erp_sync_config SET last_trace_id = ?, last_span_id = ? WHERE id = 1",
                (tid, sid),
            )
    except Exception as exc:
        logger.warning("[ERP] PocketBase-Trace-Spiegelung fehlgeschlagen: %s", exc)


def pocketbase_allowed_hosts(url: str) -> set[str]:
    """Harte Allowlist fuer den lokalen PocketBase-Sync (F0/D03-HIGH).

    Der Default ``http://127.0.0.1:8090`` wurde bisher an
    ``check_public_url_with_ip()`` (public_only=True) uebergeben und damit
    als Web-Egress blockiert. Explizit konfigurierte lokale Endpunkte werden
    ueber ``check_target_url_with_ip(allowed=...)`` geprueft; Redirect-Block,
    IP-Pinning und max_bytes bleiben unveraendert in safe_http_request aktiv.
    """
    parts = urlsplit(str(url or "").strip())
    host = (parts.hostname or "").lower().rstrip(".")
    if parts.scheme not in ("http", "https") or not host:
        raise ValueError(f"PocketBase-URL ungueltig: {url!r}")
    if host not in _POCKETBASE_LOOPBACK_HOSTS:
        raise ValueError(
            f"PocketBase-Host {host!r} ist nicht in der lokalen Allowlist — Sync abgebrochen."
        )
    return {host}


def get_tenant_db_path(company_id: Optional[str] = None) -> str:
    """Autoritative ERP-DB über tenant_context auflösen (kein Split-Brain)."""
    cid = _sanitize_company_id(company_id)
    if os.path.abspath(TENANTS_BASE_DIR) != os.path.abspath(_DEFAULT_TENANTS_BASE_DIR):
        # Bewusster Override (v.a. Test-Isolation via monkeypatch): hier darf
        # der Resolver nicht in den echten Workspace schreiben.
        path = os.path.join(TENANTS_BASE_DIR, cid, "erp.db")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        return path
    try:
        from backend.tenant_context import tenant_context
        return tenant_context.resolve_active_db("erp.db", cid)
    except Exception as exc:
        # D03/HIGH: bei FULL_TENANT_ISOLATION darf ein Resolverfehler NIE auf
        # einen (auch mandantenartigen) Fallback-Pfad zurückfallen — sonst
        # entsteht eine zweite, unauditierte Wahrheit über die ERP-DB.
        full_isolation = os.environ.get(
            "ARCHON_TENANT_FULL_ISOLATION", "1"
        ).strip().lower() not in ("0", "false", "no", "off")
        if full_isolation:
            raise RuntimeError(
                f"[ERP] Tenant-Resolver fehlgeschlagen bei FULL_TENANT_ISOLATION "
                f"für {cid}: {exc}"
            ) from exc
        logger.debug("[ERP] Tenant-Resolver nicht verfügbar, nutze APP_DATA_DIR: %s", exc)
        from backend.db_paths import APP_DATA_DIR
        path = os.path.join(APP_DATA_DIR, "tenants", cid, "erp.db")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        return path


# Statische Basisversion: gueltiges SQL auch fuer Legacy-Kopien ohne
# updated_at/dunning_level/paid_at. Wird von ensure_gobd_trigger als Fallback
# und von Source-Inspektionstests verwendet.
_GOBD_TRIGGER_SQL = """CREATE TRIGGER erp_documents_gobd_no_tamper
BEFORE UPDATE ON erp_documents
WHEN OLD.booked_at IS NOT NULL AND (
    NEW.booked_at IS NOT OLD.booked_at
    OR NEW.recipient_snapshot_json IS NOT OLD.recipient_snapshot_json
    OR (OLD.status IN ('booked', 'paid', 'cancelled') AND NEW.status = 'draft')
    OR NEW.amount_net IS NOT OLD.amount_net
    OR NEW.tax_amount IS NOT OLD.tax_amount
    OR NEW.amount_gross IS NOT OLD.amount_gross
    OR NEW.entity_id IS NOT OLD.entity_id
    OR NEW.issue_date IS NOT OLD.issue_date
)
BEGIN
    SELECT RAISE(ABORT, 'GoBD: booked document immutable');
END"""


def ensure_gobd_trigger(conn: sqlite3.Connection) -> None:
    """Einzige GoBD-Trigger-Definition; ersetzt schwaechere Bestandstrigger.

    Neu gegen F0/D03-MED: ``updated_at`` ist ebenfalls geschuetzt. Die sole
    Ausnahme ist der dokumentierte Mahnpfad: ein fortgeschriebener
    ``dunning_level`` darf zusammen mit ``updated_at`` geschrieben werden.
    Alle anderen Updates auf gebuchten Belegen brechen per RAISE(ABORT) ab.
    """
    try:
        cols = {str(r[1]) for r in conn.execute("PRAGMA table_info(erp_documents)").fetchall()}
    except sqlite3.Error:
        return
    core = (
        "booked_at", "recipient_snapshot_json", "status", "amount_net",
        "tax_amount", "amount_gross", "entity_id", "issue_date",
    )
    if not set(core) <= cols:
        return
    enhanced_cols = {"updated_at", "dunning_level", "paid_at"}
    if not enhanced_cols <= cols:
        conn.execute("DROP TRIGGER IF EXISTS erp_documents_gobd_no_tamper")
        conn.execute(_GOBD_TRIGGER_SQL)
        return
    conditions = [
        "NEW.booked_at IS NOT OLD.booked_at",
        "NEW.recipient_snapshot_json IS NOT OLD.recipient_snapshot_json",
        "(OLD.status IN ('booked', 'paid', 'cancelled') AND NEW.status = 'draft')",
        "NEW.amount_net IS NOT OLD.amount_net",
        "NEW.tax_amount IS NOT OLD.tax_amount",
        "NEW.amount_gross IS NOT OLD.amount_gross",
        "NEW.entity_id IS NOT OLD.entity_id",
        "NEW.issue_date IS NOT OLD.issue_date",
    ]
    if "updated_at" in cols:
        silent_update = [
            "NEW.updated_at IS NOT OLD.updated_at",
            "NEW.status IS OLD.status",
        ]
        # Nur der Mahnpfad (dunning_level fortschreiben) ist erlaubt.
        if "dunning_level" in cols:
            silent_update.append("NEW.dunning_level IS OLD.dunning_level")
        if "paid_at" in cols:
            silent_update.append("NEW.paid_at IS OLD.paid_at")
        conditions.append("(" + " AND ".join(silent_update) + ")")
    conn.execute("DROP TRIGGER IF EXISTS erp_documents_gobd_no_tamper")
    conn.execute(
        "CREATE TRIGGER erp_documents_gobd_no_tamper\n"
        "BEFORE UPDATE ON erp_documents\n"
        "WHEN OLD.booked_at IS NOT NULL AND (\n"
        + "\n    OR ".join(conditions)
        + "\n)\nBEGIN\n"
        "    SELECT RAISE(ABORT, 'GoBD: booked document immutable');\n"
        "END"
    )


class ERPManager:
    """Mandantenfähige CRM- & Mini-ERP-Engine für Archon OS."""

    def __init__(self):
        # Verzeichnisse entstehen beim Auflösen über tenant_context;
        # kein separater, vom Daten-Root abgekoppelter Basisordner mehr.
        self._initialized_tenants = set()

    def _get_conn(self, company_id: Optional[str] = None) -> Tuple[sqlite3.Connection, str]:
        cid = _sanitize_company_id(company_id)
        db_path = get_tenant_db_path(cid)
        is_new_file = not os.path.exists(db_path)

        conn = sqlite3.connect(db_path, timeout=DB_BUSY_TIMEOUT_MS / 1000.0)
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA synchronous = NORMAL;")
        conn.execute("PRAGMA foreign_keys=ON;")
        conn.execute(f"PRAGMA busy_timeout={DB_BUSY_TIMEOUT_MS};")
        conn.row_factory = sqlite3.Row

        if cid not in self._initialized_tenants or is_new_file:
            self._init_schema(conn, cid, is_new_file)
            self._initialized_tenants.add(cid)

        return conn, cid

    def ensure_gobd_triggers_on_tenant_copies(self, company_id: Optional[str] = None) -> int:
        """F0/D03-MED: Trigger auf ALLEN physisch vorhandenen ERP-Kopien nachziehen.

        Nur das Verzeichnis des angegebenen Mandanten; keine anderen Tenants,
        kein Root-Fallback. Bereits vorhandene (schwaechere) Trigger werden
        ersetzt. Rueckgabe: Anzahl der gehaerteten Dateien.
        """
        cid = _sanitize_company_id(company_id)
        primary = get_tenant_db_path(cid)
        tenant_dir = os.path.dirname(primary)
        paths = {os.path.realpath(primary)}
        for name in ("erp.db", "business.db", "ops.db"):
            candidate = os.path.join(tenant_dir, name)
            if os.path.isfile(candidate):
                paths.add(os.path.realpath(candidate))
        hardened = 0
        for path in sorted(paths):
            if not os.path.isfile(path):
                continue
            conn = sqlite3.connect(path, timeout=DB_BUSY_TIMEOUT_MS / 1000.0)
            try:
                if not conn.execute(
                    "SELECT 1 FROM sqlite_master WHERE type='table' AND name='erp_documents'"
                ).fetchone():
                    continue
                with conn:
                    ensure_gobd_trigger(conn)
                hardened += 1
            except sqlite3.Error as exc:
                logger.error("[GoBD] Trigger auf %s nicht setzbar: %s", path, exc)
            finally:
                conn.close()
        return hardened

    def apply_dunning_status(
        self,
        doc_number: str,
        dunning_level: int,
        company_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """GoBD-checkter Mahnschreibpfad (statt direkter UPDATE aus dem Dunning-Engine).

        Aenderung ausschliesslich an ``dunning_level`` + ``updated_at``; der
        Trigger laesst genau diese Kombination auf gebuchten Belegen zu.
        """
        level = int(dunning_level)
        conn, cid = self._get_conn(company_id)
        try:
            row = conn.execute(
                "SELECT id, dunning_level FROM erp_documents WHERE doc_number = ?",
                (doc_number,),
            ).fetchone()
            if row is None:
                raise ValueError(f"Beleg {doc_number!r} nicht gefunden.")
            with conn:
                cur = conn.execute(
                    """UPDATE erp_documents SET dunning_level = ?,
                       updated_at = CURRENT_TIMESTAMP
                       WHERE doc_number = ? AND dunning_level < ?""",
                    (level, doc_number, level),
                )
            return {
                "doc_number": doc_number,
                "dunning_level": level,
                "changed": cur.rowcount > 0,
                "company_id": cid,
            }
        finally:
            conn.close()

    @staticmethod
    def _migrate_pocketbase_unique(conn: sqlite3.Connection) -> None:
        """D03/MED: UNIQUE-Constraint auch in Bestands-DBs durchsetzen.

        Vorher hatte die Spalte keinen UNIQUE und der Sync nahm bei Duplikaten
        still die erste Zeile. Wir heben doppelte/leere IDs auf (Kontakte selbst
        bleiben erhalten — kein Datenverlust) und legen dann den eindeutigen
        Index an. SQLite erlaubt mehrere NULL-Werte, daher ist das sicher.
        """
        duplicates = conn.execute("""
            SELECT pocketbase_id, COUNT(*) AS cnt FROM crm_contacts
            WHERE pocketbase_id IS NOT NULL
            GROUP BY pocketbase_id HAVING cnt > 1
        """).fetchall()
        for pb_id, count in duplicates:
            ids = [r[0] for r in conn.execute(
                "SELECT id FROM crm_contacts WHERE pocketbase_id = ? "
                "ORDER BY COALESCE(updated_at, created_at), id", (pb_id,)
            ).fetchall()]
            for dup_id in ids[1:]:
                conn.execute(
                    "UPDATE crm_contacts SET pocketbase_id = NULL WHERE id = ?", (dup_id,)
                )
            logger.warning(
                "[ERP] %d doppelte pocketbase_id-Eintraege (%s) auf NULL gehoben — "
                "eindeutiger Index wird erzwungen.", count, pb_id,
            )
        conn.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_contacts_pb_unique "
            "ON crm_contacts(pocketbase_id)"
        )

    def _init_schema(self, conn: sqlite3.Connection, cid: str, is_new_file: bool):
        with conn:
            # 1. Nummernkreise (DATEV & Belege)
            conn.execute("""
                CREATE TABLE IF NOT EXISTS erp_sequences (
                    seq_key TEXT PRIMARY KEY,
                    current_val INTEGER NOT NULL
                )
            """)
            default_sequences = [
                ("debtor", 10000),      # Nächster Kunde: 10001
                ("creditor", 70000),    # Nächster Lieferant: 70001
                ("item", 1000),         # Nächster Artikel: ART-1001
                ("offer", 0),           # ANG-YYYY-0001
                ("order", 0),           # AB-YYYY-0001
                ("invoice", 0),         # RE-YYYY-0001
                ("credit_note", 0),     # GS-YYYY-0001
            ]
            for k, v in default_sequences:
                conn.execute(
                    "INSERT OR IGNORE INTO erp_sequences (seq_key, current_val) VALUES (?, ?)",
                    (k, v)
                )

            # F-018: Legacy-Zähler aus erp_sequences einmalig in die
            # jahresbezogene, atomare Authority document_number_sequences
            # überführen. INSERT OR IGNORE erhält bereits vorhandene Stände.
            try:
                from backend.tenant_context import tenant_context
                tenant_context.migrate_legacy_erp_sequences(conn, cid)
            except Exception as exc:
                logger.warning("[ERP] Nummernkreis-Migration (erp_sequences) fuer '%s': %s", cid, exc)

            # 2. PocketBase Sync-Konfiguration pro Mandant
            conn.execute("""
                CREATE TABLE IF NOT EXISTS erp_sync_config (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    pocketbase_url TEXT DEFAULT 'http://127.0.0.1:8090',
                    collection_name TEXT DEFAULT 'kontakte',
                    sync_enabled INTEGER DEFAULT 1,
                    last_sync_at TEXT DEFAULT '',
                    last_sync_status TEXT DEFAULT 'idle',
                    last_sync_summary TEXT DEFAULT ''
                )
            """)
            # "archon-systems" bleibt als Legacy-Alias des Primärmandanten
            # erhalten, damit bestehende Tenant-DBs ihren Sync-Status behalten.
            conn.execute("""
                INSERT OR IGNORE INTO erp_sync_config (id, pocketbase_url, collection_name, sync_enabled)
                VALUES (1, 'http://127.0.0.1:8090', 'kontakte', ?)
            """, (1 if cid in ("default", "archon-systems") else 0,))

            # 3. Geschäftspartner / Adressen (crm_entities)
            conn.execute("""
                CREATE TABLE IF NOT EXISTS crm_entities (
                    id TEXT PRIMARY KEY,
                    entity_type TEXT NOT NULL DEFAULT 'organization',
                    display_name TEXT NOT NULL,
                    legal_form TEXT DEFAULT '',
                    is_customer INTEGER DEFAULT 0,
                    is_supplier INTEGER DEFAULT 0,
                    is_partner INTEGER DEFAULT 0,
                    status TEXT DEFAULT 'lead',
                    debtor_no TEXT,
                    creditor_no TEXT,
                    vat_id TEXT DEFAULT '',
                    tax_number TEXT DEFAULT '',
                    tax_regime TEXT DEFAULT 'standard_19',
                    registry_court TEXT DEFAULT '',
                    registry_number TEXT DEFAULT '',
                    payment_terms_days INTEGER DEFAULT 14,
                    skonto_pct REAL DEFAULT 0.0,
                    skonto_days INTEGER DEFAULT 0,
                    currency TEXT DEFAULT 'EUR',
                    credit_limit REAL DEFAULT 0.0,
                    dunning_block INTEGER DEFAULT 0,
                    bank_name TEXT DEFAULT '',
                    iban TEXT DEFAULT '',
                    bic TEXT DEFAULT '',
                    sepa_mandate_ref TEXT DEFAULT '',
                    street TEXT DEFAULT '',
                    postal_code TEXT DEFAULT '',
                    city TEXT DEFAULT '',
                    country_code TEXT DEFAULT 'DE',
                    billing_email TEXT DEFAULT '',
                    phone_main TEXT DEFAULT '',
                    website TEXT DEFAULT '',
                    industry TEXT DEFAULT '',
                    leitweg_id TEXT DEFAULT '',
                    rating INTEGER DEFAULT 0,
                    tags_json TEXT DEFAULT '[]',
                    notes TEXT DEFAULT '',
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            """)
            conn.execute("CREATE INDEX IF NOT EXISTS idx_entities_name ON crm_entities(display_name);")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_entities_roles ON crm_entities(is_customer, is_supplier, is_partner);")

            # 4. Ansprechpartner & LinkedIn-Kontakte (1:n crm_contacts)
            conn.execute("""
                CREATE TABLE IF NOT EXISTS crm_contacts (
                    id TEXT PRIMARY KEY,
                    entity_id TEXT,
                    salutation TEXT DEFAULT '',
                    first_name TEXT DEFAULT '',
                    last_name TEXT NOT NULL,
                    full_name TEXT NOT NULL,
                    role_title TEXT DEFAULT '',
                    department TEXT DEFAULT '',
                    is_primary INTEGER DEFAULT 0,
                    is_billing_recipient INTEGER DEFAULT 0,
                    email TEXT DEFAULT '',
                    phone_direct TEXT DEFAULT '',
                    phone_mobile TEXT DEFAULT '',
                    linkedin_url TEXT DEFAULT '',
                    connection_status TEXT DEFAULT 'Vernetzt',
                    connected_since TEXT DEFAULT '',
                    rating INTEGER DEFAULT 0,
                    tags_json TEXT DEFAULT '[]',
                    gdpr_opt_in_status TEXT DEFAULT 'legitimate_interest',
                    gdpr_opt_in_date TEXT DEFAULT '',
                    pocketbase_id TEXT UNIQUE,
                    notes TEXT DEFAULT '',
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (entity_id) REFERENCES crm_entities(id) ON DELETE SET NULL
                )
            """)
            conn.execute("CREATE INDEX IF NOT EXISTS idx_contacts_entity ON crm_contacts(entity_id);")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_contacts_email ON crm_contacts(email);")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_contacts_pb ON crm_contacts(pocketbase_id);")
            # D03/MED (F015): pocketbase_id UNIQUE als Duplikatsschutz. CREATE TABLE
            # IF NOT EXISTS aendert bestehende Tabellen nicht -> Migration mit
            # Duplikat-Cleanup (nur pocketbase_id auf NULL setzen, KEINE Kontakte
            # loeschen) + eindeutiger Index fuer alle Bestands-DBs.
            self._migrate_pocketbase_unique(conn)

            # 5. Kommunikations-Timeline (crm_interactions)
            conn.execute("""
                CREATE TABLE IF NOT EXISTS crm_interactions (
                    id TEXT PRIMARY KEY,
                    entity_id TEXT,
                    contact_id TEXT,
                    channel TEXT NOT NULL DEFAULT 'email_in',
                    direction TEXT DEFAULT 'inbound',
                    external_msg_id TEXT UNIQUE,
                    sender_name TEXT DEFAULT '',
                    sender_email TEXT DEFAULT '',
                    subject TEXT DEFAULT '',
                    body_text TEXT DEFAULT '',
                    security_status TEXT DEFAULT 'safe',
                    occurred_at TEXT NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (entity_id) REFERENCES crm_entities(id) ON DELETE CASCADE,
                    FOREIGN KEY (contact_id) REFERENCES crm_contacts(id) ON DELETE CASCADE
                )
            """)
            conn.execute("CREATE INDEX IF NOT EXISTS idx_interactions_entity ON crm_interactions(entity_id);")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_interactions_contact ON crm_interactions(contact_id);")

            # 6. Artikel- & Leistungsstamm (erp_items)
            conn.execute("""
                CREATE TABLE IF NOT EXISTS erp_items (
                    id TEXT PRIMARY KEY,
                    item_no TEXT UNIQUE NOT NULL,
                    item_type TEXT NOT NULL DEFAULT 'service',
                    title TEXT NOT NULL,
                    description TEXT DEFAULT '',
                    category TEXT DEFAULT 'Consulting',
                    unit TEXT DEFAULT 'Std.',
                    sales_price_net REAL DEFAULT 0.0,
                    purchase_price_net REAL DEFAULT 0.0,
                    tax_rate_pct REAL DEFAULT 19.0,
                    currency TEXT DEFAULT 'EUR',
                    billing_interval TEXT DEFAULT 'one_off',
                    supplier_entity_id TEXT,
                    track_inventory INTEGER DEFAULT 0,
                    stock_qty REAL DEFAULT 0.0,
                    min_stock_qty REAL DEFAULT 0.0,
                    is_active INTEGER DEFAULT 1,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (supplier_entity_id) REFERENCES crm_entities(id) ON DELETE SET NULL
                )
            """)

            # 7. Kaufmännische Belege (erp_documents: Angebot, Auftrag, Rechnung, Gutschrift)
            conn.execute("""
                CREATE TABLE IF NOT EXISTS erp_documents (
                    id TEXT PRIMARY KEY,
                    doc_type TEXT NOT NULL,
                    doc_number TEXT UNIQUE NOT NULL,
                    status TEXT NOT NULL DEFAULT 'draft',
                    entity_id TEXT NOT NULL,
                    contact_id TEXT,
                    source_doc_id TEXT,
                    deal_id TEXT,
                    contract_id TEXT,
                    recipient_snapshot_json TEXT NOT NULL,
                    issue_date TEXT NOT NULL,
                    service_date TEXT DEFAULT '',
                    due_date TEXT DEFAULT '',
                    amount_net REAL DEFAULT 0.0,
                    tax_amount REAL DEFAULT 0.0,
                    amount_gross REAL DEFAULT 0.0,
                    currency TEXT DEFAULT 'EUR',
                    tax_regime TEXT DEFAULT 'standard_19',
                    payment_terms_days INTEGER DEFAULT 14,
                    dunning_level INTEGER DEFAULT 0,
                    dunning_fee REAL DEFAULT 0.0,
                    stock_deducted INTEGER DEFAULT 0,
                    notes TEXT DEFAULT '',
                    booked_at TEXT,
                    paid_at TEXT,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (entity_id) REFERENCES crm_entities(id)
                )
            """)
            # D03/MED (W1-D, F0): GoBD-Unveränderlichkeit als DB-Constraint,
            # jetzt für JEDE physische ERP-Kopie (siehe
            # ensure_gobd_triggers_on_tenant_copies). Die Definition liegt in
            # einer einzigen Funktion, damit Kopien nicht auseinanderlaufen.
            ensure_gobd_trigger(conn)
            conn.execute("CREATE INDEX IF NOT EXISTS idx_docs_type_status ON erp_documents(doc_type, status);")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_docs_entity ON erp_documents(entity_id);")

            # 8. Belegpositionen (erp_document_lines)
            conn.execute("""
                CREATE TABLE IF NOT EXISTS erp_document_lines (
                    id TEXT PRIMARY KEY,
                    document_id TEXT NOT NULL,
                    pos_no INTEGER NOT NULL,
                    item_id TEXT,
                    item_no_snapshot TEXT DEFAULT '',
                    title TEXT NOT NULL,
                    description TEXT DEFAULT '',
                    quantity REAL NOT NULL DEFAULT 1.0,
                    unit TEXT DEFAULT 'Stk.',
                    unit_price_net REAL NOT NULL DEFAULT 0.0,
                    discount_pct REAL DEFAULT 0.0,
                    tax_rate_pct REAL NOT NULL DEFAULT 19.0,
                    line_net REAL NOT NULL DEFAULT 0.0,
                    line_tax REAL NOT NULL DEFAULT 0.0,
                    line_gross REAL NOT NULL DEFAULT 0.0,
                    FOREIGN KEY (document_id) REFERENCES erp_documents(id) ON DELETE CASCADE,
                    FOREIGN KEY (item_id) REFERENCES erp_items(id) ON DELETE SET NULL
                )
            """)

            # 9. Banktransaktionen & OPOS-Zahlungsabgleich (M28: CAMT.053 / MT940 / Bank-CSV)
            conn.execute("""
                CREATE TABLE IF NOT EXISTS erp_bank_transactions (
                    id TEXT PRIMARY KEY,
                    booking_date TEXT NOT NULL,
                    value_date TEXT DEFAULT '',
                    amount REAL NOT NULL,
                    currency TEXT DEFAULT 'EUR',
                    counterparty_name TEXT DEFAULT '',
                    counterparty_iban TEXT DEFAULT '',
                    remittance_info TEXT DEFAULT '',
                    end_to_end_id TEXT DEFAULT '',
                    source_format TEXT DEFAULT 'csv',
                    tx_hash TEXT UNIQUE NOT NULL,
                    matched_doc_id TEXT DEFAULT '',
                    matched_doc_number TEXT DEFAULT '',
                    match_confidence REAL DEFAULT 0.0,
                    match_status TEXT DEFAULT 'unmatched',
                    imported_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            """)
            conn.execute("CREATE INDEX IF NOT EXISTS idx_bank_tx_status ON erp_bank_transactions(match_status, booking_date);")

            # Safe schema migrations for pre-existing tenant DBs (M28)
            ent_cols = {r["name"] for r in conn.execute("PRAGMA table_info(crm_entities)").fetchall()}
            if "leitweg_id" not in ent_cols:
                conn.execute("ALTER TABLE crm_entities ADD COLUMN leitweg_id TEXT DEFAULT ''")
            doc_cols = {r["name"] for r in conn.execute("PRAGMA table_info(erp_documents)").fetchall()}
            if "stock_deducted" not in doc_cols:
                conn.execute("ALTER TABLE erp_documents ADD COLUMN stock_deducted INTEGER DEFAULT 0")

        # F12 (D09): fiktive Demo-Seeds NUR im expliziten ARCHON_DEMO_MODE=true.
        # Im Produktiv-Default bleiben GoBD-Tabellen (crm_entities) leer.
        _demo_mode = os.environ.get("ARCHON_DEMO_MODE", "").strip().lower() in ("1", "true", "yes")
        if _demo_mode and cid in ("default", "archon-systems"):
            count_ent = conn.execute("SELECT COUNT(*) FROM crm_entities").fetchone()[0]
            if count_ent == 0:
                self._seed_primary_tenant(conn, cid)

        # F0/D03-MED: Bestandskopien (erp.db, business.db, ops.db) desselben
        # Mandanten bekommen denselben GoBD-Trigger. Kein Zugriff auf andere
        # Mandantenverzeichnisse.
        self.ensure_gobd_triggers_on_tenant_copies(cid)

    def _next_sequence(self, conn: sqlite3.Connection, seq_key: str) -> int:
        conn.execute(
            "UPDATE erp_sequences SET current_val = current_val + 1 WHERE seq_key = ?",
            (seq_key,)
        )
        row = conn.execute(
            "SELECT current_val FROM erp_sequences WHERE seq_key = ?",
            (seq_key,)
        ).fetchone()
        return int(row["current_val"]) if row else 1

    def _format_doc_number(
        self,
        conn: sqlite3.Connection,
        doc_type: str,
        company_id: Optional[str] = None,
    ) -> str:
        """F-018: Belegnummern ausschließlich über die eine Authority vergeben.

        `tenant_context.next_document_number()` ist der einzige Zähler
        (jahresbezogen, `BEGIN IMMEDIATE`, PK inkl. Jahr). Der übergebene
        Prefix erhält das DATEV-/GoBD-Format `RE-YYYY-0001`. Die Verbindung
        wird weitergereicht, damit kein zweiter Connection im laufenden
        `with conn:`-Block gegen denselben DB-Lock läuft (Deadlock-Schutz).
        """
        prefix_map = {
            "offer": "ANG",
            "order": "AB",
            "invoice": "RE",
            "credit_note": "GS"
        }
        kind = doc_type if doc_type in prefix_map else "offer"
        year = datetime.date.today().year
        erp_prefix = f"{prefix_map[kind]}-{year}-"
        from backend.tenant_context import tenant_context
        return tenant_context.next_document_number(
            kind,
            company_id or _sanitize_company_id(None),
            conn=conn,
            prefix=erp_prefix,
        )

    def _seed_primary_tenant(self, conn: sqlite3.Connection, company_id: Optional[str] = None):
        """Legt initiale Referenzdaten für den Hauptmandanten archon-systems an."""
        now = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        today = datetime.date.today().isoformat()
        due_14 = (datetime.date.today() + datetime.timedelta(days=14)).isoformat()

        with conn:
            # 1. Kunde (Debitor 10001)
            deb_1 = str(self._next_sequence(conn, "debtor"))
            conn.execute("""
                INSERT INTO crm_entities (
                    id, entity_type, display_name, legal_form, is_customer, is_supplier, is_partner,
                    status, debtor_no, vat_id, tax_regime, registry_court, registry_number,
                    payment_terms_days, skonto_pct, skonto_days, credit_limit,
                    street, postal_code, city, country_code, billing_email, phone_main, website,
                    industry, rating, tags_json, notes, created_at, updated_at
                ) VALUES (?, 'organization', 'Nordstern Digital AG', 'AG', 1, 0, 1,
                    'active', ?, 'DE298410552', 'standard_19', 'AG Hamburg', 'HRB 154820',
                    14, 2.0, 7, 25000.0,
                    'speicherstadt 18', '20457', 'Hamburg', 'DE', 'rechnung@nordstern-digital.de',
                    '+49 40 319840-0', 'https://nordstern-digital.de',
                    'IT & Enterprise Cloud', 5, '["Enterprise", "Key Account", "LinkedIn"]',
                    'Strategischer Hauptkunde für autonome Agenten-Cluster.', ?, ?)
            """, ("ent-nordstern", deb_1, now, now))

            conn.execute("""
                INSERT INTO crm_contacts (
                    id, entity_id, salutation, first_name, last_name, full_name, role_title,
                    department, is_primary, is_billing_recipient, email, phone_direct,
                    linkedin_url, connection_status, connected_since, rating, tags_json,
                    gdpr_opt_in_status, gdpr_opt_in_date
                ) VALUES (
                    'cnt-nordstern-1', 'ent-nordstern', 'Herr', 'Dr. Lukas', 'Bergmann', 'Dr. Lukas Bergmann',
                    'CTO & Vorstand Technik', 'Executive Board', 1, 0,
                    'l.bergmann@nordstern-digital.de', '+49 40 319840-12',
                    'https://www.linkedin.com/in/lukas-bergmann-cto', 'Vernetzt', '2025-04-12', 5,
                    '["Entscheider", "Tech"]', 'double_opt_in', '2025-04-15'
                )
            """)
            conn.execute("""
                INSERT INTO crm_contacts (
                    id, entity_id, salutation, first_name, last_name, full_name, role_title,
                    department, is_primary, is_billing_recipient, email, phone_direct,
                    linkedin_url, connection_status, connected_since, rating, tags_json,
                    gdpr_opt_in_status
                ) VALUES (
                    'cnt-nordstern-2', 'ent-nordstern', 'Frau', 'Sabine', 'Krämer', 'Sabine Krämer',
                    'Head of Procurement & Finance', 'Einkauf / Buchhaltung', 0, 1,
                    'rechnung@nordstern-digital.de', '+49 40 319840-45',
                    'https://www.linkedin.com/in/sabine-kraemer-fin', 'Vernetzt', '2025-06-01', 4,
                    '["Buchhaltung", "Rechnungsempfänger"]', 'legitimate_interest'
                )
            """)

            # 2. Lieferant (Kreditor 70001)
            cred_1 = str(self._next_sequence(conn, "creditor"))
            conn.execute("""
                INSERT INTO crm_entities (
                    id, entity_type, display_name, legal_form, is_customer, is_supplier, is_partner,
                    status, creditor_no, vat_id, tax_regime, payment_terms_days,
                    bank_name, iban, bic,
                    street, postal_code, city, country_code, billing_email, website,
                    industry, rating, tags_json, notes, created_at, updated_at
                ) VALUES (?, 'organization', 'Hetzner Cloud Infrastructure GmbH', 'GmbH', 0, 1, 0,
                    'active', ?, 'DE812871812', 'standard_19', 14,
                    'Commerzbank Nürnberg', 'DE71 7604 0061 0123 4567 00', 'COBADEFFXXX',
                    'Industriestr. 25', '91710', 'Gunzenhausen', 'DE', 'billing@hetzner.com',
                    'https://www.hetzner.com', 'Cloud & Rechenzentrum', 5,
                    '["Lieferant", "Server", "GPU-Cluster"]',
                    'Primärer Infrastruktur-Lieferant für Archon Dedicated Nodes.', ?, ?)
            """, ("ent-hetzner", cred_1, now, now))

            # 3. LinkedIn-Lead / Netzwerk-Kontakt (ohne Debitoren-Nr.)
            conn.execute("""
                INSERT INTO crm_entities (
                    id, entity_type, display_name, legal_form, is_customer, is_supplier, is_partner,
                    status, street, postal_code, city, country_code, website,
                    industry, rating, tags_json, notes, created_at, updated_at
                ) VALUES ('ent-velox', 'organization', 'Velox MedTech Solutions GmbH', 'GmbH', 0, 0, 1,
                    'lead', 'Sendlinger Str. 44', '80331', 'München', 'DE', 'https://velox-medtech.de',
                    'Medizintechnik / ISO 13485', 4, '["LinkedIn Lead", "AI Act", "MedTech"]',
                    'Interesse an Archon Compliance-Modul (ISO 13485 & EU AI Act).', ?, ?)
            """, (now, now))

            conn.execute("""
                INSERT INTO crm_contacts (
                    id, entity_id, salutation, first_name, last_name, full_name, role_title,
                    department, is_primary, is_billing_recipient, email, phone_direct,
                    linkedin_url, connection_status, connected_since, rating, tags_json,
                    gdpr_opt_in_status
                ) VALUES (
                    'cnt-velox-1', 'ent-velox', 'Frau', 'lena', 'Vogel', 'Lena Vogel',
                    'VP Regulatory & Quality', 'QMS / Regulatory', 1, 1,
                    'l.vogel@velox-medtech.de', '+49 89 452190-10',
                    'https://www.linkedin.com/in/lena-vogel-qms', 'Vernetzt', '2026-09-18', 4,
                    '["LinkedIn Import", "MedTech"]', 'legitimate_interest'
                )
            """)

            # 4. Beispiel-Interaktionen (Timeline)
            conn.execute("""
                INSERT INTO crm_interactions (
                    id, entity_id, contact_id, channel, direction, external_msg_id,
                    sender_name, sender_email, subject, body_text, occurred_at
                ) VALUES (
                    'int-01', 'ent-nordstern', 'cnt-nordstern-1', 'email_in', 'inbound', 'seed_msg_01',
                    'Dr. Lukas Bergmann', 'l.bergmann@nordstern-digital.de',
                    'Freigabe Q4 Rollout Archon Enterprise Cluster',
                    'Hallo Michael, wir haben das Budget für den Q4-Ausbau freigegeben. Bitte schicke uns das aktualisierte Angebot inkl. Setup-Pauschale.',
                    ?
                )
            """, (today + " 09:15:00",))

            conn.execute("""
                INSERT INTO crm_interactions (
                    id, entity_id, contact_id, channel, direction, external_msg_id,
                    sender_name, sender_email, subject, body_text, occurred_at
                ) VALUES (
                    'int-02', 'ent-velox', 'cnt-velox-1', 'linkedin', 'outbound', 'seed_msg_02',
                    'Michael Keller', 'kontakt@archon-systems.de',
                    'LinkedIn Follow-up: Automatisierte ISO 13485 & AI Act Audits',
                    'Hallo Lena, vielen Dank für die Vernetzung! Wie besprochen sende ich dir gerne unsere Architektur-Übersicht für das regulatorische Dossier-Modul.',
                    ?
                )
            """, (today + " 10:05:00",))

            # 5. Artikelstamm (erp_items)
            items_seed = [
                (
                    "itm-01", f"ART-{self._next_sequence(conn, 'item')}", "saas",
                    "Archon OS Enterprise Node (Monatslizenz)",
                    "Dedizierter Agentic-OS-Cluster inkl. 57 Expertenprofilen, OmniRoute-Gateway & Security-Guard.",
                    "SaaS & Lizenzen", "Monat", 890.00, 145.00, 19.0, "monthly", "ent-hetzner", 0, 0, 0
                ),
                (
                    "itm-02", f"ART-{self._next_sequence(conn, 'item')}", "flat_rate",
                    "Onboarding & Custom RAG-Vault Integration",
                    "Schlüsselfertige Einrichtung des Mandanten-Wissensspeichers, DSGVO-Rollenkonzept und Team-Einweisung.",
                    " Implementierung", "Pauschal", 2400.00, 400.00, 19.0, "one_off", None, 0, 0, 0
                ),
                (
                    "itm-03", f"ART-{self._next_sequence(conn, 'item')}", "service",
                    "Senior AI Solution Architect (Tagessatz)",
                    "Architekturberatung, Prompt-Engineering nach ASD-STE100 und Custom-Skill-Entwicklung.",
                    "Consulting", "Tag", 1450.00, 0.00, 19.0, "one_off", None, 0, 0, 0
                ),
                (
                    "itm-04", f"ART-{self._next_sequence(conn, 'item')}", "product",
                    "Archon Edge AI Appliance (Local Inference Box)",
                    "Vorkonfigurierter Edge-Server (64 GB Unified Memory, NVMe RAID) für 100% lokale Air-Gapped LLMs.",
                    "IT-Hardware", "Stk.", 3490.00, 2150.00, 19.0, "one_off", "ent-hetzner", 1, 4.0, 2.0
                ),
            ]
            for itm in items_seed:
                conn.execute("""
                    INSERT INTO erp_items (
                        id, item_no, item_type, title, description, category, unit,
                        sales_price_net, purchase_price_net, tax_rate_pct, billing_interval,
                        supplier_entity_id, track_inventory, stock_qty, min_stock_qty
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, itm)

            # 6. Beispiel-Angebot (ANG) & Beispiel-Rechnung (RE)
            snapshot_nordstern = json.dumps({
                "display_name": "Nordstern Digital AG",
                "legal_form": "AG",
                "debtor_no": deb_1,
                "vat_id": "DE298410552",
                "contact_name": "Dr. Lukas Bergmann",
                "street": "Speicherstadt 18",
                "postal_code": "20457",
                "city": "Hamburg",
                "country_code": "DE"
            }, ensure_ascii=False)

            offer_no = self._format_doc_number(conn, "offer", company_id)
            conn.execute("""
                INSERT INTO erp_documents (
                    id, doc_type, doc_number, status, entity_id, contact_id,
                    recipient_snapshot_json, issue_date, service_date, due_date,
                    amount_net, tax_amount, amount_gross, currency, tax_regime, payment_terms_days,
                    notes
                ) VALUES (
                    'doc-offer-01', 'offer', ?, 'sent', 'ent-nordstern', 'cnt-nordstern-1',
                    ?, ?, ?, ?, 3290.00, 625.10, 3915.10, 'EUR', 'standard_19', 14,
                    'Angebot gültig für 30 Tage. Inkl. kostenfreiem Support im ersten Monat.'
                )
            """, (offer_no, snapshot_nordstern, today, today, due_14))

            conn.execute("""
                INSERT INTO erp_document_lines (
                    id, document_id, pos_no, item_id, item_no_snapshot, title, description,
                    quantity, unit, unit_price_net, discount_pct, tax_rate_pct,
                    line_net, line_tax, line_gross
                ) VALUES
                ('line-off-1', 'doc-offer-01', 1, 'itm-01', 'ART-1001',
                 'Archon OS Enterprise Node (Monatslizenz)',
                 'Dedizierter Agentic-OS-Cluster inkl. 57 Expertenprofilen',
                 1.0, 'Monat', 890.00, 0.0, 19.0, 890.00, 169.10, 1059.10),
                ('line-off-2', 'doc-offer-01', 2, 'itm-02', 'ART-1002',
                 'Onboarding & Custom RAG-Vault Integration',
                 'Schlüsselfertige Einrichtung des Mandanten-Wissensspeichers',
                 1.0, 'Pauschal', 2400.00, 0.0, 19.0, 2400.00, 456.00, 2856.00)
            """)

            inv_no = self._format_doc_number(conn, "invoice", company_id)
            conn.execute("""
                INSERT INTO erp_documents (
                    id, doc_type, doc_number, status, entity_id, contact_id, source_doc_id,
                    recipient_snapshot_json, issue_date, service_date, due_date,
                    amount_net, tax_amount, amount_gross, currency, tax_regime, payment_terms_days,
                    booked_at, notes
                ) VALUES (
                    'doc-inv-01', 'invoice', ?, 'booked', 'ent-nordstern', 'cnt-nordstern-2', 'doc-offer-01',
                    ?, ?, ?, ?, 1450.00, 275.50, 1725.50, 'EUR', 'standard_19', 14,
                    ?, 'Vielen Dank für Ihren Auftrag.'
                )
            """, (inv_no, snapshot_nordstern, today, today, due_14, now))

            conn.execute("""
                INSERT INTO erp_document_lines (
                    id, document_id, pos_no, item_id, item_no_snapshot, title, description,
                    quantity, unit, unit_price_net, discount_pct, tax_rate_pct,
                    line_net, line_tax, line_gross
                ) VALUES (
                    'line-inv-1', 'doc-inv-01', 1, 'itm-03', 'ART-1003',
                    'Senior AI Solution Architect (Tagessatz)',
                    'Architektur-Workshop & Sicherheits-Audit vor Ort',
                    1.0, 'Tag', 1450.00, 0.0, 19.0, 1450.00, 275.50, 1725.50
                )
            """)

    # =========================================================================
    # ÜBERSICHT / DASHBOARD-METRIKEN PRO MANDANT
    # =========================================================================

    def get_tenant_overview(self, company_id: Optional[str] = None) -> Dict[str, Any]:
        conn, cid = self._get_conn(company_id)
        try:
            total_entities = conn.execute("SELECT COUNT(*) FROM crm_entities WHERE status != 'archived'").fetchone()[0]
            customers_count = conn.execute("SELECT COUNT(*) FROM crm_entities WHERE is_customer = 1 AND status != 'archived'").fetchone()[0]
            suppliers_count = conn.execute("SELECT COUNT(*) FROM crm_entities WHERE is_supplier = 1 AND status != 'archived'").fetchone()[0]
            leads_count = conn.execute("SELECT COUNT(*) FROM crm_entities WHERE status = 'lead'").fetchone()[0]
            contacts_count = conn.execute("SELECT COUNT(*) FROM crm_contacts").fetchone()[0]
            items_count = conn.execute("SELECT COUNT(*) FROM erp_items WHERE is_active = 1").fetchone()[0]

            offers_open = conn.execute(
                "SELECT COUNT(*), COALESCE(SUM(amount_net), 0) FROM erp_documents WHERE doc_type = 'offer' AND status IN ('draft', 'sent')"
            ).fetchone()
            invoices_open = conn.execute(
                "SELECT COUNT(*), COALESCE(SUM(amount_gross), 0) FROM erp_documents WHERE doc_type = 'invoice' AND status IN ('booked', 'sent', 'overdue')"
            ).fetchone()
            invoices_paid = conn.execute(
                "SELECT COUNT(*), COALESCE(SUM(amount_gross), 0) FROM erp_documents WHERE doc_type = 'invoice' AND status = 'paid'"
            ).fetchone()

            sync_row = conn.execute("SELECT * FROM erp_sync_config WHERE id = 1").fetchone()

            return {
                "company_id": cid,
                "db_path": os.path.relpath(get_tenant_db_path(cid), WORKSPACE_DIR).replace(os.sep, "/"),
                "counts": {
                    "entities": total_entities,
                    "customers": customers_count,
                    "suppliers": suppliers_count,
                    "leads": leads_count,
                    "contacts": contacts_count,
                    "items": items_count,
                    "open_offers": offers_open[0],
                    "open_offers_volume_net": round(float(offers_open[1]), 2),
                    "open_invoices": invoices_open[0],
                    "open_invoices_volume_gross": round(float(invoices_open[1]), 2),
                    "paid_invoices": invoices_paid[0],
                    "paid_invoices_volume_gross": round(float(invoices_paid[1]), 2),
                },
                "sync_config": dict(sync_row) if sync_row else {}
            }
        finally:
            conn.close()

    # =========================================================================
    # 1. ADRESSEN & CRM (crm_entities, crm_contacts, crm_interactions)
    # =========================================================================

    def list_entities(
        self,
        company_id: Optional[str] = None,
        role_filter: str = "all",
        search: str = "",
        status: str = ""
    ) -> Dict[str, Any]:
        conn, cid = self._get_conn(company_id)
        try:
            clauses = ["e.status != 'archived'"]
            params: List[Any] = []

            rf = (role_filter or "all").lower()
            if rf == "customers":
                clauses.append("e.is_customer = 1")
            elif rf == "suppliers":
                clauses.append("e.is_supplier = 1")
            elif rf == "leads":
                clauses.append("e.status = 'lead'")
            elif rf == "network":
                clauses.append("(e.is_partner = 1 OR (e.is_customer = 0 AND e.is_supplier = 0))")

            if status:
                clauses.append("e.status = ?")
                params.append(status)

            if search and search.strip():
                q = f"%{search.strip()}%"
                clauses.append("""(
                    e.display_name LIKE ? OR
                    e.city LIKE ? OR
                    e.debtor_no LIKE ? OR
                    e.creditor_no LIKE ? OR
                    e.industry LIKE ? OR
                    e.tags_json LIKE ? OR
                    EXISTS (
                        SELECT 1 FROM crm_contacts c
                        WHERE c.entity_id = e.id
                        AND (c.full_name LIKE ? OR c.email LIKE ? OR c.role_title LIKE ?)
                    )
                )""")
                params.extend([q, q, q, q, q, q, q, q, q])

            where_sql = " AND ".join(clauses)
            rows = conn.execute(f"""
                SELECT e.*,
                    (SELECT COUNT(*) FROM crm_contacts c WHERE c.entity_id = e.id) AS contacts_count,
                    (SELECT COUNT(*) FROM crm_interactions i WHERE i.entity_id = e.id) AS interactions_count,
                    (SELECT COALESCE(SUM(d.amount_gross), 0) FROM erp_documents d WHERE d.entity_id = e.id AND d.doc_type = 'invoice' AND d.status != 'cancelled') AS revenue_gross
                FROM crm_entities e
                WHERE {where_sql}
                ORDER BY e.rating DESC, e.updated_at DESC
            """, params).fetchall()

            # P-05: Batch-Query fuer Primary Contacts vermeidet N+1 SELECTs
            entity_ids = [r["id"] for r in rows]
            primary_contacts = {}
            if entity_ids:
                placeholders = ",".join("?" for _ in entity_ids)
                contact_rows = conn.execute(f"""
                    SELECT entity_id, id, full_name, role_title, email, phone_direct, linkedin_url, connection_status, rating
                    FROM (
                        SELECT entity_id, id, full_name, role_title, email, phone_direct, linkedin_url, connection_status, rating,
                               ROW_NUMBER() OVER (PARTITION BY entity_id ORDER BY is_primary DESC, rating DESC) as rn
                        FROM crm_contacts
                        WHERE entity_id IN ({placeholders})
                    )
                    WHERE rn = 1
                """, entity_ids).fetchall()
                for cr in contact_rows:
                    cd = dict(cr)
                    cd.pop("rn", None)
                    eid = cd.pop("entity_id")
                    primary_contacts[eid] = cd

            items = []
            for r in rows:
                d = dict(r)
                try:
                    d["tags"] = json.loads(d.get("tags_json") or "[]")
                except Exception:
                    d["tags"] = []

                d["primary_contact"] = primary_contacts.get(d["id"])
                items.append(d)

            return {
                "company_id": cid,
                "total": len(items),
                "items": items
            }
        finally:
            conn.close()

    def get_entity_detail(self, entity_id: str, company_id: Optional[str] = None) -> Optional[Dict[str, Any]]:
        conn, cid = self._get_conn(company_id)
        try:
            row = conn.execute("SELECT * FROM crm_entities WHERE id = ?", (entity_id,)).fetchone()
            if not row:
                return None
            entity = dict(row)
            try:
                entity["tags"] = json.loads(entity.get("tags_json") or "[]")
            except Exception:
                entity["tags"] = []

            contacts = [
                dict(c) for c in conn.execute(
                    "SELECT * FROM crm_contacts WHERE entity_id = ? ORDER BY is_primary DESC, is_billing_recipient DESC, last_name ASC",
                    (entity_id,)
                ).fetchall()
            ]
            for c in contacts:
                try:
                    c["tags"] = json.loads(c.get("tags_json") or "[]")
                except Exception:
                    c["tags"] = []

            interactions = [
                dict(i) for i in conn.execute(
                    "SELECT * FROM crm_interactions WHERE entity_id = ? ORDER BY occurred_at DESC LIMIT 100",
                    (entity_id,)
                ).fetchall()
            ]

            documents = [
                dict(doc) for doc in conn.execute(
                    "SELECT * FROM erp_documents WHERE entity_id = ? ORDER BY issue_date DESC, created_at DESC",
                    (entity_id,)
                ).fetchall()
            ]

            return {
                "company_id": cid,
                "entity": entity,
                "contacts": contacts,
                "interactions": interactions,
                "documents": documents
            }
        finally:
            conn.close()

    @staticmethod
    def validate_vat_id(vat_id: Optional[str]) -> str:
        """Validiert und normalisiert eine EU-/DE-USt-IdNr. (z. B. DE123456789, ATU12345678)."""
        cleaned = re.sub(r"\s+", "", str(vat_id or "")).upper()
        if not cleaned:
            return ""
        if cleaned.startswith("DE"):
            if not re.fullmatch(r"DE\d{9}", cleaned):
                raise ValueError(f"Ungültige deutsche USt-IdNr. '{vat_id}': Erwartet DE + 9 Ziffern (z. B. DE123456789).")
            return cleaned
        if cleaned.startswith("AT"):
            if not re.fullmatch(r"ATU\d{8}", cleaned):
                raise ValueError(f"Ungültige österreichische UID '{vat_id}': Erwartet ATU + 8 Ziffern.")
            return cleaned
        if not re.fullmatch(r"(?:[A-Z]{2}[A-Z0-9]{4,14}|CHE\d{9}(?:MWST|TVA|IVA)?)", cleaned):
            raise ValueError(f"Ungültige USt-IdNr. '{vat_id}': Entspricht nicht dem EU-/CH-Format.")
        return cleaned

    def save_entity(self, payload: Dict[str, Any], company_id: Optional[str] = None) -> Dict[str, Any]:
        conn, cid = self._get_conn(company_id)
        try:
            eid = payload.get("id") or f"ent-{uuid.uuid4().hex[:8]}"
            existing = conn.execute("SELECT * FROM crm_entities WHERE id = ?", (eid,)).fetchone()
            existing_dict: Dict[str, Any] = dict(existing) if existing else {}

            if "vat_id" in payload:
                validated_vat_id = self.validate_vat_id(payload.get("vat_id"))
            else:
                validated_vat_id = str(existing_dict.get("vat_id", "") or "")

            is_customer = 1 if payload.get("is_customer", existing_dict.get("is_customer", 0)) else 0
            is_supplier = 1 if payload.get("is_supplier", existing_dict.get("is_supplier", 0)) else 0
            is_partner = 1 if payload.get("is_partner", existing_dict.get("is_partner", 0)) else 0

            debtor_no = payload.get("debtor_no") or existing_dict.get("debtor_no")
            creditor_no = payload.get("creditor_no") or existing_dict.get("creditor_no")

            with conn:
                # Automatische DATEV-Nummernvergabe bei Aktivierung der Rolle
                if is_customer and not debtor_no:
                    debtor_no = str(self._next_sequence(conn, "debtor"))
                if is_supplier and not creditor_no:
                    creditor_no = str(self._next_sequence(conn, "creditor"))

                tags = payload.get("tags")
                if isinstance(tags, list):
                    tags_json = json.dumps(tags, ensure_ascii=False)
                elif isinstance(tags, str) and tags.strip():
                    tags_json = json.dumps([t.strip() for t in tags.split(",") if t.strip()], ensure_ascii=False)
                else:
                    tags_json = existing_dict.get("tags_json", "[]")

                status = payload.get("status", existing_dict.get("status", "lead"))
                if (is_customer or is_supplier) and status == "lead" and "status" not in payload:
                    status = "active"

                now = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")

                conn.execute("""
                    INSERT INTO crm_entities (
                        id, entity_type, display_name, legal_form,
                        is_customer, is_supplier, is_partner, status,
                        debtor_no, creditor_no, vat_id, tax_number, tax_regime,
                        registry_court, registry_number, payment_terms_days,
                        skonto_pct, skonto_days, currency, credit_limit, dunning_block,
                        bank_name, iban, bic, sepa_mandate_ref,
                        street, postal_code, city, country_code,
                        billing_email, phone_main, website, industry, leitweg_id,
                        rating, tags_json, notes, created_at, updated_at
                    ) VALUES (
                        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
                    )
                    ON CONFLICT(id) DO UPDATE SET
                        entity_type=excluded.entity_type,
                        display_name=excluded.display_name,
                        legal_form=excluded.legal_form,
                        is_customer=excluded.is_customer,
                        is_supplier=excluded.is_supplier,
                        is_partner=excluded.is_partner,
                        status=excluded.status,
                        debtor_no=excluded.debtor_no,
                        creditor_no=excluded.creditor_no,
                        vat_id=excluded.vat_id,
                        tax_number=excluded.tax_number,
                        tax_regime=excluded.tax_regime,
                        registry_court=excluded.registry_court,
                        registry_number=excluded.registry_number,
                        payment_terms_days=excluded.payment_terms_days,
                        skonto_pct=excluded.skonto_pct,
                        skonto_days=excluded.skonto_days,
                        currency=excluded.currency,
                        credit_limit=excluded.credit_limit,
                        dunning_block=excluded.dunning_block,
                        bank_name=excluded.bank_name,
                        iban=excluded.iban,
                        bic=excluded.bic,
                        sepa_mandate_ref=excluded.sepa_mandate_ref,
                        street=excluded.street,
                        postal_code=excluded.postal_code,
                        city=excluded.city,
                        country_code=excluded.country_code,
                        billing_email=excluded.billing_email,
                        phone_main=excluded.phone_main,
                        website=excluded.website,
                        industry=excluded.industry,
                        leitweg_id=excluded.leitweg_id,
                        rating=excluded.rating,
                        tags_json=excluded.tags_json,
                        notes=excluded.notes,
                        updated_at=excluded.updated_at
                """, (
                    eid,
                    payload.get("entity_type", existing_dict.get("entity_type", "organization")),
                    payload.get("display_name", existing_dict.get("display_name", "Neue Adresse")).strip(),
                    payload.get("legal_form", existing_dict.get("legal_form", "")),
                    is_customer,
                    is_supplier,
                    is_partner,
                    status,
                    debtor_no,
                    creditor_no,
                    validated_vat_id,
                    payload.get("tax_number", existing_dict.get("tax_number", "")),
                    payload.get("tax_regime", existing_dict.get("tax_regime", "standard_19")),
                    payload.get("registry_court", existing_dict.get("registry_court", "")),
                    payload.get("registry_number", existing_dict.get("registry_number", "")),
                    int(payload.get("payment_terms_days", existing_dict.get("payment_terms_days", 14))),
                    float(payload.get("skonto_pct", existing_dict.get("skonto_pct", 0.0))),
                    int(payload.get("skonto_days", existing_dict.get("skonto_days", 0))),
                    payload.get("currency", existing_dict.get("currency", "EUR")),
                    float(payload.get("credit_limit", existing_dict.get("credit_limit", 0.0))),
                    1 if payload.get("dunning_block", existing_dict.get("dunning_block", 0)) else 0,
                    payload.get("bank_name", existing_dict.get("bank_name", "")),
                    payload.get("iban", existing_dict.get("iban", "")),
                    payload.get("bic", existing_dict.get("bic", "")),
                    payload.get("sepa_mandate_ref", existing_dict.get("sepa_mandate_ref", "")),
                    payload.get("street", existing_dict.get("street", "")),
                    payload.get("postal_code", existing_dict.get("postal_code", "")),
                    payload.get("city", existing_dict.get("city", "")),
                    payload.get("country_code", existing_dict.get("country_code", "DE")),
                    payload.get("billing_email", existing_dict.get("billing_email", "")),
                    payload.get("phone_main", existing_dict.get("phone_main", "")),
                    payload.get("website", existing_dict.get("website", "")),
                    payload.get("industry", existing_dict.get("industry", "")),
                    payload.get("leitweg_id", existing_dict.get("leitweg_id", "")),
                    int(payload.get("rating", existing_dict.get("rating", 0))),
                    tags_json,
                    payload.get("notes", existing_dict.get("notes", "")),
                    existing_dict.get("created_at", now),
                    now
                ))

            # Optional: Direkt mitgelieferten Hauptansprechpartner anlegen/aktualisieren
            if isinstance(payload.get("primary_contact"), dict):
                cp = dict(payload["primary_contact"])
                cp["entity_id"] = eid
                cp.setdefault("is_primary", 1)
                if cp.get("last_name") or cp.get("full_name"):
                    self.save_contact(cp, company_id=cid)

            # Nach dem erfolgreichen Upsert existiert der Datensatz garantiert;
            # get_entity_detail ist Optional, cast ist hier ein reiner Typ-Hinweis.
            return cast(Dict[str, Any], self.get_entity_detail(eid, company_id=cid))
        finally:
            conn.close()

    def save_contact(self, payload: Dict[str, Any], company_id: Optional[str] = None) -> Dict[str, Any]:
        conn, cid = self._get_conn(company_id)
        try:
            cnt_id = payload.get("id") or f"cnt-{uuid.uuid4().hex[:8]}"
            existing = conn.execute("SELECT * FROM crm_contacts WHERE id = ?", (cnt_id,)).fetchone()
            ex: Dict[str, Any] = dict(existing) if existing else {}

            first_name = payload.get("first_name", ex.get("first_name", "")).strip()
            last_name = payload.get("last_name", ex.get("last_name", "")).strip()
            full_name = payload.get("full_name", "").strip()
            if not full_name:
                full_name = f"{first_name} {last_name}".strip() or "Unbenannter Kontakt"
            if not last_name:
                parts = full_name.split(" ")
                last_name = parts[-1]
                first_name = " ".join(parts[:-1])

            # D03/HIGH (F012): ein explizit NULL gesetztes entity_id darf eine
            # bestehende Firmenverknuepfung nicht loeschen (PocketBase-Sync!).
            entity_id = payload.get("entity_id")
            if entity_id is None or entity_id == "":
                entity_id = ex.get("entity_id")
            is_primary_raw = payload.get("is_primary", ex.get("is_primary", 0))
            # None bleibt None -> COALESCE in SQL behaelt den Bestandswert.
            is_primary = None if is_primary_raw is None else (1 if is_primary_raw else 0)
            is_billing = 1 if payload.get("is_billing_recipient", ex.get("is_billing_recipient", 0)) else 0

            tags = payload.get("tags")
            if isinstance(tags, list):
                tags_json = json.dumps(tags, ensure_ascii=False)
            else:
                tags_json = ex.get("tags_json", "[]")

            now = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")

            with conn:
                if is_primary and entity_id:
                    conn.execute("UPDATE crm_contacts SET is_primary = 0 WHERE entity_id = ?", (entity_id,))

                conn.execute("""
                    INSERT INTO crm_contacts (
                        id, entity_id, salutation, first_name, last_name, full_name,
                        role_title, department, is_primary, is_billing_recipient,
                        email, phone_direct, phone_mobile, linkedin_url,
                        connection_status, connected_since, rating, tags_json,
                        gdpr_opt_in_status, gdpr_opt_in_date, pocketbase_id, notes,
                        created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET
                        entity_id=COALESCE(excluded.entity_id, crm_contacts.entity_id),
                        salutation=excluded.salutation,
                        first_name=excluded.first_name,
                        last_name=excluded.last_name,
                        full_name=excluded.full_name,
                        role_title=excluded.role_title,
                        department=excluded.department,
                        is_primary=COALESCE(excluded.is_primary, crm_contacts.is_primary),
                        is_billing_recipient=excluded.is_billing_recipient,
                        email=excluded.email,
                        phone_direct=excluded.phone_direct,
                        phone_mobile=excluded.phone_mobile,
                        linkedin_url=excluded.linkedin_url,
                        connection_status=excluded.connection_status,
                        connected_since=excluded.connected_since,
                        rating=excluded.rating,
                        tags_json=excluded.tags_json,
                        gdpr_opt_in_status=excluded.gdpr_opt_in_status,
                        gdpr_opt_in_date=excluded.gdpr_opt_in_date,
                        pocketbase_id=COALESCE(excluded.pocketbase_id, crm_contacts.pocketbase_id),
                        notes=excluded.notes,
                        updated_at=excluded.updated_at
                """, (
                    cnt_id,
                    entity_id,
                    payload.get("salutation", ex.get("salutation", "")),
                    first_name,
                    last_name,
                    full_name,
                    payload.get("role_title", ex.get("role_title", "")),
                    payload.get("department", ex.get("department", "")),
                    is_primary,
                    is_billing,
                    payload.get("email", ex.get("email", "")),
                    payload.get("phone_direct", ex.get("phone_direct", "")),
                    payload.get("phone_mobile", ex.get("phone_mobile", "")),
                    payload.get("linkedin_url", ex.get("linkedin_url", "")),
                    payload.get("connection_status", ex.get("connection_status", "Vernetzt")),
                    payload.get("connected_since", ex.get("connected_since", "")),
                    int(payload.get("rating", ex.get("rating", 0))),
                    tags_json,
                    payload.get("gdpr_opt_in_status", ex.get("gdpr_opt_in_status", "legitimate_interest")),
                    payload.get("gdpr_opt_in_date", ex.get("gdpr_opt_in_date", "")),
                    payload.get("pocketbase_id", ex.get("pocketbase_id")),
                    payload.get("notes", ex.get("notes", "")),
                    ex.get("created_at", now),
                    now
                ))

            row = conn.execute("SELECT * FROM crm_contacts WHERE id = ?", (cnt_id,)).fetchone()
            return dict(row) if row else {}
        finally:
            conn.close()

    def add_interaction(self, payload: Dict[str, Any], company_id: Optional[str] = None) -> Dict[str, Any]:
        conn, cid = self._get_conn(company_id)
        try:
            iid = payload.get("id") or f"int-{uuid.uuid4().hex[:8]}"
            ext_id = payload.get("external_msg_id") or f"manual_{iid}"
            occurred_at = payload.get("occurred_at") or datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            entity_id = payload.get("entity_id")
            contact_id = payload.get("contact_id")

            # D03/HIGH: INSERT OR IGNORE verwarf eine neue Interaktion bei
            # Kollision von external_msg_id still und gab die ALTE Zeile als
            # Erfolg zurück — abweichender Betreff/Text ging verloren.
            existing = conn.execute(
                "SELECT * FROM crm_interactions WHERE external_msg_id = ?", (ext_id,)
            ).fetchone()
            if existing is not None:
                old = dict(existing)
                new_fields = {
                    "subject": payload.get("subject", "Notiz / Interaktion"),
                    "body_text": payload.get("body_text", ""),
                    "sender_name": payload.get("sender_name", "Archon User"),
                    "channel": payload.get("channel", "note"),
                }
                if all(str(old.get(k) or "") == str(v or "") for k, v in new_fields.items()):
                    return old  # idempotent
                raise ValueError(
                    f"Abweichender Inhalt bei vorhandener external_msg_id {ext_id} — "
                    "Interaktion nicht überschrieben (DATENVERLUST verhindert)."
                )

            with conn:
                conn.execute("""
                    INSERT INTO crm_interactions (
                        id, entity_id, contact_id, channel, direction, external_msg_id,
                        sender_name, sender_email, subject, body_text, security_status, occurred_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (
                    iid,
                    entity_id,
                    contact_id,
                    payload.get("channel", "note"),
                    payload.get("direction", "outbound"),
                    ext_id,
                    payload.get("sender_name", "Archon User"),
                    payload.get("sender_email", ""),
                    payload.get("subject", "Notiz / Interaktion"),
                    payload.get("body_text", ""),
                    payload.get("security_status", "safe"),
                    occurred_at
                ))
            row = conn.execute("SELECT * FROM crm_interactions WHERE external_msg_id = ?", (ext_id,)).fetchone()
            return dict(row) if row else {}
        finally:
            conn.close()

    # =========================================================================
    # 2. ARTIKEL & LEISTUNGEN (erp_items)
    # =========================================================================

    @staticmethod
    def _enrich_item_margins(item: Dict[str, Any]) -> Dict[str, Any]:
        vk = float(item.get("sales_price_net") or 0.0)
        ek = float(item.get("purchase_price_net") or 0.0)
        margin_eur = round(vk - ek, 2)
        margin_pct = round((margin_eur / vk) * 100.0, 1) if vk > 0 else 0.0
        item["margin_eur"] = margin_eur
        item["margin_pct"] = margin_pct
        item["sales_price_gross"] = round(vk * (1.0 + float(item.get("tax_rate_pct") or 19.0) / 100.0), 2)
        return item

    def list_items(
        self,
        company_id: Optional[str] = None,
        item_type: str = "all",
        search: str = ""
    ) -> Dict[str, Any]:
        conn, cid = self._get_conn(company_id)
        try:
            clauses = ["i.is_active = 1"]
            params: List[Any] = []

            if item_type and item_type != "all":
                clauses.append("i.item_type = ?")
                params.append(item_type)

            if search and search.strip():
                q = f"%{search.strip()}%"
                clauses.append("(i.item_no LIKE ? OR i.title LIKE ? OR i.description LIKE ? OR i.category LIKE ?)")
                params.extend([q, q, q, q])

            where_sql = " AND ".join(clauses)
            rows = conn.execute(f"""
                SELECT i.*, e.display_name AS supplier_name, e.creditor_no AS supplier_creditor_no
                FROM erp_items i
                LEFT JOIN crm_entities e ON i.supplier_entity_id = e.id
                WHERE {where_sql}
                ORDER BY i.item_no ASC
            """, params).fetchall()

            items = [self._enrich_item_margins(dict(r)) for r in rows]
            return {"company_id": cid, "total": len(items), "items": items}
        finally:
            conn.close()

    def save_item(self, payload: Dict[str, Any], company_id: Optional[str] = None) -> Dict[str, Any]:
        conn, cid = self._get_conn(company_id)
        try:
            iid = payload.get("id") or f"itm-{uuid.uuid4().hex[:8]}"
            existing = conn.execute("SELECT * FROM erp_items WHERE id = ?", (iid,)).fetchone()
            ex: Dict[str, Any] = dict(existing) if existing else {}

            item_no = (payload.get("item_no") or ex.get("item_no") or "").strip()
            now = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")

            with conn:
                if not item_no:
                    seq = self._next_sequence(conn, "item")
                    item_no = f"ART-{seq}"

                conn.execute("""
                    INSERT INTO erp_items (
                        id, item_no, item_type, title, description, category, unit,
                        sales_price_net, purchase_price_net, tax_rate_pct, currency,
                        billing_interval, supplier_entity_id, track_inventory,
                        stock_qty, min_stock_qty, is_active, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET
                        item_no=excluded.item_no,
                        item_type=excluded.item_type,
                        title=excluded.title,
                        description=excluded.description,
                        category=excluded.category,
                        unit=excluded.unit,
                        sales_price_net=excluded.sales_price_net,
                        purchase_price_net=excluded.purchase_price_net,
                        tax_rate_pct=excluded.tax_rate_pct,
                        currency=excluded.currency,
                        billing_interval=excluded.billing_interval,
                        supplier_entity_id=excluded.supplier_entity_id,
                        track_inventory=excluded.track_inventory,
                        stock_qty=excluded.stock_qty,
                        min_stock_qty=excluded.min_stock_qty,
                        is_active=excluded.is_active,
                        updated_at=excluded.updated_at
                """, (
                    iid,
                    item_no,
                    payload.get("item_type", ex.get("item_type", "service")),
                    payload.get("title", ex.get("title", "Neuer Artikel")).strip(),
                    payload.get("description", ex.get("description", "")),
                    payload.get("category", ex.get("category", "Consulting")),
                    payload.get("unit", ex.get("unit", "Std.")),
                    float(payload.get("sales_price_net", ex.get("sales_price_net", 0.0))),
                    float(payload.get("purchase_price_net", ex.get("purchase_price_net", 0.0))),
                    float(payload.get("tax_rate_pct", ex.get("tax_rate_pct", 19.0))),
                    payload.get("currency", ex.get("currency", "EUR")),
                    payload.get("billing_interval", ex.get("billing_interval", "one_off")),
                    payload.get("supplier_entity_id") or ex.get("supplier_entity_id"),
                    1 if payload.get("track_inventory", ex.get("track_inventory", 0)) else 0,
                    float(payload.get("stock_qty", ex.get("stock_qty", 0.0))),
                    float(payload.get("min_stock_qty", ex.get("min_stock_qty", 0.0))),
                    int(payload.get("is_active", ex.get("is_active", 1))),
                    ex.get("created_at", now),
                    now
                ))

            row = conn.execute("SELECT * FROM erp_items WHERE id = ?", (iid,)).fetchone()
            return self._enrich_item_margins(dict(row)) if row else {}
        finally:
            conn.close()

    # =========================================================================
    # 3. BELEGE & VORGÄNGE (erp_documents & erp_document_lines)
    # =========================================================================

    def list_documents(
        self,
        company_id: Optional[str] = None,
        doc_type: Optional[str] = None,
        status: Optional[str] = None,
        entity_id: Optional[str] = None
    ) -> Dict[str, Any]:
        conn, cid = self._get_conn(company_id)
        try:
            clauses = ["1=1"]
            params: List[Any] = []

            if doc_type and doc_type != "all":
                clauses.append("d.doc_type = ?")
                params.append(doc_type)
            if status and status != "all":
                clauses.append("d.status = ?")
                params.append(status)
            if entity_id:
                clauses.append("d.entity_id = ?")
                params.append(entity_id)

            where_sql = " AND ".join(clauses)
            rows = conn.execute(f"""
                SELECT d.*, e.display_name AS entity_name, e.debtor_no, e.dunning_block
                FROM erp_documents d
                LEFT JOIN crm_entities e ON d.entity_id = e.id
                WHERE {where_sql}
                ORDER BY d.issue_date DESC, d.created_at DESC
            """, params).fetchall()

            # P-05: Batch-Query fuer Document-Lines vermeidet N+1 SELECTs
            doc_ids = [r["id"] for r in rows]
            lines_by_doc = collections.defaultdict(list)
            if doc_ids:
                placeholders = ",".join("?" for _ in doc_ids)
                lines = conn.execute(
                    f"SELECT * FROM erp_document_lines WHERE document_id IN ({placeholders}) ORDER BY pos_no ASC",
                    doc_ids
                ).fetchall()
                for line_row in lines:
                    ld = dict(line_row)
                    lines_by_doc[ld["document_id"]].append(ld)

            docs = []
            for r in rows:
                d = dict(r)
                try:
                    d["recipient_snapshot"] = json.loads(d.get("recipient_snapshot_json") or "{}")
                except Exception:
                    d["recipient_snapshot"] = {}
                d["lines"] = lines_by_doc.get(d["id"], [])
                docs.append(d)

            return {"company_id": cid, "total": len(docs), "items": docs}
        finally:
            conn.close()

    def get_document(self, doc_id: str, company_id: Optional[str] = None) -> Optional[Dict[str, Any]]:
        conn, cid = self._get_conn(company_id)
        try:
            row = conn.execute("""
                SELECT d.*, e.display_name AS entity_name, e.debtor_no, e.dunning_block
                FROM erp_documents d
                LEFT JOIN crm_entities e ON d.entity_id = e.id
                WHERE d.id = ?
            """, (doc_id,)).fetchone()
            if not row:
                return None
            d = dict(row)
            try:
                d["recipient_snapshot"] = json.loads(d.get("recipient_snapshot_json") or "{}")
            except Exception:
                d["recipient_snapshot"] = {}
            lines = conn.execute(
                "SELECT * FROM erp_document_lines WHERE document_id = ? ORDER BY pos_no ASC",
                (doc_id,)
            ).fetchall()
            d["lines"] = [dict(line_row) for line_row in lines]
            if "source_doc_id" in d:
                storno_row = conn.execute(
                    "SELECT id, doc_number FROM erp_documents WHERE doc_type = 'credit_note' AND source_doc_id = ? ORDER BY created_at DESC LIMIT 1",
                    (doc_id,),
                ).fetchone()
                if storno_row:
                    d["cancellation_doc_id"] = storno_row["id"]
                    d["cancellation_doc_number"] = storno_row["doc_number"]
            return d
        finally:
            conn.close()

    def _create_storno_credit_note(
        self,
        conn: sqlite3.Connection,
        src_doc: Dict[str, Any],
        reason: str = "",
        company_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Erzeugt einen GoBD-konformen Stornobeleg (credit_note / Typ 381) als Gegenbuchung."""
        existing_storno = conn.execute(
            "SELECT id, doc_number FROM erp_documents WHERE doc_type = 'credit_note' AND source_doc_id = ? LIMIT 1",
            (src_doc["id"],),
        ).fetchone()
        if existing_storno:
            return {"id": existing_storno["id"], "doc_number": existing_storno["doc_number"]}

        src_lines = conn.execute(
            "SELECT * FROM erp_document_lines WHERE document_id = ? ORDER BY pos_no ASC",
            (src_doc["id"],),
        ).fetchall()
        now = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        today = datetime.date.today().isoformat()
        storno_id = f"doc-{uuid.uuid4().hex[:8]}"
        storno_num = self._format_doc_number(conn, "credit_note", company_id)
        src_num = str(src_doc.get("doc_number") or src_doc["id"])
        note_prefix = f"Stornobeleg (Gegenbuchung) zu {src_num}"
        if reason:
            note_prefix += f" — Grund: {reason}"

        amt_net = -abs(float(src_doc.get("amount_net") or 0.0))
        tax_amt = -abs(float(src_doc.get("tax_amount") or 0.0))
        amt_gross = -abs(float(src_doc.get("amount_gross") or 0.0))

        conn.execute(
            """
            INSERT INTO erp_documents (
                id, doc_type, doc_number, status, entity_id, contact_id,
                source_doc_id, deal_id, contract_id, recipient_snapshot_json,
                issue_date, service_date, due_date,
                amount_net, tax_amount, amount_gross, currency,
                tax_regime, payment_terms_days, notes, booked_at, created_at, updated_at
            ) VALUES (?, 'credit_note', ?, 'booked', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                storno_id,
                storno_num,
                src_doc["entity_id"],
                src_doc.get("contact_id"),
                src_doc["id"],
                src_doc.get("deal_id"),
                src_doc.get("contract_id"),
                src_doc.get("recipient_snapshot_json") or "{}",
                today,
                src_doc.get("service_date") or today,
                today,
                round(amt_net, 2),
                round(tax_amt, 2),
                round(amt_gross, 2),
                src_doc.get("currency") or "EUR",
                src_doc.get("tax_regime") or "standard_19",
                int(src_doc.get("payment_terms_days") or 14),
                note_prefix,
                now,
                now,
                now,
            ),
        )
        for idx, r in enumerate(src_lines, start=1):
            ln = dict(r)
            qty = -abs(float(ln.get("quantity") or 1.0))
            line_net = -abs(float(ln.get("line_net") or 0.0))
            line_tax = -abs(float(ln.get("line_tax") or 0.0))
            line_gross = -abs(float(ln.get("line_gross") or 0.0))
            conn.execute(
                """
                INSERT INTO erp_document_lines (
                    id, document_id, pos_no, item_id, item_no_snapshot,
                    title, description, quantity, unit, unit_price_net,
                    discount_pct, tax_rate_pct, line_net, line_tax, line_gross
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    f"dl-{uuid.uuid4().hex[:8]}",
                    storno_id,
                    int(ln.get("pos_no") or idx),
                    ln.get("item_id"),
                    ln.get("item_no_snapshot") or "",
                    ln.get("title") or "Stornoposition",
                    ln.get("description") or "",
                    qty,
                    ln.get("unit") or "Stk.",
                    abs(float(ln.get("unit_price_net") or 0.0)),
                    float(ln.get("discount_pct") or 0.0),
                    float(ln.get("tax_rate_pct") or 0.0),
                    round(line_net, 2),
                    round(line_tax, 2),
                    round(line_gross, 2),
                ),
            )
        return {"id": storno_id, "doc_number": storno_num}

    def _apply_inventory_stock_delta(self, conn: sqlite3.Connection, doc_id: str, sign: int) -> None:
        """Passt Lagerbestände (`stock_qty`) für Artikel mit `track_inventory = 1` atomar an (-1 Abbuchung, +1 Storno)."""
        lines = conn.execute(
            "SELECT item_id, quantity FROM erp_document_lines WHERE document_id = ? AND item_id IS NOT NULL",
            (doc_id,),
        ).fetchall()
        for row in lines:
            qty = float(row["quantity"] or 0.0)
            if qty <= 0:
                continue
            conn.execute(
                """
                UPDATE erp_items
                SET stock_qty = stock_qty + ?, updated_at = CURRENT_TIMESTAMP
                WHERE id = ? AND track_inventory = 1
                """,
                (round(sign * qty, 4), row["item_id"]),
            )
        conn.execute(
            "UPDATE erp_documents SET stock_deducted = ? WHERE id = ?",
            (1 if sign < 0 else 0, doc_id),
        )

    def save_document(self, payload: Dict[str, Any], company_id: Optional[str] = None) -> Dict[str, Any]:
        conn, cid = self._get_conn(company_id)
        try:
            doc_id = payload.get("id") or f"doc-{uuid.uuid4().hex[:8]}"
            existing = conn.execute("SELECT * FROM erp_documents WHERE id = ?", (doc_id,)).fetchone()
            ex: Dict[str, Any] = dict(existing) if existing else {}

            # GoBD-Unveränderbarkeitsschutz: Gebuchte, versendete, bezahlte oder stornierte Belege dürfen nicht zurück
            # in den Entwurf und ändern keine Positionen/Beträge/Stammdaten mehr in-place.
            if ex and (ex.get("status") in ("booked", "sent", "paid", "cancelled") or ex.get("booked_at")):
                cur_status = ex.get("status")
                new_status = payload.get("status", cur_status)
                if new_status == "draft":
                    raise ValueError(f"GoBD-Verstoß: Ein festgeschriebener Beleg ('{cur_status}') darf nicht zurück in den Entwurf ('draft') gesetzt werden.")
                if cur_status == "paid" and new_status != "paid":
                    raise ValueError(f"GoBD-Verstoß: Ein bezahlter Beleg darf nicht auf '{new_status}' zurückgesetzt werden.")
                if cur_status == "cancelled" and new_status != "cancelled":
                    raise ValueError(f"GoBD-Verstoß: Ein stornierter Beleg darf nicht auf '{new_status}' reaktiviert werden.")
                now_ts = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                paid_at = ex.get("paid_at") or (now_ts if new_status == "paid" else None)
                booked_at = ex.get("booked_at")
                if new_status in ("booked", "sent", "paid") and not booked_at:
                    booked_at = now_ts
                # F0/GoBD: eine No-Op-Wiederholung (gleicher Status, gleiche
                # Buchungs-/Zahlungszeit) darf nicht nur `updated_at` fortschreiben
                # — der DB-Trigger wehrt genau diesen stillen Schreibpfad ab.
                if (
                    new_status == cur_status
                    and (paid_at or None) == (ex.get("paid_at") or None)
                    and (booked_at or None) == (ex.get("booked_at") or None)
                ):
                    return cast(Dict[str, Any], self.get_document(doc_id, company_id=cid))
                with conn:
                    conn.execute(
                        "UPDATE erp_documents SET status = ?, paid_at = ?, booked_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                        (new_status, paid_at, booked_at, doc_id)
                    )
                    if ex.get("doc_type") == "invoice":
                        if new_status == "cancelled" and cur_status != "cancelled":
                            if int(ex.get("stock_deducted") or 0) == 1:
                                self._apply_inventory_stock_delta(conn, doc_id, sign=1)
                            if ex.get("booked_at") or cur_status in ("booked", "sent"):
                                self._create_storno_credit_note(
                                    conn,
                                    ex,
                                    reason=str(payload.get("cancel_reason") or ""),
                                    company_id=cid,
                                )
                        elif new_status in ("booked", "paid") and int(ex.get("stock_deducted") or 0) == 0:
                            self._apply_inventory_stock_delta(conn, doc_id, sign=-1)
                # Der Beleg wurde gerade geschrieben; get_document ist Optional.
                return cast(Dict[str, Any], self.get_document(doc_id, company_id=cid))

            doc_type = payload.get("doc_type", ex.get("doc_type", "offer"))
            entity_id = payload.get("entity_id", ex.get("entity_id"))
            if not entity_id:
                raise ValueError("entity_id ist für einen kaufmännischen Beleg erforderlich.")

            ent_row = conn.execute("SELECT * FROM crm_entities WHERE id = ?", (entity_id,)).fetchone()
            if not ent_row:
                raise ValueError(f"Geschäftspartner {entity_id} nicht gefunden.")
            ent: Dict[str, Any] = dict(ent_row)

            contact_id = payload.get("contact_id", ex.get("contact_id"))
            cnt = None
            if contact_id:
                c_row = conn.execute("SELECT * FROM crm_contacts WHERE id = ?", (contact_id,)).fetchone()
                if c_row:
                    cnt = dict(c_row)
            if not cnt:
                c_row = conn.execute(
                    "SELECT * FROM crm_contacts WHERE entity_id = ? ORDER BY is_billing_recipient DESC, is_primary DESC LIMIT 1",
                    (entity_id,)
                ).fetchone()
                if c_row:
                    cnt = dict(c_row)
                    contact_id = cnt["id"]

            snapshot = {
                "display_name": ent.get("display_name", ""),
                "legal_form": ent.get("legal_form", ""),
                "debtor_no": ent.get("debtor_no", ""),
                "creditor_no": ent.get("creditor_no", ""),
                "vat_id": ent.get("vat_id", ""),
                "leitweg_id": ent.get("leitweg_id", ""),
                "skonto_pct": float(payload.get("skonto_pct", ent.get("skonto_pct") or 0.0)),
                "skonto_days": int(payload.get("skonto_days", ent.get("skonto_days") or 0)),
                "contact_name": cnt.get("full_name", "") if cnt else "",
                "contact_email": (cnt.get("email") if cnt and cnt.get("email") else ent.get("billing_email", "")),
                "street": ent.get("street", ""),
                "postal_code": ent.get("postal_code", ""),
                "city": ent.get("city", ""),
                "country_code": ent.get("country_code", "DE"),
            }

            seller_is_small_business = False
            try:
                from backend.corporate_manager import corporate_manager
                comp_cfg = corporate_manager.get_company(cid)
                if isinstance(comp_cfg, dict):
                    seller_is_small_business = bool((comp_cfg.get("tax") or {}).get("small_business"))
            except Exception as exc:
                logger.debug("Kleinunternehmer-Status der Firma '%s' nicht ermittelbar, nutze Standard-Regime: %s", cid, exc)

            if seller_is_small_business:
                tax_regime = "small_business"
            else:
                tax_regime = payload.get("tax_regime") or ent.get("tax_regime") or "standard_19"
            zero_tax = tax_regime in ("reverse_charge", "intra_eu", "export_0", "small_business")

            if "lines" in payload:
                raw_lines = payload.get("lines", [])
                lines_provided = True
            elif ex:
                # Bestehende Positionen laden, damit Summen bei reinem Metadaten-Update
                # (z. B. Notizen, Fälligkeit) nicht auf 0.00 genullt werden (R-03)
                existing_lines = conn.execute(
                    "SELECT * FROM erp_document_lines WHERE document_id = ? ORDER BY pos_no ASC",
                    (doc_id,)
                ).fetchall()
                raw_lines = [dict(r) for r in existing_lines]
                lines_provided = False
            else:
                raw_lines = []
                lines_provided = True

            computed_lines = []
            total_net = 0.0
            rate_net_buckets: Dict[float, float] = collections.defaultdict(float)

            for idx, ln in enumerate(raw_lines, start=1):
                item_id = ln.get("item_id")
                item_no_snap = ln.get("item_no_snapshot", "")
                title = ln.get("title", "")
                desc = ln.get("description", "")
                unit = ln.get("unit", "Stk.")
                qty = float(ln.get("quantity", 1.0))
                price = float(ln.get("unit_price_net", 0.0))
                disc = float(ln.get("discount_pct", 0.0))
                tax_rate = 0.0 if zero_tax else float(ln.get("tax_rate_pct", 19.0))

                if item_id:
                    itm_row = conn.execute("SELECT * FROM erp_items WHERE id = ?", (item_id,)).fetchone()
                    if itm_row:
                        itm = dict(itm_row)
                        item_no_snap = item_no_snap or itm["item_no"]
                        title = title or itm["title"]
                        desc = desc or itm["description"]
                        unit = ln.get("unit") or itm["unit"]
                        if "unit_price_net" not in ln:
                            price = float(itm["sales_price_net"])
                        if not zero_tax and "tax_rate_pct" not in ln:
                            tax_rate = float(itm["tax_rate_pct"])

                line_net = round(qty * price * (1.0 - disc / 100.0), 2)
                line_tax = round(line_net * (tax_rate / 100.0), 2)
                line_gross = round(line_net + line_tax, 2)

                total_net += line_net
                rate_net_buckets[round(tax_rate, 2)] += line_net

                computed_lines.append({
                    "id": ln.get("id") or f"dl-{uuid.uuid4().hex[:8]}",
                    "pos_no": idx,
                    "item_id": item_id,
                    "item_no_snapshot": item_no_snap,
                    "title": title or "Position",
                    "description": desc,
                    "quantity": qty,
                    "unit": unit,
                    "unit_price_net": price,
                    "discount_pct": disc,
                    "tax_rate_pct": tax_rate,
                    "line_net": line_net,
                    "line_tax": line_tax,
                    "line_gross": line_gross
                })

            if not lines_provided and ex:
                total_net = float(ex.get("amount_net", 0.0))
                total_tax = float(ex.get("tax_amount", 0.0))
                total_gross = float(ex.get("amount_gross", 0.0))
            else:
                # EN 16931 BR-S-9 / BR-CO-13: Steuerrundung pro Steuersatz-Bucket
                total_net = round(total_net, 2)
                total_tax = round(
                    sum(round(round(b_net, 2) * (r_pct / 100.0), 2) for r_pct, b_net in rate_net_buckets.items()),
                    2,
                )
                total_gross = round(total_net + total_tax, 2)

            issue_date = payload.get("issue_date") or ex.get("issue_date") or datetime.date.today().isoformat()
            pay_days = int(payload.get("payment_terms_days", ent.get("payment_terms_days", 14)))
            due_date = payload.get("due_date") or ex.get("due_date")
            if not due_date:
                try:
                    dt_issue = datetime.date.fromisoformat(issue_date)
                    due_date = (dt_issue + datetime.timedelta(days=pay_days)).isoformat()
                except Exception:
                    due_date = issue_date

            status = payload.get("status", ex.get("status", "draft"))
            if doc_type in ("invoice", "credit_note") and status in ("booked", "sent", "paid"):
                service_dt = str(payload.get("service_date") or ex.get("service_date") or issue_date or "").strip()
                if not str(issue_date or "").strip() or not service_dt:
                    raise ValueError("§ 14 Abs. 4 UStG: Rechnungsdatum und Leistungs-/Lieferdatum sind Pflichtangaben.")
                has_lines = bool(computed_lines)
                if not has_lines and ex:
                    has_lines = conn.execute(
                        "SELECT 1 FROM erp_document_lines WHERE document_id = ? LIMIT 1", (doc_id,)
                    ).fetchone() is not None
                if not has_lines:
                    raise ValueError("§ 14 Abs. 4 UStG: Mindestens eine Leistungsposition ist erforderlich.")
            now = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            booked_at = ex.get("booked_at")
            if status in ("booked", "sent", "paid") and not booked_at:
                booked_at = now
            paid_at = ex.get("paid_at")
            if status == "paid" and not paid_at:
                paid_at = now

            with conn:
                existing_num = str(ex.get("doc_number") or "")
                if status == "draft":
                    if existing_num.startswith("ENTWURF-"):
                        doc_number = existing_num
                    else:
                        doc_number = f"ENTWURF-{uuid.uuid4().hex[:8].upper()}"
                else:
                    if existing_num and not existing_num.startswith("ENTWURF-"):
                        doc_number = existing_num
                    else:
                        # D03/HIGH: EINE Authority. Ein clientgelieferter
                        # `doc_number` wurde bisher ungeprüft übernommen
                        # (Router erlaubt extra="allow") und umging den Zähler
                        # -> Kollisionen/Lücken (GoBD). Die Nummer entsteht
                        # ausschließlich hier, in derselben BEGIN-IMMEDIATE-
                        # Transaktion. Eine bereits vergebene Nummer oben bleibt
                        # unverändert (keine Umnummerierung festgeschriebener
                        # Belege).
                        if payload.get("doc_number"):
                            logger.warning(
                                "[GoBD] Ignoriere clientgelieferte doc_number '%s' "
                                "(tenant=%s, type=%s) — Zähler ist autoritativ.",
                                payload.get("doc_number"), cid, doc_type,
                            )
                        doc_number = self._format_doc_number(conn, doc_type, cid)

                conn.execute("""
                    INSERT INTO erp_documents (
                        id, doc_type, doc_number, status, entity_id, contact_id,
                        source_doc_id, deal_id, contract_id, recipient_snapshot_json,
                        issue_date, service_date, due_date,
                        amount_net, tax_amount, amount_gross, currency,
                        tax_regime, payment_terms_days, notes, booked_at, paid_at, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET
                        doc_number=excluded.doc_number,
                        status=excluded.status,
                        entity_id=excluded.entity_id,
                        contact_id=excluded.contact_id,
                        recipient_snapshot_json=excluded.recipient_snapshot_json,
                        issue_date=excluded.issue_date,
                        service_date=excluded.service_date,
                        due_date=excluded.due_date,
                        amount_net=excluded.amount_net,
                        tax_amount=excluded.tax_amount,
                        amount_gross=excluded.amount_gross,
                        tax_regime=excluded.tax_regime,
                        payment_terms_days=excluded.payment_terms_days,
                        notes=excluded.notes,
                        booked_at=COALESCE(erp_documents.booked_at, excluded.booked_at),
                        paid_at=COALESCE(erp_documents.paid_at, excluded.paid_at),
                        updated_at=excluded.updated_at
                """, (
                    doc_id,
                    doc_type,
                    doc_number,
                    status,
                    entity_id,
                    contact_id,
                    payload.get("source_doc_id", ex.get("source_doc_id")),
                    payload.get("deal_id", ex.get("deal_id")),
                    payload.get("contract_id", ex.get("contract_id")),
                    json.dumps(snapshot, ensure_ascii=False),
                    issue_date,
                    payload.get("service_date", ex.get("service_date", issue_date)),
                    due_date,
                    total_net,
                    total_tax,
                    total_gross,
                    payload.get("currency", ent.get("currency", "EUR")),
                    tax_regime,
                    pay_days,
                    payload.get("notes", ex.get("notes", "")),
                    booked_at,
                    paid_at,
                    ex.get("created_at", now),
                    now
                ))

                if lines_provided and computed_lines:
                    conn.execute("DELETE FROM erp_document_lines WHERE document_id = ?", (doc_id,))
                    for cl in computed_lines:
                        conn.execute("""
                            INSERT INTO erp_document_lines (
                                id, document_id, pos_no, item_id, item_no_snapshot,
                                title, description, quantity, unit, unit_price_net,
                                discount_pct, tax_rate_pct, line_net, line_tax, line_gross
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """, (
                            cl["id"], doc_id, cl["pos_no"], cl["item_id"], cl["item_no_snapshot"],
                            cl["title"], cl["description"], cl["quantity"], cl["unit"],
                            cl["unit_price_net"], cl["discount_pct"], cl["tax_rate_pct"],
                            cl["line_net"], cl["line_tax"], cl["line_gross"]
                        ))

                # Falls Rechnung erstellt wird -> Entität automatisch als Kunde (Debitor) markieren
                if doc_type == "invoice" and not ent.get("is_customer"):
                    deb_no = ent.get("debtor_no") or str(self._next_sequence(conn, "debtor"))
                    conn.execute(
                        "UPDATE crm_entities SET is_customer = 1, debtor_no = ?, status = 'active' WHERE id = ?",
                        (deb_no, entity_id)
                    )

                # M28: Automatische Lagerbestands-Abbuchung bei festgeschriebener Rechnung
                already_deducted = int(ex.get("stock_deducted") or 0) == 1 if ex else False
                if doc_type == "invoice" and status in ("booked", "paid") and not already_deducted:
                    self._apply_inventory_stock_delta(conn, doc_id, sign=-1)

            # Nach dem Upsert ist der Beleg vorhanden; get_document ist Optional.
            return cast(Dict[str, Any], self.get_document(doc_id, company_id=cid))
        finally:
            conn.close()

    def cancel_document(
        self,
        doc_id: str,
        reason: str = "",
        company_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Storniert einen Beleg GoBD-konform über eine Gegenbuchung (Storno-Gutschrift Typ 381)."""
        conn, cid = self._get_conn(company_id)
        storno_info: Optional[Dict[str, Any]] = None
        try:
            row = conn.execute("SELECT * FROM erp_documents WHERE id = ?", (doc_id,)).fetchone()
            if not row:
                raise ValueError(f"Beleg {doc_id} nicht gefunden.")
            ex = dict(row)
            cur_status = ex.get("status")
            with conn:
                if cur_status == "draft":
                    conn.execute(
                        "UPDATE erp_documents SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                        (doc_id,),
                    )
                elif cur_status == "cancelled":
                    storno_row = conn.execute(
                        "SELECT id, doc_number FROM erp_documents WHERE doc_type = 'credit_note' AND source_doc_id = ? LIMIT 1",
                        (doc_id,),
                    ).fetchone()
                    if storno_row:
                        storno_info = {"id": storno_row["id"], "doc_number": storno_row["doc_number"]}
                else:
                    if ex.get("doc_type") == "invoice" and int(ex.get("stock_deducted") or 0) == 1:
                        self._apply_inventory_stock_delta(conn, doc_id, sign=1)
                    conn.execute(
                        "UPDATE erp_documents SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                        (doc_id,),
                    )
                    if ex.get("doc_type") in ("invoice", "credit_note") or ex.get("booked_at"):
                        storno_info = self._create_storno_credit_note(conn, ex, reason=reason, company_id=cid)
        finally:
            conn.close()

        cancelled_doc = self.get_document(doc_id, company_id=cid)
        storno_doc = self.get_document(storno_info["id"], company_id=cid) if storno_info else None
        return {
            "status": "cancelled",
            "cancelled_document": cancelled_doc,
            "storno_document": storno_doc,
        }

    def convert_document(
        self,
        source_doc_id: str,
        target_doc_type: str = "invoice",
        company_id: Optional[str] = None
    ) -> Dict[str, Any]:
        """Wandelt z.B. ein Angebot (offer) per 1-Klick in einen Auftrag (order) oder eine Rechnung (invoice)."""
        src = self.get_document(source_doc_id, company_id=company_id)
        if not src:
            raise ValueError(f"Quellbeleg {source_doc_id} nicht gefunden.")

        # D03/HIGH (GoBD): die Konvertierung setzte den Quellbeleg bisher
        # unabhängig von seinem Status auf 'accepted' und umging damit die
        # Guards in save_document(). Festgeschriebene Belege (booked/paid/
        # cancelled) dürfen nicht regredieren. Fail-closed VOR dem Anlegen
        # des Zielbelegs, damit nie ein halb konvertierter Zustand entsteht.
        src_status = str(src.get("status") or "")
        if src_status not in ("draft", "sent", "offer_accepted"):
            raise ValueError(
                f"GoBD: Konvertierung aus festgeschriebenem Beleg "
                f"('{src_status}', id={source_doc_id}) nicht erlaubt. "
                "Erlaubt: draft, sent, offer_accepted."
            )

        copied_lines = []
        for line_row in src.get("lines", []):
            cl = dict(line_row)
            cl.pop("id", None)
            cl.pop("document_id", None)
            copied_lines.append(cl)

        new_payload = {
            "doc_type": target_doc_type,
            "status": "booked" if target_doc_type == "invoice" else "sent",
            "entity_id": src["entity_id"],
            "contact_id": src.get("contact_id"),
            "source_doc_id": src["id"],
            "deal_id": src.get("deal_id"),
            "contract_id": src.get("contract_id"),
            "tax_regime": src.get("tax_regime", "standard_19"),
            "payment_terms_days": src.get("payment_terms_days", 14),
            "notes": f"Erstellt aus {src['doc_number']}. " + (src.get("notes") or ""),
            "lines": copied_lines
        }
        created = self.save_document(new_payload, company_id=company_id)

        # Quellbeleg auf 'accepted' setzen — nur noch aus freigegebenen
        # Statuswerten, mit rowcount-Prüfung (D03/HIGH).
        conn, cid = self._get_conn(company_id)
        try:
            with conn:
                cur = conn.execute(
                    "UPDATE erp_documents SET status = 'accepted', updated_at = CURRENT_TIMESTAMP "
                    "WHERE id = ? AND status IN ('draft', 'sent', 'offer_accepted')",
                    (source_doc_id,),
                )
                if cur.rowcount != 1:
                    raise RuntimeError(
                        f"GoBD: Quellbeleg {source_doc_id} konnte nicht auf 'accepted' "
                        f"gesetzt werden (rowcount={cur.rowcount}, Status '{src_status}')."
                    )
        finally:
            conn.close()

        # GoBD-Revisionsnachweis der Belegumwandlung (Statuswechsel + IDs,
        # keine Beträge/Inhalte). Ein Audit-Fehler darf die bereits
        # erfolgreiche Konvertierung nicht zerstören, muss aber sichtbar sein.
        try:
            from backend.audit_log import chained_audit_log
            chained_audit_log.record_event(
                category="erp",
                action="document_converted",
                agent_id="system",
                payload={
                    "tenant_id": cid,
                    "source_doc_id": source_doc_id,
                    "source_status": src_status,
                    "target_doc_id": created.get("id"),
                    "target_doc_number": created.get("doc_number"),
                    "target_doc_type": target_doc_type,
                },
            )
        except Exception as exc:
            logger.error("[GoBD-Audit] document_converted fehlgeschlagen: %s", exc)

        return created

    # =========================================================================
    # 3b. E-RECHNUNG (XRECHNUNG 3.0 / EN 16931 UBL) & DATEV EXTF EXPORT (M28)
    # =========================================================================

    @staticmethod
    def _map_ubl_unit_code(unit_label: str) -> str:
        norm = str(unit_label or "").strip().lower().rstrip(".")
        return {
            "std": "HUR",
            "h": "HUR",
            "stunde": "HUR",
            "stunden": "HUR",
            "hour": "HUR",
            "hours": "HUR",
            "tag": "DAY",
            "tage": "DAY",
            "day": "DAY",
            "monat": "MON",
            "monate": "MON",
            "month": "MON",
            "pauschal": "LS",
            "pauschale": "LS",
            "jahr": "ANN",
        }.get(norm, "C62")

    @staticmethod
    def _tax_category_for_doc(tax_regime: str, rate_pct: float) -> Tuple[str, Optional[str]]:
        if tax_regime == "small_business":
            return ("E", "Kein Ausweis von Umsatzsteuer gem. § 19 UStG (Kleinunternehmer)")
        if rate_pct > 0:
            return ("S", None)
        if tax_regime == "reverse_charge":
            return ("AE", "Steuerschuldnerschaft des Leistungsempfängers (§ 13b UStG)")
        if tax_regime == "intra_eu":
            return ("K", "Innergemeinschaftliche Lieferung / Leistung (§ 4 Nr. 1b UStG)")
        return ("Z", "Steuerfreie Ausfuhrlieferung / Zero-Rated")

    @staticmethod
    def _tax_exemption_code_for_cat(cat_id: str) -> Optional[str]:
        return {
            "E": "VATEX-EU-AE",
            "AE": "VATEX-EU-AE",
            "K": "VATEX-EU-IC",
            "Z": "VATEX-EU-G",
        }.get(cat_id)

    @staticmethod
    def _csv_safe(val: Any) -> str:
        raw = str(val if val is not None else "")
        s = raw.replace("\r\n", " ").replace("\n", " ")
        leading = s.lstrip(" ")
        if leading:
            first = leading[0]
            if first in ("=", "@", "\t", "\r"):
                s = "'" + s
            elif first in ("+", "-") and not re.fullmatch(r"^[+-]\d+(?:[.,]\d+)?$", leading.strip()):
                s = "'" + s
        s = s.replace("\r", " ").strip(" ")
        return '"' + s.replace('"', '""') + '"'

    def _prepare_einvoice_context(self, doc_id: str, company_id: Optional[str] = None) -> Dict[str, Any]:
        """Bereitet alle normalisierten E-Rechnungs-Metadaten (UBL XRechnung & CII ZUGFeRD) zentral vor."""
        doc = self.get_document(doc_id, company_id=company_id)
        if not doc:
            raise ValueError(f"Beleg {doc_id} nicht gefunden.")

        cid = _sanitize_company_id(company_id)
        seller: Dict[str, Any] = {}
        try:
            from backend.corporate_manager import DEFAULT_PRIMARY_COMPANY, corporate_manager
            seller = corporate_manager.get_company(cid) or dict(DEFAULT_PRIMARY_COMPANY)
        except Exception:
            seller = {}

        seller_addr = _as_dict(seller.get("address"))
        seller_contact = _as_dict(seller.get("contact"))
        seller_tax = _as_dict(seller.get("tax"))
        seller_bank = _as_dict(seller.get("bank"))

        ent_detail: Dict[str, Any] = self.get_entity_detail(doc["entity_id"], company_id=cid) or {}
        ent_raw = ent_detail.get("entity")
        ent: Dict[str, Any] = ent_raw if isinstance(ent_raw, dict) else ent_detail
        snap = _as_dict(doc.get("recipient_snapshot"))

        doc_num = str(doc.get("doc_number") or doc_id)
        currency = str(doc.get("currency") or "EUR").upper()
        issue_date = str(doc.get("issue_date") or datetime.date.today().isoformat())[:10]
        due_date = str(doc.get("due_date") or issue_date)[:10]
        type_code = "381" if doc.get("doc_type") == "credit_note" else "380"

        buyer_ref = str(ent.get("leitweg_id") or snap.get("leitweg_id") or ent.get("debtor_no") or doc_num).strip()
        seller_country_raw = str(seller_addr.get("country") or "DE")
        seller_country = "DE" if seller_country_raw.lower().startswith("de") else seller_country_raw[:2].upper()

        seller_small_business = bool(seller_tax.get("small_business"))
        tax_regime = "small_business" if seller_small_business else str(doc.get("tax_regime") or "standard_19")
        lines = doc.get("lines") or []
        if not lines:
            lines = [{
                "pos_no": 1,
                "title": f"Leistung gemäß Beleg {doc_num}",
                "description": doc.get("notes") or "",
                "quantity": 1.0,
                "unit": "Pauschal",
                "unit_price_net": float(doc.get("amount_net") or 0.0),
                "tax_rate_pct": 0.0 if seller_small_business else (19.0 if float(doc.get("tax_amount") or 0.0) > 0 else 0.0),
                "line_net": float(doc.get("amount_net") or 0.0),
                "line_tax": 0.0 if seller_small_business else float(doc.get("tax_amount") or 0.0),
            }]

        normalized_lines: List[Dict[str, Any]] = []
        tax_buckets: Dict[Tuple[str, float, Optional[str]], Dict[str, float]] = {}
        for ln in lines:
            ln_copy = dict(ln)
            rate = 0.0 if tax_regime in ("small_business", "reverse_charge", "intra_eu", "export_0") else float(ln_copy.get("tax_rate_pct") or 0.0)
            ln_copy["tax_rate_pct"] = rate
            cat_id, reason = self._tax_category_for_doc(tax_regime, rate)
            key = (cat_id, round(rate, 2), reason)
            bucket = tax_buckets.setdefault(key, {"taxable": 0.0, "tax": 0.0})
            bucket["taxable"] += float(ln_copy.get("line_net") or 0.0)
            normalized_lines.append(ln_copy)

        # EN 16931 BR-S-9 & BR-CO-13: Steuerrundung je Steuersatz-Bucket und Summenkonsistenz
        for (cat_id, rate, _reason), b in tax_buckets.items():
            b["taxable"] = round(b["taxable"], 2)
            b["tax"] = round(b["taxable"] * (rate / 100.0), 2) if cat_id == "S" else 0.0

        total_net = round(sum(b["taxable"] for b in tax_buckets.values()), 2)
        total_tax = round(sum(b["tax"] for b in tax_buckets.values()), 2)
        total_gross = round(total_net + total_tax, 2)

        skonto_pct = float(doc.get("skonto_pct") or snap.get("skonto_pct") or ent.get("skonto_pct") or 0.0)
        skonto_days = int(doc.get("skonto_days") or snap.get("skonto_days") or ent.get("skonto_days") or 0)
        pay_days = int(doc.get("payment_terms_days") or 14)
        payment_terms_note = f"Zahlbar innerhalb von {pay_days} Tagen ohne Abzug."
        if skonto_pct > 0 and skonto_days > 0:
            payment_terms_note += f"\n#SKONTO#TAGE={skonto_days}#PROZENT={skonto_pct:.2f}#"

        source_doc_number = ""
        if doc.get("source_doc_id"):
            src_doc = self.get_document(str(doc["source_doc_id"]), company_id=cid)
            if src_doc:
                source_doc_number = str(src_doc.get("doc_number") or src_doc["id"])

        return {
            "cid": cid,
            "doc": doc,
            "seller": seller,
            "buyer": {
                "display_name": snap.get("display_name") or ent.get("display_name") or "Kunde",
                "street": snap.get("street") or ent.get("street") or "-",
                "postal_code": snap.get("postal_code") or ent.get("postal_code") or "00000",
                "city": snap.get("city") or ent.get("city") or "-",
                "country_code": str(snap.get("country_code") or ent.get("country_code") or "DE")[:2].upper(),
                "vat_id": str(snap.get("vat_id") or ent.get("vat_id") or "").replace(" ", ""),
                "email": str(snap.get("contact_email") or ent.get("billing_email") or "billing@example.invalid"),
                "leitweg_id": ent.get("leitweg_id") or snap.get("leitweg_id") or "",
                "debtor_no": ent.get("debtor_no") or snap.get("debtor_no") or "",
            },
            "doc_num": doc_num,
            "currency": currency,
            "issue_date": issue_date,
            "service_date": str(doc.get("service_date") or issue_date)[:10],
            "due_date": due_date,
            "type_code": type_code,
            "buyer_ref": buyer_ref,
            "source_doc_number": source_doc_number,
            "skonto_pct": skonto_pct,
            "skonto_days": skonto_days,
            "payment_terms_note": payment_terms_note,
            "seller_flat": {
                "name": str(seller.get("name") or "Archon Systems GmbH"),
                "street": str(seller_addr.get("street") or "Friedrichstraße 123"),
                "zip": str(seller_addr.get("postal_code") or "10117"),
                "city": str(seller_addr.get("city") or "Berlin"),
                "country": seller_country,
                "vat_id": str(seller_tax.get("vat_id") or "").replace(" ", ""),
                "tax_no": str(seller_tax.get("tax_number") or ""),
                "email": str(seller_contact.get("email") or "billing@archon.local"),
                "phone": str(seller_contact.get("phone") or "+49 30 000000"),
                "iban": str(seller_bank.get("iban") or "").replace(" ", ""),
                "bic": str(seller_bank.get("bic") or "").replace(" ", ""),
                "small_business": seller_small_business,
            },
            "tax_regime": tax_regime,
            "lines": normalized_lines,
            "tax_buckets": tax_buckets,
            "total_net": total_net,
            "total_tax": total_tax,
            "total_gross": total_gross,
        }

    def export_xrechnung_xml(self, doc_id: str, company_id: Optional[str] = None) -> Tuple[str, str]:
        """Erzeugt eine EN-16931 / XRechnung-3.0-konforme UBL-2.1-XML-E-Rechnung (oder Gutschrift)."""
        ctx = self._prepare_einvoice_context(doc_id, company_id=company_id)
        doc = ctx["doc"]  # noqa: F841 — Legacy-Kontext (wird von nachgelagertem XML-Builder genutzt)
        doc_num = ctx["doc_num"]
        currency = ctx["currency"]
        issue_date = ctx["issue_date"]
        due_date = ctx["due_date"]
        type_code = ctx["type_code"]
        buyer_ref = ctx["buyer_ref"]
        sf = ctx["seller_flat"]
        seller_name, seller_street, seller_zip = sf["name"], sf["street"], sf["zip"]
        seller_city, seller_country, seller_vat = sf["city"], sf["country"], sf["vat_id"]
        seller_tax_no, seller_email, seller_phone = sf["tax_no"], sf["email"], sf["phone"]
        seller_iban, seller_bic = sf["iban"], sf["bic"]
        bf = ctx["buyer"]
        buyer_name, buyer_street, buyer_zip = str(bf["display_name"]), str(bf["street"]), str(bf["postal_code"])
        buyer_city, buyer_country, buyer_vat, buyer_email = str(bf["city"]), str(bf["country_code"]), str(bf["vat_id"]), str(bf["email"])
        tax_regime = ctx["tax_regime"]
        lines = ctx["lines"]
        tax_buckets = ctx["tax_buckets"]
        total_net, total_tax, total_gross = ctx["total_net"], ctx["total_tax"], ctx["total_gross"]

        is_credit_note = (type_code == "381")
        root_tag = "CreditNote" if is_credit_note else "Invoice"
        root_ns = (
            "urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2"
            if is_credit_note
            else "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
        )
        type_tag = "CreditNoteTypeCode" if is_credit_note else "InvoiceTypeCode"
        line_tag = "CreditNoteLine" if is_credit_note else "InvoiceLine"
        qty_tag = "CreditedQuantity" if is_credit_note else "InvoicedQuantity"

        subtotals_xml = []
        for (cat_id, rate, reason), b in tax_buckets.items():
            ex_code = self._tax_exemption_code_for_cat(cat_id) if reason else None
            ex_code_tag = f"<cbc:TaxExemptionReasonCode>{_xml_escape(ex_code)}</cbc:TaxExemptionReasonCode>" if ex_code else ""
            reason_xml = (
                f"\n      <cac:TaxCategory><cbc:ID>{_xml_escape(cat_id)}</cbc:ID><cbc:Percent>{rate:.2f}</cbc:Percent>{ex_code_tag}<cbc:TaxExemptionReason>{_xml_escape(reason)}</cbc:TaxExemptionReason><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory>"
                if reason
                else f"\n      <cac:TaxCategory><cbc:ID>{_xml_escape(cat_id)}</cbc:ID><cbc:Percent>{rate:.2f}</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory>"
            )
            subtotals_xml.append(
                f"""    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="{_xml_escape(currency)}">{b['taxable']:.2f}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="{_xml_escape(currency)}">{b['tax']:.2f}</cbc:TaxAmount>{reason_xml}
    </cac:TaxSubtotal>"""
            )

        invoice_lines_xml = []
        for idx, ln in enumerate(lines, start=1):
            pos = int(ln.get("pos_no") or idx)
            qty = float(ln.get("quantity") or 1.0)
            unit_code = self._map_ubl_unit_code(ln.get("unit") or "Stk.")
            line_net = float(ln.get("line_net") or 0.0)
            unit_price = abs(float(ln.get("unit_price_net") or 0.0))
            disc_pct = float(ln.get("discount_pct") or 0.0)
            eff_unit_price = abs(round(line_net / qty, 2)) if (qty != 0 and disc_pct > 0) else unit_price
            price_allowance_xml = ""
            if disc_pct > 0 and unit_price > eff_unit_price:
                disc_per_unit = round(unit_price - eff_unit_price, 2)
                price_allowance_xml = (
                    f"\n      <cac:AllowanceCharge>"
                    f"<cbc:ChargeIndicator>false</cbc:ChargeIndicator>"
                    f"<cbc:AllowanceChargeReasonCode>95</cbc:AllowanceChargeReasonCode>"
                    f"<cbc:AllowanceChargeReason>Positionsrabatt {disc_pct:.1f}%</cbc:AllowanceChargeReason>"
                    f"<cbc:Amount currencyID=\"{_xml_escape(currency)}\">{disc_per_unit:.2f}</cbc:Amount>"
                    f"<cbc:BaseAmount currencyID=\"{_xml_escape(currency)}\">{unit_price:.2f}</cbc:BaseAmount>"
                    f"</cac:AllowanceCharge>"
                )
            rate = float(ln.get("tax_rate_pct") or 0.0)
            cat_id, _ = self._tax_category_for_doc(tax_regime, rate)
            title = _xml_escape(str(ln.get("title") or f"Position {pos}"))
            desc = _xml_escape(str(ln.get("description") or ""))
            desc_tag = f"\n      <cbc:Description>{desc}</cbc:Description>" if desc else ""
            invoice_lines_xml.append(
                f"""  <cac:{line_tag}>
    <cbc:ID>{pos}</cbc:ID>
    <cbc:{qty_tag} unitCode="{_xml_escape(unit_code)}">{qty:.2f}</cbc:{qty_tag}>
    <cbc:LineExtensionAmount currencyID="{_xml_escape(currency)}">{line_net:.2f}</cbc:LineExtensionAmount>
    <cac:Item>{desc_tag}
      <cbc:Name>{title}</cbc:Name>
      <cac:ClassifiedTaxCategory>
        <cbc:ID>{_xml_escape(cat_id)}</cbc:ID>
        <cbc:Percent>{rate:.2f}</cbc:Percent>
        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>
      </cac:ClassifiedTaxCategory>
    </cac:Item>
    <cac:Price>
      <cbc:PriceAmount currencyID="{_xml_escape(currency)}">{eff_unit_price:.2f}</cbc:PriceAmount>{price_allowance_xml}
    </cac:Price>
  </cac:{line_tag}>"""
            )

        seller_tax_scheme_xml = ""
        if seller_vat:
            seller_tax_scheme_xml += f"""
      <cac:PartyTaxScheme>
        <cbc:CompanyID>{_xml_escape(seller_vat)}</cbc:CompanyID>
        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>
      </cac:PartyTaxScheme>"""
        if seller_tax_no:
            seller_tax_scheme_xml += f"""
      <cac:PartyTaxScheme>
        <cbc:CompanyID>{_xml_escape(seller_tax_no)}</cbc:CompanyID>
        <cac:TaxScheme><cbc:ID>FC</cbc:ID></cac:TaxScheme>
      </cac:PartyTaxScheme>"""

        buyer_vat_xml = ""
        if buyer_vat:
            buyer_vat_xml = f"""
      <cac:PartyTaxScheme>
        <cbc:CompanyID>{_xml_escape(buyer_vat)}</cbc:CompanyID>
        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>
      </cac:PartyTaxScheme>"""

        payment_xml = ""
        if seller_iban:
            bic_xml = f"\n        <cac:FinancialInstitutionBranch><cbc:ID>{_xml_escape(seller_bic)}</cbc:ID></cac:FinancialInstitutionBranch>" if seller_bic else ""
            payment_xml = f"""
  <cac:PaymentMeans>
    <cbc:PaymentMeansCode>58</cbc:PaymentMeansCode>
    <cbc:PaymentID>{_xml_escape(doc_num)}</cbc:PaymentID>
    <cac:PayeeFinancialAccount>
      <cbc:ID>{_xml_escape(seller_iban)}</cbc:ID>{bic_xml}
    </cac:PayeeFinancialAccount>
  </cac:PaymentMeans>"""

        due_date_xml = f"\n  <cbc:DueDate>{_xml_escape(due_date)}</cbc:DueDate>" if not is_credit_note else ""
        billing_ref_xml = (
            f"\n  <cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>{_xml_escape(ctx['source_doc_number'])}</cbc:ID></cac:InvoiceDocumentReference></cac:BillingReference>"
            if ctx.get("source_doc_number")
            else ""
        )

        xml_doc = f"""<?xml version="1.0" encoding="UTF-8"?>
<{root_tag} xmlns="{root_ns}"
         xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
         xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0</cbc:CustomizationID>
  <cbc:ProfileID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</cbc:ProfileID>
  <cbc:ID>{_xml_escape(doc_num)}</cbc:ID>
  <cbc:IssueDate>{_xml_escape(issue_date)}</cbc:IssueDate>{due_date_xml}
  <cbc:{type_tag}>{type_code}</cbc:{type_tag}>
  <cbc:DocumentCurrencyCode>{_xml_escape(currency)}</cbc:DocumentCurrencyCode>
  <cbc:BuyerReference>{_xml_escape(buyer_ref)}</cbc:BuyerReference>{billing_ref_xml}
  <cac:AccountingSupplierParty>
    <cac:Party>
      <cbc:EndpointID schemeID="EM">{_xml_escape(seller_email)}</cbc:EndpointID>
      <cac:PartyName><cbc:Name>{_xml_escape(seller_name)}</cbc:Name></cac:PartyName>
      <cac:PostalAddress>
        <cbc:StreetName>{_xml_escape(seller_street)}</cbc:StreetName>
        <cbc:CityName>{_xml_escape(seller_city)}</cbc:CityName>
        <cbc:PostalZone>{_xml_escape(seller_zip)}</cbc:PostalZone>
        <cac:Country><cbc:IdentificationCode>{_xml_escape(seller_country)}</cbc:IdentificationCode></cac:Country>
      </cac:PostalAddress>{seller_tax_scheme_xml}
      <cac:PartyLegalEntity>
        <cbc:RegistrationName>{_xml_escape(seller_name)}</cbc:RegistrationName>
      </cac:PartyLegalEntity>
      <cac:Contact>
        <cbc:Name>{_xml_escape(seller_name)}</cbc:Name>
        <cbc:Telephone>{_xml_escape(seller_phone)}</cbc:Telephone>
        <cbc:ElectronicMail>{_xml_escape(seller_email)}</cbc:ElectronicMail>
      </cac:Contact>
    </cac:Party>
  </cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty>
    <cac:Party>
      <cbc:EndpointID schemeID="EM">{_xml_escape(buyer_email)}</cbc:EndpointID>
      <cac:PartyName><cbc:Name>{_xml_escape(buyer_name)}</cbc:Name></cac:PartyName>
      <cac:PostalAddress>
        <cbc:StreetName>{_xml_escape(buyer_street)}</cbc:StreetName>
        <cbc:CityName>{_xml_escape(buyer_city)}</cbc:CityName>
        <cbc:PostalZone>{_xml_escape(buyer_zip)}</cbc:PostalZone>
        <cac:Country><cbc:IdentificationCode>{_xml_escape(buyer_country)}</cbc:IdentificationCode></cac:Country>
      </cac:PostalAddress>{buyer_vat_xml}
      <cac:PartyLegalEntity>
        <cbc:RegistrationName>{_xml_escape(buyer_name)}</cbc:RegistrationName>
      </cac:PartyLegalEntity>
    </cac:Party>
  </cac:AccountingCustomerParty>
  <cac:Delivery>
    <cbc:ActualDeliveryDate>{_xml_escape(ctx['service_date'])}</cbc:ActualDeliveryDate>
  </cac:Delivery>{payment_xml}
  <cac:PaymentTerms>
    <cbc:Note>{_xml_escape(ctx['payment_terms_note'])}</cbc:Note>
  </cac:PaymentTerms>
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="{_xml_escape(currency)}">{total_tax:.2f}</cbc:TaxAmount>
{chr(10).join(subtotals_xml)}
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="{_xml_escape(currency)}">{total_net:.2f}</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="{_xml_escape(currency)}">{total_net:.2f}</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="{_xml_escape(currency)}">{total_gross:.2f}</cbc:TaxInclusiveAmount>
    <cbc:PayableAmount currencyID="{_xml_escape(currency)}">{total_gross:.2f}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
{chr(10).join(invoice_lines_xml)}
</{root_tag}>
"""
        return doc_num, xml_doc

    def export_zugferd_cii_xml(self, doc_id: str, company_id: Optional[str] = None) -> Tuple[str, str]:
        """Erzeugt ZUGFeRD-2.2-/Factur-X-EN-16931-konformes UN/CEFACT Cross Industry Invoice XML (CII D16B)."""
        ctx = self._prepare_einvoice_context(doc_id, company_id=company_id)
        doc = ctx["doc"]  # noqa: F841 — Legacy-Kontext (wird von nachgelagertem XML-Builder genutzt)
        doc_num = ctx["doc_num"]
        currency = ctx["currency"]
        issue_cii = ctx["issue_date"].replace("-", "")
        due_cii = ctx["due_date"].replace("-", "")
        type_code = ctx["type_code"]
        buyer_ref = ctx["buyer_ref"]
        sf = ctx["seller_flat"]
        bf = ctx["buyer"]
        tax_regime = ctx["tax_regime"]
        lines = ctx["lines"]
        tax_buckets = ctx["tax_buckets"]
        total_net, total_tax, total_gross = ctx["total_net"], ctx["total_tax"], ctx["total_gross"]

        line_items_xml = []
        for idx, ln in enumerate(lines, start=1):
            pos = int(ln.get("pos_no") or idx)
            qty = float(ln.get("quantity") or 1.0)
            unit_code = self._map_ubl_unit_code(ln.get("unit") or "Stk.")
            line_net = float(ln.get("line_net") or 0.0)
            unit_price = abs(float(ln.get("unit_price_net") or 0.0))
            disc_pct = float(ln.get("discount_pct") or 0.0)
            eff_unit_price = abs(round(line_net / qty, 2)) if (qty != 0 and disc_pct > 0) else unit_price
            rate = float(ln.get("tax_rate_pct") or 0.0)
            cat_id, _ = self._tax_category_for_doc(tax_regime, rate)
            title = _xml_escape(str(ln.get("title") or f"Position {pos}"))
            desc = _xml_escape(str(ln.get("description") or ""))
            desc_el = f"\n      <ram:Description>{desc}</ram:Description>" if desc else ""
            gross_price_el = (
                f"<ram:GrossPriceProductTradePrice><ram:ChargeAmount>{unit_price:.2f}</ram:ChargeAmount>"
                f"<ram:AppliedTradeAllowanceCharge><ram:ChargeIndicator><udt:Indicator>false</udt:Indicator></ram:ChargeIndicator>"
                f"<ram:ActualAmount>{round(unit_price - eff_unit_price, 2):.2f}</ram:ActualAmount></ram:AppliedTradeAllowanceCharge>"
                f"</ram:GrossPriceProductTradePrice>"
                if (disc_pct > 0 and unit_price > eff_unit_price) else ""
            )
            line_items_xml.append(
                f"""    <ram:IncludedSupplyChainTradeLineItem>
      <ram:AssociatedDocumentLineDocument><ram:LineID>{pos}</ram:LineID></ram:AssociatedDocumentLineDocument>
      <ram:SpecifiedTradeProduct>
        <ram:Name>{title}</ram:Name>{desc_el}
      </ram:SpecifiedTradeProduct>
      <ram:SpecifiedLineTradeAgreement>
        {gross_price_el}<ram:NetPriceProductTradePrice><ram:ChargeAmount>{eff_unit_price:.2f}</ram:ChargeAmount></ram:NetPriceProductTradePrice>
      </ram:SpecifiedLineTradeAgreement>
      <ram:SpecifiedLineTradeDelivery>
        <ram:BilledQuantity unitCode="{_xml_escape(unit_code)}">{qty:.2f}</ram:BilledQuantity>
      </ram:SpecifiedLineTradeDelivery>
      <ram:SpecifiedLineTradeSettlement>
        <ram:ApplicableTradeTax>
          <ram:TypeCode>VAT</ram:TypeCode>
          <ram:CategoryCode>{_xml_escape(cat_id)}</ram:CategoryCode>
          <ram:RateApplicablePercent>{rate:.2f}</ram:RateApplicablePercent>
        </ram:ApplicableTradeTax>
        <ram:SpecifiedTradeSettlementLineMonetarySummation>
          <ram:LineTotalAmount>{line_net:.2f}</ram:LineTotalAmount>
        </ram:SpecifiedTradeSettlementLineMonetarySummation>
      </ram:SpecifiedLineTradeSettlement>
    </ram:IncludedSupplyChainTradeLineItem>"""
            )

        tax_xml = []
        for (cat_id, rate, reason), b in tax_buckets.items():
            ex_code = self._tax_exemption_code_for_cat(cat_id) if reason else None
            ex_code_el = f"\n        <ram:ExemptionReasonCode>{_xml_escape(ex_code)}</ram:ExemptionReasonCode>" if ex_code else ""
            reason_el = f"\n        <ram:ExemptionReason>{_xml_escape(reason)}</ram:ExemptionReason>{ex_code_el}" if reason else ""
            tax_xml.append(
                f"""      <ram:ApplicableTradeTax>
        <ram:CalculatedAmount>{b['tax']:.2f}</ram:CalculatedAmount>
        <ram:TypeCode>VAT</ram:TypeCode>{reason_el}
        <ram:BasisAmount>{b['taxable']:.2f}</ram:BasisAmount>
        <ram:CategoryCode>{_xml_escape(cat_id)}</ram:CategoryCode>
        <ram:RateApplicablePercent>{rate:.2f}</ram:RateApplicablePercent>
      </ram:ApplicableTradeTax>"""
            )

        seller_tax_regs = ""
        if sf["vat_id"]:
            seller_tax_regs += f'\n        <ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">{_xml_escape(sf["vat_id"])}</ram:ID></ram:SpecifiedTaxRegistration>'
        if sf["tax_no"]:
            seller_tax_regs += f'\n        <ram:SpecifiedTaxRegistration><ram:ID schemeID="FC">{_xml_escape(sf["tax_no"])}</ram:ID></ram:SpecifiedTaxRegistration>'

        buyer_vat_reg = ""
        if bf["vat_id"]:
            buyer_vat_reg = f'\n        <ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">{_xml_escape(bf["vat_id"])}</ram:ID></ram:SpecifiedTaxRegistration>'

        payment_means_xml = ""
        if sf["iban"]:
            bic_el = f"\n        <ram:PayeeSpecifiedCreditorFinancialInstitution><ram:BICID>{_xml_escape(sf['bic'])}</ram:BICID></ram:PayeeSpecifiedCreditorFinancialInstitution>" if sf["bic"] else ""
            payment_means_xml = f"""
      <ram:SpecifiedTradeSettlementPaymentMeans>
        <ram:TypeCode>58</ram:TypeCode>
        <ram:PayeePartyCreditorFinancialAccount><ram:IBANID>{_xml_escape(sf['iban'])}</ram:IBANID></ram:PayeePartyCreditorFinancialAccount>{bic_el}
      </ram:SpecifiedTradeSettlementPaymentMeans>"""

        inv_ref_xml = (
            f"\n      <ram:InvoiceReferencedDocument><ram:IssuerAssignedID>{_xml_escape(ctx['source_doc_number'])}</ram:IssuerAssignedID></ram:InvoiceReferencedDocument>"
            if ctx.get("source_doc_number")
            else ""
        )

        cii_xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100"
                          xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100"
                          xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100"
                          xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
  <rsm:ExchangedDocumentContext>
    <ram:BusinessProcessSpecifiedDocumentContextParameter>
      <ram:ID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</ram:ID>
    </ram:BusinessProcessSpecifiedDocumentContextParameter>
    <ram:GuidelineSpecifiedDocumentContextParameter>
      <ram:ID>urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0</ram:ID>
    </ram:GuidelineSpecifiedDocumentContextParameter>
  </rsm:ExchangedDocumentContext>
  <rsm:ExchangedDocument>
    <ram:ID>{_xml_escape(doc_num)}</ram:ID>
    <ram:TypeCode>{type_code}</ram:TypeCode>
    <ram:IssueDateTime><udt:DateTimeString format="102">{_xml_escape(issue_cii)}</udt:DateTimeString></ram:IssueDateTime>
  </rsm:ExchangedDocument>
  <rsm:SupplyChainTradeTransaction>
{chr(10).join(line_items_xml)}
    <ram:ApplicableHeaderTradeAgreement>
      <ram:BuyerReference>{_xml_escape(buyer_ref)}</ram:BuyerReference>
      <ram:SellerTradeParty>
        <ram:Name>{_xml_escape(sf['name'])}</ram:Name>
        <ram:DefinedTradeContact>
          <ram:PersonName>{_xml_escape(sf['name'])}</ram:PersonName>
          <ram:TelephoneUniversalCommunication><ram:CompleteNumber>{_xml_escape(sf['phone'])}</ram:CompleteNumber></ram:TelephoneUniversalCommunication>
          <ram:EmailURIUniversalCommunication><ram:URIID>{_xml_escape(sf['email'])}</ram:URIID></ram:EmailURIUniversalCommunication>
        </ram:DefinedTradeContact>
        <ram:PostalTradeAddress>
          <ram:PostcodeCode>{_xml_escape(sf['zip'])}</ram:PostcodeCode>
          <ram:LineOne>{_xml_escape(sf['street'])}</ram:LineOne>
          <ram:CityName>{_xml_escape(sf['city'])}</ram:CityName>
          <ram:CountryID>{_xml_escape(sf['country'])}</ram:CountryID>
        </ram:PostalTradeAddress>{seller_tax_regs}
      </ram:SellerTradeParty>
      <ram:BuyerTradeParty>
        <ram:Name>{_xml_escape(str(bf['display_name']))}</ram:Name>
        <ram:PostalTradeAddress>
          <ram:PostcodeCode>{_xml_escape(str(bf['postal_code']))}</ram:PostcodeCode>
          <ram:LineOne>{_xml_escape(str(bf['street']))}</ram:LineOne>
          <ram:CityName>{_xml_escape(str(bf['city']))}</ram:CityName>
          <ram:CountryID>{_xml_escape(str(bf['country_code']))}</ram:CountryID>
        </ram:PostalTradeAddress>{buyer_vat_reg}
      </ram:BuyerTradeParty>
    </ram:ApplicableHeaderTradeAgreement>
    <ram:ApplicableHeaderTradeDelivery>
      <ram:ActualDeliverySupplyChainEvent>
        <ram:OccurrenceDateTime><udt:DateTimeString format="102">{_xml_escape(ctx['service_date'].replace('-', ''))}</udt:DateTimeString></ram:OccurrenceDateTime>
      </ram:ActualDeliverySupplyChainEvent>
    </ram:ApplicableHeaderTradeDelivery>
    <ram:ApplicableHeaderTradeSettlement>
      <ram:PaymentReference>{_xml_escape(doc_num)}</ram:PaymentReference>
      <ram:InvoiceCurrencyCode>{_xml_escape(currency)}</ram:InvoiceCurrencyCode>{payment_means_xml}
{chr(10).join(tax_xml)}
      <ram:SpecifiedTradePaymentTerms>
        <ram:Description>{_xml_escape(ctx['payment_terms_note'])}</ram:Description>
        <ram:DueDateDateTime><udt:DateTimeString format="102">{_xml_escape(due_cii)}</udt:DateTimeString></ram:DueDateDateTime>
      </ram:SpecifiedTradePaymentTerms>{inv_ref_xml}
      <ram:SpecifiedTradeSettlementHeaderMonetarySummation>
        <ram:LineTotalAmount>{total_net:.2f}</ram:LineTotalAmount>
        <ram:TaxBasisTotalAmount>{total_net:.2f}</ram:TaxBasisTotalAmount>
        <ram:TaxTotalAmount currencyID="{_xml_escape(currency)}">{total_tax:.2f}</ram:TaxTotalAmount>
        <ram:GrandTotalAmount>{total_gross:.2f}</ram:GrandTotalAmount>
        <ram:DuePayableAmount>{total_gross:.2f}</ram:DuePayableAmount>
      </ram:SpecifiedTradeSettlementHeaderMonetarySummation>
    </ram:ApplicableHeaderTradeSettlement>
  </rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>
"""
        return doc_num, cii_xml

    def export_datev_extf_csv(
        self,
        company_id: Optional[str] = None,
        include_drafts: bool = False,
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
    ) -> str:
        """Erzeugt einen DATEV-EXTF-kompatiblen Buchungsstapel (SKR03, Semikolon-CSV)."""
        conn, cid = self._get_conn(company_id)
        try:
            clauses = ["d.doc_type IN ('invoice', 'credit_note')"]
            params: List[Any] = []
            if not include_drafts:
                # Audit v3 1.3.9: 'sent' (versandte, unverbuchte Rechnungen) gehoert in den
                # Buchungsstapel — sonst fielen sie zwischen Versand und Verbuchung unter den Tisch.
                clauses.append("(d.status IN ('booked', 'paid', 'sent') OR (d.status = 'cancelled' AND d.booked_at IS NOT NULL))")
            else:
                clauses.append("d.status != 'cancelled'")
            if date_from:
                clauses.append("d.issue_date >= ?")
                params.append(str(date_from)[:10])
            if date_to:
                clauses.append("d.issue_date <= ?")
                params.append(str(date_to)[:10])

            sql = f"""
                SELECT d.*, e.display_name AS entity_name, e.debtor_no, e.creditor_no
                FROM erp_documents d
                LEFT JOIN crm_entities e ON d.entity_id = e.id
                WHERE {' AND '.join(clauses)}
                ORDER BY d.issue_date ASC, d.doc_number ASC
            """
            docs = [dict(r) for r in conn.execute(sql, params).fetchall()]

            now_stamp = datetime.datetime.now().strftime("%Y%m%d%H%M%S000")
            doc_dates = [str(d.get("issue_date") or "")[:10] for d in docs if d.get("issue_date")]
            first_doc_year = str(doc_dates[0] if doc_dates else "")[:4]
            year_start = f"{first_doc_year}0101" if (len(first_doc_year) == 4 and first_doc_year.isdigit()) else f"{datetime.date.today().year}0101"
            try:
                from backend.corporate_manager import corporate_manager
                comp_cfg = corporate_manager.get_company(cid) or {}
                fy_cfg = re.sub(r"[^0-9]", "", str((comp_cfg.get("tax") or {}).get("fiscal_year_start") or ""))
                if len(fy_cfg) == 8:
                    year_start = fy_cfg
            except Exception as exc:
                logger.debug("Geschäftsjahres-Start der Firma '%s' nicht ermittelbar, nutze Beleg-Default: %s", cid, exc)
            datum_von = re.sub(r"[^0-9]", "", str(date_from or (doc_dates[0] if doc_dates else ""))[:10])
            datum_bis = re.sub(r"[^0-9]", "", str(date_to or (doc_dates[-1] if doc_dates else ""))[:10])
            header_currency = str((docs[0].get("currency") if docs else None) or "EUR").upper()
            stapel_label = f"Archon {cid}"[:30]
            extf_meta = (
                f'"EXTF";700;21;"Buchungsstapel";13;{now_stamp};;"RE";"ArchonOS";'
                f'"";1001;1;{year_start};4;{datum_von};{datum_bis};"{stapel_label}";;1;0;0;"{header_currency}";;;;;;;;'
            )
            col_header = (
                "Umsatz (ohne Soll/Haben-Kz);Soll/Haben-Kennzeichen;WKZ Umsatz;Kurs;Basis-Umsatz;"
                "WKZ Basis-Umsatz;Konto;Gegenkonto (ohne BU-Schlüssel);BU-Schlüssel;Belegdatum;"
                "Belegfeld 1;Belegfeld 2;Skonto;Buchungstext"
            )
            rows = [extf_meta, col_header]

            for d in docs:
                lines = conn.execute(
                    "SELECT tax_rate_pct, line_net, line_gross FROM erp_document_lines WHERE document_id = ?",
                    (d["id"],),
                ).fetchall()
                rate_nets: Dict[float, float] = collections.defaultdict(float)
                rate_gross_fallback: Dict[float, float] = collections.defaultdict(float)
                for ln in lines:
                    r_pct = round(float(ln["tax_rate_pct"] or 0.0), 2)
                    rate_nets[r_pct] += float(ln["line_net"] or 0.0)
                    rate_gross_fallback[r_pct] += float(ln["line_gross"] or 0.0)
                rate_totals: Dict[float, float] = {}
                for r_pct, net_sum in rate_nets.items():
                    if abs(net_sum) > 0:
                        bucket_tax = round(round(net_sum, 2) * (r_pct / 100.0), 2)
                        rate_totals[r_pct] = round(round(net_sum, 2) + bucket_tax, 2)
                    else:
                        rate_totals[r_pct] = round(rate_gross_fallback[r_pct], 2)
                if not rate_totals:
                    inferred_rate = 19.0 if abs(float(d.get("tax_amount") or 0.0)) > 0 else 0.0
                    rate_totals[inferred_rate] = float(d.get("amount_gross") or 0.0)

                issue_raw = str(d.get("issue_date") or datetime.date.today().isoformat())
                try:
                    dt = datetime.date.fromisoformat(issue_raw[:10])
                    belegdatum = dt.strftime("%d%m")
                except ValueError:
                    belegdatum = datetime.date.today().strftime("%d%m")

                is_credit = d.get("doc_type") == "credit_note"
                deb_acct = str(d.get("debtor_no") or "10000")
                doc_num = str(d.get("doc_number") or d["id"])[:36]
                partner_name = str(d.get("entity_name") or "Kunde")[:40]
                currency = str(d.get("currency") or "EUR").upper()
                regime = str(d.get("tax_regime") or "standard_19")

                for rate, gross_sum in rate_totals.items():
                    amt_val = round(abs(gross_sum), 2)
                    if amt_val <= 0:
                        continue
                    sh_flag = "H" if (is_credit or gross_sum < 0) else "S"
                    amt_de = f"{amt_val:.2f}".replace(".", ",")
                    if regime == "small_business":
                        rev_acct, bu_key = "8195", ""
                    elif abs(rate - 19.0) < 0.01:
                        rev_acct, bu_key = "8400", "3"
                    elif abs(rate - 7.0) < 0.01:
                        rev_acct, bu_key = "8300", "2"
                    elif regime == "intra_eu":
                        rev_acct, bu_key = "8125", ""
                    elif regime == "reverse_charge":
                        rev_acct, bu_key = "8337", ""
                    else:
                        rev_acct, bu_key = "8120", ""

                    buchungstext = f"{doc_num} {partner_name}"[:60]
                    rows.append(";".join([
                        amt_de,
                        sh_flag,
                        self._csv_safe(currency),
                        "",
                        "",
                        "",
                        deb_acct,
                        rev_acct,
                        bu_key,
                        belegdatum,
                        self._csv_safe(doc_num),
                        "",
                        "",
                        self._csv_safe(buchungstext),
                    ]))

            return "\r\n".join(rows) + "\r\n"
        finally:
            conn.close()

    def export_zugferd_pdf(self, doc_id: str, company_id: Optional[str] = None) -> Tuple[str, bytes]:
        """Erzeugt ein ZUGFeRD-2.2-/Factur-X-Hybrid-PDF (A4-Beleg + eingebettetes EN-16931-CII-XML `factur-x.xml`)."""
        from backend.erp_zugferd_pdf import build_zugferd_invoice_pdf

        ctx = self._prepare_einvoice_context(doc_id, company_id=company_id)
        doc_num, cii_xml_str = self.export_zugferd_cii_xml(doc_id=doc_id, company_id=company_id)
        pdf_bytes = build_zugferd_invoice_pdf(
            doc=ctx["doc"],
            seller=ctx["seller"],
            buyer=ctx["buyer"],
            embedded_xml=cii_xml_str,
        )
        return doc_num, pdf_bytes

    # =========================================================================
    # 3c. BANKKONTEN-IMPORT (CAMT.053 XML / MT940 / CSV) & OPOS-ABGLEICH (M28)
    # =========================================================================

    @staticmethod
    def _parse_de_amount(raw: Any) -> float:
        s = str(raw or "0").strip().replace("EUR", "").replace("€", "").replace(" ", "")
        if not s:
            return 0.0
        if "," in s and "." in s:
            if s.rfind(",") > s.rfind("."):
                s = s.replace(".", "").replace(",", ".")
            else:
                s = s.replace(",", "")
        elif "," in s:
            s = s.replace(",", ".")
        return round(float(s), 2)

    @staticmethod
    def _xml_local(tag: str) -> str:
        return tag.split("}", 1)[1] if "}" in tag else tag

    @classmethod
    def _xml_first_text(cls, elem: ET.Element, path_names: Tuple[str, ...]) -> str:
        cur: Optional[ET.Element] = elem
        for name in path_names:
            if cur is None:
                return ""
            nxt = None
            for child in list(cur):
                if cls._xml_local(child.tag) == name:
                    nxt = child
                    break
            cur = nxt
        return (cur.text or "").strip() if cur is not None and cur.text else ""

    @classmethod
    def parse_bank_statement(cls, raw_content: str, fmt: str = "auto") -> List[Dict[str, Any]]:
        """Parst ISO 20022 CAMT.053 XML, SWIFT MT940 (.sta) oder Bank-CSV in normierte Umsatz-Dicts."""
        text = str(raw_content or "").lstrip("\ufeff").strip()
        if not text:
            return []

        detected = (fmt or "auto").strip().lower()
        if detected == "auto":
            if text.startswith("<") and ("BkToCstmrStmt" in text or "Ntry" in text or "camt.053" in text.lower()):
                detected = "camt053"
            elif ":61:" in text and (":20:" in text or ":86:" in text):
                detected = "mt940"
            else:
                detected = "csv"

        if detected == "camt053":
            upper_head = text[:4096].upper()
            if "<!DOCTYPE" in upper_head or "<!ENTITY" in upper_head:
                raise ValueError("XXE-/DTD-Deklarationen sind im CAMT.053-Import nicht zulässig.")
            root = ET.fromstring(text)
            txs: List[Dict[str, Any]] = []
            for ntry in root.iter():
                if cls._xml_local(ntry.tag) != "Ntry":
                    continue
                amt_el = next((c for c in list(ntry) if cls._xml_local(c.tag) == "Amt"), None)
                if amt_el is None or not (amt_el.text or "").strip():
                    continue
                raw_amt = cls._parse_de_amount(amt_el.text)
                ccy = (amt_el.attrib.get("Ccy") or "EUR").upper()
                ind = cls._xml_first_text(ntry, ("CdtDbtInd",)).upper()
                signed_amt = -abs(raw_amt) if ind == "DBIT" else abs(raw_amt)
                book_dt = cls._xml_first_text(ntry, ("BookgDt", "Dt")) or cls._xml_first_text(ntry, ("BookgDt", "DtTm"))[:10]
                val_dt = cls._xml_first_text(ntry, ("ValDt", "Dt")) or book_dt

                # Extrahiere Detail-Transaktionen (falls mehrere TxDtls unter NtryDtls, sonst 1 Summenbuchung)
                tx_details = [e for e in ntry.iter() if cls._xml_local(e.tag) == "TxDtls"]
                targets = tx_details or [ntry]
                for td in targets:
                    e2e = cls._xml_first_text(td, ("Refs", "EndToEndId"))
                    dbtr_name = (
                        cls._xml_first_text(td, ("RltdPties", "Dbtr", "Nm"))
                        or cls._xml_first_text(td, ("RltdPties", "Cdtr", "Nm"))
                    )
                    dbtr_iban = (
                        cls._xml_first_text(td, ("RltdPties", "DbtrAcct", "Id", "IBAN"))
                        or cls._xml_first_text(td, ("RltdPties", "CdtrAcct", "Id", "IBAN"))
                    )
                    ustrd_parts = [
                        (u.text or "").strip()
                        for u in td.iter()
                        if cls._xml_local(u.tag) == "Ustrd" and (u.text or "").strip()
                    ]
                    remittance = " ".join(ustrd_parts).strip() or cls._xml_first_text(ntry, ("AddtlNtryInf",))
                    td_amt_el = next((c for c in td.iter() if cls._xml_local(c.tag) == "Amt" and c is not amt_el), None)
                    tx_amt = signed_amt
                    if td_amt_el is not None and (td_amt_el.text or "").strip():
                        v = cls._parse_de_amount(td_amt_el.text)
                        tx_amt = -abs(v) if ind == "DBIT" else abs(v)
                    txs.append({
                        "booking_date": book_dt or datetime.date.today().isoformat(),
                        "value_date": val_dt or book_dt or "",
                        "amount": round(tx_amt, 2),
                        "currency": ccy,
                        "counterparty_name": dbtr_name,
                        "counterparty_iban": dbtr_iban.replace(" ", "").upper(),
                        "remittance_info": remittance,
                        "end_to_end_id": e2e,
                        "source_format": "camt053",
                    })
            return txs

        if detected == "mt940":
            txs = []
            current: Optional[Dict[str, Any]] = None
            stmt_re = re.compile(r"^:61:(\d{6})(?:\d{4})?(C|D|RC|RD)([A-Z]?)([\d,\.]+)")
            for raw_line in text.splitlines():
                line = raw_line.strip()
                m = stmt_re.match(line)
                if m:
                    if current:
                        txs.append(current)
                    yymmdd, cd, _, amt_str = m.groups()
                    bdate = f"20{yymmdd[:2]}-{yymmdd[2:4]}-{yymmdd[4:6]}"
                    val = cls._parse_de_amount(amt_str)
                    cd_clean = str(cd).strip().upper()
                    # Audit v3 1.3.9: MT940-Storno-Codes R^D/R^C haben GEGENLAEUFIGE Vorzeichen:
                    # RD (Retour Habung eines Belastungssaldos) = Geld zurueck -> positiv,
                    # RC (Storno einer Gutschrift) = Belastung -> negativ.
                    if cd_clean == "D":
                        signed = -abs(val)
                    elif cd_clean == "RD":
                        signed = abs(val)
                    elif cd_clean == "RC":
                        signed = -abs(val)
                    else:
                        signed = abs(val)
                    current = {
                        "booking_date": bdate,
                        "value_date": bdate,
                        "amount": round(signed, 2),
                        "currency": "EUR",
                        "counterparty_name": "",
                        "counterparty_iban": "",
                        "remittance_info": "",
                        "end_to_end_id": "",
                        "source_format": "mt940",
                    }
                elif line.startswith(":86:") and current is not None:
                    info = line[4:].strip()
                    current["remittance_info"] = (current["remittance_info"] + " " + info).strip()
                    name_m = re.search(r"\?32([^?]+)", info)
                    iban_m = re.search(r"\?31([A-Z]{2}\d{2}[A-Z0-9]{10,30})", info.replace(" ", ""))
                    if name_m and not current["counterparty_name"]:
                        current["counterparty_name"] = name_m.group(1).strip()
                    if iban_m and not current["counterparty_iban"]:
                        current["counterparty_iban"] = iban_m.group(1).strip()
                elif current is not None and line and not line.startswith(":"):
                    current["remittance_info"] = (current["remittance_info"] + " " + line).strip()
            if current:
                txs.append(current)
            return txs

        # Bank-CSV (Semikolon oder Komma, Standard-Spaltennamen DE/EN)
        delim = ";" if text.splitlines()[0].count(";") >= text.splitlines()[0].count(",") else ","
        reader = csv.DictReader(io.StringIO(text), delimiter=delim)
        txs = []
        for row in reader:
            norm = {str(k or "").strip().lower(): str(v or "").strip() for k, v in row.items()}
            amt_raw = norm.get("betrag") or norm.get("amount") or norm.get("umsatz") or ""
            if not amt_raw:
                continue
            bdate = (
                norm.get("buchungstag")
                or norm.get("booking_date")
                or norm.get("datum")
                or norm.get("date")
                or datetime.date.today().isoformat()
            )
            if re.match(r"^\d{2}\.\d{2}\.\d{4}$", bdate):
                dd, mm, yyyy = bdate.split(".")
                bdate = f"{yyyy}-{mm}-{dd}"
            vdate = norm.get("valutadatum") or norm.get("value_date") or bdate
            if re.match(r"^\d{2}\.\d{2}\.\d{4}$", vdate):
                dd, mm, yyyy = vdate.split(".")
                vdate = f"{yyyy}-{mm}-{dd}"
            txs.append({
                "booking_date": bdate,
                "value_date": vdate,
                "amount": cls._parse_de_amount(amt_raw),
                "currency": (norm.get("waehrung") or norm.get("währung") or norm.get("currency") or "EUR").upper(),
                "counterparty_name": norm.get("auftraggeber") or norm.get("empfaenger") or norm.get("empfänger") or norm.get("name") or norm.get("counterparty") or "",
                "counterparty_iban": (norm.get("iban") or norm.get("konto/iban") or "").replace(" ", "").upper(),
                "remittance_info": norm.get("verwendungszweck") or norm.get("buchungstext") or norm.get("purpose") or norm.get("reference") or "",
                "end_to_end_id": norm.get("ende-zu-ende-referenz") or norm.get("end_to_end_id") or "",
                "source_format": "csv",
            })
        return txs

    def import_and_reconcile_bank_statement(
        self,
        raw_content: str,
        fmt: str = "auto",
        auto_mark_paid: bool = False,
        company_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Importiert Bankumsätze (CAMT.053/MT940/CSV), dedupliziert via SHA-256 und gleicht sie gegen offene Rechnungen (OPOS) ab."""
        parsed = self.parse_bank_statement(raw_content, fmt=fmt)
        conn, cid = self._get_conn(company_id)
        imported = 0
        duplicates = 0
        matched = 0
        auto_paid = 0
        items_out: List[Dict[str, Any]] = []
        docs_to_mark_paid: List[Tuple[str, str]] = []

        try:
            open_invoices = [
                dict(r)
                for r in conn.execute("""
                    SELECT d.id, d.doc_number, d.amount_gross, d.currency, d.status,
                           e.display_name, e.iban AS entity_iban
                    FROM erp_documents d
                    LEFT JOIN crm_entities e ON d.entity_id = e.id
                    WHERE d.doc_type = 'invoice' AND d.status = 'booked'
                """).fetchall()
            ]
            already_assigned_docs: set[str] = set()

            with conn:
                for idx, tx in enumerate(parsed):
                    raw_sig = "|".join([
                        str(tx.get("booking_date") or ""),
                        str(tx.get("value_date") or ""),
                        f"{float(tx.get('amount') or 0.0):.2f}",
                        str(tx.get("currency") or "EUR"),
                        str(tx.get("counterparty_iban") or ""),
                        str(tx.get("counterparty_name") or "").strip().lower(),
                        str(tx.get("end_to_end_id") or ""),
                        str(tx.get("remittance_info") or ""),
                    ])
                    tx_hash = hashlib.sha256(raw_sig.encode("utf-8")).hexdigest()
                    if conn.execute("SELECT 1 FROM erp_bank_transactions WHERE tx_hash = ?", (tx_hash,)).fetchone():
                        duplicates += 1
                        continue

                    best_doc: Optional[Dict[str, Any]] = None
                    best_score = 0.0
                    tx_amt = float(tx.get("amount") or 0.0)
                    remit_upper = f"{tx.get('remittance_info', '')} {tx.get('end_to_end_id', '')}".upper()
                    tx_iban = str(tx.get("counterparty_iban") or "").replace(" ", "").upper()
                    tx_name = str(tx.get("counterparty_name") or "").lower()

                    if tx_amt > 0:
                        for inv in open_invoices:
                            if inv["id"] in already_assigned_docs:
                                continue
                            score = 0.0
                            inv_no = str(inv.get("doc_number") or "").upper()
                            if inv_no and inv_no in remit_upper:
                                score += 0.65
                            if abs(tx_amt - float(inv.get("amount_gross") or 0.0)) <= 0.02:
                                score += 0.30
                            ent_iban = str(inv.get("entity_iban") or "").replace(" ", "").upper()
                            if tx_iban and ent_iban and tx_iban == ent_iban:
                                score += 0.45 if inv_no not in remit_upper else 0.15
                            ent_name = str(inv.get("display_name") or "").lower()
                            if ent_name and tx_name and (ent_name[:8] in tx_name or tx_name[:8] in ent_name):
                                score += 0.10
                            score = min(1.0, round(score, 2))
                            if score > best_score:
                                best_score = score
                                best_doc = inv

                    m_doc_id = ""
                    m_doc_num = ""
                    m_status = "unmatched"
                    if best_doc and best_score >= 0.65:
                        m_doc_id = best_doc["id"]
                        m_doc_num = best_doc["doc_number"]
                        already_assigned_docs.add(m_doc_id)
                        matched += 1
                        m_status = "matched"
                        if auto_mark_paid and best_score >= 0.90:
                            docs_to_mark_paid.append((m_doc_id, f"btx_pending_{idx}"))
                    else:
                        best_score = 0.0

                    tx_id = f"btx-{uuid.uuid4().hex[:10]}"
                    # Verknüpfe echte tx_id für nachfolgenden Atomar-Abgleich
                    if docs_to_mark_paid and docs_to_mark_paid[-1][0] == m_doc_id:
                        docs_to_mark_paid[-1] = (m_doc_id, tx_id)
                    conn.execute("""
                        INSERT INTO erp_bank_transactions (
                            id, booking_date, value_date, amount, currency,
                            counterparty_name, counterparty_iban, remittance_info, end_to_end_id,
                            source_format, tx_hash, matched_doc_id, matched_doc_number,
                            match_confidence, match_status
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, (
                        tx_id,
                        tx["booking_date"],
                        tx["value_date"],
                        tx_amt,
                        tx["currency"],
                        tx["counterparty_name"],
                        tx["counterparty_iban"],
                        tx["remittance_info"],
                        tx["end_to_end_id"],
                        tx["source_format"],
                        tx_hash,
                        m_doc_id,
                        m_doc_num,
                        best_score,
                        m_status,
                    ))
                    imported += 1
                    items_out.append({
                        "id": tx_id,
                        "booking_date": tx["booking_date"],
                        "amount": tx_amt,
                        "currency": tx["currency"],
                        "counterparty_name": tx["counterparty_name"],
                        "remittance_info": tx["remittance_info"],
                        "matched_doc_id": m_doc_id,
                        "matched_doc_number": m_doc_num,
                        "match_confidence": best_score,
                        "match_status": m_status,
                    })
        finally:
            conn.close()

        for doc_id, tx_id in docs_to_mark_paid:
            self.save_document({"id": doc_id, "status": "paid"}, company_id=cid)
            upd_conn, _ = self._get_conn(cid)
            try:
                with upd_conn:
                    upd_conn.execute(
                        "UPDATE erp_bank_transactions SET match_status = 'paid_applied' WHERE id = ?",
                        (tx_id,),
                    )
                auto_paid += 1
                for item in items_out:
                    if item["id"] == tx_id:
                        item["match_status"] = "paid_applied"
            finally:
                upd_conn.close()

        return {
            "company_id": cid,
            "parsed": len(parsed),
            "imported": imported,
            "duplicates_skipped": duplicates,
            "matched": matched,
            "auto_paid": auto_paid,
            "transactions": items_out,
        }

    def list_bank_transactions(
        self,
        company_id: Optional[str] = None,
        match_status: Optional[str] = None,
    ) -> Dict[str, Any]:
        conn, cid = self._get_conn(company_id)
        try:
            sql = "SELECT * FROM erp_bank_transactions"
            params: List[Any] = []
            if match_status and match_status != "all":
                sql += " WHERE match_status = ?"
                params.append(match_status)
            sql += " ORDER BY booking_date DESC, imported_at DESC LIMIT 200"
            rows = [dict(r) for r in conn.execute(sql, params).fetchall()]
            return {"company_id": cid, "total": len(rows), "items": rows}
        finally:
            conn.close()

    def match_bank_transaction(
        self,
        tx_id: str,
        doc_id: str,
        mark_paid: bool = True,
        company_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Verknüpft eine Banktransaktion manuell mit einer Ausgangsrechnung und verbucht sie optional als 'paid'."""
        doc = self.get_document(doc_id, company_id=company_id)
        if not doc:
            raise ValueError(f"Beleg {doc_id} nicht gefunden.")
        cid = _sanitize_company_id(company_id)
        conn, cid = self._get_conn(cid)
        try:
            # Audit v3 1.3.9: ZUERST pruefen, dass die Banktransaktion existiert, DANN die
            # Rechnung irreversibel auf 'paid' setzen (sonst buchte ein Fake-tx_id 'paid').
            row = conn.execute("SELECT * FROM erp_bank_transactions WHERE id = ?", (tx_id,)).fetchone()
            if not row:
                raise ValueError(f"Banktransaktion {tx_id} nicht gefunden.")
            if mark_paid and doc.get("status") != "paid":
                self.save_document({"id": doc_id, "status": "paid"}, company_id=cid)
            new_m_status = "paid_applied" if mark_paid else "matched"
            with conn:
                conn.execute(
                    """
                    UPDATE erp_bank_transactions
                    SET matched_doc_id = ?, matched_doc_number = ?, match_confidence = 1.0, match_status = ?
                    WHERE id = ?
                    """,
                    (doc["id"], doc["doc_number"], new_m_status, tx_id),
                )
            updated_tx = dict(conn.execute("SELECT * FROM erp_bank_transactions WHERE id = ?", (tx_id,)).fetchone())
        finally:
            conn.close()

        return {"transaction": updated_tx, "document": self.get_document(doc_id, company_id=cid)}

    # =========================================================================
    # 4. LAPTOP-POCKETBASE SYNC BRÜCKE (PRO MANDANT)
    # =========================================================================

    def update_sync_config(self, payload: Dict[str, Any], company_id: Optional[str] = None) -> Dict[str, Any]:
        conn, cid = self._get_conn(company_id)
        try:
            with conn:
                conn.execute("""
                    UPDATE erp_sync_config
                    SET pocketbase_url = ?,
                        collection_name = ?,
                        sync_enabled = ?
                    WHERE id = 1
                """, (
                    payload.get("pocketbase_url", "http://127.0.0.1:8090").rstrip("/"),
                    payload.get("collection_name", "kontakte").strip(),
                    1 if payload.get("sync_enabled", True) else 0
                ))
            row = conn.execute("SELECT * FROM erp_sync_config WHERE id = 1").fetchone()
            return dict(row) if row else {}
        finally:
            conn.close()

    def sync_with_pocketbase(
        self,
        company_id: Optional[str] = None,
        mock_records: Optional[List[Dict[str, Any]]] = None
    ) -> Dict[str, Any]:
        """
        Synchronisiert Kontakte & Nachrichtenverläufe aus dem Laptop-PocketBase
        in die isolierte Mandanten-DB (`data/tenants/{company_id}/erp.db`),
        ohne kaufmännische Stammdaten (Debitorennr., USt-IdNr., Rechnungen) zu überschreiben.
        """
        conn, cid = self._get_conn(company_id)
        try:
            cfg_row = conn.execute("SELECT * FROM erp_sync_config WHERE id = 1").fetchone()
            cfg = dict(cfg_row) if cfg_row else {
                "pocketbase_url": "http://127.0.0.1:8090",
                "collection_name": "kontakte",
                "sync_enabled": 1
            }

            pb_records: List[Dict[str, Any]] = []
            if mock_records is not None:
                pb_records = mock_records
            elif os.getenv("POCKETBASE_ENABLED", "false").strip().lower() not in ("1", "true", "yes"):
                return {
                    "success": False,
                    "status": "disabled",
                    "company_id": cid,
                    "message": "PocketBase-Sync deaktiviert (POCKETBASE_ENABLED=false) – Mandanten-DB arbeitet lokal autark."
                }
            else:
                pb_url = str(cfg["pocketbase_url"]).rstrip("/")
                coll = str(cfg["collection_name"])
                url = f"{pb_url}/api/collections/{coll}/records?perPage=500"
                # F0/D03-HIGH: der lokale PocketBase ist KEIN Web-Egress.
                # `public_only=True` verwarf die eigene Default-URL und
                # quittierte dauerhaft 'offline'. Harte Loopback-Allowlist,
                # Redirect-Block + IP-Pinning bleiben in safe_http_request aktiv.
                try:
                    allowed_hosts = pocketbase_allowed_hosts(pb_url)
                except ValueError as host_exc:
                    now_str = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                    with conn:
                        conn.execute(
                            """UPDATE erp_sync_config
                               SET last_sync_at = ?, last_sync_status = 'offline',
                                   last_sync_summary = ? WHERE id = 1""",
                            (now_str, f"PocketBase-Ziel abgewiesen: {host_exc}"),
                        )
                    return {
                        "success": False,
                        "status": "offline",
                        "company_id": cid,
                        "message": str(host_exc),
                    }
                # F5e/D16: Trace-Header + Hop-Span vor dem eigentlichen Hop.
                pb_trace_headers = _pocketbase_trace_headers({"Accept": "application/json"})
                _persist_pocketbase_trace(conn, pb_trace_headers)
                try:
                    # D06-M2: niemals rohes urlopen() — das folgt 3xx automatisch
                    # und könnte eine validierte URL auf IMDS/localhost umlenken.
                    from utils.safe_http import safe_http_request

                    status_code, _resp_headers, raw = safe_http_request(
                        url,
                        method="GET",
                        headers=pb_trace_headers,
                        timeout=4.0,
                        max_bytes=2 * 1024 * 1024,
                        public_only=False,
                        allowed=allowed_hosts,
                    )
                    if status_code != 200:
                        raise RuntimeError(f"HTTP {status_code}")
                    data = json.loads(raw.decode("utf-8"))
                    items = data.get("items") if isinstance(data, dict) else None
                    if not isinstance(items, list):
                        raise ValueError("PocketBase-Antwort ohne items-Liste")
                    pb_records = items
                except Exception as e:
                    now_str = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                    with conn:
                        conn.execute("""
                            UPDATE erp_sync_config
                            SET last_sync_at = ?, last_sync_status = 'offline',
                                last_sync_summary = ?
                            WHERE id = 1
                        """, (now_str, f"PocketBase unter {pb_url} nicht erreichbar/blocks (SSRF-geschützt): {e}. Lokale Mandanten-DB aktiv."))
                    return {
                        "success": False,
                        "status": "offline",
                        "company_id": cid,
                        "trace_id": pb_trace_headers.get("X-Trace-Id", ""),
                        "span_id": pb_trace_headers.get("traceparent", "")[36:52],
                        "message": f"Laptop-PocketBase ({pb_url}) nicht erreichbar – Mandanten-DB arbeitet lokal autark."
                    }

            created_entities = 0
            synced_contacts = 0
            synced_messages = 0
            now_str = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")

            for rec in pb_records:
                pb_id = rec.get("id")
                full_name = (rec.get("name") or "").strip()
                if not full_name or full_name.lower() == "ohne namen":
                    continue

                company_name = (rec.get("unternehmen") or "").strip()
                role_title = (rec.get("rolle") or "").strip()
                email = (rec.get("email") or "").strip()
                linkedin_url = (rec.get("linkedin_url") or "").strip()
                conn_status = (rec.get("status") or "Vernetzt").strip()
                conn_since = (rec.get("vernetzt_am") or "").strip()
                rating = int(rec.get("rating") or 0)
                tags = rec.get("tags") if isinstance(rec.get("tags"), list) else ["LinkedIn Sync"]

                entity_id = None
                if company_name:
                    ent_row = conn.execute(
                        "SELECT id, rating FROM crm_entities WHERE LOWER(display_name) = LOWER(?)",
                        (company_name,)
                    ).fetchone()
                    if ent_row:
                        entity_id = ent_row["id"]
                        if rating > (ent_row["rating"] or 0):
                            with conn:
                                conn.execute("UPDATE crm_entities SET rating = ? WHERE id = ?", (rating, entity_id))
                    else:
                        entity_id = f"ent-{uuid.uuid4().hex[:8]}"
                        with conn:
                            conn.execute("""
                                INSERT INTO crm_entities (
                                    id, entity_type, display_name, is_partner, status,
                                    rating, tags_json, created_at, updated_at
                                ) VALUES (?, 'organization', ?, 1, 'lead', ?, ?, ?, ?)
                            """, (
                                entity_id, company_name, rating,
                                json.dumps(tags, ensure_ascii=False), now_str, now_str
                            ))
                        created_entities += 1

                # Kontakt abgleichen (über pocketbase_id, linkedin_url oder Name)
                cnt_row = None
                if pb_id:
                    cnt_row = conn.execute("SELECT id FROM crm_contacts WHERE pocketbase_id = ?", (pb_id,)).fetchone()
                if not cnt_row and linkedin_url:
                    cnt_row = conn.execute("SELECT id FROM crm_contacts WHERE LOWER(linkedin_url) = LOWER(?)", (linkedin_url,)).fetchone()
                if not cnt_row:
                    cnt_row = conn.execute("SELECT id FROM crm_contacts WHERE LOWER(full_name) = LOWER(?)", (full_name,)).fetchone()

                # D03/HIGH (F012): ERP-Spec erlaubt NUR Netzwerk-/Kommunikations-
                # daten. entity_id/is_primary sind kaufmaennische ERP-Felder und
                # duerfen vom PocketBase-Sync NIE geschrieben werden — fehlte
                # 'unternehmen' im PB-Record, wurde die Firma still auf NULL
                # gesetzt und der Primärkontakt degradiert. Bestehende Werte
                # bleiben in save_contact() ueber COALESCE erhalten.
                contact_payload = {
                    "id": cnt_row["id"] if cnt_row else f"cnt-{uuid.uuid4().hex[:8]}",
                    "full_name": full_name,
                    "role_title": role_title,
                    "email": email,
                    "linkedin_url": linkedin_url,
                    "connection_status": conn_status,
                    "connected_since": conn_since,
                    "rating": rating,
                    "tags": tags,
                    "pocketbase_id": pb_id,
                }
                saved_cnt = self.save_contact(contact_payload, company_id=cid)
                # Nur NEUE Kontakte mit der Firma verknüpfen, die aus
                # `unternehmen` aufgelöst wurde. Bei BESTEHENDEN Kontakten bleibt
                # die ERP-Firmenverknüpfung unangetastet (H-03-2).
                if entity_id and cnt_row is None and saved_cnt.get("id"):
                    with conn:
                        has_primary = conn.execute(
                            "SELECT 1 FROM crm_contacts WHERE entity_id = ? AND is_primary = 1 LIMIT 1",
                            (entity_id,),
                        ).fetchone()
                        conn.execute(
                            "UPDATE crm_contacts SET entity_id = ? "
                            "WHERE id = ? AND entity_id IS NULL",
                            (entity_id, saved_cnt["id"]),
                        )
                        if not has_primary:
                            conn.execute(
                                "UPDATE crm_contacts SET is_primary = 1 WHERE id = ?",
                                (saved_cnt["id"],),
                            )
                synced_contacts += 1

                # Nachrichtenverlauf importieren
                history = rec.get("nachrichtenverlauf") or []
                if isinstance(history, list):
                    for msg in history:
                        if not isinstance(msg, dict):
                            continue
                        msg_id = msg.get("messageId") or f"pb_{pb_id}_{hash(msg.get('text', ''))}"
                        self.add_interaction({
                            "entity_id": entity_id,
                            "contact_id": saved_cnt.get("id"),
                            "channel": "linkedin" if "linkedin" in str(msg_id).lower() else "email_in",
                            "direction": msg.get("type", "inbound"),
                            "external_msg_id": msg_id,
                            "sender_name": msg.get("sender_name", full_name),
                            "sender_email": msg.get("sender_email", email),
                            "subject": msg.get("subject", "Nachricht"),
                            "body_text": msg.get("text", ""),
                            "occurred_at": msg.get("timestamp") or now_str
                        }, company_id=cid)
                        synced_messages += 1

            summary = f"{synced_contacts} Kontakte, {created_entities} neue Firmen und {synced_messages} Nachrichten synchronisiert."
            with conn:
                conn.execute("""
                    UPDATE erp_sync_config
                    SET last_sync_at = ?, last_sync_status = 'ok', last_sync_summary = ?
                    WHERE id = 1
                """, (now_str, summary))

            return {
                "success": True,
                "status": "ok",
                "company_id": cid,
                "created_entities": created_entities,
                "synced_contacts": synced_contacts,
                "synced_messages": synced_messages,
                "trace_id": pb_trace_headers.get("X-Trace-Id", "") if mock_records is None else "",
                "span_id": pb_trace_headers.get("traceparent", "")[36:52] if mock_records is None else "",
                "summary": summary
            }
        finally:
            conn.close()


erp_manager = ERPManager()
