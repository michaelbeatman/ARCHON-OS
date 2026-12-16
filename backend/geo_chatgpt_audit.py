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

import json
import re
from typing import Any, Dict, Iterator, List, Optional, Tuple
from urllib.parse import urlparse

SCHEMA = "archon.geo.chatgpt-network-audit/1"

# Schlüssel, unter denen Suchqueries stehen können (lowercase).
_QUERY_KEYS = frozenset({"search_query", "search_queries", "searchqueries", "queries"})
# Schlüssel, unter denen eine URL stehen kann.
_URL_KEYS = ("url", "link", "source_url", "href")
# Schlüssel, unter denen ein Seitentitel stehen kann.
_TITLE_KEYS = ("title", "name", "headline")
# Pfad-Hinweise: Quellen unter diesen Zweigen gelten als zitiert.
_CITED_HINTS = (
    "citation", "citations", "cited", "reference", "references",
    "annotation", "annotations", "content_reference", "content_references",
)
# Eigene ChatGPT-/OpenAI-URLs sind keine Suchquellen.
_EXCLUDED_DOMAINS = frozenset({
    "chatgpt.com", "chat.openai.com", "openai.com", "auth.openai.com",
    "cdn.oaistatic.com", "cdn.openai.com", "help.openai.com",
})
# Listen-/Vergleichsformate, die in KI-Suchergebnissen besonders oft zitiert werden.
_LISTICLE_RE = re.compile(
    r"\b(best|top|vs\.?|versus|alternatives?|compare|comparison|review|reviews|guide|"
    r"checklist|vergleich|liste|alternativen|beste[nr]?)\b",
    re.IGNORECASE,
)
# "q": "..." in rohen Strings (z. B. web.run({"search_query":[{"q":"..."}]})).
_RAW_QUERY_RE = re.compile(r'"q"\s*:\s*"((?:[^"\\]|\\.){2,300})"')
_SSE_DATA_RE = re.compile(r"^data:\s*(.+)$")


# ---------------------------------------------------------------------------
# Payload laden
# ---------------------------------------------------------------------------

def load_payload(raw: str) -> Any:
    """Parst JSON oder einen SSE-Stream (``data: {...}``) zu einem Python-Objekt.

    Wirft ``ValueError``, wenn weder JSON noch SSE erkannt wird.
    """
    if isinstance(raw, (bytes, bytearray)):
        raw = raw.decode("utf-8", "replace")
    text = (raw or "").lstrip("\ufeff").strip()
    if not text:
        raise ValueError("leerer Dump")
    try:
        return json.loads(text)
    except ValueError:
        pass
    events: List[Any] = []
    for line in text.splitlines():
        m = _SSE_DATA_RE.match(line.strip())
        if not m:
            continue
        chunk = m.group(1).strip()
        if not chunk or chunk == "[DONE]":
            continue
        try:
            events.append(json.loads(chunk))
        except ValueError:
            continue
    if events:
        return events
    raise ValueError("Dump ist weder JSON noch SSE (data: {...})")


# ---------------------------------------------------------------------------
# Rekursive Extraktion
# ---------------------------------------------------------------------------

def _walk(node: Any, path: Tuple[str, ...] = ()) -> Iterator[Tuple[Tuple[str, ...], Any]]:
    """Liefert (Pfad, Knoten) für jeden Knoten im Baum. Listen zählen als ``[]``."""
    yield path, node
    if isinstance(node, dict):
        for key, value in node.items():
            yield from _walk(value, path + (str(key).lower(),))
    elif isinstance(node, list):
        for item in node:
            yield from _walk(item, path + ("[]",))


def _iter_query_strings(value: Any) -> Iterator[str]:
    """Zieht Query-Strings aus einer Liste/einem Dict/einem String."""
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for key in ("q", "query", "text", "search_query", "term"):
            v = value.get(key)
            if isinstance(v, str) and v.strip():
                yield v
                break
    elif isinstance(value, list):
        for item in value:
            yield from _iter_query_strings(item)


def extract_fanout_queries(payload: Any) -> List[str]:
    """Sammelt alle Suchqueries, die ChatGPT intern ausgeführt hat (dedupliziert, in Reihenfolge)."""
    out: List[str] = []
    seen = set()

    def add(q: Any) -> None:
        text = " ".join(str(q or "").split()).strip().strip('"').strip()
        if not (2 <= len(text) <= 300):
            return
        key = text.casefold()
        if key in seen:
            return
        seen.add(key)
        out.append(text)

    for _path, node in _walk(payload):
        if isinstance(node, dict):
            for key, value in node.items():
                if str(key).lower() in _QUERY_KEYS:
                    for q in _iter_query_strings(value):
                        add(q)
        elif isinstance(node, str) and "search_query" in node:
            for m in _RAW_QUERY_RE.finditer(node):
                add(m.group(1).replace('\\"', '"'))
    return out


def _domain(url: str) -> str:
    try:
        host = (urlparse(url).hostname or "").lower()
    except ValueError:
        return ""
    return host[4:] if host.startswith("www.") else host


