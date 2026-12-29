"""Avatare der Agenten: Zuordnung ist festgehalten, der Abgleich überschreibt gewählte Bilder nicht.

Am 29.12.2026 hat der Profil-Abgleich alle profile.yaml mit einem alten Projektstand überschrieben.
Die Zuordnung in avatar_zuordnung.json nur mit Michaels ausdrücklicher Zustimmung ändern.
"""

import json
from collections import Counter
from pathlib import Path

import pytest
import yaml

import scripts.sync_soul_modes as soul_modes
from scripts.sync_profile_ssot import _write_profile_yaml

ROOT = Path(__file__).resolve().parents[1]
ZUORDNUNG = json.loads((ROOT / "tests" / "avatar_zuordnung.json").read_text(encoding="utf-8"))
STANDARD = "/static/avatars/hermes_default_avatar.png"


@pytest.mark.parametrize("datei", ["agent_profiles.json", "roles.json"])
def test_zuordnung_unveraendert(datei):
    profile = json.loads((ROOT / datei).read_text(encoding="utf-8"))
    ist = {p["id"]: p["avatar"].split("?")[0] for p in profile}
    anders = {pid: (ist.get(pid), soll) for pid, soll in ZUORDNUNG.items() if ist.get(pid) != soll}
    assert not anders, f"Avatare verändert, das braucht Michaels Zustimmung: {anders}"


def test_bilder_vorhanden():
    fehlt = [url for url in ZUORDNUNG.values() if not (ROOT / url.lstrip("/")).is_file()]
    assert not fehlt


def test_kein_bild_doppelt():
    doppelt = {url: n for url, n in Counter(ZUORDNUNG.values()).items() if n > 1 and url != STANDARD}
    assert not doppelt


@pytest.mark.parametrize("ersatzweg", [False, True])
def test_abgleich_laesst_gewaehlten_avatar_stehen(tmp_path, monkeypatch, ersatzweg):
    if ersatzweg:
        monkeypatch.delattr(soul_modes, "write_hermes_profile_yaml")
    pfad = tmp_path / "profile.yaml"
    gewaehlt = "/static/avatars/avatar_010.jpg"
    pfad.write_text(yaml.safe_dump({"avatar": gewaehlt, "avatar_url": gewaehlt}), encoding="utf-8")
    prof = {"id": "test", "name": "Test", "avatar": "/static/avatars/avatar_205.jpg", "avatar_url": "/static/avatars/avatar_205.jpg"}

    _write_profile_yaml(str(tmp_path), prof)

    neu = yaml.safe_load(pfad.read_text(encoding="utf-8"))
    assert (neu["avatar"], neu["avatar_url"]) == (gewaehlt, gewaehlt)
    assert neu["name"] == "Test"


def test_neues_profil_bekommt_avatar_aus_dem_projekt(tmp_path):
    prof = {"id": "test", "name": "Test", "avatar": "/static/avatars/avatar_205.jpg"}
    _write_profile_yaml(str(tmp_path), prof)
    assert yaml.safe_load((tmp_path / "profile.yaml").read_text(encoding="utf-8"))["avatar"] == prof["avatar"]
