"""Bausteine fuer lokale Programme gegen einen Ersatz-Server mit den echten Wegen und Antwortformen."""
from __future__ import annotations

import asyncio
import base64
import importlib
import json
import shutil
import threading
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

from backend.arcx_connectors import ConnectorError
from backend.arcx_local import local_url

WAV = b"RIFF\x24\x00\x00\x00WAVEfmt "


class _Server(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self) -> None:
        super().__init__(("127.0.0.1", 0), _Handler)
        self.answers: dict = {}
        self.seen: list = []

    @property
    def url(self) -> str:
        return f"http://127.0.0.1:{self.server_address[1]}"

    def body(self, path: str) -> bytes:
        return next(body for seen, body in self.seen if seen == path)


class _Handler(BaseHTTPRequestHandler):
    server: _Server

    def _serve(self) -> None:
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        path = self.path.split("?")[0]
        self.server.seen.append((path, body))
        status, answer = self.server.answers.get(path, (404, {"error": "unbekannt"}))
        raw = answer if isinstance(answer, bytes) else json.dumps(answer).encode()
        self.send_response(status)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    do_GET = do_POST = _serve

    def log_message(self, *args) -> None:
        pass


@pytest.fixture
def server():
    instance = _Server()
    threading.Thread(target=instance.serve_forever, daemon=True).start()
    yield instance
    instance.shutdown()
    instance.server_close()


@pytest.fixture
def folder(tmp_path, monkeypatch):
    monkeypatch.setattr("backend.arcx_harness.workspace_roots", lambda: [tmp_path])
    return tmp_path


def _run(module: str, inputs: dict, settings: dict, folder: Path) -> dict:
    run = importlib.import_module(f"backend.arcx_local.{module}").run_aex
    extra: dict = {"credentials": {}} if module in ("blood_browser", "docling", "hyperframes", "omnivoice") else {}
    return asyncio.run(run(inputs, settings, str(folder), node={"timeout_sec": 40}, **extra))


def _recording(folder: Path) -> str:
    path = folder / "aufnahme.wav"
    with wave.open(str(path), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(8000)
        out.writeframes(b"\x00\x10" * 8000)
    return str(path)


@pytest.mark.parametrize("url", [
    "", "https://example.com:8188", "http://8.8.8.8", "http://169.254.169.254", "http://0.0.0.0:1",
    "file:///etc/passwd", "http://nutzer:wort@127.0.0.1", "http://localhost.example.com"])
def test_only_local_addresses(url):
    with pytest.raises(ConnectorError):
        local_url(url)


def test_local_addresses_are_accepted():
    for url in ("http://localhost:8188/", "http://host.docker.internal:8188", "http://192.168.1.20:8188"):
        assert local_url(url) == url.rstrip("/")


GRAPH = json.dumps({"1": {"class_type": "SaveImage", "inputs": {"filename_prefix": "%prompt%"}}})


def _comfy(server: _Server, entry: dict) -> None:
    server.answers = {
        "/prompt": (200, {"prompt_id": "p1", "number": 1, "node_errors": {}}),
        "/history/p1": (200, {"p1": entry}),
        "/view": (200, b"\x89PNG-bild"),
    }


def test_comfyui_runs_own_graph_and_fetches_the_file(server, folder):
    _comfy(server, {"status": {"status_str": "success", "completed": True, "messages": []},
                    "outputs": {"1": {"images": [{"filename": "../a.png", "subfolder": "", "type": "output"}]}}})
    prompt = 'ein "blaues" Haus'
    result = _run("comfyui", {"prompt": prompt, "workflow_json": GRAPH}, {"server_url": server.url}, folder)
    assert result["status"] == "ok", result
    assert Path(result["file_path"]).read_bytes() == b"\x89PNG-bild"
    assert Path(result["file_path"]).resolve().is_relative_to(folder.resolve())
    assert json.loads(server.body("/prompt"))["prompt"]["1"]["inputs"]["filename_prefix"] == prompt


def test_comfyui_failure_is_an_error(server, folder):
    _comfy(server, {"status": {"status_str": "error", "completed": False, "messages": [
        ["execution_error", {"exception_message": "Speicher voll"}]]}, "outputs": {}})
    result = _run("comfyui", {"prompt": "x", "workflow_json": GRAPH}, {"server_url": server.url}, folder)
    assert (result["status"], result["error_code"]) == ("error", "COMFYUI_FAILED")
    assert "Speicher voll" in result["error"]


@pytest.mark.parametrize("module", ["comfyui", "yue2"])
def test_missing_model_is_named_before_the_start(server, folder, module):
    server.answers = {"/object_info/CheckpointLoaderSimple": (
        200, {"CheckpointLoaderSimple": {"input": {"required": {"ckpt_name": [["anderes.safetensors"], {}]}}}})}
    result = _run(module, {"prompt": "x", "style_prompt": "x"}, {"server_url": server.url, "checkpoint": "fehlt.safetensors"}, folder)
    assert result["error_code"] == "MODEL_MISSING" and "fehlt.safetensors" in result["error"]
    assert all(path != "/prompt" for path, _ in server.seen)


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="ffmpeg fehlt")
def test_speech_to_text_with_and_without_times(server, folder):
    server.answers = {"/inference": (200, {"text": " Hallo Welt", "segments": [
        {"start": 0.0, "text": " Hallo"}, {"start": 3661.2, "text": " Welt"}]})}
    inputs = {"file_path": _recording(folder)}
    settings = {"server_url": server.url + "/inference", "language": "de"}
    plain = _run("speech_to_text", inputs, settings, folder)
    assert plain["content"] == "Hallo Welt" and Path(plain["transcript_path"]).read_text(encoding="utf-8") == "Hallo Welt"
    assert b"verbose_json" in server.body("/inference") and b"RIFF" in server.body("/inference")
    timed = _run("speech_to_text", inputs, {**settings, "timestamps": True}, folder)
    assert timed["content"] == "[00:00:00] Hallo\n[01:01:01] Welt"


