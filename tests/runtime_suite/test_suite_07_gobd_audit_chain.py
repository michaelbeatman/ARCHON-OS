"""
Agent 07 — GoBD-Audit-Chain & Fail-Closed-Integritäts-Tester (Phase 1).

Soul: compliance_gdpr_auditor — GoBD-Denkweise: Unverwechselbarkeit und
Unveränderbarkeit der Buchungssätze vor Verfügbarkeit (Integrität vor
Verfügbarkeit).

Zielmodul: backend/audit_log.py — ChainedAuditLog (record_event), sign_block,
_chain_hash, _verify_hash, HMAC-Key-Epochen (_hmac_key/_anchor_key),
_dispatch_audit_enforced, _dispatch_audit_integrity.

Fixture-Konventionen (audit_reports/DEEP_TEST_FIXTURES.md Abschnitt 5):
- 100 % Isolation: ALLE SQLite-DBs liegen in pytest-``tmp_path``;
  ARCHON_TEST_DB_ISOLATION bleibt 1 (NIEMALS 0 setzen).
- conftest.py setzt ARCHON_AUDIT_HMAC_KEY deterministisch (test-only-…);
  jede ChainedAuditLog-Instanz wird FRISCH pro tmp_path-DB erzeugt
  (``_init_db`` befüllt den cols-Cache) — der produktive Singleton
  ``chained_audit_log`` wird nie angefasst.

STOP-REGELN (unverletzlich): kein docker, kein git, keine Schreibzugriffe auf
data/, .env, GoBD-Archive oder die echten HMAC-Audit-Ketten. Echte Bugs werden
nur dokumentiert (Bericht) — der zugehörige Test bleibt rot bzw. wird als
xfail markiert; gefixt wird ausschließlich in Phase 2.

Ausführung:  python -m pytest tests/_tmp_suite_07.py -v   (aus Repo-Root)
"""

import hashlib
import hmac as hmac_lib
import json
import os
import shutil
import sqlite3
import stat
from collections import Counter

import pytest

from backend import audit_log as al

# ---------------------------------------------------------------------------
# Isolation & Hilfsfunktionen
# ---------------------------------------------------------------------------

@pytest.fixture(autouse=True)
def _deterministic_audit_env(monkeypatch):
    """Suite-weit: kein externer Anker, kein Dev-Opt-out, nie Produktion.

    Verhindert, dass Host-ENV-Variablen die Fail-Closed-Gates in
    verify_integrity()/record_event() verfälschen. Wirkt nur im
    pytest-Prozess — produktive Konfiguration bleibt unangetastet.
    """
    monkeypatch.delenv("ARCHON_AUDIT_ANCHOR_PATH", raising=False)
    monkeypatch.delenv("ARCHON_AUDIT_ANCHOR_KEY", raising=False)
    monkeypatch.delenv("ARCHON_AUDIT_ANCHOR_EPOCHS", raising=False)
    monkeypatch.delenv("ARCHON_AUDIT_ANCHOR_EPOCH_FROM", raising=False)
    monkeypatch.delenv("ARCHON_ALLOW_INSECURE_AUDIT_DEV", raising=False)
    monkeypatch.delenv("ENVIRONMENT", raising=False)
    monkeypatch.delenv("ARCHON_AUDIT_LEGACY_MAX_BLOCK", raising=False)


def _make_log(tmp_path, name="audit.db"):
    """Frische, vollständig isolierte ChainedAuditLog-Instanz (tmp_path-DB)."""
    return al.ChainedAuditLog(db_path=str(tmp_path / name), start_anchor=False)


MIXED_EVENTS = (
    ("system", "operation_success", {"ok": True, "outcome": "done"}),
    ("security", "operation_denied", {"ok": False, "denied_by": "rbac_gate"}),
    ("security", "policy_block", {"blocked": True, "policy": "zero_egress"}),
    ("scheduling", "task_timeout", {"timed_out": True, "timeout_ms": 30000}),
)


