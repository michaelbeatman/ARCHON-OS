"""P3-A — Beleg- und Billing-Domäne: Belegfluss, Storno, Lagerbuchung, GoBD.

Verfahren: Methoden unverändert aus ``backend/erp_manager.py`` verschoben.
Die Fassade re-exportiert alle Namen; ``backend.erp_support`` hält die
dynamische Verbindung zu den dort verbliebenen Modul-Helfern.
"""

import collections
import csv  # noqa: F401
import datetime
import hashlib  # noqa: F401
import io  # noqa: F401
import json
import logging  # noqa: F401
import os  # noqa: F401
import re  # noqa: F401
import sqlite3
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
    logger,
    pocketbase_allowed_hosts,  # noqa: F401
)


from backend._mixin_protocols import ERPMixinBase


class ERPDocumentsMixin(ERPMixinBase):
    """Beleg- und Billing-Domäne: Belegfluss, Storno, Lagerbuchung, GoBD."""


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
