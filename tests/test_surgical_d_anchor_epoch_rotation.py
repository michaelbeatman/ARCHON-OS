# -*- coding: utf-8 -*-
"""Chirurgischer Test-Nachschlag D: Anker-/HMAC-Epochen-Rotation auf tmp_path.

Echte Kette (``ChainedAuditLog``) mit echter Epochenlogik aus
``backend/audit_log.py``: zwei HMAC-/Anker-Epochen, Blöcke und externe Anker
vor und nach der Grenze, lückenlose Verifikation über die Grenze hinweg
inklusive Negativprobe (manipulierter Alt-Anker). Kein produktives GoBD-Archiv,
keine echte HMAC-Kette, kein Container.
"""
from __future__ import annotations

import hmac
import hashlib
import json

import pytest

KEY_V1 = "surgical-anchor-hmac-v1-key-0123456789"
KEY_V2 = "surgical-anchor-hmac-v2-key-9876543210"
ANCHOR_V1 = "surgical-anchor-sig-v1-key-0123456789"
ANCHOR_V2 = "surgical-anchor-sig-v2-key-9876543210"
BOUNDARY = 3


@pytest.fixture
def audit_env(tmp_path, monkeypatch):
    # Singleton vor dem ENV-Patch importieren und seinen Hintergrund-Anker
    # neutralisieren (sonst schreibt der globale Logger in unsere Datei).
    import backend.audit_log as al

    monkeypatch.setattr(al.chained_audit_log, "_write_anchor", lambda *_a, **_k: None)
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("ARCHON_AUDIT_HMAC_KEY", KEY_V1)
    monkeypatch.delenv("ARCHON_AUDIT_HMAC_EPOCHS", raising=False)
    monkeypatch.delenv("ARCHON_AUDIT_HMAC_EPOCH_FROM", raising=False)
    monkeypatch.setenv("ARCHON_AUDIT_ANCHOR_KEY", ANCHOR_V1)
    monkeypatch.delenv("ARCHON_AUDIT_ANCHOR_EPOCHS", raising=False)
    monkeypatch.setenv("ARCHON_AUDIT_ANCHOR_EPOCH_FROM", "1")
    monkeypatch.setenv("ARCHON_AUDIT_ANCHOR_PATH", str(tmp_path / "anchor.log"))
    db = str(tmp_path / "chain.db")
    monkeypatch.setattr(al, "DB_PATH", db)
    return tmp_path, al, db


def _anchor_lines(path):
    with open(path, encoding="utf-8") as fh:
        return [ln.split("\t") for ln in fh.read().splitlines() if ln.strip()]


def test_anchor_and_epoch_rotation_verifies_across_boundary(audit_env, monkeypatch):
    tmp_path, al, db = audit_env
    anchor = str(tmp_path / "anchor.log")
    log = al.ChainedAuditLog(db_path=db, start_anchor=False)
    try:
        # --- Epoche 1: Blöcke 1+2 mit KEY_V1 / ANCHOR_V1 -----------------
        for n in (1, 2):
            log.record_event("sys", f"PRE-{n}", "agent_a", {"n": n})
        log._write_anchor(anchor)
        before = _anchor_lines(anchor)
        assert len(before) == 2
        assert all(len(parts) == 5 for parts in before)
        assert [int(p[4]) for p in before] == [1, 1]
        assert int(before[-1][1]) == 2

        # --- Rotation ab Block 3 ---------------------------------------
        monkeypatch.setenv(
            "ARCHON_AUDIT_HMAC_EPOCHS",
            json.dumps([{"key": KEY_V1, "from_block": 1}]),
        )
        monkeypatch.setenv("ARCHON_AUDIT_HMAC_KEY", KEY_V2)
        monkeypatch.setenv("ARCHON_AUDIT_HMAC_EPOCH_FROM", str(BOUNDARY))
        monkeypatch.setenv(
            "ARCHON_AUDIT_ANCHOR_EPOCHS",
            json.dumps([{"key": ANCHOR_V1, "from_block": 1}]),
        )
        monkeypatch.setenv("ARCHON_AUDIT_ANCHOR_KEY", ANCHOR_V2)
        monkeypatch.setenv("ARCHON_AUDIT_ANCHOR_EPOCH_FROM", str(BOUNDARY))

        # Epochen-Auflösung ist zeilenweise, nicht „letzter Key für alles“.
        assert al._key_for_block(2) == KEY_V1.encode("utf-8")
        assert al._key_for_block(3) == KEY_V2.encode("utf-8")
        assert al._anchor_signing_key(2)[1] == 1
        assert al._anchor_signing_key(3)[1] == BOUNDARY

        for n in (3, 4):
            log.record_event("sys", f"POST-{n}", "agent_a", {"n": n})
        log._write_anchor(anchor)
        after = _anchor_lines(anchor)
        assert len(after) == 4
        assert [int(p[1]) for p in after] == [1, 2, 3, 4]
        assert [int(p[4]) for p in after] == [1, 1, BOUNDARY, BOUNDARY]

        # Jede Ankerzeile ist mit dem Key IHRER Epoche signiert — auch die
        # alten Zeilen bleiben nach der Rotation verifizierbar.
        for ts, bid, block_hash, sig, epoch_marker in after:
            key = al._anchor_key_for_epoch(int(epoch_marker))
            assert key in (ANCHOR_V1.encode("utf-8"), ANCHOR_V2.encode("utf-8"))
            expected = hmac.new(
                key, f"{ts}|{int(bid)}|{block_hash}".encode("utf-8"), hashlib.sha256
            ).hexdigest()
            assert hmac.compare_digest(expected, sig), (bid, epoch_marker)

        # Vollständige Kettenverifikation über die Epochengrenze hinweg.
        result = log.verify_integrity()
        assert result["valid"] is True, result
        assert result["anchor_verified"] is True

        # Negativprobe: manipulierter Alt-Anker (Epoche 1) darf nicht mehr
        # als verifizierbar gelten — fail-closed, kein stilles Ignorieren.
        lines = open(anchor, encoding="utf-8").read().splitlines()
        parts = lines[0].split("\t")
        parts[2] = "0" * 64
        lines[0] = "\t".join(parts)
        with open(anchor, "w", encoding="utf-8") as fh:
            fh.write("\n".join(lines) + "\n")
        bad = log.verify_integrity()
        assert bad["valid"] is False
        assert bad.get("corrupted_id") == "audit_anchor"
    finally:
        log.stop_anchor_worker()
