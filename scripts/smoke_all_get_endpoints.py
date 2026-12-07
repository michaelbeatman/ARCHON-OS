"""Smoke-Test: alle in legacyActions.ts hinterlegten GET-Endpunkte gegen den
laufenden ARCHON-OS aufrufen (Session-Cookie aus scripts/parity/session.json).
Nur GET — keine schreibenden Aktionen."""
import json
import re
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path("/app")
la = (ROOT / "ui/src/lib/legacyActions.ts").read_text(encoding="utf-8")
entries = re.findall(r"([A-Za-z_]\w*):\s*\{\s*url:\s*\"([^\"]+)\"(?:,\s*method:\s*\"(\w+)\")?", la)
cookie_file = ROOT / "scripts/parity/session.json"
session = json.loads(cookie_file.read_text(encoding="utf-8"))
cookie = next((c["value"] for c in session.get("cookies", []) if c["name"] == "archon_session"), "")

ok: list[tuple[str, str, int]] = []
bad: list[tuple[str, str, int | str]] = []
seen = set()
for fn, url, method in entries:
    if (fn, url) in seen or (method or "GET") != "GET":
        continue
    seen.add((fn, url))
    if url.startswith("/static/"):
        continue
    raw = re.sub(r"\$\{[^}]+\}", "default", url)
    probe = raw.split("?")[0]
    if "?" in raw:
        probe += "?" + raw.split("?", 1)[1]
    req = urllib.request.Request("http://localhost:8501" + probe, headers={"Cookie": "archon_session=" + cookie})
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            (ok if resp.status == 200 else bad).append((fn, probe, resp.status))
    except urllib.error.HTTPError as e:
        bad.append((fn, probe, e.code))
    except Exception as e:
        bad.append((fn, probe, str(e)[:60]))

print(f"GET-Endpunkte geprüft: {len(seen)} | 200: {len(ok)} | Auffällig: {len(bad)}")
for fn, url, code in bad:
    print(f"  {code}  {fn:36s} {url}")
