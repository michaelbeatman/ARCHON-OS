"""WELLE-20: Der Anker-Schreibpfad darf nicht bei jedem Anker die ganze Datei parsen.

Aus dem Scan: `FileAnchorStore.write()` (und `read()`) riefen `_lines()` auf —
ein vollständiges JSON-Parse der gesamten Ankerdatei. Gemessen: 57.412 Zeilen,
0,95 s **nur für den Dup-Check**. Da jeder Settings-Read einen Audit-Eintrag
auslöst und dieser wieder einen Anker schreibt, wuchs die Latenz (und die Datei)
quadratisch. Jetzt führt der Store einen inkrementellen Index
(merkle_root -> Eintrag), der nur bei geänderter Dateigröße/mtime die neu
angehängten Bytes nachliest.
"""

from __future__ import annotations

import json

import pytest


def _store(tmp_path):
    from backend.event_ledger import FileAnchorStore

    return FileAnchorStore(tmp_path / "anchor.jsonl")


def test_welle_20_schreibpfad_ohne_vollsatz_parse(tmp_path, monkeypatch):
    """Der SCHREIBPFAD darf den Vollsatz-Parse nicht mehr nutzen (WELLE-20).

    Der Lesepfad darf und muss dagegen frisch lesen: Verifikation darf nie auf
    einem (Groesse, mtime)-Cache beruhen, sonst bleiben Manipulationen mit
    gleicher Dateigroesse unsichtbar (siehe test_m112_event_ledger).
    """
    store = _store(tmp_path)
    echt = store._lines
    wache = {"an": True}

    def _wache():
        if wache["an"]:
            raise AssertionError(
                "_lines() im Schreibpfad = vollständiger Dateiparse je Anker (WELLE-20)"
            )
        return echt()

    monkeypatch.setattr(store, "_lines", _wache)

    for i in range(25):
        store.write(f"{i:064x}", i, i + 1, 1)

    wache["an"] = False  # Lesepfad darf frisch lesen (Verifikation)
    for i in range(25):
        assert store.read(f"{i:064x}") == str(store.path), "Index findet geschriebenen Anker nicht"
    assert store.read("f" * 64) is None, "unbekannter Root darf nicht gefunden werden"


def test_welle_20_index_ist_korrekt_und_erkennt_duplikate(tmp_path):
    store = _store(tmp_path)
    root_a = "a" * 64
    root_b = "b" * 64

    store.write(root_a, 1, 2, 2)
    store.write(root_a, 1, 2, 2)  # identischer Root: idempotent, keine zweite Zeile
    store.write(root_b, 3, 4, 2)

    zeilen = [z for z in store.path.read_text(encoding="utf-8").splitlines() if z.strip()]
    assert len(zeilen) == 2, "identischer Merkle-Root wurde doppelt angehängt"
    assert store.read(root_a) == str(store.path)
    assert store.read(root_b) == str(store.path)


def test_welle_20_externer_append_wird_nachgezogen(tmp_path):
    """Ein anderer Prozess hängt direkt an — Größe/mtime müssen das erkennen."""
    store = _store(tmp_path)
    root_a = "c" * 64
    store.write(root_a, 1, 2, 2)
    assert store.read(root_a) == str(store.path)

    root_b = "d" * 64
    with open(store.path, "a", encoding="utf-8") as fh:
        fh.write(json.dumps({"merkle_root": root_b, "first_event_id": 3, "last_event_id": 4}) + "\n")

    assert store.read(root_b) == str(store.path), "extern angehängter Anker wurde nicht erkannt"


def test_welle_20_truncate_baut_index_neu_auf(tmp_path):
    """Nach einer Rotation/Truncate darf kein veralteter Index weiterleben."""
    store = _store(tmp_path)
    store.write("e" * 64, 1, 2, 2)

    store.path.write_text(
        json.dumps({"merkle_root": "f" * 64, "first_event_id": 9, "last_event_id": 9}) + "\n",
        encoding="utf-8",
    )

    assert store.read("f" * 64) == str(store.path), "neu aufgebaute Datei nicht indexiert"
    assert store.read("e" * 64) is None, "veralteter Index-Eintrag überlebte die Truncate"


def test_welle_20_worm_modus_bleibt_unveraendert(tmp_path):
    from backend.event_ledger import FileAnchorStore

    store = FileAnchorStore(tmp_path / "anchor.jsonl", worm=True)
    root = "1" * 64
    name = store.write(root, 1, 2, 2)

    assert store.read(root) == name
    assert store.read("2" * 64) is None
    assert not (tmp_path / "anchor.jsonl").exists(), "WORM-Modus darf die JSONL-Datei nicht anlegen"
