"""Final HIGH: Fremdzeilen in audit_log duerfen die HMAC-Kette nicht vergiften.

Belegter Incident (2026-11-30): 13 OTel-Span-Zeilen lagen mit vertauschten
Spalten in audit_log (current_hash='OK', Spanname im prev_hash-Feld). Der
naechste echte Block uebernahm 'OK' als prev_hash -> Kettenbruch bei Block
2882 -> Startabbruch (fail-closed). Die Fremdzeilen selbst stammen nachweislich
NICHT aus dem Anwendungscode (nur eine Insert-Stelle, in sich konsistent),
sondern aus einer Datenoperation (Migration/Kopie). Genau deshalb muss der
Schreibpfad gegen sie immun sein.
"""

from __future__ import annotations

import sqlite3

from backend.audit_log import HMAC_PREFIX, ChainedAuditLog

FOREIGN_SPAN_ID = "937939c56bdf976bff29c895fb71c286"


def _chain(tmp_path, monkeypatch) -> ChainedAuditLog:
    monkeypatch.setenv("ARCHON_AUDIT_HMAC_KEY", "unit-test-key-foreign-row")
    return ChainedAuditLog(db_path=str(tmp_path / "agentic_memory.db"), start_anchor=False)


def _insert_foreign_span_row(chain: ChainedAuditLog) -> int:
    """Schreibt eine Span-Zeile wie im Incident direkt in die Kette."""
    con = sqlite3.connect(chain.db_path)
    try:
        cur = con.cursor()
        next_id = int(
            cur.execute("SELECT COALESCE(MAX(id), 0) + 1 FROM audit_log").fetchone()[0]
        )
        cur.execute(
            "INSERT INTO audit_log (id, timestamp, category, action, event_type, agent_id,"
            " current_hash, prev_hash, payload_json) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                next_id,
                "2026-11-30T14:06:51.544859Z",
                "",
                "root",
                "",
                FOREIGN_SPAN_ID,
                "OK",
                "http.get./livez",
                '{"http.route": "/livez", "archon.root": true}',
            ),
        )
        con.commit()
        return next_id
    finally:
        con.close()


def test_foreign_row_does_not_poison_prev_hash_of_next_block(tmp_path, monkeypatch):
    chain = _chain(tmp_path, monkeypatch)
    first = chain.record_event(
        category="system", action="boot", agent_id="system", payload={"n": 1}
    )
    foreign_id = _insert_foreign_span_row(chain)
    second = chain.record_event(
        category="system", action="after_foreign", agent_id="system", payload={"n": 2}
    )

    con = sqlite3.connect(chain.db_path)
    con.row_factory = sqlite3.Row
    try:
        row = dict(
            con.execute(
                "SELECT * FROM audit_log WHERE id = ?", (second["event_id"],)
            ).fetchone()
        )
    finally:
        con.close()

    assert row["prev_hash"] == first["current_hash"], (
        f"Fremdzeile #{foreign_id} hat den prev_hash vergiftet "
        f"(prev_hash={row['prev_hash']!r}, erwartet={first['current_hash']!r})"
    )
    assert str(row["prev_hash"]).startswith(HMAC_PREFIX)


def test_chain_verifies_again_after_foreign_row_is_removed(tmp_path, monkeypatch):
    """Die Kette bleibt linear: nach Entfernen der Fremdzeile ist sie wieder gueltig."""
    chain = _chain(tmp_path, monkeypatch)
    chain.record_event(category="system", action="boot", agent_id="system", payload={"n": 1})
    foreign_id = _insert_foreign_span_row(chain)
    chain.record_event(
        category="system", action="after_foreign", agent_id="system", payload={"n": 2}
    )

    con = sqlite3.connect(chain.db_path)
    try:
        cur = con.cursor()
        # Reparaturweg wie in Produktion: Trigger kurz aus, Zeile weg, Trigger
        # exakt wiederherstellen — sonst greift zu Recht das Trigger-Gate.
        trigger_sql = [
            row[0]
            for row in cur.execute(
                "SELECT sql FROM sqlite_master WHERE type='trigger' AND tbl_name='audit_log'"
                " AND name='audit_log_no_delete'"
            ).fetchall()
        ]
        cur.execute("DROP TRIGGER IF EXISTS audit_log_no_delete")
        cur.execute("DELETE FROM audit_log WHERE id = ?", (foreign_id,))
        for sql in trigger_sql:
            cur.execute(sql)
        con.commit()
    finally:
        con.close()

    result = chain.verify_integrity()
    assert result["valid"] is True, result
