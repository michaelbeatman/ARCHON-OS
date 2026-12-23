"""Ein abgelaufener Skill-Index darf keine Anfrage aufhalten.

Der Rundgang ueber den Windows-Mount dauert im Container rund 8 s. Frueher lief
er alle 300 s in der Anfrage des Nutzers (Agenten-Kader: 13 s am 23.12.2026).
"""
import threading
import time

import pytest

from archon.core import skill_index


@pytest.fixture
def langsamer_scan(tmp_path, monkeypatch):
    """Skill-Ordner, dessen Rundgang erst nach ``frei.set()`` weiterlaeuft."""
    (tmp_path / "roots" / "neu").mkdir(parents=True)
    (tmp_path / "roots" / "neu" / "SKILL.md").write_text("x", encoding="utf-8")
    frei = threading.Event()
    aufrufe = []

    def roots():
        aufrufe.append(threading.current_thread().name)
        frei.wait(5)
        return [str(tmp_path / "roots")]

    monkeypatch.setattr(skill_index, "get_all_skill_search_roots", roots)
    monkeypatch.setattr(skill_index, "_SKILL_INDEX_DISK_PATH", str(tmp_path / "index.json"))
    monkeypatch.setattr(skill_index, "_SKILL_FILE_INDEX", {"alt": "/alt/SKILL.md"})
    monkeypatch.setattr(skill_index, "_SKILL_FILE_INDEX_TIME", time.time() - 301)
    yield frei, aufrufe
    frei.set()
    _warte(lambda: not skill_index._REFRESH_LOCK.locked())


def _warte(bedingung, sekunden=5.0):
    ende = time.time() + sekunden
    while time.time() < ende:
        if bedingung():
            return True
        time.sleep(0.01)
    return False


def test_abgelaufener_index_blockiert_die_anfrage_nicht(langsamer_scan):
    frei, aufrufe = langsamer_scan
    start = time.perf_counter()
    ergebnisse = [skill_index.build_skills_file_index() for _ in range(5)]
    dauer = time.perf_counter() - start

    assert dauer < 1.0
    assert all(e == {"alt": "/alt/SKILL.md"} for e in ergebnisse)
    frei.set()
    assert _warte(lambda: "neu" in skill_index.build_skills_file_index())
    assert len(aufrufe) == 1, "nur ein Rundgang gleichzeitig"


def test_force_wartet_auf_den_frischen_index(langsamer_scan):
    frei, _ = langsamer_scan
    frei.set()
    index = skill_index.build_skills_file_index(force=True)
    assert "neu" in index and "alt" not in index


def test_fehler_im_hintergrund_gibt_den_naechsten_versuch_frei(langsamer_scan, monkeypatch):
    frei, _ = langsamer_scan
    frei.set()

    def kaputt():
        raise RuntimeError("Mount weg")

    gesund = skill_index.get_all_skill_search_roots
    monkeypatch.setattr(skill_index, "get_all_skill_search_roots", kaputt)
    assert skill_index.build_skills_file_index() == {"alt": "/alt/SKILL.md"}
    assert _warte(lambda: not skill_index._REFRESH_LOCK.locked())
    monkeypatch.setattr(skill_index, "get_all_skill_search_roots", gesund)
    assert _warte(lambda: "neu" in skill_index.build_skills_file_index())
