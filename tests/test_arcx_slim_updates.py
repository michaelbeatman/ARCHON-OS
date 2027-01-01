"""Update-Knopf der schlanken Bausteine: nichts von allein, alte Version bleibt bei Fehlern, Rueckweg, Datenschutz."""
from __future__ import annotations

import asyncio
import hashlib
import hmac
import importlib.util
import io
import json
import re
import tarfile
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path
from types import ModuleType
from typing import Any, Iterator

import pytest

from backend.arcx_connectors import ConnectorError
from backend.arcx_local import slim_install, slim_tools, slim_updates

ROOT = Path(__file__).resolve().parents[1]
NEW = "99.0.0"


@pytest.fixture(autouse=True)
def tools(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Path:
    """Leerer Programmordner, offenes Netz, aber jede echte Anfrage waere ein Fehler."""
    monkeypatch.setattr(slim_tools, "_tools_dir", lambda: tmp_path / "tools")
    monkeypatch.setattr("backend.arcx_feed_reader.strict_privacy", lambda: False)
    monkeypatch.setattr(slim_updates, "_ask", lambda tool: {"version": NEW, "tag": f"v{NEW}", "ref": "a" * 40})
    monkeypatch.setattr(slim_updates, "_get", lambda *a, **k: pytest.fail("Anfrage ins Netz"))
    for store in (slim_updates._latest, slim_updates._jobs, slim_updates._notes):
        store.clear()
    return tmp_path / "tools"


def _old_version(tools: Path, tool: str = "d2") -> Path:
    program = tools / tool / "bin" / "d2"
    program.parent.mkdir(parents=True)
    program.write_text("alt", encoding="utf-8")
    (tools / tool / ".stamp").write_text(slim_install._stamp(tool), encoding="utf-8")
    return program


def _source(monkeypatch: pytest.MonkeyPatch, script: str) -> None:
    """Ein Abbild mit zwei Schichten. Nur die untere enthaelt das Programm."""
    def layer(name: str) -> bytes:
        out = io.BytesIO()
        with tarfile.open(fileobj=out, mode="w:gz") as archive:
            info = tarfile.TarInfo(name)
            info.size = len(script)
            archive.addfile(info, io.BytesIO(script.encode()))
        return out.getvalue()

    blobs = {f"sha256:{hashlib.sha256(raw).hexdigest()}": raw for raw in (layer("usr/local/bin/d2"), layer("etc/anderes"))}
    monkeypatch.setattr(slim_updates, "_docker_login", lambda image: {})
    monkeypatch.setattr(slim_updates, "_json", lambda url, headers=None: {"layers": [{"digest": d} for d in blobs]})
    monkeypatch.setattr(slim_install, "_open", lambda entry: io.BytesIO(blobs[entry["url"].rsplit("/", 1)[1]]))


def _update(tool: str = "d2", version: str = NEW) -> dict:
    async def run() -> None:
        await slim_updates.start({tool: version})
        await asyncio.gather(*slim_updates._tasks)

    asyncio.run(run())
    return slim_updates._jobs[tool]


def test_every_tool_has_a_source_that_matches_what_archon_ships() -> None:
    assert set(slim_install.SOURCES) == set(slim_install.TOOLS)
    dockerfile = (ROOT / "Dockerfile").read_text(encoding="utf-8")
    compose = (ROOT / "docker-compose.yml").read_text(encoding="utf-8")
    for tool, source in slim_install.SOURCES.items():
        assert slim_install.numbers(slim_install.shipped_version(tool)), tool
        if tool in slim_install.BUILT:
            key = f"ARCHON_SLIM_{tool.upper().replace('-', '_')}_REF"
            assert f'fetch-source {tool} {source["notes"]} "${{{key}:-{source["ref"]}}}"' in dockerfile, tool
            assert f"{key}: ${{{key}:-}}" in compose, tool
        elif source["from"] in ("docker", "npm", "officecli"):
            first = slim_install.DOWNLOADS[tool]["x86_64"][0]
            assert source["version"] in first["url"] or source["from"] == "docker", tool


def test_update_and_way_back(monkeypatch: pytest.MonkeyPatch, tools: Path) -> None:
    program = _old_version(tools)
    _source(monkeypatch, "#!/bin/sh\necho neu\n")
    assert _update()["state"] == "done"
    here = slim_updates.state("d2")
    assert (here["installed"], here["previous"], here["update"]) == (NEW, "0.7.1", False)
    assert "echo neu" in program.read_text(encoding="utf-8") and slim_tools.installed("d2")
    assert len(json.loads((tools / "d2" / ".pin.json").read_text())["downloads"]) == 1, "nur die Schicht mit dem Programm zaehlt"

    monkeypatch.setattr("backend.arcx_feed_reader.strict_privacy", lambda: True)
    back = asyncio.run(slim_updates.rollback("d2"))
    assert program.read_text(encoding="utf-8") == "alt", "der Rueckweg geht ohne Netz"
    assert (back["installed"], back["previous"]) == ("0.7.1", "") and slim_tools.installed("d2")


@pytest.mark.parametrize("fault", ["startet nicht", "falsche Pruefsumme", "Programm fehlt"])
def test_failed_update_keeps_the_old_version(fault: str, monkeypatch: pytest.MonkeyPatch, tools: Path) -> None:
    program = _old_version(tools)
    _source(monkeypatch, "#!/bin/sh\nexit 3\n")
    if fault == "falsche Pruefsumme":
        monkeypatch.setattr(slim_install, "_open", lambda entry: io.BytesIO(b"fremd"))
    if fault == "Programm fehlt":
        monkeypatch.setattr(slim_updates, "_json", lambda url, headers=None: {"layers": []})
    job = _update()
    assert job["state"] == "error" and "bisherige Version bleibt" in job["text"]
    assert program.read_text(encoding="utf-8") == "alt" and slim_tools.installed("d2")
    assert not (tools / ".neu" / "d2").exists()


def test_strict_privacy_asks_and_loads_nothing(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("backend.arcx_feed_reader.strict_privacy", lambda: True)
    monkeypatch.setattr(slim_updates, "_ask", lambda tool: pytest.fail("Abfrage trotz strengem Datenschutz"))
    assert slim_updates.detail("d2")["blocked"]
    for call in (lambda: slim_updates.check(["d2"]), lambda: asyncio.run(slim_updates.start({"d2": NEW}))):
        with pytest.raises(ConnectorError) as err:
            call()
        assert err.value.code == "PRIVACY_BLOCKED"


def test_only_the_version_the_user_saw(tools: Path) -> None:
    with pytest.raises(ConnectorError, match="Inzwischen ist 99.0.0"):
        asyncio.run(slim_updates.start({"d2": "98.0.0"}))
    assert not slim_updates._jobs and not tools.exists()


def test_archon_wins_once_it_ships_something_newer(monkeypatch: pytest.MonkeyPatch, tools: Path) -> None:
    (tools / "d2").mkdir(parents=True)
    (tools / "d2" / slim_install.PIN).write_text('{"version": "0.8.0"}', encoding="utf-8")
    assert slim_tools.installed("d2")
    monkeypatch.setitem(slim_install.SOURCES["d2"], "version", "0.9.0")
    assert not slim_tools.installed("d2"), "beim naechsten Lauf holt Archon seine eigene, neuere Version"


def test_one_silent_source_does_not_stop_the_others(monkeypatch: pytest.MonkeyPatch) -> None:
    def ask(tool: str) -> dict:
        if tool == "typst":
            raise OSError("weg")
        return {"version": NEW}

    monkeypatch.setattr(slim_updates, "_ask", ask)
    silent, other = slim_updates.check(["typst", "duckdb"])
    assert "antwortet nicht" in silent["error"] and not silent["update"]
    assert other["update"] and other["latest"] == NEW


@pytest.mark.parametrize("new, old, newer", [
    ("0.10.1", "0.7.1", True), ("1.4.0", "1.4.1-rc.750", False), ("1.4.1", "1.4.1-rc.750", True),
    ("b13885", "b13880", True), ("2.0.1", "2.0.1", False)])
def test_version_order(new: str, old: str, newer: bool) -> None:
    assert slim_updates._is_newer(new, old) is newer


def test_notes_show_only_the_versions_in_between_and_no_pictures(monkeypatch: pytest.MonkeyPatch) -> None:
    releases = [{"tag_name": "v3.0", "body": "zu neu"}, {"tag_name": "v2.0", "body": "Gut ![x](https://fremd/x.png)<img src=y>"},
                {"tag_name": "v1.5", "body": "Vorab", "prerelease": True}, {"tag_name": "v1.0", "body": "alt"}]
    monkeypatch.setattr(slim_updates, "_json", lambda url, headers=None: releases)
    assert slim_updates.notes("d2", "1.0", "2.0") == [{"version": "v2.0", "text": "Gut"}]


def test_image_tools_remember_the_way_back(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setenv("ARCHON_SLIM_BIN", str(tmp_path))
    with pytest.raises(ConnectorError, match="nicht in diesem Docker-Image"):
        slim_updates.image_refs({"qsv": NEW})
    (tmp_path / "qsvlite").write_text("x", encoding="utf-8")
    shipped = slim_install.SOURCES["qsv"]["ref"]
    slim_updates.check(["qsv"])
    assert slim_updates.image_refs({"qsv": NEW}) == {"qsv": "a" * 40}
    assert slim_updates.state("qsv")["installed"] == "16.1.0", "bis zum Neustart laeuft die alte"

    (tmp_path / "qsv.ref").write_text("a" * 40 + "\n", encoding="utf-8")
    here = slim_updates.state("qsv")
    assert (here["installed"], here["previous"]) == (NEW, "16.1.0")
    assert slim_updates.image_refs({"qsv": ""}, back=True) == {"qsv": shipped}


def test_image_tools_need_the_passkey(monkeypatch: pytest.MonkeyPatch) -> None:
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from archon.routers import arcx
    from archon.routers._rbac import forbid_viewer_writes

    sent: list = []
    monkeypatch.setattr(arcx, "require_admin_or_503", lambda request: None)
    monkeypatch.setattr(arcx.host_updater_client, "rebuild_tools", sent.append)
    app = FastAPI()
    app.include_router(arcx.router)
    app.dependency_overrides[forbid_viewer_writes] = lambda: None
    client = TestClient(app)
    assert client.post("/api/aex/updates/install", json={"versions": {"qsv": NEW}}).status_code == 403
    assert client.post("/api/aex/qsv/update/rollback", json={}).status_code == 403
    assert client.post("/api/aex/updates/install", json={"versions": {"../x": NEW}}).status_code == 404
    assert client.get("/api/aex/cost-guard/update").status_code == 404
    assert not sent


# ---------------------------------------------------------------- Host-Updater


@pytest.fixture
def daemon(tmp_path: Path) -> Iterator[ModuleType]:
    spec = importlib.util.spec_from_file_location("daemon_tools", ROOT / "scripts/host_updater_daemon.py")
    assert spec and spec.loader
    module: Any = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    module.REPO_ROOT, module.SECRET = tmp_path, "probe"
    yield module


ENV = b"SCHLUESSEL=geheim\r\nARCHON_SLIM_QSV_REF=" + b"1" * 40 + b"\nLETZTE=ohne Umbruch"


@pytest.mark.parametrize("codes, kept", [([0, 0], False), ([1], True), ([0, 1, 0], True)])
def test_failed_build_restores_the_env(codes: list, kept: bool, daemon: Any, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    (tmp_path / ".env").write_bytes(ENV)
    calls: list = []
    answers = iter(codes)

    def compose(args: list, logs: list) -> int:
        calls.append(args[0])
        return int(next(answers))

    monkeypatch.setattr(daemon, "_compose", compose)
    assert (daemon._rebuild_tools({"qsv": "b" * 40}, []) != 0) is kept
    after = (tmp_path / ".env").read_bytes()
    if kept:
        assert after == ENV and calls in (["build"], ["build", "up", "up"])
    else:
        assert after == b"SCHLUESSEL=geheim\r\nLETZTE=ohne Umbruch\nARCHON_SLIM_QSV_REF=" + b"b" * 40 + b"\n"
    assert [p.name for p in tmp_path.iterdir()] == [".env"]


def test_host_takes_only_known_tools_and_commits(daemon: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    jobs: list = []
    monkeypatch.setattr(daemon, "_run_update_job", lambda action, refs=None: jobs.append((action, refs)))
    server = daemon.ThreadingHTTPServer(("127.0.0.1", 0), daemon.Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

    def call(payload: dict, secret: bytes = b"probe") -> int:
        body, ts = json.dumps(payload).encode(), str(int(time.time()))
        sig = hmac.new(secret, f"{ts}.".encode() + body, hashlib.sha256).hexdigest()
        req = urllib.request.Request(f"http://127.0.0.1:{server.server_port}/rebuild-tools", data=body, method="POST",
                                     headers={"X-Archon-Timestamp": ts, "X-Archon-Signature": sig})
        try:
            with opener.open(req, timeout=10) as resp:
                return int(resp.status)
        except urllib.error.HTTPError as exc:
            return exc.code

    try:
        good = {"refs": {"llama-cpp": "c" * 40}}
        assert call(good, b"falsch") == 403
        for bad in ({}, {"refs": {"qsv": "main"}}, {"refs": {"qsv": "c" * 40 + "\nX=1"}}, {"refs": {"archon": "c" * 40}}):
            assert call(bad) == 400, bad
        assert call(good) == 202
        assert call(good) == 409, "zwei Klicks starten nie zwei Baue"
    finally:
        server.shutdown()
        server.server_close()
    assert jobs == [("rebuild-tools", {"llama-cpp": "c" * 40})]
    assert set(daemon.TOOL_REFS) == set(slim_install.BUILT)
    assert all(re.fullmatch(r"ARCHON_SLIM_[A-Z_]+_REF", key) for key in daemon.TOOL_REFS.values())
