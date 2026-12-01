# -*- coding: utf-8 -*-
"""Chirurgischer Test-Nachschlag A: vollständige 8x8-State-Transition-Matrix.

Quelle der Zustände (kein erfundenes Enum):
  * 7 Kernel-States aus ``backend/durable_execution_kernel.py``
    (PENDING/RUNNING/PAUSED/SUSPENDED/COMPLETED/FAILED/CANCELLED),
  * ``REJECTED`` als 8. Terminal-State aus
    ``backend/dag_persistence.py::TERMINAL_NODE_STATES`` (dort lowercase
    ``"rejected"``). Der Durable-Kernel kennt ihn bewusst NICHT — jede
    Transition mit REJECTED muss deshalb fail-closed abgewiesen werden.

Geprüft wird die ECHTE ``DurableExecutionKernel.transition()`` gegen die echte
``VALID_TRANSITIONS``-Tabelle, auf einer isolierten SQLite-Temp-DB. Erlaubte
Übergänge landen im Zielzustand; verbotene Übergänge (insbesondere aus
COMPLETED/FAILED/CANCELLED/REJECTED) werfen ``InvalidTransitionError`` und
hinterlassen weder State-Änderung noch Command-Log-Eintrag.

STOP-REGELN: tmp_path only, kein Produktiv-DB-/Container-Zugriff, kein
Refactoring, kein Gate-Relax.
"""
from __future__ import annotations

import itertools
import sqlite3

import pytest

from backend import durable_execution_kernel as dek
from backend.durable_execution_kernel import (
    CANCELLED,
    COMPLETED,
    FAILED,
    PAUSED,
    PENDING,
    RUNNING,
    SUSPENDED,
    DurableExecutionKernel,
    InvalidTransitionError,
)

# REJECTED existiert als Terminal-State im DAG-Ledger, nicht im Durable-Kernel.
REJECTED = "REJECTED"

STATES = (
    PENDING,
    RUNNING,
    PAUSED,
    SUSPENDED,
    COMPLETED,
    FAILED,
    CANCELLED,
    REJECTED,
)
MATRIX = tuple(itertools.product(STATES, STATES))


def _seed_state(db_path: str, run_id: str, state: str, token: str) -> None:
    """Setzt den Ausgangszustand direkt in der Temp-DB (CAS-Test-Setup)."""
    now = 0.0
    with sqlite3.connect(db_path) as conn:
        conn.execute(
            "INSERT INTO durable_executions "
            "(run_id, state, fencing_token, claim_expires, dag_fingerprint, "
            " checkpoint_step, state_json, created_at, updated_at) "
            "VALUES (?, ?, ?, ?, '', 0, '{}', ?, ?)",
            (run_id, state, token, now, now, now),
        )
        conn.commit()


def _db_state(db_path: str, run_id: str) -> str:
    with sqlite3.connect(db_path) as conn:
        row = conn.execute(
            "SELECT state FROM durable_executions WHERE run_id = ?", (run_id,)
        ).fetchone()
    assert row is not None
    return str(row[0])


def _transition_count(db_path: str, run_id: str) -> int:
    with sqlite3.connect(db_path) as conn:
        row = conn.execute(
            "SELECT COUNT(*) FROM durable_commands "
            "WHERE run_id = ? AND command_type = 'state_transition'",
            (run_id,),
        ).fetchone()
    return int(row[0])


@pytest.mark.parametrize("from_state,to_state", MATRIX, ids=lambda s: str(s))
def test_state_transition_matrix_8x8(tmp_path, from_state, to_state):
    db = str(tmp_path / "matrix.db")
    kernel = DurableExecutionKernel(db_path=db)
    run_id = f"m-{from_state}-{to_state}"
    token = "matrix-token"
    _seed_state(db, run_id, from_state, token)

    assert _db_state(db, run_id) == from_state
    assert _transition_count(db, run_id) == 0

    allowed = to_state in dek.VALID_TRANSITIONS.get(from_state, set())

    if allowed:
        result = kernel.transition(run_id, to_state, token)
        assert result["to"] == to_state
        assert _db_state(db, run_id) == to_state
        assert _transition_count(db, run_id) == 1
    else:
        with pytest.raises(InvalidTransitionError):
            kernel.transition(run_id, to_state, token)
        # Hart abgelehnt: kein State-Wechsel, kein Command-Log-Eintrag.
        assert _db_state(db, run_id) == from_state
        assert _transition_count(db, run_id) == 0


def test_matrix_shape_and_terminal_invariants():
    """Meta-Guard: 64 Fälle, Terminal-States gesperrt, FAILED-Retry erlaubt."""
    assert len(MATRIX) == 64
    assert len({case for case in MATRIX}) == 64
    assert dek.TERMINAL_STATES == frozenset({COMPLETED, FAILED, CANCELLED})
    assert dek.VALID_TRANSITIONS[COMPLETED] == set()
    assert dek.VALID_TRANSITIONS[CANCELLED] == set()
    assert dek.VALID_TRANSITIONS[FAILED] == {PENDING}
    assert dek.VALID_TRANSITIONS.get(REJECTED, set()) == set()
    # FAILED -> PENDING ist im Produktivcode dokumentierter Retry-Pfad
    # (durable_execution_kernel.py:52 und dag_persistence._claim_kernel_run),
    # also KEIN Bug und nicht zu haerten — alle anderen FAILED-Ziele sind
    # dagegen verboten.
    assert dek.VALID_TRANSITIONS[FAILED] - {PENDING} == set()
    for state in (COMPLETED, CANCELLED, REJECTED):
        assert all(to not in dek.VALID_TRANSITIONS.get(state, set()) for to in STATES)
