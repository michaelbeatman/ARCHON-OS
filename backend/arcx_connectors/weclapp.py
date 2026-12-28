"""Connector fuer weclapp (REST API v2). API: https://www.weclapp.com/api2/"""
from __future__ import annotations

import json
import time
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, DefaultDict, Dict, List, Mapping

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

_STOCK_ROWS = 1000


def _connect(credentials: Mapping[str, str]) -> Api:
    base = own_server(credential(credentials, "WECLAPP_URL", "Adresse deines weclapp (….weclapp.com)"), suffix=".weclapp.com")
    token = credential(credentials, "WECLAPP_API_TOKEN", "API-Token von weclapp")
    return Api("weclapp", f"{base}/webapp/api/v2", {"AuthenticationToken": token})


async def _rows(api: Api, entity: str, query: Mapping[str, Any]) -> List[Dict[str, Any]]:
    answer = await api.get_json(entity, query)
    found = answer.get("result") if isinstance(answer, dict) else None
    if not isinstance(found, list):
        raise ConnectorError("CONNECTOR_BAD_ANSWER", "weclapp antwortet nicht wie erwartet.")
    return found


def _matches(search: str, *fields: str) -> Dict[str, str]:
    """Bedingungen mit ``or-`` gelten als „eine davon“."""
    return {f"or-{name}-ilike": f"%{search}%" for name in fields} if search else {}


def _day(value: Any) -> str:
    return datetime.fromtimestamp(value / 1000, timezone.utc).date().isoformat() if isinstance(value, (int, float)) else ""


def _customer(row: Mapping[str, Any]) -> str:
    address = row.get("recordAddress") or {}
    return str(address.get("company") or f"{address.get('firstName') or ''} {address.get('lastName') or ''}".strip())


async def list_customers(api: Api, inputs: Inputs) -> Result:
    rows = [{
        "id": r.get("id"), "kundennummer": r.get("customerNumber"),
        "name": r.get("company") or f"{r.get('firstName') or ''} {r.get('lastName') or ''}".strip(), "email": r.get("email"),
    } for r in await _rows(api, "party", {
        "customer-eq": "true", **_matches(inputs.text("search"), "company", "lastName", "email", "customerNumber"), "pageSize": inputs.limit()})]
    return Result(f"{len(rows)} Kunden.", rows)


async def list_orders(api: Api, inputs: Inputs) -> Result:
    rows = [{
        "id": r.get("id"), "nummer": r.get("orderNumber"), "datum": _day(r.get("orderDate")), "kunde": _customer(r),
        "status": r.get("status"), "betrag_brutto": r.get("grossAmount"),
    } for r in await _rows(api, "salesOrder", {
        "orderNumber-eq": inputs.text("search"), "status-eq": inputs.text("status").upper(), "sort": "-orderDate", "pageSize": inputs.limit()})]
    return Result(f"{len(rows)} Aufträge.", rows)


async def list_invoices(api: Api, inputs: Inputs) -> Result:
    rows = [{
        "id": r.get("id"), "nummer": r.get("invoiceNumber"), "datum": _day(r.get("invoiceDate")), "faellig": _day(r.get("dueDate")),
        "kunde": _customer(r), "zahlung": r.get("paymentStatus"), "betrag_brutto": r.get("grossAmount"),
    } for r in await _rows(api, "salesInvoice", {
        "invoiceNumber-eq": inputs.text("search"), "paymentStatus-eq": inputs.text("status").upper(), "sort": "-invoiceDate", "pageSize": inputs.limit()})]
    return Result(f"{len(rows)} Rechnungen.", rows)


async def check_stock(api: Api, inputs: Inputs) -> Result:
    articles = await _rows(api, "article", {**_matches(inputs.text("search"), "articleNumber", "name"), "pageSize": inputs.limit()})
    if not articles:
        return Result("0 Artikel.")
    wanted = json.dumps([str(a.get("id")) for a in articles])
    stock = await _rows(api, "warehouseStock", {"articleId-in": wanted, "pageSize": _STOCK_ROWS})
    if len(stock) >= _STOCK_ROWS:
        raise ConnectorError("RESULT_TOO_LARGE", "Zu viele Lagerplätze für eine verlässliche Summe. Bitte genauer suchen oder limit senken.")
    total: DefaultDict[str, float] = defaultdict(float)
    for entry in stock:
        total[str(entry.get("articleId"))] += float(entry.get("quantity") or 0)
    rows = [{"product_id": a.get("id"), "artikelnummer": a.get("articleNumber"), "name": a.get("name"), "bestand": total[str(a.get("id"))]} for a in articles]
    return Result(f"{len(rows)} Artikel mit Lagerbestand.", rows)


async def get_invoice_pdf(api: Api, inputs: Inputs) -> Result:
    record = inputs.number_id()
    data = await api.get(f"salesInvoice/id/{record}/downloadLatestSalesInvoicePdf", accept="application/pdf")
    if not data.startswith(b"%PDF"):
        raise ConnectorError("CONNECTOR_BAD_ANSWER", "weclapp hat zu dieser Rechnung kein PDF geliefert.")
    return Result("Rechnung als PDF gespeichert.", file=(f"rechnung_{record}.pdf", data), record_id=str(record))


def _made(answer: Any) -> str:
    record = str(answer.get("id") or "") if isinstance(answer, dict) else ""
    if not record:
        raise ConnectorError("CONNECTOR_BAD_ANSWER", "weclapp hat keine ID zurückgegeben. Bitte dort nachsehen, ob der Eintrag angelegt wurde.")
    return record


async def create_customer(api: Api, inputs: Inputs) -> Result:
    values = {"partyType": "ORGANIZATION", "customer": True, "company": inputs.need("name"),
              **{k: str(inputs.payload[k]) for k in ("email", "phone") if inputs.payload.get(k)}}
    record = _made(await api.post_json("party", values))
    return Result(f"Kunde angelegt, ID {record}.", record_id=record)


async def create_quote(api: Api, inputs: Inputs) -> Result:
    items = [{
        "positionNumber": position, "articleId": str(inputs.number_id(item.get("product_id") or "")), "quantity": str(item["quantity"]),
        "manualUnitPrice": True, "unitPrice": str(item["price_net"]), **({"title": item["name"]} if item["name"] else {}),
    } for position, item in enumerate(inputs.items(), 1)]
    record = _made(await api.post_json("quotation", {
        "customerId": str(inputs.number_id(inputs.need("contact_id"))), "quotationDate": int(time.time() * 1000), "quotationItems": items}))
    return Result(f"Angebot angelegt, ID {record}. Es ist noch nicht versendet. Die Steuer setzt weclapp nach dem Artikel.", record_id=record)


CONNECTOR = Connector(
    "weclapp", _connect,
    read={"list_customers": list_customers, "list_orders": list_orders, "list_invoices": list_invoices,
          "check_stock": check_stock, "get_invoice_pdf": get_invoice_pdf},
    write={"create_customer": create_customer, "create_quote": create_quote},
)


async def run_aex(
    inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any], credentials: Mapping[str, str],
) -> Dict[str, Any]:
    return await run_connector(CONNECTOR, inputs, artifact_dir, node, credentials)
