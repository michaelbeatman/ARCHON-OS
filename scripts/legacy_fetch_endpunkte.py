"""Extrahiert aus static/js/*.js pro Legacy-Funktion die echten fetch()-Ziele."""
import re
from pathlib import Path

root = Path("/app/static/js")
out: dict[str, tuple[str, list[str]]] = {}
for p in root.glob("*.js"):
    text = p.read_text(encoding="utf-8", errors="ignore")
    starts = list(re.finditer(r"(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(", text))
    for i, m in enumerate(starts):
        end = starts[i + 1].start() if i + 1 < len(starts) else len(text)
        body = text[m.start():end]
        urls = re.findall(r"fetch\(\s*[`\"']([^`\"']+)", body)
        if urls:
            out.setdefault(m.group(1), (str(p.name), sorted(set(urls))))
for fn, (file, urls) in sorted(out.items()):
    print(f"{fn:42s} {file:32s} {', '.join(urls[:4])}")
