"""Connectoren zu fremder Software. Die Antworten folgen den Beschreibungen der Anbieter, kein Netzzugriff."""
from __future__ import annotations

import base64
import importlib
import io
import json
import urllib.error
from urllib.parse import parse_qs, urlsplit

import pytest

import backend.arcx_connectors as base
from backend.arcx_runtime import _load_manifest_by_id, execute_aex_plugin
from backend.node_plugin_params import node_plugin_requires_hitl

UID = "e9066f04-8cc7-4616-93f8-ac9ecc8479c8"
PDF = b"%PDF-1.7 test"
KEYS = {"LEXOFFICE_API_KEY": "lex-geheim", "SEVDESK_API_TOKEN": "sev-geheim", "ODOO_URL": "https://firma.odoo.com",
        "ODOO_DB_NAME": "firma", "ODOO_API_KEY": "odoo-geheim", "SHOPIFY_STORE": "mein-shop.myshopify.com",
        "SHOPIFY_CLIENT_ID": "app-1", "SHOPIFY_CLIENT_SECRET": "lex-geheim", "WECLAPP_URL": "firma.weclapp.com", "WECLAPP_API_TOKEN": "wec-geheim",
        "JTL_URL": "http://192.168.1.20:5883", "JTL_API_KEY": "jtl-geheim"}
ITEMS = [{"name": "Beratung", "quantity": 2, "price_net": "90,50", "tax_rate": 19}]


class Server:
    def __init__(self):
        self.calls, self.answers = [], {}

    def __call__(self, url, **kw):
        parts = urlsplit(url)
        self.calls.append({**kw, "url": url, "host": parts.hostname, "query": {k: v[0] for k, v in parse_qs(parts.query).items()}})
        answer = self.answers.get(parts.path, 404)
        if isinstance(answer, list) and answer and isinstance(answer[0], (int, Exception)):
            answer = answer.pop(0) if len(answer) > 1 else answer[0]
        if isinstance(answer, int):
            raise urllib.error.HTTPError(url, answer, "x", None, io.BytesIO(b'{"message":"lex-geheim ist falsch"}'))
        if isinstance(answer, Exception):
            raise answer
        return 200, {}, answer if isinstance(answer, bytes) else json.dumps(answer).encode()

    def body(self, index=-1):
        return json.loads(self.calls[index]["data"])


@pytest.fixture()
def server(monkeypatch):
    fake = Server()
    monkeypatch.setattr("utils.safe_http.safe_http_request", fake)

    async def no_wait(_seconds):
        return None

    monkeypatch.setattr(base.asyncio, "sleep", no_wait)
    monkeypatch.setattr(base, "_strict_privacy", lambda: False)
    for key, value in KEYS.items():
        monkeypatch.setenv(key, value)
    for key in ("ODOO_LOGIN", "SHOPIFY_ACCESS_TOKEN"):
        monkeypatch.delenv(key, raising=False)
    return fake


@pytest.fixture()
def run(tmp_path, monkeypatch, server):
    async def go(aex_id, action, approved=False, **params):
        manifest = _load_manifest_by_id(aex_id)
        assert not manifest.enabled
        with monkeypatch.context() as patch:
            patch.setattr("backend.arcx_runtime._load_manifest_by_id", lambda *_a, **_k: manifest.model_copy(update={"enabled": True}))
            return await execute_aex_plugin(
                aex_id, {"action": action, **params}, {"id": "s", "hitl_approved": approved}, artifact_base_dir=tmp_path / "art")
    return go


# ---- Rahmen ----
@pytest.mark.parametrize("name", ["lexoffice", "sevdesk", "odoo", "shopify", "weclapp", "jtl"])
def test_freigabe_nur_fuer_schreiben(name):
    aex_id = "commerce-shopify" if name == "shopify" else f"erp-{name}"
    connector = importlib.import_module(f"backend.arcx_connectors.{name}").CONNECTOR
    node_type = f"aex:{aex_id}"
    assert _load_manifest_by_id(aex_id).safety.read_actions == list(connector.read)
    for action in connector.read:
        assert not node_plugin_requires_hitl(node_type, {"plugin_params": {"action": action}})
    for action in [*connector.write, "{{upstream.a.content}}", "unbekannt"]:
        assert node_plugin_requires_hitl(node_type, {"plugin_params": {"action": action}})


