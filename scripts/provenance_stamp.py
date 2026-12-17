#!/usr/bin/env python3
"""Herkunftsnachweis (Provenance) an eine Datei hängen (#50, Ideen-Tabelle 15.12.2026).

Hängt den Art.-50-Hinweis + den maschinenlesbaren Provenance-Block an ein
Markdown-/Text- oder JSON-Dokument und vermerkt die Kennzeichnung in der
Audit-Chain (``category="provenance"``).

Usage:
    python scripts/provenance_stamp.py bericht.md --origin ai_assisted --model gpt-5 --agent content_agent
    python scripts/provenance_stamp.py export.json --origin ai_generated --out export.marked.json
    python scripts/provenance_stamp.py bericht.md --origin human --no-audit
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

from backend.provenance import (  # noqa: E402
    ORIGIN_LABELS,
    build_provenance,
    record_provenance,
    stamp_json_text,
    stamp_markdown,
)


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Herkunftsnachweis (Provenance) an eine Datei hängen.")
    parser.add_argument("path", help="Markdown-/Text- oder JSON-Datei")
    parser.add_argument("--origin", default="ai_assisted", choices=sorted(ORIGIN_LABELS),
                        help="Herkunft des Inhalts (Default: ai_assisted)")
    parser.add_argument("--model", default="", help="Modellname, falls bekannt")
    parser.add_argument("--agent", default="", help="Agent-/Rollen-ID, falls bekannt")
    parser.add_argument("--source", default="", help="freier Herkunftsvermerk (Default: Dateiname)")
    parser.add_argument("--out", default="", help="Zieldatei (Default: Eingabedatei überschreiben)")
    parser.add_argument("--no-audit", action="store_true", help="keinen Audit-Chain-Eintrag schreiben")
    args = parser.parse_args(argv)

    src = Path(args.path)
    if not src.is_file():
        parser.error(f"Datei nicht gefunden: {src}")
    raw = src.read_text(encoding="utf-8")
    is_json = src.suffix.lower() == ".json"

    provenance = build_provenance(
        raw,
        origin=args.origin,
        model=args.model,
        agent_id=args.agent,
        source=args.source or src.name,
    )
    try:
        marked = stamp_json_text(raw, provenance) if is_json else stamp_markdown(raw, provenance)
    except ValueError as exc:
        print(f"Fehler: {exc}", file=sys.stderr)
        return 2

    target = Path(args.out) if args.out else src
    target.write_text(marked, encoding="utf-8")

    audit = None
    if not args.no_audit:
        audit = record_provenance(provenance, action="file_marked", agent_id=args.agent or "archon-provenance")

    print(json.dumps({
        "status": "stamped",
        "file": str(target),
        "provenance_id": provenance["provenance_id"],
        "content_sha256": provenance["content_sha256"],
        "audit_recorded": bool(audit),
    }, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
