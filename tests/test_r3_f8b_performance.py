# -*- coding: utf-8 -*-
"""R3/F8b — Negativtests zu D08/HIGH-01 und D08/HIGH-02.

Die Tests erzwingen echte Thread-Grenzen: SQLite-SELECT und Datei-/JSON-/Base64-
Lesen duerfen nicht im Event-Loop ausgefuehrt werden. Sie sind gegen den
Working Tree VOR dem F8b-Fix rot und danach gruen. Keine Gate-Lockerung,
kein Eingriff in tests/conftest.py oder in Dateien ausserhalb der Besitzliste.
"""
from __future__ import annotations

import asyncio
import base64
import builtins
import inspect
import json
import sqlite3
import sys
import threading
import time
import types
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


# ---------------------------------------------------------------------------
# D08/HIGH-01 — Clip-Matrix: SELECT aus dem Event-Loop verbannen
# ---------------------------------------------------------------------------
def test_clip_matrix_loads_source_asset_in_worker_thread(tmp_path, monkeypatch):
    import backend.content_machine as cm

    db = tmp_path / "business.db"
    real_connect = sqlite3.connect

    conn = real_connect(str(db))
    conn.execute("CREATE TABLE content_assets (id TEXT PRIMARY KEY, body TEXT, hook TEXT)")
    conn.execute("INSERT INTO content_assets VALUES (?, ?, ?)", ("src-1", "AUS DER QUELLE: Text", None))
    conn.commit()
    conn.close()

    connect_threads: list[int] = []

    def tracking_connect(*args, **kwargs):
        if "business.db" in str(args[0] if args else ""):
            connect_threads.append(threading.get_ident())
        return real_connect(*args, **kwargs)

    monkeypatch.setattr(sqlite3, "connect", tracking_connect)
    monkeypatch.setattr(cm, "init_content_machine_db", lambda *_a, **_kw: None)
    monkeypatch.setattr(cm, "get_campaign", lambda *_a, **_kw: {
        "id": "camp-1", "title": "Test", "topic": "Thema", "source_notes": "",
    })

    bodies: list[str] = []

    def fake_create_asset(payload, **_kwargs):
        bodies.append(str(payload.get("body") or ""))
        return payload

    monkeypatch.setattr(cm, "create_asset", fake_create_asset)

    async def scenario():
        loop_tid = threading.get_ident()
        result = await cm.generate_video_clip_matrix(
            campaign_id="camp-1",
            source_asset_id="src-1",
            dry_run=True,
            clip_count=1,
            db_path=str(db),
        )
        return result, loop_tid

    result, loop_tid = asyncio.run(scenario())

    assert result["count"] == 1
    assert bodies and "AUS DER QUELLE" in bodies[0], "SELECT-Ergebnis wurde nicht verwendet"
    assert connect_threads, "Es wurde keine SQLite-Verbindung fuer das Asset geoeffnet"
    assert all(tid != loop_tid for tid in connect_threads), (
        f"SQLite-I/O lief im Event-Loop (loop_tid={loop_tid}, connects={connect_threads})"
    )


def test_clip_matrix_uses_sync_select_helper():
    import backend.content_machine as cm

    source = inspect.getsource(cm.generate_video_clip_matrix)
    assert "to_thread" in source, "generate_video_clip_matrix ruft keinen to_thread auf"
    assert "_load_content_asset_sync" in source, "fehlt der ausgelagerte SELECT-Helper"
    assert "conn.execute" not in source, "SELECT steht weiterhin direkt im async-Body"
    assert hasattr(cm, "_load_content_asset_sync")
    helper = inspect.getsource(cm._load_content_asset_sync)
    assert "SELECT" in helper and "content_assets" in helper
    assert "mode=ro" in helper, "keine read-only Connection"
    assert "timeout" in helper, "kein kurzer Connection-Timeout"
    assert "finally" in helper and ".close()" in helper, "Connection wird nicht im finally geschlossen"