def _write_mixed_events(log, count, start_seq=0):
    """Schreibt count gemischte Events (Erfolg/Ablehnung/Policy-Block/Timeout)."""
    results = []
    for i in range(count):
        category, action, payload = MIXED_EVENTS[(start_seq + i) % len(MIXED_EVENTS)]
        payload = dict(payload)
        payload["seq"] = start_seq + i
        results.append(
            log.record_event(
                category=category,
                action=action,
                agent_id=f"agent-{(start_seq + i) % 3}",
                payload=payload,
            )
        )
    return results


def _read_rows(db_path):
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    try:
        return [dict(r) for r in conn.execute(
            "SELECT * FROM audit_log ORDER BY id ASC").fetchall()]
    finally:
        conn.close()


def _env_hmac_key() -> bytes:
    """Der deterministische Test-Key aus conftest (ARCHON_AUDIT_HMAC_KEY)."""
    return os.environ["ARCHON_AUDIT_HMAC_KEY"].encode("utf-8")


# ---------------------------------------------------------------------------
# SZENARIO 1 — LÜCKENLOSE VERKETTUNG (50 EVENTS)
# ---------------------------------------------------------------------------

def test_s1_a_50_events_verify_integrity_full_pass(tmp_path):
    """50 gemischte Events: verify_integrity() quittiert die GESAMTE Kette."""
    log = _make_log(tmp_path)
    events = _write_mixed_events(log, 50)
    assert len(events) == 50

    status = log.verify_integrity()
    assert status["valid"] is True
    assert status["total_records"] == 50
    assert status["hmac_active"] is True
    assert status["hmac_blocks"] == 50          # 50/50 HMAC-signiert, kein nacktes SHA-256
    assert status["triggers_intact"] is True     # Append-only-Trigger physisch vorhanden
    assert status["llm_dispatch_records"] == 0
    assert status["unverified_version_blocks"] == []
    assert status["genesis_hash"] == al.GENESIS_HASH
    assert status["latest_hash"] == events[-1]["current_hash"]


def test_s1_b_blockwise_prev_hash_chain_and_independent_hmac(tmp_path):
    """Blockweise Verkettung: prev-Hash-Lückenlosigkeit + unabhängige
    HMAC-SHA256-Nachrechnung JEDES Blocks mit dem ENV-Key (GoBD:
    Unverwechselbarkeit/Unveränderbarkeit der Buchungssätze)."""
    log = _make_log(tmp_path)
    _write_mixed_events(log, 50)
    rows = _read_rows(tmp_path / "audit.db")
    assert len(rows) == 50

    key = _env_hmac_key()
    expected_prev = al.GENESIS_HASH
    for idx, row in enumerate(rows, start=1):
        # Lückenlose, streng monotone Block-IDs 1..50
        assert int(row["id"]) == idx, f"Block-ID-Luecke bei {row['id']}"
        # Verkettung: prev_hash == current_hash des Vorgängers (Block 1: Genesis)
        assert row["prev_hash"] == expected_prev
        assert str(row["current_hash"]).startswith(al.HMAC_PREFIX)
        # Unabhängige Nachrechnung des signierten Strings
        raw = (
            f"{row['prev_hash']}|{row['timestamp']}|{row['category']}|"
            f"{row['action']}|{row['agent_id']}|{row['company_id']}|{row['payload_json']}"
        )
        expected = al.HMAC_PREFIX + hmac_lib.new(
            key, raw.encode("utf-8"), hashlib.sha256
        ).hexdigest()
        assert hmac_lib.compare_digest(expected, str(row["current_hash"])), (
            f"Block {idx}: current_hash kein gueltiger HMAC-SHA256 des Buchungssatzes"
        )
        assert al._verify_hash(raw, row["current_hash"], row["id"]) is True
        expected_prev = row["current_hash"]


