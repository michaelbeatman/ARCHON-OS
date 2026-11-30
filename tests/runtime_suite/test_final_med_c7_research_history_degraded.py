"""Final MED C7 (07-05): ``/history`` meldet beschädigte Dossiers als degraded.

Befund: ``research_engine.list_research_history`` verschluckte Lesefehler je
Dossier mit ``except Exception: continue`` OHNE Log/Zaehler; der Router
antwortete trotzdem ``status=success`` ohne ``skipped``.

Kriterium: beschädigte Datei ⇒ ``skipped:[{file,reason}]`` und
``status=degraded``.
"""

from __future__ import annotations

from pathlib import Path

import research_engine
from archon.routers import research as research_router


def _workspace(tmp_path: Path) -> Path:
    research_dir = tmp_path / "ws" / "research"
    research_dir.mkdir(parents=True)
    (research_dir / "20261130-good.md").write_text(
        "# Research Dossier: Gesunder Befund\nInhalt\n", encoding="utf-8"
    )
    # Ungueltiges UTF-8 ⇒ open()/readline() wirft UnicodeDecodeError.
    (research_dir / "20261130-broken.md").write_bytes(b"\xff\xfe\x00defekt")
    return tmp_path / "ws"


def test_engine_reports_skipped_with_reason(tmp_path):
    ws = _workspace(tmp_path)
    report = research_engine.list_research_history_report(str(ws))

    assert len(report["dossiers"]) == 1
    assert report["dossiers"][0]["filename"] == "20261130-good.md"
    assert len(report["skipped"]) == 1
    assert report["skipped"][0]["file"] == "20261130-broken.md"
    assert report["skipped"][0]["reason"], "Grund darf nicht leer sein"


def _patch_app_main(monkeypatch, workspace_dir: str) -> None:
    class _FakeMain:
        SETTINGS_FILE = "ignored-settings.json"

        @staticmethod
        def _load_json(_path, default=None):
            return {"workspace_dir": workspace_dir}

    monkeypatch.setattr(
        "archon.core.provider_registry.get_provider", lambda name: _FakeMain()
    )


def test_router_marks_degraded_and_lists_skipped(tmp_path, monkeypatch):
    ws = _workspace(tmp_path)
    _patch_app_main(monkeypatch, str(ws))

    res = research_router.api_get_research_history()

    assert res["status"] == "degraded"
    assert res["dossiers"] and res["skipped"]
    assert res["skipped"][0]["file"] == "20261130-broken.md"


def test_router_is_success_without_skips(tmp_path, monkeypatch):
    research_dir = tmp_path / "ws" / "research"
    research_dir.mkdir(parents=True)
    (research_dir / "ok.md").write_text("# Research Dossier: Sauber\n", encoding="utf-8")
    _patch_app_main(monkeypatch, str(tmp_path / "ws"))

    res = research_router.api_get_research_history()

    assert res["status"] == "success"
    assert res["skipped"] == []
