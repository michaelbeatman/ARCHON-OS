"""Connector fuer sevDesk (Buchhaltung 2.0). API: https://api.sevdesk.de/"""
from __future__ import annotations

import base64
import binascii
from datetime import date
from typing import Any, Dict, List, Mapping

from backend.arcx_connectors import (
    Api,
    Connector,
    ConnectorError,
    Inputs,
    Result,
    credential,
    run_connector,
    tax_rate,
)

_STATUS = {"50": "deaktiviert", "100": "Entwurf", "200": "offen", "750": "teilbezahlt", "1000": "bezahlt"}
# Steuerregel -> erlaubte Saetze. Andere Regeln (Ausland, Reverse Charge) legt der Mensch in sevDesk an.
_TAX_RULES = {1: (0.0, 7.0, 19.0), 11: (0.0,)}
_GERMANY = _PIECE = 1
_CUSTOMER = 3


def _connect(credentials: Mapping[str, str]) -> Api:
    token = credential(credentials, "SEVDESK_API_TOKEN", "API-Token von sevDesk")
    return Api("sevDesk", "https://my.sevdesk.de/api/v1", {"Authorization": token})


def _ref(number: int, name: str) -> Dict[str, Any]:
    return {"id": number, "objectName": name}


def _objects(answer: Any) -> List[Dict[str, Any]]:
    found = answer.get("objects") if isinstance(answer, dict) else None
    return [found] if isinstance(found, dict) else [x for x in found or [] if isinstance(x, dict)]


def _name(row: Mapping[str, Any]) -> str:
    return str(row.get("name") or f"{row.get('surename') or ''} {row.get('familyname') or ''}".strip())


async def list_contacts(api: Api, inputs: Inputs) -> Result:
    data = await api.get_json("Contact", {"name": inputs.text("search"), "depth": 1, "limit": inputs.limit()})
    rows = [{"id": r.get("id"), "name": _name(r), "kundennummer": r.get("customerNumber")} for r in _objects(data)]
    return Result(f"{len(rows)} Kontakte.", rows)


async def list_invoices(api: Api, inputs: Inputs) -> Result:
    status = {v: k for k, v in _STATUS.items()}.get(inputs.text("status"), inputs.text("status"))
    if status and status not in ("100", "200", "1000"):
        raise ConnectorError("INPUT_INVALID", "Als Status geht Entwurf, offen oder bezahlt.")
    data = await api.get_json("Invoice", {
        "invoiceNumber": inputs.text("search"), "status": status, "embed": "contact", "limit": inputs.limit()})
    rows = [{
        "id": r.get("id"), "nummer": r.get("invoiceNumber"), "datum": str(r.get("invoiceDate") or "")[:10],
        "status": _STATUS.get(str(r.get("status")), r.get("status")), "kontakt": _name(r.get("contact") or {}),
        "betrag_brutto": r.get("sumGross"), "waehrung": r.get("currency"),
    } for r in _objects(data)]
    return Result(f"{len(rows)} Rechnungen.", rows)


async def get_invoice_pdf(api: Api, inputs: Inputs) -> Result:
    record = inputs.number_id()
    # preventSendBy: Ohne das markiert sevDesk die Rechnung beim Abruf als versendet.
    found = _objects(await api.get_json(f"Invoice/{record}/getPdf", {"preventSendBy": "true"}))
    try:
        data = base64.b64decode(str(found[0].get("content") or ""), validate=True) if found else b""
    except binascii.Error:
        data = b""
    if not data.startswith(b"%PDF"):
        raise ConnectorError("CONNECTOR_BAD_ANSWER", "sevDesk hat kein PDF geliefert.")
    return Result("Rechnung als PDF gespeichert.", file=(f"rechnung_{record}.pdf", data), record_id=str(record))


async def create_contact(api: Api, inputs: Inputs) -> Result:
    found = _objects(await api.post_json("Contact", {"name": inputs.need("name"), "category": _ref(_CUSTOMER, "Category")}))
    record = str(found[0].get("id") or "") if found else ""
    return Result(f"Kunde angelegt, ID {record}.", record_id=record)


async def create_invoice_draft(api: Api, inputs: Inputs) -> Result:
    contact = inputs.number_id(inputs.need("contact_id"))
    rule = inputs.number_id(inputs.payload.get("tax_rule") or 1)
    if rule not in _TAX_RULES:
        raise ConnectorError("INPUT_INVALID", "Als tax_rule geht 1 (umsatzsteuerpflichtig) oder 11 (Kleinunternehmer).")
    positions = []
    for index, item in enumerate(inputs.items(), start=1):
        if tax_rate(item) not in _TAX_RULES[rule]:
            raise ConnectorError("INPUT_INVALID", f"Der Steuersatz {tax_rate(item):g} % passt nicht zu tax_rule {rule}.")
        positions.append({
            "objectName": "InvoicePos", "mapAll": True, "name": item["name"] or "Position", "quantity": item["quantity"],
            "price": item["price_net"], "priceNet": item["price_net"], "taxRate": tax_rate(item),
            "unity": _ref(_PIECE, "Unity"), "positionNumber": index,
        })
    users = _objects(await api.get_json("SevUser", {"limit": 1}))
    if not users:
        raise ConnectorError("CONNECTOR_BAD_ANSWER", "sevDesk nennt keinen Benutzer als Ansprechpartner.")
    body = {
        "invoice": {
            "objectName": "Invoice", "mapAll": True, "contact": _ref(contact, "Contact"),
            "contactPerson": _ref(int(users[0]["id"]), "SevUser"), "invoiceDate": date.today().strftime("%d.%m.%Y"),
            "status": 100, "invoiceType": "RE", "currency": "EUR", "discount": 0, "showNet": True, "taxRate": 0,
            "taxRule": _ref(rule, "TaxRule"), "taxText": "Umsatzsteuer" if rule == 1 else "Kein Ausweis von Umsatzsteuer nach § 19 UStG",
            "taxType": "default" if rule == 1 else "ss", "addressCountry": _ref(_GERMANY, "StaticCountry"),
        },
        "invoicePosSave": positions, "invoicePosDelete": None, "takeDefaultAddress": True,
    }
    found = _objects(await api.post_json("Invoice/Factory/saveInvoice", body))
    record = str((found[0].get("invoice") or {}).get("id") or "") if found else ""
    return Result(f"Rechnungsentwurf angelegt, ID {record}. Bitte in sevDesk prüfen.", record_id=record)


CONNECTOR = Connector(
    "sevDesk", _connect,
    read={"list_contacts": list_contacts, "list_invoices": list_invoices, "get_invoice_pdf": get_invoice_pdf},
    write={"create_contact": create_contact, "create_invoice_draft": create_invoice_draft},
)


async def run_aex(
    inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any], credentials: Mapping[str, str],
) -> Dict[str, Any]:
    return await run_connector(CONNECTOR, inputs, artifact_dir, node, credentials)
