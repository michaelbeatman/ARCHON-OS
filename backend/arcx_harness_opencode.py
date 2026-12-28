"""Treiber fuer OpenCode (``opencode run --format json``), geprueft mit Version 1.19.6.

OpenCode bekommt keine Anmeldung und kein Abo, sondern nur Archons Modell-Zugang (OmniRoute).
Erlaubt sind Lesen, Suchen und Schreiben in der Arbeitskopie. Befehle, Internet, Unteragenten
und alles ausserhalb des Ordners sind gesperrt.
"""
from __future__ import annotations

import json
from typing import Any, Dict, List

from backend.arcx_harness import HarnessDriver, HarnessJob, HarnessUsage

_PERMISSION: Dict[str, Any] = {
    "*": "deny",
    "read": {"*": "allow", "*.env": "deny", "*.env.*": "deny"},
    "glob": "allow", "grep": "allow", "edit": "allow",
    "external_directory": "deny",
}


class OpenCodeDriver(HarnessDriver):
    program = "opencode"
    install_hint = "Installation: npm install -g opencode-ai@1.19.6"

    def command(self, job: HarnessJob) -> List[str]:
        # Fester Titel: sonst ruft OpenCode fuer die Ueberschrift ein zweites Mal das Modell.
        return [job.binary, "run", "--pure", "--format", "json", "--title", "Archon", "--dir", str(job.workdir)]

    def environment(self, job: HarnessJob) -> Dict[str, str]:
        model = f"archon/{job.model}"
        config = {
            "share": "disabled", "autoupdate": False, "lsp": False, "formatter": False, "snapshot": False,
            "enabled_providers": ["archon"], "model": model, "small_model": model,
            "provider": {"archon": {
                "npm": "@ai-sdk/openai-compatible", "name": "Archon",
                "options": {"baseURL": job.gateway_url, "apiKey": "{env:ARCHON_HARNESS_KEY}"},
                "models": {job.model: {"name": job.model, "limit": {"context": 128_000, "output": 8_000}}},
            }},
            "permission": _PERMISSION,
        }
        home = str(job.home)
        return {
            "HOME": home, "USERPROFILE": home, "APPDATA": home, "LOCALAPPDATA": home,
            "XDG_CONFIG_HOME": f"{home}/config", "XDG_DATA_HOME": f"{home}/data",
            "XDG_STATE_HOME": f"{home}/state", "XDG_CACHE_HOME": f"{home}/cache",
            "OPENCODE_CONFIG_CONTENT": json.dumps(config),
            "OPENCODE_DISABLE_PROJECT_CONFIG": "1", "OPENCODE_DISABLE_CLAUDE_CODE": "1",
            "OPENCODE_DISABLE_MODELS_FETCH": "1", "OPENCODE_DISABLE_LSP_DOWNLOAD": "1",
            "ARCHON_HARNESS_KEY": job.gateway_key or "none",
        }

    def read_line(self, line: str, usage: HarnessUsage) -> None:
        try:
            event = json.loads(line)
        except ValueError:
            return
        if not isinstance(event, dict):
            return
        raw_part = event.get("part")
        part = raw_part if isinstance(raw_part, dict) else {}
        kind = event.get("type")
        if kind == "text" and part.get("text"):
            usage.text.append(str(part["text"]))
        elif kind == "step_finish":
            tokens = part.get("tokens") or {}
            cache = tokens.get("cache") or {}
            usage.input_tokens += int(tokens.get("input") or 0) + int(cache.get("read") or 0) + int(cache.get("write") or 0)
            usage.output_tokens += int(tokens.get("output") or 0) + int(tokens.get("reasoning") or 0)
        elif kind == "error":
            error = event.get("error") or {}
            data = error.get("data") if isinstance(error, dict) else None
            usage.error = str((data or {}).get("message") or error)[:600]