async def test_schreiben_ohne_freigabe_sendet_nichts(run, server):
    res = await run("erp-lexoffice", "create_contact", payload={"name": "X"})
    assert res["error_code"] == "HITL_APPROVAL_REQUIRED" and not server.calls


async def test_probelauf_sagt_dass_nichts_gesendet_wurde(run, server):
    res = await run("erp-sevdesk", "list_contacts", dry_run=True)
    assert "nichts an sevDesk gesendet" in res["content"] and not server.calls


async def test_fehlender_schluessel_und_strenger_datenschutz(run, server, monkeypatch):
    monkeypatch.delenv("SEVDESK_API_TOKEN")
    assert (await run("erp-sevdesk", "list_contacts"))["error_code"] == "CREDENTIALS_MISSING"
    monkeypatch.setattr(base, "_strict_privacy", lambda: True)
    assert (await run("erp-lexoffice", "list_contacts"))["error_code"] == "ZERO_EGRESS_BLOCKED" and not server.calls


async def test_lesen_wird_wiederholt_schreiben_nie(run, server):
    server.answers["/v1/contacts"] = [429, 503, {"content": []}]
    server.answers["/v1/contacts"] = [429]
    assert (await run("erp-lexoffice", "list_contacts"))["error_code"] == "CONNECTOR_REFUSED" and len(server.calls) == 3
    server.calls.clear()
    server.answers["/v1/contacts"] = [OSError("weg")]
    res = await run("erp-lexoffice", "create_contact", approved=True, payload={"name": "X"})
    assert len(server.calls) == 1 and "unklar" in res["error"]


async def test_fehlermeldung_verraet_den_schluessel_nicht(run, server):
    server.answers["/v1/contacts"] = 401
    res = await run("erp-lexoffice", "list_contacts")
    assert "ungültig" in res["error"] and "*** ist falsch" in res["error"] and "geheim" not in res["error"]


@pytest.mark.parametrize("url,ok", [
    ("https://firma.odoo.com", True), ("firma.odoo.com", True), ("http://192.168.1.20:8069", True), ("http://firma.odoo.com", False),
    ("http://8.8.8.8", False), ("https://nutzer:pw@firma.odoo.com", False), ("ftp://firma.odoo.com", False), ("", False)])
def test_eigene_adresse(url, ok):
    if ok:
        assert base.own_server(url).endswith(urlsplit(url if "://" in url else f"https://{url}").netloc)
    else:
        with pytest.raises(base.ConnectorError):
            base.own_server(url)


def test_shop_adresse_nur_beim_anbieter():
    assert base.own_server("https://a.example.com", suffix=".example.com")
    with pytest.raises(base.ConnectorError):
        base.own_server("https://a.example.com.boese.de", suffix=".example.com")


@pytest.mark.parametrize("payload", ["kein json", "[1]", {}, {"contact_id": UID}, {"contact_id": UID, "items": []},
                                     {"contact_id": UID, "items": [{"name": "a", "price_net": "viel", "tax_rate": 19}]},
                                     {"contact_id": UID, "items": [{"name": "a", "price_net": 1}]}, {"contact_id": "../x", "items": ITEMS}])
async def test_falsche_daten_werden_nicht_gesendet(run, server, payload):
    res = await run("erp-lexoffice", "create_invoice_draft", approved=True, payload=payload)
    assert res["error_code"] == "INPUT_INVALID" and not server.calls


