# -*- coding: utf-8 -*-
"""M2: D03-HIGH Registry-Atomarität, D05-Audit-PII, v2-Quittung ohne Klartext."""
import hashlib
import json
import os
import sqlite3

import pytest

import backend.db_paths as db_paths
import backend.gdpr_compliance_engine as gce
import backend.tenant_db_registry as tdr
import archon.routers.v2_capabilities as v2
import backend.tenant_context as tc


def _seed_registry_db(path, value="Max Mustermann"):
    with sqlite3.connect(path) as conn:
        conn.execute("CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT)")
        conn.execute("INSERT INTO notes (body) VALUES (?)", ("Notiz " + value,))
        conn.execute("CREATE TABLE erp_documents (id TEXT PRIMARY KEY, recipient_snapshot_json TEXT)")
        conn.execute("INSERT INTO erp_documents VALUES ('doc-1', ?)", ("Beleg " + value,))


def _row(path, table="notes"):
    with sqlite3.connect(path) as conn:
        return conn.execute("SELECT body FROM " + table).fetchone()[0]


def test_m2_d03_registry_erasure_is_all_or_nothing(tmp_path, monkeypatch):
    first = tdr.resolve_tenant_db_path("taint_guard.db", "m2", base_dir=str(tmp_path))
    second = tdr.resolve_tenant_db_path("precedents.db", "m2", base_dir=str(tmp_path))
    _seed_registry_db(first)
    _seed_registry_db(second)

    original = db_paths.get_db_connection

    def fail_second(path, *args, **kwargs):
        if os.path.abspath(str(path)) == os.path.abspath(second):
            raise sqlite3.OperationalError("injected second-DB failure")
        return original(path, *args, **kwargs)

    monkeypatch.setattr(db_paths, "get_db_connection", fail_second)
    with pytest.raises(RuntimeError):
        tdr.gdpr_erase_subject_data("Max Mustermann", tenant_id="m2", base_dir=str(tmp_path))

    assert _row(first) == "Notiz Max Mustermann"
    assert _row(second) == "Notiz Max Mustermann"


def test_m2_registry_receipt_has_no_plaintext_subject(tmp_path):
    first = tdr.resolve_tenant_db_path("taint_guard.db", "m2", base_dir=str(tmp_path))
    _seed_registry_db(first)
    result = tdr.gdpr_erase_subject_data("Max Mustermann", tenant_id="m2", base_dir=str(tmp_path))
    assert result["total_deleted_rows"] >= 1
    assert "Max Mustermann" not in json.dumps(result, ensure_ascii=False)
    assert result.get("subject_hash") == hashlib.sha256(b"Max Mustermann").hexdigest()


def test_m2_audit_payload_has_no_plaintext_person_name(tmp_path):
    import backend.compliance_engine as ce

    captured = {}

    class FakeAudit:
        def record_event(self, **kwargs):
            captured.update(kwargs)

    eng = ce.ComplianceEngine(
        literacy_file=str(tmp_path / "literacy.json"), audit_logger=FakeAudit()
    )
    eng.add_literacy_entry({"person_name": "Sabine Becker", "role": "Auditor"})
    payload = captured["payload"]
    assert "Sabine Becker" not in json.dumps(payload, ensure_ascii=False)
    assert payload["person_name_sha256"] == hashlib.sha256(b"Sabine Becker").hexdigest()


def test_m2_v2_erase_response_has_no_plaintext_pii(monkeypatch):
    fake = {
        "status": "success",
        "tenant_id": "m2",
        "requested_identifier": "Max Mustermann",
        "subject": "Max Mustermann",
        "receipt": {
            "receipt_id": "gdpr-rcpt-m2",
            "identifier_hash": hashlib.sha256(b"max mustermann").hexdigest(),
            "records_affected": 1,
        },
        "retained_chains": [{"chain": "audit_log", "legal_basis": "GoBD"}],
        "affected": {"kanban_tasks": 1},
    }
    monkeypatch.setattr(v2, "require_admin_or_503", lambda request: None)
    monkeypatch.setattr(tc, "has_request_tenant_context", lambda: False)
    monkeypatch.setattr(tc, "get_request_tenant_id", lambda: None)
    monkeypatch.setattr(tc, "require_active_tenant_id", lambda: "m2")
    monkeypatch.setattr(tdr, "gdpr_erase_subject_data", lambda **kwargs: json.loads(json.dumps(fake)))
    monkeypatch.setattr(
        gce.gdpr_engine, "write_erase_receipt", lambda **kwargs: json.loads(json.dumps(fake["receipt"] | {"retained_chains": fake["retained_chains"]}))
    )

    response = v2.api_v2_gdpr_erase(
        object(), v2.GdprEraseRequest(subject="Max Mustermann")
    )
    assert "Max Mustermann" not in json.dumps(response, ensure_ascii=False)
    assert response["receipt"]["receipt_id"] == "gdpr-rcpt-m2"
    assert response["receipt"]["identifier_hash"] == hashlib.sha256(b"max mustermann").hexdigest()
