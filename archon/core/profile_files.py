"""Schreibzugriffe auf die Profil-Dateien unter ``.hermes/profiles``.

Der Hermes-Container uebereignet diese Dateien beim Start seinem eigenen Nutzer.
ARCHON-OS darf sie dann nicht mehr in place ueberschreiben, aber ersetzen, weil
die Ordner beschreibbar sind. Deshalb: immer Temp-Datei + ``os.replace``.
"""
from __future__ import annotations

import os
import stat
import tempfile
from typing import Any, Callable, Dict, Iterable

import yaml


def write_text_atomic(path: str, text: str) -> None:
    """Ersetzt ``path`` atomar; vorhandene Dateirechte bleiben, neue Dateien sind 0644."""
    target = os.path.realpath(path)
    try:
        mode = stat.S_IMODE(os.stat(target).st_mode)
    except FileNotFoundError:
        mode = 0o644
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(target), prefix=".archon_", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(text)
            fh.flush()
            os.fsync(fh.fileno())
        # mkstemp legt 0600 an — Hermes (anderer Nutzer) muss mitlesen koennen.
        os.chmod(tmp, mode)
        os.replace(tmp, target)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise


def write_yaml_atomic(path: str, data: Any) -> None:
    write_text_atomic(path, yaml.safe_dump(data, allow_unicode=True, sort_keys=False))


def patch_profile_yaml(
    base_dirs: Iterable[str],
    profile_id: str,
    filename: str,
    change: Callable[[Dict[str, Any]], Any],
) -> bool:
    """Aendert ``<base>/<profile_id>/<filename>`` in allen Ordnern, in denen die Datei liegt.

    Rueckgabe: True, wenn mindestens eine Datei geschrieben wurde. Lese- und
    Schreibfehler werden NICHT geschluckt: beim Laden hat die Datei Vorrang vor
    agent_profiles.json, ein verschwiegener Fehler waere ein Scheinerfolg.
    """
    written = False
    for base in base_dirs:
        path = os.path.join(base, profile_id, filename)
        if not os.path.exists(path):
            continue
        with open(path, "r", encoding="utf-8") as fh:
            data = yaml.safe_load(fh) or {}
        if not isinstance(data, dict):
            raise ValueError(f"{filename} von {profile_id} ist kein YAML-Objekt")
        change(data)
        write_yaml_atomic(path, data)
        written = True
    return written
