"""Connector fuer Shopify (Admin GraphQL). API: https://shopify.dev/docs/api/admin-graphql/2026-10

Anmeldung mit Client-ID und Client-Secret einer eigenen App (Dev Dashboard) oder mit dem festen
Zugriffstoken einer aelteren App.
"""
from __future__ import annotations

from dataclasses import dataclass, replace
from typing import Any, Dict, List, Mapping

from backend.arcx_connectors import (
    Api,
    Connector,
    ConnectorError,
    Inputs,
    Result,
    credential,
    number,
    own_server,
    run_connector,
)

_VERSION = "2026-10"
_ORDERS = """query($first: Int!, $query: String) { orders(first: $first, query: $query, sortKey: CREATED_AT, reverse: true) { nodes {
  id name createdAt displayFinancialStatus displayFulfillmentStatus
  currentTotalPriceSet { shopMoney { amount currencyCode } } customer { displayName } } } }"""
_PRODUCTS = """query($first: Int!, $query: String) { productVariants(first: $first, query: $query) { nodes {
  id displayName sku price inventoryQuantity product { status } } } }"""
_CUSTOMERS = """query($first: Int!, $query: String) { customers(first: $first, query: $query) { nodes {
  id displayName numberOfOrders defaultEmailAddress { emailAddress } defaultAddress { city } } } }"""
_CURRENCY = "query { shop { currencyCode } }"
_DRAFT_ORDER = """mutation($input: DraftOrderInput!) { draftOrderCreate(input: $input) {
  draftOrder { id name totalPriceSet { shopMoney { amount currencyCode } } } userErrors { field message } } }"""
_PRODUCT = """mutation($input: ProductSetInput!) { productSet(synchronous: true, input: $input) {
  product { id title } userErrors { field message } } }"""


@dataclass(frozen=True)
class ShopifyApi(Api):
    client_id: str = ""

    async def _signed_in(self) -> Api:
        if not self.client_id:
            return self
        answer = await self.post_form("admin/oauth/access_token", {
            "grant_type": "client_credentials", "client_id": self.client_id, "client_secret": self.secrets[0]})
        token = str(answer.get("access_token") or "") if isinstance(answer, dict) else ""
        if not token:
            raise ConnectorError("CONNECTOR_REFUSED", "Shopify gibt keinen Zugang. Ist die App im Shop installiert?")
        return replace(self, headers={"X-Shopify-Access-Token": token})

    async def ask(self, query: str, variables: Dict[str, Any], *, reads: bool = True) -> Dict[str, Any]:
        """Shopify meldet viele Fehler mit Status 200 im Feld ``errors``."""
        api = await self._signed_in()
        answer = await api.post_json(f"admin/api/{_VERSION}/graphql.json", {"query": query, "variables": variables}, reads=reads)
        errors = answer.get("errors") if isinstance(answer, dict) else "keine lesbare Antwort"
        if errors:
            texts = [str(e.get("message") if isinstance(e, dict) else e) for e in errors] if isinstance(errors, list) else [str(errors)]
            raise ConnectorError("CONNECTOR_REFUSED", f"Shopify meldet: {' '.join(texts)[:500]}")
        return answer.get("data") or {}

    async def nodes(self, name: str, query: str, inputs: Inputs, search: str) -> List[Dict[str, Any]]:
        data = await self.ask(query, {"first": inputs.limit(), "query": search or None})
        return (data.get(name) or {}).get("nodes") or []

    async def write(self, name: str, record: str, query: str, values: Dict[str, Any]) -> Dict[str, Any]:
        answer = (await self.ask(query, {"input": values}, reads=False)).get(name) or {}
        if answer.get("userErrors") or not answer.get(record):
            problems = " ".join(str(e.get("message")) for e in answer.get("userErrors") or []) or "Der Eintrag wurde nicht angelegt."
            raise ConnectorError("CONNECTOR_REFUSED", f"Shopify meldet: {problems[:500]}")
        return answer[record]


def _connect(credentials: Mapping[str, str]) -> ShopifyApi:
    base = own_server(credential(credentials, "SHOPIFY_STORE", "Shop-Adresse (….myshopify.com)"), suffix=".myshopify.com")
    if str(credentials.get("SHOPIFY_ACCESS_TOKEN") or "").strip():
        token = credential(credentials, "SHOPIFY_ACCESS_TOKEN", "Zugriffstoken von Shopify")
        return ShopifyApi("Shopify", base, {"X-Shopify-Access-Token": token})
    client = credential(credentials, "SHOPIFY_CLIENT_ID", "Client-ID der Shopify-App")
    secret = credential(credentials, "SHOPIFY_CLIENT_SECRET", "Client-Secret der Shopify-App")
    return ShopifyApi("Shopify", base, {}, secrets=(secret,), client_id=client)


def _id(gid: Any) -> str:
    """``gid://shopify/Order/123`` -> ``123``"""
    return str(gid or "").rsplit("/", 1)[-1]


