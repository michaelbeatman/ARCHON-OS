"""Kreativ-Bausteine mit nachgestellten Antworten: erst Preis und Grenze, dann genau ein Auftrag, nur echte Dateien."""
from __future__ import annotations

import base64
import json
import re
import urllib.error
from email.message import Message
from io import BytesIO
from urllib.parse import parse_qs, urlsplit

import pytest

from backend import role_budget_engine as budget
from backend.arcx_media import kind
from backend.arcx_runtime import _load_manifest_by_id, execute_aex_plugin
from backend.delegation_isolation import PolicyEngine
from backend.workflow_node_plugins import _BUILTIN_PATH_ARGS
from tests.test_arcx_no_fakes import MANIFESTS

MP4, MP3, PNG = b"\x00\x00\x00\x18ftypmp42" + b"x" * 50, b"ID3" + b"x" * 50, b"\x89PNG\r\n" + b"x" * 50
UUID = "17f20503-6c24-4c16-946b-35dbbce2af2f"
KEYS = {"ELEVENLABS_API_KEY": "geheim-el", "GEMINI_API_KEY": "geheim-g", "RUNWAYML_API_SECRET": "geheim-r",
        "FAL_KEY": "geheim-f", "FIGMA_ACCESS_TOKEN": "geheim-fi", "PEXELS_API_KEY": "geheim-p", "X_BEARER_TOKEN": "geheim-x", "FISH_API_KEY": "geheim-fa",
        "BROWSER_USE_API_KEY": "geheim-b"}
GOOGLE = "https://generativelanguage.googleapis.com/v1beta"
CDN = "https://cdn.example/datei"


class Web:
    """Antworten nach Methode und Adresse ohne Suchteil. Eine Liste wird der Reihe nach verbraucht."""

    def __init__(self):
        self.answers, self.calls = {}, []

    def __call__(self, url, *, method="GET", headers=None, data=None, **_kw):
        self.calls.append((method, url, dict(headers or {}), json.loads(data) if data else None))
        answer = self.answers[f"{method} {url.split('?')[0]}"]
        if isinstance(answer, list):
            answer = answer.pop(0) if len(answer) > 1 else answer[0]
        if isinstance(answer, int):
            raise urllib.error.HTTPError(url, answer, "x", Message(), BytesIO(b"{}"))
        if isinstance(answer, Exception):
            raise answer
        return 200, {}, answer if isinstance(answer, bytes) else json.dumps(answer).encode()

    def sent(self, url):
        return [body for method, seen, _h, body in self.calls if method == "POST" and seen.split("?")[0] == url]


@pytest.fixture()
def web(monkeypatch):
    fake = Web()
    monkeypatch.setattr("utils.safe_http.safe_http_request", fake)

    async def no_wait(_seconds):
        return None

    monkeypatch.setattr("backend.arcx_media.asyncio.sleep", no_wait)
    return fake


class Runner:
    """Startet einen Baustein und kennt Kasse und Ordner des Tests."""

    def __init__(self, go, bank, folder):
        self.go, self.bank, self.folder = go, bank, folder

    def __call__(self, aex_id, node=None, **params):
        return self.go(aex_id, node, **params)


@pytest.fixture()
def run(tmp_path, monkeypatch, web):
    monkeypatch.setattr("backend.arcx_media._strict_privacy", lambda: False)
    monkeypatch.setattr("backend.daily_budget._budget_config", lambda: {"daily_budget": 50})
    monkeypatch.setattr("backend.arcx_harness.workspace_roots", lambda: [tmp_path])
    bank = budget.BudgetBank(db_path=str(tmp_path / "budget.db"))
    monkeypatch.setattr(budget, "budget_bank", bank)
    for key, value in KEYS.items():
        monkeypatch.setenv(key, value)

    async def go(aex_id, node=None, **params):
        manifest = _load_manifest_by_id(aex_id)
        assert not manifest.enabled
        monkeypatch.setattr("backend.arcx_runtime._load_manifest_by_id",
                            lambda *_a, **_k: manifest.model_copy(update={"enabled": True}))
        try:
            return await execute_aex_plugin(
                aex_id, params, {"id": "s", "agent_id": "dev", "hitl_approved": True, **(node or {})}, artifact_base_dir=tmp_path / "art")
        finally:
            monkeypatch.setattr("backend.arcx_runtime._load_manifest_by_id", _load_manifest_by_id)

    return Runner(go, bank, tmp_path)


