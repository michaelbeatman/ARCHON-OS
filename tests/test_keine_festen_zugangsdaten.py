"""Das Repository ist oeffentlich: im ausgelieferten Code stehen keine Zugangsdaten."""

from __future__ import annotations

import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

_MUSTER = {
    "Anbieter-Schluessel": re.compile(
        r"(?<![A-Za-z0-9])(?:sk-(?:proj-|or-|ant-)?[A-Za-z0-9_]{24,}|gh[pousr]_[A-Za-z0-9]{30,}"
        r"|github_pat_\w{40,}|AKIA[0-9A-Z]{16}|AIza[\w-]{35}|xox[abpr]-\d[\w-]{10,})"),
    "privater Schluessel": re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----\s*[A-Za-z0-9+/]{40}"),
    "URL mit Passwort": re.compile(r"://[^\s/:@\"'$<{]+:[^\s/@\"'$<{*\[\]()]{5,}@"),
    "fester Schluesselwert": re.compile(
        r"(?i)(?:api[_-]?key|token|secret|password)[\"']?\s*[:=]\s*[\"'][0-9a-f]{32,}[\"']"),
}
# Beispiel im Maskierungs-Kommentar, kein Zugang.
_ERLAUBT = {("backend/secret_masker.py", "URL mit Passwort")}


def _funde(text: str) -> list[str]:
    return [art for art, muster in _MUSTER.items() if muster.search(text)]


def test_muster_erkennen_feste_werte():
    assert _funde("postgres://nutzer:" + "geheim1@db/x") == ["URL mit Passwort"]
    assert _funde('apiKey: "' + "0f" * 32 + '"') == ["fester Schluesselwert"]
    assert _funde('apiKey: process.env.API_KEY') == []


def test_keine_zugangsdaten_im_ausgelieferten_code():
    dateien = subprocess.run(
        ["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, check=True,
    ).stdout.decode("utf-8").split("\0")
    funde = []
    for name in dateien:
        pfad = ROOT / name
        if not name or name.startswith("tests/") or not pfad.is_file():
            continue
        text = pfad.read_text(encoding="utf-8", errors="ignore")
        # Bewusst ohne den Wert: Testausgaben landen in oeffentlichen CI-Logs.
        funde += [(name, art) for art in _funde(text) if (name, art) not in _ERLAUBT]
    assert funde == []
