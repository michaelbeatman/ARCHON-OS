# -*- coding: utf-8 -*-
"""Welle F1b / Domäne 05 — vier Negativtests vor dem Patch.

Alle Pfade liegen unter tmp_path; es werden keine Produktions-DBs beschrieben.
Jeder Test ist gegen den aktuellen HEAD rot und muss nach dem Patch grün werden.
"""
from __future__ import annotations

import asyncio
import datetime
import hashlib
import hmac
import os
import sqlite3
import sys
from pathlib import Path
from typing import Any, Dict

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


def _isolated_env(monkeypatch: pytest.MonkeyPatch) -> str:
    """Deterministischer, nicht-produktiver Krypto-Kontext."""
    key = "f1b-test-" + "a" * 56
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("ARCHON_AUDIT_HMAC_KEY", key)
    for name in (
        "ARCHON_AUDIT_HMAC_EPOCHS",
        "ARCHON_AUDIT_ANCHOR_KEY",
        "ARCHON_AUDIT_ANCHOR_EPOCHS",
        "ARCHON_AUDIT_ANCHOR_PATH",
        "ARCHON_ALLOW_INSECURE_AUDIT_DEV",
        "ARCHON_EVENT_LEDGER_ANCHOR_PATH",
        "ARCHON_EVENT_LEDGER_ANCHOR_WORM",
    ):
        monkeypatch.delenv(name, raising=False)
    return key


def test_b2_empty_audit_db_in_production_is_invalid(monkeypatch, tmp_path: Path) -> None:
    """BLOCKER B2: leere Tabelle darf nicht vor den Produktions-Gates valid=True liefern."""
    import backend.audit_log as al

    _isolated_env(monkeypatch)
    monkeypatch.setenv("ENVIRONMENT", "production")

    log = al.ChainedAuditLog(db_path=str(tmp_path / "empty.db"), start_anchor=False)
    result = log.verify_integrity()

    assert result.get("valid") is False, result
    assert "empty_audit_log" in str(result.get("reason") or ""), result


def test_med_anchor_must_match_chain_head(monkeypatch, tmp_path: Path) -> None:
    """MED: der letzte Anker muss dem Ketten-Head gleichen; ein nicht
    verankerter Tail (Block 2 neben Anker auf Block 1) darf nicht grün sein."""
    import backend.audit_log as al

    _isolated_env(monkeypatch)
    db_path = tmp_path / "chain.db"
    log = al.ChainedAuditLog(db_path=str(db_path), start_anchor=False)
    log.record_event(category="auth", action="f1b_block_1", agent_id="f1b", payload={"n": 1})
    log.record_event(category="auth", action="f1b_block_2", agent_id="f1b", payload={"n": 2})

    anchor_path = tmp_path / "audit_anchor.log"
    monkeypatch.setenv("ARCHON_AUDIT_ANCHOR_PATH", str(anchor_path))
    conn = sqlite3.connect(str(db_path))
    head_of_block_1 = str(
        conn.execute("SELECT current_hash FROM audit_log WHERE id=1").fetchone()[0]
    )
    conn.close()

    key, epoch_from = al._anchor_signing_key(1)
    ts = datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z")
    sig = hmac.new(key, f"{ts}|1|{head_of_block_1}".encode("utf-8"), hashlib.sha256).hexdigest()
    anchor_path.write_text(f"{ts}\t1\t{head_of_block_1}\t{sig}\t{epoch_from}\n", encoding="utf-8")

    # Ein Anker auf Block 1 bei zwei Blöcken war vor dem Patch zulaessig
    # (nur bid <= max_id geprueft) — der unverankerte Tail blieb unsichtbar.
    result = log.verify_integrity()
    assert result.get("valid") is False, result
    assert "head" in str(result.get("reason") or "").lower(), result


