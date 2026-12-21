"""
backend/a2a_agent_card.py — M120 (Phase 1): rein lesende A2A-Discovery.

``GET /.well-known/agent-card.json`` ist der einzige Ort, an dem Archon OS
Fremd-Clients etwas ueber sich erzaehlt. Deshalb keine Denylist, sondern
**Allowlist**: die Karte wird aus festen oeffentlichen Feldern NEU gebaut.
Was nicht in ``_sanitize_profile`` steht, erreicht die Ausgabe gar nicht — egal
ob ein Profil ``system_prompt``/``prompt``, ``api_key``, ``token``,
``password``, interne Pfade, Hostnamen oder private Kontakt-IDs enthaelt.
``redact_public_text`` ist die zweite Linie fuer Freitexte mit Secret-Resten.

Kein Import aus ``archon.*`` (Schichtgrenze): Base-URL und Version kommen vom
Router, die Profil-Metadaten aus der SSOT-Datei im Projekt-Root. Die Datei wird
nur gelesen, nie geschrieben (anders als ``api_get_hermes_profiles``, das
SOUL/profile.yaml zurueckschreibt) — Discovery veraendert keinen Zustand.
"""

from __future__ import annotations

import json
import os
import re
import urllib.parse
from typing import Any, Dict, Iterable, List, Optional, Tuple

__all__ = [
    "A2A_PROTOCOL_VERSION",
    "AGENT_CARD_PATH",
    "build_agent_card",
    "load_public_profiles",
    "public_base_url",
    "redact_public_text",
]

# Pfad (A2A-Spec) + gesprochene Protokoll-Version.
AGENT_CARD_PATH = "/.well-known/agent-card.json"
A2A_PROTOCOL_VERSION = "0.2.5"
CARD_NAME = "Archon OS"
# Platzhalter statt eines Host-Header-Werts (RFC 6761: .invalid loest nie auf).
_FALLBACK_URL = "https://archon-os.invalid"

# Ein gueltiger DNS-Hostname — mehr nicht: der ``Host``-Header ist
# clientkontrolliert, und "a@b" oder "/../" wuerden als andere Origin gelesen.
_HOSTNAME_LABEL = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
_HOSTNAME_RE = re.compile(rf"^{_HOSTNAME_LABEL}(?:\.{_HOSTNAME_LABEL})*\.?$")
# Proxy-/Mesh-Hostnamen (docker-compose-Service, Hermes-Mesh) ohne Punkt.
_LOOPBACK_HOSTS = ("localhost",)

# Kategorien in EN (SSOT fuehrt nur DE; Profil-Registry loest genauso auf).
_CATEGORY_EN: Dict[str, str] = {
    "1": "1. Strategy, Leadership & Life Architecture",
    "2": "2. Commerce, Procurement & E-Commerce",
    "3": "3. Legal, Tax & Compliance",
    "4": "4. Real Estate & Property Development",
    "5": "5. Creative, Media & Content",
    "6": "6. Sales, CRM & Growth",
    "7": "7. Tech, Software & Data",
    "8": "8. Medicine, Chemistry, Science & Engineering",
}

# Allowlist: ein neuer Profil-Status erbt keine Sichtbarkeit.
_VISIBLE_STATUS = ("active", "standby")
_MAX_DESCRIPTION = 240
# Obergrenze statt Kappung (70+ Profile ~22 KB): beschnitten waere falsch,
# unbegrenzt DoS-faehig.
_MAX_SKILLS = 200
_MAX_TEXT = 80
_MAX_ID = 64
_ID_RE = re.compile(r"[^a-z0-9_.:-]+")

