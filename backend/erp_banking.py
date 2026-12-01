"""P3-A — Bankdomäne: CAMT/MT940/CSV-Parsing und OPOS-Abgleich.

Verfahren: Methoden unverändert aus ``backend/erp_manager.py`` verschoben.
Die Fassade re-exportiert alle Namen; ``backend.erp_support`` hält die
dynamische Verbindung zu den dort verbliebenen Modul-Helfern.
"""

import collections  # noqa: F401
import csv
import datetime
import hashlib
import io
import json  # noqa: F401
import logging  # noqa: F401
import os  # noqa: F401
import re
import sqlite3  # noqa: F401
import uuid
import xml.etree.ElementTree as ET
from typing import Any, Dict, List, Optional, Tuple, cast  # noqa: F401
from urllib.parse import urlsplit  # noqa: F401
from xml.sax.saxutils import escape as _xml_escape  # noqa: F401

from backend.erp_support import (
    DB_BUSY_TIMEOUT_MS,  # noqa: F401
    WORKSPACE_DIR,  # noqa: F401
    _as_dict,  # noqa: F401
    _persist_pocketbase_trace,  # noqa: F401
    _pocketbase_trace_headers,  # noqa: F401
    _sanitize_company_id,
    ensure_gobd_trigger,  # noqa: F401
    get_tenant_db_path,  # noqa: F401
    logger,  # noqa: F401
    pocketbase_allowed_hosts,  # noqa: F401
)


from backend._mixin_protocols import ERPMixinBase


class ERPBankingMixin(ERPMixinBase):
    """Bankdomäne: CAMT/MT940/CSV-Parsing und OPOS-Abgleich."""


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
