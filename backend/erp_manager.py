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



from backend.erp_banking import ERPBankingMixin  # noqa: E402
from backend.erp_core import ERPCoreMixin  # noqa: E402
from backend.erp_documents import ERPDocumentsMixin  # noqa: E402
from backend.erp_entities import ERPEntitiesMixin  # noqa: E402
from backend.erp_exports import ERPExportsMixin  # noqa: E402
from backend.erp_items import ERPItemsMixin  # noqa: E402
from backend.erp_sync import ERPSyncMixin  # noqa: E402

# add_interaction (def add_interaction, jetzt backend/erp_entities.py): der
# DATENVERLUST verhindert-Guard bleibt dort unverändert; INSERT OR IGNORE ist
# für Kollisionen weiterhin verboten. Der Hinweis dokumentiert den Umzug der
# CRM-Timeline-Methode für source-pinnende Audittests.


class ERPManager(ERPCoreMixin, ERPEntitiesMixin, ERPItemsMixin, ERPDocumentsMixin, ERPExportsMixin, ERPBankingMixin, ERPSyncMixin):
    """Mandantenfähige CRM- & Mini-ERP-Engine für Archon OS (Fassade)."""

    # Verhalten unverändert: alle Methoden liegen in den Domänen-Mixins.


erp_manager = ERPManager()

__all__ = [
    "ERPManager",
    "erp_manager",
    "ERPCoreMixin",
    "ERPEntitiesMixin",
    "ERPItemsMixin",
    "ERPDocumentsMixin",
    "ERPExportsMixin",
    "ERPBankingMixin",
    "ERPSyncMixin",
    "WORKSPACE_DIR",
    "TENANTS_BASE_DIR",
    "_DEFAULT_TENANTS_BASE_DIR",
    "logger",
    "_as_dict",
    "_sanitize_company_id",
    "_POCKETBASE_LOOPBACK_HOSTS",
    "_pocketbase_trace_headers",
    "_persist_pocketbase_trace",
    "pocketbase_allowed_hosts",
    "get_tenant_db_path",
    "_GOBD_TRIGGER_SQL",
    "ensure_gobd_trigger",
    "collections",
    "csv",
    "datetime",
    "hashlib",
    "io",
    "json",
    "logging",
    "os",
    "re",
    "sqlite3",
    "uuid",
    "ET",
    "Any",
    "Dict",
    "List",
    "Optional",
    "Tuple",
    "cast",
    "urlsplit",
    "_xml_escape",
    "_APP_DATA_DIR",
    "DB_BUSY_TIMEOUT_MS",
]