def _booked(run):
    with budget._get_conn(run.bank.db_path) as conn:
        cost = conn.execute("SELECT COALESCE(SUM(cost_usd),0) FROM role_daily_budget_ledger").fetchone()[0]
        holds = conn.execute("SELECT COUNT(*) FROM budget_reservations WHERE status='reserved'").fetchone()[0]
    return round(float(cost), 4), int(holds)


def _read(path):
    with open(path, "rb") as file:
        return file.read()


# --- Gemeinsames Verhalten ---------------------------------------------------------------------------------------------

SPEECH = "https://api.elevenlabs.io/v1/text-to-speech/JBFqnCBsd6RMkjVDRZzb"
SPEAK = {"action": "speech", "text": "Hallo Welt" * 100, "voice_id": "JBFqnCBsd6RMkjVDRZzb"}


def test_only_real_media_is_recognised():
    assert [kind(d) for d in (MP4, MP3, PNG, b"RIFF1234WAVE", b"RIFF1234WEBP", b"\xff\xfb\x90\x00", b"%PDF-1.7")] == [
        "mp4", "mp3", "png", "wav", "webp", "mp3", "pdf"]
    assert kind(b"<!DOCTYPE html><title>Fehler</title>") == kind(b"") == kind(b'{"error": 1}') == ""


async def test_speech_is_paid_saved_and_booked(run, web):
    web.answers[f"POST {SPEECH}"] = MP3
    res = await run("elevenlabs", **SPEAK)
    assert res["status"] == "ok" and _read(res["audio_path"]) == MP3
    assert _booked(run) == (0.08, 0)
    assert web.sent(SPEECH) == [{"text": SPEAK["text"], "model_id": "eleven_v4"}]
    assert web.calls[0][2]["xi-api-key"] == "geheim-el"


async def test_no_paid_call_without_approval_or_above_the_limit(run, web):
    assert (await run("elevenlabs", node={"hitl_approved": False}, **SPEAK))["error_code"] == "HITL_APPROVAL_REQUIRED"
    assert (await run("elevenlabs", max_cost_eur="0.01", **SPEAK))["error_code"] == "TASK_EUR_BUDGET_EXCEEDED"
    assert (await run("elevenlabs", **{**SPEAK, "voice_id": "../user"}))["error_code"] == "INPUT_INVALID"
    assert not web.calls


async def test_refusal_is_free_but_a_broken_connection_stays_booked(run, web):
    web.answers[f"POST {SPEECH}"] = 401
    res = await run("elevenlabs", **SPEAK)
    assert res["error_code"] == "CONNECTOR_REFUSED" and _booked(run) == (0.0, 0)
    web.answers[f"POST {SPEECH}"] = OSError("Leitung weg")
    res = await run("elevenlabs", **SPEAK)
    assert "unklar" in res["error"] and res["needs_human"] and _booked(run) == (0.08, 0)
    assert len(web.sent(SPEECH)) == 2


async def test_error_page_is_not_a_result(run, web):
    web.answers[f"POST {SPEECH}"] = b"<html>Wartung</html>"
    res = await run("elevenlabs", **SPEAK)
    assert res["status"] == "error" and "audio_path" not in res


async def test_strict_privacy_blocks_everything(run, web, monkeypatch):
    monkeypatch.setattr("backend.arcx_media._strict_privacy", lambda: True)
    assert (await run("pexels", query="Berg"))["error_code"] == "ZERO_EGRESS_BLOCKED" and not web.calls


# --- Die einzelnen Dienste ---------------------------------------------------------------------------------------------


async def test_elevenlabs_sound_music_and_voices(run, web):
    web.answers = {"POST https://api.elevenlabs.io/v1/sound-generation": MP3, "POST https://api.elevenlabs.io/v1/music": MP3,
                   "GET https://api.elevenlabs.io/v2/voices": {"voices": [{"name": "Rachel", "voice_id": "abc"}]}}
    assert (await run("elevenlabs", action="sound", text="Regen", duration_sec="30"))["status"] == "ok"
    assert (await run("elevenlabs", action="music", text="ruhig", duration_sec="60"))["status"] == "ok"
    assert _booked(run) == (0.21, 0)
    assert web.sent("https://api.elevenlabs.io/v1/music")[0]["music_length_ms"] == 60_000
    voices = await run("elevenlabs", node={"hitl_approved": False}, action="list_voices")
    assert "Rachel: abc" in voices["content"]


def _interaction(part):
    return {"id": "v1_abc123", "status": "completed", "steps": [{"type": "thought"}, {"type": "model_output", "content": [part]}]}


