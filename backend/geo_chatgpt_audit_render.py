"""backend/geo_chatgpt_audit_render.py
==================================
Markdown-Renderer fuer die GEO-Auswertung (ChatGPT-Netzwerk-JSON, #55).

Getrennt vom Parser/Analyzer (``backend.geo_chatgpt_audit``), damit kein Modul
das 400-LOC-Budget des Architektur-Gates (D09/F73) reisst.
"""

from __future__ import annotations

from typing import Any, Dict, List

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
