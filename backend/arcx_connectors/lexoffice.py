"""Connector fuer Lexware Office (frueher lexoffice). API: https://developers.lexware.io/docs/"""
from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, Mapping
from zoneinfo import ZoneInfo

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

_UPLOAD_TYPES = (".pdf", ".jpg", ".jpeg", ".png", ".xml")
_UPLOAD_LIMIT = 5 * 1024 * 1024


def _connect(credentials: Mapping[str, str]) -> Api:
    key = credential(credentials, "LEXOFFICE_API_KEY", "API-Schlüssel von Lexware Office")
    return Api("Lexware Office", "https://api.lexware.io/v1", {"Authorization": f"Bearer {key}"})


def _contact(row: Dict[str, Any]) -> Dict[str, Any]:
    person, company = row.get("person") or {}, row.get("company") or {}
    mails = [m for values in (row.get("emailAddresses") or {}).values() for m in values or []]
    roles = row.get("roles") or {}
    return {
        "id": row.get("id"),
        "name": company.get("name") or f"{person.get('firstName') or ''} {person.get('lastName') or ''}".strip(),
        "email": mails[0] if mails else "",
        "kundennummer": (roles.get("customer") or {}).get("number"),
        "lieferantennummer": (roles.get("vendor") or {}).get("number"),
    }


async def list_contacts(api: Api, inputs: Inputs) -> Result:
    search = inputs.text("search")
    if search and len(search) < 3:
        raise ConnectorError("INPUT_INVALID", "Die Suche braucht mindestens 3 Zeichen.")
    data = await api.get_json("contacts", {"email" if "@" in search else "name": search, "page": 0, "size": inputs.limit()})
    rows = [_contact(r) for r in data.get("content") or []]
    return Result(f"{len(rows)} von {data.get('totalElements', len(rows))} Kontakten.", rows)


async def list_vouchers(api: Api, inputs: Inputs) -> Result:
    data = await api.get_json("voucherlist", {
        "voucherType": inputs.text("search") or "any", "voucherStatus": inputs.text("status") or "any",
        "page": 0, "size": inputs.limit(), "sort": "voucherDate,DESC"})
    rows = [{
        "id": r.get("id"), "art": r.get("voucherType"), "nummer": r.get("voucherNumber"), "status": r.get("voucherStatus"),
        "datum": str(r.get("voucherDate") or "")[:10], "faellig": str(r.get("dueDate") or "")[:10],
        "kontakt": r.get("contactName"), "betrag": r.get("totalAmount"), "offen": r.get("openAmount"), "waehrung": r.get("currency"),
    } for r in data.get("content") or []]
    return Result(f"{len(rows)} von {data.get('totalElements', len(rows))} Belegen.", rows)


async def get_invoice_pdf(api: Api, inputs: Inputs) -> Result:
    record = inputs.uuid()
    data = await api.get(f"invoices/{record}/file", accept="application/pdf")
    if not data.startswith(b"%PDF"):
        raise ConnectorError("CONNECTOR_BAD_ANSWER", "Lexware Office hat kein PDF geliefert. Entwürfe haben noch keins.")
    return Result("Rechnung als PDF gespeichert.", file=(f"rechnung_{record}.pdf", data), record_id=record)


async def create_contact(api: Api, inputs: Inputs) -> Result:
    body: Dict[str, Any] = {"version": 0, "roles": {"customer": {}}, "company": {"name": inputs.need("name")}}
    if inputs.payload.get("email"):
        body["emailAddresses"] = {"business": [str(inputs.payload["email"])]}
    record = str((await api.post_json("contacts", body)).get("id") or "")
    return Result(f"Kunde angelegt, ID {record}.", record_id=record)


async def create_invoice_draft(api: Api, inputs: Inputs) -> Result:
    now = datetime.now(ZoneInfo("Europe/Berlin")).isoformat(timespec="milliseconds")
    if inputs.payload.get("contact_id"):
        address: Dict[str, Any] = {"contactId": inputs.uuid(inputs.payload["contact_id"])}
    else:
        address = {"name": inputs.need("name"), "countryCode": str(inputs.payload.get("country") or "DE")}
    body = {
        "voucherDate": now, "address": address,
        "lineItems": [{
            "type": "custom", "name": item["name"] or "Position", "quantity": item["quantity"],
            "unitName": str(item.get("unit") or "Stück"),
            "unitPrice": {"currency": "EUR", "netAmount": item["price_net"], "taxRatePercentage": tax_rate(item)},
        } for item in inputs.items()],
        "totalPrice": {"currency": "EUR"}, "taxConditions": {"taxType": "net"}, "shippingConditions": {"shippingType": "none"},
    }
    # Ohne finalize=true entsteht immer ein Entwurf. Festschreiben und Versenden bleibt beim Menschen.
    record = str((await api.post_json("invoices", body)).get("id") or "")
    return Result(f"Rechnungsentwurf angelegt, ID {record}. Bitte Leistungsdatum und Angaben in Lexware Office prüfen.", record_id=record)


async def upload_voucher(api: Api, inputs: Inputs) -> Result:
    file = inputs.file()
    if file.suffix.lower() not in _UPLOAD_TYPES or file.stat().st_size > _UPLOAD_LIMIT:
        raise ConnectorError("INPUT_INVALID", "Erlaubt sind PDF, JPG, PNG und XML bis 5 MB.")
    record = str((await api.post_file("files", file, {"type": "voucher"})).get("id") or "")
    return Result(f"{file.name} hochgeladen, ID {record}.", record_id=record)


CONNECTOR = Connector(
    "Lexware Office", _connect,
    read={"list_contacts": list_contacts, "list_vouchers": list_vouchers, "get_invoice_pdf": get_invoice_pdf},
    write={"create_contact": create_contact, "create_invoice_draft": create_invoice_draft, "upload_voucher": upload_voucher},
)


async def run_aex(
    inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any], credentials: Mapping[str, str],
) -> Dict[str, Any]:
    return await run_connector(CONNECTOR, inputs, artifact_dir, node, credentials)
