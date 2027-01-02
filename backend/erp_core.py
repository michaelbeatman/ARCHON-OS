"""P3-A — ERP-Kern: Mandantenverbindungen, Schema, Sequenzen, Seed und Mandantenübersicht.

Verfahren: Methoden unverändert aus ``backend/erp_manager.py`` verschoben.
Die Fassade re-exportiert alle Namen; ``backend.erp_support`` hält die
dynamische Verbindung zu den dort verbliebenen Modul-Helfern.
"""

import collections  # noqa: F401
import csv  # noqa: F401
import datetime
import hashlib  # noqa: F401
import io  # noqa: F401
import json
import logging  # noqa: F401
import os
import re  # noqa: F401
import sqlite3
import uuid  # noqa: F401
import xml.etree.ElementTree as ET  # noqa: F401
from typing import Any, Dict, List, Optional, Tuple, cast  # noqa: F401
from urllib.parse import urlsplit  # noqa: F401
from xml.sax.saxutils import escape as _xml_escape  # noqa: F401

from backend.erp_support import (
    DB_BUSY_TIMEOUT_MS,
    WORKSPACE_DIR,
    _as_dict,  # noqa: F401
    _persist_pocketbase_trace,  # noqa: F401
    _pocketbase_trace_headers,  # noqa: F401
    _sanitize_company_id,
    ensure_gobd_trigger,
    get_tenant_db_path,
    logger,
    pocketbase_allowed_hosts,  # noqa: F401
)


class ERPCoreMixin:
    """ERP-Kern: Mandantenverbindungen, Schema, Sequenzen, Seed und Mandantenübersicht."""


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
            # WB-1: Belegpositionen werden je Dokument in Positionsreihenfolge gelesen.
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_document_lines_doc_pos "
                "ON erp_document_lines(document_id, pos_no);"
            )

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
