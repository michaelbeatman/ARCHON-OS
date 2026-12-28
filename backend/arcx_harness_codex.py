"""Treiber fuer Codex (``codex exec``), geprueft mit Version 0.180.0.

Codex laeuft unveraendert und mit eigener Anmeldung (ChatGPT-Abo oder OpenAI-Schluessel). Archon liest
und uebergibt die Anmeldung nicht. Codex' Befehlszeile ist abgeschaltet, denn deren Sandbox startet in
Archons Container nicht. Dateien liest und schreibt Codex ueber ``arcx_harness_files_mcp.py``.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from backend.arcx_harness import (
    HarnessDriver,
    HarnessError,
    HarnessJob,
    HarnessUsage,
    foreign_process_env,
)

# USD je Million Tokens: Eingabe, gelesener Cache, Ausgabe. Stand 27.12.2026,
# https://developers.openai.com/api/docs/pricing
_PRICES: Dict[str, Tuple[float, float, float]] = {
    "gpt-6.3-astra": (8.0, 0.40, 40.0),
    "gpt-6.2-astra": (8.0, 0.40, 40.0),
    "gpt-6-astra": (10.0, 1.00, 50.0),
    "gpt-6.2-sol": (2.0, 0.10, 10.0),
    "gpt-6.1-sol": (2.0, 0.10, 10.0),
    "gpt-6-sol": (2.0, 0.20, 10.0),
    "gpt-6.1-terra": (1.0, 0.05, 5.0),
    "gpt-6-luna": (0.10, 0.01, 0.50),
}
_CACHE_WRITE = 1.25
# Ab hier kostet die ganze Anfrage mehr. Codex fasst den Verlauf vorher zusammen.
_LONG_CONTEXT = 272_000
_COMPACT_AT = 200_000
_THREAD_ID_RE = re.compile(r"[0-9a-fA-F-]{8,64}")
_FILE_SERVER = Path(__file__).with_name("arcx_harness_files_mcp.py")
# Alles ausser Denken und den eigenen Dateiwerkzeugen.
_DISABLED = (
    "shell_tool", "unified_exec", "apps", "plugins", "remote_plugin", "browser_use", "browser_use_external",
    "computer_use", "in_app_browser", "image_generation", "view_image", "hooks", "multi_agent", "goals",
    "tool_suggest", "skill_mcp_dependency_install", "worktrees",
)


def config_dir() -> Path:
    """Eigener Ordner fuer die Anmeldung, damit sie einen Neustart uebersteht."""
    from backend.db_paths import APP_DATA_DIR

    return Path(os.environ.get("CODEX_HOME", "").strip() or Path(APP_DATA_DIR) / "codex")


def _environment(home: str) -> Dict[str, str]:
    folder = config_dir()
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    return {"HOME": home, "USERPROFILE": home, "APPDATA": home, "LOCALAPPDATA": home, "CODEX_HOME": str(folder)}


def _toml(value: Any) -> str:
    """Zeichenketten, Listen und Tabellen fuer ``-c``. JSON-Zeichenketten sind gueltiges TOML."""
    if isinstance(value, dict):
        return "{" + ",".join(f"{json.dumps(k)}={_toml(v)}" for k, v in value.items()) + "}"
    if isinstance(value, list):
        return "[" + ",".join(_toml(v) for v in value) + "]"
    return json.dumps(value, ensure_ascii=False)


def _session_file(thread_id: str) -> Optional[Path]:
    if not _THREAD_ID_RE.fullmatch(thread_id):
        return None
    return next((config_dir() / "sessions").glob(f"*/*/*/rollout-*-{thread_id}.jsonl"), None)


def _request_cost(model: str, spent: Dict[str, int]) -> float:
    price_in, price_cached, price_out = _PRICES[model]
    long = spent["input_tokens"] > _LONG_CONTEXT
    cached, written = spent["cached_input_tokens"], spent["cache_write_input_tokens"]
    fresh = max(0, spent["input_tokens"] - cached - written)
    read = (fresh + written * _CACHE_WRITE) * price_in + cached * price_cached
    return (read * (2 if long else 1) + spent["output_tokens"] * price_out * (1.5 if long else 1)) / 1_000_000


def _counts(raw: Any) -> Dict[str, int]:
    keys = ("input_tokens", "cached_input_tokens", "cache_write_input_tokens", "output_tokens")
    return {key: int((raw or {}).get(key) or 0) for key in keys}


def _book(usage: HarnessUsage, totals: List[Dict[str, int]]) -> None:
    """Rechnet aus den laufenden Summen den Preis je Anfrage aus."""
    cost, last = 0.0, _counts(None)
    for total in totals:
        cost += _request_cost(usage.model, {key: max(0, total[key] - last[key]) for key in total})
        last = total
    # Gelesener Cache zaehlt nur beim Preis: Er faellt bei jedem Schritt neu an.
    usage.input_tokens = last["input_tokens"] - last["cached_input_tokens"]
    usage.output_tokens = last["output_tokens"]
    usage.reported_cost_usd = cost


def _read_session(usage: HarnessUsage) -> bool:
    """Codex nennt den Verbrauch im Ausgabestrom erst am Ende, im Protokoll nach jeder Anfrage."""
    path = _session_file(usage.session)
    if path is None:
        return False
    totals: List[Dict[str, int]] = []
    try:
        with path.open(encoding="utf-8", errors="replace") as handle:
            for line in handle:
                if '"token_count"' not in line:
                    continue
                try:
                    payload = json.loads(line).get("payload") or {}
                except (ValueError, AttributeError):
                    continue  # letzte Zeile wird gerade geschrieben
                if payload.get("type") == "token_count" and payload.get("info"):
                    totals.append(_counts(payload["info"].get("total_token_usage")))
    except OSError:
        return False
    if totals:
        _book(usage, totals)
    return bool(totals)


class CodexDriver(HarnessDriver):
    program = "codex"
    install_hint = "Installation: npm install -g @openai/codex@0.180.0"
    own_account = True

    def command(self, job: HarnessJob) -> List[str]:
        price_in, _, price_out = _PRICES[self.checked_model(job.model)]
        config = {
            "approval_policy": "never",
            "analytics.enabled": False,
            "history.persistence": "none",
            # AGENTS.md laedt Codex ueber seine Sandbox, die im Container fehlt. Ohne diese Zeile startet es nicht.
            "project_doc_max_bytes": 0,
            "sqlite_home": str(job.home), "log_dir": str(job.home),
            "model_auto_compact_token_limit": _COMPACT_AT,
            "default_permissions": "archon",
            "permissions.archon.filesystem": {":minimal": "read", ":workspace_roots": {".": "read"}},
            "mcp_servers.files": {
                "command": sys.executable, "args": ["-I", str(_FILE_SERVER), str(job.workdir)],
                "required": True, "default_tools_approval_mode": "approve",
            },
            # Zweite Bremse in Codex selbst, in Millionstel USD. Gelesenen Cache zaehlt sie nicht mit.
            "features.rollout_budget": {
                "enabled": True, "limit_budget": max(1, int(job.max_cost_usd * 1_000_000)),
                "prefill_token_weight": price_in, "sampling_token_weight": price_out,
                "reminder_at_remaining_tokens": [],
            },
        }
        return [
            job.binary, "exec", "--json", "--skip-git-repo-check", "--ignore-user-config", "--ignore-rules",
            "--strict-config", "--color", "never", "-C", str(job.workdir), "--model", job.model,
            *(part for key, value in config.items() for part in ("-c", f"{key}={_toml(value)}")),
            *(part for name in _DISABLED for part in ("--disable", name)),
            "--web-search", "disabled", "--no-subagents", "-",
        ]

    def environment(self, job: HarnessJob) -> Dict[str, str]:
        return _environment(str(job.home))

    @staticmethod
    def checked_model(model: str) -> str:
        if model not in _PRICES:
            raise HarnessError("MODEL_NOT_ALLOWED", f"Bitte eines dieser Modelle angeben: {', '.join(_PRICES)}.")
        return model

    def prepaid(self, binary: str) -> bool:
        env = foreign_process_env(_environment(str(config_dir())), keep_home=False)
        try:
            done = subprocess.run(
                [binary, "login", "status"], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=30,
                check=False, stdin=subprocess.DEVNULL, env=env,
            )
        except (OSError, subprocess.TimeoutExpired) as exc:
            raise HarnessError("HARNESS_FAILED", f"Die Anmeldung von Codex war nicht lesbar: {exc}") from exc
        if done.returncode != 0:
            raise HarnessError(
                "HARNESS_NOT_LOGGED_IN",
                "Codex ist nicht angemeldet. Einmal im Terminal ausführen: "
                "docker exec -it ARCHON-OS codex login --device-auth "
                f"(ohne Docker: codex login mit CODEX_HOME={config_dir()}).",
            )
        return "Logged in using ChatGPT" in done.stdout.decode("utf-8", errors="replace")

    def read_line(self, line: str, usage: HarnessUsage) -> None:
        try:
            event = json.loads(line)
        except ValueError:
            return
        if not isinstance(event, dict):
            return
        kind, item = event.get("type"), event.get("item") or {}
        if kind == "thread.started":
            usage.session = str(event.get("thread_id") or "")
        elif kind == "item.completed":
            if item.get("type") == "agent_message":
                usage.text.append(str(item.get("text") or ""))
            _read_session(usage)
        elif kind == "turn.completed":
            usage.finished = True
            if not _read_session(usage):
                _book(usage, [_counts(event.get("usage"))])
        elif kind == "turn.failed":
            message = str((event.get("error") or {}).get("message") or "unbekannter Fehler")
            if message == "budget reached":
                usage.error_code = "TASK_EUR_BUDGET_EXCEEDED"
                message = "Kostengrenze erreicht, der Lauf wurde beendet."
            usage.error = message[:600]

    def finish(self, usage: HarnessUsage) -> None:
        _read_session(usage)
        # Das Protokoll enthaelt Auftrag und Dateiinhalte und wird nicht mehr gebraucht.
        path = _session_file(usage.session)
        if path is not None:
            path.unlink(missing_ok=True)
