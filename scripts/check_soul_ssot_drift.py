#!/usr/bin/env python3
"""Audit D15: Drift zwischen kanonischem souls/ und den Runtime-Caches melden.

Die Runtime-Bäume (.hermes/profiles, data/hermes_profiles) sind gitignorierte
Caches. Ein Runtime-SOUL gilt als synchron, wenn sein Inhalt exakt einem der
kanonischen Varianten desselben Agenten entspricht (DE/EN, Compact/Pro/Full).
So bleiben Sprach- und Moduswechsel erlaubt, aber inhaltliche Divergenz wird
erkannt.

Usage:
    python scripts/check_soul_ssot_drift.py --allow-missing   # CI
    python scripts/check_soul_ssot_drift.py                   # lokal streng
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CANON = ROOT / "souls"
RUNTIMES = (ROOT / ".hermes" / "profiles", ROOT / "data" / "hermes_profiles")
SOUL_PREFIXES = ("SOUL.md", "SOUL_COMPACT.md", "SOUL_PRO.md", "SOUL_FULL.md")

# D15/MED: nur explizit freigegebene Fremd-Caches sind toleriert. `alpha` und
# `micha` wurden bewusst aus der SSOT entfernt; die restlichen drei stammen
# von fremden Tools. Jeder OTHER Fremd-Cache ist ab jetzt ein harter Drift.
ALLOWED_FOREIGN_CACHES = {
    "alpha", "micha", "agility_story", "hermes_default", "ruediger_cheng",
}
FOREIGN_CACHE_ENV = "ARCHON_ALLOWED_FOREIGN_SOUL_CACHES"


def _allowed_foreign_caches() -> set[str]:
    extra = {
        item.strip() for item in os.environ.get(FOREIGN_CACHE_ENV, "").split(",") if item.strip()
    }
    return ALLOWED_FOREIGN_CACHES | extra


def _sha(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def check_inventory_pins(root: Path) -> list[str]:
    """D15/B8 (User-Entscheidung 2): 0 Pin-Mismatches gegen den injizierten Prompt.

    Der Pin darf NICHT gegen souls/<id>/SOUL.md verglichen werden — er hasht
    exakt den Text, der als System-Prompt injiziert wird. Derselbe Resolver
    wie in der Inventar-Erzeugung verhindert zwei Hash-Quellen.
    """
    inv_path = root / "data" / "eu_ai_act_inventory.json"
    profiles_path = root / "agent_profiles.json"
    if not inv_path.is_file() or not profiles_path.is_file():
        return []
    if str(root) not in sys.path:
        sys.path.insert(0, str(root))
    try:
        from backend.eu_ai_act_inventory import _hash_soul_text, resolve_injected_prompt

        inventory = json.loads(inv_path.read_text(encoding="utf-8"))
    except Exception as exc:
        return [f"Pin-Gate nicht ausfuehrbar: {exc}"]
    problems: list[str] = []
    for item in inventory:
        aid = str(item.get("agent_id") or "")
        pin = str(item.get("soul_sha256") or "")
        expected = _hash_soul_text(resolve_injected_prompt(aid, profiles_file=str(profiles_path)))
        if not pin:
            problems.append(f"{aid}: soul_sha256-Pin fehlt")
        elif not expected:
            problems.append(f"{aid}: kein injizierter Prompt fuer den Pin vorhanden")
        elif pin != expected:
            problems.append(f"{aid}: soul_sha256-Pin != injizierter Prompt")
    return problems


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--allow-missing", action="store_true")
    ap.add_argument(
        "--min-checked", type=int, default=0,
        help="Mindestanzahl gepruefter Runtime-SOULs; schuetzt vor gruenem Gate bei 0 Dateien (CI)",
    )
    args = ap.parse_args()

    if not CANON.is_dir():
        print("[DRIFT] kanonisches souls/ fehlt – bitte build_souls_ssot.py ausführen.")
        return 1

    canon_hashes: dict[str, set[str]] = {}
    for path in CANON.glob("*/SOUL*.md"):
        agent = path.parent.name
        canon_hashes.setdefault(agent, set()).add(_sha(path.read_text(encoding="utf-8").strip()))

    # Audit D15: verwaisste Cache-Verzeichnisse (z. B. agility_story,
    # hermes_default, ruediger_cheng in data/hermes_profiles) stammen von
    # anderen Tools und sind keine Profile der SSOT. Sie duerfen den Gate
    # nicht rot machen; echte Profile ohne kanonisches SOUL bleiben hart.
    known_agents: set[str] = set()
    profiles_path = ROOT / "agent_profiles.json"
    if profiles_path.is_file():
        try:
            known_agents = {
                str(p.get("id")) for p in json.loads(profiles_path.read_text(encoding="utf-8"))
                if isinstance(p, dict) and p.get("id")
            }
        except Exception as exc:
            print(f"[DRIFT] agent_profiles.json nicht lesbar ({exc}) — alle Cache-Profile werden geprueft.")

    allowed_foreign = _allowed_foreign_caches()
    problems: list[str] = []
    checked = 0
    for runtime in RUNTIMES:
        if not runtime.is_dir():
            if args.allow_missing:
                print(f"[DRIFT] {runtime.relative_to(ROOT)} nicht vorhanden (CI: toleriert).")
                continue
            problems.append(f"{runtime.relative_to(ROOT)} fehlt")
            continue
        for agent_dir in sorted(p for p in runtime.iterdir() if p.is_dir() and not p.name.startswith(".")):
            agent = agent_dir.name
            known = canon_hashes.get(agent)
            if not known:
                if known_agents and agent not in known_agents:
                    # Nur explizit freigegebene Fremd-Caches sind informativ;
                    # unbekannte Direktorien sind harter Drift (D15/MED).
                    if agent in allowed_foreign:
                        continue
                    problems.append(
                        f"{agent_dir.relative_to(ROOT)}: Fremd-Cache nicht in SSOT "
                        f"und nicht in {FOREIGN_CACHE_ENV} freigegeben"
                    )
                    continue
                problems.append(f"{agent_dir.relative_to(ROOT)}: kein kanonisches Profil")
                continue
            for soul in agent_dir.glob("SOUL*.md"):
                if not soul.name.startswith(SOUL_PREFIXES):
                    continue
                checked += 1
                if _sha(soul.read_text(encoding="utf-8", errors="replace").strip()) not in known:
                    problems.append(f"{soul.relative_to(ROOT)}: Inhalt nicht in souls/ kanonisch")

    if checked < args.min_checked:
        problems.append(
            f"nur {checked} Runtime-SOULs geprueft — Minimum {args.min_checked} "
            "(Runtime-Caches fehlen im Checkout oder sind nicht synchronisiert)"
        )

    problems.extend(check_inventory_pins(ROOT))

    print(f"[DRIFT] {checked} Runtime-SOULs gegen {len(canon_hashes)} kanonische Profile geprüft; {len(problems)} Abweichungen.")
    for item in problems[:25]:
        print("  -", item)
    return 1 if problems else 0


if __name__ == "__main__":
    raise SystemExit(main())