def test_event_ledger_has_real_producer_and_startup_consumer(monkeypatch, tmp_path: Path) -> None:
    """HIGH: jeder Audit-Schreibvorgang erzeugt einen echten Ledger-Begin/Commit
    plus Merkle-Anker; der Startup-Chain-Check konsumiert das Ledger."""
    import backend.audit_log as al
    import backend.event_ledger as el

    _isolated_env(monkeypatch)
    anchor = tmp_path / "ledger_anchor.log"
    monkeypatch.setenv("ARCHON_EVENT_LEDGER_ANCHOR_PATH", str(anchor))
    cache = getattr(el, "_LEDGER_CACHE", None)
    if cache is not None:
        cache.clear()
    monkeypatch.setattr(el, "default_ledger_path", lambda: str(tmp_path / "event_ledger.db"))

    log = al.ChainedAuditLog(db_path=str(tmp_path / "audit.db"), start_anchor=False)
    log.record_event(
        category="auth", action="f1b_ledger_producer", agent_id="f1b", payload={"probe": 1}
    )

    ledger_path = tmp_path / "event_ledger.db"
    assert ledger_path.is_file(), "record_event() hat keinen Event-Ledger-Produzenten"

    ledger = el.EventLedger(db_path=str(ledger_path))
    conn = sqlite3.connect(str(ledger_path))
    phases = list(conn.execute("SELECT phase, status FROM ledger_events ORDER BY id ASC"))
    conn.close()
    assert ("begin", "pending") in phases, phases
    assert ("commit", "committed") in phases, phases

    verified = ledger.verify_ledger(require_anchor=True)
    assert verified.get("valid") is True, verified

    import archon.services.startup_security as ss

    results = ss._verify_all_audit_chains()
    assert any("Event-Ledger" in label for label in results), list(results)
    event_label = next(label for label in results if "Event-Ledger" in label)
    assert results[event_label].get("valid") is True, results[event_label]

    # Konsument muss auch rot werden: signierten Ledger-Block verfaelschen.
    conn = sqlite3.connect(str(ledger_path))
    conn.execute("DROP TRIGGER ledger_events_no_update")
    conn.execute("UPDATE ledger_events SET actor='tampered' WHERE id=1")
    conn.execute(
        "CREATE TRIGGER ledger_events_no_update BEFORE UPDATE ON ledger_events "
        "BEGIN SELECT RAISE(ABORT, 'ledger_events is append-only'); END"
    )
    conn.commit()
    conn.close()
    tampered = ss._verify_all_audit_chains()
    assert tampered[event_label].get("valid") is False, tampered[event_label]


def test_eu_ai_act_block_leaves_signed_llm_dispatch_proof(monkeypatch, tmp_path: Path) -> None:
    """HIGH: ein Compliance-Block im zentralen Dispatcher hinterlässt genau
    einen verifizierbaren llm_dispatch-Block mit error_code und Ziel-Endpunkt."""
    import backend.audit_log as al
    import backend.compliance_engine as ce
    import backend.llm_egress_guard as eg
    import core_dispatcher as cd

    _isolated_env(monkeypatch)
    log = al.ChainedAuditLog(db_path=str(tmp_path / "audit.db"), start_anchor=False)
    monkeypatch.setattr(al, "chained_audit_log", log)
    monkeypatch.setattr(
        eg,
        "_proof_prompt_versions",
        lambda *_a, **_kw: eg.PromptProvenance("v-f1b", "stable", True, None),
    )
    monkeypatch.setattr(
        ce.compliance_engine,
        "check_activation_allowed",
        lambda *_a, **_kw: {
            "allowed": False,
            "error_code": "NON_COMPLIANT_BLOCKED",
            "reason": "F1b: NON_COMPLIANT",
        },
    )

    # Der innere Impl-Pfad ist der Chokepoint, an dem der EU-AI-Act-Gate
    # sitzt; der äußere Wrapper würde vorher am Task-Budget-Gate abbrechen.
    result: Dict[str, Any] = asyncio.run(
        cd._dispatch_to_omniroute_or_container_impl(
            agent_id="f1b_non_compliant",
            agent_name="F1b Non Compliant",
            prompt="Dispatch darf nicht stattfinden",
            task_id="t-f1b-proof",
        )
    )
    assert result.get("status") == "blocked", result
    assert result.get("error_code") == "NON_COMPLIANT_BLOCKED", result

    entries = log.list_events(category="llm_dispatch", limit=10).get("entries", [])
    assert len(entries) == 1, entries
    proof = entries[0]
    assert "blocked" in str(proof.get("action") or ""), proof
    payload = proof.get("payload_parsed") or {}
    assert payload.get("error_code") == "NON_COMPLIANT_BLOCKED", payload
    for field in ("provider", "model", "target_endpoint", "target_host", "egress_zone"):
        assert str(payload.get(field) or "").strip(), (field, payload)

    integrity = log.verify_integrity()
    assert integrity.get("valid") is True, integrity
