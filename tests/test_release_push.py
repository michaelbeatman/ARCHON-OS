"""Veroeffentlichen: nur Auswahl aus der Vorschau, nie geschuetzte Dateien, sauberer Rueckweg."""
from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

from backend import release_push as rp


def _git(cwd: Path, *args: str) -> str:
    cmd = ["git", "-c", "user.name=t", "-c", "user.email=t@example.org", "-c", "commit.gpgsign=false", *args]
    return subprocess.run(cmd, cwd=cwd, check=True, capture_output=True, text=True, encoding="utf-8").stdout.strip()


class Repo:
    def __init__(self, tmp: Path) -> None:
        self.origin, self.work = tmp / "origin.git", tmp / "work"
        _git(tmp, "init", "-q", "--bare", "-b", "main", str(self.origin))
        _git(tmp, "clone", "-q", str(self.origin), str(self.work))
        self.write("config/version.json", "v1")
        self.write("app.py", "alt")
        self.write("agent_profiles.json", "oeffentlich")
        _git(self.work, "add", "-A")
        _git(self.work, "commit", "-qm", "start")
        _git(self.work, "push", "-q", "origin", "HEAD:main")
        _git(self.work, "checkout", "-q", "-b", "arbeit")
        self.fail_push = False

    def write(self, path: str, text: str) -> None:
        target = self.work / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text, encoding="utf-8")

    def run(self, args: list[str], timeout: int = 60) -> dict:
        if self.fail_push and args[0] == "push":
            return {"success": False, "stdout": "", "stderr": "abgelehnt", "returncode": 1}
        cmd = ["git", "-c", "user.name=t", "-c", "user.email=t@example.org", "-c", "commit.gpgsign=false", *args]
        done = subprocess.run(cmd, cwd=self.work, capture_output=True, text=True, encoding="utf-8", timeout=timeout)
        return {"success": done.returncode == 0, "stdout": done.stdout.strip(), "stderr": done.stderr.strip()}

    def preview(self) -> dict:
        return rp.build_preview(self.run, str(self.work))

    def publish(self, files: list[str], preview_id: str | None = None, version: str = "v2") -> dict:
        def prepare() -> tuple[str, str]:
            self.write("config/version.json", version)
            return "v1", version

        return rp.publish(
            self.run, str(self.work), files=files,
            preview_id=self.preview()["preview_id"] if preview_id is None else preview_id,
            prepare=prepare, sync_pins=lambda: False, current_version="v1", planned_version=version,
        )

    def online(self, *args: str) -> list[str]:
        return _git(self.origin, *args).splitlines()

    def status(self) -> list[str]:
        return sorted(line.strip() for line in _git(self.work, "status", "--porcelain").splitlines())


@pytest.fixture()
def repo(tmp_path: Path) -> Repo:
    return Repo(tmp_path)


@pytest.mark.parametrize("path", [
    ".env", ".env.local", "agent_profiles.json", "Config/Org_Hierarchy.json", "config\\permission_gates.json",
    "config/usecase_catalog_state.json", "config/ceo_inbox.json", "settings.json", "CLAUDE.md",
    ".claude/settings.json", ".serena/project.yml", "data/privacy_routing.json", "sub/geheim.pem",
    "distribution-intern/plan.md", "x/agent_os.db",
])
def test_geschuetzte_dateien(path: str):
    assert rp.is_protected(path)


@pytest.mark.parametrize("path", [".env.example", "app.py", "backend/data_store.py", "tests/fixtures/settings.json",
                                  "config/kanban_meta.example.json", "config/version.json", "hermes-plugins/.gitignore"])
def test_normale_dateien(path: str):
    assert not rp.is_protected(path)


