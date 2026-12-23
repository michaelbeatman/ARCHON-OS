"""Laufende Daten ueberleben den Pull, der sie aus Git herausnimmt."""
from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

from utils.runtime_files import RUNTIME_FILES, keep_runtime_files

ROOT = Path(__file__).resolve().parents[1]
INBOX = "config/ceo_inbox.json"


def _git(cwd: Path, *args: str) -> str:
    cmd = ["git", "-c", "user.name=t", "-c", "user.email=t@example.org", "-c", "commit.gpgsign=false", *args]
    return subprocess.run(cmd, cwd=cwd, check=True, capture_output=True, text=True).stdout


@pytest.fixture()
def clone(tmp_path: Path) -> Path:
    origin = tmp_path / "origin"
    (origin / "config").mkdir(parents=True)
    _git(origin, "init", "-q", "-b", "main")
    (origin / INBOX).write_text("alt", encoding="utf-8")
    _git(origin, "add", "-A")
    _git(origin, "commit", "-qm", "alt")
    _git(tmp_path, "clone", "-q", str(origin), "clone")
    _git(origin, "rm", "-q", INBOX)
    _git(origin, "commit", "-qm", "raus")
    return tmp_path / "clone"


def test_pull_ohne_schutz_loescht_die_datei(clone: Path):
    _git(clone, "pull", "-q", "--rebase", "origin", "main")
    assert not (clone / INBOX).exists()


def test_pull_mit_schutz_behaelt_die_datei(clone: Path):
    with keep_runtime_files(str(clone)):
        _git(clone, "pull", "-q", "--rebase", "origin", "main")
    assert (clone / INBOX).read_text(encoding="utf-8") == "alt"


def test_neuer_stand_wird_nicht_ueberschrieben(clone: Path):
    with keep_runtime_files(str(clone)):
        (clone / INBOX).write_text("neu", encoding="utf-8")
    assert (clone / INBOX).read_text(encoding="utf-8") == "neu"


def test_geaenderte_datei_ueberlebt_stash_und_pull(clone: Path):
    """Ablauf aus apply_update: Stash, Pull, Stash zurueck, bei Konflikt verwerfen."""
    (clone / INBOX).write_text("geaendert", encoding="utf-8")
    with keep_runtime_files(str(clone)):
        _git(clone, "stash", "push", "-q", "-u")
        _git(clone, "pull", "-q", "--rebase", "origin", "main")
        subprocess.run(["git", "stash", "pop"], cwd=clone, check=False, capture_output=True)
        subprocess.run(["git", "stash", "drop"], cwd=clone, check=False, capture_output=True)
    assert (clone / INBOX).read_text(encoding="utf-8") == "geaendert"


def test_alle_pulls_sind_geschuetzt_und_dateien_ignoriert():
    updater = (ROOT / "backend/system_updater.py").read_text(encoding="utf-8")
    assert "@keep_runtime_files(WORKSPACE_DIR)\ndef apply_update(" in updater
    # Das Veroeffentlichen holt nichts mehr selbst, es bleibt nur der Pull im Update.
    assert updater.count('"pull"') == 1
    daemon = (ROOT / "scripts/host_updater_daemon.py").read_text(encoding="utf-8")
    assert daemon.count('"pull"') == daemon.count("with keep_runtime_files(") == 1
    ignored = (ROOT / ".gitignore").read_text(encoding="utf-8").splitlines()
    assert set(RUNTIME_FILES) <= set(ignored)
