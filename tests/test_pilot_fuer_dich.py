"""Ansicht „Für dich": eine Aufgabe je Haltepunkt, Aufnahme je Szene, Ablage der Clips."""
from __future__ import annotations

import json
import sqlite3
import time

import pytest
from fastapi.testclient import TestClient

from backend import for_you
from tests.test_pilot_p2b_decision_flow_e2e import _build_isolated_env, _wait_for_gate

HEAD = {"X-Test-User": "admin"}
MP4 = b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 64
SCRIPT = {
    "titel": "Gebrannte Mandeln",
    "dauer_sekunden": 35,
    "einstiege": ["Drei Zutaten reichen.", "Der Duft ist ein Trick.", "Warum knackt das so?"],
    "szenen": [
        {"zeit": "0-3s", "sprechtext": "Drei Zutaten reichen. Mehr nicht.", "untertitel": "Nur 3", "flow_prompt": "Almonds"},
        {"zeit": "3-9s", "sprechtext": "Zucker in die Pfanne.", "untertitel": "Zucker", "flow_prompt": "Sugar melting"},
    ],
}


@pytest.fixture()
def env(tmp_path, monkeypatch):
    from archon.routers import needs_me
    from backend import voiceover_render, voiceover_studio

    data = _build_isolated_env(tmp_path, monkeypatch)
    monkeypatch.setattr(voiceover_studio, "VOICEOVER_SESSIONS_DIR", tmp_path / "sessions")
    monkeypatch.setattr(voiceover_render, "SHORTS_INBOX_DIR", tmp_path / "shorts")
    monkeypatch.setitem(needs_me._DEPS, "get_current_user", lambda req: {"role": "admin", "username": "michael"})
    app = data["app"]
    app.include_router(needs_me.router, prefix="/api/needs-me")
    for dep in needs_me.router.dependencies:
        app.dependency_overrides[dep.dependency] = lambda: None
    return {**data, "tmp": tmp_path}


def _items(client):
    res = client.get("/api/needs-me/for-you")
    assert res.status_code == 200, res.text
    return res.json()["items"]


def _approve(client, task_id):
    # Genau der Pruefwert, den die Anzeige geliefert hat.
    listed = next(i["content_hash"] for i in _items(client) if i["id"] == task_id)
    res = client.post(
        "/api/decisions/decide",
        json={"task_id": task_id, "decision": "approve", "content_hash": listed},
        headers=HEAD,
    )
    assert res.status_code == 200, res.text


def _set_script(wf_db, run_id):
    with sqlite3.connect(wf_db) as conn:
        conn.execute(
            "UPDATE workflow_node_states SET output_json = ? WHERE run_id = ? AND node_id = 'kv_script'",
            (json.dumps({"content": json.dumps(SCRIPT)}), run_id),
        )


def test_one_item_per_gate_and_material_workspace(env):
    with TestClient(env["app"]) as client:
        run_id = env["wt_mod"].launch_workflow_run(
            "kurzvideo_pilot", inputs={"topic": "Gebrannte Mandeln", "audience": "Alle"}, execute=True
        )["run_id"]

        # Haltepunkt 1: genau eine Aufgabe, obwohl Schritt- und Freigabekarte existieren
        _wait_for_gate(env["dres"], run_id, "kv_plan_gate", env["wf_db"])
        (item,) = _items(client)
        assert (item["actions"], item["step"], item["steps_total"]) == (["freigeben"], 1, 4)
        assert item["topic"] == "Gebrannte Mandeln"
        _approve(client, item["id"])

        # Haltepunkt 2: Einstieg waehlen, dadurch entsteht ein Take je Szene
        _wait_for_gate(env["dres"], run_id, "kv_script_gate", env["wf_db"])
        _set_script(env["wf_db"], run_id)
        (item,) = _items(client)
        assert item["actions"] == ["entscheiden"] and item["parts"] == []
        res = client.post(f"/api/needs-me/for-you/{item['id']}/session", json={"hook_index": 1})
        assert res.status_code == 200, res.text
        _approve(client, item["id"])

        # Haltepunkt 3: Stimme und Clips, beides noch offen
        _wait_for_gate(env["dres"], run_id, "kv_material_gate", env["wf_db"])
        (item,) = _items(client)
        assert item["actions"] == ["clips", "aufnehmen"] and item["ready"] is False
        assert [(p["action"], p["done"], p["total"]) for p in item["parts"]] == [("clips", 0, 2), ("aufnehmen", 0, 2)]
        base = f"/api/needs-me/for-you/{item['id']}"
        gate = client.get(base).json()
        assert [s["text"] for s in gate["scenes"]] == ["Der Duft ist ein Trick. Mehr nicht.", "Zucker in die Pfanne."]

        def upload(scene, name, body):
            return client.post(f"{base}/clips/{scene}", files={"file": (name, body)})

        assert upload(1, "a.mp4", MP4).status_code == 200
        assert upload(2, "b.exe", MP4).status_code == 400
        assert upload(2, "b.mp4", b"kein video, nur text").status_code == 400
        assert upload(3, "c.mp4", MP4).status_code == 400
        assert upload(1, "neu.mov", MP4).status_code == 200  # ersetzt den ersten Clip
        folder = next((env["tmp"] / "shorts").glob("*/clips"))
        assert [p.name for p in folder.iterdir()] == ["szene_01.mov"]
        assert client.get(f"{base}/clips/szene_01.mov").content == MP4
        assert client.get(f"{base}/clips/session.json").status_code == 400

        # Aufnahmen und zweiter Clip vorhanden: fertig
        meta = env["tmp"] / "sessions" / run_id / "session.json"
        session = json.loads(meta.read_text(encoding="utf-8"))
        for take in session["takes"]:
            take["audio_file"] = "x.wav"
        meta.write_text(json.dumps(session), encoding="utf-8")
        assert upload(2, "b.mp4", MP4).status_code == 200
        (item,) = _items(client)
        assert item["ready"] is True
        # Ein anderer Einstieg darf fertige Aufnahmen nicht mehr verwerfen
        assert client.post(f"{base}/session", json={"hook_index": 2}).status_code == 200
        assert json.loads(meta.read_text(encoding="utf-8"))["takes"][0]["audio_file"] == "x.wav"
        _approve(client, item["id"])

        _wait_for_gate(env["dres"], run_id, "kv_final_gate", env["wf_db"])
        (item,) = _items(client)
        assert item["actions"] == ["abnehmen"] and item["step"] == 4
        old = item["id"]
        _approve(client, old)
        assert _items(client) == []
        assert client.get(f"/api/needs-me/for-you/{old}").status_code == 409