def test_vorschau_zeigt_auswahl_schutz_ziel_und_commits(repo: Repo):
    repo.write("fertig.py", "x")
    _git(repo.work, "add", "fertig.py")
    _git(repo.work, "commit", "-qm", "fertige arbeit")
    repo.write("app.py", "neu")
    repo.write("agent_profiles.json", "privat")
    repo.write("notiz ä.txt", "neu")
    seen = repo.preview()
    assert [(f["path"], f["new"]) for f in seen["files"]] == [("app.py", False), ("notiz ä.txt", True)]
    assert seen["protected"] == ["agent_profiles.json"]
    assert (seen["branch"], seen["target"]) == ("arbeit", "GitHub origin/main")
    assert seen["commits"][0].endswith("fertige arbeit") and seen["commit_files"] == ["fertig.py"]
    assert seen["blockers"] == []


def test_nur_auswahl_landet_online(repo: Repo):
    repo.write("app.py", "neu")
    repo.write("agent_profiles.json", "privat")
    repo.write("notiz.txt", "nicht gewählt")
    _git(repo.work, "tag", "rueckweg-lokal")
    done = repo.publish(["app.py"])
    assert done["status"] == "success"
    assert repo.online("show", "--name-only", "--format=", "main") == ["app.py", "config/version.json"]
    assert repo.online("show", "main:agent_profiles.json") == ["oeffentlich"]
    assert repo.online("tag") == ["v2"], "lokale Tags bleiben lokal"
    assert repo.status() == ["?? notiz.txt", "M agent_profiles.json"]


@pytest.mark.parametrize("path", ["agent_profiles.json", "gibt_es_nicht.txt"])
def test_verbotene_auswahl_wird_abgelehnt(repo: Repo, path: str):
    repo.write("agent_profiles.json", "privat")
    with pytest.raises(rp.ReleaseError) as err:
        repo.publish([path])
    assert err.value.status == "forbidden_files"
    assert repo.online("tag") == []


def test_ohne_oder_mit_alter_vorschau_passiert_nichts(repo: Repo):
    repo.write("app.py", "neu")
    old = repo.preview()["preview_id"]
    repo.write("app.py", "nach der vorschau geändert")
    for preview_id, status in (("", "preview_required"), (old, "preview_outdated")):
        with pytest.raises(rp.ReleaseError) as err:
            repo.publish(["app.py"], preview_id)
        assert err.value.status == status
    assert repo.online("log", "--format=%s", "main") == ["start"]


def test_geschuetzte_datei_in_altem_commit_sperrt(repo: Repo):
    """Auch wenn ein späterer Commit sie wieder zurücknimmt: die Historie wäre öffentlich."""
    repo.write("agent_profiles.json", "privat")
    _git(repo.work, "commit", "-qam", "versehen")
    repo.write("agent_profiles.json", "oeffentlich")
    _git(repo.work, "commit", "-qam", "zurueck")
    assert "agent_profiles.json" in repo.preview()["blockers"][0]
    with pytest.raises(rp.ReleaseError) as err:
        repo.publish([])
    assert err.value.status == "blocked"


def test_vorgemerkte_fremde_datei_sperrt(repo: Repo):
    repo.write("app.py", "neu")
    repo.write("geheim.txt", "x")
    _git(repo.work, "add", "geheim.txt")
    with pytest.raises(rp.ReleaseError, match="geheim.txt"):
        repo.publish(["app.py"])


def test_neuere_commits_auf_github_sperren(repo: Repo, tmp_path: Path):
    _git(tmp_path, "clone", "-q", str(repo.origin), "andere")
    (tmp_path / "andere/x.txt").write_text("x", encoding="utf-8")
    _git(tmp_path / "andere", "add", "-A")
    _git(tmp_path / "andere", "commit", "-qm", "von woanders")
    _git(tmp_path / "andere", "push", "-q", "origin", "HEAD:main")
    repo.write("app.py", "neu")
    with pytest.raises(rp.ReleaseError, match="neuere Commits"):
        repo.publish(["app.py"])


