"""P3-A — Vertragstests für die ERP-Fassade (rot→grün vor dem Strangler-Umzug).

Diese Datei friert den öffentlichen surface von ``backend.erp_manager`` ein:
- alle Modulnamen und alle Klassenmethoden inkl. Signaturen,
- die Rückgabeformen der Domänenzugriffe (CRM, Belege, Exporte, Bank, Sync),
- die Wirksamkeit von ``TENANTS_BASE_DIR``-Monkeypatches (Pfad-SSOT der Tests).

Die Tests laufen gegen temporäre Mandantenverzeichnisse und berühren keine
Produktions-DB und keinen laufenden Container.
"""

from __future__ import annotations

import inspect
import os
from contextlib import closing
from typing import Any

import pytest

import backend.erp_manager as erp_mod

EXPECTED_METHOD_SIGNATURES: dict[str, str] = {
    "_apply_inventory_stock_delta": "(self, conn: sqlite3.Connection, doc_id: str, sign: int) -> None",
    "_create_storno_credit_note": "(self, conn: sqlite3.Connection, src_doc: Dict[str, Any], reason: str = '', company_id: Optional[str] = None) -> Dict[str, Any]",
    "_csv_safe": "(val: Any) -> str",
    "_enrich_item_margins": "(item: Dict[str, Any]) -> Dict[str, Any]",
    "_format_doc_number": "(self, conn: sqlite3.Connection, doc_type: str, company_id: Optional[str] = None) -> str",
    "_get_conn": "(self, company_id: Optional[str] = None) -> Tuple[sqlite3.Connection, str]",
    "_init_schema": "(self, conn: sqlite3.Connection, cid: str, is_new_file: bool)",
    "_map_ubl_unit_code": "(unit_label: str) -> str",
    "_migrate_pocketbase_unique": "(conn: sqlite3.Connection) -> None",
    "_next_sequence": "(self, conn: sqlite3.Connection, seq_key: str) -> int",
    "_parse_de_amount": "(raw: Any) -> float",
    "_prepare_einvoice_context": "(self, doc_id: str, company_id: Optional[str] = None) -> Dict[str, Any]",
    "_seed_primary_tenant": "(self, conn: sqlite3.Connection, company_id: Optional[str] = None)",
    "_tax_category_for_doc": "(tax_regime: str, rate_pct: float) -> Tuple[str, Optional[str]]",
    "_tax_exemption_code_for_cat": "(cat_id: str) -> Optional[str]",
    "_xml_first_text": "(elem: xml.etree.ElementTree.Element, path_names: Tuple[str, ...]) -> str",
    "_xml_local": "(tag: str) -> str",
    "add_interaction": "(self, payload: Dict[str, Any], company_id: Optional[str] = None) -> Dict[str, Any]",
    "apply_dunning_status": "(self, doc_number: str, dunning_level: int, company_id: Optional[str] = None) -> Dict[str, Any]",
    "cancel_document": "(self, doc_id: str, reason: str = '', company_id: Optional[str] = None) -> Dict[str, Any]",
    "convert_document": "(self, source_doc_id: str, target_doc_type: str = 'invoice', company_id: Optional[str] = None) -> Dict[str, Any]",
    "ensure_gobd_triggers_on_tenant_copies": "(self, company_id: Optional[str] = None) -> int",
    "export_datev_extf_csv": "(self, company_id: Optional[str] = None, include_drafts: bool = False, date_from: Optional[str] = None, date_to: Optional[str] = None) -> str",
    "export_xrechnung_xml": "(self, doc_id: str, company_id: Optional[str] = None) -> Tuple[str, str]",
    "export_zugferd_cii_xml": "(self, doc_id: str, company_id: Optional[str] = None) -> Tuple[str, str]",
    "export_zugferd_pdf": "(self, doc_id: str, company_id: Optional[str] = None) -> Tuple[str, bytes]",
    "get_document": "(self, doc_id: str, company_id: Optional[str] = None) -> Optional[Dict[str, Any]]",
    "get_entity_detail": "(self, entity_id: str, company_id: Optional[str] = None) -> Optional[Dict[str, Any]]",
    "get_tenant_overview": "(self, company_id: Optional[str] = None) -> Dict[str, Any]",
    "import_and_reconcile_bank_statement": "(self, raw_content: str, fmt: str = 'auto', auto_mark_paid: bool = False, company_id: Optional[str] = None) -> Dict[str, Any]",
    "list_bank_transactions": "(self, company_id: Optional[str] = None, match_status: Optional[str] = None) -> Dict[str, Any]",
    "list_documents": "(self, company_id: Optional[str] = None, doc_type: Optional[str] = None, status: Optional[str] = None, entity_id: Optional[str] = None) -> Dict[str, Any]",
    "list_entities": "(self, company_id: Optional[str] = None, role_filter: str = 'all', search: str = '', status: str = '') -> Dict[str, Any]",
    "list_items": "(self, company_id: Optional[str] = None, item_type: str = 'all', search: str = '') -> Dict[str, Any]",
    "match_bank_transaction": "(self, tx_id: str, doc_id: str, mark_paid: bool = True, company_id: Optional[str] = None) -> Dict[str, Any]",
    "parse_bank_statement": "(raw_content: str, fmt: str = 'auto') -> List[Dict[str, Any]]",
    "save_contact": "(self, payload: Dict[str, Any], company_id: Optional[str] = None) -> Dict[str, Any]",
    "save_document": "(self, payload: Dict[str, Any], company_id: Optional[str] = None) -> Dict[str, Any]",
    "save_entity": "(self, payload: Dict[str, Any], company_id: Optional[str] = None) -> Dict[str, Any]",
    "save_item": "(self, payload: Dict[str, Any], company_id: Optional[str] = None) -> Dict[str, Any]",
    "sync_with_pocketbase": "(self, company_id: Optional[str] = None, mock_records: Optional[List[Dict[str, Any]]] = None) -> Dict[str, Any]",
    "update_sync_config": "(self, payload: Dict[str, Any], company_id: Optional[str] = None) -> Dict[str, Any]",
    "validate_vat_id": "(vat_id: Optional[str]) -> str",
}

