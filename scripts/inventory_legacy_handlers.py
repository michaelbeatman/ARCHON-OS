"""Inventar der Legacy-Handler im React-Build: welche data-legacy-click-Funktionen
existieren und welche haben in legacyActions.ts HANDLERS keinen Eintrag?"""
import re
from pathlib import Path

root = Path("/app/ui/src")
funcs: dict[str, set[str]] = {}
for p in root.rglob("*.tsx"):
    text = p.read_text(encoding="utf-8")
    for m in re.finditer(r'data-legacy-click="([^"]+)"', text):
        expr = m.group(1)
        fn = re.search(r"([A-Za-z_][A-Za-z0-9_]*)\s*\(", expr)
        if fn:
            funcs.setdefault(fn.group(1), set()).add(str(p.relative_to(root)))

la = (root / "lib/legacyActions.ts").read_text(encoding="utf-8")
handled = set(re.findall(r"^\s{2}([A-Za-z_][A-Za-z0-9_]*):\s*\(", la, re.M))
print("HANDLERS-Eintraege:", ", ".join(sorted(handled)))
print("\nFEHLENDE Handler (nach Haeufigkeit):")
for fn_name in sorted(funcs, key=lambda f: (-len(funcs[f]), f)):
    if fn_name not in handled:
        print(f"{len(funcs[fn_name]):3d} {fn_name}")
print("\nAlle Funktionen:", len(funcs))