def test_fehlgeschlagener_push_stellt_alles_wieder_her(repo: Repo):
    repo.write("app.py", "neu")
    repo.write("agent_profiles.json", "privat")
    repo.write("neu.txt", "neu")
    before, head = repo.status(), _git(repo.work, "rev-parse", "HEAD")
    repo.fail_push = True
    with pytest.raises(rp.ReleaseError, match="abgelehnt"):
        repo.publish(["app.py", "neu.txt"])
    assert (repo.status(), _git(repo.work, "rev-parse", "HEAD"), _git(repo.work, "tag")) == (before, head, "")
    assert (repo.work / "config/version.json").read_text(encoding="utf-8") == "v1"
    assert (repo.work / "agent_profiles.json").read_text(encoding="utf-8") == "privat"
    repo.fail_push = False
    assert repo.publish(["app.py"])["status"] == "success", "zweiter Versuch mit derselben Version geht"


def test_vorhandene_version_und_leere_veroeffentlichung(repo: Repo):
    assert repo.publish([], version="v1")["status"] == "nothing_to_commit"
    _git(repo.work, "tag", "v2")
    repo.write("app.py", "neu")
    with pytest.raises(rp.ReleaseError, match="gibt es schon"):
        repo.publish(["app.py"])


def test_kein_weg_am_schutz_vorbei():
    root = Path(rp.__file__).resolve().parents[1]
    updater = (root / "backend/system_updater.py").read_text(encoding="utf-8")
    daemon = (root / "scripts/host_updater_daemon.py").read_text(encoding="utf-8")
    assert '["add", "-A"]' not in updater and '"--tags"' not in updater
    assert '"push", "origin"' not in updater + daemon


def _host_mode(monkeypatch):
    from backend import host_updater_client as client
    from backend import system_updater

    calls: list[tuple[str, dict]] = []
    monkeypatch.setattr(system_updater, "_has_git_repo", lambda: False)
    monkeypatch.setattr(client, "probe_host_updater", lambda: True)
    monkeypatch.setattr(client, "_signed_post", lambda path, payload, timeout=8.0: calls.append((path, payload)) or {"status": "success"})
    return client, calls


def test_im_container_nur_mit_passkey(monkeypatch):
    from types import SimpleNamespace

    from fastapi import HTTPException

    client, calls = _host_mode(monkeypatch)
    request = SimpleNamespace(state=SimpleNamespace(user_id="admin"), headers={})
    assert client.push_preview()["passkey_required"] is True
    with pytest.raises(HTTPException) as err:
        client.push_release(request, {"files": ["app.py"], "preview_id": "x"})
    assert err.value.status_code == 403
    assert [path for path, _ in calls] == ["/push-preview"], "ohne Passkey geht nichts an den Host"


def test_host_updater_nutzt_den_geprueften_weg(tmp_path: Path):
    """Echter Aufruf ueber HTTP mit Signatur: ohne Berechtigung kommt eine klare Absage."""
    import hashlib
    import hmac
    import importlib.util
    import json
    import threading
    import time
    import urllib.error
    import urllib.request

    root = Path(rp.__file__).resolve().parents[1]
    spec = importlib.util.spec_from_file_location("daemon_probe", root / "scripts/host_updater_daemon.py")
    daemon = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(daemon)
    daemon.SECRET = "probe"
    seen: list[tuple[str, bytes]] = []
    daemon._run_release = lambda flag, body=b"": seen.append((flag, body)) or {"status": "forbidden"}
    server = daemon.ThreadingHTTPServer(("127.0.0.1", 0), daemon.Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        def call(path: str, secret: bytes) -> dict:
            body, ts = b'{"files": []}', str(int(time.time()))
            sig = hmac.new(secret, f"{ts}.".encode() + body, hashlib.sha256).hexdigest()
            req = urllib.request.Request(f"http://127.0.0.1:{server.server_port}{path}", data=body, method="POST",
                                         headers={"X-Archon-Timestamp": ts, "X-Archon-Signature": sig})
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
            with opener.open(req, timeout=10) as resp:
                return json.loads(resp.read())

        with pytest.raises(urllib.error.HTTPError):
            call("/push", b"falsch")
        assert call("/push-preview", b"probe") == call("/push", b"probe") == {"status": "forbidden"}
    finally:
        server.shutdown()
        server.server_close()
    assert seen == [("--push-preview", b'{"files": []}'), ("--push", b'{"files": []}')]