EXPECTED_MODULE_NAMES = {
    "WORKSPACE_DIR",
    "TENANTS_BASE_DIR",
    "_DEFAULT_TENANTS_BASE_DIR",
    "logger",
    "_as_dict",
    "_sanitize_company_id",
    "_POCKETBASE_LOOPBACK_HOSTS",
    "_pocketbase_trace_headers",
    "_persist_pocketbase_trace",
    "pocketbase_allowed_hosts",
    "get_tenant_db_path",
    "_GOBD_TRIGGER_SQL",
    "ensure_gobd_trigger",
    "ERPManager",
    "erp_manager",
}


@pytest.fixture()
def isolated_erp(tmp_path: Any, monkeypatch: pytest.MonkeyPatch) -> Any:
    tenants = tmp_path / "tenants"
    tenants.mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(erp_mod, "TENANTS_BASE_DIR", str(tenants))
    return erp_mod.ERPManager()


def test_module_surface_is_importable() -> None:
    for name in sorted(EXPECTED_MODULE_NAMES):
        assert hasattr(erp_mod, name), f"fehlender Re-Export: {name}"
    assert isinstance(erp_mod.erp_manager, erp_mod.ERPManager)
    assert isinstance(erp_mod.TENANTS_BASE_DIR, str)


def test_erp_manager_method_signatures_are_frozen() -> None:
    actual = {
        name: str(inspect.signature(method))
        for name, method in inspect.getmembers(erp_mod.ERPManager, callable)
        if not name.startswith("__")
    }
    assert set(actual) == set(EXPECTED_METHOD_SIGNATURES)
    for name, signature in EXPECTED_METHOD_SIGNATURES.items():
        assert actual[name] == signature, name


def test_tenants_base_dir_patch_reaches_connection(
    isolated_erp: Any, tmp_path: Any
) -> None:
    expected = os.path.join(str(tmp_path / "tenants"), "p3-a-contract", "erp.db")
    assert erp_mod.get_tenant_db_path("p3-a-contract") == expected
    conn, cid = isolated_erp._get_conn("p3-a-contract")
    with closing(conn):
        assert cid == "p3-a-contract"
        rows = conn.execute("PRAGMA database_list").fetchall()
        assert any(os.path.normpath(str(r[2])) == os.path.normpath(expected) for r in rows)


def test_crm_returns_are_shape_stable(isolated_erp: Any) -> None:
    cid = "p3-a-crm"
    saved = isolated_erp.save_entity(
        {"display_name": "Vertrag GmbH", "is_customer": 1, "is_supplier": 1, "vat_id": "DE111222333"},
        company_id=cid,
    )
    assert set(saved) == {"company_id", "entity", "contacts", "documents", "interactions"}
    assert saved["company_id"] == cid
    assert saved["entity"]["debtor_no"] == "10001"
    assert saved["entity"]["creditor_no"] == "70001"

    listing = isolated_erp.list_entities(company_id=cid)
    assert set(listing) == {"company_id", "items", "total"}
    assert listing["total"] == 1
    assert isinstance(listing["items"], list)

    detail = isolated_erp.get_entity_detail(saved["entity"]["id"], company_id=cid)
    assert set(detail) == set(saved)
    assert detail["entity"]["vat_id"] == "DE111222333"

    contact = isolated_erp.save_contact(
        {"full_name": "Erika Muster", "entity_id": saved["entity"]["id"], "is_primary": 1},
        company_id=cid,
    )
    assert isinstance(contact, dict)
    assert {"id", "full_name", "entity_id", "is_primary"} <= set(contact)

    interaction = isolated_erp.add_interaction(
        {
            "entity_id": saved["entity"]["id"],
            "contact_id": contact["id"],
            "channel": "email",
            "direction": "out",
            "subject": "Vertrag",
            "content": "Angebot",
            "occurred_at": "2026-11-01 10:00:00",
        },
        company_id=cid,
    )
    assert isinstance(interaction, dict)
    assert {"id", "entity_id", "channel", "subject"} <= set(interaction)

    item = isolated_erp.save_item(
        {
            "item_type": "service",
            "title": "Beratung",
            "sales_price_net": 100.0,
            "purchase_price_net": 40.0,
            "tax_rate_pct": 19.0,
        },
        company_id=cid,
    )
    assert item["item_no"] == "ART-1001"
    assert item["margin_eur"] == 60.0
    assert set(isolated_erp.list_items(company_id=cid)) == {"company_id", "items", "total"}