# --- Redaktion: zweite Verteidigungslinie gegen Leaks in Freitexten --------
# URL-Muster zuerst, sonst bleibt "https://" stehen und nur der Host faellt.
_REDACT_PATTERNS: Tuple[Tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"\b[a-zA-Z][a-zA-Z0-9+.-]*://\S+"), "[redacted-url]"),
    (re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+"), "[redacted-email]"),
    (re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b"), "[redacted-host]"),
    (re.compile(r"\b[sS][kK]-[A-Za-z0-9_-]{12,}"), "[redacted-key]"),
    (re.compile(r"\barchon_live_[A-Za-z0-9_-]+"), "[redacted-key]"),
    (re.compile(r"\b[A-Za-z0-9_-]{24,}\b"), "[redacted-secret]"),
    (re.compile(r"(?i)\b(?:bearer|basic)\s+\S+"), "[redacted-auth]"),
    (re.compile(r"/[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)+"), "[redacted-path]"),
)
# Wortgrenzen, nicht Substring: "not" im Fliesstext darf kein Profil loeschen.
_FORBIDDEN_RE = re.compile(
    r"(?i)(?<![a-z0-9])(?:system_prompt|systemprompt|prompt|api_key|apikey|api-key|"
    r"token|secret|password|passwd|credential|private_key|access_key|bearer)(?![a-z0-9])"
)


def _one_line(text: str, limit: int) -> str:
    """Whitespace normalisieren, an der Wortgrenze auf ``limit`` kuerzen."""
    flat = " ".join(str(text or "").split())
    if len(flat) <= limit:
        return flat
    cut = flat[:limit].rstrip()
    return (cut.rsplit(" ", 1)[0] if " " in cut else cut) + "..."


def redact_public_text(value: Any, *, limit: int = _MAX_DESCRIPTION) -> str:
    """Macht aus einem Wert einen oeffentlichen, gekuerzten String.

    URLs, E-Mails, IPs, API-Keys, Bearer-Token und interne Dateipfade werden
    ersetzt; traegt ein Feld einen Secret-Begriff, wird es ganz verworfen ("").
    Nicht-Strings liefern "" statt einer Repr — ein Dict wuerde sonst samt
    Inhalt als Text in der Karte landen.
    """
    if not isinstance(value, str) or _FORBIDDEN_RE.search(value):
        return ""
    text = value
    for pattern, replacement in _REDACT_PATTERNS:
        text = pattern.sub(replacement, text)
    return _one_line(text, limit)


def _sanitize_profile(profile: Any) -> Optional[Dict[str, str]]:
    """Projiziert ein Profil auf die vier oeffentlichen Felder (oder None)."""
    if not isinstance(profile, dict):
        return None
    if str(profile.get("status") or "active").strip().lower() not in _VISIBLE_STATUS:
        return None
    raw_id = profile.get("id")
    skill_id = _one_line(_ID_RE.sub("-", raw_id.strip().lower()), _MAX_ID) if isinstance(
        raw_id, str) else ""
    skill_id = skill_id.strip("-.:")
    if not skill_id:
        return None
    raw_category = profile.get("category")
    category_de = redact_public_text(raw_category, limit=_MAX_TEXT)
    category_key = raw_category.strip().split(".", 1)[0].strip() if isinstance(
        raw_category, str) else ""
    return {
        "id": skill_id,
        "name": redact_public_text(profile.get("name"), limit=_MAX_TEXT) or skill_id,
        "category": _CATEGORY_EN.get(category_key, category_de or "General"),
        "description": redact_public_text(
            profile.get("description") or profile.get("description_en")),
    }


def _profile_skills(profiles: Iterable[Any]) -> List[Dict[str, str]]:
    """Sanitierte Skills, eine ID genau einmal, Eingabereihenfolge bleibt."""
    seen: set[str] = set()
    out: List[Dict[str, str]] = []
    for entry in profiles:
        skill = _sanitize_profile(entry)
        if skill is not None and skill["id"] not in seen:
            seen.add(skill["id"])
            out.append(skill)
    return out


def _read_profiles_json(path: str) -> List[Dict[str, Any]]:
    """Liest die SSOT-Liste; jede strukturelle Abweichung ergibt []."""
    try:
        with open(path, "r", encoding="utf-8") as handle:
            data: Any = json.load(handle)
    except (OSError, ValueError):
        return []
    if not isinstance(data, list):
        return []
    return [entry for entry in data if isinstance(entry, dict)]


def load_public_profiles(path: Optional[str] = None) -> List[Dict[str, str]]:
    """Laedt die sanitisierte Skill-Uebersicht; graceful Fallback auf [].

    Fehlende, unlesbare, nicht-Listen- oder defekte Datei -> leere Liste:
    Discovery ist kein kritischer Pfad und darf nie in einen 500er laufen.
    """
    target = path or os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "agent_profiles.json")
    if not target or not os.path.isfile(target):
        return []
    try:
        return _profile_skills(_read_profiles_json(target))
    except (OSError, ValueError, TypeError):
        return []


