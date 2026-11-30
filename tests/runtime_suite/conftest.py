"""Konsolidierte Runtime-/Chaos-/Contract-Suite (Phase 2, 20261130).

Zusaetzliche Isolations-Hygiene: die Chain-/Trajectory-Registries in
``archon.core.delegation_trajectory`` sind Modul-Globalen und werden von
Tests verschiedener Suite-Dateien gefuellt (z. B. Watcher-/Recovery-Tests
in Suite 04). Ohne Restore brach Suite 01 (Multi-Hop) nach Vorlauf einer
anderen Datei reproducierbar (einzeln gruen, kombiniert rot). Wir
snapshotten die Globalen vor JEDEM Test und stellen sie danach wieder her.
"""

import pytest

from archon.core import delegation_trajectory as _dtraj


@pytest.fixture(autouse=True)
def _restore_trajectory_registries():
    registries = {
        "_DELEGATION_CHAIN_BY_SESSION": dict(_dtraj._DELEGATION_CHAIN_BY_SESSION),
        "_SESSION_TRAJECTORY": dict(_dtraj._SESSION_TRAJECTORY),
        "_CHAIN_TASK_BY_TRAJECTORY": dict(_dtraj._CHAIN_TASK_BY_TRAJECTORY),
        "_TRAJECTORY_ACTIVE": set(_dtraj._TRAJECTORY_ACTIVE),
    }
    yield
    _dtraj._DELEGATION_CHAIN_BY_SESSION.clear()
    _dtraj._DELEGATION_CHAIN_BY_SESSION.update(registries["_DELEGATION_CHAIN_BY_SESSION"])
    _dtraj._SESSION_TRAJECTORY.clear()
    _dtraj._SESSION_TRAJECTORY.update(registries["_SESSION_TRAJECTORY"])
    _dtraj._CHAIN_TASK_BY_TRAJECTORY.clear()
    _dtraj._CHAIN_TASK_BY_TRAJECTORY.update(registries["_CHAIN_TASK_BY_TRAJECTORY"])
    _dtraj._TRAJECTORY_ACTIVE.clear()
    _dtraj._TRAJECTORY_ACTIVE.update(registries["_TRAJECTORY_ACTIVE"])
