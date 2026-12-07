"""Restliste der Legacy-Handler, die noch echte Fachlogik brauchen."""
import re
from collections import defaultdict
from pathlib import Path

root = Path("/app/ui/src")
funcs = defaultdict(set)
for p in root.rglob("*.tsx"):
    text = p.read_text(encoding="utf-8")
    for m in re.finditer(r'data-legacy-click="([^"]+)"', text):
        expr = m.group(1)
        fn = re.search(r"([A-Za-z_][A-Za-z0-9_]*)\s*\(", expr)
        if fn:
            funcs[fn.group(1)].add(str(p.relative_to(root)))

la = (root / "lib/legacyActions.ts").read_text(encoding="utf-8")
handled = set(re.findall(r"^\s{2}([A-Za-z_][A-Za-z0-9_]*):\s*\(", la, re.M))
handled.update(re.findall(r"^\s{2}([A-Za-z_][A-Za-z0-9_]*):\s*\{ url:", la, re.M))
handled.update(re.findall(r"^\s{2}([A-Za-z_][A-Za-z0-9_]*):\s*\{ url:.*\$\{id\}", la, re.M))

def generic(fn: str) -> bool:
    if fn in handled:
        return True
    if re.match(r"^close[A-Z_]", fn):
        return True
    if re.match(r"^open", fn):
        return True
    if re.match(r"^toggle.*Fullscreen", fn, re.I):
        return True
    if re.match(r"^copy", fn, re.I):
        return True
    if re.match(r"^download|^export", fn, re.I):
        return True
    if re.match(r"^(set|switch).*?(tab|subtab)", fn, re.I):
        return True
    if re.match(r"^toggle", fn, re.I) and re.search(r"collapse|menu|box|panel|form|catalog", fn, re.I):
        return True
    if re.match(r"^(set|filter|sort|switch)", fn, re.I) and re.search(r"filter|mode|category|level|source|status|channel|direction|timeframe|interval|profile|language|view", fn, re.I):
        return True
    if re.match(r"^(clear|remove|collapse|expand|reset|restore|add|insert|focus|apply.*preset|.*passwordvisibility)", fn, re.I):
        return True
    if re.match(r"^toggle", fn, re.I) and re.search(r"trust|dictation|deployment|a11y|recording|archive|pause|favorite|gateway|mode|authorization|builder|view|enabled", fn, re.I):
        return True
    if re.match(r"^(clear|remove|collapse|expand|reset|restore|add|insert|focus|cds|undo|dismiss|select|print|applyselected|createnew|delete|sort|send|trigger.*(dictation|avatar)|apply.*preset|.*passwordvisibility)", fn, re.I):
        return True
    return False

categories = [
    ("Speichern/Submit", r"^(save|submit)"),
    ("Erzeugen/Neu", r"^(create|add|new|insert|apply|recruit|assign)"),
    ("Löschen/Entfernen", r"^(delete|remove|purge|clear|reset|evict)"),
    ("Freigaben", r"^(approve|reject|accept|confirm|acknowledge)"),
    ("Ausführen/Start", r"^(run|start|execute|trigger|dispatch|stop|test|verify|check)"),
    ("Laden/Aktualisieren", r"^(load|refresh|reload|fetch|render)"),
]

remaining: dict[str, list[tuple[str, list[str]]]] = defaultdict(list)
for fn_name, paths in sorted(funcs.items()):
    if fn_name in ("getElementById", "if", "stopPropagation"):
        continue
    if generic(fn_name):
        continue
    cat = "Sonstiges"
    for name, pattern in categories:
        if re.match(pattern, fn_name, re.I):
            cat = name
            break
    remaining[cat].append((fn_name, sorted(paths)))

print("| Kategorie | Anzahl | Funktionen | Warum Fachlogik nötig |")
print("|---|---:|---|---|")
for cat, entries in remaining.items():
    fns = ", ".join(f"`{fn}`" for fn, _ in entries)
    why = {
        "Speichern/Submit": "echte Formular-/Payload-Logik und Validierung",
        "Erzeugen/Neu": "Datenmodell + Backend-Create statt reinem UI",
        "Löschen/Entfernen": "destructive Backend-Aktionen, Bestätigungen",
        "Freigaben": "Workflow-/HITL-Status",
        "Ausführen/Start": "Jobs/Streams/Provider-Aufrufe",
        "Laden/Aktualisieren": "API-/State-Ladepfade, kein generischer Klick",
        "Sonstiges": "spezielle Domänenlogik",
    }[cat]
    print(f"| {cat} | {len(entries)} | {fns} | {why} |")
print("\nSumme:", sum(len(v) for v in remaining.values()))