def _money(value: Any) -> str:
    money = (value or {}).get("shopMoney") or {}
    return f"{money.get('amount') or ''} {money.get('currencyCode') or ''}".strip()


async def list_orders(api: Any, inputs: Inputs) -> Result:
    status = inputs.text("status").lower()
    if status and not status.replace("_", "").isalpha():
        raise ConnectorError("INPUT_INVALID", "Als Status geht zum Beispiel paid, pending oder refunded.")
    search = " ".join(filter(None, [inputs.text("search"), f"financial_status:{status}" if status else ""]))
    rows = [{
        "id": _id(r.get("id")), "nummer": r.get("name"), "datum": str(r.get("createdAt") or "")[:10],
        "kunde": (r.get("customer") or {}).get("displayName"), "betrag": _money(r.get("currentTotalPriceSet")),
        "zahlung": r.get("displayFinancialStatus"), "versand": r.get("displayFulfillmentStatus"),
    } for r in await api.nodes("orders", _ORDERS, inputs, search)]
    return Result(f"{len(rows)} Bestellungen.", rows)


async def list_products(api: Any, inputs: Inputs) -> Result:
    rows = [{
        "variant_id": _id(r.get("id")), "name": r.get("displayName"), "sku": r.get("sku"), "preis": r.get("price"),
        "bestand": r.get("inventoryQuantity"), "status": (r.get("product") or {}).get("status"),
    } for r in await api.nodes("productVariants", _PRODUCTS, inputs, inputs.text("search"))]
    return Result(f"{len(rows)} Produktvarianten mit Bestand.", rows)


async def list_customers(api: Any, inputs: Inputs) -> Result:
    rows = [{
        "id": _id(r.get("id")), "name": r.get("displayName"), "email": (r.get("defaultEmailAddress") or {}).get("emailAddress"),
        "ort": (r.get("defaultAddress") or {}).get("city"), "bestellungen": r.get("numberOfOrders"),
    } for r in await api.nodes("customers", _CUSTOMERS, inputs, inputs.text("search"))]
    return Result(f"{len(rows)} Kunden.", rows)


def _line(item: Mapping[str, Any], currency: str) -> Dict[str, Any]:
    price = {"amount": str(item["price"]), "currencyCode": currency}
    line: Dict[str, Any] = {"quantity": int(item["quantity"])}
    if item.get("variant_id"):
        return {**line, "variantId": f"gid://shopify/ProductVariant/{item['variant_id']}", "priceOverride": price}
    return {**line, "title": item["name"], "originalUnitPriceWithCurrency": price}


async def create_draft_order(api: Any, inputs: Inputs) -> Result:
    items = inputs.items("price")
    for item in items:
        if item["quantity"] < 1 or item["quantity"] != int(item["quantity"]):
            raise ConnectorError("INPUT_INVALID", "Shopify nimmt nur ganze Stückzahlen ab 1.")
        if item.get("variant_id"):
            item["variant_id"] = inputs.number_id(item["variant_id"])
        elif not item["name"]:
            raise ConnectorError("INPUT_INVALID", "Jede Position braucht variant_id oder name.")
    customer = inputs.number_id(inputs.payload["customer_id"]) if inputs.payload.get("customer_id") else None
    currency = str(((await api.ask(_CURRENCY, {})).get("shop") or {}).get("currencyCode") or "")
    values: Dict[str, Any] = {"lineItems": [_line(item, currency) for item in items]}
    values.update({k: str(inputs.payload[k]) for k in ("email", "note") if inputs.payload.get(k)})
    if customer:
        values["customerId"] = f"gid://shopify/Customer/{customer}"
    made = await api.write("draftOrderCreate", "draftOrder", _DRAFT_ORDER, values)
    return Result(f"Bestellentwurf {made.get('name')} angelegt, Summe {_money(made.get('totalPriceSet'))}.", record_id=_id(made.get("id")))


async def create_product_draft(api: Any, inputs: Inputs) -> Result:
    variant: Dict[str, Any] = {"optionValues": [{"optionName": "Title", "name": "Default Title"}],
                               "price": str(number(inputs.need("price"), "price"))}
    if inputs.payload.get("sku"):
        variant["sku"] = str(inputs.payload["sku"])
    values = {"title": inputs.need("name"), "descriptionHtml": str(inputs.payload.get("description") or ""), "status": "DRAFT",
              "productOptions": [{"name": "Title", "values": [{"name": "Default Title"}]}], "variants": [variant]}
    made = await api.write("productSet", "product", _PRODUCT, values)
    return Result(f"Produkt „{made.get('title')}“ als Entwurf angelegt. Im Shop ist es noch nicht sichtbar.", record_id=_id(made.get("id")))


CONNECTOR = Connector(
    "Shopify", _connect,
    read={"list_orders": list_orders, "list_products": list_products, "list_customers": list_customers},
    write={"create_draft_order": create_draft_order, "create_product_draft": create_product_draft},
)


async def run_aex(
    inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any], credentials: Mapping[str, str],
) -> Dict[str, Any]:
    return await run_connector(CONNECTOR, inputs, artifact_dir, node, credentials)
