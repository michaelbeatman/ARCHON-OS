# -*- coding: utf-8 -*-
"""R3/F3 — Negativtests für Audit-Kette, Krypto, Receipts (Domain 05).

Die vier HIGH-Befunde 05-01 .. 05-04 und die drei MED-Nebeneffekte müssen
gegen den Working Tree VOR dem Fix rot sein. Es werden keine Audit-Gates
ausgeschaltet und keine fremden Assertions abgeschwächt.
"""
from __future__ import annotations

import hashlib
import json
import os
import sqlite3
from pathlib import Path

import pytest


def _audit_env(monkeypatch: pytest.MonkeyPatch, tmp_path: Path, *, anchor: bool = False) -> None:
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("ARCHON_AUDIT_HMAC_KEY", "r3f3-audit-" + "a" * 40)
    if anchor:
        monkeypatch.setenv("ARCHON_AUDIT_ANCHOR_KEY", "r3f3-anchor-" + "b" * 40)
        monkeypatch.setenv("ARCHON_AUDIT_ANCHOR_PATH", str(tmp_path / "audit_anchor.log"))
    else:
        monkeypatch.delenv("ARCHON_AUDIT_ANCHOR_PATH", raising=False)
    for name in (
        "ARCHON_AUDIT_HMAC_EPOCHS",
        "ARCHON_AUDIT_ANCHOR_EPOCHS",
        "ARCHON_AUDIT_LEGACY_MAX_BLOCK",
        "ARCHON_ALLOW_INSECURE_AUDIT_DEV",
    ):
        monkeypatch.delenv(name, raising=False)


def _payload(db_path: Path, event_id: int) -> dict:
    conn = sqlite3.connect(str(db_path))
    try:
        row = conn.execute("SELECT payload_json FROM audit_log WHERE id=?", (event_id,)).fetchone()
    finally:
        conn.close()
    assert row, "Signierter Audit-Block fehlt"
    return json.loads(row[0])


# ---------------------------------------------------------------------------
# 05-01: keine erfundene Prompt-Version; Fehlende Provenienz ehrlich signieren
# ---------------------------------------------------------------------------

