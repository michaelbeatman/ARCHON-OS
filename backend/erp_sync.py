"""P3-A — Externe Synchronisation mit PocketBase (Loopback-Regeln, Trace-Header).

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
import sqlite3  # noqa: F401
import uuid
import xml.etree.ElementTree as ET  # noqa: F401
from typing import Any, Dict, List, Optional, Tuple, cast  # noqa: F401
from urllib.parse import urlsplit  # noqa: F401
from xml.sax.saxutils import escape as _xml_escape  # noqa: F401

from backend.erp_support import (
    DB_BUSY_TIMEOUT_MS,  # noqa: F401
    WORKSPACE_DIR,  # noqa: F401
    _as_dict,  # noqa: F401
    _persist_pocketbase_trace,
    _pocketbase_trace_headers,
    _sanitize_company_id,  # noqa: F401
    ensure_gobd_trigger,  # noqa: F401
    get_tenant_db_path,  # noqa: F401
    logger,  # noqa: F401
    pocketbase_allowed_hosts,
)


from backend._mixin_protocols import ERPMixinBase


class ERPSyncMixin(ERPMixinBase):
    """Externe Synchronisation mit PocketBase (Loopback-Regeln, Trace-Header)."""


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
