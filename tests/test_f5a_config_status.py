"""F5a / D09: Negativproben für die Ruff-Aktivierung und MyPy-Statusdoku.

Die Proben nutzen ``--stdin-filename``: eine Datei außerhalb der Legacy-
Allowlist muss E401/E702 melden, eine dokumentierte Legacy-Datei nicht.
Ohne installiertes Ruff werden die Proben übersprungen (Konfigurationsprüfung
läuft weiter). Kein globaler MyPy-Umschalter darf hier stillschweigend aktiviert
werden — die Lücke wird im Berichtsteil von mypy.ini dokumentiert.
"""

from __future__ import annotations

import re
import shutil
import subprocess
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[1]
RUFF_TOML = REPO_ROOT / "ruff.toml"
MYPY_INI = REPO_ROOT / "mypy.ini"
LOCAL_RUFF = REPO_ROOT / ".venv" / "Scripts" / "ruff.exe"
RUFF = str(LOCAL_RUFF) if LOCAL_RUFF.is_file() else shutil.which("ruff")

E401_LEGACY = (
    "archon/routers/guardian.py",
    "archon/routers/hermes_config.py",
    "archon/routers/hermes_profiles.py",
    "archon/services/profiles_service.py",
    "scripts/apply_fr_docs.py",
    "scripts/archon_crm_mcp.py",
    "scripts/build_ko_offline.py",
    "scripts/build_pt_docs.py",
    "scripts/es_translate_local.py",
    "scripts/read_comments.py",
    "scripts/smoke_test_endpoints.py",
    "scripts/translate_ja_offline.py",
    "scripts/translate_nl_local.py",
    "scripts/translate_zh_offline.py",
    "scripts/update_dist.py",
)
E702_LEGACY = (
    "scripts/build_pt_docs.py",
    "scripts/es_translate_local.py",
    "scripts/translate_nl_local.py",
    "scripts/translate_zh_offline.py",
)


def _global_ignore(text: str) -> set[str]:
    match = re.search(r"^ignore\s*=\s*\[(.*?)^\]", text, re.MULTILINE | re.DOTALL)
    assert match, "ruff.toml: globale ignore-Liste fehlt"
    return set(re.findall(r'"([A-Z]+\d+)"', match.group(1)))


def _probe(stdin_filename: str, source: str) -> subprocess.CompletedProcess[str]:
    assert RUFF, "Ruff-Binary nicht gefunden"
    return subprocess.run(
        [RUFF, "check", "--no-cache", "--config", str(RUFF_TOML),
         "--stdin-filename", stdin_filename, "-"],
        input=source,
        capture_output=True,
        text=True,
        cwd=REPO_ROOT,
    )


def test_ruff_rules_are_activated_with_documented_allowlist() -> None:
    text = RUFF_TOML.read_text(encoding="utf-8")
    ignored = _global_ignore(text)
    assert not {"E401", "E702"} & ignored, (
        "E401/E702 dürfen nicht global ignoriert sein; Legacy per-file-ignores"
    )
    assert "[lint.per-file-ignores]" in text, "per-file-ignores fehlt"
    for path in (*E401_LEGACY, *E702_LEGACY):
        assert f'"{path}"' in text or f"{path}" in text, f"Legacy-Datei fehlt: {path}"
    # Bewusst NICHT aktiviert: globale Umschalter würden den CI-Legacy-Bestand rot machen.
    assert {"E501", "E741", "F401", "F841"} <= ignored


@pytest.mark.skipif(not RUFF, reason="Ruff nicht installiert")
def test_e401_is_active_for_new_files() -> None:
    result = _probe("tests/f5a_probe.py", "import a, b  # noqa: I001\n")
    assert result.returncode == 1 and "E401" in result.stdout, (
        f"E401 muss außerhalb der Allowlist greifen: {result.stdout}"
    )


@pytest.mark.skipif(not RUFF, reason="Ruff nicht installiert")
def test_e401_is_ignored_for_documented_legacy_files() -> None:
    for path in E401_LEGACY:
        result = _probe(path, "import a, b  # noqa: I001\n")
        assert result.returncode == 0, f"{path}: E401 nicht allowlisted: {result.stdout}"


@pytest.mark.skipif(not RUFF, reason="Ruff nicht installiert")
def test_e702_is_active_for_new_files_and_ignored_for_legacy() -> None:
    result = _probe("tests/f5a_probe.py", "x = 1; y = 2\n")
    assert result.returncode == 1 and "E702" in result.stdout, result.stdout
    for path in E702_LEGACY:
        result = _probe(path, "x = 1; y = 2\n")
        assert result.returncode == 0, f"{path}: E702 nicht allowlisted: {result.stdout}"


def test_mypy_gap_is_documented_without_global_toggle() -> None:
    text = MYPY_INI.read_text(encoding="utf-8")
    assert "F5a / D09 STATUS" in text, "MyPy-Status ist nicht transparent dokumentiert"
    assert "439" in text and "Full-Run" in text, "Full-Run-Lücke fehlt in der Doku"
    assert re.search(r"^disallow_untyped_defs\s*=\s*False", text, re.MULTILINE), (
        "globaler MyPy-Umschalter darf in dieser Welle nicht aktiviert werden"
    )
