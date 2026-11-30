# -*- coding: utf-8 -*-
"""M2/B3 + D05-MED + D03/HIGH: Art.17-Quittung, Ketten, Vault- und Store-Atomarität."""
import hashlib
import json
import os
import sqlite3

import pytest

import backend.gdpr_compliance_engine as gce
from backend.process_lock import try_acquire_loop_lock


def _engine(tmp_path, monkeypatch):
    monkeypatch.setattr(gce, "_tenant_db_files", lambda tid=None: [])
    monkeypatch.setattr(gce, "_pocketbase_db_files", lambda: [])
    monkeypatch.setattr(gce, "_tenant_resolution_errors", lambda: [])
    eng = gce.GDPRComplianceEngine()
    eng.memory_db = str(tmp_path / "memory.db")
    eng.kanban_db = str(tmp_path / "kanban.db")
    eng.state_db = str(tmp_path / "state.db")
    eng.obsidian_dir = str(tmp_path / "vault")
    os.makedirs(eng.obsidian_dir, exist_ok=True)
    return eng


def test_m2_b3_retained_chains_with_legal_basis(tmp_path, monkeypatch):
    eng = _engine(tmp_path, monkeypatch)
    res = eng.erase_subject_data("Max Mustermann", dry_run=True, tenant_id="m2")
    chains = res.get("retained_chains")
    assert isinstance(chains, list) and chains
    assert all(str(c.get("legal_basis") or "").strip() for c in chains)
    names = {str(c.get("chain")) for c in chains}
    assert {
        "audit_log",
        "event_ledger",
        "execution_receipts_ledger",
        "api_key_audit_log",
        "approval_policy_audit_chain",
    } <= names


def test_m2_b3_receipt_discloses_retained_chains_hash_only(tmp_path, monkeypatch):
    from backend.tenant_context import tenant_context

    monkeypatch.setattr(
        tenant_context, "get_tenant_dir", lambda tid, create=True: str(tmp_path / "no_tenant")
    )
    eng = _engine(tmp_path, monkeypatch)
    # Create the DB file first: _init_audit_table only acts on existing files.
    with sqlite3.connect(eng.memory_db):
        pass
    eng._init_audit_table()
    res = eng.erase_subject_data("Max Mustermann", tenant_id="m2")
    receipt = res["receipt"]
    assert receipt.get("retained_chains")
    # gdpr_compliance_engine.py:28-49 — Art.-17-Quittungen tragen einen
    # domain-getrennten HMAC (Prefix "hmac-sha256:"), nie einen nackten
    # woerterbuchbaren SHA-256. Der Test vergleicht gegen die echte SSOT-Funktion.
    from backend.gdpr_compliance_engine import _gdpr_identifier_hash

    assert receipt["identifier_hash"] == _gdpr_identifier_hash("Max Mustermann")
    assert receipt["identifier_hash"].startswith("hmac-sha256:")
    assert "Max Mustermann" not in json.dumps(receipt, ensure_ascii=False)


def test_m2_d05_partial_store_failure_leaves_no_partial_erasure(tmp_path, monkeypatch):
    eng = _engine(tmp_path, monkeypatch)
    with sqlite3.connect(eng.kanban_db) as conn:
        conn.execute(
            "CREATE TABLE tasks (id INTEGER PRIMARY KEY, title TEXT, body TEXT, result TEXT)"
        )
        conn.execute("INSERT INTO tasks VALUES (1, 'Max Mustermann', 'x', 'y')")
    with sqlite3.connect(eng.state_db) as conn:
        conn.execute("CREATE TABLE messages (id INTEGER PRIMARY KEY, content TEXT)")
        conn.execute("INSERT INTO messages VALUES (1, 'Max Mustermann')")

    original = eng._get_conn

    def fail_later_store(path, readonly=False):
        if str(path) == str(eng.state_db) and not readonly:
            raise sqlite3.OperationalError("injected write failure")
        return original(path, readonly=readonly)

    monkeypatch.setattr(eng, "_get_conn", fail_later_store)
    with pytest.raises(RuntimeError):
        eng.erase_subject_data("Max Mustermann", tenant_id="m2")

    with sqlite3.connect(eng.kanban_db) as conn:
        assert conn.execute("SELECT title FROM tasks WHERE id = 1").fetchone()[0] == "Max Mustermann"


def test_m2_d03_vault_lock_conflict_is_atomic_and_no_partial_note(tmp_path, monkeypatch):
    eng = _engine(tmp_path, monkeypatch)
    # gdpr_compliance_engine.py:1384-1387 — Art.17 läuft NIE über die Vault-
    # Root, sondern über backend.tenant_context.resolve_vault_dir(scope_tid).
    from backend.tenant_context import resolve_vault_dir

    tenant_vault = resolve_vault_dir("m2", root=eng.obsidian_dir)
    note = os.path.join(tenant_vault, "Max Mustermann.md")
    original = "Notiz ueber Max Mustermann"
    with open(note, "w", encoding="utf-8") as fh:
        fh.write(original)

    lock = try_acquire_loop_lock("vault_write", timeout=5.0)
    assert lock is not None
    try:
        with pytest.raises(RuntimeError):
            eng.erase_subject_data("Max Mustermann", tenant_id="m2")
    finally:
        lock.release()

    with open(note, "r", encoding="utf-8") as fh:
        assert fh.read() == original
    assert not [p for p in os.listdir(tenant_vault) if p.startswith(".vault_")]
