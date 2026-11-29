# -*- coding: utf-8 -*-
"""M2: GoBD-Nummernkreise fail-closed und Wartung der konsolidierten DBs."""
import os

import pytest

import backend.db_optimizer as dbo
import backend.tenant_context as tc


def test_m2_number_ranges_parse_error_fails_closed(tmp_path, monkeypatch):
    ctx = tc.TenantContextManager(workspace_dir=str(tmp_path))
    legacy = tmp_path / "number_ranges.json"
    legacy.write_text("{not-json", encoding="utf-8")
    monkeypatch.setattr(ctx, "_ranges_file", lambda company_id=None: str(legacy))
    monkeypatch.setattr(ctx, "_numbers_db_path", lambda tid: str(tmp_path / "sequences.db"))
    monkeypatch.setattr(ctx, "migrate_legacy_erp_sequences", lambda conn, cid: None)

    with pytest.raises(RuntimeError):
        ctx.next_document_number("invoice", company_id="m2")

    assert legacy.read_text(encoding="utf-8") == "{not-json"


def test_m2_db_optimizer_targets_consolidated_databases():
    names = {os.path.basename(str(path)) for path in dbo.DB_TARGETS}
    assert {"ops.db", "business.db", "memory.db"} <= names