def test_document_and_export_returns_are_shape_stable(isolated_erp: Any) -> None:
    cid = "p3-a-doc"
    entity = isolated_erp.save_entity(
        {"display_name": "Rechnungs GmbH", "is_customer": 1, "vat_id": "DE999888777"},
        company_id=cid,
    )["entity"]
    doc = isolated_erp.save_document(
        {
            "doc_type": "invoice",
            "status": "booked",
            "entity_id": entity["id"],
            "issue_date": "2026-11-15",
            "lines": [
                {"title": "Audit", "quantity": 2, "unit_price_net": 100.0, "tax_rate_pct": 19.0}
            ],
        },
        company_id=cid,
    )
    assert doc["doc_number"].startswith("RE-")
    assert doc["amount_net"] == 200.0
    assert doc["amount_gross"] == 238.0
    assert {"id", "doc_number", "status", "lines", "recipient_snapshot"} <= set(doc)
    assert set(isolated_erp.list_documents(company_id=cid)) == {"company_id", "items", "total"}
    assert isolated_erp.get_document(doc["id"], company_id=cid)["id"] == doc["id"]

    offer = isolated_erp.save_document(
        {
            "doc_type": "offer",
            "status": "draft",
            "entity_id": entity["id"],
            "lines": [{"title": "Option", "quantity": 1, "unit_price_net": 50.0}],
        },
        company_id=cid,
    )
    converted = isolated_erp.convert_document(offer["id"], "invoice", company_id=cid)
    assert converted["status"] == "booked"
    assert converted["source_doc_id"] == offer["id"]
    cancelled = isolated_erp.cancel_document(offer["id"], company_id=cid)
    assert set(cancelled) == {"status", "cancelled_document", "storno_document"}
    assert cancelled["status"] == "cancelled"

    xr_no, xr_xml = isolated_erp.export_xrechnung_xml(doc["id"], company_id=cid)
    assert isinstance(xr_no, str) and xr_no == doc["doc_number"]
    assert "xrechnung_3.0" in xr_xml
    zf_no, zf_xml = isolated_erp.export_zugferd_cii_xml(doc["id"], company_id=cid)
    assert isinstance(zf_no, str) and isinstance(zf_xml, str)
    pdf_no, pdf_bytes = isolated_erp.export_zugferd_pdf(doc["id"], company_id=cid)
    assert isinstance(pdf_no, str) and pdf_bytes.startswith(b"%PDF-1.7")
    csv_text = isolated_erp.export_datev_extf_csv(company_id=cid)
    assert isinstance(csv_text, str)
    assert csv_text.startswith('"EXTF";700;21;')


def test_bank_and_sync_returns_are_shape_stable(isolated_erp: Any) -> None:
    cid = "p3-a-bank"
    parsed = isolated_erp.parse_bank_statement(
        ":20:START\n:61:2611151115C100,00NTRF\n:86:166?31DE1?32Muster GmbH",
        fmt="auto",
    )
    assert isinstance(parsed, list) and len(parsed) == 1
    assert {
        "booking_date",
        "value_date",
        "amount",
        "currency",
        "counterparty_name",
        "remittance_info",
        "source_format",
    } <= set(parsed[0])
    assert parsed[0]["amount"] == 100.0

    imported = isolated_erp.import_and_reconcile_bank_statement(
        ":20:START\n:61:2611151115C100,00NTRF\n:86:166?31DE1?32Muster GmbH",
        fmt="mt940",
        company_id=cid,
    )
    assert isinstance(imported, dict)
    assert {"imported", "matched", "transactions"} <= set(imported)
    assert set(isolated_erp.list_bank_transactions(company_id=cid)) >= {
        "company_id",
        "items",
        "total",
    }

    synced = isolated_erp.sync_with_pocketbase(company_id=cid, mock_records=[])
    assert {"success", "status", "company_id", "synced_contacts", "synced_messages"} <= set(synced)
    assert synced["success"] is True
    assert isinstance(isolated_erp.update_sync_config({"pb_url": ""}, company_id=cid), dict)


def test_facade_all_covers_original_surface() -> None:
    """Nach dem Strangler-Umzug muss die Fassade alle Namen re-exportieren."""
    assert hasattr(erp_mod, "__all__")
    exported = list(erp_mod.__all__)
    assert len(exported) == len(set(exported))
    assert EXPECTED_MODULE_NAMES <= set(exported)
    assert {
        "ERPCoreMixin",
        "ERPEntitiesMixin",
        "ERPItemsMixin",
        "ERPDocumentsMixin",
        "ERPExportsMixin",
        "ERPBankingMixin",
        "ERPSyncMixin",
    } <= set(exported)
    for name in exported:
        assert hasattr(erp_mod, name), f"__all__ verweist auf fehlenden Namen: {name}"
