"""Desktop-App: Trennung von Programm, Daten und der Docker-Installation."""
from __future__ import annotations

import asyncio
import importlib.util
import subprocess
import sys
from pathlib import Path

import pytest

_SPEC = importlib.util.spec_from_file_location(
    "archon_desktop", Path(__file__).resolve().parents[1] / "apps/desktop/server/archon_desktop.py")
assert _SPEC is not None and _SPEC.loader is not None
_DESKTOP_ORIGIN = str(_SPEC.origin)
desktop = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(desktop)


@pytest.fixture
def program(tmp_path):
    root = tmp_path / "programm"
    (root / "config").mkdir(parents=True)
    (root / "main.py").write_text("alt")
    (root / "config" / "regeln.json").write_text("alt")
    (root / "weg.json").write_text("alt")
    return root


def test_update_ersetzt_code_und_behaelt_eigene_einstellungen(program, tmp_path):
    work = tmp_path / "arbeit"
    work.mkdir()
    desktop.sync_program(program, work, "1")
    (work / "config" / "regeln.json").write_text("eigene")
    (work / "main.py").write_text("verändert")
    (work / "notiz.db").write_text("daten")
    for name in ("main.py", "config/regeln.json"):
        (program / name).write_text("neu")
    (program / "weg.json").unlink()

    assert desktop.sync_program(program, work, "2") == ["config/regeln.json"]
    assert (work / "main.py").read_text() == "neu"
    assert (work / "config" / "regeln.json").read_text() == "eigene"
    assert (work / "notiz.db").read_text() == "daten"
    assert not (work / "weg.json").exists()


def test_unveraenderte_einstellungen_werden_aktualisiert(program, tmp_path):
    work = tmp_path / "arbeit"
    work.mkdir()
    desktop.sync_program(program, work, "1")
    (program / "config" / "regeln.json").write_text("neu")
    assert desktop.sync_program(program, work, "2") == []
    assert (work / "config" / "regeln.json").read_text() == "neu"


def test_neuer_bau_mit_gleicher_version_wird_uebernommen(program, tmp_path):
    work = tmp_path / "arbeit"
    work.mkdir()
    (program / ".bau").write_text("a")
    desktop.sync_program(program, work, "1")
    (program / "main.py").write_text("neu")
    desktop.sync_program(program, work, "1")
    assert (work / "main.py").read_text() == "alt"  # gleicher Bau: nichts zu tun
    (program / ".bau").write_text("b")
    desktop.sync_program(program, work, "1")
    assert (work / "main.py").read_text() == "neu"


def test_port_bleibt_gleich_solange_er_frei_ist(tmp_path):
    first = desktop.open_port(tmp_path)
    port = first.getsockname()[1]
    first.listen()
    other = desktop.open_port(tmp_path)  # belegt: ausweichen, ohne die Wahl zu vergessen
    assert other.getsockname()[1] != port
    other.close()
    first.close()
    again = desktop.open_port(tmp_path)
    assert again.getsockname()[1] == port
    again.close()


@pytest.fixture
def container(tmp_path, monkeypatch):
    """Stellt `docker cp` nach: ein Ordner spielt den Container."""
    root = tmp_path / "container"
    (root / "app" / "config").mkdir(parents=True)
    (root / "app" / "config" / "version.json").write_text("{}")
    (root / "app" / "data").mkdir()

    def copy(path, target, env):
        source = root / path.lstrip("/")
        if source.is_file():
            target.write_bytes(source.read_bytes())
        return source.is_file()

    monkeypatch.setattr(desktop, "_from_container", copy)
    monkeypatch.setattr(desktop.shutil, "which", lambda *a, **k: "docker")
    return root / "app"


def test_aussehen_kommt_aus_docker_und_eigene_aenderungen_bleiben(container, tmp_path):
    data, work = tmp_path / "daten", tmp_path / "arbeit"
    data.mkdir()
    work.mkdir()
    look = container / "data" / "theme_live_overrides.json"
    look.write_text('{"logo": "/static/uploads/logo.png", "x": "/static/uploads/../../geheim.png"}')
    (container / "data" / "auth.db").write_text("geheim")
    (container / "static" / "uploads").mkdir(parents=True)
    (container / "static" / "uploads" / "logo.png").write_bytes(b"bild")

    assert desktop.import_look(data, work, {}) == ["theme_live_overrides.json", "uploads/logo.png"]
    assert (work / "static" / "uploads" / "logo.png").read_bytes() == b"bild"
    assert not (work / "auth.db").exists()
    assert desktop.import_look(data, work, {}) == []

    look.write_text('{"neu": 1}')
    assert desktop.import_look(data, work, {}) == ["theme_live_overrides.json"]
    (work / look.name).write_text('{"in der App": 1}')
    look.write_text('{"neu": 2}')
    assert desktop.import_look(data, work, {}) == []
    assert (work / look.name).read_text() == '{"in der App": 1}'


def test_schluessel_bleiben_und_kaputte_datei_wird_nicht_ersetzt(tmp_path):
    keys = desktop.load_keys(tmp_path)
    assert set(keys) == set(desktop.KEY_NAMES) and len(set(keys.values())) == len(keys)
    assert desktop.load_keys(tmp_path) == keys
    (tmp_path / "schluessel.json").write_text("{")
    with pytest.raises(ValueError):
        desktop.load_keys(tmp_path)
    assert (tmp_path / "schluessel.json").read_text() == "{"


