"""P4-A / parsing: Protokoll-Prompt und ```delegation```-Block-Parsing inkl. Fanout-Cap.

Aus archon/core/delegation.py extrahiert; Verhalten unverändert.
"""
from __future__ import annotations

import re
from typing import Optional


def _core():
    """Fassade zur Laufzeit: Re-Exporte und Monkeypatch-Ziele bleiben wirksam."""
    import importlib
    import sys
    mod = sys.modules.get("archon.core.delegation")
    if mod is None:
        mod = importlib.import_module("archon.core.delegation")
    return mod


def _get_delegation_prompt_for(agent_id: str):
    """Liefert das Protokoll-Prompt für Tier 1/2-Agenten, sonst None."""
    try:
        node = _core()._load_org_hierarchy_map().get(agent_id)
        if node and node.get("tier") in (1, 2):
            tier = node["tier"]
            prompt = _core().DELEGATION_PROTOCOL_PROMPT.replace(
                '{"APEX: an alle Agenten" if TIER==1 else "LEAD: nur an dein eigenes Team"}',
                ("APEX: an alle Agenten" if tier == 1 else "LEAD: nur an dein eigenes Team")
            )
            roster = _core()._build_kader_roster_summary()
            if roster:
                prompt += f"\n\n=== OFFIZIELLES KADER-REGISTER (NUR DIESE ECHTEN IDs IM FELD 'ziel_agent' NUTZEN!) ===\n{roster}\n"
                if agent_id == _core().PROFILE_ACTIVATOR_ID:
                    prompt += ("\nProfile mit [inaktiv] oder [Standby] darfst du beauftragen. Archon aktiviert sie "
                               "bei der Delegation automatisch. Wähle nur Profile, die der Plan wirklich braucht.\n")
                else:
                    prompt += "\nProfile mit [inaktiv] oder [Standby] nehmen keine Aufträge an.\n"
            return prompt
    except Exception as e:
        _core().logger.warning(f"[Delegation] Protokoll-Prompt-Aufbau fehlgeschlagen: {e}")
    return None


class DelegationIssueList(list):
    """Invalid-Liste mit D13-Fanout-Metadaten (2-Tupel-API bleibt kompatibel)."""

    fanout_cap: int = 0
    fanout_blocked: bool = False
    omitted_count: int = 0


def _parse_delegation_blocks(text: str, fanout_cap: Optional[int] = None, session_id: str = ""):
    """Findet alle ```delegation```-JSON-Blöcke sowie Fallback-JSON-Zeilen.

    D13/HIGH: zentraler Fan-out-Cap (5). Ueberschuss wird NICHT stillschweigend
    gekuerzt, sondern als `FANOUT_CAP` im Invalid-Kanal quittiert. chat.py
    (anderer Agent) muss zusaetzlich die Legacy-Regex-Payloads in dieselbe
    Menge aufnehmen — siehe Handoff in backend/trajectory_budget.py.
    """
    cap = _core().MAX_DELEGATIONS_PER_RESPONSE if fanout_cap is None else max(1, int(fanout_cap))
    valid, invalid = [], DelegationIssueList()
    seen_hashes = set()
    
    # 1. Standard: ```delegation ... ``` Blöcke
    for m in re.finditer(r"```(?:delegation|json)?\s*\n(.*?)```", text, re.DOTALL):
        raw = m.group(1).strip()
        if '"ziel_agent"' in raw:
            # D11: auch unvollständige Payloads (z. B. ohne `auftrag`) müssen
            # als Schemafehler sichtbar werden, nicht still verschwinden.
            try:
                # F030: EIN kanonisches Schema, EIN Aufruf, serverseitig
                # aufgelöst und signiert (kein Freitext, keine Doppelprojektion).
                payload = _core().canonicalize_delegation_payload(raw, session_id=session_id)
                h = f"{payload['ziel_agent']}:{payload['auftrag'][:40]}"
                if h not in seen_hashes:
                    valid.append(payload)
                    seen_hashes.add(h)
            except Exception as e:
                # Fail-closed: Schemafehler ODER fehlender HMAC-Key => sichtbar.
                invalid.append({"raw": raw[:200], "error": f"DelegationPayload: {e}"})

    # 2. Fallback: Ungefenced JSON-Objekte mit "ziel_agent" und "auftrag"
    for m in re.finditer(r'\{[^{}]*"ziel_agent"\s*:\s*"[^"]+"[^{}]*"auftrag"\s*:\s*"[^"]+"[^{}]*\}', text, re.DOTALL):
        raw = m.group(0).strip()
        try:
            payload = _core().canonicalize_delegation_payload(raw, session_id=session_id)
            h = f"{payload['ziel_agent']}:{payload['auftrag'][:40]}"
            if h not in seen_hashes:
                valid.append(payload)
                seen_hashes.add(h)
        except Exception as exc:
            # M6/D11: schema-ungueltige Legacy-Bloecke duerfen nicht nur im
            # Serverlog verschwinden — der Orchestrator bekommt eine sichtbare
            # Quittung im selben `invalid`-Kanal wie die gefencten Bloecke.
            invalid.append({"raw": raw[:200], "error": f"DelegationPayload: {exc}"})
            _core().logger.error(
                "[Delegation] Schema-ungueltiger Legacy-Payload verworfen: %s", exc
            )

    invalid.fanout_cap = cap
    invalid.fanout_blocked = len(valid) > cap
    invalid.omitted_count = max(0, len(valid) - cap)
    if invalid.fanout_blocked:
        omitted = valid[cap:]
        valid = valid[:cap]
        invalid.append({
            "raw": "", "error": "FANOUT_CAP", "blocked": True, "cap": cap,
            "omitted": len(omitted),
            "reason": f"MAX_DELEGATIONS_PER_RESPONSE={cap} überschritten",
            "handoff": "archon/routers/chat.py: Legacy-Payloads in dieselbe Dedup-Menge aufnehmen",
        })
        _core().logger.error("[Delegation] FANOUT_CAP: %s von %s Delegationen blockiert.",
                     invalid.omitted_count, invalid.omitted_count + cap)
    return valid, invalid
