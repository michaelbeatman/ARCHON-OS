"""Final MED 11-03 / C12: History-Kuerzung bleibt auch bei Helper-Ausfall sichtbar.

Befund: faellt der dynamische Import des Marker-Helfers aus
(``archon.routers.chat.history_with_dropped_marker``), setzte der ``except``
``list(history)[-8:]`` ohne Marker — aeltere Turns landeten unmarkiert im
Prompt, die Kuerzung blieb unsichtbar.

Kriterium: simulierter Importfehler + ``>8`` Turns ⇒ ``[CHAT-HISTORY GEKÜRZT: …]``
im messages-Payload (Chat-Turns).
"""

from __future__ import annotations

from pathlib import Path

import core_dispatcher

ROOT = Path(__file__).resolve().parents[2]


def _history(n: int) -> list[dict]:
    turns: list[dict] = []
    for i in range(n):
        turns.append({"role": "user", "content": f"Frage {i}"})
        turns.append({"role": "assistant", "content": f"Antwort {i}"})
    return turns


def test_import_failure_still_emits_dropped_marker(monkeypatch):
    def _boom(name, *args, **kwargs):
        raise ImportError("simulated: archon.routers.chat nicht importierbar")

    monkeypatch.setattr(core_dispatcher.importlib, "import_module", _boom)

    turns = core_dispatcher._build_chat_history_turns(
        _history(10), 8, artifact="dispatch.history/test-task"
    )
    markers = [t for t in turns if t["role"] == "system" and "CHAT-HISTORY GEKÜRZT" in t["content"]]
    assert markers, f"kein Kuerzungsmarker im Payload: {turns}"
    assert "dispatch.history/test-task" in markers[-1]["content"]
    # Nur die letzten 8 Turns bleiben plus Marker.
    non_marker = [t for t in turns if t["role"] != "system"]
    assert len(non_marker) == 8


def test_normal_path_also_emits_dropped_marker():
    # Ohne monkeypatch nutzt der Helper den kanonischen Producer.
    turns = core_dispatcher._build_chat_history_turns(
        _history(10), 8, artifact="dispatch.history/normal"
    )
    assert any(
        t["role"] == "system" and "CHAT-HISTORY GEKÜRZT" in t["content"] for t in turns
    )


def test_short_history_has_no_marker():
    turns = core_dispatcher._build_chat_history_turns(
        _history(2), 8, artifact="dispatch.history/short"
    )
    assert all("CHAT-HISTORY GEKÜRZT" not in t["content"] for t in turns)


def test_dispatch_impl_uses_the_marker_helper():
    src = (ROOT / "archon/core/dispatch_llm_prepare.py").read_text(encoding="utf-8")
    assert "_build_chat_history_turns(" in src
    assert "chat_history_turns = cd._build_chat_history_turns(" in src
    # Der alte stille Fallback darf nicht mehr existieren.
    assert "kept_history = list(history)[-8:]" not in src
