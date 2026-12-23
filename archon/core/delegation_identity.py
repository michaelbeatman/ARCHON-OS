"""P4-A / identity: Org-Hierarchie, Aliase, SOUL-Tier und Hierarchie-Berechtigung.

Aus archon/core/delegation.py extrahiert; Verhalten unverändert.
"""
from __future__ import annotations

import hashlib
import json
import os
from typing import Any, Dict, List, Optional


def _core():
    """Fassade zur Laufzeit: Re-Exporte und Monkeypatch-Ziele bleiben wirksam."""
    import importlib
    import sys
    mod = sys.modules.get("archon.core.delegation")
    if mod is None:
        mod = importlib.import_module("archon.core.delegation")
    return mod


_ORG_HIERARCHY_CACHE = {"mtime": 0.0, "nodes": {}, "links": set(), "aliases": {}, "loaded": False}


def _load_org_hierarchy_map():
    path = os.path.join(_core().WORKSPACE_DIR, "config", "org_hierarchy.json")
    if not os.path.exists(path):
        path = os.path.join("config", "org_hierarchy.json")
    try:
        mtime = os.path.getmtime(path)
        if not _ORG_HIERARCHY_CACHE["loaded"] or mtime != _ORG_HIERARCHY_CACHE["mtime"]:
            with open(path, "r", encoding="utf-8") as f:
                data = json.load(f)
            nodes = {}
            for n in data.get("nodes", []):
                try:
                    nodes[n.get("id")] = {"tier": int(n.get("tier") or 3), "team_id": n.get("team_id")}
                except Exception:
                    continue
            aliases = {
                str(k).strip().lower(): str(v).strip()
                for k, v in (data.get("aliases") or {}).items()
                if str(k or "").strip() and str(v or "").strip()
            }
            links = {
                (str(l.get("from") or ""), str(l.get("to") or ""))
                for l in (data.get("links") or [])  # noqa: E741
                if isinstance(l, dict) and l.get("from") and l.get("to")
            }
            _ORG_HIERARCHY_CACHE.update(
                {"mtime": mtime, "nodes": nodes, "links": links,
                 "aliases": aliases, "loaded": True}
            )
        return _ORG_HIERARCHY_CACHE["nodes"]
    except Exception as e:
        _core().logger.warning(f"[Delegation] org_hierarchy.json nicht lesbar: {e}")
        return {}

def resolve_isolated_scope_with_role_limits(
    target_agent_id: str, requested_model: str, profiles: list
) -> Dict[str, Any]:
    """H-15-1/F023: Isolation-Scope um die negativen Rollengrenzen ergaenzen.

    ``backend/delegation_isolation.py`` gehoert einem anderen W2-Agenten; die
    Anreicherung erfolgt daher am Produzenten (dieser Datei) und wird als
    System-Prompt verankert. DieProfile-Felder stammen aus der 71-ID-SSOT.
    """
    from backend.delegation_isolation import resolve_isolated_execution_scope

    scope = dict(resolve_isolated_execution_scope(target_agent_id, requested_model, profiles=profiles))
    prof = next((p for p in (profiles or []) if p.get("id") == target_agent_id), {}) or {}  # type: ignore[var-annotated]
    scope["negative_scope"] = str(prof.get("negative_scope") or "").strip()
    scope["negative_scope_en"] = str(prof.get("negative_scope_en") or "").strip()
    risk_tier = str(prof.get("risk_tier") or "").strip()
    compliance = str(prof.get("compliance_status") or "").strip()
    if not risk_tier:
        # SSOT: EU-AI-Act-Inventar (71 Rollen) — kein erfundenes Tier.
        try:
            from backend.eu_ai_act_inventory import eu_ai_act_inventory_manager
            item = next(
                (x for x in eu_ai_act_inventory_manager.get_inventory()
                 if x.get("agent_id") == target_agent_id),
                None,
            )
            if item:
                risk_tier = str(item.get("risk_tier") or "UNCLASSIFIED")
                compliance = compliance or str(item.get("compliance_status") or "")
        except Exception as exc:
            _core().logger.debug("[Delegation] Risikotier nicht aus Inventar lesbar: %s", exc)
    scope["risk_tier"] = risk_tier or "UNCLASSIFIED"
    scope["compliance_status"] = compliance
    scope["soul_mode"] = str(prof.get("soul_mode") or "").strip()
    return scope