# ---- Lexware Office ----
async def test_lexware_lesen(run, server):
    server.answers["/v1/contacts"] = {"totalElements": 40, "content": [
        {"id": UID, "company": {"name": "Muster GmbH"}, "roles": {"customer": {"number": 10001}}, "emailAddresses": {"business": ["a@b.de"]}},
        {"id": UID, "person": {"firstName": "Inge", "lastName": "Musterfrau"}, "roles": {}}]}
    res = await run("erp-lexoffice", "list_contacts", search="Muster")
    assert "2 von 40" in res["content"] and [r["name"] for r in res["rows"]] == ["Muster GmbH", "Inge Musterfrau"]
    call = server.calls[0]
    assert (call["host"], call["headers"]["Authorization"], call["public_only"]) == ("api.lexware.io", "Bearer lex-geheim", True)
    assert call["query"]["name"] == "Muster" and json.load(open(res["result_path"], encoding="utf-8")) == res["rows"]
    server.answers["/v1/voucherlist"] = {"content": [{"id": UID, "voucherType": "invoice", "voucherNumber": "RE1", "openAmount": 5.0}]}
    res = await run("erp-lexoffice", "list_vouchers", status="overdue")
    assert server.calls[-1]["query"]["voucherType"] == "any" and res["rows"][0]["offen"] == 5.0


async def test_lexware_rechnung(run, server):
    server.answers["/v1/invoices"] = {"id": UID}
    res = await run("erp-lexoffice", "create_invoice_draft", approved=True, payload=json.dumps({"contact_id": UID, "items": ITEMS}))
    body = server.body()
    assert res["record_id"] == UID and "finalize" not in server.calls[-1]["url"] and body["address"] == {"contactId": UID}
    assert body["lineItems"][0]["unitPrice"] == {"currency": "EUR", "netAmount": 90.5, "taxRatePercentage": 19.0}
    server.answers[f"/v1/invoices/{UID}/file"] = PDF
    res = await run("erp-lexoffice", "get_invoice_pdf", record_id=UID)
    assert open(res["file_path"], "rb").read() == PDF


async def test_lexware_beleg_nur_aus_erlaubten_ordnern(run, server, tmp_path, monkeypatch):
    monkeypatch.setenv("ARCHON_FILE_ROOTS", str(tmp_path / "frei"))
    (tmp_path / "frei").mkdir()
    for folder in (tmp_path / "frei", tmp_path):
        (folder / "beleg.pdf").write_bytes(PDF)
    server.answers["/v1/files"] = {"id": UID}
    assert (await run("erp-lexoffice", "upload_voucher", approved=True, file_path=str(tmp_path / "beleg.pdf")))["error_code"] == "INPUT_INVALID"
    assert not server.calls
    assert (await run("erp-lexoffice", "upload_voucher", approved=True, file_path=str(tmp_path / "frei" / "beleg.pdf")))["status"] == "ok"
    sent = server.calls[0]["data"]
    assert b'name="type"\r\n\r\nvoucher\r\n' in sent and b'filename="beleg.pdf"' in sent and PDF in sent


# ---- sevDesk ----
async def test_sevdesk_lesen_und_pdf(run, server):
    server.answers["/api/v1/Invoice"] = {"objects": [{"id": "7", "invoiceNumber": "RE-7", "status": "200", "sumGross": "119", "contact": {"name": "Muster"}}]}
    res = await run("erp-sevdesk", "list_invoices", status="offen")
    assert res["rows"][0]["status"] == "offen" and server.calls[0]["query"]["status"] == "200"
    assert (server.calls[0]["host"], server.calls[0]["headers"]["Authorization"]) == ("my.sevdesk.de", "sev-geheim")
    server.answers["/api/v1/Invoice/7/getPdf"] = {"objects": {"filename": "../x.pdf", "content": base64.b64encode(PDF).decode()}}
    res = await run("erp-sevdesk", "get_invoice_pdf", record_id="7")
    assert res["file_path"].endswith("rechnung_7.pdf") and server.calls[-1]["query"]["preventSendBy"] == "true"


