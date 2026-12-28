"""Prüft alle in legacyActions.ts hinterlegten Endpunkte gegen die laufende
OpenAPI des ARCHON-OS. Meldet fehlende/guess-Pfade."""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from route_parity import fetch_openapi  # noqa: E402  (bringt die Anmeldung mit)

la = Path("/app/ui/src/lib/legacyActions.ts").read_text(encoding="utf-8")
urls = re.findall(r'url:\s*"([^"]+)"', la)
spec = fetch_openapi("http://localhost:8501/openapi.json")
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
