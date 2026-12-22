"""Privater YouTube-Upload ueber n8n: nie doppelt, nie ohne Abnahme, Fehler bleiben sichtbar."""
import asyncio
import importlib.util
import json
from pathlib import Path

import httpx
import pytest

from backend import for_you, voiceover_render, voiceover_studio
from backend import short_video_upload as up

ROOT = Path(__file__).resolve().parents[1]
RUN = "wf-kurzvideo_pi-abc123"
SCRIPT = {"titel": "Mandeln", "einstiege": [], "szenen": [{"sprechtext": "Hallo."}]}
PACKAGE = "**Titel:** Gebrannte Mandeln <in 5 Minuten>\n\n**Beschreibung:**\nZeile eins.\nZeile zwei.\n\n**Hashtags:** #mandeln #Süßes, #mandeln"
REAL_CLIENT = httpx.Client


@pytest.fixture()
def session(tmp_path, monkeypatch):
    monkeypatch.setattr(voiceover_studio, "VOICEOVER_SESSIONS_DIR", tmp_path / "sessions")
    monkeypatch.setattr(voiceover_render, "SHORTS_INBOX_DIR", tmp_path / "shorts")
    monkeypatch.setattr(up, "WORKSPACE_DIR", tmp_path)
    monkeypatch.setattr("backend.privacy_router.get_privacy_config", lambda: {})
    session = for_you.prepare_session(RUN, "Mandeln", SCRIPT)
    for_you.video_path(session).parent.mkdir(parents=True, exist_ok=True)
    for_you.video_path(session).write_bytes(b"\0\0\0\x18ftypmp42")
    return session


def _n8n(monkeypatch, answer):
    calls = []

    def handler(request):
        calls.append((str(request.url), request.headers.get("X-Archon-Upload-Key"), request.read()))
        if isinstance(answer, Exception):
            raise answer
        return answer

    monkeypatch.setattr(up.httpx, "Client", lambda **kw: REAL_CLIENT(transport=httpx.MockTransport(handler)))
    return calls


def _run_node(package=PACKAGE):
    upstream = {"kv_package": {"content": package}, "kv_script": {"parsed_output": SCRIPT}}
    return asyncio.run(up.execute_upload_node({"id": "kv_upload", "_dag_run_id": RUN}, upstream, None, lambda *a, **k: None))


@pytest.mark.parametrize("text", [
    PACKAGE,
    "### 1) Titel\nGebrannte Mandeln in 5 Minuten\n### 2) Kurze Beschreibung\nZeile eins.\nZeile zwei.\n### 3) Passende Hashtags\n#mandeln #Süßes",
    "Titel: „Gebrannte Mandeln in 5 Minuten“\nBeschreibung: Zeile eins.\nZeile zwei.\nHashtags: mandeln, Süßes",
    "Titel: Gebrannte Mandeln in 5 Minuten\nBeschreibung: Zeile eins.\nZeile zwei.\n\n#mandeln #Süßes",
])
def test_package_is_split_into_fields(text):
    draft = up.parse_package(text)
    assert up.clean_meta(**draft) == {
        "title": "Gebrannte Mandeln in 5 Minuten",
        "description": "Zeile eins.\nZeile zwei.",
        "hashtags": "#mandeln #Süßes",
    }


def test_limits_of_youtube_are_kept():
    meta = up.clean_meta("x" * 300, "y" * 9000, " ".join(f"#tag{i:03d}" for i in range(200)))
    assert len(meta["title"]) == 100 and len(meta["hashtags"]) <= up.MAX_TAGS
    assert len(meta["description"]) + 2 + len(meta["hashtags"]) <= 5000