# ---------------------------------------------------------------------------
# D08/HIGH-02 — View-Endpoints: Datei-/JSON-/Base64-I/O aus dem Event-Loop
# ---------------------------------------------------------------------------
class _IOProbe:
    """Zeichnet Thread-IDs aller relevanten Leseoperationen auf."""

    def __init__(self, needles):
        self.needles = tuple(needles)
        self.events: list[tuple[str, int, str]] = []

    def _hit(self, name: str) -> bool:
        return any(n in name for n in self.needles)

    def install(self, monkeypatch: pytest.MonkeyPatch) -> None:
        real_open = builtins.open

        def tracked_open(file, *args, **kwargs):
            name = str(file)
            if self._hit(name):
                self.events.append(("open", threading.get_ident(), name))
            return real_open(file, *args, **kwargs)

        real_read_text = Path.read_text

        def tracked_read_text(path, *args, **kwargs):
            name = str(path)
            if self._hit(name):
                self.events.append(("read_text", threading.get_ident(), name))
            return real_read_text(path, *args, **kwargs)

        real_json_load = json.load

        def tracked_json_load(fp, *args, **kwargs):
            name = str(getattr(fp, "name", ""))
            if self._hit(name):
                self.events.append(("json.load", threading.get_ident(), name))
            return real_json_load(fp, *args, **kwargs)

        real_b64encode = base64.b64encode

        def tracked_b64encode(data):
            self.events.append(("base64.b64encode", threading.get_ident(), ""))
            return real_b64encode(data)

        monkeypatch.setattr(builtins, "open", tracked_open)
        monkeypatch.setattr(Path, "read_text", tracked_read_text)
        monkeypatch.setattr(json, "load", tracked_json_load)
        monkeypatch.setattr(base64, "b64encode", tracked_b64encode)

    def assert_offloaded(self, loop_tid: int, kinds=("open",)) -> None:
        seen = {kind for kind, _tid, _name in self.events}
        for kind in kinds:
            assert kind in seen, f"Kein {kind} beobachtet: {self.events}"
        assert self.events, "Keine Datei-I/O beobachtet"
        assert all(tid != loop_tid for _kind, tid, _name in self.events), (
            f"Datei-I/O lief im Event-Loop (loop_tid={loop_tid}, events={self.events})"
        )


@pytest.fixture()
def views(monkeypatch):
    import views_core

    monkeypatch.setattr(views_core, "require_admin_or_503", lambda _request: None)
    return views_core


def _run(coro_factory):
    """Fuehrt eine Coroutine aus und liefert (Ergebnis, Event-Loop-Thread-ID)."""

    async def scenario():
        loop_tid = threading.get_ident()
        return await coro_factory(), loop_tid

    return asyncio.run(scenario())


def test_inbox_file_content_read_in_worker_thread(tmp_path, monkeypatch, views):
    email_dir = tmp_path / "inbox" / "emails"
    email_dir.mkdir(parents=True)
    target = email_dir / "geheim.txt"
    target.write_text("INHALT", encoding="utf-8")
    monkeypatch.setattr(views, "get_inbox_email_dir", lambda: str(email_dir))
    monkeypatch.setattr(views, "get_inbox_telegram_dir", lambda: str(tmp_path / "inbox" / "telegram"))
    monkeypatch.setattr(views, "get_inbox_webhook_dir", lambda: str(tmp_path / "inbox" / "webhooks"))

    probe = _IOProbe([target.name])
    probe.install(monkeypatch)
    result, loop_tid = _run(lambda: views.get_inbox_file_content(
        types.SimpleNamespace(), path=str(target)))

    assert result["content"] == "INHALT"
    probe.assert_offloaded(loop_tid, kinds=("read_text",))


@pytest.mark.parametrize("ext", ["png", "pdf"])
def test_showroom_binary_content_base64_in_worker_thread(tmp_path, monkeypatch, views, ext):
    vault = tmp_path / "vault"
    vault.mkdir()
    target = vault / f"bild.{ext}"
    target.write_bytes(b"payload-" + ext.encode("ascii"))
    monkeypatch.setattr(views, "resolve_obsidian_vault_dir", lambda: str(vault))

    probe = _IOProbe([target.name])
    probe.install(monkeypatch)
    result, loop_tid = _run(lambda: views.get_showroom_file_content(
        types.SimpleNamespace(), path=str(target)))

    assert result["data_url"].startswith("data:")
    probe.assert_offloaded(loop_tid, kinds=("open", "base64.b64encode"))