async def test_google_video_waits_for_the_file(run, web):
    web.answers = {f"POST {GOOGLE}/interactions": _interaction({"type": "video", "uri": f"{GOOGLE}/files/f1:download?alt=media"}),
                   f"GET {GOOGLE}/files/f1": [{"state": "PROCESSING"}, {"state": "ACTIVE"}], f"GET {GOOGLE}/files/f1:download": MP4}
    res = await run("google-media", prompt="Leuchtturm", duration_sec="10", aspect_ratio="9:16")
    assert res["status"] == "ok" and _read(res["video_path"]) == MP4 and _booked(run) == (0.7, 0)
    assert web.sent(f"{GOOGLE}/interactions")[0]["response_format"] == {
        "type": "video", "duration": "10s", "resolution": "720p", "aspect_ratio": "9:16", "delivery": "uri"}


async def test_google_image_with_template_and_refusal(run, web):
    (run.folder / "a.png").write_bytes(PNG)
    web.answers[f"POST {GOOGLE}/interactions"] = _interaction({"type": "image", "data": base64.b64encode(PNG).decode()})
    res = await run("google-media", action="image", prompt="blauer", file_path=str(run.folder / "a.png"))
    assert _read(res["image_path"]) == PNG and _booked(run) == (0.0336, 0)
    assert web.sent(f"{GOOGLE}/interactions")[0]["input"][0]["mime_type"] == "image/png"
    web.answers[f"POST {GOOGLE}/interactions"] = _interaction({"type": "text", "text": "Das darf ich nicht."})
    res = await run("google-media", action="image", prompt="x")
    assert res["error_code"] == "MEDIA_FAILED" and "Das darf ich nicht." in res["error"]


async def test_google_music_asks_for_no_vocals_and_costs_per_piece(run, web):
    audio = {"type": "audio", "mime_type": "audio/mpeg", "data": base64.b64encode(MP3).decode()}
    web.answers[f"POST {GOOGLE}/interactions"] = {"id": "int-1", "status": "completed", "steps": [
        {"type": "model_output", "content": [{"type": "text", "text": "Songtext"}, audio]}]}
    res = await run("google-media", action="music", prompt="Ruhiges Klavier")
    assert res["status"] == "ok" and _read(res["audio_path"]) == MP3 and _booked(run) == (0.04, 0)
    assert web.sent(f"{GOOGLE}/interactions") == [
        {"model": "lyria-3-clip-preview", "input": "Ruhiges Klavier\nInstrumental only, no vocals."}]
    await run("google-media", action="music", prompt="Schlager", music_length="song", instrumental="nein")
    assert web.sent(f"{GOOGLE}/interactions")[1] == {"model": "lyria-3.5", "input": "Schlager"} and _booked(run) == (0.12, 0)


async def test_google_key_never_goes_to_a_foreign_address(run, web):
    web.answers[f"POST {GOOGLE}/interactions"] = _interaction({"type": "video", "uri": "https://boese.example/v1beta/files/f1"})
    res = await run("google-media", prompt="x")
    assert res["error_code"] == "DOWNLOAD_FAILED" and len(web.calls) == 1
    assert "v1_abc123" in res["error"] and "fetch" in res["error"]


RUNWAY = "https://api.dev.runwayml.com/v1"


def _runway(web, *states, price=None):
    entry = {"path": "/v1/text_to_video", "requestName": "gen4.5", "state": "available",
             "price": price or {"credits": 12, "unit": "credits_per_second"}}
    web.answers = {f"GET {RUNWAY}/model_catalog": {"models": [{"entries": [entry]}]}, f"POST {RUNWAY}/text_to_video": {"id": UUID},
                   f"GET {RUNWAY}/tasks/{UUID}": list(states), f"GET {CDN}": MP4}


async def test_runway_asks_the_price_and_downloads_without_the_key(run, web):
    _runway(web, {"status": "RUNNING"}, {"status": "SUCCEEDED", "output": [f"{CDN}?sig=1"]})
    res = await run("runway", prompt="Leuchtturm")
    assert res["status"] == "ok" and _read(res["video_path"]) == MP4 and _booked(run) == (0.6, 0)
    assert "Authorization" not in web.calls[-1][2]
    assert web.sent(f"{RUNWAY}/text_to_video") == [{"model": "gen4.5", "promptText": "Leuchtturm", "ratio": "1280:720", "duration": 5}]


async def test_runway_without_price_or_with_failure(run, web):
    _runway(web, price={"credits": 5, "unit": "credits_per_image"})
    assert (await run("runway", prompt="x"))["error_code"] == "PRICE_UNKNOWN"
    assert not web.sent(f"{RUNWAY}/text_to_video")
    _runway(web, {"status": "FAILED", "failure": "Inhalt", "cost": {"credits": 0}})
    res = await run("runway", prompt="x")
    assert res["error_code"] == "MEDIA_FAILED" and "Inhalt" in res["error"] and _booked(run) == (0.0, 0)