def test_s1_c_event_mix_and_block_uniqueness(tmp_path):
    """Mix-Vollständigkeit (Erfolg/Ablehnung/Policy-Block/Timeout) und
    Eindeutigkeit der Blöcke (keine doppelten/überdeckten Buchungssätze)."""
    log = _make_log(tmp_path)
    _write_mixed_events(log, 50)
    rows = _read_rows(tmp_path / "audit.db")
    assert len(rows) == 50

    actions = Counter(r["action"] for r in rows)
    # 50 Events, Zyklus 4: Indizes 0..49 -> i % 4 == 0: 13, == 1: 13, == 2/3: 12
    assert actions["operation_success"] == 13
    assert actions["operation_denied"] == 13
    assert actions["policy_block"] == 12
    assert actions["task_timeout"] == 12

    # Jeder Block referenziert genau einen eindeutigen Vorgänger
    prevs = [r["prev_hash"] for r in rows]
    assert len(set(prevs)) == 50
    currents = [r["current_hash"] for r in rows]
    assert len(set(currents)) == 50
    # Payload-Integrität: seq lückenlos 0..49, Kategorie/Action im Mix korrekt
    for idx, row in enumerate(rows):
        payload = json.loads(row["payload_json"])
        assert payload["seq"] == idx
        expected_cat, expected_act, _ = MIXED_EVENTS[idx % len(MIXED_EVENTS)]
        assert row["category"] == expected_cat
        assert row["action"] == expected_act


# ---------------------------------------------------------------------------
# SZENARIO 2 — TAMPER-DETECTION-MATRIX (an einer KOPIE der Kette)
# ---------------------------------------------------------------------------

_TAMPER_DROP_TRIGGERS = (
    "DROP TRIGGER IF EXISTS audit_log_no_update",
    "DROP TRIGGER IF EXISTS audit_log_no_delete",
)


def _drop_append_only_triggers(conn):
    """Simuliert einen Angreifer MIT DB-Schreibzugriff: Trigger entfernen,
    bevor manipuliert wird — die Krypto-Kette muss es trotzdem erkennen."""
    for sql in _TAMPER_DROP_TRIGGERS:
        conn.execute(sql)


def _tamper_payload_bit(db_path, target_id):
    """(a) 1 Bit im Payload geändert."""
    conn = sqlite3.connect(str(db_path))
    try:
        _drop_append_only_triggers(conn)
        payload = str(conn.execute(
            "SELECT payload_json FROM audit_log WHERE id=?", (target_id,)
        ).fetchone()[0])
        flipped = payload[:-1] + chr(ord(payload[-1]) ^ 1)
        conn.execute(
            "UPDATE audit_log SET payload_json=? WHERE id=?", (flipped, target_id)
        )
        conn.commit()
    finally:
        conn.close()


def _tamper_hash_field(db_path, target_id):
    """(b) Hash-Feld manipuliert (plausibles Format, falscher Digest)."""
    conn = sqlite3.connect(str(db_path))
    try:
        _drop_append_only_triggers(conn)
        fake = al.HMAC_PREFIX + "0" * 64
        conn.execute(
            "UPDATE audit_log SET current_hash=? WHERE id=?", (fake, target_id)
        )
        conn.commit()
    finally:
        conn.close()


def _tamper_delete_middle(db_path, target_id):
    """(c) Eintrag in der Mitte gelöscht (Tail-/Buchungs-Löschung)."""
    conn = sqlite3.connect(str(db_path))
    try:
        _drop_append_only_triggers(conn)
        conn.execute("DELETE FROM audit_log WHERE id=?", (target_id,))
        conn.commit()
    finally:
        conn.close()


def _tamper_swap_rows(db_path, id_a, id_b):
    """(d) Zwei Einträge vertauscht (alle Spalten außer id)."""
    conn = sqlite3.connect(str(db_path))
    try:
        _drop_append_only_triggers(conn)
        cur = conn.execute("SELECT * FROM audit_log WHERE id=?", (id_a,))
        cols = [d[0] for d in cur.description]
        row_a = cur.fetchone()
        cur = conn.execute("SELECT * FROM audit_log WHERE id=?", (id_b,))
        row_b = cur.fetchone()
        assert row_a and row_b, "Swap-Ziele fehlen"
        swap_cols = [c for c in cols if c != "id"]
        va = {c: v for c, v in zip(cols, row_a)}
        vb = {c: v for c, v in zip(cols, row_b)}
        assignments = ", ".join(f"{c}=?" for c in swap_cols)
        conn.execute(
            f"UPDATE audit_log SET {assignments} WHERE id=?",
            [vb[c] for c in swap_cols] + [id_a],
        )
        conn.execute(
            f"UPDATE audit_log SET {assignments} WHERE id=?",
            [va[c] for c in swap_cols] + [id_b],
        )
        conn.commit()
    finally:
        conn.close()