def extract_sources(payload: Any) -> List[Dict[str, Any]]:
    """Sammelt alle abgerufenen/zitierten Quellen als ``{url, domain, title, ref_id, cited}``."""
    found: Dict[str, Dict[str, Any]] = {}
    order: List[str] = []

    def add(url: Any, title: str = "", ref_id: str = "", cited: bool = False) -> None:
        if not isinstance(url, str):
            return
        url = url.strip()
        if not url.startswith(("http://", "https://")):
            return
        dom = _domain(url)
        if not dom or dom in _EXCLUDED_DOMAINS:
            return
        key = url.split("#", 1)[0]
        cur = found.get(key)
        if cur is None:
            found[key] = {
                "url": key,
                "domain": dom,
                "title": (title or "").strip(),
                "ref_id": str(ref_id or ""),
                "cited": bool(cited),
            }
            order.append(key)
            return
        if cited:
            cur["cited"] = True
        if not cur["title"] and title:
            cur["title"] = title.strip()
        if not cur["ref_id"] and ref_id:
            cur["ref_id"] = str(ref_id)

    for path, node in _walk(payload):
        if not isinstance(node, dict):
            continue
        joined = ".".join(path)
        hint = any(h in joined for h in _CITED_HINTS)
        url = ""
        for key in _URL_KEYS:
            v = node.get(key)
            if isinstance(v, str) and v.startswith(("http://", "https://")):
                url = v
                break
        title = ""
        for key in _TITLE_KEYS:
            v = node.get(key)
            if isinstance(v, str) and v.strip():
                title = v
                break
        ref_id = ""
        for key in ("ref_id", "refid", "ref"):
            v = node.get(key)
            if isinstance(v, (str, int)) and str(v).strip():
                ref_id = str(v)
                break
        cited = bool(ref_id) or node.get("cited") is True or hint
        if url:
            add(url, title, ref_id, cited)
        # ChatGPT content_references führen URLs teils nur in safe_urls.
        for key in ("safe_urls", "urls"):
            v = node.get(key)
            if isinstance(v, list):
                for u in v:
                    add(u, title, ref_id, True)
    return [found[k] for k in order]


# ---------------------------------------------------------------------------
# Auswertung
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


# ---------------------------------------------------------------------------
# Markdown-Bericht
# ---------------------------------------------------------------------------

def _md(value: Any) -> str:
    return " ".join(str(value or "").split()).replace("|", "\\|")


def render_markdown(report: Dict[str, Any], *, title: str = "GEO-Auswertung: ChatGPT-Netzwerk-JSON") -> str:
    """Rendert den Bericht aus ``analyze_chatgpt_network_json`` als Markdown."""
    brand = report.get("brand") or {}
    inp = report.get("input") or {}
    lines: List[str] = [f"# {title}", ""]

    name = brand.get("name") or "(keine Marke angegeben)"
    status = "zitiert" if brand.get("cited") else "nicht zitiert"
    lines.append(
        f"**Marke:** {_md(name)} · **Domain:** {_md(brand.get('domain') or '-')} · "
        f"**Status:** {status} · **Fan-out-Queries:** {inp.get('queries', 0)} · "
        f"**Quellen:** {inp.get('sources', 0)} abgerufen, {inp.get('cited', 0)} zitiert"
    )
    lines.append("")

    lines.append("## Kurzfazit")
    lines.append("")
    patterns = report.get("patterns") or []
    if patterns:
        for p in patterns:
            lines.append(f"- {p}")
    else:
        lines.append("- Keine Auffälligkeiten gefunden.")
    lines.append("")

    lines.append("## Fan-out-Queries")
    lines.append("")
    queries = report.get("queries") or []
    if queries:
        for i, q in enumerate(queries, 1):
            lines.append(f"{i}. {q}")
    else:
        lines.append("_Keine Suchqueries im Dump._")
    lines.append("")

    cited = [s for s in report.get("sources", []) if s.get("cited")]
    lines.append("## Zitierte Seiten")
    lines.append("")
    if cited:
        lines.append("| # | Titel | Domain | URL |")
        lines.append("| - | ----- | ------ | --- |")
        for i, s in enumerate(cited, 1):
            lines.append(
                f"| {i} | {_md(s.get('title') or '-')} | {_md(s['domain'])} | {_md(s['url'])} |"
            )
    else:
        lines.append("_Keine zitierten Seiten im Dump._")
    lines.append("")

    retrieved_only = [s for s in report.get("sources", []) if not s.get("cited")]
    if retrieved_only:
        lines.append("## Abgerufen, aber nicht zitiert")
        lines.append("")
        lines.append("| # | Titel | Domain | URL |")
        lines.append("| - | ----- | ------ | --- |")
        for i, s in enumerate(retrieved_only, 1):
            lines.append(
                f"| {i} | {_md(s.get('title') or '-')} | {_md(s['domain'])} | {_md(s['url'])} |"
            )
        lines.append("")

    domains = report.get("domains") or []
    if domains:
        lines.append("## Domänen")
        lines.append("")
        lines.append("| Domain | zitiert | abgerufen |")
        lines.append("| ------ | ------- | --------- |")
        for d in domains:
            lines.append(f"| {_md(d['domain'])} | {d.get('cited', 0)} | {d.get('retrieved', 0)} |")
        lines.append("")

    lines.append("## Maßnahmenliste")
    lines.append("")
    actions = report.get("actions") or []
    if actions:
        lines.append("| Prio | Maßnahme | Warum | Beleg |")
        lines.append("| ---- | -------- | ----- | ----- |")
        for a in actions:
            lines.append(
                f"| {a.get('priority', '')} | {_md(a.get('action'))} | {_md(a.get('why'))} | "
                f"{_md(' ; '.join(a.get('evidence') or []) or '-')} |"
            )
    else:
        lines.append("_Keine Maßnahmen abgeleitet._")
    lines.append("")
    return "\n".join(lines)
