"""Welle F0 — Domäne 03 + BLOCKER B1.

Negativ-/Regressionstests für die acht Persistenzbefunde aus
``audit_reports/domain_03.md`` und den GDPR-BLOCKER aus ``domain_04.md`` /
``MASTER_PLAN.md §4 B1``.

Alle Tests arbeiten ausschließlich mit ``tmp_path``; Produktiv-DBs werden
weder gelesen noch beschrieben. Jeder Test ist VOR dem Patch rot und NACH
dem Patch grün (Reihenfolge: rot → patchen → grün).
"""

from __future__ import annotations

import json
import os
import sqlite3
import sys
import threading
import types
from pathlib import Path
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException

SUBJECT = "F0 Testsubject 4711"


def _seed_db(path: Path, ddl: str, insert: str = "", params=()) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(str(path)) as conn:
        conn.execute(ddl)
        if insert:
            conn.execute(insert, params)


# --------------------------------------------------------------------------- #
# HIGH-01 — physische Tenant-DB statt konsolidierter Domänen-DB
# --------------------------------------------------------------------------- #

def test_f01_erp_uses_physical_isolated_db_not_consolidated_copy(tmp_path, monkeypatch):
    import backend.db_consolidation as cons
    import backend.tenant_context as tc

    tenant_dir = tmp_path / "ws" / "data" / "tenants" / "default"
    for name in ("business.db", "ops.db", "erp.db", "kanban.db", "crm.db", "contracts.db", "deals.db"):
        _seed_db(tenant_dir / name, "CREATE TABLE IF NOT EXISTS probe (id INTEGER)")
    erp_path = tenant_dir / "erp.db"

    monkeypatch.setattr(cons, "is_consolidation_active", lambda *_a, **_k: True)
    monkeypatch.setattr(
        cons,
        "resolve_consolidated_domain",
        lambda name: {"erp.db": "business.db", "kanban.db": "ops.db"}.get(name, name),
    )

    mgr = tc.TenantContextManager(workspace_dir=str(tmp_path / "ws"))
    resolved = mgr.resolve_active_db("erp.db", "default")
    assert os.path.realpath(resolved) == os.path.realpath(erp_path), (
        f"erp.db darf nicht auf die konsolidierte Kopie umgeleitet werden: {resolved}"
    )
    status = mgr.get_isolation_status("default")
    assert status["databases"]["erp.db"]["mode"] == "isolated"


# --------------------------------------------------------------------------- #
# HIGH-02 — PocketBase blockiert die eigene Default-URL
# --------------------------------------------------------------------------- #

def test_f02_pocketbase_default_loopback_url_is_allowed(tmp_path, monkeypatch):
    import utils.safe_http as sh
    import backend.erp_manager as em

    monkeypatch.setattr(em, "TENANTS_BASE_DIR", str(tmp_path / "tenants"))
    monkeypatch.setenv("POCKETBASE_ENABLED", "true")

    seen: dict = {}

    def _fake_request(url, **kwargs):
        seen["url"] = url
        seen.update(kwargs)
        if kwargs.get("public_only"):
            # Originalverhalten reproduzieren: Loopback wird als Web-Egress abgelehnt.
            from utils.egress_guard import check_public_url_with_ip
            check_public_url_with_ip(url)
        return 200, {}, b'{"items": []}'

    monkeypatch.setattr(sh, "safe_http_request", _fake_request)

    erp = em.ERPManager()
    result = erp.sync_with_pocketbase("pb-default")
    assert result.get("status") == "ok", result
    assert seen.get("public_only") is False
    assert "127.0.0.1" in set(seen.get("allowed") or ()), seen


def test_f02_foreign_pocketbase_host_is_rejected():
    import backend.erp_manager as em

    assert em.pocketbase_allowed_hosts("http://127.0.0.1:8090") == {"127.0.0.1"}
    with pytest.raises(ValueError, match="PocketBase"):
        em.pocketbase_allowed_hosts("http://attacker.example:8090")


# --------------------------------------------------------------------------- #
# HIGH-03 — ein einziger tenant-bewusster Vault-Resolver
# --------------------------------------------------------------------------- #

