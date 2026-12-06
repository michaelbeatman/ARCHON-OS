"""Inventar der Legacy-Handler im React-Build: welche data-legacy-click-Funktionen
existieren und welche haben in legacyActions.ts HANDLERS keinen Eintrag?"""
from pathlib import Path
import re

root = Path("/app/ui/src")
funcs = {}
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
for fn in sorted(funcs, key=lambda f: (-len(funcs[f]), f)):
    if fn not in handled:
        print(f"{len(funcs[fn]):3d} {fn}")
print("\nAlle Funktionen:", len(funcs))