def build_isolation_header_with_negative_scope(
    scope: Dict[str, Any], known_id: bool = True
) -> str:
    """H-15-1/F023: Isolation-Header mit hartem NEGATIVE_SCOPE-Block."""
    from backend.delegation_isolation import build_isolated_system_prompt_header

    base = build_isolated_system_prompt_header(scope)
    negative = str(scope.get("negative_scope") or "").strip()
    negative_en = str(scope.get("negative_scope_en") or "").strip()
    if not negative and not negative_en:
        # Fail-closed: ohne dokumentierte Grenze darf der Subagent nichts
        # exekutives ableiten.
        negative = (
            "Keine Hoheits-, Freigabe-, Zahlungs- oder Deploy-Aktionen ohne "
            "verifizierte menschliche Freigabe; keine Rechte anderer Rollen annehmen."
        )
    lines = [
        "NEGATIVE_SCOPE (Strikt verboten): " + negative + (f" | {negative_en}" if negative_en else ""),
        f"RISK_TIER: {str(scope.get('risk_tier') or 'UNCLASSIFIED').strip()}",
    ]
    compliance = str(scope.get("compliance_status") or "").strip()
    if compliance:
        lines.append(f"COMPLIANCE_STATUS: {compliance}")
    lines.append(
        "HITL_RULE: Keine Freigabe im Namen anderer Rollen erteilen; "
        "Hoheitsakte erfordern eine identitaetsverschiedene zweite Person."
    )
    if not known_id:
        lines.append("UNKNOWN_AGENT: default-deny — nur MINIMAL_FALLBACK_TOOLS erlaubt.")
    return base + "\n" + "\n".join(lines)


_SOUL_TIER_FILES = {
    "compact": "SOUL_COMPACT.md",
    "pro": "SOUL_PRO.md",
    "full": "SOUL_FULL.md",
}


def resolve_effective_soul_mode(agent_id: str, profile_soul_mode: str = "") -> str:
    """F23 (D15): Produktive 3-Tier-Aufloesung (HIGH_RISK -> full, LEAD -> pro, Spezialist -> compact).

    Ein explizites Profil-Setting ('pro'/'full') bleibt vorrangig; bei Standard-
    'compact' oder leerem Wert wird die Rolle aus EU-AI-Act-Risikoklasse und
    Organigramm-Tier (config/org_hierarchy.json) aufgeloest.
    """
    explicit = str(profile_soul_mode or "").strip().lower()
    if explicit in ("pro", "full"):
        return explicit
    aid = str(agent_id or "").strip()
    if not aid:
        return "compact"
    try:
        from backend.eu_ai_act_inventory import HIGH_RISK_AGENT_IDS

        if aid in HIGH_RISK_AGENT_IDS:
            return "full"
    except Exception:
        pass
    try:
        repo_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        org_path = os.path.join(repo_root, "config", "org_hierarchy.json")
        if os.path.isfile(org_path):
            with open(org_path, "r", encoding="utf-8") as fh:
                org = json.load(fh)
            nodes = org.get("nodes") or {}
            node = None
            if isinstance(nodes, dict):
                node = nodes.get(aid)
            elif isinstance(nodes, list):
                node = next(
                    (
                        n for n in nodes
                        if isinstance(n, dict) and (n.get("id") == aid or n.get("agent_id") == aid)
                    ),
                    None,
                )
            if isinstance(node, dict) and int(node.get("tier") or 3) in (1, 2):
                return "pro"
    except Exception:
        pass
    return "compact"


def _soul_negative_scope_block(text: str) -> str:
    """Der SOUL-interne Negativblock darf beim Kürzen nie verloren gehen."""
    marker = "ARCHON_NEGATIVE_SCOPE"
    pos = text.find(marker)
    if pos < 0:
        return ""
    return text[pos:].strip()


