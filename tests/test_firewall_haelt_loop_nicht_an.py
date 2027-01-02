"""Die Ergebnispruefung fragt ein Sprachmodell und darf Archon dabei nicht anhalten."""

from __future__ import annotations

import asyncio
import time
from typing import Any, Awaitable, Callable, Dict, Tuple

import pytest

_DAUER_S = 0.5


def _messen(arbeit: Callable[[], Awaitable[Any]]) -> Tuple[Any, float]:
    """Fuehrt ``arbeit`` aus und liefert dazu die laengste Pause des Event-Loops."""

    async def _lauf() -> Tuple[Any, float]:
        groesste = 0.0
        aufgabe = asyncio.ensure_future(arbeit())
        zuletzt = time.monotonic()
        while not aufgabe.done():
            await asyncio.sleep(0.01)
            jetzt = time.monotonic()
            groesste, zuletzt = max(groesste, jetzt - zuletzt), jetzt
        return aufgabe.result(), groesste

    return asyncio.run(_lauf())


@pytest.fixture
def langsame_firewall(monkeypatch: pytest.MonkeyPatch) -> None:
    import backend.tool_runtime as tr

    def _langsam(_tool: str, value: Any, **_k: Any) -> Tuple[str, None]:
        time.sleep(_DAUER_S)
        return f"<fremd>{value}</fremd>", None

    monkeypatch.setattr(tr, "_firewall_text", _langsam)


def test_arcx_baustein_im_workflow(monkeypatch: pytest.MonkeyPatch, langsame_firewall: None) -> None:
    import backend.arcx_runtime as runtime
    import backend.tool_runtime as tr
    import backend.workflow_node_plugins as nodes

    async def _fertig(*_a: Any, **_k: Any) -> Dict[str, Any]:
        return {"status": "ok", "content": "Ergebnis"}

    monkeypatch.setattr(
        nodes, "get_workflow_node_plugin", lambda _pid: {"plugin_id": "aex:probe", "aex": True, "aex_id": "probe"}
    )
    monkeypatch.setattr(nodes, "merged_plugin_params", lambda *_a: {})
    monkeypatch.setattr(tr, "enforce_tool_execution", lambda **_k: {"allowed": True})
    monkeypatch.setattr(runtime, "execute_aex_plugin", _fertig)

    ergebnis, pause = _messen(lambda: nodes.execute_workflow_node_plugin("aex:probe", {"id": "n1"}, {}))
    assert "<fremd>Ergebnis</fremd>" in str(ergebnis["content"]), "Die Pruefung selbst muss bleiben"
    assert pause < _DAUER_S / 2


def test_chat_eingabe(monkeypatch: pytest.MonkeyPatch) -> None:
    import archon.routers._chat_sse as chat
    import backend.dual_llm_sanitizer as sanitizer

    def _langsam(*_a: Any, **_k: Any) -> Dict[str, Any]:
        time.sleep(_DAUER_S)
        return {"is_safe": False, "detected_patterns": ["probe"]}

    monkeypatch.setattr(sanitizer, "sanitize_external_input", _langsam)
    antwort, pause = _messen(lambda: chat._guard_chat_input("Hallo", "s1", "a1", None))
    assert antwort is not None, "Gesperrte Eingaben bleiben gesperrt"
    assert pause < _DAUER_S / 2
