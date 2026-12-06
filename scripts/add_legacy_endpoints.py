"""Ergänzt LEGACY_ENDPOINTS in legacyActions.ts um alle statischen fetch-Ziele
aus static/js, die noch fehlen (dynamische ${...}-Pfade werden übersprungen)."""
from pathlib import Path
import re

ROOT = Path("/app")
la_path = ROOT / "ui/src/lib/legacyActions.ts"
la = la_path.read_text(encoding="utf-8")

existing = set(re.findall(r"^\s{2}([A-Za-z_][A-Za-z0-9_]*):\s*\{ url:", la, re.M))

endpoints: dict[str, tuple[str, str]] = {}
sources = list((ROOT / "static/js").glob("*.js")) + [ROOT / "static/index.html"]
for p in sources:
    text = p.read_text(encoding="utf-8", errors="ignore")
    pattern = r"(?:(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(|window\.([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?function\s*\()"
    starts = list(re.finditer(pattern, text))
    for i, m in enumerate(starts):
        end = starts[i + 1].start() if i + 1 < len(starts) else len(text)
        body = text[m.start():end]
        for url in re.findall(r"fetch\(\s*[\"']([^\"']+)[\"']", body):
            if "${" in url or not url.startswith("/"):
                continue
            name = m.group(1) or m.group(2)
            if name in existing or name in endpoints:
                continue
            method = "GET" if re.match(r"^(load|fetch|check|verify|get|render|show)", name, re.I) else "POST"
            endpoints[name] = (url, method)

block = "".join(
    f'  {name}: {{ url: "{url}", method: "{method}" }},\n'
    for name, (url, method) in sorted(endpoints.items())
)
marker = "\n};\n\n/** Formularfelder"
if marker not in la:
    raise SystemExit("LEGACY_ENDPOINTS-Ende nicht gefunden")
la = la.replace(marker, "\n" + block + "};\n\n/** Formularfelder", 1)
la_path.write_text(la, encoding="utf-8")
print("hinzugefügt:", len(endpoints), ", ".join(sorted(endpoints)[:20]))
