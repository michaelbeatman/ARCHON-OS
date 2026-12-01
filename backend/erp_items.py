"""P3-A — Artikel-/Leistungsstamm inklusive Marge und Lagerbestand.

Verfahren: Methoden unverändert aus ``backend/erp_manager.py`` verschoben.
Die Fassade re-exportiert alle Namen; ``backend.erp_support`` hält die
dynamische Verbindung zu den dort verbliebenen Modul-Helfern.
"""

import collections  # noqa: F401
import csv  # noqa: F401
import datetime
import hashlib  # noqa: F401
import io  # noqa: F401
import json  # noqa: F401
import logging  # noqa: F401
import os  # noqa: F401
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
    _persist_pocketbase_trace,  # noqa: F401
    _pocketbase_trace_headers,  # noqa: F401
    _sanitize_company_id,  # noqa: F401
    ensure_gobd_trigger,  # noqa: F401
    get_tenant_db_path,  # noqa: F401
    logger,  # noqa: F401
    pocketbase_allowed_hosts,  # noqa: F401
)


from backend._mixin_protocols import ERPMixinBase


class ERPItemsMixin(ERPMixinBase):
    """Artikel-/Leistungsstamm inklusive Marge und Lagerbestand."""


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
