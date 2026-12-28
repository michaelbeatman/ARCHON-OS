"""Dateien, die Archon im Betrieb schreibt und die Git nicht mehr verfolgt."""
from __future__ import annotations

import contextlib
import os
import shutil
from typing import Iterator

# Liegen als ``.example.json`` im Repo und werden beim ersten Start daraus angelegt.
SEEDED_FILES = (
    "config/org_hierarchy.json",
    "config/permission_gates.json",
    "config/usecase_catalog_state.json",
)
RUNTIME_FILES = (
    "config/ceo_inbox.json",
    "config/kanban_meta.json",
    "config/projects_meta.json",
    *SEEDED_FILES,
)


def example_path(rel: str) -> str:
    """``config/x.json`` -> ``config/x.example.json``."""
    base, ext = os.path.splitext(rel)
    return f"{base}.example{ext}"


def seed_runtime_files(root: str) -> list[str]:
    """Legt fehlende Dateien aus ihrer Vorlage an. Vorhandene bleiben unberuehrt."""
    created = []
    for rel in SEEDED_FILES:
        path, example = os.path.join(root, *rel.split("/")), os.path.join(root, *example_path(rel).split("/"))
        if os.path.exists(path) or not os.path.isfile(example):
            continue
        tmp = f"{path}.{os.getpid()}.seed.tmp"
        try:
            shutil.copyfile(example, tmp)
            os.replace(tmp, path)
        except OSError:
            with contextlib.suppress(OSError):
                os.remove(tmp)
            continue
        created.append(rel)
    return created


@contextlib.contextmanager
def keep_runtime_files(root: str) -> Iterator[None]:
    """Stellt laufende Daten wieder her, wenn ein ``git pull`` sie entfernt.

    Frueher lagen sie im Repo. Der Commit, der sie herausnimmt, loescht sie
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