def test_upload_after_approval_runs_only_once(session, monkeypatch):
    calls = _n8n(monkeypatch, httpx.Response(200, json={"ok": True, "video_id": "abc", "ai_label": True}))
    out = _run_node()
    assert out["uploaded"] and "studio.youtube.com/video/abc" in out["content"]
    url, key, body = calls[0]
    assert url.endswith("/webhook/archon-youtube-upload") and key == up.upload_key() and len(key) > 32
    assert "Zeile zwei.\n\n#mandeln #Süßes".encode() in body and "mandeln,Süßes".encode() in body
    assert up.upload_video(RUN)["status"] == "done" and len(calls) == 1
    assert up.list_uploads()[0]["url"].endswith("/abc/edit")


def test_own_text_wins_and_unchecked_box_stops_the_upload(session, monkeypatch):
    calls = _n8n(monkeypatch, httpx.Response(200, json={"video_id": "abc"}))
    up.save_meta(session, RUN, {"title": "Mein Titel", "enabled": False})
    assert _run_node()["uploaded"] is False and calls == [] and up.list_uploads() == []
    up.save_meta(session, RUN, {"title": "Mein Titel", "enabled": True})
    assert _run_node()["uploaded"] and b"Mein Titel" in calls[0][2]


@pytest.mark.parametrize(("answer", "status", "words"), [
    (httpx.Response(404), "failed", "noch nicht eingerichtet"),
    (httpx.Response(502, json={"error": "Unable to sign without access token"}), "failed", "Anmeldung bei YouTube"),
    (httpx.ConnectError("x"), "failed", "n8n antwortet nicht"),
    (httpx.ReadTimeout("x"), "unclear", "YouTube Studio"),
])
def test_errors_do_not_end_the_run_and_can_be_retried(session, monkeypatch, answer, status, words):
    _n8n(monkeypatch, answer)
    out = _run_node()
    assert out["status"] == "success" and not out["uploaded"] and words in out["content"]
    assert up.list_uploads()[0]["status"] == status
    _n8n(monkeypatch, httpx.Response(200, json={"video_id": "abc", "ai_label": True}))
    assert up.upload_video(RUN)["status"] == "done"


def test_strict_privacy_mode_keeps_the_video_here(session, monkeypatch):
    calls = _n8n(monkeypatch, httpx.Response(200, json={"video_id": "abc"}))
    monkeypatch.setattr("backend.privacy_router.get_privacy_config", lambda: {"zero_egress_strict": True})
    assert "Datenschutz" in _run_node()["content"] and calls == []


def test_missing_video_is_reported(session):
    for_you.video_path(session).unlink()
    assert "kein fertiges Video" in _run_node()["content"]


def test_n8n_workflow_uploads_privately_and_checks_the_key():
    wf = json.loads((ROOT / "scripts" / "n8n_youtube_upload.json").read_text(encoding="utf-8"))
    nodes = {n["type"].rpartition(".")[2]: n for n in wf["nodes"]}
    assert nodes["webhook"]["parameters"]["path"] == up.WEBHOOK_PATH.rpartition("/")[2]
    assert nodes["webhook"]["parameters"]["authentication"] == "headerAuth"
    assert nodes["youTube"]["parameters"]["options"]["privacyStatus"] == "private"
    spec = importlib.util.spec_from_file_location("setup_n8n", ROOT / "scripts" / "setup_n8n_youtube.py")
    setup = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(setup)
    assert nodes["webhook"]["credentials"]["httpHeaderAuth"]["id"] == setup.KEY_ID
    assert nodes["youTube"]["credentials"]["youTubeOAuth2Api"]["id"] == setup.YOUTUBE_ID
    # Eine vorhandene Google-Anmeldung darf ein zweiter Aufruf nie ueberschreiben.
    assert [c["id"] for c in setup.credentials("k", with_youtube=False)] == [setup.KEY_ID]


def test_n8n_offers_the_first_account():
    # Im Vorschau-Modus zeigt n8n nie "Set up owner account", die Einrichtung haengt dann fest.
    assert "N8N_PREVIEW_MODE=false" in (ROOT / "docker-compose.yml").read_text(encoding="utf-8")
