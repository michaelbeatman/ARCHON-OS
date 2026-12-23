"""Der ERP-Bereich ruht ab Werk (Roadmap M150), der Rest von Archon laeuft weiter."""

from __future__ import annotations

import errno
import json
import os
import sqlite3
from contextlib import closing

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import backend.module_registry as mr
from archon.routers import (
    contracts,
    crm,
    deals,
    erp,
    hr,
    operations_dunning,
    operations_receipts,
    v2_capabilities,
)
from archon.routers._rbac import forbid_viewer_writes
from archon.routers.router_registry import OPTIONAL_ROUTER_MODULE_MAP

ERP_ROUTES = [
    "/api/crm/contacts",
    "/api/erp/overview",
    "/api/deals",
    "/api/contracts",
    "/api/operations/receipts",
    "/api/operations/dunning/invoices",
    "/api/v2/treasury/overview",
]


@pytest.fixture()
def settings(tmp_path, monkeypatch):
    for name in ("ARCHON_ENABLED_MODULES", "ARCHON_DISABLED_MODULES", "ARCHON_CORE_ONLY"):
        monkeypatch.delenv(name, raising=False)
    path = tmp_path / "settings.json"
    path.write_text(json.dumps({"soul_mode": "pro"}), encoding="utf-8")
    monkeypatch.setattr(mr, "SETTINGS_PATH", str(path))
    return path


@pytest.fixture()
def client(settings):
    app = FastAPI()
    for module in (crm, erp, deals, contracts, hr, v2_capabilities):
        app.include_router(module.router)
    for module in (operations_receipts, operations_dunning):
        app.include_router(module.router, prefix="/api/operations")
    app.dependency_overrides[forbid_viewer_writes] = lambda: None
    return TestClient(app)


def _is_gated(response) -> bool:
    if response.status_code != 404:
        return False
    detail = response.json()["detail"]
    return isinstance(detail, dict) and detail.get("code") == "module_disabled"


@pytest.mark.parametrize("path", ERP_ROUTES)
def test_schalter_wirkt_sofort_in_beide_richtungen(client, path):
    assert _is_gated(client.get(path))

    mr.set_module_enabled("erp_alpha", True)
    assert not _is_gated(client.get(path))

    mr.set_module_enabled("erp_alpha", False)
    assert _is_gated(client.get(path))


def test_agenten_personalakte_und_soul_haengen_nicht_am_erp(client):
    assert "archon.routers.hr" not in OPTIONAL_ROUTER_MODULE_MAP
    assert not _is_gated(client.get("/api/v1/hr/personalakte/finance_lead"))
    assert not _is_gated(client.get("/api/v1/hermes/soul/finance_lead"))


def test_schalter_laesst_andere_einstellungen_stehen(settings):
    mr.set_module_enabled("erp_alpha", True)
    data = json.loads(settings.read_text(encoding="utf-8"))
    assert data == {"soul_mode": "pro", "modules": {"erp_alpha": True}}


def test_schalter_speichert_auch_auf_einem_bind_mount(settings, monkeypatch):
    """Im Container laesst sich settings.json nicht ersetzen, nur beschreiben."""

    def _busy(*_args, **_kwargs):
        raise OSError(errno.EBUSY, "Device or resource busy")

    monkeypatch.setattr(os, "replace", _busy)
    mr.set_module_enabled("erp_alpha", True)
    assert mr.is_module_enabled("erp_alpha") is True


def _erp_db(path: str) -> None:
    with closing(sqlite3.connect(path)) as conn, conn:
        conn.execute(
            "CREATE TABLE erp_documents (id TEXT, doc_number TEXT, doc_type TEXT,"
            " due_date TEXT, amount_gross REAL, status TEXT)"
        )
        conn.execute("INSERT INTO erp_documents VALUES ('1', 'RE-1', 'invoice', '2026-12-24', 10, 'sent')")


def test_kalender_zeigt_erp_faelligkeiten_nur_bei_aktivem_bereich(settings, tmp_path):
    from backend.operations_calendar import OperationsCalendarManager

    db = str(tmp_path / "erp.db")
    _erp_db(db)
    calendar = OperationsCalendarManager(erp_db_path=db)

    assert calendar.list_events(source="erp") == []
    mr.set_module_enabled("erp_alpha", True)
    assert [e["id"] for e in calendar.list_events(source="erp")] == ["erp_1"]


def test_agentenauftrag_sucht_im_ruhezustand_keine_kontakte(settings, monkeypatch):
    from backend.speculative_prefetcher import SpeculativePrefetcher

    prefetcher = SpeculativePrefetcher(ttl_seconds=60)
    monkeypatch.setattr(prefetcher, "_lookup_crm_contact", lambda *a, **k: {"email": "a@b.de"})
    monkeypatch.setattr(prefetcher, "_lookup_erp_document", lambda *a, **k: {"doc_number": "RE-1"})
    monkeypatch.setattr(prefetcher, "_lookup_learnings", lambda *a, **k: [])

    prompt = "Schreib an a@b.de wegen RE-1"
    assert prefetcher.prefetch_for_task(prompt)["keys"] == []
    mr.set_module_enabled("erp_alpha", True)
    assert prefetcher.prefetch_for_task(prompt)["keys"] == ["crm_contact", "erp_doc"]