def active_soul_tier_text(agent_id: str, soul_mode: str, max_chars: int = 6000) -> str:
    """D15/MED: `soul_mode` wird im Dispatch tatsaechlich konsumiert.

    Compact/Pro/Full sind drei Phasen einer SOUL.md. Der aktive Tier wird als
    System-Kontext an den Subagenten gegeben; kein stilles Ignorieren des
    Profilfeldes mehr. Fehlt die Datei, wird fail-closed auf SOUL.md (Compact)
    zurueckgegriffen.
    """
    tier = str(soul_mode or "compact").strip().lower()
    filename = _SOUL_TIER_FILES.get(tier, "SOUL_COMPACT.md")
    # `archon.core.runtime.WORKSPACE_DIR` zeigt auf agent_workspace; die
    # kanonischen SOUL-Dateien liegen im Repo-Root (siehe
    # backend.eu_ai_act_inventory._compute_soul_sha256). Beide Pfade pruefen.
    repo_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    candidates = [
        os.path.join(repo_root, "souls", str(agent_id or "").strip(), filename),
        os.path.join(repo_root, "souls", str(agent_id or "").strip(), "SOUL.md"),
        os.path.join(_core().WORKSPACE_DIR, "souls", str(agent_id or "").strip(), filename),
        os.path.join(_core().WORKSPACE_DIR, "souls", str(agent_id or "").strip(), "SOUL.md"),
    ]
    path = next((p for p in candidates if os.path.isfile(p)), "")
    if not path:
        _core().logger.debug("[Delegation] Kein SOUL-Tier fuer %s gefunden.", agent_id)
        return ""
    try:
        with open(path, "r", encoding="utf-8", newline="") as fh:
            text = fh.read().replace("\r\n", "\n").replace("\r", "\n").strip()
        if not text:
            return ""
        if len(text) <= max_chars:
            return text
        # D15/M10: caps dürfen die Rollen-Abgrenzung nicht abschneiden.
        # Der Block wird markiert angehängt; der Dispatcher normalisiert
        # Doppelungen zentral (core_dispatcher._dedupe_negative_scope).
        negative = _soul_negative_scope_block(text)
        head = text[:max_chars].rstrip()
        return f"{head}\n\n{negative}" if negative else head
    except Exception as exc:
        _core().logger.warning("[Delegation] SOUL-Tier %s fuer %s nicht lesbar: %s", tier, agent_id, exc)
        return ""


# D15-H1 / D08-M8: Der effektive Tier muss am Ort der Token-Kosten konsumiert
# werden. Der Profile-Wert `soul_mode` bleibt die deklarierte Baseline;
# `resolve_effective_soul_mode()` ist die autoritative Auflösung (HIGH_RISK ->
# full, LEAD -> pro). Damit ist "compact in der SSOT" kein toter Wert mehr.
_SOUL_TIER_MAX_CHARS = {"compact": 1200, "pro": 3000, "full": 6000}
_SOUL_TIER_MARKER = "AKTIVER_SOUL_TIER"


def soul_tier_max_chars(tier: str) -> int:
    """D08-M8: tier-abhängiges Zeichenbudget (compact < pro < full)."""
    key = str(tier or "compact").strip().lower()
    return int(_SOUL_TIER_MAX_CHARS.get(key, _SOUL_TIER_MAX_CHARS["compact"]))


def format_soul_tier_block(tier: Optional[str], text: Optional[str]) -> str:
    """Einziger Produzent des in den System-Prompt injizierbaren SOUL-Blocks."""
    clean = str(text or "").strip()
    if not clean:
        return ""
    return (
        f"[{_SOUL_TIER_MARKER}: {str(tier or 'compact').strip().upper()}]\n"
        f"{clean}\n[/{_SOUL_TIER_MARKER}]"
    )


def soul_tier_already_injected(system_prompt: str) -> bool:
    """Duplex-Schutz: der SOUL-Block darf nie zweimal im Prompt stehen.

    Beide historischen Schreibweisen werden erkannt (Handoff nutzte
    ``AKTIVER SOUL-TIER``, der W3-Worker ``AKTIVER_SOUL_TIER``).
    """
    value = str(system_prompt or "")
    return _SOUL_TIER_MARKER in value or "AKTIVER SOUL-TIER" in value