def test_r3_05_01_missing_prompt_version_is_documented_not_invented(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    import backend.audit_log as al
    from backend.prompt_registry import prompt_registry

    _audit_env(monkeypatch, tmp_path)
    monkeypatch.setattr(prompt_registry, "list_versions", lambda *_a, **_kw: [])
    log = al.ChainedAuditLog(db_path=str(tmp_path / "prompt.db"), start_anchor=False)

    ev = log.record_llm_dispatch(
        agent_id="r3f3",
        provider="openai",
        model="gpt-4o",
        target_endpoint="https://api.openai.com/v1/chat/completions",
    )
    payload = _payload(tmp_path / "prompt.db", int(ev["event_id"]))
    assert payload.get("prompt_version") not in ("v1-static", "stable"), payload
    assert payload.get("canary_version") not in ("v1-static", "stable"), payload
    assert payload.get("prompt_provenance_verified") is False, payload
    assert payload.get("effective_prompt_info", {}).get("error") == "no_active_prompt_version", payload
    assert al._is_placeholder_version("v1-static") is True
    assert log.verify_integrity().get("valid") is True, log.verify_integrity()


def test_r3_05_01_fabricated_prompt_versions_are_hard_rejected(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    import backend.audit_log as al

    _audit_env(monkeypatch, tmp_path)
    log = al.ChainedAuditLog(db_path=str(tmp_path / "fabricated.db"), start_anchor=False)
    log.record_event(
        category="llm_dispatch",
        action="llm_call_dispatched",
        agent_id="r3f3",
        payload={
            "provider": "openai",
            "model": "gpt-4o",
            "target_endpoint": "https://api.openai.com/v1/chat/completions",
            "target_host": "api.openai.com",
            "egress_zone": "EXTERNAL_CLOUD",
            "prompt_version": "v1-static",
            "canary_version": "stable",
            "prompt_provenance_verified": False,
            "effective_prompt_info": {"error": "no_active_prompt_version"},
        },
    )
    result = log.verify_integrity()
    assert result.get("valid") is False, result
    assert "prompt_version" in str(result.get("reason") or ""), result


# ---------------------------------------------------------------------------
# 05-02: Audit-Lesefehler darf keine leere CSV mit gültigem Manifest erzeugen
# ---------------------------------------------------------------------------

def _erp_db(path: Path) -> sqlite3.Connection:
    conn = sqlite3.connect(str(path))
    conn.row_factory = sqlite3.Row
    conn.executescript(
        """
        CREATE TABLE erp_documents (
            id TEXT, doc_type TEXT, doc_number TEXT, status TEXT, entity_id TEXT,
            source_doc_id TEXT, issue_date TEXT, service_date TEXT, due_date TEXT,
            currency TEXT, tax_regime TEXT, amount_net REAL, tax_amount REAL,
            amount_gross REAL, booked_at TEXT, paid_at TEXT, recipient_snapshot_json TEXT
        );
        CREATE TABLE erp_document_lines (
            id TEXT, document_id TEXT, pos_no INTEGER, title TEXT, quantity REAL,
            unit TEXT, unit_price_net REAL, discount_pct REAL, tax_rate_pct REAL,
            line_net REAL, line_tax REAL, line_gross REAL
        );
        CREATE TABLE crm_entities (
            id TEXT, display_name TEXT, debtor_no TEXT, creditor_no TEXT, vat_id TEXT,
            tax_number TEXT, street TEXT, postal_code TEXT, city TEXT,
            country_code TEXT, billing_email TEXT
        );
        """
    )
    conn.commit()
    return conn


def test_r3_05_02_audit_read_error_aborts_gobd_export(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    import backend.audit_log as al
    import backend.gobd_z3_export as gz
    from backend.corporate_manager import corporate_manager
    from backend.erp_manager import erp_manager

    conn = _erp_db(tmp_path / "erp.db")
    monkeypatch.setattr(erp_manager, "_get_conn", lambda company_id=None: (conn, "R3F3"))
    monkeypatch.setattr(corporate_manager, "get_company", lambda cid: None)

    def _boom():
        raise OSError("audit-log-lesefehler")

    monkeypatch.setattr(al.chained_audit_log, "_get_conn", _boom)
    with pytest.raises(RuntimeError, match="audit_log_incomplete"):
        gz.build_gobd_z3_archive("R3F3")
    conn.close()


# ---------------------------------------------------------------------------
# 05-03: Anker und max_id aus demselben Snapshot / Lock (kein Fehlalarm)
# ---------------------------------------------------------------------------

def test_r3_05_03_concurrent_append_does_not_create_false_compromise(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    import backend.audit_log as al

    _audit_env(monkeypatch, tmp_path, anchor=True)
    db_path = str(tmp_path / "race.db")
    monkeypatch.setattr(al, "DB_PATH", db_path)
    log = al.ChainedAuditLog(db_path=db_path, start_anchor=False)
    log.record_event(
        category="system", action="r3f3_boot", agent_id="system", payload={"seq": 1}
    )

    # Der Hook läuft nach dem Snapshot-Lesen der Zeilen und VOR dem Ankerlesen:
    # ein paralleler Append schreibt Block 2 samt Anker, während verify() noch
    # den gerade gefrorenen 1-Block-Snapshot hält.
    real_keys = al._anchor_known_keys
    injected = {"done": False}

    def _append_before_anchor():
        if not injected["done"]:
            injected["done"] = True
            log.record_event(
                category="system", action="r3f3_concurrent", agent_id="system",
                payload={"seq": 2},
            )
        return real_keys()

    monkeypatch.setattr(al, "_anchor_known_keys", _append_before_anchor)
    result = log.verify_integrity()
    assert injected["done"] is True
    assert result.get("valid") is True, result


def test_r3_05_03_forged_but_signed_anchor_still_fails_closed(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    import hashlib
    import hmac

    import backend.audit_log as al

    _audit_env(monkeypatch, tmp_path, anchor=True)
    db_path = str(tmp_path / "forged.db")
    monkeypatch.setattr(al, "DB_PATH", db_path)
    log = al.ChainedAuditLog(db_path=db_path, start_anchor=False)
    log.record_event(
        category="system", action="r3f3_boot", agent_id="system", payload={"seq": 1}
    )
    anchor = tmp_path / "audit_anchor.log"
    ts, bid, _hash, _sig, epoch = anchor.read_text(encoding="utf-8").strip().split("\t")
    forged_hash = "f" * 64
    key = str(os.environ.get("ARCHON_AUDIT_ANCHOR_KEY", "")).encode("utf-8")
    sig = hmac.new(key, f"{ts}|{bid}|{forged_hash}".encode("utf-8"), hashlib.sha256).hexdigest()
    anchor.write_text(f"{ts}\t{bid}\t{forged_hash}\t{sig}\t{epoch}\n", encoding="utf-8")

    result = log.verify_integrity()
    assert result.get("valid") is False, result
    assert result.get("corrupted_id") == "audit_anchor", result


# ---------------------------------------------------------------------------
# 05-04: Trace-Felder der Receipt-Kette sind signiert und werden verifiziert
# ---------------------------------------------------------------------------

def _receipt_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("ARCHON_RECEIPT_HMAC_KEY", "r3f3-receipt-" + "c" * 40)
    for name in (
        "ARCHON_RECEIPT_HMAC_EPOCHS",
        "ARCHON_RECEIPT_HMAC_EPOCH_FROM",
        "ARCHON_RECEIPT_LEGACY_MAX_BLOCK",
        "ARCHON_ALLOW_RECEIPT_BYPASS",
    ):
        monkeypatch.delenv(name, raising=False)


def test_r3_05_04_receipt_trace_fields_are_signed_and_tamper_detected(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    import backend.execution_receipt_ledger as erl

    _receipt_env(monkeypatch)
    db_path = str(tmp_path / "receipts.db")
    ledger = erl.ExecutionReceiptLedger(db_path=db_path)
    ev = ledger.issue_receipt(
        task_id="r3f3-task",
        agent_role="agent",
        model_used="gpt-4o",
        prompt_tokens=3,
        completion_tokens=5,
        cost_usd=0.125,
        tools_invoked=[],
        trace_id="0af" + "1" * 29,
        span_id="1" * 16,
        traceparent="00-" + "0af" + "1" * 29 + "-" + "1" * 16 + "-01",
    )
    assert ledger.verify_chain_integrity().get("chain_valid") is True

    conn = sqlite3.connect(db_path)
    try:
        # Simuliere einen Angreifer mit Schema-Zugriff: Append-only-Trigger entfernen.
        conn.execute("DROP TRIGGER execution_receipts_no_update")
        conn.execute(
            "UPDATE execution_receipts_ledger SET trace_id=? WHERE receipt_id=?",
            ("f" * 32, ev["receipt_id"]),
        )
        conn.commit()
    finally:
        conn.close()
    result = ledger.verify_chain_integrity()
    assert result.get("chain_valid") is False, result
    assert ev["receipt_id"] in result.get("tampered_hashes", []), result


# ---------------------------------------------------------------------------
# MED-Nebeneffekte (nur in den F3-Besitzdateien, ohne Gate-Lockerung)
# ---------------------------------------------------------------------------

def test_r3_05_05_email_pseudonym_requires_dedicated_hmac_key(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import backend.email_draft_engine as ede

    monkeypatch.delenv("ARCHON_AUDIT_HMAC_KEY", raising=False)
    monkeypatch.delenv("ARCHON_EMAIL_DRAFT_AUDIT_KEY", raising=False)
    with pytest.raises(RuntimeError):
        ede._draft_audit_digest("person@example.com")

    monkeypatch.setenv("ARCHON_EMAIL_DRAFT_AUDIT_KEY", "r3f3-email-" + "d" * 40)
    digest = ede._draft_audit_digest("person@example.com")
    assert digest == ede._draft_audit_digest("person@example.com")
    assert digest != hashlib.sha256(b"person@example.com").hexdigest()


def test_r3_05_06_gdpr_identifier_hash_requires_dedicated_key(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    import backend.gdpr_compliance_engine as gce

    _audit_env(monkeypatch, tmp_path)
    monkeypatch.delenv("ARCHON_GDPR_IDENTIFIER_KEY", raising=False)
    monkeypatch.delenv("ARCHON_AUDIT_HMAC_KEY", raising=False)
    engine = object.__new__(gce.GDPRComplianceEngine)
    engine.memory_db = str(tmp_path / "gdpr.db")
    with pytest.raises(RuntimeError):
        engine.write_erase_receipt("Betroffene Person", 1, {}, "anonymize")

    monkeypatch.setenv("ARCHON_AUDIT_HMAC_KEY", "r3f3-audit-" + "a" * 40)
    monkeypatch.setenv("ARCHON_GDPR_IDENTIFIER_KEY", "r3f3-gdpr-" + "e" * 40)
    receipt = engine.write_erase_receipt("Betroffene Person", 1, {}, "anonymize")
    identifier_hash = str(receipt.get("identifier_hash") or "")
    assert identifier_hash.startswith("hmac-sha256:")
    assert identifier_hash != hashlib.sha256(b"betroffene person").hexdigest()
    assert gce.verify_gdpr_audit_chain(engine.memory_db).get("valid") is True


def test_r3_05_07_delegation_mac_never_falls_back_to_audit_key_in_production(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import scripts.ensure_audit_hmac_key as eak
    from archon.core import delegation_crypto as dc

    names = {name for name, _purpose in eak.KEY_SPECS}
    assert "ARCHON_DELEGATION_HMAC_KEY" in names

    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.delenv("ARCHON_DELEGATION_HMAC_KEY", raising=False)
    monkeypatch.setenv("ARCHON_AUDIT_HMAC_KEY", "r3f3-central-" + "f" * 40)
    with pytest.raises(RuntimeError):
        dc._delegation_hmac_key()
