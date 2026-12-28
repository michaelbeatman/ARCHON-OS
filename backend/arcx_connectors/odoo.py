"""Connector fuer Odoo.

Ab Version 19 ueber die JSON-2-Schnittstelle, sonst ueber das aeltere JSON-RPC (braucht den Benutzernamen):
https://www.odoo.com/documentation/19.0/developer/reference/external_api.html
"""
from __future__ import annotations

from dataclasses import dataclass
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


@dataclass(frozen=True)
class OdooApi(Api):
    database: str = ""
    key: str = ""
    login: str = ""

    async def _rpc(self, service: str, method: str, args: List[Any], reads: bool) -> Any:
        body = {"jsonrpc": "2.0", "method": "call", "id": 1, "params": {"service": service, "method": method, "args": args}}
        answer = await self.post_json("jsonrpc", body, reads=reads)
        if not isinstance(answer, dict) or answer.get("error"):
            error = (answer.get("error") if isinstance(answer, dict) else None) or {}
            detail = str((error.get("data") or {}).get("message") or error.get("message") or "unbekannt").replace(self.key, "***")
            raise ConnectorError("CONNECTOR_REFUSED", f"Odoo meldet: {detail[:500]}")
        return answer.get("result")

    async def call(self, model: str, method: str, args: Dict[str, Any], *, reads: bool) -> Any:
        if not self.login:
            return await self.post_json(f"json/2/{model}/{method}", args, reads=reads)
        user = await self._rpc("common", "login", [self.database, self.login, self.key], True)
        if not user:
            raise ConnectorError("CONNECTOR_REFUSED", "Odoo lehnt die Anmeldung ab. Stimmen Datenbank, Benutzername und Schlüssel?")
        # create nimmt die Liste aeltere Versionen nur als festes Argument an.
        fixed, named = ([args["vals_list"]], {}) if method == "create" else ([], args)
        return await self._rpc("object", "execute_kw", [self.database, user, self.key, model, method, fixed, named], reads)

    async def rows(self, model: str, domain: List[Any], fields: List[str], limit: int, order: str) -> List[Dict[str, Any]]:
        found = await self.call(model, "search_read", {"domain": domain, "fields": fields, "limit": limit, "order": order}, reads=True)
        if not isinstance(found, list):
            raise ConnectorError("CONNECTOR_BAD_ANSWER", "Odoo antwortet nicht wie erwartet.")
        # Verknuepfungen kommen als [ID, Name], leere Felder als false.
        return [{k: (v[1] if isinstance(v, list) and len(v) == 2 else "" if v is False else v) for k, v in row.items()} for row in found]

    async def create(self, model: str, values: Dict[str, Any]) -> str:
        made = await self.call(model, "create", {"vals_list": [values]}, reads=False)
        return str(made[0] if isinstance(made, list) and made else made or "")


def _connect(credentials: Mapping[str, str]) -> OdooApi:
    base = own_server(credential(credentials, "ODOO_URL", "Adresse deines Odoo"))
    key = credential(credentials, "ODOO_API_KEY", "API-Schlüssel von Odoo")
    database = credential(credentials, "ODOO_DB_NAME", "Datenbankname von Odoo")
    login = str(credentials.get("ODOO_LOGIN") or "").strip()
    headers = {} if login else {"Authorization": f"bearer {key}", "X-Odoo-Database": database}
    return OdooApi("Odoo", base, headers, private=True, database=database, key=key, login=login)


async def list_contacts(api: Any, inputs: Inputs) -> Result:
    search = inputs.text("search")
    domain = ["|", ["name", "ilike", search], ["email", "ilike", search]] if search else []
    rows = await api.rows("res.partner", domain, ["name", "email", "phone", "vat", "city"], inputs.limit(), "name")
    return Result(f"{len(rows)} Kontakte.", rows)


async def list_quotes(api: Any, inputs: Inputs) -> Result:
    domain = [["state", "=", inputs.text("status")]] if inputs.text("status") else []
    if inputs.text("search"):
        domain.append(["partner_id", "ilike", inputs.text("search")])
    rows = await api.rows("sale.order", domain, ["name", "partner_id", "date_order", "state", "amount_total"], inputs.limit(), "date_order desc")
    return Result(f"{len(rows)} Angebote und Aufträge.", rows)


async def list_invoices(api: Any, inputs: Inputs) -> Result:
    domain: List[Any] = [["move_type", "=", "out_invoice"]]
    if inputs.text("status"):
        domain.append(["payment_state", "=", inputs.text("status")])
    if inputs.text("search"):
        domain.append(["partner_id", "ilike", inputs.text("search")])
    fields = ["name", "partner_id", "invoice_date", "invoice_date_due", "state", "payment_state", "amount_total", "amount_residual"]
    rows = await api.rows("account.move", domain, fields, inputs.limit(), "invoice_date desc")
    return Result(f"{len(rows)} Rechnungen.", rows)


async def check_stock(api: Any, inputs: Inputs) -> Result:
    search = inputs.text("search")
    domain = ["|", ["name", "ilike", search], ["default_code", "ilike", search]] if search else []
    rows = await api.rows("product.product", domain, ["display_name", "default_code", "qty_available", "virtual_available"], inputs.limit(), "default_code")
    return Result(f"{len(rows)} Produkte mit Lagerbestand.", rows)


async def create_contact(api: Any, inputs: Inputs) -> Result:
    values = {"name": inputs.need("name"), **{k: str(inputs.payload[k]) for k in ("email", "phone", "vat", "city") if inputs.payload.get(k)}}
    record = await api.create("res.partner", values)
    return Result(f"Kontakt angelegt, ID {record}.", record_id=record)


async def create_quote(api: Any, inputs: Inputs) -> Result:
    lines = [[0, 0, {
        "product_id": inputs.number_id(item.get("product_id") or ""), "product_uom_qty": item["quantity"], "price_unit": item["price_net"],
        **({"name": item["name"]} if item["name"] else {}),
    }] for item in inputs.items()]
    record = await api.create("sale.order", {"partner_id": inputs.number_id(inputs.need("contact_id")), "order_line": lines})
    return Result(f"Angebot als Entwurf angelegt, ID {record}. Die Steuer setzt Odoo nach dem Produkt.", record_id=record)


async def create_invoice_draft(api: Any, inputs: Inputs) -> Result:
    lines = [[0, 0, {
        "name": item["name"] or "Position", "quantity": item["quantity"], "price_unit": item["price_net"],
        **({"product_id": inputs.number_id(item["product_id"])} if item.get("product_id") else {}),
    }] for item in inputs.items()]
    values = {"move_type": "out_invoice", "partner_id": inputs.number_id(inputs.need("contact_id")), "invoice_line_ids": lines}
    record = await api.create("account.move", values)
    return Result(f"Rechnungsentwurf angelegt, ID {record}. Die Steuer setzt Odoo nach seinen Voreinstellungen, bitte dort prüfen.", record_id=record)


CONNECTOR = Connector(
    "Odoo", _connect,
    read={"list_contacts": list_contacts, "list_quotes": list_quotes, "list_invoices": list_invoices, "check_stock": check_stock},
    write={"create_contact": create_contact, "create_quote": create_quote, "create_invoice_draft": create_invoice_draft},
)


async def run_aex(
    inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any], credentials: Mapping[str, str],
) -> Dict[str, Any]:
    return await run_connector(CONNECTOR, inputs, artifact_dir, node, credentials)