def _checkpoint_wal(db_path):
    """WAL der Quelle leeren, damit die .db-Kopie vollständig ist."""
    conn = sqlite3.connect(str(db_path))
    try:
        conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
    finally:
        conn.close()


@pytest.mark.parametrize("tamper", [
    "payload_bit",     # (a) 1 Bit im Payload
    "hash_field",      # (b) Hash-Feld manipuliert
    "delete_middle",   # (c) Eintrag in der Mitte gelöscht
    "swap_rows",       # (d) zwei Einträge vertauscht
])
def test_s2_tamper_detection_matrix(tmp_path, tamper):
    """KOPIE der Kette manipulieren: Der Verifizierer (verify_integrity)
    erkennt ALLE 4 Manipulationsarten sofort — valid=False, mit
    corrupted_id + reason (nachvollziehbar), keine stillen Teilverifikate."""
    src = tmp_path / "chain.db"
    log = _make_log(tmp_path, "chain.db")
    _write_mixed_events(log, 10)
    assert log.verify_integrity()["valid"] is True  # Quelle unversehrt

    # Manipulation NUR auf einer Kopie (tmp_path) — Quelle bleibt read-only.
    _checkpoint_wal(src)
    copy = tmp_path / f"tampered_{tamper}.db"
    shutil.copy2(str(src), str(copy))
    assert sorted(int(r["id"]) for r in _read_rows(copy)) == list(range(1, 11))

    mid = 5  # mittlerer Block (kein Randfall)
    if tamper == "payload_bit":
        _tamper_payload_bit(copy, mid)
    elif tamper == "hash_field":
        _tamper_hash_field(copy, mid)
    elif tamper == "delete_middle":
        _tamper_delete_middle(copy, mid)
    elif tamper == "swap_rows":
        _tamper_swap_rows(copy, mid, mid + 2)

    verifier = al.ChainedAuditLog(db_path=str(copy), start_anchor=False)
    status = verifier.verify_integrity()
    assert isinstance(status, dict)
    # Sofortige, vollständige Ablehnung — kein stilles Teilverifikat:
    assert status.get("valid") is False, (
        f"Tamper {tamper}: Kette wurde als gueltig quittiert "
        f"(status={status!r}) — Manipulation unentdeckt (GoBD-Verstoss)"
    )
    # Nachvollziehbarkeit: korrupter Block + Grund werden genannt
    assert status.get("corrupted_id") is not None
    assert str(status.get("reason") or "").strip()

    # Die QUELLE ist von der Manipulation unberührt geblieben (Isolation)
    assert log.verify_integrity()["valid"] is True
    assert len(_read_rows(src)) == 10


def test_s2_append_only_trigger_blocks_naive_tampering(tmp_path):
    """Erste Verteidigungslinie: Die Append-only-Trigger verweigern naive
    UPDATE/DELETE-Manipulation OHNE Trigger-Entfernung mit einem
    Datenbankfehler (kein stilles Durchschreiben)."""
    db = tmp_path / "guard.db"
    log = _make_log(tmp_path, "guard.db")
    _write_mixed_events(log, 3)

    conn = sqlite3.connect(str(db))
    try:
        with pytest.raises(sqlite3.DatabaseError):
            conn.execute("UPDATE audit_log SET agent_id='attacker' WHERE id=1")
            conn.commit()
        conn.rollback()
        with pytest.raises(sqlite3.DatabaseError):
            conn.execute("DELETE FROM audit_log WHERE id=2")
            conn.commit()
    finally:
        conn.close()

    rows = _read_rows(db)
    assert len(rows) == 3
    assert rows[0]["agent_id"] == "agent-0"  # kein Manipulations-Rest
    assert log.verify_integrity()["valid"] is True