def test_meeting_needs_consent(server, folder):
    inputs = {"file_path": _recording(folder), "consent_confirmed": ""}
    result = _run("speech_to_text", inputs, {"server_url": server.url + "/inference", "require_consent": True}, folder)
    assert result["error_code"] == "CONSENT_MISSING" and not server.seen


def test_omnivoice_speaks_and_clones_only_with_consent(server, folder):
    server.answers = {"/v1/audio/speech": (200, WAV), "/v1/audio/speech/clone": (200, WAV)}
    settings = {"server_url": server.url}
    assert Path(_run("omnivoice", {"text": "Hallo"}, settings, folder)["audio_path"]).read_bytes() == WAV
    assert json.loads(server.body("/v1/audio/speech"))["input"] == "Hallo"
    sample = {"text": "Hallo", "file_path": _recording(folder)}
    assert _run("omnivoice", sample, settings, folder)["error_code"] == "CONSENT_MISSING"
    assert _run("omnivoice", {**sample, "voice_consent": "ja"}, settings, folder)["status"] == "ok"
    assert b'name="ref_audio"' in server.body("/v1/audio/speech/clone")


def test_ace_step_waits_and_fetches_the_song(server, folder):
    done = {"task_id": "t1", "status": 1, "result": json.dumps([{"file": "/v1/audio?path=%2Ftmp%2Fa.mp3", "status": 1}])}
    server.answers = {"/release_task": (200, {"data": {"task_id": "t1", "status": "queued"}, "code": 200}),
                      "/query_result": (200, {"data": [done]}), "/v1/audio": (200, b"ID3lied")}
    result = _run("acestep", {"prompt": "ruhig", "duration_sec": "30"}, {"server_url": server.url}, folder)
    assert result["status"] == "ok" and Path(result["audio_path"]).read_bytes() == b"ID3lied"
    sent = json.loads(server.body("/release_task"))
    assert (sent["audio_duration"], sent["lyrics"], sent["batch_size"]) == (30.0, "[Instrumental]", 1)
    server.answers["/query_result"] = (200, {"data": [{"task_id": "t1", "status": 2, "result": "Speicher voll"}]})
    result = _run("acestep", {"prompt": "ruhig"}, {"server_url": server.url}, folder)
    assert result["error_code"] == "ACESTEP_FAILED" and "Speicher voll" in result["error"]


def test_ocr_and_its_failure(server, folder):
    source = {"file_path": _recording(folder)}
    server.answers = {"/parse": (200, "Rechnung für Öl".encode())}
    result = _run("liteparse", source, {"server_url": server.url}, folder)
    assert Path(result["markdown_path"]).read_text(encoding="utf-8") == "Rechnung für Öl"
    server.answers = {"/parse": (500, b"kaputt")}
    result = _run("liteparse", source, {"server_url": server.url}, folder)
    assert result["status"] == "error" and "unklar" not in result["error"]


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="ffmpeg fehlt")
def test_meeting_names_the_speakers_if_the_server_knows_them(server, folder):
    parts = [{"start": 0, "text": "Hallo", "speaker": "SPEAKER_01"}, {"start": 61, "text": "Servus", "speaker": "SPEAKER_00"},
             {"start": 62, "text": "Los", "speaker": "SPEAKER_01"}]
    server.answers["/v1/audio/transcriptions"] = (200, {"text": "x", "segments": parts})
    res = _run("speech_to_text", {"file_path": _recording(folder)}, {
        "server_url": server.url + "/v1/audio/transcriptions", "timestamps": True}, folder)
    assert res["content"].splitlines() == ["[00:00:00] Sprecher 1: Hallo", "[00:01:01] Sprecher 2: Servus", "[00:01:02] Sprecher 1: Los"]


