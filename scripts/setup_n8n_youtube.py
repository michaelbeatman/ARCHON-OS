#!/usr/bin/env python3
"""Richtet den privaten YouTube-Upload in n8n ein (auf dem Rechner ausfuehren, Docker muss laufen).

Legt in n8n den Workflow aus scripts/n8n_youtube_upload.json, den Schluessel zwischen
Archon und n8n und eine leere YouTube-Anmeldung an. Die Google-Anmeldung selbst macht
der Mensch in n8n; eine vorhandene bleibt bei einem erneuten Aufruf unberuehrt.
Mit --test wird danach ein kurzes Testvideo privat hochgeladen.
"""
import json
import os
import subprocess
import sys
from typing import Any

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORKFLOW_FILE = os.path.join(ROOT, "scripts", "n8n_youtube_upload.json")
N8N = os.environ.get("N8N_CONTAINER_NAME", "n8n")
ARCHON = os.environ.get("ARCHON_CONTAINER_NAME", "ARCHON-OS")
KEY_ID, YOUTUBE_ID = "archonUploadKey1", "archonYoutube001"
_WRITE = "require('fs').writeFileSync(process.argv[1], require('fs').readFileSync(0), {mode: 0o600})"


def _docker(*args: str, stdin: str = "", check: bool = True) -> str:
    res = subprocess.run(["docker", *args], input=stdin, capture_output=True, text=True, encoding="utf-8")
    if check and res.returncode != 0:
        # Nur das Ende: Eingaben (Schluessel) stehen nie in der Ausgabe.
        raise RuntimeError(f"docker {args[0]} {args[1]} … fehlgeschlagen: {(res.stderr or res.stdout).strip()[-600:]}")
    return res.stdout


def _import(kind: str, payload: Any) -> None:
    path = f"/tmp/archon_{kind}.json"
    # Ueber stdin statt Datei auf dem Rechner: der Schluessel bleibt in den Containern.
    _docker("exec", "-i", N8N, "node", "-e", _WRITE, path, stdin=json.dumps(payload, ensure_ascii=False))
    try:
        _docker("exec", N8N, "n8n", f"import:{kind}", f"--input={path}")
    finally:
        _docker("exec", N8N, "rm", "-f", path, check=False)


def credentials(key: str, with_youtube: bool) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = [
        {"id": KEY_ID, "name": "Archon Upload-Schluessel", "type": "httpHeaderAuth",
         "data": {"name": "X-Archon-Upload-Key", "value": key}},
    ]
    if with_youtube:
        items.append({"id": YOUTUBE_ID, "name": "YouTube (Archon)", "type": "youTubeOAuth2Api", "data": {}})
    return items


_TEST = """
from backend import short_video_upload as up
try:
    print("OK: Testvideo ist privat auf YouTube: " + up.send_test_video())
except up.UploadError as exc:
    print(f"FEHLER: {exc}")
"""


def upload_test_video() -> int:
    try:
        out = _docker("exec", ARCHON, "python", "-c", _TEST)
    except (OSError, RuntimeError) as exc:
        out = f"FEHLER: {exc}"
    line = next((ln for ln in out.splitlines() if ln.startswith(("OK:", "FEHLER:"))), "FEHLER: Archon hat nicht geantwortet.")
    print(line)
    return 0 if line.startswith("OK:") else 1


def main() -> int:
    if "--test" in sys.argv[1:]:
        return upload_test_video()
    try:
        key = _docker("exec", ARCHON, "python", "-c",
                      "from backend.short_video_upload import upload_key; print('KEY=' + upload_key())")
        key = next((line[4:].strip() for line in key.splitlines() if line.startswith("KEY=")), "")
        if len(key) < 32:
            raise RuntimeError("Archon hat keinen Upload-Schluessel geliefert. Ist der Container neu gebaut?")
        listed = _docker("exec", N8N, "n8n", "export:credentials", "--all", check=False)
        first_time = f'"{YOUTUBE_ID}"' not in listed
        _import("credentials", credentials(key, first_time))
        with open(WORKFLOW_FILE, encoding="utf-8") as fh:
            workflow = json.load(fh)
        _import("workflow", [workflow])
        _docker("exec", N8N, "n8n", "publish:workflow", f"--id={workflow['id']}")
        # Erst der Neustart macht die Adresse des Workflows erreichbar.
        _docker("restart", N8N)
    except (OSError, RuntimeError) as exc:
        print(f"FEHLER: {exc}")
        return 1
    print("OK: Workflow eingerichtet." + (" Jetzt fehlt nur noch die Google-Anmeldung in n8n." if first_time else
                                          " Die vorhandene Google-Anmeldung bleibt erhalten."))
    return 0


if __name__ == "__main__":
    sys.exit(main())