async def test_runway_timeout_names_the_order_and_fetch_costs_nothing(run, web):
    _runway(web, {"status": "RUNNING"})
    res = await run("runway", node={"timeout_sec": 1}, prompt="x")
    assert res["error_code"] == "MEDIA_TIMEOUT" and UUID in res["error"] and _booked(run) == (0.6, 0)
    _runway(web, {"status": "SUCCEEDED", "output": [CDN]})
    res = await run("runway", node={"hitl_approved": False}, action="fetch", request_id=UUID)
    assert res["status"] == "ok" and _booked(run) == (0.6, 0) and not any(c[0] == "POST" for c in web.calls[-2:])


FAL, PRICE = "https://queue.fal.run/fal-ai/flux", "https://api.fal.ai/v1/models/pricing/estimate"


def _fal(web, states, result=None, **price):
    web.answers = {f"POST {PRICE}": {"status": "complete", "currency": "USD", "cost_subtotal": "0.025000000", **price},
                   f"POST {FAL}/dev": {"request_id": UUID}, f"GET {FAL}/requests/{UUID}/status": states,
                   f"GET {FAL}/requests/{UUID}": result, f"GET {CDN}": PNG}


async def test_fal_runs_any_model_with_its_own_inputs(run, web):
    _fal(web, [{"status": "IN_QUEUE"}, {"status": "COMPLETED"}], {"images": [{"url": CDN, "width": 1}], "prompt": "x"})
    res = await run("fal", model="fal-ai/flux/dev", prompt="Haus", payload='{"num_images": 1}')
    assert res["status"] == "ok" and _read(res["image_path"]) == PNG and _booked(run) == (0.025, 0)
    body = {"num_images": 1, "prompt": "Haus"}
    assert web.sent(PRICE) == [{"items": [{"endpoint_id": "fal-ai/flux/dev", "input": body}]}] and web.sent(f"{FAL}/dev") == [body]


async def test_fal_without_price_sends_nothing_and_failures_are_free(run, web):
    for price in ({"status": "partial"}, {"cost_subtotal": None}, {"cost_subtotal": "nan"}, {"cost_subtotal": "0"}):
        _fal(web, [{"status": "COMPLETED"}], {}, **price)
        assert (await run("fal", model="fal-ai/flux/dev", prompt="x"))["error_code"] == "PRICE_UNKNOWN", price
        assert not web.sent(f"{FAL}/dev")
    _fal(web, [{"status": "COMPLETED"}], 422)
    assert (await run("fal", model="fal-ai/flux/dev", prompt="x"))["error_code"] == "MEDIA_FAILED" and _booked(run) == (0.0, 0)
    assert (await run("fal", model="../../v1/keys", prompt="x"))["error_code"] == "INPUT_INVALID"


async def test_figma_lists_and_exports(run, web):
    link = "https://www.figma.com/design/AbCdEf1234567890/Werbung?node-id=1-2"
    web.answers = {"GET https://api.figma.com/v1/files/AbCdEf1234567890": {
        "name": "Werbung", "document": {"children": [{"name": "Seite", "children": [{"id": "1:2", "name": "Titel"}]}]}},
        "GET https://api.figma.com/v1/images/AbCdEf1234567890": {"err": None, "images": {"1:2": CDN}}, f"GET {CDN}": PNG}
    assert "Seite / Titel: 1:2" in (await run("figma", figma_link=link))["content"]
    res = await run("figma", action="export", figma_link=link, node_ids="1-2")
    assert res["status"] == "ok" and _read(res["image_path"]) == PNG
    web.answers["GET https://api.figma.com/v1/images/AbCdEf1234567890"]["images"] = {"1:2": None}
    assert (await run("figma", action="export", figma_link=link, node_ids="1:2"))["status"] == "error"
    assert (await run("figma", figma_link="https://boese.example/x"))["error_code"] == "INPUT_INVALID"


