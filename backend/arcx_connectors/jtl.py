"""Connector fuer JTL-Wawi im eigenen Netz. API: https://developer.jtl-software.com/products/erpapi/openapi

JTL gibt den Schluessel nur nach einer einmaligen Anmeldung der App heraus, siehe ``jtl_register.py``.
"""
from __future__ import annotations

from typing import Any, Dict, List, Mapping

from backend.arcx_connectors import (
    Api,
    Connector,
    ConnectorError,
    Inputs,
    Result,
    credential,
    own_server,
    run_connector,
)

APP_VERSION = "1.0.0"
APP_ID = f"Archon-OS/{APP_VERSION}"
API_PATH = "api/eazybusiness"
# Je Artikel ist eine eigene Abfrage noetig.
_STOCK_ITEMS = 10
_STOCK_ROWS = 100


def _connect(credentials: Mapping[str, str]) -> Api:
    base = own_server(credential(credentials, "JTL_URL", "Adresse der JTL-Wawi API"))
    key = credential(credentials, "JTL_API_KEY", "API-Schlüssel von JTL-Wawi")
    return Api("JTL-Wawi", f"{base}/{API_PATH}", {"Authorization": f"Wawi {key}", "X-AppID": APP_ID, "X-AppVersion": APP_VERSION}, private=True)


def _lower(value: Any) -> Any:
    """Je nach Version heissen die Felder ``SKU``, ``sKU`` oder ``sku``."""
    if isinstance(value, dict):
        return {str(k).lower(): _lower(v) for k, v in value.items()}
    return [_lower(v) for v in value] if isinstance(value, list) else value


async def _page(api: Api, path: str, query: Mapping[str, Any]) -> Dict[str, Any]:
    answer = _lower(await api.get_json(path, query))
    # Kleine Stammdaten kommen als einfache Liste.
    page = {"items": answer} if isinstance(answer, list) else answer
    if not isinstance(page, dict) or not isinstance(page.get("items"), list):
        raise ConnectorError("CONNECTOR_BAD_ANSWER", "JTL-Wawi antwortet nicht wie erwartet.")
    return page


async def _rows(api: Api, path: str, query: Mapping[str, Any]) -> List[Dict[str, Any]]:
    return (await _page(api, path, query))["items"]


def _name(row: Mapping[str, Any]) -> str:
    address = row.get("billingaddress") or {}
    return str(address.get("company") or f"{address.get('firstname') or ''} {address.get('lastname') or ''}".strip())


async def list_customers(api: Api, inputs: Inputs) -> Result:
    rows = [{
        "id": r.get("id"), "kundennummer": r.get("number"), "name": _name(r),
        "email": (r.get("billingaddress") or {}).get("emailaddress"), "ort": (r.get("billingaddress") or {}).get("city"),
    } for r in await _rows(api, "customers", {"searchKeyWord": inputs.text("search"), "pageSize": inputs.limit()})]
    return Result(f"{len(rows)} Kunden.", rows)


async def list_orders(api: Api, inputs: Inputs) -> Result:
    rows = [{
        "id": r.get("id"), "nummer": r.get("number"), "datum": str(r.get("salesorderdate") or "")[:10], "kunde": _name(r),
        "storniert": "ja" if r.get("iscancelled") else "nein",
    } for r in await _rows(api, "salesOrders", {"salesOrderNumber": inputs.text("search"), "pageSize": inputs.limit()})]
    return Result(f"{len(rows)} Aufträge.", rows)


async def list_items(api: Api, inputs: Inputs) -> Result:
    rows = [{
        "id": r.get("id"), "sku": r.get("sku"), "name": r.get("name"), "preis_netto": (r.get("itempricedata") or {}).get("salespricenet"),
    } for r in await _rows(api, "items", {"searchKeyWord": inputs.text("search"), "pageSize": inputs.limit()})]
    return Result(f"{len(rows)} Artikel.", rows)


async def check_stock(api: Api, inputs: Inputs) -> Result:
    if not inputs.text("search"):
        raise ConnectorError("INPUT_INVALID", "Bitte unter search einen Artikel angeben.")
    found = await _rows(api, "items", {"searchKeyWord": inputs.text("search"), "pageSize": min(inputs.limit(), _STOCK_ITEMS)})
    rows = []
    for item in found:
        page = await _page(api, "stocks", {"itemId": item.get("id"), "pageSize": _STOCK_ROWS})
        if page.get("hasnextpage"):
            raise ConnectorError("RESULT_TOO_LARGE", f"Artikel {item.get('sku')} liegt auf zu vielen Lagerplätzen für eine verlässliche Summe.")
        rows.append({"id": item.get("id"), "sku": item.get("sku"), "name": item.get("name"),
                     "bestand": sum(float(s.get("quantitytotal") or 0) for s in page["items"])})
    return Result(f"{len(rows)} Artikel mit Lagerbestand (höchstens {_STOCK_ITEMS} je Abfrage).", rows)


async def list_settings(api: Api, inputs: Inputs) -> Result:
    """Die Nummern, die JTL zum Anlegen eines Kunden verlangt."""
    groups = [{"art": "customer_group_id", "id": r.get("id"), "name": r.get("name")} for r in await _rows(api, "customerGroups", {})]
    companies = [{"art": "company_id", "id": r.get("id"), "name": r.get("name")} for r in await _rows(api, "companies", {})]
    return Result(f"{len(groups)} Kundengruppen, {len(companies)} Firmen.", groups + companies)


async def create_customer(api: Api, inputs: Inputs) -> Result:
    address = {"Company": inputs.need("name"), "City": inputs.need("city"), "CountryIso": str(inputs.payload.get("country") or "DE").upper()}
    optional = {"street": "Street", "zip": "PostalCode", "email": "EmailAddress", "phone": "PhoneNumber"}
    address.update({theirs: str(inputs.payload[ours]) for ours, theirs in optional.items() if inputs.payload.get(ours)})
    made = _lower(await api.post_json("customers", {
        "CustomerGroupId": inputs.number_id(inputs.need("customer_group_id")), "InternalCompanyId": inputs.number_id(inputs.need("company_id")),
        "LanguageIso": str(inputs.payload.get("language") or "DE").upper(), "BillingAddress": address}))
    record = str(made.get("id") or "") if isinstance(made, dict) else ""
    if not record:
        raise ConnectorError("CONNECTOR_BAD_ANSWER", "JTL-Wawi hat keine ID zurückgegeben. Bitte dort nachsehen, ob der Kunde angelegt wurde.")
    return Result(f"Kunde angelegt, ID {record}.", record_id=record)


CONNECTOR = Connector(
    "JTL-Wawi", _connect,
    read={"list_customers": list_customers, "list_orders": list_orders, "list_items": list_items,
          "check_stock": check_stock, "list_settings": list_settings},
    write={"create_customer": create_customer},
)


async def run_aex(
    inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any], credentials: Mapping[str, str],
) -> Dict[str, Any]:
    return await run_connector(CONNECTOR, inputs, artifact_dir, node, credentials)
