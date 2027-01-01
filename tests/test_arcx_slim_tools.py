"""Schlanke ARCX-Bausteine: wer sie einschalten darf und was sie nicht duerfen."""
from __future__ import annotations

import asyncio
import json
import shutil
from pathlib import Path

import pytest

from backend import arcx_self_service as service
from backend.arcx_local import slim_install, slim_tools


def _copy(tmp_path: Path) -> Path:
    shutil.copytree(service.AEX_ROOT_DIR / "duckdb", tmp_path / "duckdb")
    shutil.copytree(service.AEX_ROOT_DIR / "blood-browser", tmp_path / "blood-browser")
    return tmp_path


def _enabled(root: Path, aex_id: str) -> bool:
    return json.loads((root / aex_id / "arcx.json").read_text(encoding="utf-8"))["enabled"]


def test_every_slim_tool_has_a_block_with_pinned_hashes() -> None:
    assert set(service.activatable()) == set(slim_tools.TOOLS)
    for lock in slim_install.LOCKS.glob("*.txt"):
        assert "--hash=sha256:" in lock.read_text(encoding="utf-8"), lock.name
    for tool, machines in slim_install.DOWNLOADS.items():
        assert set(machines) == {"x86_64", "aarch64"}, tool
        assert all(e["url"].startswith("https://") and len(e["sha256"]) == 64 for entries in machines.values() for e in entries)
    dockerfile = (service.AEX_ROOT_DIR.parents[1] / "Dockerfile").read_text(encoding="utf-8")
    assert all(program in dockerfile or program == "clipen" for program in slim_install.BUILT.values())


@pytest.mark.parametrize("agent", ["default", "executive_decision_architect"])
def test_ceo_and_default_may_switch_on(agent: str, tmp_path: Path) -> None:
    root = _copy(tmp_path)
    assert service.activate(["duckdb"], agent, root_dir=root)["activated"] == ["duckdb"]
    assert _enabled(root, "duckdb")


def test_nobody_else_and_nothing_else(tmp_path: Path) -> None:
    root = _copy(tmp_path)
    assert service.activate(["duckdb"], "growth_hacker_lead", root_dir=root)["status"] == "blocked"
    assert service.activate(["blood-browser", "../duckdb"], "default", root_dir=root)["activated"] == []
    assert not _enabled(root, "duckdb") and not _enabled(root, "blood-browser")
    assert str(service.receipt_for('```arcx_activate\n{"ids": ["duckdb"]}\n```', "qa_test_engineer")).startswith("❌")


def test_strict_privacy_downloads_nothing(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setattr(slim_tools, "_tools_dir", lambda: tmp_path)
    monkeypatch.setattr("backend.arcx_feed_reader.strict_privacy", lambda: True)
    res = asyncio.run(slim_tools.run_aex({"source": "x"}, {"tool": "typst"}, str(tmp_path), node={}))
    assert res["error_code"] == "PRIVACY_BLOCKED" and not list(tmp_path.iterdir())


def test_search_stays_inside_the_workspace() -> None:
    res = asyncio.run(slim_tools.run_aex({"pattern": "root", "path": "/etc"}, {"tool": "ripgrep"}, "/tmp", node={}))
    assert res["error_code"] == "INPUT_INVALID"


def test_agent_tool_path_switches_on_only_for_ceo_and_default(monkeypatch: pytest.MonkeyPatch) -> None:
    from backend.tool_runtime import execute_agent_tool

    monkeypatch.setattr("backend.tool_runtime.enforce_tool_execution", lambda **_kw: {"allowed": True})
    res = asyncio.run(execute_agent_tool(tool_name="arcx_activate", args={"ids": ["duckdb"]}, agent_id="qa_test_engineer"))
    assert res["status"] == "error" and "CEO" in str(res["error"])


def test_wrong_checksum_installs_nothing(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    import io

    entry = {"url": "https://example.com/x", "sha256": "0" * 64, "raw": "bin/x"}
    monkeypatch.setattr(slim_install, "_open", lambda _entry: io.BytesIO(b"fremd"))
    with pytest.raises(Exception, match="Prüfsumme"):
        slim_install.fetch(entry, tmp_path)
    assert not (tmp_path / "bin").exists()


def test_program_missing_in_image_says_so(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setenv("ARCHON_SLIM_BIN", str(tmp_path))
    res = asyncio.run(slim_tools.run_aex({"source": "box(1,1,1)"}, {"tool": "sculta"}, str(tmp_path), node={}))
    assert res["error_code"] == "NOT_INSTALLED"


@pytest.mark.parametrize("tool", ["llama-cpp", "whisper", "piper"])
def test_model_tools_ask_for_the_model(tool: str, tmp_path: Path) -> None:
    inputs = {"prompt": "x", "text": "x", "file_path": __file__}
    res = asyncio.run(slim_tools.run_aex(inputs, {"tool": tool, "model_path": ""}, str(tmp_path), node={}))
    assert res["status"] == "error" and res["error_code"] in ("MODEL_MISSING", "INPUT_INVALID")


@pytest.mark.parametrize("tool, source", [("clipen", 'a = load("/etc/passwd")'), ("clipen", 'a = trace ("x.png")'), ("d2", "x: @/etc/passwd")])
def test_scripts_cannot_pull_in_files(tool: str, source: str) -> None:
    from backend.arcx_local import slim_worker

    with pytest.raises(SystemExit):
        getattr(slim_worker, tool)({"source": source, "output": "/tmp/nichts.svg"}, "/nirgends")


@pytest.mark.parametrize("tool, inputs, settings, code", [
    ("restic", {}, {"repository": "s3:bucket"}, "SETUP_MISSING"),
    ("restic", {}, {"repository": "/tmp/repo"}, "SETUP_MISSING"),
    ("qpdf", {"action": "split", "pages": "3-1", "file_path": __file__}, {}, "INPUT_INVALID"),
    ("pandoc", {"file_path": __file__}, {}, "INPUT_INVALID"),
    ("gitleaks", {"path": "/etc"}, {}, "INPUT_INVALID"),
    ("yt-dlp", {"url": "http://youtube.com/x"}, {}, "INPUT_INVALID"),
])
def test_second_package_refuses_bad_requests(tool: str, inputs: dict, settings: dict, code: str, tmp_path: Path,
                                             monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("backend.arcx_harness.workspace_roots", lambda: [Path(__file__).resolve().parent])
    monkeypatch.setattr("backend.arcx_feed_reader.strict_privacy", lambda: False)
    res = asyncio.run(slim_tools.run_aex(inputs, {"tool": tool, **settings}, str(tmp_path), node={}))
    assert res["error_code"] == code, res


def test_index_skips_hidden_files_and_links_out_of_the_workspace(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from backend.arcx_local import slim_index

    folder = tmp_path / "w"
    folder.mkdir()
    (folder / "a.md").write_text("sichtbar", encoding="utf-8")
    (folder / ".env.txt").write_text("geheim", encoding="utf-8")
    (tmp_path / "aussen.txt").write_text("fremd", encoding="utf-8")
    (folder / "link.txt").symlink_to(tmp_path / "aussen.txt")
    monkeypatch.setattr("backend.arcx_harness.workspace_roots", lambda: [folder])
    found = slim_index.chunks(folder, slim_tools._workspace_path)
    assert [c["text"] for c in found] == ["sichtbar"]