def _ocr_answer(text, reason="stop"):
    return 200, {"choices": [{"message": {"content": text}, "finish_reason": reason}]}


def test_unlimited_ocr_reads_every_page_and_removes_the_marks(server, folder):
    fitz = pytest.importorskip("fitz")
    with fitz.open() as pdf:
        pdf.new_page()
        pdf.new_page()
        pdf.save(folder / "scan.pdf")
    path = "/v1/chat/completions"
    server.answers[path] = _ocr_answer("title [1, 2, 3, 4]Rechnung\ntext [1, 5, 3, 9]Summe [1] 5 Euro")
    res = _run("unlimited_ocr", {"file_path": str(folder / "scan.pdf")}, {"server_url": server.url + "/v1", "model": "m"}, folder)
    assert res["status"] == "ok" and len(server.seen) == 2
    assert res["content"].startswith("<!-- Seite 1 -->\n## Rechnung") and res["content"].count("Summe [1] 5 Euro") == 2
    sent = json.loads(server.body(path))
    assert sent["model"] == "m" and "vllm_xargs" not in sent
    assert sent["messages"][0]["content"][0]["image_url"]["url"].startswith("data:image/png;base64,iVBOR")

    limit = _run("unlimited_ocr", {"file_path": str(folder / "scan.pdf")}, {"server_url": server.url, "max_pages": 1}, folder)
    assert limit["error_code"] == "INPUT_INVALID" and len(server.seen) == 2


def test_unlimited_ocr_with_vllm_says_when_a_page_is_cut_off(server, folder):
    (folder / "a.png").write_bytes(b"\x89PNG")
    mark = "<|ref|>{}<|/ref|><|det|>[[1, 2, 3, 4]]<|/det|>"
    server.answers["/v1/chat/completions"] = _ocr_answer(f"{mark.format('title')}# Titel\n{mark.format('text')}Wort", "length")
    res = _run("unlimited_ocr", {"file_path": str(folder / "a.png")}, {"server_url": server.url, "engine": "vllm"}, folder)
    assert res["content"].startswith("# Titel\n\nWort") and "abgebrochen" in res["content"]
    assert json.loads(server.seen[0][1])["skip_special_tokens"] is False
    server.answers["/v1/chat/completions"] = _ocr_answer("")
    assert _run("unlimited_ocr", {"file_path": str(folder / "a.png")}, {"server_url": server.url}, folder)["error_code"] == "NOTHING_FOUND"


def _document(folder):
    (folder / "Angebot.docx").write_bytes(b"PK")
    return {"file_path": str(folder / "Angebot.docx")}


def test_docling_waits_for_the_task_and_saves_markdown(server, folder):
    server.answers = {
        "/v1/convert/file/async": (200, {"task_id": "0f3c-41aa-77", "task_status": "pending"}),
        "/v1/status/poll/0f3c-41aa-77": (200, {"task_status": "success"}),
        "/v1/result/0f3c-41aa-77": (200, {"document": {"md_content": "# Angebot"}, "status": "partial_success", "errors": []})}
    res = _run("docling", _document(folder), {"server_url": server.url, "ocr": False}, folder)
    assert Path(res["markdown_path"]).read_text(encoding="utf-8") == "# Angebot" and "Ein Teil" in res["content"]
    body = server.body("/v1/convert/file/async")
    assert b'name="files"; filename="Angebot.docx"' in body and b'name="do_ocr"\r\n\r\nfalse' in body


@pytest.mark.parametrize("state,result,code", [
    ("failure", {}, "CONNECTOR_FAILED"), ("success", {"document": {}, "errors": [{"error_message": "kaputt"}]}, "NOTHING_FOUND")])
def test_docling_failure_is_an_error(server, folder, state, result, code):
    server.answers = {"/v1/convert/file/async": (200, {"task_id": "abcdefgh"}), "/v1/status/poll/abcdefgh": (200, {"task_status": state}),
                      "/v1/result/abcdefgh": (200, result)}
    assert _run("docling", _document(folder), {"server_url": server.url}, folder)["error_code"] == code