async def test_sevdesk_rechnung(run, server):
    server.answers["/api/v1/SevUser"] = {"objects": [{"id": "55"}]}
    server.answers["/api/v1/Invoice/Factory/saveInvoice"] = {"objects": {"invoice": {"id": "9"}}}
    res = await run("erp-sevdesk", "create_invoice_draft", approved=True, payload={"contact_id": 3, "items": ITEMS})
    body = server.body()
    assert res["record_id"] == "9" and body["invoice"]["status"] == 100 and body["invoice"]["contactPerson"]["id"] == 55
    assert (body["invoicePosSave"][0]["price"], body["invoicePosSave"][0]["taxRate"]) == (90.5, 19.0)
    server.calls.clear()
    res = await run("erp-sevdesk", "create_invoice_draft", approved=True, payload={"contact_id": 3, "tax_rule": 11, "items": ITEMS})
    assert res["error_code"] == "INPUT_INVALID" and not server.calls


# ---- Odoo ----
async def test_odoo_ab_19(run, server):
    server.answers["/json/2/res.partner/search_read"] = [{"id": 7, "name": "Deco Addict", "email": False}]
    res = await run("erp-odoo", "list_contacts", search="deco")
    call = server.calls[0]
    assert res["rows"] == [{"id": 7, "name": "Deco Addict", "email": ""}] and call["allowed"] == ["firma.odoo.com"]
    assert (call["headers"]["Authorization"], call["headers"]["X-Odoo-Database"]) == ("bearer odoo-geheim", "firma")
    server.answers["/json/2/account.move/create"] = [[31]]
    server.answers["/json/2/account.move/create"] = b"[31]"
    res = await run("erp-odoo", "create_invoice_draft", approved=True, payload={"contact_id": 7, "items": ITEMS})
    values = server.body()["vals_list"][0]
    assert res["record_id"] == "31" and values["move_type"] == "out_invoice" and values["invoice_line_ids"][0][2]["price_unit"] == 90.5


async def test_odoo_bis_18(run, server, monkeypatch):
    monkeypatch.setenv("ODOO_LOGIN", "chef")
    answers = iter([{"result": 2}, {"result": [{"id": 1, "partner_id": [7, "Deco"]}]}, {"result": 2}, {"error": {"data": {"message": "odoo-geheim kaputt"}}}])
    monkeypatch.setattr("utils.safe_http.safe_http_request", lambda url, **kw: (server.calls.append(kw), (200, {}, json.dumps(next(answers)).encode()))[1])
    res = await run("erp-odoo", "list_quotes")
    assert res["rows"][0]["partner_id"] == "Deco"
    assert server.body()["params"]["args"][:5] == ["firma", 2, "odoo-geheim", "sale.order", "search_read"]
    assert "Authorization" not in server.calls[0]["headers"]
    res = await run("erp-odoo", "create_contact", approved=True, payload={"name": "X"})
    assert server.body()["params"]["args"][5:] == [[[{"name": "X"}]], {}] and "geheim" not in res["error"]


# ---- Shopify ----
SHOP = "/admin/api/2026-10/graphql.json"
TOKEN = "/admin/oauth/access_token"


async def test_shopify_anmeldung_und_bestellungen(run, server):
    server.answers[TOKEN] = {"access_token": "tok", "expires_in": 86399}
    server.answers[SHOP] = {"data": {"orders": {"nodes": [{
        "id": "gid://shopify/Order/5", "name": "#1001", "createdAt": "2026-12-01T10:00:00Z", "displayFinancialStatus": "PAID", "customer": None,
        "currentTotalPriceSet": {"shopMoney": {"amount": "12.9", "currencyCode": "EUR"}}}]}}}
    res = await run("commerce-shopify", "list_orders", search="#1001", status="paid")
    assert (res["rows"][0]["id"], res["rows"][0]["betrag"]) == ("5", "12.9 EUR")
    login, call = server.calls
    assert {k: v[0] for k, v in parse_qs(login["data"].decode()).items()} == {
        "grant_type": "client_credentials", "client_id": "app-1", "client_secret": "lex-geheim"}
    assert (call["host"], call["headers"]["X-Shopify-Access-Token"], call["public_only"]) == ("mein-shop.myshopify.com", "tok", True)
    assert server.body()["variables"] == {"first": 25, "query": "#1001 financial_status:paid"}


