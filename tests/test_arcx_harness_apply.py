"""Auftrag aus dem Chat bis zur Uebernahme: Freigabe, Vorschau, Konflikt, Ruecknahme bei Schreibfehlern."""
from __future__ import annotations

import asyncio
import json
import os
import stat
import sys
from pathlib import Path
from typing import Any, Dict, List, Tuple

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import backend.arcx_chat_runs as chat_runs
import backend.arcx_harness as harness
import backend.arcx_harness_apply as apply_mod
from backend import role_budget_engine as budget

FAKE = '''#!{python}
import json, os, sys
if sys.argv[1:] == ["auth", "status"]:
    print(json.dumps({{"loggedIn": True, "authMethod": "claude.ai"}})); sys.exit(0)
sys.stdin.read()
open("a.txt", "w").write("neu\\n"); os.remove("weg.txt")
os.makedirs("unter"); open("unter/b.txt", "w").write("dazu\\n")
print(json.dumps({{"type": "result", "subtype": "success", "is_error": False, "result": "Erledigt.", "total_cost_usd": 0.1}}))
'''


@pytest.fixture()
def folder(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    if sys.platform == "win32":
        pytest.skip("Das nachgespielte Programm ist ein POSIX-Skript")
    target = tmp_path / "projekte" / "app"
    target.mkdir(parents=True)
    (target / "a.txt").write_text("alt\n", encoding="utf-8")
    (target / "weg.txt").write_text("weg\n", encoding="utf-8")
    program = tmp_path / "bin" / "claude"
    program.parent.mkdir()
    program.write_text(FAKE.format(python=sys.executable), encoding="utf-8")
    program.chmod(program.stat().st_mode | stat.S_IXUSR)
    monkeypatch.setenv("PATH", f"{program.parent}{os.pathsep}{os.environ['PATH']}")
    monkeypatch.setenv("CLAUDE_CONFIG_DIR", str(tmp_path / "claude"))
    monkeypatch.setenv("ARCHON_FILE_ROOTS", str(tmp_path / "projekte"))
    monkeypatch.setattr(harness, "_strict_privacy", lambda: False)
    monkeypatch.setattr("backend.daily_budget._budget_config", lambda: {"daily_budget": 50})
    monkeypatch.setattr(budget, "budget_bank", budget.BudgetBank(db_path=str(tmp_path / "budget.db")))
    monkeypatch.setattr("backend.arcx_runtime.WORKSPACE_DIR", tmp_path)
    monkeypatch.setattr("backend.arcx_loader.WORKSPACE_DIR", tmp_path)
    monkeypatch.setattr(apply_mod, "_audit", lambda *_a: None)
    return target


@pytest.fixture()
def result(folder: Path, tmp_path: Path) -> Path:
    """Ergebnisordner eines echten Laufs der Bausteinlaufzeit."""
    from backend.arcx_runtime import execute_aex_plugin

    res = asyncio.run(execute_aex_plugin(
        "claude-code", {"prompt": "x", "workspace_dir": str(folder)},
        {"id": "auftrag", "agent_id": "dev", "hitl_approved": True}))
    assert res["status"] == "ok", res
    return apply_mod.Path(res["patch_path"]).parent


def _block(**order: Any) -> str:
    return "Gern.\n```arcx_run\n" + json.dumps({"id": "claude-code", "workspace_dir": "app", "prompt": "Mach {{x}}", **order}) + "\n```"


def test_chat_order_waits_for_approval_then_runs_and_applies(folder: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from backend.workflow_dag_runner import get_workflow_run, resume_workflow_run, run_workflow_dag

    started: List[Tuple[Dict[str, Any], str]] = []
    monkeypatch.setattr("backend.workflow_templates._schedule_dag_execution", lambda dag, rid: started.append((dag, rid)))
    receipt = chat_runs.receipt_for(_block(max_cost_eur=99), "default")
    assert receipt and "wartet auf deine Freigabe" in receipt and "5.00 €" in receipt
    dag, run_id = started[0]

    first = asyncio.run(run_workflow_dag(dag, run_id=run_id))
    assert first["status"] == "paused", first
    assert (folder / "a.txt").read_text() == "alt\n" and not list(tmp_path.glob("agent_workspace/**/*.patch"))

    done = asyncio.run(resume_workflow_run(run_id, gate_approvals={"auftrag": True}))
    assert done["status"] == "completed", done
    stored = get_workflow_run(run_id)
    assert stored and stored["nodes"]["auftrag"]["output"]["patch_path"]
    where = apply_mod.result_dir_of(run_id, "auftrag")
    apply_mod.apply(where, apply_mod.preview(where)["token"], "michael")
    assert (folder / "a.txt").read_text() == "neu\n"


@pytest.mark.parametrize("order,text", [
    ({"id": "ffmpeg-transcode"}, "nicht eingeschaltet"), ({"prompt": " "}, "Auftrag"),
    ({"workspace_dir": "fehlt"}, "gibt es nicht"), ({"workspace_dir": "/etc"}, "Erlaubt sind"), ({"workspace_dir": ".."}, "Erlaubt sind"),
])
def test_bad_orders_start_nothing(folder: Path, monkeypatch: pytest.MonkeyPatch, order: Dict[str, Any], text: str) -> None:
    monkeypatch.setattr("backend.workflow_templates._schedule_dag_execution", lambda *_a: pytest.fail("gestartet"))
    receipt = chat_runs.receipt_for(_block(**order), "default")
    assert receipt and receipt.startswith("❌") and text in receipt
    assert "nur einen" in str(chat_runs.receipt_for(_block() + "\n" + _block(), "default"))
    assert chat_runs.receipt_for("nur Text", "default") is None


def test_prompt_only_offers_installed_programs(folder: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    assert "claude-code" in chat_runs.prompt_for() and str(folder) in chat_runs.prompt_for()
    monkeypatch.setattr(chat_runs.shutil, "which", lambda _n: None)
    assert chat_runs.prompt_for() == ""


def test_apply_writes_everything_once_and_keeps_a_backup(folder: Path, result: Path) -> None:
    (folder / "a.txt").chmod(0o755)
    shown = apply_mod.preview(result)
    assert {f["path"]: f["change"] for f in shown["files"]} == {"a.txt": "geändert", "unter/b.txt": "neu", "weg.txt": "gelöscht"}
    assert "+neu" in next(f["diff"] for f in shown["files"] if f["path"] == "a.txt")
    done = apply_mod.apply(result, shown["token"], "michael")
    assert (folder / "a.txt").read_text() == "neu\n" and (folder / "a.txt").stat().st_mode & 0o777 == 0o755
    assert (folder / "unter/b.txt").read_text() == "dazu\n" and not (folder / "weg.txt").exists()
    assert (apply_mod.Path(done["backup"]) / "weg.txt").read_text() == "weg\n"
    assert apply_mod.preview(result)["applied_at"]
    with pytest.raises(apply_mod.ApplyError, match="schon übernommen"):
        apply_mod.apply(result, shown["token"], "michael")


def test_changed_original_blocks_everything(folder: Path, result: Path) -> None:
    token = apply_mod.preview(result)["token"]
    (folder / "a.txt").write_text("von Hand\n")
    assert next(f for f in apply_mod.preview(result)["files"] if f["path"] == "a.txt")["conflict"]
    with pytest.raises(apply_mod.ApplyError, match="a.txt"):
        apply_mod.apply(result, token, "michael")
    assert (folder / "a.txt").read_text() == "von Hand\n" and (folder / "weg.txt").exists() and not (folder / "unter").exists()


def test_manipulated_result_is_refused(folder: Path, result: Path) -> None:
    token = apply_mod.preview(result)["token"]
    (result / "dateien" / "a.txt").write_text("untergeschoben\n")
    with pytest.raises(apply_mod.ApplyError, match="nach dem Lauf verändert"):
        apply_mod.apply(result, token, "michael")
    record = json.loads((result / harness.RECORD_NAME).read_text())
    for bad in ("../../raus.txt", "/etc/x", ".env", ".git/hooks/x"):
        record["files"][0]["path"] = bad
        (result / harness.RECORD_NAME).write_text(json.dumps(record))
        with pytest.raises(apply_mod.ApplyError, match="darf nicht"):
            apply_mod.preview(result)
        with pytest.raises(apply_mod.ApplyError, match="seit der Vorschau"):
            apply_mod.apply(result, token, "michael")


def test_symlinked_folder_is_refused(folder: Path, result: Path, tmp_path: Path) -> None:
    (tmp_path / "fremd").mkdir()
    (folder / "unter").symlink_to(tmp_path / "fremd")
    with pytest.raises(apply_mod.ApplyError, match="darf nicht"):
        apply_mod.preview(result)


def test_write_error_restores_the_old_state(folder: Path, result: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    token, real = apply_mod.preview(result)["token"], apply_mod._write

    def broken(target: Path, data: bytes) -> None:
        if target.name == "b.txt" and target.is_relative_to(folder):
            raise PermissionError("nein")
        real(target, data)

    monkeypatch.setattr(apply_mod, "_write", broken)
    with pytest.raises(apply_mod.ApplyError, match="nicht schreiben"):
        apply_mod.apply(result, token, "michael")
    assert (folder / "a.txt").read_text() == "alt\n" and (folder / "weg.txt").exists()
    assert not (result / "uebernommen.json").exists()


def test_routes_need_an_admin(monkeypatch: pytest.MonkeyPatch) -> None:
    from archon.routers import _rbac
    from archon.routers.arcx import router

    monkeypatch.setattr(_rbac, "_checker", None)
    app = FastAPI()
    app.include_router(router)
    client = TestClient(app)
    assert client.get("/api/arcx/runs/r/n/changes").status_code in (401, 403, 503)
    assert client.post("/api/arcx/runs/r/n/apply", json={"token": "0" * 64}).status_code in (401, 403, 503)
