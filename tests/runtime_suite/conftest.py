"""Isolations-Fixture für die konsolidierte Deep-Runtime-Suite.

Die Trajectory-Registries in archon/core/delegation_trajectory.py sind
Modul-Globalen. Ohne Restore bricht Testdatei A nach Vorlauf von Testdatei B
(einzeln gruen, kombiniert rot = Integrationsfehler, kein Flake).

Der Restoring passiert autouse pro Test und kopiert die Container-Werte,
damit In-Place-Mutationen der Tests den Schnappschuss nicht verfaelschen.
"""

from __future__ import annotations

from copy import deepcopy

import pytest

from archon.core import delegation_trajectory as traj

_STATE_FIELDS = (
    "_DELEGATION_CHAIN_BY_SESSION",
    "_SESSION_TRAJECTORY",
    "_CHAIN_TASK_BY_TRAJECTORY",
    "_TRAJECTORY_ACTIVE",
)


@pytest.fixture(autouse=True)
def restore_trajectory_registries():
    """Trajectory-Registries vor und nach jedem Test auf den Eingangszustand bringen."""
    snapshot = {name: deepcopy(getattr(traj, name)) for name in _STATE_FIELDS}
    try:
        yield
    finally:
        for name, original in snapshot.items():
            current = getattr(traj, name)
            current.clear()
            current.update(original)
