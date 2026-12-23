"""Agent 07 — GoBD-Audit-Chain und Fail-Closed-Integritaet (Deep-Runtime-Suite, Neudurchlauf).

ISOLATION: Jede DB, jeder Anker und jedes Ledger liegt in tmp_path. Kein Docker,
kein Netz, kein git, keine Produktivpfade, ARCHON_TEST_DB_ISOLATION bleibt 1.
Produktivcode wird ONLY ueber die oeffentlichen ChainedAuditLog-APIs getestet.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import sqlite3
from pathlib import Path
from typing import Any

import pytest

from backend import audit_log as al

# ---------------------------------------------------------------------------
# Konstanten / Helfer
# ---------------------------------------------------------------------------

KIND_ACTIONS = ("success", "rejected", "policy_block", "timeout")
HMAC_PREFIX = al.HMAC_PREFIX
GENESIS = al.GENESIS_HASH


@pytest.fixture(autouse=True)
def _no_external_anchor(monkeypatch: pytest.MonkeyPatch) -> None:
    """Kein Produktiv-Anker, keine Produktions-Gates — aber HMAC-Key aus conftest."""
    monkeypatch.delenv("ARCHON_AUDIT_ANCHOR_PATH", raising=False)
    monkeypatch.delenv("ARCHON_AUDIT_ANCHOR_EPOCHS", raising=False)
    monkeypatch.delenv("ARCHON_AUDIT_HMAC_EPOCHS", raising=False)
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("ARCHON_TEST_DB_ISOLATION", "1")


def _chain_row(conn: sqlite3.Connection, block_id: int) -> sqlite3.Row:
    conn.row_factory = sqlite3.Row
    row = conn.execute("SELECT * FROM audit_log WHERE id=?", (block_id,)).fetchone()
    assert row is not None, f"Block {block_id} fehlt"
    return row


def _raw_signed(row: sqlite3.Row) -> str:
    """Exakt der signierte String aus backend/audit_log.py:1391-1394 / :941."""
    return (
        f"{row['prev_hash']}|{row['timestamp']}|{row['category']}|{row['action']}|"
        f"{row['agent_id']}|{row['company_id']}|{row['payload_json']}"
    )


def _independent_hmac(raw: str, block_id: int) -> str:
    key = al._key_for_block(block_id)
    assert key, "HMAC-Key muss aktiv sein (conftest setzt ARCHON_AUDIT_HMAC_KEY)"
    return HMAC_PREFIX + hmac.new(key, raw.encode("utf-8"), hashlib.sha256).hexdigest()


def _write_mixed_chain(db_path: Path, count: int = 50) -> al.ChainedAuditLog:
    log = al.ChainedAuditLog(db_path=str(db_path), start_anchor=False)
    for i in range(1, count + 1):
        action = KIND_ACTIONS[(i - 1) % len(KIND_ACTIONS)]
        log.record_event(
            category="delegation_execution",
            action=action,
            agent_id=f"agent-{i % 4}",
            payload={
                "seq": i,
                "outcome": "OK" if action == "success" else "NOK",
                "reason": action,
                "amount_cents": i * 17,
            },
        )
    return log


def _copy_db(src: Path, dst: Path) -> None:
    """SQLite-Backup statt shutil.copy: WAL-Frames landen konsistent in der Kopie."""
    source = sqlite3.connect(str(src))
    target = sqlite3.connect(str(dst))
    try:
        source.backup(target)
    finally:
        target.close()
        source.close()


def _drop_append_only_triggers(db_path: Path) -> None:
    """Nur auf der tmp_path-KOPIE: Trigger entfernen, um Manipulation zu simulieren."""
    conn = sqlite3.connect(str(db_path))
    try:
        conn.execute("DROP TRIGGER IF EXISTS audit_log_no_update")
        conn.execute("DROP TRIGGER IF EXISTS audit_log_no_delete")
        conn.commit()
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Szenario 1 — lueckenlose Verkettung mit 50 gemischten Events
# ---------------------------------------------------------------------------


def test_szenario_1_50_events_sha256_hmac_chain_intact(tmp_path: Path) -> None:
    db_path = tmp_path / "chain50.db"
    events = []
    log = al.ChainedAuditLog(db_path=str(db_path), start_anchor=False)
    for i in range(1, 51):
        action = KIND_ACTIONS[(i - 1) % len(KIND_ACTIONS)]
        event = log.record_event(
            category="delegation_execution",
            action=action,
            agent_id=f"agent-{i % 4}",
            payload={"seq": i, "outcome": "OK" if action == "success" else "NOK"},
        )
        events.append(event)

    assert [e["event_id"] for e in events] == list(range(1, 51))
    assert {e["action"] for e in events} == set(KIND_ACTIONS)

    # Unabhaengige Krypto-Pruefung jedes einzelnen Blocks.
    conn = sqlite3.connect(str(db_path))
    try:
        expected_prev = GENESIS
        for block_id in range(1, 51):
            row = _chain_row(conn, block_id)
            assert row["prev_hash"] == expected_prev, f"Kettenbruch bei {block_id}"
            assert row["current_hash"].startswith(HMAC_PREFIX), (
                f"Block {block_id} ist nicht HMAC-signiert"
            )
            raw = _raw_signed(row)
            expected = _independent_hmac(raw, block_id)
            assert expected == row["current_hash"], f"Hash falsch bei {block_id}"
            assert al._chain_hash(raw, block_id) == row["current_hash"]
            assert al.sign_block(raw, block_id) == row["current_hash"]
            assert al._verify_hash(raw, row["current_hash"], block_id) is True
            expected_prev = row["current_hash"]
    finally:
        conn.close()

    result = log.verify_integrity()
    assert result["valid"] is True, result
    assert result["total_records"] == 50
    assert result["hmac_blocks"] == 50
    assert result["hmac_active"] is True
    assert result["triggers_intact"] is True
    assert result["genesis_hash"] == GENESIS
    assert result["latest_hash"] == events[-1]["current_hash"]


def test_szenario_1_sign_block_fail_closed_without_key(monkeypatch: pytest.MonkeyPatch) -> None:
    """Ohne HMAC-Key darf sign_block nie still auf nacktes SHA-256 zurueckfallen."""
    monkeypatch.delenv("ARCHON_AUDIT_HMAC_KEY", raising=False)
    monkeypatch.delenv("ARCHON_AUDIT_HMAC_EPOCHS", raising=False)
    with pytest.raises(RuntimeError, match="HMAC"):
        al.sign_block("prev|ts|cat|act|agent|company|{}")
    assert al._chain_hash("x", 1, allow_legacy=True) == hashlib.sha256(b"x").hexdigest()
    assert al._hmac_key() == b""


# ---------------------------------------------------------------------------
# Szenario 2 — Tamper-Detection-Matrix auf KOPIEN der Kette
# ---------------------------------------------------------------------------


def _tamper_bitflip(conn: sqlite3.Connection) -> str:
    row = _chain_row(conn, 25)
    payload = json.loads(row["payload_json"])
    last = payload["outcome"][-1]
    payload["outcome"] = payload["outcome"][:-1] + chr(ord(last) ^ 1)  # exakt 1 Bit
    conn.execute(
        "UPDATE audit_log SET payload_json=? WHERE id=25",
        (json.dumps(payload, sort_keys=True, ensure_ascii=False),),
    )
    return "Bitflip"


def _tamper_hash_field(conn: sqlite3.Connection) -> str:
    conn.execute(
        "UPDATE audit_log SET current_hash=? WHERE id=25",
        (HMAC_PREFIX + "f" * 64,),
    )
    return "Hash-Feld"


def _tamper_delete_middle(conn: sqlite3.Connection) -> str:
    conn.execute("DELETE FROM audit_log WHERE id=25")
    return "Loeschung"


def _tamper_swap(conn: sqlite3.Connection) -> str:
    rows = [_chain_row(conn, i) for i in (24, 25)]
    cols = [
        "timestamp", "category", "action", "event_type", "agent_id", "company_id",
        "provider", "model", "target_host", "target_endpoint", "egress_zone",
        "trace_id", "span_id", "session_id", "correlation_id", "payload_json",
        "prev_hash", "current_hash",
    ]
    available = {c[1] for c in conn.execute("PRAGMA table_info(audit_log)").fetchall()}
    cols = [c for c in cols if c in available]
    sets = ", ".join(f"{c}=?" for c in cols)
    for target, source in ((24, rows[1]), (25, rows[0])):
        conn.execute(
            f"UPDATE audit_log SET {sets} WHERE id=?",
            [source[c] for c in cols] + [target],
        )
    return "Vertauschung"


TAMPERS = [
    ("bitflip", _tamper_bitflip),
    ("hash_field", _tamper_hash_field),
    ("delete_middle", _tamper_delete_middle),
    ("swap_two", _tamper_swap),
]


@pytest.mark.parametrize("tamper_name,tamper_fn", TAMPERS, ids=[t[0] for t in TAMPERS])
def test_szenario_2_tamper_matrix_detected_immediately(
    tmp_path: Path, tamper_name: str, tamper_fn: Any
) -> None:
    source_db = tmp_path / "source.db"
    source_log = _write_mixed_chain(source_db, count=50)
    assert source_log.verify_integrity()["valid"] is True

    copy_db = tmp_path / f"tampered_{tamper_name}.db"
    _copy_db(source_db, copy_db)
    verifier = al.ChainedAuditLog(db_path=str(copy_db), start_anchor=False)
    _drop_append_only_triggers(copy_db)

    conn = sqlite3.connect(str(copy_db))
    try:
        label = tamper_fn(conn)
        conn.commit()
    finally:
        conn.close()

    result = verifier.verify_integrity()
    assert result["valid"] is False, f"{label} wurde NICHT erkannt: {result}"
    assert result.get("corrupted_id") is not None, result
    # Originalkette bleibt unberuehrt — die Manipulation galt ausschliesslich der Kopie.
    assert source_log.verify_integrity()["valid"] is True


def test_szenario_2_external_anchor_detects_tail_deletion(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Tail-Loeschung ist ohne Anker unsichtbar -> mit echtem Anker muss sie alarmieren."""
    db_path = tmp_path / "anchored.db"
    anchor_path = tmp_path / "anchor.tsv"
    # Nur die tmp_path-DB zur Primaerkette machen: _write_anchor() schreibt sonst
    # bewusst nur in die Zentral-DB (backend/audit_log.py:648-649).
    monkeypatch.setattr(al, "DB_PATH", str(db_path))
    monkeypatch.setenv("ARCHON_AUDIT_ANCHOR_PATH", str(anchor_path))

    log = al.ChainedAuditLog(db_path=str(db_path), start_anchor=False)
    for i in range(1, 7):
        log.record_event(
            category="system", action="success", agent_id="a",
            payload={"seq": i},
        )
    baseline = log.verify_integrity()
    assert baseline["valid"] is True, baseline
    assert baseline["anchor_verified"] is True, baseline
    assert anchor_path.is_file()

    copy_db = tmp_path / "anchored_tampered.db"
    _copy_db(db_path, copy_db)
    # Verifier VOR der Trigger-Entfernung bauen: _init_db() legt sonst die
    # Append-only-Trigger beim Konstruieren wieder an.
    verifier = al.ChainedAuditLog(db_path=str(copy_db), start_anchor=False)
    _drop_append_only_triggers(copy_db)
    conn = sqlite3.connect(str(copy_db))
    try:
        conn.execute("DELETE FROM audit_log WHERE id=6")
        conn.commit()
    finally:
        conn.close()
    result = verifier.verify_integrity()
    assert result["valid"] is False, result
    assert result.get("corrupted_id") == "audit_anchor", result