def test_umgebung_des_rechners_wird_nicht_geerbt(tmp_path):
    env = desktop.solo_environment({
        "Path": "bleibt", "HERMES_HOME": "live", "OBSIDIAN_VAULT_PATH": "live", "DOCKER_HOST": "live",
        "OPENAI_API_KEY": "live", "ARCHON_STATE_DB_PATH": "live", "USERPROFILE": "live",
    }, tmp_path, {})
    assert env["Path"] == "bleibt"
    assert "live" not in env.values()


@pytest.mark.parametrize("address, blocked", [
    (("127.0.0.1", 8501), True), (("::1", 5678, 0, 0), True), (("localhost", 20128), True),
    (("omniroute", 80), True), (("127.0.0.1", 11434), False), (("192.0.2.1", 8501), False), ("/tmp/sock", False),
])
def test_docker_installation_ist_gesperrt(address, blocked):
    assert desktop.is_stack_target(address) is blocked


def _request(gate, path="/api/x", query=b"", **headers):
    sent = []

    async def send(message):
        sent.append(message)

    scope = {"type": "http", "path": path, "query_string": query,
             "headers": [(k.encode(), v.encode()) for k, v in {"host": "127.0.0.1:5000", **headers}.items()]}
    asyncio.run(gate(scope, None, send))
    return sent[0]["status"], dict(sent[0]["headers"])


def test_nur_das_app_fenster_kommt_herein():
    async def app(scope, receive, send):
        await send({"type": "http.response.start", "status": 200, "headers": []})

    gate = desktop.DesktopGate(app, "geheim", 5000)
    assert _request(gate)[0] == 403
    assert _request(gate, desktop.START_PATH, b"token=falsch")[0] == 403
    status, headers = _request(gate, desktop.START_PATH, b"token=geheim", host="localhost:5000")
    assert status == 200 and b"SameSite=Strict" in headers[b"set-cookie"]
    # Boot-Token ist einmalig (verhindert Replay ueber /__desktop/start)
    assert _request(gate, desktop.START_PATH, b"token=geheim", host="localhost:5000")[0] == 403
    cookie = "archon_desktop=geheim"
    assert _request(gate, cookie=cookie, host="localhost:5000")[0] == 200
    assert _request(gate, cookie=cookie, host="127.0.0.1:5000")[0] == 200
    assert _request(gate, cookie=cookie, host="boese.example")[0] == 403
    assert _request(gate, cookie="archon_desktop=falsch", host="localhost:5000")[0] == 403


def test_emit_status_schreibt_gueltiges_json_protokoll(capsys):
    import json

    desktop._emit_status("Archon-Dienst startet …")
    out = capsys.readouterr().out.strip()
    assert out.startswith(desktop.STATUS_PREFIX)
    payload = json.loads(out[len(desktop.STATUS_PREFIX):])
    assert payload == {"text": "Archon-Dienst startet …"}


def test_is_container_path_schnellpfad():
    assert desktop.is_container_path("/app/data/state.db") is True
    assert desktop.is_container_path("/opt/hermes/config.yaml") is True
    assert desktop.is_container_path("C:\\Users\\demo\\Documents\\notiz.txt") is False


def test_anbieter_nur_im_einzelplatz_umgeleitet(monkeypatch):
    from backend.agent_router import solo_route

    monkeypatch.delenv("ARCHON_SOLO_MODE", raising=False)
    assert solo_route("omniroute", "free-forever") == ("omniroute", "free-forever")
    monkeypatch.setenv("ARCHON_SOLO_MODE", "1")
    assert solo_route("omniroute", "free-forever")[0] == "local"
    assert solo_route("openai", "gpt-x") == ("openai", "gpt-x")


def test_eingabepruefung_nutzt_im_einzelplatz_das_lokale_modell(monkeypatch):
    from local_security_guard import _classifier_target

    monkeypatch.delenv("ARCHON_SOLO_MODE", raising=False)
    assert _classifier_target("http://omniroute:20128/v1", "m") == ("omniroute", "http://omniroute:20128/v1", "m")
    monkeypatch.setenv("ARCHON_SOLO_MODE", "1")
    provider, url, _ = _classifier_target("http://omniroute:20128/v1", "m")
    assert provider == "ollama" and "omniroute" not in url


def test_container_pfade_sind_fuer_die_app_unsichtbar(tmp_path):
    """Eigener Prozess, weil Audit-Hooks nicht wieder entfernt werden können."""
    root = tmp_path / "opt-data"
    root.mkdir()
    (root / "state.db").write_text("alt")
    probe = f"""
import glob, importlib.util, os, pathlib, sqlite3
spec = importlib.util.spec_from_file_location("d", {_DESKTOP_ORIGIN!r})
d = importlib.util.module_from_spec(spec); spec.loader.exec_module(d)
root = {str(root)!r}
d.CONTAINER_ROOTS = (root.lower(),)
d.isolate_files()
assert not os.path.isdir(root) and not pathlib.Path(root).exists()
assert glob.glob(root + "/*.db") == []
assert os.path.isdir({str(tmp_path)!r})
for access in (lambda: open(root + "/state.db"), lambda: sqlite3.connect(root + "/state.db"),
               lambda: os.makedirs(root + "/neu"), lambda: os.listdir(root)):
    try:
        access()
    except (FileNotFoundError, sqlite3.OperationalError):
        continue
    raise SystemExit("Zugriff war möglich")
"""
    result = subprocess.run([sys.executable, "-c", probe], capture_output=True, text=True, timeout=30)
    assert result.returncode == 0, result.stdout + result.stderr
