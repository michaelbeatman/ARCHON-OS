"""Final MED 11-05 / C14: Boardroom-Kritik wird nie still gekuerzt.

Befund: die Boardroom-Synthese haengte ``critique_text[:2000]`` UNMARKIERT ans
Final-Direktiv, obwohl ``_mark_truncated`` im selben Modul importiert ist.

Kriterium: Kritik > 2000 Zeichen ⇒ ``[gekürzt: … Zeichen; vollständig in …]``-
Marker im ``synthesis_directive`` (hier im Synthese-Prompt).
"""

from __future__ import annotations

import asyncio
import re

import core_dispatcher
from backend.cancellation import CancelToken

TRUNC_RE = re.compile(r"\[gekürzt: \d+ Zeichen; vollständig in ([^\]]+)\]")


def _drive(monkeypatch) -> list[str]:
    prompts: list[str] = []

    async def _fake_dispatch(**kwargs):
        aid = str(kwargs.get("agent_id") or "")
        prompts.append(str(kwargs.get("prompt") or ""))
        if aid == "boardroom-critic":
            return {"content": "K" * 5000}
        return {"content": "Kurze Antwort."}

    monkeypatch.setattr(core_dispatcher, "dispatch_to_external_agent", _fake_dispatch)
    monkeypatch.setattr(
        core_dispatcher, "get_framework_info",
        lambda name, lang="": {"summary": "t", "system_instruction": "t"},
    )
    monkeypatch.setattr(core_dispatcher, "_require_dispatch_profile", lambda *a, **k: {"id": "boardroom-critic"})
    monkeypatch.setattr(core_dispatcher, "_dedupe_negative_scope", lambda text, prof: text)
    import backend.consensus_gate as cg

    monkeypatch.setattr(
        cg, "resolve_debate_consensus",
        lambda statements, authority=None: {
            "consensus_reached": True, "verdict": "CONSENSUS_REACHED",
            "veto_by": None, "evidence": [], "yes_votes": 2,
            "total_votes": 2, "required_votes": 2,
        },
    )

    chairman = {"id": "chair", "name": "Moderator", "role": "Orchestrator"}
    expert = {"id": "exp", "name": "Experte", "role": "Expert"}
    token = CancelToken("boardroom:test-c14")

    async def _run():
        return [
            ev async for ev in core_dispatcher.stream_boardroom_debate(
                task="Kritik-Test",
                max_rounds=1,
                chairman_id="chair",
                active_agents=[chairman, expert],
                cancel_token=token,
            )
        ]

    asyncio.run(_run())
    return prompts


def test_long_critique_carries_truncation_marker(monkeypatch):
    prompts = _drive(monkeypatch)
    synthesis = [p for p in prompts if "ADVERSARIAL CRITIQUE" in p]
    assert synthesis, "kein Synthese-Prompt mit Kritik gefunden"
    prompt = synthesis[-1]
    header = "ADVERSARIAL CRITIQUE (zwingend zu beruecksichtigen):\n"
    # Der Direktiv-Teil steht am Ende des Prompts (Voll-Protokoll bleibt separat).
    directive = prompt.rsplit(header, 1)[1]
    match = TRUNC_RE.search(directive)
    assert match, f"mark_truncated-Marker fehlt im Direktiv: {directive[:400]!r}"
    assert match.group(1).strip() == "boardroom critique", "Volltext-Ort fehlt"
    # Direktiv ist auf ~2000 Zeichen inkl. Marker begrenzt — kein roher Volltext.
    assert len(directive) <= 2100
    assert "K" * 4000 not in directive
