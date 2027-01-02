"""Freigabe eines Auftrags aus dem Chat: alle Angaben sichtbar, vor dem Start änderbar, Lauf in der Liste."""
from __future__ import annotations

import asyncio
import datetime
import json
import sqlite3
import time
from pathlib import Path
from typing import Any, Dict

import pytest
from fastapi.testclient import TestClient

from backend import arcx_chat_runs as chat_runs
from backend import arcx_harness as harness
from backend import arcx_harness_apply as apply_mod
from backend import for_you, needs_me_panel
from tests.test_arcx_harness_apply import folder as folder
from tests.test_pilot_fuer_dich import HEAD, _items
from tests.test_pilot_fuer_dich import env as env
from tests.test_pilot_p2b_decision_flow_e2e import _wait_for_gate, _wait_for_status


def _start(env: Dict[str, Any], prompt: str, where: str = "app") -> str:
    chat_runs.start({"id": "claude-code", "workspace_dir": where, "prompt": prompt, "max_cost_eur": 0.5}, "default")
    for _ in range(100):
        if runs := env["dres"].list_workflow_runs(db_path=env["wf_db"]):
            _wait_for_gate(env["dres"], runs[0]["run_id"], "auftrag", env["wf_db"])
            return str(runs[0]["run_id"])
        time.sleep(0.05)
    raise AssertionError("Der Lauf fehlt in der Liste")


def _card(env: Dict[str, Any], task_id: str, wanted: str) -> str:
    """Ergebnistext der Freigabekarte, sobald sie den erwarteten Stand hat."""
    row: Any = None
    for _ in range(200):
        with sqlite3.connect(env["kanban_db"]) as conn:
            row = conn.execute("SELECT status, result FROM tasks WHERE id = ?", (task_id,)).fetchone()
        if row[0] == wanted and row[1]:
            return str(row[1])
        time.sleep(0.05)
    raise AssertionError(row)


def test_order_is_shown_changed_and_started_with_the_new_limits(folder: Any, env: Dict[str, Any]) -> None:
    prompt = "Räum auf.\n" + "Genau so. " * 40
    with TestClient(env["app"]) as client:
        run_id = _start(env, prompt)
        (item,) = _items(client)
        assert item["topic"] == "Claude Code: app" and item["steps_total"] == 0
        url = f"/api/needs-me/for-you/{item['id']}"
        gate = client.get(url).json()
        facts = {f["label"]: f["value"] for f in gate["gate_context"]["facts"]}
        assert facts == {"Programm": "Claude Code", "Ordner": str(folder), "Auftrag": prompt.strip(),
                         "Kostengrenze": "0,50 EUR", "Zeitlimit": "10 Minuten"}

        order = {"prompt": "Nur a.txt ändern", "model": "opus", "max_cost_eur": 1.25, "minutes": 5}
        for bad in ({"max_cost_eur": 99}, {"minutes": 16}, {"minutes": 0}, {"prompt": "  "}):
            assert client.put(f"{url}/order", json={**order, **bad}).status_code == 409, bad
        assert client.put(f"{url}/order", json={**order, "model": "a b; c"}).status_code == 422
        assert client.get(url).json()["item"]["content_hash"] == item["content_hash"]

        saved = client.put(f"{url}/order", json=order)
        assert saved.status_code == 200, saved.text
        changed = {f["label"]: f["value"] for f in saved.json()["gate_context"]["facts"]}
        assert changed["Auftrag"] == "Nur a.txt ändern" and changed["Kostengrenze"] == "1,25 EUR"
        assert changed["Zeitlimit"] == "5 Minuten" and changed["Modell"] == "opus"

        def decide(content_hash: str) -> int:
            body = {"task_id": item["id"], "decision": "approve", "content_hash": content_hash}
            return client.post("/api/decisions/decide", json=body, headers=HEAD).status_code

        # Wer noch den alten Stand vor sich hat, kann den neuen nicht versehentlich freigeben.
        assert decide(item["content_hash"]) == 409
        assert decide(saved.json()["item"]["content_hash"]) == 200
        run = _wait_for_status(env["dres"], run_id, {"completed", "failed"}, env["wf_db"], timeout=20.0)
        assert run["nodes"]["auftrag"]["output"].get("patch_path"), run["nodes"]
        assert "Erledigt." in _card(env, item["id"], "done")
        node = run["dag"]["nodes"][0]
        assert (node["timeout_sec"], node["max_budget_eur"], run["dag"]["max_budget_eur"]) == (300, 1.25, 1.25)
        assert client.put(f"{url}/order", json=order).status_code == 409
        assert [r["run_id"] for r in env["dres"].list_workflow_runs(db_path=env["wf_db"])] == [run_id]