# ---------------------------------------------------------------------------
# SZENARIO 3 — FAIL-CLOSED-ZWANG (Read-Only / Disk-Full / Key-Epochen)
# ---------------------------------------------------------------------------

def test_s3_a_missing_hmac_key_refuses_every_write(tmp_path, monkeypatch):
    """Ohne HMAC-Key (Epochen leer) wird KEIN zustandsändernder Block
    geschrieben: record_event/sign_block werfen fail-closed RuntimeError,
    und es bleibt kein unprotokollierter Zustand zurück."""
    db = tmp_path / "nokey.db"
    log = al.ChainedAuditLog(db_path=str(db), start_anchor=False)

    with monkeypatch.context() as mp:
        mp.delenv("ARCHON_AUDIT_HMAC_KEY", raising=False)
        mp.delenv("ARCHON_AUDIT_HMAC_EPOCHS", raising=False)
        mp.delenv("ARCHON_AUDIT_HMAC_EPOCH_FROM", raising=False)
        mp.delenv("ARCHON_AUDIT_ANCHOR_KEY", raising=False)
        mp.delenv("ARCHON_AUDIT_ANCHOR_EPOCHS", raising=False)
        assert al._hmac_key() == b""
        assert al._hmac_epochs() == []

        with pytest.raises(RuntimeError, match="HMAC"):
            log.record_event(
                category="system", action="write_denied",
                agent_id="agent-07", payload={"i": 1},
            )
        with pytest.raises(RuntimeError):
            al.sign_block("raw-block", block_id=1)
        with pytest.raises(RuntimeError):
            al._chain_hash("raw-block", block_id=1)

        # allow_legacy=True ist der dokumentierte, explizite Lese-/Legacy-Pfad
        # (ohne Key -> nacktes SHA-256, NUR über diesen Parameter erreichbar)
        legacy = al.sign_block("raw-block", block_id=1, allow_legacy=True)
        assert legacy == hashlib.sha256(b"raw-block").hexdigest()

    # Mit Key (conftest-Default) signiert allow_legacy trotzdem HMAC:
    # der Legacy-Pfad kann neue Blöcke NICHT ungesalzen schreiben.
    signed = al.sign_block("raw-block", block_id=1, allow_legacy=True)
    assert signed.startswith(al.HMAC_PREFIX)

    # Kein unprotokollierter Zustandswechsel in der DB
    assert _read_rows(db) == []


def test_s3_b_verify_hash_fail_closed_without_key(monkeypatch):
    """_verify_hash: ein HMAC-signierter Block ist ohne passenden Key NICHT
    verifizierbar (False) — kein Fallback auf ungesalzenes SHA-256.
    Gelesene Legacy-Blöcke (nacktes SHA-256) bleiben verifizierbar."""
    raw = "genesishash|2026-11-30T00:00:00Z|system|probe|agent-07|default|{}"
    key = _env_hmac_key()
    good = al.HMAC_PREFIX + hmac_lib.new(
        key, raw.encode("utf-8"), hashlib.sha256
    ).hexdigest()
    # Mit Key: korrekte Signatur bestanden, manipulierte abgelehnt
    assert al._verify_hash(raw, good, block_id=1) is True
    digest = good[len(al.HMAC_PREFIX):]
    flipped = al.HMAC_PREFIX + (
        "0" if digest[0] != "0" else "1"
    ) + digest[1:]
    assert al._verify_hash(raw, flipped, block_id=1) is False

    with monkeypatch.context() as mp:
        mp.delenv("ARCHON_AUDIT_HMAC_KEY", raising=False)
        mp.delenv("ARCHON_AUDIT_HMAC_EPOCHS", raising=False)
        # HMAC-Block ohne Key: fail-closed, kein stilles valid
        assert al._verify_hash(raw, good, block_id=1) is False
        assert al._verify_hash(raw, flipped, block_id=1) is False
        # Legacy-Lese-Pfad (nacktes SHA-256) bleibt dokumentiert verifizierbar
        plain = hashlib.sha256(raw.encode("utf-8")).hexdigest()
        assert al._verify_hash(raw, plain, block_id=1) is True