def _canonical_soul_sha256_for_dispatch(agent_id: str) -> str:
    """B8: Hash EXAKT des tatsaechlich injizierten Prompts (agent_profiles.json).

    ``souls/<id>/SOUL.md`` ist nur ein Artefakt/Mount und darf nicht als
    Hash-SSOT dienen (71/71 Mismatch gegen das Inventar). Normalisierung und
    Hashalgorythmus entsprechen ``backend.eu_ai_act_inventory._hash_soul_text``.
    Fehlt Profil oder Prompt, wird fail-closed ``""`` geliefert.
    """
    aid = str(agent_id or "").strip()
    if not aid:
        return ""
    repo_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    try:
        from backend.eu_ai_act_inventory import _hash_soul_text
    except Exception:
        def _hash_soul_text(text: str) -> Optional[str]:
            normalized = str(text or "").replace(chr(13) + chr(10), chr(10)).replace(chr(13), chr(10)).strip()
            return hashlib.sha256(normalized.encode("utf-8")).hexdigest() if normalized else None
    try:
        with open(os.path.join(repo_root, "agent_profiles.json"), "r", encoding="utf-8") as fh:
            data = json.load(fh)
        profiles = data if isinstance(data, list) else list(data.values())
        for prof in profiles:
            if isinstance(prof, dict) and str(prof.get("id") or "").strip() == aid:
                prompt = prof.get("prompt") or prof.get("system_prompt") or ""
                hashed = _hash_soul_text(prompt)
                if not hashed:
                    _core().logger.error("[Delegation] B8/fail-closed: leerer Prompt im Profil %s", aid)
                    return ""
                return str(hashed)
    except Exception as exc:
        _core().logger.error("[Delegation] B8/fail-closed: Prompt-SSOT fuer %s nicht lesbar: %s", aid, exc)
        return ""
    _core().logger.error("[Delegation] B8/fail-closed: Profil %s fehlt in agent_profiles.json", aid)
    return ""


def _soul_artifact_sha256_for_dispatch(agent_id: str) -> str:
    """Pin des kanonischen ``souls/<id>/SOUL.md`` (Artefakt-SSOT).

    Der primaere Pin bleibt der tatsaechlich injizierte Prompt aus
    ``agent_profiles.json``. Inventare, die noch gegen das SOUL-Artefakt
    signiert wurden, werden hierueber erkannt — nicht durch Abschalten der
    Drift-Pruefung.
    """
    aid = str(agent_id or "").strip()
    if not aid:
        return ""
    repo_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    try:
        with open(
            os.path.join(repo_root, "souls", aid, "SOUL.md"),
            "r", encoding="utf-8", newline="",
        ) as fh:
            text = fh.read().replace("\r\n", "\n").replace("\r", "\n").strip()
    except (OSError, UnicodeError):
        return ""
    return hashlib.sha256(text.encode("utf-8")).hexdigest() if text else ""


