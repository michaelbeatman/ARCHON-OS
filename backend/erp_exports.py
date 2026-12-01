"""P3-A — Export-Domäne: XRechnung, ZUGFeRD CII/PDF und DATEV EXTF.

Verfahren: Methoden unverändert aus ``backend/erp_manager.py`` verschoben.
Die Fassade re-exportiert alle Namen; ``backend.erp_support`` hält die
dynamische Verbindung zu den dort verbliebenen Modul-Helfern.
"""

import collections
import csv  # noqa: F401
import datetime
import hashlib  # noqa: F401
import io  # noqa: F401
import json  # noqa: F401
import logging  # noqa: F401
import os  # noqa: F401
import re
import sqlite3  # noqa: F401
import uuid  # noqa: F401
import xml.etree.ElementTree as ET  # noqa: F401
from typing import Any, Dict, List, Optional, Tuple, cast  # noqa: F401
from urllib.parse import urlsplit  # noqa: F401
from xml.sax.saxutils import escape as _xml_escape

from backend.erp_support import (
    DB_BUSY_TIMEOUT_MS,  # noqa: F401
    WORKSPACE_DIR,  # noqa: F401
    _as_dict,
    _persist_pocketbase_trace,  # noqa: F401
    _pocketbase_trace_headers,  # noqa: F401
    _sanitize_company_id,
    ensure_gobd_trigger,  # noqa: F401
    get_tenant_db_path,  # noqa: F401
    logger,
    pocketbase_allowed_hosts,  # noqa: F401
)


from backend._mixin_protocols import ERPMixinBase


class ERPExportsMixin(ERPMixinBase):
    """Export-Domäne: XRechnung, ZUGFeRD CII/PDF und DATEV EXTF."""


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
