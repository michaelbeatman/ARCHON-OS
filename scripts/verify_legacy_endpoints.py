"""Prüft alle in legacyActions.ts hinterlegten Endpunkte gegen die laufende
OpenAPI des ARCHON-OS. Meldet fehlende/guess-Pfade."""
import json
import re
from pathlib import Path
import urllib.request

la = Path("/app/ui/src/lib/legacyActions.ts").read_text(encoding="utf-8")
urls = re.findall(r'url:\s*"([^"]+)"', la)
spec = json.load(urllib.request.urlopen("http://localhost:8501/openapi.json", timeout=10))
paths = set(spec.get("paths", {}))

def normalize(u: str) -> str:
    u = u.split("?")[0]
    u = re.sub(r"\$\{[^}]+\}", "{p}", u)
    return u.rstrip("/") or "/"

ok, missing = [], []
for u in sorted(set(urls)):
    p = normalize(u)
    if p in paths or any(re.fullmatch(re.sub(r"\{[^}]+\}", "[^/]+", q), p) for q in paths):
        ok.append(u)
    else:
        missing.append(u)
print("geprüft:", len(set(urls)), "existieren:", len(ok), "fehlen:", len(missing))
print("\nFEHLEND (Heuristik, nicht verifiziert):")
for u in missing:
    print(" ", u)
