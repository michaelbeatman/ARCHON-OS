#!/usr/bin/env python3
"""Legt den eigenen n8n-Schluessel an und traegt ihn in die Archon-Workflows ein.

Aufruf auf dem Rechner, auf dem Docker laeuft: ``python scripts/n8n_zugang_einrichten.py``.
Der Schluessel darf nur die Aufrufe aus ``archon/services/automation_token.py`` und wird nie
angezeigt. Ein erneuter Aufruf erneuert ihn. Geaendert werden nur die mitgelieferten
Workflows, und darin nur der Schluessel. Eigene Workflows bleiben unberuehrt. Ausnahme: Der
Empfaenger fuer Archons eigene Aufrufe wird ersetzt, solange er noch die kaputte erste Fassung ist.
"""
from __future__ import annotations

import json
import re
import secrets
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List, Set

ROOT = Path(__file__).resolve().parent.parent
ARCHON, N8N = "ARCHON-OS", "n8n"
HEADER = "x-archon-service-token"
TMP = "/tmp/archon_zugang.json"
_ARCHON_URL = re.compile(r"=?http://archon-os:8501/", re.IGNORECASE)


class SetupError(RuntimeError):
    pass


def docker(*args: str, stdin: str = "") -> str:
    done = subprocess.run(["docker", *args], input=stdin.encode("utf-8"), capture_output=True, check=False)
    if done.returncode != 0:
        raise SetupError(f"docker {args[0]} {args[-1][:40]}: {done.stderr.decode('utf-8', 'replace').strip()[:300]}")
    return done.stdout.decode("utf-8", "replace")


def known_ids() -> Set[str]:
    """Die Workflows, die activate_n8n_workflows.js nach dem Import wieder einschaltet."""
    text = (ROOT / "scripts" / "activate_n8n_workflows.js").read_text(encoding="utf-8")
    return set(re.findall(r"workflowId: '([0-9a-f]+)'", text))


def replace_token(workflow: Dict[str, Any], token: str) -> int:
    """Setzt den Schluessel nur an Aufrufen, die an Archon selbst gehen."""
    changed = 0
    for node in workflow.get("nodes") or []:
        params = node.get("parameters") or {}
        if node.get("type") != "n8n-nodes-base.httpRequest" or not _ARCHON_URL.match(str(params.get("url") or "")):
            continue
        for header in (params.get("headerParameters") or {}).get("parameters") or []:
            if str(header.get("name") or "").lower() == HEADER:
                header["value"] = token
                changed += 1
    return changed


def repair_receiver(workflow: Dict[str, Any]) -> bool:
    """Die erste Fassung hatte einen Antwortmodus, den n8n nicht kennt. Dann gilt die mitgelieferte Vorlage."""
    broken = any(
        node.get("type") == "n8n-nodes-base.webhook" and (node.get("parameters") or {}).get("responseMode") == "response"
        for node in workflow.get("nodes") or [])
    if not broken:
        return False
    bundle = json.loads((ROOT / "scripts" / "n8n_workflows_bundle.json").read_text(encoding="utf-8"))
    template = next((w for w in bundle if w["id"] == workflow.get("id")), None)
    if template is None:
        return False
    workflow.update(nodes=template["nodes"], connections=template["connections"])
    return True


def select(workflows: List[Dict[str, Any]], token: str) -> List[Dict[str, Any]]:
    ids = known_ids()
    keyed = [w for w in workflows if str(w.get("id")) in ids and replace_token(w, token)]
    chosen = keyed + [w for w in workflows if str(w.get("id")) in ids and w not in keyed and repair_receiver(w)]
    if not keyed:
        raise SetupError("In n8n wurde kein Archon-Workflow gefunden. Zuerst scripts/import_n8n_workflows.py ausfuehren.")
    # Der Import schaltet Workflows aus, das Aktivieren danach schaltet alle ein.
    off = [str(w.get("name")) for w in workflows if str(w.get("id")) in ids and not w.get("active")]
    if off:
        raise SetupError(f"Diese Workflows sind ausgeschaltet und wuerden dabei eingeschaltet: {', '.join(off)}. Nichts geaendert.")
    return chosen


def main() -> int:
    token = secrets.token_urlsafe(32)
    try:
        docker("exec", N8N, "n8n", "export:workflow", "--all", f"--output={TMP}")
        chosen = select(json.loads(docker("exec", N8N, "cat", TMP)), token)
        docker("exec", "-i", ARCHON, "sh", "-c",
               "umask 077; cat > /app/data/.archon_n8n_token.neu && mv /app/data/.archon_n8n_token.neu /app/data/.archon_n8n_token",
               stdin=token)
        docker("exec", "-i", N8N, "sh", "-c", f"umask 077; cat > {TMP}", stdin=json.dumps(chosen, ensure_ascii=False))
        docker("exec", N8N, "n8n", "import:workflow", f"--input={TMP}")
        docker("exec", "-i", N8N, "sh", "-c", "cat > /tmp/activate_workflows.js",
               stdin=(ROOT / "scripts" / "activate_n8n_workflows.js").read_text(encoding="utf-8"))
        docker("exec", N8N, "node", "/tmp/activate_workflows.js")
        docker("exec", N8N, "rm", "-f", TMP)
        docker("restart", N8N)
    except (SetupError, OSError, ValueError) as exc:
        print(f"FEHLER: {exc}")
        return 1
    finally:
        # Der Export enthaelt Schluessel. /tmp im Container uebersteht einen Neustart.
        subprocess.run(["docker", "exec", N8N, "rm", "-f", TMP], capture_output=True, check=False)
    print(f"Fertig. {len(chosen)} Workflows aktualisiert, n8n neu gestartet.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