def test_f03_all_vault_paths_share_one_tenant_scoped_resolver(tmp_path, monkeypatch):
    import backend.tenant_context as tc
    import backend.post_task_pipeline as ptp
    import archon.routers.vault as vault

    root = tmp_path / "vault"
    root.mkdir()
    monkeypatch.setenv("OBSIDIAN_VAULT_PATH", str(root))
    monkeypatch.setitem(
        sys.modules, "main", types.SimpleNamespace(OBSIDIAN_VAULT_DIR=str(root))
    )

    token = tc.set_request_tenant("tenant_a")
    try:
        core = Path(tc.resolve_vault_dir()).resolve()
        pipeline = Path(ptp.get_vault_dir()).resolve()
        api = Path(vault._get_vault_dir()).resolve()
        assert core == pipeline == api == (root / "tenant_a").resolve()

        artifact = api / "01_PROJEKTE" / "artefakt.md"
        artifact.parent.mkdir(parents=True, exist_ok=True)
        artifact.write_text("nur fuer A", encoding="utf-8")
    finally:
        tc.reset_request_tenant(token)

    token_b = tc.set_request_tenant("tenant_b")
    try:
        assert Path(ptp.get_vault_dir()).resolve() == (root / "tenant_b").resolve()
        assert not (Path(ptp.get_vault_dir()) / "01_PROJEKTE" / "artefakt.md").exists()
    finally:
        tc.reset_request_tenant(token_b)


# --------------------------------------------------------------------------- #
# HIGH-04 — projects_meta.json: Single-Owner-Lock + atomarer Write
# --------------------------------------------------------------------------- #