async def test_shopify_geheimnis_steht_in_keiner_meldung(run, server):
    server.answers[TOKEN] = 401
    assert "geheim" not in (await run("commerce-shopify", "list_products"))["error"]


async def test_shopify_entwuerfe(run, server, monkeypatch):
    monkeypatch.setenv("SHOPIFY_ACCESS_TOKEN", "alt")
    made = {"id": "gid://shopify/DraftOrder/8", "name": "#D1", "totalPriceSet": {"shopMoney": {"amount": "30.8", "currencyCode": "EUR"}}}
    server.answers[SHOP] = {"data": {"shop": {"currencyCode": "EUR"}, "draftOrderCreate": {"draftOrder": made, "userErrors": []}}}
    items = [{"variant_id": 123, "quantity": 2, "price": "12,9"}, {"name": "Gravur", "price": 5}]
    res = await run("commerce-shopify", "create_draft_order", approved=True, payload={"items": items})
    lines = server.body()["variables"]["input"]["lineItems"]
    assert res["record_id"] == "8" and lines[0] == {
        "quantity": 2, "variantId": "gid://shopify/ProductVariant/123", "priceOverride": {"amount": "12.9", "currencyCode": "EUR"}}
    assert lines[1]["title"] == "Gravur" and server.calls[-1]["headers"]["X-Shopify-Access-Token"] == "alt"
    server.answers[SHOP] = {"data": {"productSet": {"product": None, "userErrors": [{"message": "Titel fehlt"}]}}}
    res = await run("commerce-shopify", "create_product_draft", approved=True, payload={"name": "Tasse", "price": 12.9})
    assert res["status"] == "error" and "Titel fehlt" in res["error"] and server.body()["variables"]["input"]["status"] == "DRAFT"
    server.answers[SHOP] = {"errors": [{"message": "Throttled"}]}
    assert "Throttled" in (await run("commerce-shopify", "list_customers"))["error"]


@pytest.mark.parametrize("item", [{"price": 5}, {"name": "a", "price": 5, "quantity": 1.5}, {"name": "a"}, {"variant_id": "1/x", "price": 1}])
async def test_shopify_falsche_positionen(run, server, item):
    res = await run("commerce-shopify", "create_draft_order", approved=True, payload={"items": [item]})
    assert res["error_code"] == "INPUT_INVALID" and not server.calls


# ---- weclapp ----
API = "/webapp/api/v2"


async def test_weclapp_lesen(run, server):
    server.answers[f"{API}/party"] = {"result": [{"id": "7", "company": "Muster GmbH"}, {"id": "8", "firstName": "Inge", "lastName": "Muster"}]}
    res = await run("erp-weclapp", "list_customers", search="Muster")
    call = server.calls[0]
    assert [r["name"] for r in res["rows"]] == ["Muster GmbH", "Inge Muster"]
    assert (call["host"], call["headers"]["AuthenticationToken"]) == ("firma.weclapp.com", "wec-geheim")
    assert call["query"]["customer-eq"] == "true" and call["query"]["or-company-ilike"] == "%Muster%"
    server.answers[f"{API}/salesInvoice"] = {"result": [{"id": "1", "invoiceDate": 1798416000000, "recordAddress": {"company": "Muster GmbH"}}]}
    res = await run("erp-weclapp", "list_invoices", status="open")
    assert res["rows"][0]["datum"] == "2026-12-28" and server.calls[-1]["query"]["paymentStatus-eq"] == "OPEN"
    server.answers[f"{API}/salesInvoice/id/1/downloadLatestSalesInvoicePdf"] = PDF
    assert (await run("erp-weclapp", "get_invoice_pdf", record_id="1"))["file_path"].endswith("rechnung_1.pdf")