def build_dispatch_soul_context(agent_id: str, profile_soul_mode: str = "") -> Dict[str, Any]:
    """D15-H1/D08-M8: kanonischer KONSUMENT der 3-Tier-SOUL-Auflösung.

    Liefert effektiven Tier, tier-limitierten Text und das Ergebnis der
    SOUL-Pin-Prüfung gegen das EU-AI-Act-Inventar. Bei vorhandenem, aber
    abweichendem Pin (Drift) bzw. nicht verifizierbarem Pin ist
    ``pin_ok=False`` und ``error_code`` gesetzt — der Aufrufer muss dann
    fail-closed abbrechen. Für Agenten OHNE Inventar-Pin gibt es keinen
    Driftbegriff; der Default-Deny solcher Rollen bleibt beim zentralen
    Compliance-Gate (``core_dispatcher``), nicht in diesem Helper.
    """
    aid = str(agent_id or "").strip()
    ctx: Dict[str, Any] = {
        "agent_id": aid,
        "lookup_id": aid,
        "tier": "compact",
        "text": "",
        "max_chars": soul_tier_max_chars("compact"),
        "pin_ok": False,
        "pin_error": "",
        "error_code": "",
        "inventory_known": False,
        "pin_source": "profile_prompt",
    }
    if not aid:
        ctx["error_code"] = "SOUL_AGENT_ID_MISSING"
        ctx["pin_error"] = "agent_id leer"
        return ctx

    inv: List[Dict[str, Any]] = []
    try:
        from backend.eu_ai_act_inventory import eu_ai_act_inventory_manager

        inv = list(eu_ai_act_inventory_manager.get_inventory() or [])
        known_ids = {str(x.get("agent_id") or "") for x in inv}
        from backend.role_budget_engine import canonical_agent_id

        ctx["lookup_id"] = str(canonical_agent_id(aid, known_ids) or aid)
    except Exception as exc:
        _core().logger.debug("[Delegation] Inventar/Alias für SOUL-Prüfung nicht lesbar: %s", exc)

    item = next((x for x in inv if x.get("agent_id") == ctx["lookup_id"]), None)
    if not item:
        ctx["pin_error"] = "agent_not_in_ai_act_inventory"
        return ctx
    ctx["inventory_known"] = True

    pinned = str(item.get("soul_sha256") or "").strip()
    live = _canonical_soul_sha256_for_dispatch(ctx["lookup_id"])
    # D15-HIGH: exact ONE pin SSOT. Das Artefakt ``souls/<id>/SOUL.md`` darf
    # niemals einen Pin decken, der nicht den tatsaechlich dispatchten Prompt
    # (agent_profiles.json) hash-t. Die alte Kompatibilitaetsklausel wurde
    # entfernt; der Artefakt-Hash bleibt nur noch als Diagnosefeld sichtbar.
    ctx["artifact_sha256"] = _soul_artifact_sha256_for_dispatch(ctx["lookup_id"])
    if not pinned or not live:
        ctx["pin_error"] = "soul_sha256_not_verifiable"
        ctx["error_code"] = "SOUL_SHA256_NOT_VERIFIABLE"
        return ctx
    if live != pinned:
        ctx["pin_error"] = f"soul_sha256_mismatch ({pinned[:12]})"
        ctx["error_code"] = "SOUL_SHA256_MISMATCH"
        return ctx

    tier = resolve_effective_soul_mode(ctx["lookup_id"], profile_soul_mode)
    max_chars = soul_tier_max_chars(tier)
    ctx.update(
        tier=tier,
        text=active_soul_tier_text(ctx["lookup_id"], tier, max_chars=max_chars),
        max_chars=max_chars,
        pin_ok=True,
    )
    return ctx


def _apex_ids() -> frozenset:
    """D15/MED: APEX-Menge hat genau EINE SSOT — Tier 1 in org_hierarchy.json.

    Frueher standen hier hart codierte IDs, die der UI-Hierarchie widersprachen
    (z.B. `default` tier=3 aber APEX). Fail-closed: ohne lesbares Organigramm
    gibt es keine APEX-Rechte.
    """
    org = _load_org_hierarchy_map()
    if not org:
        _core().logger.error("[Delegation] Organigramm nicht lesbar — keine APEX-Rechte (fail-closed).")
        return frozenset()
    return frozenset(
        agent_id for agent_id, node in org.items() if int(node.get("tier") or 3) == 1
    )


def _org_authority_edge(delegator_id: str, target_id: str) -> bool:
    """V02: `links` der JSON-SSOT sind Authority-Edges ueber Team-Grenzen."""
    _load_org_hierarchy_map()  # Cache inkl. links bei mtime-Aenderung auffrischen
    links = _ORG_HIERARCHY_CACHE.get("links")
    return isinstance(links, (set, frozenset, list, tuple)) and (str(delegator_id), str(target_id)) in links