def test_f04_parallel_project_meta_updates_lose_nothing(tmp_path):
    import backend.operations_projects as op

    meta_file = tmp_path / "config" / "projects_meta.json"
    meta_file.parent.mkdir(parents=True, exist_ok=True)
    meta_file.write_text("{}", encoding="utf-8")

    errors: list = []

    def _worker(i: int):
        try:
            op.update_projects_meta(f"project-{i}", {"status": "planned"}, str(meta_file))
        except BaseException as exc:  # pragma: no cover - Fehler sichtbar machen
            errors.append(exc)

    threads = [threading.Thread(target=_worker, args=(i,)) for i in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert not errors, errors

    data = json.loads(meta_file.read_text(encoding="utf-8"))
    assert len(data) == 8
    assert all(data[f"project-{i}"]["status"] == "planned" for i in range(8))


def test_f04_corrupt_project_meta_fails_closed(tmp_path):
    import backend.operations_projects as op

    meta_file = tmp_path / "config" / "projects_meta.json"
    meta_file.parent.mkdir(parents=True, exist_ok=True)
    meta_file.write_text("{dies ist kein JSON", encoding="utf-8")
    with pytest.raises(RuntimeError, match="projects_meta"):
        op.load_projects_meta(str(meta_file))


# --------------------------------------------------------------------------- #
# MED-05 — GoBD-Trigger auf ERP-Kopien + direkter Dunning-UPDATE
# --------------------------------------------------------------------------- #

def _make_booked_doc(base: Path, monkeypatch):
    import backend.erp_manager as em

    monkeypatch.setattr(em, "TENANTS_BASE_DIR", str(base))
    erp = em.ERPManager()
    conn, cid = erp._get_conn("gobd-tenant")
    with conn:
        conn.execute(
            "INSERT OR IGNORE INTO crm_entities (id, display_name) VALUES (?, ?)",
            ("ent-f0", "Test GmbH"),
        )
        conn.execute(
            """INSERT INTO erp_documents
               (id, doc_type, doc_number, status, entity_id, recipient_snapshot_json,
                issue_date, amount_net, tax_amount, amount_gross, booked_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                "doc-f0", "invoice", "RE-2026-9001", "booked", "ent-f0", "{}",
                "2026-01-15", 100.0, 19.0, 119.0, "2026-01-15 10:00:00",
            ),
        )
    conn.close()
    return cid


def test_f05_direct_updated_at_update_on_booked_doc_aborts(tmp_path, monkeypatch):
    base = tmp_path / "tenants"
    _make_booked_doc(base, monkeypatch)
    path = base / "gobd-tenant" / "erp.db"
    with sqlite3.connect(str(path)) as conn:
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(
                "UPDATE erp_documents SET updated_at = '2026-06-01 00:00:00' WHERE id = 'doc-f0'"
            )


def test_f05_gobd_trigger_reapplied_to_all_physical_erp_copies(tmp_path, monkeypatch):
    import backend.erp_manager as em

    base = tmp_path / "tenants"
    cid = _make_booked_doc(base, monkeypatch)
    copy = base / cid / "business.db"
    _seed_db(
        copy,
        """CREATE TABLE IF NOT EXISTS erp_documents (
               id TEXT PRIMARY KEY, doc_number TEXT, status TEXT, booked_at TEXT,
               recipient_snapshot_json TEXT, amount_net REAL, tax_amount REAL,
               amount_gross REAL, entity_id TEXT, issue_date TEXT,
               updated_at TEXT, dunning_level INTEGER DEFAULT 0
           )""",
    )
    erp = em.ERPManager()
    erp.ensure_gobd_triggers_on_tenant_copies(cid)
    with sqlite3.connect(str(copy)) as conn:
        names = {
            r[0] for r in conn.execute(
                "SELECT name FROM sqlite_master WHERE type='trigger'"
            ).fetchall()
        }
    assert "erp_documents_gobd_no_tamper" in names


def test_f05_dunning_uses_erp_manager_goBD_checked_path():
    import backend.dunning_engine as de

    source = (Path(de.__file__)).read_text(encoding="utf-8")
    assert "UPDATE erp_documents SET updated_at" not in source
    assert "apply_dunning_status" in source


# --------------------------------------------------------------------------- #
# MED-06 — busy_timeout-Ratchet dokumentieren (ohne audit_log.py anzufassen)
# --------------------------------------------------------------------------- #

def test_f06_busy_timeout_ratchet_is_documented():
    import backend.db_paths as dp

    assert dp.BUSY_TIMEOUT_RATCHET_DEADLINE == "2026-12-31"
    assert any("audit_log.py" in note for note in dp.BUSY_TIMEOUT_RATCHET_NOTES)


# --------------------------------------------------------------------------- #
# MED-07 — leere Root-memory.db kein gültiges Litestream-Ziel
# --------------------------------------------------------------------------- #

def test_f07_empty_memory_db_rejected_as_litestream_target(tmp_path):
    import backend.db_paths as dp

    empty = tmp_path / "memory.db"
    empty.touch()
    with pytest.raises(RuntimeError, match="leer"):
        dp.validate_litestream_target(str(empty))

    good = tmp_path / "tenant_memory.db"
    _seed_db(good, "CREATE TABLE learnings (summary TEXT)")
    assert dp.validate_litestream_target(str(good))["table_count"] >= 1


# --------------------------------------------------------------------------- #
# MED-08 — vereinheitlichte Art.17-Schutzliste
# --------------------------------------------------------------------------- #

def test_f08_protected_art17_tables_exclude_learnings():
    import backend.tenant_db_registry as tdr

    protected = tdr.PROTECTED_ART17_TABLES
    assert "learnings" not in protected
    assert {"erp_documents", "erp_document_lines", "gdpr_audit_log", "audit_log", "receipts"} <= protected


def test_f08_v2_erase_anonymizes_learnings_and_keeps_documents(tmp_path, monkeypatch):
    import backend.db_paths as dp
    import backend.tenant_db_registry as tdr

    monkeypatch.setattr(tdr, "REGISTERED_V2_DBS", ["v2_art17.db"])
    monkeypatch.setattr(dp, "APP_DATA_DIR", str(tmp_path))
    db_path = tmp_path / "tenants" / "tenant_v2" / "v2_art17.db"
    _seed_db(
        db_path,
        "CREATE TABLE learnings (id INTEGER PRIMARY KEY, summary TEXT)",
        "INSERT INTO learnings (summary) VALUES (?)",
        (f"Notiz ueber {SUBJECT}",),
    )
    with sqlite3.connect(str(db_path)) as conn:
        conn.execute(
            """CREATE TABLE erp_documents (id TEXT PRIMARY KEY, recipient_snapshot_json TEXT)"""
        )
        conn.execute(
            "INSERT INTO erp_documents VALUES ('doc-1', ?)",
            (f"Rechnung {SUBJECT}",),
        )

    result = tdr.gdpr_erase_subject_data(SUBJECT, tenant_id="tenant_v2", base_dir=str(tmp_path))
    assert result.get("total_deleted_rows", 0) >= 1

    with sqlite3.connect(str(db_path)) as conn:
        summary = conn.execute("SELECT summary FROM learnings").fetchone()[0]
        doc = conn.execute("SELECT recipient_snapshot_json FROM erp_documents").fetchone()[0]
    assert SUBJECT not in summary
    assert SUBJECT in doc, "GoBD-Belege duerfen nicht anonymisiert werden"


# --------------------------------------------------------------------------- #
# BLOCKER B1 — Art.15/17 nur im aktiven Mandanten; Body-Tenant keine Steuerung
# --------------------------------------------------------------------------- #

def _seed_tenant_memory(root: Path, tenant: str) -> Path:
    path = root / "tenants" / tenant / "memory.db"
    _seed_db(
        path,
        "CREATE TABLE learnings (id INTEGER PRIMARY KEY, summary TEXT)",
        "INSERT INTO learnings (summary) VALUES (?)",
        (f"Notiz ueber {SUBJECT} in {tenant}",),
    )
    return path


def test_b1_art17_in_tenant_a_leaves_tenant_b_unchanged(tmp_path, monkeypatch):
    import backend.db_paths as dp
    import backend.gdpr_compliance_engine as gm

    root = tmp_path / "appdata"
    a = _seed_tenant_memory(root, "tenant_a")
    b = _seed_tenant_memory(root, "tenant_b")
    (root / "tenants" / "tenant_a").mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(dp, "APP_DATA_DIR", str(root))
    monkeypatch.setattr(gm, "_APP_DATA_DIR", str(root))

    engine = gm.GDPRComplianceEngine()
    engine.memory_db = str(tmp_path / "receipts.db")
    engine.kanban_db = str(tmp_path / "missing.db")
    engine.state_db = str(tmp_path / "missing.db")
    engine.obsidian_dir = str(tmp_path / "missing_obsidian")
    with open(engine.memory_db, "a"):
        pass
    engine._init_audit_table()

    result = engine.erase_subject_data(SUBJECT, tenant_id="tenant_a")
    assert "errors" not in result, result.get("errors")

    with sqlite3.connect(str(a)) as conn:
        a_values = [r[0] for r in conn.execute("SELECT summary FROM learnings")]
    with sqlite3.connect(str(b)) as conn:
        b_values = [r[0] for r in conn.execute("SELECT summary FROM learnings")]
    assert any(SUBJECT not in v for v in a_values)
    assert all(SUBJECT in v for v in b_values), "Art.17 in A darf B nicht verändern"


def test_b1_sysops_gdpr_endpoints_pass_active_tenant_from_context(monkeypatch):
    import backend.tenant_context as tc
    import backend.gdpr_compliance_engine as gm
    import archon.routers.operations_sysops as sysops

    seen: dict = {}
    monkeypatch.setattr(sysops, "require_admin_or_503", lambda _r: None)
    monkeypatch.setattr(
        gm.gdpr_engine,
        "erase_subject_data",
        lambda identifier, **kwargs: seen.update(kwargs, identifier=identifier) or {"receipt": {}},
    )
    monkeypatch.setattr(
        gm.gdpr_engine,
        "export_subject_data",
        lambda identifier, **kwargs: seen.update(kwargs, identifier=identifier) or {},
    )

    token = tc.set_request_tenant("tenant_a")
    try:
        sysops.api_gdpr_erase(
            MagicMock(), sysops.GdprEraseRequest(identifier=SUBJECT)
        )
        sysops.api_gdpr_export(
            MagicMock(), sysops.GdprExportRequest(identifier=SUBJECT)
        )
    finally:
        tc.reset_request_tenant(token)
    assert seen.get("tenant_id") == "tenant_a"
    assert seen.get("identifier") == SUBJECT


def test_b1_body_tenant_cannot_steer_v2_erase(monkeypatch):
    import backend.tenant_context as tc
    import archon.routers.v2_capabilities as v2
    import backend.tenant_db_registry as tdr

    monkeypatch.setattr(v2, "require_admin_or_503", lambda _r: None)
    seen: dict = {}
    monkeypatch.setattr(
        tdr,
        "gdpr_erase_subject_data",
        lambda **kwargs: seen.update(kwargs) or {},
    )

    token = tc.set_request_tenant("tenant_a")
    try:
        with pytest.raises(HTTPException) as exc:
            v2.GdprEraseRequest.model_validate({"subject": SUBJECT, "tenant_id": "tenant_b"})
        assert exc.value.status_code == 403

        req = v2.GdprEraseRequest(subject=SUBJECT)
        assert not hasattr(req, "tenant_id")
        v2.api_v2_gdpr_erase(MagicMock(), req)
    finally:
        tc.reset_request_tenant(token)
    assert seen.get("tenant_id") == "tenant_a"


def test_b1_service_request_without_tenant_fails_closed(monkeypatch):
    import backend.tenant_context as tc
    import archon.routers.v2_capabilities as v2

    monkeypatch.setattr(v2, "require_admin_or_503", lambda _r: None)
    token = tc.set_request_tenant(None)
    flag = tc.mark_request_tenant_context()
    try:
        with pytest.raises(HTTPException) as exc:
            v2.api_v2_gdpr_erase(MagicMock(), v2.GdprEraseRequest(subject=SUBJECT))
        assert exc.value.status_code == 403
    finally:
        tc.reset_request_tenant(token)
        tc._REQUEST_TENANT_SET.reset(flag)
