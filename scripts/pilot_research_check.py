# -*- coding: utf-8 -*-
"""Kurzer Echttest der Recherche-Suchwege: python scripts/pilot_research_check.py "Thema".

Macht genau eine bezahlte Websuche (rund 1 US-Cent) und schreibt nichts in die Projektdaten.
"""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import research_engine as base  # noqa: E402
from backend import research_web_search as web_search  # noqa: E402


def main() -> int:
    topic = " ".join(sys.argv[1:]).strip() or "Gebrannte Mandeln vom Weihnachtsmarkt"
    meter: dict = {"cost_usd": 0.0, "warnings": []}
    web = web_search.search_openrouter_web(topic, meter=meter)
    wiki = web_search.wikipedia_with_fallback(base.search_wikipedia, topic, 3, meter)
    videos = web_search.youtube_hook_examples(topic, meter=meter)
    domains = sorted({hit["domain"] for hit in web + wiki})
    print(f"Thema: {topic}")
    print(f"Websuche: {len(web)} Treffer, Kosten {meter['cost_usd']:.4f} USD")
    print(f"Wikipedia: {len(wiki)} Treffer")
    print(f"YouTube: {len(videos)} Beispiele")
    for video in videos[:3]:
        print(f"  - {video['title']} ({video['views']} Aufrufe)")
    print(f"Domains: {', '.join(domains) or 'keine'}")
    print(f"Warnungen: {' | '.join(meter['warnings']) or 'keine'}")
    ok = bool(web) and bool(wiki) and len(domains) >= 2
    print("ERGEBNIS: OK" if ok else "ERGEBNIS: FEHLER")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
