"""Listen oeffnen Datenbank und Dateien einmal statt je Eintrag."""

from __future__ import annotations

import json
import os
import threading
from pathlib import Path
from typing import Any, Dict, List

import pytest

from backend import arcx_loader, role_budget_engine, vault_project_index, workflow_node_plugins


def _manifest(name: str, **extra: Any) -> Dict[str, Any]:
    return {
        "id": name, "name": name, "version": "1.0.0", "expose_as": ["workflow_node"],
        "adapter": {"type": "http", "endpoint": "https://example.com"}, **extra,
    }


def _write(root: Path, name: str, **extra: Any) -> Path:
    target = root / name / "aex.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(_manifest(name, **extra)), encoding="utf-8")
    return target


def test_budgetliste_nutzt_eine_verbindung(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    db = str(tmp_path / "budget.db")
    role_budget_engine.init_budget_tables(db)
    role_budget_engine.set_role_budget_policy("rolle-3", daily_token_budget=4321, db_path=db)
    profiles = [{"id": f"rolle-{i}", "name": f"Rolle {i}"} for i in range(12)]
    single = {p["id"]: role_budget_engine.get_role_usage_today(p["id"], db_path=db) for p in profiles}

    opened: List[Any] = []
    real = role_budget_engine._get_conn

    def counting(path: Any = None) -> Any:
        opened.append(path)
        return real(path)

    monkeypatch.setattr(role_budget_engine, "_get_conn", counting)
    result = role_budget_engine.list_all_role_budgets(profiles, db_path=db)

    assert len(opened) == 1
    assert result["total_roles"] == 12
    for item in result["roles"]:
        expected = single[item["agent_id"]]
        assert {k: item[k] for k in expected if k in item} == {k: v for k, v in expected.items() if k in item}
    assert next(i for i in result["roles"] if i["agent_id"] == "rolle-3")["daily_token_budget"] == 4321


def test_manifest_wird_nur_bei_aenderung_neu_geprueft(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    target = _write(tmp_path, "alpha")
    _write(tmp_path, "beta")
    first = arcx_loader.discover_aex_manifests(tmp_path)
    assert [e["valid"] for e in first] == [True, True], first

    reads: List[str] = []
    real = Path.read_text

    def counting(self: Path, *args: Any, **kwargs: Any) -> str:
        if self.name == "aex.json":
            reads.append(str(self))
        return real(self, *args, **kwargs)

    monkeypatch.setattr(Path, "read_text", counting)
    assert arcx_loader.discover_aex_manifests(tmp_path) == first
    assert reads == []

    # Ein Aufrufer darf den gemerkten Stand nicht veraendern koennen.
    arcx_loader.discover_aex_manifests(tmp_path)[0]["manifest"]["settings"]["fremd"] = True
    assert "fremd" not in arcx_loader.discover_aex_manifests(tmp_path)[0]["manifest"]["settings"]

    before = target.stat()
    _write(tmp_path, "alpha", enabled=False)
    os.utime(target, ns=(before.st_atime_ns, before.st_mtime_ns))  # zurueckgedrehte Zeit taeuscht nicht
    changed = arcx_loader.discover_aex_manifests(tmp_path)
    assert changed[0]["manifest"]["enabled"] is False
    assert changed[0]["sha256"] != first[0]["sha256"]

    target.write_text("{kaputt", encoding="utf-8")
    assert arcx_loader.discover_aex_manifests(tmp_path)[0]["valid"] is False


def test_zugangsdaten_status_bleibt_frisch(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    keys = tmp_path / "keys.env"
    monkeypatch.setattr(arcx_loader, "KEY_FILE_PATH", keys)
    monkeypatch.delenv("FLOTT_API_KEY", raising=False)
    root = tmp_path / "arcx"
    _write(root, "alpha", credentials=[{"env_key": "FLOTT_API_KEY"}])
    assert arcx_loader.discover_aex_manifests(root)[0]["credential_status"][0]["configured"] is False
    keys.write_text("FLOTT_API_KEY=x\n", encoding="utf-8")
    assert arcx_loader.discover_aex_manifests(root)[0]["credential_status"][0]["configured"] is True


def test_bausteinliste_liest_erweiterungen_einmal(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: List[int] = []
    real = arcx_loader.discover_aex_manifests

    def counting(root_dir: Any = None) -> List[Dict[str, Any]]:
        calls.append(1)
        return real(root_dir)

    monkeypatch.setattr(arcx_loader, "discover_aex_manifests", counting)
    assert workflow_node_plugins.list_workflow_node_plugins()
    assert len(calls) == 1


def test_projektordner_index_merkt_dateien_und_sieht_neue_projekte(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def project(name: str, file: str) -> None:
        folder = tmp_path / "01_PROJEKTE" / name / "03_Endprodukte"
        folder.mkdir(parents=True)
        (folder / file).write_text("x", encoding="utf-8")

    assert vault_project_index.project_dir_names(tmp_path) == []
    project("alpha", "t-1.md")
    names = vault_project_index.project_dir_names(tmp_path)
    assert vault_project_index.artifact_names(tmp_path, names) == {"alpha": ["t-1.md"]}

    listed: List[Path] = []
    real = vault_project_index._file_names

    def counting(folder: Path) -> List[str]:
        listed.append(folder)
        return real(folder)

    monkeypatch.setattr(vault_project_index, "_file_names", counting)
    vault_project_index.artifact_names(tmp_path, names)
    assert listed == []

    # Abgelaufen: alter Stand sofort, der neue folgt aus dem Hintergrund.
    (tmp_path / "01_PROJEKTE" / "alpha" / "03_Endprodukte" / "t-3.md").write_text("x", encoding="utf-8")
    monkeypatch.setattr(vault_project_index, "_TTL_S", 0.0)
    assert vault_project_index.artifact_names(tmp_path, names) == {"alpha": ["t-1.md"]}
    for thread in threading.enumerate():
        if thread.name == "vault-index":
            thread.join(5)
    monkeypatch.setattr(vault_project_index, "_TTL_S", 30.0)
    assert sorted(vault_project_index.artifact_names(tmp_path, names)["alpha"]) == ["t-1.md", "t-3.md"]

    project("beta", "t-2.md")
    names = vault_project_index.project_dir_names(tmp_path)
    assert vault_project_index.artifact_names(tmp_path, names)["beta"] == ["t-2.md"]


def test_sammelaktion_schreibt_die_kopie_in_einem_zug(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from backend import operations_api, operations_enrichment
    from local_memory_bridge import LocalMemoryBridge

    bridge = LocalMemoryBridge(db_path=str(tmp_path / "memory.db"))
    monkeypatch.setattr("local_memory_bridge.memory_bridge", bridge)
    meta_reads: List[int] = []

    def meta() -> Dict[str, Any]:
        meta_reads.append(1)
        return {"tasks": {"t-1": {"obsidian": "01_PROJEKTE/alpha"}}}

    monkeypatch.setattr(operations_api, "_load_kanban_meta", meta)
    opened: List[int] = []
    real = bridge._get_conn

    def counting() -> Any:
        opened.append(1)
        return real()

    monkeypatch.setattr(bridge, "_get_conn", counting)
    operations_enrichment._sync_many_to_memory_bridge(
        [(f"t-{i}", f"Aufgabe {i}", None, "done", None) for i in range(30)]
    )
    assert (len(opened), len(meta_reads)) == (1, 1)
    with real() as conn:
        rows = {r["id"]: dict(r) for r in conn.execute("SELECT * FROM tasks")}
    assert len(rows) == 30
    assert rows["t-1"]["obsidian_note"] == "01_PROJEKTE/alpha"
    assert rows["t-2"]["role"] == "unassigned"
    assert rows["t-2"]["finished_at"]