async def test_weclapp_bestand(run, server):
    server.answers[f"{API}/article"] = {"result": [{"id": "1", "name": "Stuhl"}, {"id": "2", "name": "Tisch"}]}
    server.answers[f"{API}/warehouseStock"] = {"result": [{"articleId": "1", "quantity": "2.5"}, {"articleId": "1", "quantity": "4"}]}
    res = await run("erp-weclapp", "check_stock")
    assert [r["bestand"] for r in res["rows"]] == [6.5, 0] and server.calls[-1]["query"]["articleId-in"] == '["1", "2"]'
    server.answers[f"{API}/warehouseStock"] = {"result": [{"articleId": "1", "quantity": "1"}] * 1000}
    assert (await run("erp-weclapp", "check_stock"))["error_code"] == "RESULT_TOO_LARGE"


async def test_weclapp_angebot(run, server):
    server.answers[f"{API}/quotation"] = {"id": "99"}
    res = await run("erp-weclapp", "create_quote", approved=True, payload={"contact_id": 7, "items": [{"product_id": 1, "quantity": 2, "price_net": 90}]})
    body = server.body()
    assert res["record_id"] == "99" and body["customerId"] == "7" and body["quotationDate"] > 0
    assert body["quotationItems"] == [{"positionNumber": 1, "articleId": "1", "quantity": "2.0", "manualUnitPrice": True, "unitPrice": "90.0"}]


# ---- JTL-Wawi ----
JTL = "/api/eazybusiness"


async def test_jtl_lesen(run, server):
    server.answers[f"{JTL}/items"] = {"Items": [{"Id": 3, "SKU": "A-3", "Name": "Stuhl"}]}
    server.answers[f"{JTL}/stocks"] = {"Items": [{"QuantityTotal": 4.0}, {"QuantityTotal": 1.5}], "HasNextPage": False}
    res = await run("erp-jtl", "check_stock", search="Stuhl")
    assert res["rows"] == [{"id": 3, "sku": "A-3", "name": "Stuhl", "bestand": 5.5}] and server.calls[-1]["query"]["itemId"] == "3"
    call = server.calls[0]
    assert (call["headers"]["Authorization"], call["headers"]["X-AppID"]) == ("Wawi jtl-geheim", "Archon-OS/1.0.0")
    assert call["allowed"] == ["192.168.1.20"]
    server.answers[f"{JTL}/customers"] = {"items": [{"id": 1, "number": "K1", "billingAddress": {"firstName": "Inge", "lastName": "Muster"}}]}
    assert (await run("erp-jtl", "list_customers"))["rows"][0]["name"] == "Inge Muster"


async def test_jtl_kunde(run, server):
    server.answers[f"{JTL}/customers"] = {"Id": 12}
    data = {"name": "Muster GmbH", "city": "Köln", "customer_group_id": 1, "company_id": 2, "zip": "50667"}
    res = await run("erp-jtl", "create_customer", approved=True, payload=data)
    assert res["record_id"] == "12" and server.body() == {
        "CustomerGroupId": 1, "InternalCompanyId": 2, "LanguageIso": "DE",
        "BillingAddress": {"Company": "Muster GmbH", "City": "Köln", "CountryIso": "DE", "PostalCode": "50667"}}


async def test_jtl_anmeldung(server):
    from backend.arcx_connectors.jtl_register import register

    server.answers[f"{JTL}/authentication"] = {"RegistrationRequestId": "r-1", "Status": "Pending"}
    server.answers[f"{JTL}/authentication/r-1"] = {"Token": {"ApiKey": "neu"}}
    assert await register("http://192.168.1.20:5883", wait=lambda _text: None) == "neu"
    assert server.body(0)["AppId"] == "Archon-OS/1.0.0" and server.calls[0]["headers"]["X-ChallengeCode"]
    server.answers[f"{JTL}/authentication/r-1"] = {"Token": None}
    with pytest.raises(base.ConnectorError):
        await register("http://192.168.1.20:5883", wait=lambda _text: None)


