"""Modell, Avatar und Status ueberleben fremde Dateibesitzer.

Befund 22.12.2026: Der Hermes-Container uebereignet beim Start alle Dateien unter
``.hermes/profiles`` an uid 10000. ARCHON-OS (uid 1000) darf sie dann nicht mehr
in place ueberschreiben, wohl aber ersetzen (Ordner sind beschreibbar). Die
Einzel-Endpunkte loggten nur eine Warnung und meldeten trotzdem Erfolg; beim
Lesen gewann die alte profile.yaml.

Nachgestellt wird das ueber ein ``open``, das In-place-Schreiben auf die
vorhandenen Profil-Dateien verweigert — unabhaengig von Plattform und Nutzer.
"""
from __future__ import annotations

import base64
import builtins
import json
import os
import sys
from types import SimpleNamespace

import pytest
import yaml
from fastapi import HTTPException

import api_provider
from archon.core import orchestration, profiles, profiles_ssot
from archon.routers import hermes_config, hermes_profiles
from scripts import sync_soul_modes

PID = "coder"
PNG = "data:image/png;base64," + base64.b64encode(b"\x89PNG\r\n\x1a\nbild").decode()


@pytest.fixture
def fremde_dateien(tmp_path, monkeypatch):
    base = tmp_path / "profiles"
    pdir = base / PID
    pdir.mkdir(parents=True)
    alt = {"name": "Coder", "model": "alt/modell", "provider": "alt", "avatar": "/static/avatars/avatar_001.jpg"}
    (pdir / "profile.yaml").write_text(yaml.safe_dump(alt), encoding="utf-8")
    (pdir / "config.yaml").write_text("model:\n  default: alt/modell\n  provider: alt\nextra: bleibt\n", encoding="utf-8")
    for name in ("SOUL.md", "SOUL_COMPACT.md", "SOUL_PRO.md", "SOUL_FULL.md"):
        (pdir / name).write_text("alt\n", encoding="utf-8")
    data = tmp_path / "data"
    data.mkdir()
    ssot = data / "agent_profiles.json"
    ssot.write_text(json.dumps([{"id": PID, "name": "Coder", "status": "inactive"}]), encoding="utf-8")

    monkeypatch.setattr(profiles_ssot, "APP_ROOT", str(tmp_path / "app"))
    monkeypatch.setattr(profiles_ssot, "MEMORY_DIR", str(data))
    monkeypatch.setattr(profiles, "get_hermes_profiles_base_dirs", lambda: [str(base)])
    monkeypatch.setattr(hermes_profiles, "get_hermes_profiles_base_dirs", lambda: [str(base)])
    monkeypatch.setattr(hermes_profiles, "require_admin_or_503", lambda *_a, **_k: None)
    monkeypatch.setattr(hermes_profiles, "api_get_hermes_profiles", lambda *_a, **_k: [{"id": PID, "name": "Coder"}])
    monkeypatch.setattr(hermes_profiles, "OPT_DATA_DIR", str(tmp_path / "kein_opt"))
    monkeypatch.setattr(profiles, "avatars_dir", lambda: str(tmp_path / "avatars"))
    monkeypatch.setattr(api_provider, "profile_config_path", lambda *_a, **_k: str(pdir / "config.yaml"))

    gesperrt = {os.path.realpath(p) for p in pdir.iterdir()}
    echt = builtins.open

    def _open(file, mode="r", *args, **kwargs):
        if isinstance(file, (str, os.PathLike)) and set(mode) & set("wa+") and os.path.realpath(file) in gesperrt:
            raise PermissionError(13, "Permission denied", str(file))
        return echt(file, mode, *args, **kwargs)

    monkeypatch.setattr(builtins, "open", _open)
    return SimpleNamespace(pdir=pdir, data=data, tmp=tmp_path)


def _yaml(path):
    return yaml.safe_load(path.read_text(encoding="utf-8"))


def _modell_setzen():
    req = hermes_profiles.SetProfileModelRequest(provider="openrouter", model="neu/modell")
    return hermes_profiles.api_set_hermes_profile_model(SimpleNamespace(), PID, req)


def _ersetzen_verbieten(monkeypatch):
    def _nein(*_a, **_k):
        raise PermissionError(13, "Permission denied")

    monkeypatch.setattr(os, "replace", _nein)


