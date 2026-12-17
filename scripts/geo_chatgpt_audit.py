#!/usr/bin/env python3
"""GEO-Auswertung eines ChatGPT-Netzwerk-Dumps (#55, Ideen-Tabelle 15.12.2026).

Dump holen: ChatGPT-Antwort im Web öffnen → DevTools → Netzwerk → den Request
auf ``/c/`` (bzw. ``/backend-api/conversation``) anklicken → Tab „Response“ →
alles kopieren und als Datei speichern.

Usage:
    python scripts/geo_chatgpt_audit.py dump.json --brand "Archon OS" \\
        --brand-url https://michaelbeatman.github.io/ARCHON-OS/ --out geo-report.md
    python scripts/geo_chatgpt_audit.py dump.json --json geo-report.json
    cat dump.txt | python scripts/geo_chatgpt_audit.py - --brand "Archon OS"
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import List, Optional

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.geo_chatgpt_audit import analyze_chatgpt_network_json, render_markdown  # noqa: E402


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description="GEO-Auswertung: Fan-out-Queries, zitierte Seiten, Maßnahmenliste aus einem ChatGPT-Netzwerk-JSON."
    )
    parser.add_argument("dump", help="Pfad zur JSON-/SSE-Datei aus dem Netzwerk-Tab (oder '-' für stdin)")
    parser.add_argument("--brand", default="", help="Markenname, z. B. 'Archon OS'")
    parser.add_argument("--brand-url", default="", help="Marken-URL/Domain, z. B. https://example.com")
    parser.add_argument("--out", default="", help="Markdown-Bericht in diese Datei schreiben (sonst stdout)")
    parser.add_argument("--json", dest="json_out", default="", help="Rohbericht als JSON in diese Datei schreiben")
    parser.add_argument("--max-actions", type=int, default=8, help="maximale Zahl der Maßnahmen (Default 8)")
    args = parser.parse_args(argv)

    if args.dump == "-":
        raw = sys.stdin.read()
    else:
        path = Path(args.dump)
        if not path.is_file():
            parser.error(f"Dump nicht gefunden: {path}")
        raw = path.read_text(encoding="utf-8", errors="replace")

    try:
        report = analyze_chatgpt_network_json(
            raw, brand=args.brand, brand_url=args.brand_url, max_actions=args.max_actions
        )
    except ValueError as exc:
        print(f"Fehler: {exc}", file=sys.stderr)
        return 2

    markdown = render_markdown(report)
    if args.out:
        Path(args.out).write_text(markdown, encoding="utf-8")
        print(f"Markdown-Bericht: {args.out}")
    else:
        print(markdown)
    if args.json_out:
        Path(args.json_out).write_text(
            json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8"
        )
        print(f"JSON-Bericht: {args.json_out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
