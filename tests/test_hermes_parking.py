"""Inaktiv in Archon heisst: Hermes laedt das Profil nicht (Marke gateway.parked)."""
import json
import sys

import pytest

from archon.core import hermes_parking, profiles_ssot


@pytest.fixture
def umgebung(tmp_path, monkeypatch):
    base = tmp_path / "profiles"
    for pid in ("default", "anna", "bert"):
        (base / pid).mkdir(parents=True)
        (base / pid / "state.db").write_bytes(b"daten")
    ssot = tmp_path / "agent_profiles.json"
    ssot.write_text(json.dumps([
        {"id": "default", "status": "inactive"},
        {"id": "anna", "status": "inactive"},
        {"id": "bert", "status": "active"},
        {"id": "ohne_ordner", "status": "inactive"},
        {"id": "../flucht", "status": "inactive"},
    ]), encoding="utf-8")
    monkeypatch.setattr(hermes_parking, "CONTAINER_PROFILES", str(base))
    monkeypatch.setattr(profiles_ssot, "APP_ROOT", str(tmp_path))
    monkeypatch.setattr(profiles_ssot, "MEMORY_DIR", str(tmp_path))
    return base


def _geparkt(base):
    return sorted(p.parent.name for p in base.rglob("gateway.parked"))


def _setze(pid, status):
    def mutator(profile):
        for eintrag in profile:
            if eintrag["id"] == pid:
                eintrag["status"] = status
        return True

    assert profiles_ssot.mutate_agent_profiles_ssot(mutator)


def test_start_parkt_nur_inaktive_und_nie_default(umgebung):
    hermes_parking.sync_parked_profiles_on_startup(profiles_ssot.get_agent_profiles_ssot_path())
    assert _geparkt(umgebung) == ["anna"]
    assert not (umgebung / "ohne_ordner").exists()


def test_statuswechsel_parkt_und_gibt_ohne_datenverlust_frei(umgebung):
    _setze("bert", "inactive")
    assert _geparkt(umgebung) == ["anna", "bert"]
    _setze("anna", "active")
    _setze("bert", "standby")
    assert _geparkt(umgebung) == []
    assert (umgebung / "anna" / "state.db").read_bytes() == b"daten"


def test_von_hand_gestopptes_profil_bleibt_gestoppt(umgebung):
    (umgebung / "bert" / "gateway.parked").write_text("", encoding="utf-8")
    _setze("bert", "active")
    assert _geparkt(umgebung) == ["anna", "bert"]


def test_explizite_fremde_datei_beruehrt_hermes_nicht(umgebung, tmp_path):
    fremd = tmp_path / "kopie.json"
    fremd.write_text(json.dumps([{"id": "bert", "status": "inactive"}]), encoding="utf-8")
    profiles_ssot.mutate_agent_profiles_ssot(lambda p: True, path=str(fremd))
    assert _geparkt(umgebung) == []


def test_fehlender_hermes_ordner_ist_kein_fehler(umgebung, tmp_path):
    assert hermes_parking.sync_parked_profiles([{"id": "anna"}], base=str(tmp_path / "weg")) == (0, 0)


def test_gesamtspeichern_gleicht_ab(umgebung, tmp_path, monkeypatch):
    from archon.core import profiles

    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(profiles, "APP_ROOT", str(tmp_path))
    monkeypatch.setattr(profiles, "MEMORY_DIR", str(tmp_path))
    monkeypatch.setattr(profiles, "_sync_hermes_profile_files", lambda _liste: None)
    profiles.save_all_agent_profiles([{"id": "anna", "status": "active"}, {"id": "bert", "status": "inactive"}])
    assert _geparkt(umgebung) == ["bert"]


def test_eigener_hermes_des_nutzers_ist_nie_das_ziel():
    erwartet = "" if sys.platform == "win32" else "/opt/data/profiles"
    assert hermes_parking.CONTAINER_PROFILES == erwartet