def test_failed_order_is_not_shown_as_done(folder: Any, env: Dict[str, Any], monkeypatch: pytest.MonkeyPatch) -> None:
    def too_big(*_a: Any) -> None:
        raise harness.HarnessError("WORKSPACE_TOO_LARGE", "Der Ordner ist zu groß.")

    monkeypatch.setattr(harness, "copy_workspace", too_big)
    with TestClient(env["app"]) as client:
        run_id = _start(env, "x")
        (item,) = _items(client)
        body = {"task_id": item["id"], "decision": "approve", "content_hash": item["content_hash"]}
        assert client.post("/api/decisions/decide", json=body, headers=HEAD).status_code == 200
        _wait_for_status(env["dres"], run_id, {"failed"}, env["wf_db"], timeout=20.0)
        text = _card(env, item["id"], "blocked")
        assert text.startswith("Fehlgeschlagen: ") and "Der Ordner ist zu groß." in text


def test_handoffs_between_agents_are_no_questions(tmp_path: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    org = tmp_path / "org.json"
    org.write_text(json.dumps({"nodes": [{"id": "clara_stern"}]}), encoding="utf-8")
    monkeypatch.setattr("backend.agent_aliases._ORG_HIERARCHY_PATH", str(org))
    base = {"task_id": "t1", "from_agent": "uwe", "acceptance_criteria": "Kriterium", "status": "pending_acceptance", "created_at": ""}
    monkeypatch.setattr(needs_me_panel, "_read_only_rows", lambda *_a: [
        {**base, "id": "h1", "to_agent": "Clara_Stern", "deliverables_json": "{}"},
        {**base, "id": "h2", "to_agent": "michael", "deliverables_json": json.dumps({"question": "Blau oder Rot?"})},
        {**base, "id": "h3", "to_agent": "michael", "deliverables_json": "kaputt"},
    ])
    rows = needs_me_panel.default_question_provider()
    assert [(r["id"], r["title"]) for r in rows] == [("h2", "Blau oder Rot?"), ("h3", "Kriterium")]
    assert rows[0]["detail"] == "Blau oder Rot?"


def test_unreadable_files_are_reported_and_never_deleted(folder: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    from backend.arcx_runtime import execute_aex_plugin

    (folder / "vault").mkdir()
    (folder / "vault" / "geheim.md").write_text("nur root", encoding="utf-8")
    real = Path.read_bytes

    def guarded(self: Path) -> bytes:
        if self.name == "geheim.md":
            raise PermissionError(13, "Permission denied", str(self))
        return real(self)

    # Der Test laeuft auch als root, der alles lesen darf. Deshalb wird die Sperre nachgestellt.
    monkeypatch.setattr(Path, "read_bytes", guarded)
    res = asyncio.run(execute_aex_plugin(
        "claude-code", {"prompt": "x", "workspace_dir": str(folder)}, {"id": "auftrag", "agent_id": "dev", "hitl_approved": True}))
    assert res["status"] == "ok", res
    assert res["unreadable_files"] == ["vault/geheim.md"] and "- vault/geheim.md" in res["content"]
    assert "vault/geheim.md" not in {f["path"] for f in res["changed_files"]}
    where = Path(res["patch_path"]).parent
    apply_mod.apply(where, apply_mod.preview(where)["token"], "michael")
    assert (folder / "vault" / "geheim.md").exists()


def test_copy_stops_before_the_disk_is_full(folder: Any, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    usage = harness.shutil.disk_usage(tmp_path)
    monkeypatch.setattr(harness.shutil, "disk_usage", lambda _p: usage._replace(free=harness._SPARE_BYTES + 3))
    with pytest.raises(harness.HarnessError, match="zu groß"):
        harness.copy_workspace(folder, tmp_path / "kopie")


def test_missing_folder_is_created_only_after_approval(folder: Any, env: Dict[str, Any]) -> None:
    target = folder.parent / "neu"
    with TestClient(env["app"]) as client:
        run_id = _start(env, "x", str(target))
        (item,) = _items(client)
        facts = client.get(f"/api/needs-me/for-you/{item['id']}").json()["gate_context"]["facts"]
        assert {"label": "Ordner", "value": f"{target} (wird nach deiner Freigabe neu angelegt)"} in facts
        assert not target.exists()
        body = {"task_id": item["id"], "decision": "approve", "content_hash": item["content_hash"]}
        assert client.post("/api/decisions/decide", json=body, headers=HEAD).status_code == 200
        _wait_for_status(env["dres"], run_id, {"completed", "failed"}, env["wf_db"], timeout=20.0)
        assert target.is_dir()


@pytest.mark.parametrize("bad", ["../../draussen", "fehlt/neu", ".ssh", "..", "a.txt/neu"])
def test_new_folders_stay_inside_the_allowed_area(folder: Any, bad: str) -> None:
    with pytest.raises(harness.HarnessError):
        chat_runs.build_dag({"id": "claude-code", "workspace_dir": f"{folder}/{bad}" if bad != ".." else "..", "prompt": "x"}, "default")


def test_server_times_carry_their_zone() -> None:
    shown = for_you.with_zone("2027-01-01T15:56:00")
    assert datetime.datetime.fromisoformat(shown).utcoffset() is not None
    assert for_you.with_zone(shown) == shown
    assert for_you.with_zone(1798819200) == 1798819200 and for_you.with_zone("x") == "x"


@pytest.mark.parametrize("title,topic", [
    ("Workflow-Freigabe: Plan freigeben: Mandeln (wf-1)", "Mandeln"),
    ("Workflow-Freigabe: Claude Code: app (wfrun-chat-9a)", "app"),
])
def test_run_ids_stay_out_of_titles(title: str, topic: str) -> None:
    assert for_you._topic_from_title(title) == topic


def test_approval_lists_carry_a_time_zone() -> None:
    from archon.routers.operations_approvals import _enrich_approval_items

    (row,) = _enrich_approval_items([{"id": "kanban:t", "content_hash": "x", "created_at": "2027-01-01T16:10:01.439577"}])
    assert datetime.datetime.fromisoformat(row["created_at"]).tzinfo is not None


def test_finished_order_waits_under_approvals_until_applied_or_dismissed(folder: Any, env: Dict[str, Any]) -> None:
    with TestClient(env["app"]) as client:
        run_id = _start(env, "Räum auf")
        (gate,) = _items(client)
        body = {"task_id": gate["id"], "decision": "approve", "content_hash": gate["content_hash"]}
        assert client.post("/api/decisions/decide", json=body, headers=HEAD).status_code == 200
        _wait_for_status(env["dres"], run_id, {"completed"}, env["wf_db"], timeout=20.0)
        _card(env, gate["id"], "done")

        (item,) = _items(client)
        assert (item["source"], item["run_id"], item["node_id"]) == ("changes", run_id, "auftrag")
        assert client.post(f"/api/needs-me/for-you/{item['id']}/dismiss", headers=HEAD).status_code == 200
        assert _items(client) == []
        result = apply_mod.result_dir_of(run_id, "auftrag")
        assert apply_mod.preview(result)["files"] and not apply_mod.preview(result)["applied_at"]


def test_failed_order_can_be_cleared_and_vanishes_after_a_successful_retry(folder: Any, env: Dict[str, Any], monkeypatch: pytest.MonkeyPatch) -> None:
    real = harness.copy_workspace

    def too_big(*_a: Any) -> None:
        raise harness.HarnessError("WORKSPACE_TOO_LARGE", "Der Ordner ist zu groß.")

    def run(client: TestClient, wanted: str) -> str:
        chat_runs.start({"id": "claude-code", "workspace_dir": "app", "prompt": "x", "max_cost_eur": 0.5}, "default")
        for _ in range(100):
            if gates := [i for i in _items(client) if i["source"] == "workflow"]:
                break
            time.sleep(0.05)
        gate = gates[0]
        body = {"task_id": gate["id"], "decision": "approve", "content_hash": gate["content_hash"]}
        assert client.post("/api/decisions/decide", json=body, headers=HEAD).status_code == 200
        _card(env, gate["id"], wanted)
        return str(gate["id"])

    def hanging(client: TestClient) -> list[str]:
        rows = client.get("/api/needs-me/for-you", headers=HEAD).json()["attention"]
        return [row["task_id"] for row in rows if row["dismissable"]]

    with sqlite3.connect(env["kanban_db"]) as conn:
        conn.execute("CREATE TABLE IF NOT EXISTS mc_task_meta (task_id TEXT PRIMARY KEY, meta_json TEXT)")
    real_path = needs_me_panel._db_path
    monkeypatch.setattr(needs_me_panel, "_db_path", lambda name: str(env["kanban_db"]) if name == "kanban.db" else real_path(name))
    with TestClient(env["app"]) as client:
        monkeypatch.setattr(harness, "copy_workspace", too_big)
        failed = run(client, "blocked")
        assert hanging(client) == [failed]
        detail = client.get(f"/api/operations/kanban/tasks/{failed}", headers=HEAD).json()
        assert "failed" in [e["kind"] for e in detail["events"]]
        retried = client.post(f"/api/needs-me/for-you/{failed}/retry", headers=HEAD)
        assert retried.status_code == 200 and hanging(client) == []
        assert client.post(f"/api/needs-me/for-you/{failed}/retry", headers=HEAD).status_code == 409
        with sqlite3.connect(env["kanban_db"]) as conn:
            conn.execute("UPDATE tasks SET status = 'blocked' WHERE id = ?", (failed,))
        monkeypatch.setattr(harness, "copy_workspace", real)
        run(client, "done")
        assert hanging(client) == []
        assert client.post(f"/api/needs-me/for-you/{failed}/dismiss", headers=HEAD).status_code == 200
        assert client.post(f"/api/needs-me/for-you/{failed}/dismiss", headers=HEAD).status_code == 409