# ---- LinkedIn und DATEV (ab Werk eingeschaltet) ----
async def test_linkedin(server, tmp_path, monkeypatch):
    async def go(approved=True, **params):
        return await execute_aex_plugin("linkedin-publish", params, {"id": "s", "hitl_approved": approved}, artifact_base_dir=tmp_path)

    # Der alte Bausteinname in bestehenden Workflows braucht die Freigabe auch.
    assert node_plugin_requires_hitl("linkedin_publish", {})
    monkeypatch.delenv("LINKEDIN_ACCESS_TOKEN", raising=False)
    assert (await go(post_text="Hallo"))["error_code"] == "CREDENTIALS_MISSING"
    monkeypatch.setenv("LINKEDIN_ACCESS_TOKEN", "li-geheim")
    assert (await go(approved=False, post_text="Hallo"))["error_code"] == "HITL_APPROVAL_REQUIRED"
    for wrong in ({}, {"post_text": "x" * 3001}, {"post_text": "a", "visibility": "alle"}, {"post_text": "a", "attachment_path": "/x.pdf"}):
        assert (await go(**wrong))["error_code"] == "INPUT_INVALID"
    assert not server.calls
    server.answers["/v2/userinfo"] = {"sub": "abc", "name": "Inge"}
    server.answers["/v2/ugcPosts"] = b""
    res = await go(post_text="Hallo", visibility="CONNECTIONS")
    body = server.body()
    assert res["status"] == "ok" and body["author"] == "urn:li:person:abc"
    assert body["visibility"] == {"com.linkedin.ugc.MemberNetworkVisibility": "CONNECTIONS"}
    assert "Inge" in (await go(approved=False, action="check_account"))["content"]


async def test_datev_und_e_rechnung(tmp_path, monkeypatch):
    import backend.erp_manager as erp

    monkeypatch.setattr(erp, "TENANTS_BASE_DIR", str(tmp_path / "tenants"))
    manager = erp.ERPManager()
    monkeypatch.setattr(erp, "erp_manager", manager)
    monkeypatch.setattr("backend.tenant_context.tenant_context.get_active_tenant_id", lambda: "arcx-test")
    contact = manager.save_entity({"display_name": "Muster GmbH", "is_customer": 1, "street": "Weg 1", "postal_code": "50667",
                                   "city": "Köln", "country_code": "DE"}, company_id="arcx-test")
    doc = manager.save_document({"doc_type": "invoice", "status": "booked", "entity_id": contact["entity"]["id"], "issue_date": "2026-12-05", "lines": [
        {"title": "Beratung", "quantity": 2, "unit_price_net": 90.5, "tax_rate_pct": 19.0}]}, company_id="arcx-test")

    async def go(tenant="arcx-test", **params):
        return await execute_aex_plugin("erp-datev-zugferd", params, {"id": "s", "_dag_tenant_id": tenant}, artifact_base_dir=tmp_path / "art")

    assert "anderen Firma" in (await go(tenant="fremd", period="2026-12"))["error"]

    res = await go(action="datev_csv", period="2026-12")
    assert res["status"] == "ok", res
    text = open(res["file_path"], encoding="utf-8-sig").read()
    assert "1 Buchungen" in res["content"] and text.startswith('"EXTF"') and "215,39" in text
    assert "keine Buchungen" in (await go(period="2025-01"))["error"]
    assert open((await go(action="zugferd_pdf", document=doc["doc_number"]))["file_path"], "rb").read().startswith(b"%PDF")
    assert "Beratung" in open((await go(action="xrechnung_xml", document=doc["id"]))["file_path"], encoding="utf-8").read()
    for wrong in ({"action": "zugferd_pdf"}, {"action": "zugferd_pdf", "document": "gibt-es-nicht"}, {"period": "Dezember"}, {"action": "export_summary"}):
        assert (await go(**wrong))["error_code"] == "EXPORT_FAILED"