def test_hyperframes_builds_the_page_itself(server, folder):
    server.answers = {"/render": (200, {"success": True, "outputToken": "abc-123_token"}), "/outputs/abc-123_token": (200, b"\x00\x00\x00\x18ftypmp42")}
    text = "Kardamom <script>x</script>\n- aus Guatemala\n\nZweites Bild"
    res = _run("hyperframes", {"scenes": text, "aspect_ratio": "16:9"}, {"server_url": server.url}, folder)
    assert res["status"] == "ok" and Path(res["video_path"]).read_bytes().endswith(b"ftypmp42")
    page = json.loads(server.body("/render"))["html"]
    assert "<script" not in page and page.count('class="clip"') == 2 and 'data-width="1920"' in page and ">aus Guatemala<" in page


@pytest.mark.parametrize("inputs,settings", [
    ({"scenes": ""}, {}), ({"scenes": "a\n\n" * 13}, {}), ({"scenes": "\n".join("abcdefgh")}, {}), ({"scenes": "a", "aspect_ratio": "2:1"}, {}),
    ({"scenes": "a", "seconds_per_scene": "99"}, {}), ({"scenes": "a"}, {"accent": "red;}body{"})])
def test_hyperframes_bad_input_sends_nothing(server, folder, inputs, settings):
    assert _run("hyperframes", inputs, {"server_url": server.url, **settings}, folder)["error_code"] == "INPUT_INVALID" and not server.seen


PNG = b"\x89PNG\r\n\x1a\nbild"


@pytest.fixture
def open_web(monkeypatch):
    monkeypatch.setattr("backend.arcx_feed_reader.strict_privacy", lambda: False)
    monkeypatch.setattr("utils.egress_guard.check_public_url", lambda url: url)


def test_blood_browser_reads_a_page_and_saves_a_picture(server, folder, open_web):
    server.answers = {"/v1/markdown": (200, {"status": 200, "title": "Titel", "content": "# Hallo"}),
                      "/v1/screenshot": (200, {"status": 200, "title": "T", "base64": base64.b64encode(PNG).decode()}),
                      "/v1/links": (200, {"status": 200, "data": [{"url": "https://a.example/", "text": "A"}]})}
    settings = {"server_url": server.url}
    res = _run("blood_browser", {"url": "https://a.example/", "wait_for": "#x"}, settings, folder)
    assert (res["status"], res["content"], res["title"]) == ("ok", "# Hallo", "Titel")
    assert json.loads(server.body("/v1/markdown")) == {"url": "https://a.example/", "json": True, "timeout_ms": 30000, "wait_for": "#x"}
    assert Path(_run("blood_browser", {"url": "https://a.example/", "output": "bild"}, settings, folder)["file_path"]).read_bytes() == PNG
    assert "https://a.example/" in _run("blood_browser", {"url": "https://a.example/", "output": "links"}, settings, folder)["content"]


@pytest.mark.parametrize("path, output, answer, code", [
    ("markdown", "text", {"status": 404, "content": "weg"}, "PAGE_FAILED"),
    ("markdown", "text", {"status": 200, "content": " "}, "NOTHING_FOUND"),
    ("markdown", "text", {"content": "x"}, "CONNECTOR_BAD_ANSWER"),
    ("screenshot", "bild", {"status": 200, "base64": "aGFsbG8="}, "DOWNLOAD_FAILED"),
])
def test_blood_browser_never_reports_a_failed_page_as_ok(server, folder, open_web, path, output, answer, code):
    server.answers = {f"/v1/{path}": (200, answer)}
    res = _run("blood_browser", {"url": "https://a.example/", "output": output}, {"server_url": server.url}, folder)
    assert (res["status"], res["error_code"]) == ("error", code)


@pytest.mark.parametrize("url", ["", "http://a.example/", "file:///etc/passwd", "https://127.0.0.1/", "https://192.168.1.1/", "https://169.254.169.254/x",
                                 "https://name:wort@a.example/"])
def test_blood_browser_never_opens_internal_addresses(server, folder, monkeypatch, url):
    monkeypatch.setattr("backend.arcx_feed_reader.strict_privacy", lambda: False)
    assert _run("blood_browser", {"url": url}, {"server_url": server.url}, folder)["status"] == "error" and not server.seen


def test_blood_browser_respects_strict_privacy(server, folder, monkeypatch):
    monkeypatch.setattr("backend.arcx_feed_reader.strict_privacy", lambda: True)
    assert _run("blood_browser", {"url": "https://a.example/"}, {"server_url": server.url}, folder)["error_code"] == "PRIVACY_BLOCKED" and not server.seen