async def test_pexels_loads_files_and_names_the_source(run, web):
    clips = [{"file_type": "video/mp4", "width": w, "height": h, "link": f"{CDN}{w}"} for w, h in ((3840, 2160), (640, 360), (1920, 1080))]
    web.answers = {
        "GET https://api.pexels.com/v1/search": {"photos": [{"src": {"large2x": CDN}, "photographer": "Mia", "url": "https://p/1"}]},
        "GET https://api.pexels.com/v1/videos/search": {"videos": [{"video_files": clips, "user": {"name": "Jo"}, "url": "https://p/2"}]},
        f"GET {CDN}": PNG, f"GET {CDN}1920": MP4}
    res = await run("pexels", query="Berge", count="1")
    assert _read(res["image_path"]) == PNG and "Foto von Mia auf Pexels: https://p/1" in res["content"]
    assert parse_qs(urlsplit(web.calls[0][1]).query)["query"] == ["Berge"]
    res = await run("pexels", action="videos", query="Berge")
    assert _read(res["video_path"]) == MP4 and "Jo" in res["content"]


async def test_x_search_costs_per_post_and_is_never_repeated(run, web):
    path = "GET https://api.x.com/2/tweets/search/recent"
    web.answers[path] = {"data": [{"id": "7", "text": "Hallo\nWelt", "created_at": "2026-12-28T10:00:00Z", "public_metrics": {"like_count": 3}}]}
    res = await run("x-search", query="KI Agenten", count="20", max_cost_eur="0.20")
    assert res["status"] == "ok" and "- 2026-12-28, 3 Likes: Hallo Welt https://x.com/i/status/7" in res["content"] and _booked(run) == (0.005, 0)
    asked = parse_qs(urlsplit(web.calls[0][1]).query)
    assert asked["max_results"] == ["20"] and "expansions" not in asked and web.calls[0][2]["Authorization"] == "Bearer geheim-x"
    assert (await run("x-search", query="x", count="100"))["error_code"] == "TASK_EUR_BUDGET_EXCEEDED" and len(web.calls) == 1
    web.answers[path] = {"meta": {"result_count": 0}}
    assert "nichts" in (await run("x-search", query="x"))["error"] and _booked(run) == (0.005, 0)
    web.answers[path] = 503
    assert (await run("x-search", query="x"))["status"] == "error" and len(web.calls) == 3


async def test_fish_audio_names_the_model_and_costs_by_bytes(run, web):
    web.answers["POST https://api.fish.audio/v1/tts"] = MP3
    res = await run("fish-audio", text="ä" * 1000, voice_id="a" * 32)
    assert res["status"] == "ok" and _read(res["audio_path"]) == MP3 and _booked(run) == (0.03, 0)
    assert web.calls[0][2]["model"] == "s2.1-pro" and web.calls[0][3]["reference_id"] == "a" * 32
    assert (await run("fish-audio", text="x", voice_id="Anna"))["error_code"] == "INPUT_INVALID" and len(web.calls) == 1


async def test_browser_use_sends_its_limit_and_books_the_real_price(run, web):
    base = "https://api.browser-use.com/api/v4/runs"
    web.answers = {f"POST {base}": {"id": UUID, "status": "queued"}, f"GET {base}/{UUID}/status": [{"status": "running"}, {"status": "completed"}],
                   f"GET {base}/{UUID}": {"status": "completed", "result": "19,99 €", "totalCostUsd": "0.0400"}}
    res = await run("browser-use", task="Preis lesen")
    assert res["status"] == "ok" and "19,99 €" in res["content"] and _booked(run) == (0.04, 0)
    assert web.sent(base)[0]["maxCostUsd"] == 0.25
    web.answers[f"GET {base}/{UUID}"] = {"status": "failed", "error": "blockiert", "result": None, "totalCostUsd": "0.01"}
    assert "blockiert" in (await run("browser-use", task="x"))["error"] and _booked(run) == (0.05, 0)
    assert (await run("browser-use", {"hitl_approved": False}, task="x"))["error_code"] == "HITL_APPROVAL_REQUIRED" and len(web.sent(base)) == 2


OWN = {k: m for k, m in MANIFESTS.items() if re.match(r"backend\.arcx_(connectors|media|local|higgsfield)\b", m.adapter.module_path)}


@pytest.mark.parametrize("aex_id", OWN)
def test_text_with_a_slash_is_not_blocked_but_a_forbidden_file_is(aex_id):
    keys, name = _BUILTIN_PATH_ARGS[f"aex:{aex_id}"], f"node_plugin:aex:{aex_id}"
    fields = OWN[aex_id].inputs
    assert not [k for k, v in fields.items() if k not in keys and (v.type == "file_path" or re.search("path|file|dir", k))]
    texts = {k: "16:9 / Blick aufs ../Meer" for k in fields if k not in keys}
    assert PolicyEngine._enforce_file_jail(name, texts, keys) is None
    blocked = PolicyEngine._enforce_file_jail(name, {**texts, keys[0]: "/app/.env"}, keys)
    assert blocked and blocked["gate"] == "rbac_jail"
