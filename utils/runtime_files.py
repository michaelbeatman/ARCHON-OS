"""Dateien, die Archon im Betrieb schreibt und die Git nicht mehr verfolgt."""
from __future__ import annotations

import contextlib
import os
from typing import Iterator

RUNTIME_FILES = (
    "config/ceo_inbox.json",
    "config/kanban_meta.json",
    "config/projects_meta.json",
)


@contextlib.contextmanager
def keep_runtime_files(root: str) -> Iterator[None]:
    """Stellt laufende Daten wieder her, wenn ein ``git pull`` sie entfernt.

    Bis v0.7.3 lagen sie im Repo. Der Commit, der sie herausnimmt, loescht sie
    beim Pull oder Rebase auf der Platte. Vorhandene Dateien bleiben unberuehrt,
    weil Archon waehrenddessen weiterschreiben kann.
    """
    saved: dict[str, bytes] = {}
    for rel in RUNTIME_FILES:
        path = os.path.join(root, *rel.split("/"))
        if os.path.isfile(path):
            with open(path, "rb") as fh:
                saved[path] = fh.read()
    try:
        yield
    finally:
        for path, content in saved.items():
            if os.path.exists(path):
                continue
            os.makedirs(os.path.dirname(path), exist_ok=True)
            tmp = f"{path}.restore.tmp"
            with open(tmp, "wb") as fh:
                fh.write(content)
            os.replace(tmp, path)