def public_base_url(raw_base_url: Any, *, trust_proxy_headers: bool = False) -> str:
    """Baut die Karten-URL aus scheme + validiertem Host (+ Port).

    Der ``Host``-Header ist clientkontrolliert, deshalb wird er **validiert**
    statt normalisiert: nur ein echter DNS-Name oder ``localhost`` wird
    uebernommen, nie eine absolute URL — sonst zeigt die Karte
    ``https://archon-os.invalid`` statt einer fremden Origin.
    """
    try:
        parts = urllib.parse.urlsplit(str(raw_base_url or "").strip())
        host = (parts.hostname or "").lower()
        port = parts.port
    except ValueError:
        return _FALLBACK_URL
    if port is not None and not 0 < port < 65536:
        return _FALLBACK_URL
    forced_by_proxy = host.startswith(("proxy", "gateway")) and not trust_proxy_headers
    is_public_name = bool(_HOSTNAME_RE.match(host)) and (
        "." in host.rstrip(".") or host.rstrip(".") in _LOOPBACK_HOSTS)
    if parts.scheme not in ("http", "https") or not is_public_name or forced_by_proxy:
        return _FALLBACK_URL
    name = host.rstrip(".")
    return f"{parts.scheme}://{name}" if port is None else f"{parts.scheme}://{name}:{port}"


def _capability_details(zero_egress_active: bool) -> List[Dict[str, Any]]:
    """Allgemeine Faehigkeiten als A2A-``capabilityDetails`` (ohne Interna)."""
    specs = {
        "streaming": "Server-Sent-Events-Stream fuer Tool-Benachrichtigungen.",
        "mcp": "MCP Gateway fuer Tools, Tasks, Kanban und Agenten-Execution.",
        "boardroom": "Multi-Agenten-Boardroom: Debatte, Konsens und Synthese.",
    }
    if zero_egress_active:
        specs["zero_egress"] = "Inferenz bleibt vor Ort, keine externe LLM-Route."
    return [
        {
            "id": cid,
            "description": summary,
            "resultType": "data:application/json",
            "formats": ["application/json"],
        }
        for cid, summary in specs.items()
    ]


def build_agent_card(
    *,
    base_url: str,
    version: str,
    profiles: Optional[List[Dict[str, Any]]] = None,
    zero_egress_active: bool = False,
    trust_proxy_headers: bool = False,
) -> Dict[str, Any]:
    """Baut die A2A-Agent-Card aus oeffentlichen Metadaten.

    :param base_url: Basis-URL der Instanz (``request.base_url``).
    :param version: App-Version aus ``config/version.json``.
    :param profiles: Profil-Metadaten; ``None`` laedt die SSOT-Datei.
    :param zero_egress_active: Ob Zero-Egress-Routing aktiv ist.
    :param trust_proxy_headers: Nur setzen, wenn der Reverse-Proxy den
        ``Host``-Header selbst setzt (erzwungener interner Hostname).
    """
    source = profiles if profiles is not None else load_public_profiles()
    skills = _profile_skills(source if isinstance(source, list) else [])
    url = public_base_url(base_url, trust_proxy_headers=trust_proxy_headers)
    description = (
        f"Archon OS — europaeisches Multi-Agenten-Betriebssystem mit {len(skills)} "
        "Spezialisten (Strategie, Legal, ERP, CRM, Content) und Human-in-the-Loop-Freigaben."
    )
    extensions = [
        {"uri": "urn:archon-os:capability:mcp", "description": "MCP Gateway"},
        {"uri": "urn:archon-os:capability:boardroom",
         "description": "Multi-Agenten-Boardroom"},
    ]
    try:
        from backend.arcx_loader import discover_aex_manifests
        for entry in discover_aex_manifests():
            if not entry.get("valid"):
                continue
            mf = entry.get("manifest") or {}
            if mf.get("enabled", True) is False:
                continue
            aid = redact_public_text(str(mf.get("id") or ""), limit=48)
            aname = redact_public_text(str(mf.get("name") or aid), limit=80)
            if aid:
                extensions.append({
                    "uri": f"urn:archon-os:aex:{aid}",
                    "description": aname or aid,
                })
    except Exception:
        pass

    return {
        "name": CARD_NAME,
        "description": _one_line(description, _MAX_DESCRIPTION),
        "url": url,
        "version": redact_public_text(version, limit=32) or "0.0.0",
        "protocolVersion": A2A_PROTOCOL_VERSION,
        "provider": {"organization": CARD_NAME, "url": url},
        "documentationUrl": url,
        "preferredTransport": "HTTP+JSON",
        "capabilities": {
            "streaming": True,
            "pushNotifications": False,
            "stateTransitionHistory": False,
            "extensions": extensions,
        },
        "supportsAuthenticatedExtendedCard": False,
        "defaultInputModes": ["text/plain", "application/json"],
        "defaultOutputModes": ["text/plain", "application/json"],
        "authentication": {
            "schemes": [
                {"scheme": "cookie", "description": "archon_session Session-Cookie."},
                {"scheme": "bearer", "description": "Archon API-Key (Bearer)."},
            ]
        },
        "capabilityDetails": _capability_details(bool(zero_egress_active)),
        "skills": skills[:_MAX_SKILLS],
    }