def test_modell_kommt_in_beiden_dateien_an(fremde_dateien):
    antwort = _modell_setzen()
    assert antwort["status"] == "ok"
    assert _yaml(fremde_dateien.pdir / "profile.yaml")["model"] == "neu/modell"
    cfg = _yaml(fremde_dateien.pdir / "config.yaml")
    assert cfg["model"]["default"] == "neu/modell"
    assert cfg["extra"] == "bleibt"


def test_modell_meldet_fehler_statt_scheinerfolg(fremde_dateien, monkeypatch):
    _ersetzen_verbieten(monkeypatch)
    antwort = _modell_setzen()
    assert getattr(antwort, "status_code", 200) == 500
    assert _yaml(fremde_dateien.pdir / "profile.yaml")["model"] == "alt/modell"


def test_avatar_kommt_an(fremde_dateien):
    antwort = hermes_profiles.api_upload_hermes_profile_avatar(SimpleNamespace(), PID, {"image": PNG})
    assert antwort["status"] == "success"
    assert _yaml(fremde_dateien.pdir / "profile.yaml")["avatar"] == antwort["avatar_url"]


def test_avatar_meldet_fehler_statt_scheinerfolg(fremde_dateien, monkeypatch):
    monkeypatch.setattr(hermes_profiles, "materialize_data_uri_avatar", lambda *_a: "/static/avatars/custom_coder.png")
    _ersetzen_verbieten(monkeypatch)
    with pytest.raises(HTTPException) as exc:
        hermes_profiles.api_upload_hermes_profile_avatar(SimpleNamespace(), PID, {"image": PNG})
    assert exc.value.status_code == 500


def test_status_kommt_an(fremde_dateien, monkeypatch):
    for name in ("save_all_agent_profiles", "invalidate_paperclip_agents_cache"):
        monkeypatch.setitem(hermes_profiles._DEPS, name, lambda *_a, **_k: None)
    body = hermes_profiles.ProfileStatusUpdate(status="standby")
    hermes_profiles.api_update_hermes_profile_status(SimpleNamespace(), PID, body)
    assert _yaml(fremde_dateien.pdir / "profile.yaml")["status"] == "standby"


def test_soul_sync_schreibt_und_ueberspringt_gesperrten_nebenordner(fremde_dateien, monkeypatch):
    neben = fremde_dateien.tmp / "neben"
    neben.mkdir()
    echt = os.access
    monkeypatch.setattr(os, "access", lambda p, m, **k: False if str(p) == str(neben) else echt(p, m, **k))
    text = sync_soul_modes.sync_single_agent_capabilities_to_soul(
        PID, {"id": PID, "name": "Coder", "person_name": "Cora", "avatar": "/static/avatars/avatar_010.jpg"},
        base_dirs=[str(neben), str(fremde_dateien.pdir.parent)], lang="de",
    )
    assert text
    assert (fremde_dateien.pdir / "SOUL.md").read_text(encoding="utf-8").strip() == text
    assert _yaml(fremde_dateien.pdir / "profile.yaml")["avatar"] == "/static/avatars/avatar_010.jpg"
    assert list(neben.iterdir()) == []


@pytest.mark.skipif(sys.platform == "win32", reason="POSIX-Dateirechte")
def test_ersetzte_datei_bleibt_fuer_hermes_lesbar(tmp_path):
    from archon.core.profile_files import write_text_atomic

    neu, alt = tmp_path / "neu.yaml", tmp_path / "alt.yaml"
    alt.write_text("x", encoding="utf-8")
    alt.chmod(0o664)
    write_text_atomic(str(neu), "a")
    write_text_atomic(str(alt), "a")
    assert neu.stat().st_mode & 0o777 == 0o644
    assert alt.stat().st_mode & 0o777 == 0o664


def test_keine_direkten_schreibzugriffe_mehr_auf_profil_dateien():
    """Regressionsschutz fuer die uebrigen Schreibstellen."""
    import inspect

    for modul, namen in ((hermes_profiles, ("py_path", "cfg_path")), (hermes_config, ("def_prof_cfg", "prof_yaml", "target_path")),
                         (orchestration, ("ypath",))):
        quelle = inspect.getsource(modul)
        for name in namen:
            assert f'open({name}, "w"' not in quelle, f"{modul.__name__}: {name}"
