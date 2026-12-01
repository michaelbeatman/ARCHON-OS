"""P3-A — CRM-Domäne: Parteien, Ansprechpartner und Kommunikations-Timeline.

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
import os  # noqa: F401
import re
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
    _persist_pocketbase_trace,  # noqa: F401
    _pocketbase_trace_headers,  # noqa: F401
    _sanitize_company_id,  # noqa: F401
    ensure_gobd_trigger,  # noqa: F401
    get_tenant_db_path,  # noqa: F401
    logger,  # noqa: F401
    pocketbase_allowed_hosts,  # noqa: F401
)


from backend._mixin_protocols import ERPMixinBase


class ERPEntitiesMixin(ERPMixinBase):
    """CRM-Domäne: Parteien, Ansprechpartner und Kommunikations-Timeline."""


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
