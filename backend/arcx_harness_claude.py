"""Treiber fuer Claude Code (``claude -p``), geprueft mit Version 2.1.358.

Claude Code laeuft unveraendert und mit eigener Anmeldung (Abo oder Anthropic-Konto). Der Mensch
meldet sich ueber Anthropics eigenen Ablauf an. Archon liest, speichert und uebergibt die
Anmeldung nicht: https://code.claude.com/docs/en/legal-and-compliance
Erlaubt sind Lesen, Suchen und Schreiben in der Arbeitskopie.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import tempfile
from pathlib import Path
from typing import Any, Dict, List

from backend.arcx_harness import (
    HarnessDriver,
    HarnessError,
    HarnessJob,
    HarnessUsage,
    foreign_process_env,
)

_PLAN_LOGINS = ("claude.ai", "oauth_token")
# So meldet Claude Code eine Anmeldung, die nur noch der Mensch erneuern kann.
_LOGIN_LOST_RE = re.compile(r"OAuth (session|token)[^.]{0,40}(expired|revoked)|run /login|not logged in", re.IGNORECASE)
_MODEL_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9._\[\]-]{0,79}")


def config_dir() -> Path:
    """Eigener Ordner fuer Anmeldung und Zustand, damit die Anmeldung einen Neustart uebersteht."""
    from backend.db_paths import APP_DATA_DIR

    return Path(os.environ.get("CLAUDE_CONFIG_DIR", "").strip() or Path(APP_DATA_DIR) / "claude-code")


def _login_stamp() -> str:
    """Aenderungszeit der Anmeldung. Der Inhalt wird nicht gelesen."""
    try:
        return str((config_dir() / ".credentials.json").stat().st_mtime_ns)
    except OSError:
        return ""


def _lost_login_file() -> Path:
    return config_dir() / "archon-anmeldung-abgelaufen"


def _login_known_lost() -> bool:
    """``claude auth status`` meldet auch eine abgelaufene Anmeldung als gueltig. Gilt bis zur neuen Anmeldung."""
    try:
        noted = _lost_login_file().read_text(encoding="utf-8")
    except OSError:
        return False
    return bool(noted) and noted == _login_stamp()


def _login_error(state: str) -> HarnessError:
    return HarnessError(
        "HARNESS_NOT_LOGGED_IN",
        f"{state} Einmal im Terminal ausführen: docker exec -it ARCHON-OS claude auth login "
        f"(ohne Docker: claude auth login mit CLAUDE_CONFIG_DIR={config_dir()}).",
    )


def _environment(home: str) -> Dict[str, str]:
    folder = config_dir()
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    return {
        "HOME": home, "USERPROFILE": home, "APPDATA": home, "LOCALAPPDATA": home,
        "CLAUDE_CONFIG_DIR": str(folder),
        "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1", "DISABLE_AUTOUPDATER": "1",
    }


class ClaudeCodeDriver(HarnessDriver):
    program = "claude"
    install_hint = "Installation: npm install -g @anthropic-ai/claude-code@2.1.358"
    own_account = True

    def command(self, job: HarnessJob) -> List[str]:
        if not _MODEL_RE.fullmatch(job.model):
            raise HarnessError("MODEL_NOT_ALLOWED", "Bitte ein Claude-Modell angeben, zum Beispiel sonnet oder opus.")
        return [
            job.binary, "-p", "--output-format", "stream-json", "--verbose",
            # Nur Dateiwerkzeuge, nur im Arbeitsordner, ohne Einstellungen aus dem Projekt.
            "--restricted", "--tools", "Read,Glob,Grep,Edit,Write",
            "--permission-mode", "acceptEdits", "--permission-prompts", "none",
            "--strict-mcp-config", "--disable-slash-commands", "--no-chrome", "--no-session-persistence",
            "--max-budget-usd", f"{job.max_cost_usd:.4f}", "--model", job.model,
        ]

    def environment(self, job: HarnessJob) -> Dict[str, str]:
        return _environment(str(job.home))

    def prepaid(self, binary: str) -> bool:
        with tempfile.TemporaryDirectory(prefix="archon-harness-", ignore_cleanup_errors=True) as home:
            try:
                done = subprocess.run(
                    [binary, "auth", "status"], capture_output=True, timeout=30, check=False, cwd=home,
                    stdin=subprocess.DEVNULL, env=foreign_process_env(_environment(home), keep_home=False),
                )
                status = json.loads(done.stdout.decode("utf-8", errors="replace"))
            except (OSError, ValueError, subprocess.TimeoutExpired) as exc:
                raise HarnessError("HARNESS_FAILED", f"Die Anmeldung von Claude Code war nicht lesbar: {exc}") from exc
        if not isinstance(status, dict) or not status.get("loggedIn"):
            raise _login_error("Claude Code ist nicht angemeldet.")
        if _login_known_lost():
            raise _login_error("Die Anmeldung von Claude Code ist abgelaufen.")
        return status.get("authMethod") in _PLAN_LOGINS

    def explain_failure(self, detail: str) -> None:
        if not _LOGIN_LOST_RE.search(detail):
            return
        if stamp := _login_stamp():
            _lost_login_file().write_text(stamp, encoding="utf-8")
        raise _login_error("Die Anmeldung von Claude Code ist abgelaufen.")

    def read_line(self, line: str, usage: HarnessUsage) -> None:
        try:
            event = json.loads(line)
        except ValueError:
            return
        if not isinstance(event, dict):
            return
        if event.get("type") == "assistant":
            self._read_message(event.get("message") or {}, usage)
        elif event.get("type") == "result":
            self._read_result(event, usage)

    @staticmethod
    def _read_message(message: Dict[str, Any], usage: HarnessUsage) -> None:
        # Eine Antwort kommt je Inhaltsblock einmal, der Verbrauch steht jedes Mal dabei.
        if message.get("id") in usage.seen:
            return
        usage.seen.add(str(message.get("id")))
        spent = message.get("usage") or {}
        # Gelesener Cache zaehlt nicht mit: Er kostet nur einen Bruchteil und faellt bei jedem Schritt neu an.
        usage.input_tokens += int(spent.get("input_tokens") or 0) + int(spent.get("cache_creation_input_tokens") or 0)
        usage.output_tokens += int(spent.get("output_tokens") or 0)

    @staticmethod
    def _read_result(event: Dict[str, Any], usage: HarnessUsage) -> None:
        usage.finished = True
        usage.reported_cost_usd = float(event.get("total_cost_usd") or 0.0)
        # Die Summe je Modell enthaelt auch Nebenaufrufe und ersetzt die Zwischenstaende.
        models = [m for m in (event.get("modelUsage") or {}).values() if isinstance(m, dict)]
        if models:
            usage.input_tokens = sum(int(m.get("inputTokens") or 0) + int(m.get("cacheCreationInputTokens") or 0) for m in models)
            usage.output_tokens = sum(int(m.get("outputTokens") or 0) for m in models)
        answer = str(event.get("result") or "")
        if event.get("subtype") == "error_max_budget_usd":
            usage.error_code = "TASK_EUR_BUDGET_EXCEEDED"
            usage.error = "Kostengrenze erreicht, der Lauf wurde beendet."
        elif event.get("is_error") or event.get("subtype") != "success":
            details = "; ".join(str(e) for e in event.get("errors") or [])
            usage.error = (answer or details or str(event.get("subtype")))[:600]
        else:
            usage.text.append(answer)