def test_change_request_brings_a_new_card_instead_of_ending_the_run(env):
    with TestClient(env["app"]) as client:
        run_id = env["wt_mod"].launch_workflow_run(
            "kurzvideo_pilot", inputs={"topic": "Tee", "audience": "Alle"}, execute=True
        )["run_id"]
        _wait_for_gate(env["dres"], run_id, "kv_plan_gate", env["wf_db"])
        (item,) = _items(client)
        assert client.get(f"/api/needs-me/for-you/{item['id']}").json()["can_change"] is True

        def decide(**extra):
            body = {"task_id": item["id"], "content_hash": item["content_hash"], **extra}
            return client.post("/api/decisions/decide", json=body, headers=HEAD)

        assert decide(decision="approve", change_request="kürzer").status_code == 400
        res = decide(decision="reject", change_request="Bitte für Anfänger")
        assert res.status_code == 200, res.text
        assert res.json()["kanban_status"] == "done"

        for _ in range(100):
            listed = _items(client)
            if listed and listed[0]["id"] != item["id"]:
                break
            time.sleep(0.1)
        (fresh,) = listed
        assert fresh["node_id"] == "kv_plan_gate" and fresh["id"] != item["id"]
        facts = client.get(f"/api/needs-me/for-you/{fresh['id']}").json()["gate_context"]["facts"]
        assert {"label": "Dein Änderungswunsch", "value": "Bitte für Anfänger"} in facts
        decided = client.get("/api/needs-me/for-you").json()["decided"]
        assert [(d["id"], d["outcome"]) for d in decided] == [(item["id"], "geaendert")]


def test_apply_hook_without_literal_match_swaps_first_sentence():
    script = {"einstiege": ["A.", "Neu!"], "szenen": [{"sprechtext": "Anders gesagt. Weiter so."}]}
    assert for_you.apply_hook(script, 1) == ["Neu! Weiter so."]
    assert for_you.apply_hook(script, 0) == ["Anders gesagt. Weiter so."]


def test_unreadable_script_does_not_break_the_list():
    assert for_you.parse_script({"content": "kein JSON"})["szenen"] == []
    assert for_you.parse_script(None)["szenen"] == []


def test_board_cards_know_their_run(env):
    """Ohne Lauf-Kennung koennte das Board die technischen Schrittkarten nicht ausblenden."""
    with TestClient(env["app"]) as client:
        res = env["wt_mod"].launch_workflow_run("kurzvideo_pilot", inputs={"topic": "Punsch"}, execute=False)
        board = client.get("/api/operations/kanban/tasks", headers=HEAD).json()["columns"]
        cards = {t["id"]: t for column in board.values() for t in column}
        for step in res["created_tasks"]:
            assert cards[step["task_id"]]["project_id"] == res["run_id"]


def test_other_open_decisions_are_listed_as_card(env):
    from archon.routers.decisions import create_decision

    with TestClient(env["app"]) as client:
        made = create_decision("mission_freigabe", "Mission starten?", "Bitte Ziel prüfen.", created_by="jenson")
        (item,) = _items(client)
        assert item["id"] == made["task_id"]
        assert (item["source"], item["actions"], item["instruction"]) == ("card", ["entscheiden"], "Bitte Ziel prüfen.")
        assert client.get(f"/api/needs-me/for-you/{item['id']}").status_code == 409


def test_runs_with_the_same_title_do_not_share_clips(env):
    script = for_you.parse_script({"parsed_output": SCRIPT})
    first, second = (for_you.prepare_session(r, SCRIPT["titel"], script) for r in ("wf-x-aaaaaa", "wf-x-bbbbbb"))
    assert for_you.clips_dir(first) != for_you.clips_dir(second)
