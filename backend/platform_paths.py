"""Plattformabhängige Basis-Pfade für Archon OS.

Vorher lagen `C:\\...`-Literale verstreut in main.py, views_core.py und
Backend-Modulen. Auf Linux sind sie tote Fallbacks — an zwei Stellen aber
funktional schädlich (Default-`vault_path`, API-Antwort), weil dort ein
Windows-Pfad als *aktiver* Wert zurückfällt und damit ein Verzeichnis namens
`./obsidian_vault` im Workspace entsteht.

Hier gibt es genau eine Quelle der Wahrheit. Auf Windows bleiben die alten
Pfade unverändert, auf Linux zeigen sie auf die gemounteten Verzeichnisse.
"""

from __future__ import annotations

import os
import sys

IS_WINDOWS = sys.platform == "win32"
_USE_OPT_DATA = (not IS_WINDOWS) and (os.path.isdir("/opt/data") or os.access("/opt", os.W_OK))
# Unveränderte Windows-Originale (nur als Fallback auf win32)
WINDOWS_VAULT = r"./obsidian_vault"
WINDOWS_VAULT_ALT = r"./obsidian_vault"
WINDOWS_HERMES = r"~/.hermes"

# Aktive Pfade
# Immer absolut: drei Module expandierten `~`/`.` unterschiedlich ->
# Split-Brain mit leeren DBs und fehlenden Profilen.
OBSIDIAN_VAULT = os.path.abspath(os.path.expanduser(
    os.environ.get("OBSIDIAN_VAULT_PATH") or (
        "/opt/data/obsidian" if _USE_OPT_DATA else WINDOWS_VAULT
    )
))
OBSIDIAN_VAULT_ALT = os.path.abspath(os.path.expanduser(
    os.environ.get("OBSIDIAN_VAULT_PATH_ALT") or (
        "/opt/data/obsidian" if _USE_OPT_DATA else WINDOWS_VAULT_ALT
    )
))
_HERMES_DEFAULT = "/opt/data" if _USE_OPT_DATA else os.path.abspath(os.path.expanduser(WINDOWS_HERMES))
HERMES_HOME = os.path.abspath(os.path.expanduser(
    os.environ.get("HERMES_HOME") or _HERMES_DEFAULT
))

# Unterordner-Konventionen
PERSONALAKTEN_DIR = os.path.join(OBSIDIAN_VAULT, "00_HR_Agenten", "Personalakten")
PROJEKTE_DIR = os.path.join(OBSIDIAN_VAULT, "01_PROJEKTE")


def soul_path(agent_id: str) -> str:
    return os.path.join(HERMES_HOME, "profiles", agent_id, "SOUL.md")


def profile_dir(agent_id: str) -> str:
    return os.path.join(HERMES_HOME, "profiles", agent_id)


def agent_log_path(agent_id: str) -> str:
    return os.path.join(HERMES_HOME, "profiles", agent_id, "logs", "agent.log")