def test_showroom_text_content_read_in_worker_thread(tmp_path, monkeypatch, views):
    vault = tmp_path / "vault"
    vault.mkdir()
    target = vault / "bericht.md"
    target.write_text("# Hallo", encoding="utf-8")
    monkeypatch.setattr(views, "resolve_obsidian_vault_dir", lambda: str(vault))

    probe = _IOProbe([target.name])
    probe.install(monkeypatch)
    result, loop_tid = _run(lambda: views.get_showroom_file_content(
        types.SimpleNamespace(), path=str(target)))

    assert "Hallo" in result["content"]
    probe.assert_offloaded(loop_tid, kinds=("read_text",))


def test_vault_tree_disk_cache_json_load_in_worker_thread(tmp_path, monkeypatch, views):
    cache = tmp_path / "vault_tree_cache.json"
    cache.write_text(json.dumps({
        "vault_path": str(tmp_path),
        "tree": [{"name": "a.md"}],
        "updated_at": time.time(),
    }), encoding="utf-8")
    monkeypatch.setattr(views, "VAULT_CACHE_FILE", str(cache))
    monkeypatch.setattr(views, "_vault_tree_in_memory_cache", None)
    monkeypatch.setattr(views, "_vault_tree_cache_time", 0)
    monkeypatch.setattr(views, "resolve_obsidian_vault_dir", lambda: str(tmp_path))

    probe = _IOProbe([cache.name])
    probe.install(monkeypatch)
    result, loop_tid = _run(lambda: views.get_vault_tree())

    assert result["tree"] == [{"name": "a.md"}]
    probe.assert_offloaded(loop_tid, kinds=("open", "json.load"))


def test_theme_live_overrides_json_load_in_worker_thread(tmp_path, monkeypatch, views):
    overrides = tmp_path / "live_theme_overrides.json"
    overrides.write_text(json.dumps({"rules": {"a": "b"}, "textOverrides": {}}), encoding="utf-8")
    monkeypatch.setattr(views, "THEME_OVERRIDES_FILE", str(overrides))

    probe = _IOProbe([overrides.name])
    probe.install(monkeypatch)
    result, loop_tid = _run(views.get_theme_live_overrides)

    assert result["rules"] == {"a": "b"}
    probe.assert_offloaded(loop_tid, kinds=("open", "json.load"))


def test_view_file_max_bytes_ssot_intact(views):
    assert isinstance(views._VIEW_FILE_MAX_BYTES, int)
    assert 0 < views._VIEW_FILE_MAX_BYTES <= 4 * 1024 * 1024


# ---------------------------------------------------------------------------
# D08/MED (im Besitz) — Vault-Scan-Flag unter Lock pruefen und starten
# ---------------------------------------------------------------------------
def test_vault_scan_flag_check_and_thread_start_are_locked(tmp_path, monkeypatch, views):
    cache = tmp_path / "vault_tree_cache.json"
    cache.write_text(json.dumps({
        "vault_path": str(tmp_path), "tree": [{"name": "a.md"}],
        "updated_at": time.time() - 1200,
    }), encoding="utf-8")
    monkeypatch.setattr(views, "VAULT_CACHE_FILE", str(cache))
    monkeypatch.setattr(views, "_vault_tree_in_memory_cache", None)
    monkeypatch.setattr(views, "_vault_tree_cache_time", 0)
    monkeypatch.setattr(views, "_vault_is_scanning", False)
    monkeypatch.setattr(views, "resolve_obsidian_vault_dir", lambda: str(tmp_path))

    class TrackingLock:
        def __init__(self):
            self.held = False

        def __enter__(self):
            assert not self.held, "Lock wurde verschachtelt betreten"
            self.held = True
            return self

        def __exit__(self, *_exc):
            self.held = False
            return False

    lock = TrackingLock()
    start_states: list[bool] = []

    class FakeThread:
        def __init__(self, *_args, **_kwargs):
            pass

        def start(self):
            start_states.append(lock.held)

    # NUR die Modul-Referenz in views_core ersetzen: ein Patch auf das globale
    # threading-Modul wuerde auch asyncio.to_thread's Executor laehmen.
    monkeypatch.setattr(views, "_vault_scan_lock", lock)
    monkeypatch.setattr(views, "threading", types.SimpleNamespace(Thread=FakeThread))

    _run(lambda: views.get_vault_tree())

    assert start_states == [True], (
        "Thread-Start lief nicht unter _vault_scan_lock (Check-then-Act-Race)"
    )