def _check_delegation_permission(delegator_id: str, target_id: str):
    """Hierarchie-Regeln: Tier 1 (APEX) -> alle; Tier 2 (LEAD) -> eigenes Team; Tier 3 -> keine Delegation."""
    org = _load_org_hierarchy_map()
    d = org.get(delegator_id)
    t = org.get(target_id)

    if delegator_id in _apex_ids():
        if delegator_id == target_id:
            return False, "Selbst-Delegation ist nicht erlaubt."
        return True, "APEX"

    if d is None:
        return False, f"Delegator '{delegator_id}' ist in der Organisationsstruktur nicht registriert."
    if delegator_id == target_id:
        return False, "Selbst-Delegation ist nicht erlaubt."
    if d["tier"] == 1:
        return True, "APEX"
    if d["tier"] == 2:
        if t and t.get("team_id") and t.get("team_id") == d.get("team_id"):
            return True, "LEAD->Team"
        if t and _org_authority_edge(delegator_id, target_id):
            return True, "LEAD->Authority-Link"
        return False, (f"LEAD '{delegator_id}' (Team {d.get('team_id')}) darf nur an das eigene Team oder "
                       f"eine dokumentierte Berichtslinie delegieren — "
                       f"'{target_id}' gehört zu Team {(t or {}).get('team_id', 'unbekannt')}.")
    return False, f"Spezialist '{delegator_id}' (Tier 3) darf nicht delegieren. Bitte beim eigenen LEAD eskalieren."

def _canonical_aliases() -> Dict[str, str]:
    """D15/MED: einzige Alias-SSOT aus ``config/org_hierarchy.json``.

    Der frueher hier hart codierte Register widersprach ``backend/agent_aliases``
    und dem Compliance-Pfad. Delegation, Konsens (ueber role_budget_engine)
    und Compliance konsumieren jetzt dieselbe Map.
    """
    _load_org_hierarchy_map()  # refresst Cache inkl. aliases bei mtime-Aenderung
    return dict(_ORG_HIERARCHY_CACHE.get("aliases") or {})  # type: ignore[call-overload]


def canonical_agent_id(raw: str, known_ids: Optional[set] = None) -> str:
    """Kanonische ID — identisch mit der Compliance-/Budget-SSOT."""
    from backend.role_budget_engine import canonical_agent_id as _canonical

    return _canonical(raw, known_ids)


# Rueckwaerts-kompatibles Symbol (main.py importiert es); Inhalt ist die SSOT.
DELEGATION_ALIAS_MAP: Dict[str, str] = _canonical_aliases()


def _resolve_target_agent_id(ziel_raw: str, profiles: list):
    """Löst erfundene Namen, Skill-Namen, Rufnamen oder ungenaue IDs fehlertolerant in die echte Agent-ID auf."""
    raw = (ziel_raw or "").strip().lower()
    if not raw:
        return None, ""

    for p in profiles:
        if p.get("id", "").lower() == raw:
            return p["id"], ""
    raw_norm = raw.replace("-", "_")
    for p in profiles:
        if p.get("id", "").lower().replace("-", "_") == raw_norm:
            return p["id"], f"ID normalisiert von '{ziel_raw}'"
    aliases = _canonical_aliases()
    if raw in aliases:
        mapped = aliases[raw]
        return mapped, f"Alias '{ziel_raw}' -> '{mapped}'"
    if raw_norm in aliases:
        mapped = aliases[raw_norm]
        return mapped, f"Alias '{ziel_raw}' -> '{mapped}'"
    for p in profiles:
        pname = (p.get("person_name") or "").strip().lower()
        if pname:
            first_name = pname.split()[0]
            if raw == pname or raw == first_name:
                pid = p["id"]
                return pid, f"Personenname '{pname}' -> '{pid}'"
    return None, ""
def _build_kader_roster_summary():
    """Erstellt eine lesbare, gegliederte Liste aller real existierenden Agenten für das Delegations-Prompt."""
    try:
        profiles = _core().api_get_hermes_profiles()
        lines = []
        for p in profiles:
            pid = p.get("id")
            if not pid or pid in ("founder", "telegram_bot"):
                continue
            pname = p.get("person_name") or p.get("name") or pid
            role = p.get("role") or p.get("name") or ""
            status = str(p.get("status") or "active").strip().lower()
            note = {"inactive": " [inaktiv]", "standby": " [Standby]", "deprecated": " [veraltet]"}.get(status, "")
            lines.append(f"  • {pid} ({pname} | {role}){note}")
        return "\n".join(lines)
    except Exception:
        return ""
