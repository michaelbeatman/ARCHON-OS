#!/usr/bin/env python3
"""WP-7 API Surface Audit CLI: measure registered FastAPI routes against static refs & live traffic.

Usage:
    python scripts/audit_api_surface.py
    python scripts/audit_api_surface.py --json
    python scripts/audit_api_surface.py --min-days 30
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.api_surface_telemetry import (
    ApiSurfaceTelemetry,
    build_audit_report,
    extract_api_routes,
)

_SCAN_DIRS = ("static", "frontend", "scripts", "plugins", ".agents", "backend")
_SCAN_EXTS = {".js", ".ts", ".tsx", ".jsx", ".html", ".py", ".sh", ".ps1", ".md"}
_PARAM_RE = re.compile(r"\{[^}]+\}")


def _static_prefix_needle(path: str) -> str:
    """Convert '/api/v2/foo/{id}/bar' to its longest literal prefix '/api/v2/foo/'."""
    m = _PARAM_RE.search(path)
    if not m:
        return path
    return path[: m.start()]


def collect_static_references(root: Path, routes: list[dict[str, object]]) -> set[str]:
    """Return route paths whose static literal prefix appears in client/script code."""
    corpus_parts: list[str] = []
    for rel in _SCAN_DIRS:
        base = root / rel
        if not base.exists():
            continue
        for p in base.rglob("*"):
            if not p.is_file() or p.suffix.lower() not in _SCAN_EXTS:
                continue
            if "node_modules" in p.parts or ".next" in p.parts or "__pycache__" in p.parts:
                continue
            try:
                corpus_parts.append(p.read_text(encoding="utf-8", errors="ignore"))
            except Exception:
                continue
    corpus = "\n".join(corpus_parts)

    matched: set[str] = set()
    for r in routes:
        path = str(r["path"])
        needle = _static_prefix_needle(path)
        if needle and needle in corpus:
            matched.add(path)
    return matched


def main() -> int:
    parser = argparse.ArgumentParser(description="Audit Archon OS API surface (static + live telemetry).")
    parser.add_argument("--json", action="store_true", help="Print machine-readable JSON report")
    parser.add_argument("--min-days", type=int, default=30, help="Observation window before removal (default: 30)")
    parser.add_argument(
        "--telemetry-file",
        default=str(ROOT / "data" / "api_surface_usage.json"),
        help="Path to live api_surface_usage.json",
    )
    args = parser.parse_args()

    import main as app_main

    routes = extract_api_routes(app_main.app.routes)
    static_refs = collect_static_references(ROOT, routes)
    telemetry = ApiSurfaceTelemetry(state_path=Path(args.telemetry_file))
    report = build_audit_report(
        app_main.app.routes,
        telemetry=telemetry,
        static_referenced_paths=static_refs,
        min_observation_days=args.min_days,
    )

    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return 0

    print(f"API Surface Audit — Observation: {report['observation_days']}d / {report['min_observation_days']}d")
    print(f"Ready for removal: {report['ready_for_removal']}")
    print(
        f"Total /api routes: {report['total_api_routes']} | "
        f"Live active: {report['live_active_count']} | "
        f"Deprecated: {report['deprecated_count']} | "
        f"Zero-usage candidates: {report['zero_usage_candidate_count']}"
    )
    print("\nBreakdown by prefix group:")
    for grp, stats in report["by_group"].items():
        print(
            f"  {grp:28s} total={stats['total']:4d}  live={stats['live_active']:4d}  "
            f"static_only={stats['static_only']:4d}  zero={stats['zero_usage']:4d}  "
            f"deprecated={stats['deprecated']:4d}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
