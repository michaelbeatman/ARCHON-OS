"""Block 2B: Distribution- & GEO-Loops mit REM-Evidenzpflicht, Kanban-HITL & § 7 UWG-Schutz.

Enthält vier wiederverwendbare, rein lokale / deterministische Bausteine:
1. HARO / Source-of-Sources PR-Triage gegen `distribution-intern/artefakte/pr/pitch_bank_haro_sos.md`
2. Google Search Console Seite-2-Hebel (Pos. 11–20) + Kaufabsichts-Regex (`vs|alternative|better than`)
3. Google Forums Tab GEO-Target-Builder (mit REM-Belegpflicht)
4. Harter § 7 UWG-Guard gegen unaufgeforderte Cold-E-Mails ohne Opt-in (Sellbird-Schutz)
"""
from __future__ import annotations

import re
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import quote_plus

DEFAULT_PITCH_BANK = Path("distribution-intern") / "artefakte" / "pr" / "pitch_bank_haro_sos.md"

_BUYING_INTENT_RE = re.compile(
    r"\b(?:vs\.?|versus|alternative(?:n|s)?|better\s+than|vergleich|ersetzen|pricing|kosten|self[- ]hosted)\b",
    re.IGNORECASE,
)


def enforce_uwg_outreach_guard(channel: str, *, has_opt_in: bool = False) -> Dict[str, Any]:
    """§ 7 UWG-Schutz (DE/EU): Blockt automatisierten Cold-Email-Versand ohne Einwilligung."""
    ch = (channel or "").strip().lower()
    if ch in ("cold_email", "cold_mail", "unsolicited_email") and not has_opt_in:
        return {
            "allowed": False,
            "error_code": "UWG_PARAGRAPH_7_BLOCKED",
            "reason": "Unaufgeforderte Cold-E-Mails ohne Opt-in sind nach § 7 UWG unzulässig (Autopilot gesperrt).",
            "requires_hitl": True,
        }
    return {"allowed": True, "requires_hitl": True, "channel": ch}


def match_haro_sos_queries(
    queries: List[Dict[str, Any]],
    *,
    pitch_bank_path: Optional[Path] = None,
) -> List[Dict[str, Any]]:
    """Matcht HARO-/Source-of-Sources-Journalistenanfragen gegen die lokale Pitch-Bank.

    Jeder Treffer wird als Entwurfs-Kandidat mit `requires_hitl=True` markiert.
    """
    bank_file = pitch_bank_path or DEFAULT_PITCH_BANK
    bank_text = bank_file.read_text(encoding="utf-8", errors="ignore").lower() if bank_file.exists() else ""
    keywords = {
        w for w in re.findall(r"[a-zA-ZäöüÄÖÜß0-9_-]{4,}", bank_text)
        if w not in {"https", "http", "this", "that", "with", "from", "have", "your", "will", "about", "oder", "sind", "wird", "eine", "einen"}
    }

    matches: List[Dict[str, Any]] = []
    for q in queries or []:
        subject = str(q.get("subject") or "").strip()
        body = str(q.get("body") or "").strip()
        hay = f"{subject} {body}".lower()
        q_words = set(re.findall(r"[a-zA-ZäöüÄÖÜß0-9_-]{4,}", hay))
        overlap = sorted(q_words & keywords)
        if overlap:
            matches.append({
                "query_id": str(q.get("id") or subject[:24]),
                "publication": str(q.get("publication") or "unknown"),
                "subject": subject,
                "matched_keywords": overlap[:10],
                "score": len(overlap),
                "requires_hitl": True,
                "evidence_source": str(bank_file),
            })
    matches.sort(key=lambda m: m["score"], reverse=True)
    return matches


def filter_gsc_page2_and_buying_intent(
    rows: List[Dict[str, Any]],
    *,
    min_impressions: int = 50,
    min_pos: float = 11.0,
    max_pos: float = 20.0,
) -> List[Dict[str, Any]]:
    """Filtert GSC-Keywords auf Seite 2 (Pos. 11–20) mit hohen Impressionen und markiert
    High-Intent-Kaufabsichts-Queries (Edward-Sturm-Regex)."""
    selected: List[Dict[str, Any]] = []
    for r in rows or []:
        query = str(r.get("query") or "").strip()
        if not query:
            continue
        pos = float(r.get("position") or 0.0)
        impr = int(r.get("impressions") or 0)
        clicks = int(r.get("clicks") or 0)
        is_page2 = min_pos <= pos <= max_pos and impr >= min_impressions
        is_buying_intent = bool(_BUYING_INTENT_RE.search(query))
        if is_page2 or (is_buying_intent and impr >= min_impressions):
            selected.append({
                "query": query,
                "position": pos,
                "impressions": impr,
                "clicks": clicks,
                "page2_opportunity": is_page2,
                "buying_intent": is_buying_intent,
                "requires_hitl": True,
            })
    selected.sort(key=lambda x: (x["buying_intent"], x["impressions"]), reverse=True)
    return selected


def build_google_forums_geo_targets(prompts: List[str]) -> List[Dict[str, Any]]:
    """Erzeugt strukturierte Suchziele für Googles Foren-Tab (GEO-Sichtbarkeit) inkl. REM-Belegpflicht."""
    targets: List[Dict[str, Any]] = []
    for raw in prompts or []:
        p = str(raw or "").strip()
        if not p:
            continue
        targets.append({
            "prompt": p,
            "google_forums_url": f"https://www.google.com/search?q={quote_plus(p)}&udm=18",
            "evidence_required": True,
            "requires_hitl": True,
        })
    return targets