# ---------------------------------------------------------------------------
# Szenario 3 — Fail-Closed-Zwang
# ---------------------------------------------------------------------------


class _CommitFailureConnection:
    """Proxy: simuliert ENOSPC am sqlite-commit-Chokepoint (audit_log.py:975)."""

    def __init__(self, real: sqlite3.Connection) -> None:
        self._real = real

    def execute(self, *args: Any, **kwargs: Any) -> Any:
        return self._real.execute(*args, **kwargs)

    def cursor(self, *args: Any, **kwargs: Any) -> Any:
        return self._real.cursor(*args, **kwargs)

    def commit(self) -> None:
        raise sqlite3.OperationalError("disk I/O error (simulierter Disk-Full)")

    def rollback(self) -> None:
        return self._real.rollback()

    def close(self) -> None:
        return self._real.close()

    @property
    def row_factory(self) -> Any:
        return self._real.row_factory

    @row_factory.setter
    def row_factory(self, value: Any) -> None:
        self._real.row_factory = value


def test_szenario_3_readonly_audit_db_denies_write(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    db_path = tmp_path / "readonly.db"
    log = al.ChainedAuditLog(db_path=str(db_path), start_anchor=False)
    first = log.record_event(category="system", action="success", agent_id="a", payload={"seq": 1})
    assert first["event_id"] == 1

    if hasattr(os, "geteuid") and os.geteuid() == 0:
        # Root ignoriert Dateirechte. SQLite sperrt dann selbst, mit derselben Ausnahme.
        original_get_conn = log._get_conn

        def _readonly_conn():
            conn = original_get_conn()
            conn.execute("PRAGMA query_only = ON")
            return conn

        monkeypatch.setattr(log, "_get_conn", _readonly_conn)

    os.chmod(db_path, 0o444)
    sidecars = [Path(str(db_path) + suffix) for suffix in ("-wal", "-shm")]
    for sidecar in sidecars:
        if sidecar.exists():
            os.chmod(sidecar, 0o444)
    try:
        with pytest.raises(sqlite3.OperationalError):
            log.record_event(
                category="system", action="state_change", agent_id="a",
                payload={"seq": 2},
            )
    finally:
        os.chmod(db_path, 0o644)
        for sidecar in sidecars:
            if sidecar.exists():
                os.chmod(sidecar, 0o644)

    conn = sqlite3.connect(str(db_path))
    try:
        count = conn.execute("SELECT COUNT(*) FROM audit_log").fetchone()[0]
    finally:
        conn.close()
    assert count == 1, "Ablehnung darf keinen ungeprotokollierten Zustand hinterlassen"
    assert log.verify_integrity()["valid"] is True


def test_szenario_3_disk_full_commit_failure_denies_write(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    db_path = tmp_path / "diskfull.db"
    log = al.ChainedAuditLog(db_path=str(db_path), start_anchor=False)
    log.record_event(category="system", action="success", agent_id="a", payload={"seq": 1})

    original_get_conn = log._get_conn
    monkeypatch.setattr(
        log, "_get_conn", lambda: _CommitFailureConnection(original_get_conn())
    )
    with pytest.raises(sqlite3.OperationalError, match="disk I/O error"):
        log.record_event(
            category="system", action="state_change", agent_id="a", payload={"seq": 2}
        )

    conn = sqlite3.connect(str(db_path))
    try:
        count = conn.execute("SELECT COUNT(*) FROM audit_log").fetchone()[0]
    finally:
        conn.close()
    assert count == 1
    assert al.ChainedAuditLog(db_path=str(db_path), start_anchor=False).verify_integrity()["valid"] is True


def test_szenario_3_missing_hmac_key_disables_enforcement(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    db_path = tmp_path / "nokey.db"
    log = al.ChainedAuditLog(db_path=str(db_path), start_anchor=False)
    monkeypatch.delenv("ARCHON_AUDIT_HMAC_KEY", raising=False)
    monkeypatch.delenv("ARCHON_AUDIT_HMAC_EPOCHS", raising=False)

    with pytest.raises(RuntimeError, match="HMAC"):
        log.record_event(category="system", action="state_change", agent_id="a", payload={})
    assert al._dispatch_audit_enforced() is False
    # Der Probe-Stack aus _dispatch_audit_integrity() liegt in TemporaryDirectory,
    # also nie auf Produktivpfaden.
    conn = sqlite3.connect(str(db_path))
    try:
        assert conn.execute("SELECT COUNT(*) FROM audit_log").fetchone()[0] == 0
    finally:
        conn.close()


def test_szenario_3_production_anchor_failure_denies_action(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Produktion: Anker nicht schreibbar -> record_event muss den Aufrufer stoppen."""
    db_path = tmp_path / "prodanchor.db"
    monkeypatch.setattr(al, "DB_PATH", str(db_path))
    monkeypatch.setenv("ENVIRONMENT", "production")
    # Verzeichnis statt Datei: os.open(O_APPEND) und open(...,"a") scheitern beide.
    anchor_dir = tmp_path / "anchor_is_a_directory"
    anchor_dir.mkdir()
    monkeypatch.setenv("ARCHON_AUDIT_ANCHOR_PATH", str(anchor_dir))

    log = al.ChainedAuditLog(db_path=str(db_path), start_anchor=False)
    with pytest.raises(RuntimeError, match="audit_anchor_write_failed"):
        log.record_event(
            category="system", action="state_change", agent_id="a", payload={"seq": 1}
        )


def test_szenario_3_dispatch_enforced_true_with_isolated_hmac(
    tmp_path: Path,
) -> None:
    """Positiv-Gegenprobe zum Fail-Closed-Flag (echter Probe-Block, tmp_path)."""
    assert al._dispatch_audit_enforced() is True
    db_path = tmp_path / "probe_counter.db"
    log = al.ChainedAuditLog(db_path=str(db_path), start_anchor=False)
    result = log.verify_integrity()
    assert result["triggers_intact"] is True


# ---------------------------------------------------------------------------
# Echter Produktivbug — dokumentiert, NICHT gefixt (Phase 1)
# ---------------------------------------------------------------------------


def test_bug_07_01_empty_anchor_on_secondary_chain_must_fail_closed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Repro: ENVIRONMENT=production, Ankerdatei existiert, ist aber leer.
    central_db = tmp_path / "central.db"
    secondary_db = tmp_path / "secondary_compliance_ledger.db"
    anchor_path = tmp_path / "empty_anchor.tsv"
    anchor_path.write_text("", encoding="utf-8")
    monkeypatch.setattr(al, "DB_PATH", str(central_db))
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("ARCHON_AUDIT_ANCHOR_PATH", str(anchor_path))

    log = al.ChainedAuditLog(db_path=str(secondary_db), start_anchor=False)
    for i in range(1, 4):
        log.record_event(
            category="system", action="success", agent_id="a", payload={"seq": i}
        )
    assert log.verify_integrity()["valid"] is False