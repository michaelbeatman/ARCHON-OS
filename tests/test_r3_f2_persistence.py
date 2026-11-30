"""R3/F2 — Negativtests für Persistenz, Vault und Backup (Domain 03).

Die fünf HIGH-Befunde R3-03-01 .. R3-03-05 müssen gegen den Working Tree
vor dem Fix rot sein. Es werden keine Gates gelockert und keine fremden
Assertions abgeschwächt.
"""
from __future__ import annotations

import json
import sqlite3
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import pytest


def _make_db(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(str(path))
    try:
        con.executescript(
            "CREATE TABLE probe(id INTEGER PRIMARY KEY, value TEXT);"
            "INSERT INTO probe(value) VALUES ('real-data');"
        )
        con.commit()
    finally:
        con.close()


# ---------------------------------------------------------------------------
# R3-03-01: Ziel nur vorhanden/leer/korrupt => Quelle NICHT archivieren
# ---------------------------------------------------------------------------
@pytest.mark.parametrize("target_bytes", [b"", b"this is not a sqlite database"])
def test_r3_03_01_unverified_target_blocks_archive(
    monkeypatch, tmp_path: Path, target_bytes: bytes, capsys
):
    import scripts.migrate_tenant_dbs as mig

    ws = tmp_path / "ws"
    data = ws / "data"
    tenant_dir = data / "tenants" / "default"
    tenant_dir.mkdir(parents=True)
    source = ws / "orphan.db"
    _make_db(source)
    (tenant_dir / "orphan.db").write_bytes(target_bytes)

    monkeypatch.setattr(mig, "WORKSPACE_DIR", str(ws))
    monkeypatch.setattr(mig, "DATA_DIR", str(data))
    monkeypatch.setattr(mig, "TENANTS_DIR", str(data / "tenants"))
    monkeypatch.setattr(mig, "DEFAULT_TENANT_DIR", str(tenant_dir))
    monkeypatch.setattr(sys, "argv", ["migrate_tenant_dbs.py", "--execute"])

    assert mig.main() == 0
    out = capsys.readouterr().out
    assert source.exists(), "Root-DB wurde trotz unverifizierter Zieldatei archiviert"
    assert "SKIP ARCHIVE" in out, "Abbruch wurde nicht als solcher ausgewiesen"
    assert not list(data.glob("_legacy_root_dbs_*/orphan.db"))


def test_r3_03_01_shared_db_copy_is_verified(monkeypatch, tmp_path: Path):
    import scripts.migrate_tenant_dbs as mig

    ws = tmp_path / "ws"
    data = ws / "data"
    tenant_dir = data / "tenants" / "default"
    tenant_dir.mkdir(parents=True)
    _make_db(data / "shared.db")

    calls: list[str] = []
    real_verified = mig._copy_db_verified

    def verified(src, dst):
        calls.append("verified")
        return real_verified(src, dst)

    monkeypatch.setattr(mig, "_copy_db_verified", verified)
    monkeypatch.setattr(
        mig, "_copy_db", lambda src, dst: calls.append("unverified") or False
    )
    monkeypatch.setattr(mig, "WORKSPACE_DIR", str(ws))
    monkeypatch.setattr(mig, "DATA_DIR", str(data))
    monkeypatch.setattr(mig, "TENANTS_DIR", str(data / "tenants"))
    monkeypatch.setattr(mig, "DEFAULT_TENANT_DIR", str(tenant_dir))
    monkeypatch.setattr(
        sys, "argv", ["migrate_tenant_dbs.py", "--execute", "--skip-root"]
    )

    mig.main()
    assert "verified" in calls, "Pfad 1 nutzt weiter die unverifizierte Kopie"


# ---------------------------------------------------------------------------
# R3-03-02: False-Rueckgabe der Backup-API => Exit 1, partial, kein Upload
# ---------------------------------------------------------------------------
def test_r3_03_02_failed_db_backup_is_partial_and_blocks_upload(
    monkeypatch, tmp_path: Path, capsys
):
    import scripts.backup_to_nas as nas

    src = tmp_path / "ops.db"
    _make_db(src)
    monkeypatch.setattr(
        nas, "runtime_db_targets", lambda: ([("ops.db", str(src))], 5.0)
    )

    def fake_backup(src_path, dest_path, timeout=5.0):
        Path(dest_path).write_bytes(b"partial")
        return False

    monkeypatch.setattr(nas, "backup_sqlite_db", fake_backup)
    monkeypatch.setattr(nas, "FILES_TO_COPY", [])
    monkeypatch.setattr(nas, "DIRS_TO_COPY", [])
    uploads: list[str] = []

    def fake_run(cmd, *args, **kwargs):
        if "copy" in cmd:
            uploads.append(" ".join(cmd))
        return type("Result", (), {"returncode": 0, "stderr": ""})()

    monkeypatch.setattr(nas.subprocess, "run", fake_run)

    assert nas.run_backup() is False, "Fehlgeschlagenes Backup meldet Erfolg"
    out = capsys.readouterr().out
    assert "partial" in out.lower(), "Teilerfolg wurde nicht ausgewiesen"
    assert uploads == [], "Upload trotz fehlgeschlagener Vollverifikation"


# ---------------------------------------------------------------------------
# R3-03-03: Vault-Frontmatter quoten + vault_write-Lock + atomarer Replace
# ---------------------------------------------------------------------------
def test_r3_03_03_frontmatter_is_quoted_and_vault_write_locked(
    monkeypatch, tmp_path: Path
):
    import backend.post_task_pipeline as pp
    import backend.process_lock as pl

    vault = tmp_path / "vault"
    monkeypatch.setattr(pp, "get_vault_dir", lambda: vault)
    monkeypatch.setattr(pp, "BASE_DIR", tmp_path)

    import backend.kanban_sidecar as sidecar

    monkeypatch.setattr(sidecar, "update_kanban_meta", lambda mutator: None)

    locks: list[str] = []

    class FakeLock:
        def release(self):
            return None

    def fake_lock(name, timeout=0.3):
        locks.append(str(name))
        return FakeLock()

    monkeypatch.setattr(pl, "try_acquire_loop_lock", fake_lock)

    evil_title = 'Titel "X": injected\ninjected_key: boom'
    result = pp.write_project_folder_artifact(
        {
            "id": "task-42",
            "title": evil_title,
            "agent_name": 'Agent "X"',
            "agent_id": "agent-42",
        }
    )

    for path in (Path(result["project_dir"]) / "PROJEKT.md", Path(result["final_doc_path"])):
        text = path.read_text(encoding="utf-8")
        frontmatter = text.split("---", 2)[1]
        keys = [line.split(":", 1)[0].strip() for line in frontmatter.strip().splitlines()]
        assert "injected_key" not in keys, "Frontmatter-Injektion möglich"
        for line in frontmatter.strip().splitlines():
            key, value = line.split(":", 1)
            assert value.strip().startswith('"'), f"{key} ist nicht gequotet"
        title_lines = [
            line for line in frontmatter.splitlines() if line.startswith("title: ")
        ]
        if title_lines:
            assert json.loads(title_lines[0][len("title: "):]) == evil_title
    assert "vault_write" in locks, "Vault-Schreiben ohne vault_write-Lock"


# ---------------------------------------------------------------------------
# R3-03-04: Mandanten-Resolver, gequotetes Frontmatter, harter Schreibfehler
# ---------------------------------------------------------------------------
@pytest.fixture
def bridge_factory(monkeypatch, tmp_path: Path):
    import local_memory_bridge as lm
    import archon.core.runtime as runtime
    import backend.tenant_context as tenant_context

    global_vault = tmp_path / "global_vault"
    global_vault.mkdir()
    tenant_vault = tmp_path / "tenant_vault"
    tenant_vault.mkdir()
    monkeypatch.setattr(
        runtime, "resolve_obsidian_vault_path", lambda: str(global_vault)
    )
    monkeypatch.setattr(
        tenant_context,
        "resolve_vault_dir",
        lambda tenant_id=None, root=None, create=True: str(tenant_vault),
    )

    def factory():
        return lm.LocalMemoryBridge(db_path=str(tmp_path / "agentic_memory.db"))

    return lm, factory, tenant_vault


def test_r3_03_04_bridge_uses_tenant_vault_resolver(bridge_factory):
    _lm, factory, tenant_vault = bridge_factory
    bridge = factory()
    assert Path(bridge.vault_path).resolve() == tenant_vault.resolve(), (
        "LocalMemoryBridge schreibt in den globalen Vault-Root"
    )


def test_r3_03_04_bridge_frontmatter_is_quoted(bridge_factory, monkeypatch):
    lm, factory, _tenant_vault = bridge_factory
    captured: dict[str, str] = {}
    monkeypatch.setattr(
        lm,
        "_atomic_write_text",
        lambda path, content: captured.__setitem__("content", content),
    )
    bridge = factory()
    evil_summary = 'Titel "X": injected\ninjected_key: boom'
    res = bridge.record_learning(
        "agent-r3f2", "ops", evil_summary, detailed_note="detail"
    )
    assert res.get("status") not in ("failed",), res
    frontmatter = captured["content"].split("---", 2)[1]
    keys = [line.split(":", 1)[0].strip() for line in frontmatter.strip().splitlines()]
    assert "injected_key" not in keys, "Bridge-Frontmatter injizierbar"
    title_lines = [
        line for line in frontmatter.splitlines() if line.startswith("title: ")
    ]
    assert title_lines
    assert json.loads(title_lines[0][len("title: "):]) == evil_summary[:80]


def test_r3_03_04_bridge_note_write_failure_is_hard(bridge_factory, monkeypatch):
    lm, factory, _tenant_vault = bridge_factory

    def broken_write(path, content):
        raise OSError("disk full")

    monkeypatch.setattr(lm, "_atomic_write_text", broken_write)
    bridge = factory()
    with pytest.raises(RuntimeError, match="Vault-Notiz"):
        bridge.record_learning("agent-r3f2", "ops", "summary", detailed_note="detail")


def test_r3_03_04_bridge_uses_vault_write_lock(bridge_factory, monkeypatch):
    lm, factory, _tenant_vault = bridge_factory
    import backend.process_lock as pl

    locks: list[str] = []

    class FakeLock:
        def release(self):
            return None

    monkeypatch.setattr(
        pl, "try_acquire_loop_lock", lambda name, timeout=0.3: locks.append(str(name)) or FakeLock()
    )
    bridge = factory()
    bridge.record_learning("agent-r3f2", "ops", "summary", detailed_note="detail")
    assert "vault_write" in locks, "Bridge-Schreiben ohne vault_write-Lock"


# ---------------------------------------------------------------------------
# R3-03-05: Dedup fail-closed + vollständige Pagination
# ---------------------------------------------------------------------------
@pytest.fixture
def sync_mod(monkeypatch, tmp_path: Path):
    import scripts.sync_inbox_to_pocketbase as sync

    inbox = tmp_path / "inbox"
    inbox.mkdir()
    (inbox / "video.mp4").write_bytes(b"data")
    monkeypatch.setenv("POCKETBASE_ENABLED", "true")
    monkeypatch.setattr(sync, "INBOX_DIR", str(inbox))
    monkeypatch.setattr(sync, "PB_URL", "http://pb.test")
    return sync


@pytest.mark.parametrize(
    "response",
    [
        {
            "status_code": 500,
            "data": None,
            "raw": "boom",
            "error": "HTTP 500",
            "error_code": "HTTP_ERROR",
            "trace_id": "",
            "span_id": "",
        },
        {
            "status_code": 200,
            "data": {"totalPages": 1},
            "raw": "{}",
            "error": "",
            "error_code": "",
            "trace_id": "",
            "span_id": "",
        },
    ],
)
def test_r3_03_05_dedup_failure_aborts_sync(monkeypatch, sync_mod, response):
    uploads: list[str] = []
    monkeypatch.setattr(sync_mod, "pb_request", lambda url, **kw: dict(response))
    monkeypatch.setattr(
        sync_mod, "upload_file", lambda path: uploads.append(path) or True
    )

    with pytest.raises(RuntimeError):
        sync_mod.main()
    assert uploads == [], "Inbox trotz unlesbarer Dedup-Liste erneut hochgeladen"


def test_r3_03_05_all_pages_are_paginated(monkeypatch, sync_mod):
    pages = {
        1: [{"original_filename": "a.mp4"}, {"file": "b.mp4"}],
        2: [{"original_filename": "c.mp4"}],
    }

    def fake_request(url, **kwargs):
        query = parse_qs(urlsplit(url).query)
        page = int(query.get("page", ["1"])[0])
        return {
            "status_code": 200,
            "data": {"items": pages[page], "totalPages": 2, "page": page},
            "raw": "{}",
            "error": "",
            "error_code": "",
            "trace_id": "",
            "span_id": "",
        }

    monkeypatch.setattr(sync_mod, "pb_request", fake_request)
    existing = sync_mod.get_existing_filenames()
    assert {"a.mp4", "b.mp4", "c.mp4"} <= existing, "nur die erste Seite wurde gelesen"
