"""backend/geo_chatgpt_audit.py
================================
GEO-Auswertung eines ChatGPT-Netzwerk-Dumps (#55, Ideen-Tabelle 15.12.2026).

So entsteht der Dump: ChatGPT-Antwort im Web öffnen, DevTools → Netzwerk →
den Request auf ``/c/`` (bzw. ``/backend-api/conversation``) anklicken, im
Tab „Response“ alles kopieren und als Datei speichern. Dieses Modul liest JSON
oder SSE (``data: {...}``-Zeilen) und beantwortet drei Fragen:

1. Welche Fan-out-Queries hat ChatGPT intern gesucht?
2. Welche Seiten wurden abgerufen, und welche davon wurden zitiert?
3. Was heißt das für die eigene Sichtbarkeit (Muster + priorisierte Maßnahmen)?

Stdlib-only, keine Netzwerkzugriffe. Die Extraktion ist bewusst tolerant: die
ChatGPT-Payloads ändern ihre Struktur regelmäßig, deshalb werden bekannte
Schlüssel (``search_query``, ``url``, ``ref_id``, ``safe_urls`` …) rekursiv
über den ganzen Baum gesucht statt ein starres Schema erwartet.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

from backend.geo_chatgpt_audit_extract import (  # noqa: F401 - oeffentliche Namen bleiben hier importierbar
    _CITED_HINTS,
    _EXCLUDED_DOMAINS,
    _QUERY_KEYS,
    _RAW_QUERY_RE,
    _SSE_DATA_RE,
    _TITLE_KEYS,
    _URL_KEYS,
    _domain,
    _iter_query_strings,
    _walk,
    extract_fanout_queries,
    extract_sources,
    load_payload,
)

SCHEMA = "archon.geo.chatgpt-network-audit/1"

# Listen-/Vergleichsformate, die in KI-Suchergebnissen besonders oft zitiert werden.
_LISTICLE_RE = re.compile(
    r"\b(best|top|vs\.?|versus|alternatives?|compare|comparison|review|reviews|guide|"
    r"checklist|vergleich|liste|alternativen|beste[nr]?)\b",
    re.IGNORECASE,
)


# ---------------------------------------------------------------------------
# Auswertung: Marken-Abgleich und Domain-Aggregation
# ---------------------------------------------------------------------------

def _brand_domain(brand_url: str) -> str:
    value = str(brand_url or "").strip()
    if not value:
        return ""
    if "://" not in value:
        value = "https://" + value
    return _domain(value)


def _brand_tokens(brand: str) -> List[str]:
    return [t for t in re.split(r"[^a-z0-9äöüß]+", str(brand or "").casefold()) if len(t) >= 3]


def _is_brand_source(source: Dict[str, Any], brand_domain: str, tokens: List[str]) -> bool:
    dom = source.get("domain", "")
    if brand_domain:
        return dom == brand_domain or dom.endswith("." + brand_domain)
    haystack = f"{source.get('title', '')} {source.get('url', '')}".casefold()
    return any(t in haystack for t in tokens)


def _aggregate_domains(sources: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    agg: Dict[str, Dict[str, Any]] = {}
    for s in sources:
        d = agg.setdefault(s["domain"], {"domain": s["domain"], "cited": 0, "retrieved": 0})
        if s["cited"]:
            d["cited"] += 1
        else:
            d["retrieved"] += 1
    rows = list(agg.values())
    for r in rows:
        r["total"] = r["cited"] + r["retrieved"]
    rows.sort(key=lambda r: (-r["cited"], -r["total"], r["domain"]))
    return rows


def analyze_chatgpt_network_json(
    payload: Any,
    *,
    brand: str = "",
    brand_url: str = "",
    max_actions: int = 8,
) -> Dict[str, Any]:
    """Wertet einen ChatGPT-Netzwerk-Dump aus und liefert den GEO-Bericht als Dict.

    ``payload`` darf Roh-Text (JSON/SSE) oder ein bereits geparstes Objekt sein.
    ``brand``/``brand_url`` sind optional; ohne sie entfällt die Lücken-Erkennung.
    """
    if isinstance(payload, (str, bytes, bytearray)):
        payload = load_payload(payload)

    queries = extract_fanout_queries(payload)
    sources = extract_sources(payload)
    cited = [s for s in sources if s["cited"]]
    retrieved_only = [s for s in sources if not s["cited"]]
    domains = _aggregate_domains(sources)

    brand_name = str(brand or "").strip()
    b_domain = _brand_domain(brand_url)
    tokens = _brand_tokens(brand_name)
    has_brand = bool(b_domain or tokens)
    brand_cited_urls = [
        s["url"] for s in cited if has_brand and _is_brand_source(s, b_domain, tokens)
    ]
    brand_cited = bool(brand_cited_urls)
    brand_retrieved_only = bool(has_brand) and any(
        _is_brand_source(s, b_domain, tokens) for s in retrieved_only
    )
    mentioned_in_queries = bool(tokens) and any(
        any(t in q.casefold() for t in tokens) for q in queries
    )

    # --- Muster ---------------------------------------------------------
    patterns: List[str] = []
    if not queries:
        patterns.append(
            "Keine Fan-out-Queries im Dump gefunden – die Antwort lief vermutlich ohne Websuche."
        )
    if cited:
        for d in [r for r in domains if r["cited"] >= 2][:3]:
            patterns.append(
                f"{d['cited']} von {len(cited)} zitierten Quellen kommen von {d['domain']}."
            )
    if sources and retrieved_only:
        patterns.append(
            f"{len(retrieved_only)} von {len(sources)} abgerufenen Seiten wurden nicht zitiert."
        )
    listicles = [s for s in cited if _LISTICLE_RE.search(f"{s.get('title', '')} {s['url']}")]
    if cited and len(listicles) * 2 >= len(cited):
        patterns.append(
            f"Listen-/Vergleichsformat dominiert: {len(listicles)} von {len(cited)} zitierten "
            "Titeln sind Listen, Vergleiche oder Ratgeber."
        )
    if brand_name and not brand_cited:
        patterns.append("Die Marke taucht in keiner zitierten Quelle auf.")
    if brand_name and queries and not mentioned_in_queries:
        patterns.append("Keine der Fan-out-Queries enthält den Markennamen.")

    # --- Maßnahmen ------------------------------------------------------
    actions: List[Dict[str, Any]] = []

    def act(priority: int, action: str, why: str, evidence: Optional[List[str]] = None) -> None:
        actions.append({
            "priority": priority,
            "action": action,
            "why": why,
            "evidence": [e for e in (evidence or []) if e],
        })

    if brand_name and not brand_cited and queries:
        for q in queries[:3]:
            act(
                1,
                f"Antwortseite für die Query „{q}“ bauen: H1 = Query, direkte Antwort im "
                "ersten Absatz, FAQ, Quellen mit Datum.",
                "Marke wird in keiner zitierten Quelle genannt.",
                [q],
            )
    elif brand_name and not brand_cited and not queries:
        act(
            1,
            "Ziel-Query festlegen, in ChatGPT stellen, Dump erneut auswerten – erst dann die "
            "Antwortseite bauen.",
            "Im Dump steckt keine Suche, also ist die Ziel-Query noch unbekannt.",
        )

    for d in [r for r in domains if r["cited"] >= 1 and r["domain"] != b_domain][:3]:
        urls = [s["url"] for s in cited if s["domain"] == d["domain"]][:2]
        act(
            2,
            f"Auf {d['domain']} gelistet werden (Verzeichnis, Gastbeitrag, Diskussion) – dort "
            "wird bereits zitiert.",
            f"{d['cited']} Zitierung(en) im Dump.",
            urls,
        )

    for s in retrieved_only[:3]:
        label = s.get("title") or s["url"]
        act(
            2,
            f"Abgerufene, aber nicht zitierte Seite angleichen: {label} – prüfen, ob Definition, "
            "Zahlen und Datum fehlen.",
            "Wurde abgerufen, aber nicht als Beleg verwendet.",
            [s["url"]],
        )

    if listicles:
        act(
            2,
            "Vergleichs-/Listenformat bedienen („Beste X für Y“ mit Tabelle, Stand und Quellen).",
            f"{len(listicles)} von {len(cited)} zitierten Seiten sind Listen oder Vergleiche.",
            [s["url"] for s in listicles[:3]],
        )

    act(
        3,
        "Zitierfähige Faktenblöcke ergänzen (Zahlen, Definitionen, Preise – jeweils mit Datum "
        "und Quelle), damit die Seite als Belegstelle taugt.",
        "Zitierfähigkeit hängt an prüfbaren Aussagen.",
    )
    act(
        3,
        "Nach 2–4 Wochen dieselbe Query erneut stellen, JSON erneut auswerten und die Differenz "
        "vergleichen.",
        "Wirkung messbar machen (Vorher/Nachher).",
    )

    actions.sort(key=lambda a: a["priority"])
    actions = actions[: max(1, int(max_actions))]

    gaps: List[Dict[str, str]] = []
    if brand_name and not brand_cited:
        gaps = [{"query": q, "reason": "brand_not_cited"} for q in queries]

    return {
        "schema": SCHEMA,
        "brand": {
            "name": brand_name,
            "domain": b_domain,
            "cited": brand_cited,
            "retrieved_only": brand_retrieved_only,
            "mentioned_in_queries": mentioned_in_queries,
            "cited_urls": brand_cited_urls,
        },
        "input": {
            "queries": len(queries),
            "sources": len(sources),
            "cited": len(cited),
            "retrieved_only": len(retrieved_only),
        },
        "queries": queries,
        "sources": sources,
        "domains": domains,
        "gaps": gaps,
        "patterns": patterns,
        "actions": actions,
    }


def render_markdown(
    report: Dict[str, Any], *, title: str = "GEO-Auswertung: ChatGPT-Netzwerk-JSON"
) -> str:
    """Rendert den Bericht aus ``analyze_chatgpt_network_json`` als Markdown.

    Der Renderer lebt in ``backend.geo_chatgpt_audit_render`` (LOC-Budget);
    hier bleibt der bisherige Importpfad ``from backend.geo_chatgpt_audit
    import render_markdown`` erhalten.
    """
    from backend.geo_chatgpt_audit_render import render_markdown as _render

    return _render(report, title=title)