def test_s3_c_readonly_audit_db_refuses_state_change(tmp_path):
    """Audit-DB-Datei read-only (os.chmod): jede zustandsändernde Aktion
    (record_event) wird sofort mit Exception verweigert; es entsteht kein
    unprotokollierter Buchungssatz. Die Kette bleibt danach unverändert."""
    db = tmp_path / "ro.db"
    log = al.ChainedAuditLog(db_path=str(db), start_anchor=False)
    log.record_event(
        category="system", action="baseline",
        agent_id="agent-07", payload={"i": 0},
    )
    assert len(_read_rows(db)) == 1

    os.chmod(str(db), stat.S_IREAD)  # 0o400: read-only
    try:
        with pytest.raises((sqlite3.OperationalError, PermissionError, OSError)):
            log.record_event(
                category="system", action="must_not_persist",
                agent_id="agent-07", payload={"i": 1},
            )
    finally:
        os.chmod(str(db), 0o666)

    # Kein zweiter Block — der Zustandswechsel wurde vollständig verweigert
    rows = _read_rows(db)
    assert len(rows) == 1
    assert rows[0]["action"] == "baseline"
    status = log.verify_integrity()
    assert status["valid"] is True
    assert status["total_records"] == 1


def test_s3_d_disk_full_refuses_write_and_keeps_chain_consistent(
    tmp_path, monkeypatch
):
    """Disk-Full-Simulation (OSError: No space left on device auf
    sqlite3.connect): record_event wirft sofort; die bestehende Kette bleibt
    danach kryptografisch intakt — kein halb geschriebener Block."""
    db = tmp_path / "full.db"
    log = al.ChainedAuditLog(db_path=str(db), start_anchor=False)
    _write_mixed_events(log, 3)
    assert log.verify_integrity()["valid"] is True

    def _no_space(*args, **kwargs):
        raise OSError(28, "No space left on device")

    with monkeypatch.context() as mp:
        mp.setattr(al.sqlite3, "connect", _no_space)
        # Zustandsändernde Aktion: sofortige, nachvollziehbare Verweigerung
        with pytest.raises(OSError, match="No space"):
            log.record_event(
                category="system", action="disk_full_attempt",
                agent_id="agent-07", payload={"i": 99},
            )
        # Auch der Prüfpfad fail-closed statt stiller Teilverifikation
        with pytest.raises(OSError, match="No space"):
            log.verify_integrity()

    # Nach dem Fehler: Kette unverändert und vollständig verifizierbar
    rows = _read_rows(db)
    assert len(rows) == 3
    status = log.verify_integrity()
    assert status["valid"] is True
    assert status["total_records"] == 3


def test_s3_e_dispatch_audit_enforced_active_by_default():
    """_dispatch_audit_enforced(): unter dem deterministischen conftest-Key
    liefert die erzwungene Probe (echter llm_dispatch-Block + Verify)
    True — HMAC aktiv, Probe-Hash signiert."""
    status = al._dispatch_audit_integrity()
    assert status["valid"] is True
    assert status["hmac_active"] is True
    assert str(status.get("probe_hash") or "").startswith(al.HMAC_PREFIX)
    assert al._dispatch_audit_enforced() is True


def test_s3_f_dispatch_audit_fail_closed_without_key(monkeypatch):
    """_dispatch_audit_enforced(): ohne Key bricht die Probe fail-closed ab
    (valid=False, Grund dokumentiert) — der Zwang wird nicht umgangen."""
    with monkeypatch.context() as mp:
        mp.delenv("ARCHON_AUDIT_HMAC_KEY", raising=False)
        mp.delenv("ARCHON_AUDIT_HMAC_EPOCHS", raising=False)
        mp.delenv("ARCHON_AUDIT_HMAC_EPOCH_FROM", raising=False)
        mp.delenv("ARCHON_AUDIT_ANCHOR_KEY", raising=False)
        mp.delenv("ARCHON_AUDIT_ANCHOR_EPOCHS", raising=False)

        status = al._dispatch_audit_integrity()
        assert status["valid"] is False
        assert status["hmac_active"] is False
        assert str(status.get("reason") or "").strip()
        assert al._dispatch_audit_enforced() is False