# -*- coding: utf-8 -*-
"""Welle F1d / Domäne 05 — Cache-Hit-Gate ohne signierten llm_dispatch-Proof.

Rot gegen den aktuellen Stand: ``_validate_cache_hit_gate`` blockiert zwar,
laesst aber ``ZeroEgressBlockedError.audit_event`` leer und schreibt keinen
signierten ``llm_dispatch``-Block. Die Beweiskette ist damit unvollstaendig.
Alle Pfade liegen unter tmp_path; keine Produktions-DB wird beschrieben.
"""
from __future__ import annotations

import sys
from pathlib import Path
from typing import Any, Dict

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


def _isolated_audit(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    """Deterministischer, nicht-produktiver Krypto-Kontext + frische Kette."""
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("ARCHON_AUDIT_HMAC_KEY", "f1d-test-" + "a" * 56)
    monkeypatch.setenv("ARCHON_AUDIT_STRICT", "1")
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

    import backend.audit_log as al
    import backend.llm_egress_guard as eg

    log = al.ChainedAuditLog(db_path=str(tmp_path / "audit.db"), start_anchor=False)
    monkeypatch.setattr(al, "chained_audit_log", log)
    monkeypatch.setattr(eg, "chained_audit_log", log)
    monkeypatch.setattr(
        eg,
        "_proof_prompt_versions",
        lambda *_a, **_kw: eg.PromptProvenance("v-f1d", "stable", True, None),
    )
    return log


def _dispatch_entries(log) -> list:
    return log.list_events(category="llm_dispatch", limit=10).get("entries", [])


def test_f1d_compliance_block_on_cache_hit_carries_signed_proof(monkeypatch, tmp_path) -> None:
    """Compliance-Block im Cache-Hit-Pfad muss signierten Proof + Kette haben."""
    import archon.core.dispatch_budget_cache as dbc
    import backend.compliance_engine as ce
    from backend.llm_egress_guard import ZeroEgressBlockedError

    log = _isolated_audit(monkeypatch, tmp_path)
    monkeypatch.setattr(
        ce.compliance_engine,
        "check_activation_allowed",
        lambda *_a, **_kw: {
            "allowed": False,
            "error_code": "NON_COMPLIANT_BLOCKED",
            "reason": "F1d: NON_COMPLIANT",
        },
    )

    with pytest.raises(ZeroEgressBlockedError) as excinfo:
        dbc._validate_cache_hit_gate(
            "f1d_non_compliant", "omniroute", "deepseek/deepseek-chat",
            "Cache-Treffer darf nicht durchgehen",
            system_prompt="system",
        )

    assert excinfo.value.error_code == "NON_COMPLIANT_BLOCKED"
    proof: Dict[str, Any] = excinfo.value.audit_event
    assert proof, "Cache-Hit-Block ohne audit_event — Kette unvollstaendig"
    assert proof.get("chain_complete") is not False, proof

    entries = _dispatch_entries(log)
    assert len(entries) == 1, entries
    payload = entries[0].get("payload_parsed") or {}
    assert "blocked" in str(entries[0].get("action") or ""), entries[0]
    assert payload.get("error_code") == "NON_COMPLIANT_BLOCKED", payload
    assert payload.get("gate") == "cache_hit", payload
    assert payload.get("chain_complete") is True, payload
    for field in ("provider", "model", "target_endpoint", "target_host", "egress_zone"):
        assert str(payload.get(field) or "").strip(), (field, payload)
    assert log.verify_integrity().get("valid") is True


def test_f1d_gate_unavailable_on_cache_hit_carries_signed_proof(monkeypatch, tmp_path) -> None:
    """Gate-Ausfall darf nicht als stiller Block ohne Beweis enden."""
    import archon.core.dispatch_budget_cache as dbc
    import backend.compliance_engine as ce
    from backend.llm_egress_guard import ZeroEgressBlockedError

    log = _isolated_audit(monkeypatch, tmp_path)

    def _offline(*_a, **_kw):
        raise RuntimeError("compliance_gate_offline")

    monkeypatch.setattr(ce.compliance_engine, "check_activation_allowed", _offline)

    with pytest.raises(ZeroEgressBlockedError) as excinfo:
        dbc._validate_cache_hit_gate("f1d_offline", "omniroute", "model-x", "prompt")

    assert excinfo.value.error_code == "COMPLIANCE_GATE_UNAVAILABLE"
    assert excinfo.value.audit_event, "Gate-Ausfall ohne signierten Proof"
    entries = _dispatch_entries(log)
    assert len(entries) == 1, entries
    payload = entries[0].get("payload_parsed") or {}
    assert payload.get("error_code") == "COMPLIANCE_GATE_UNAVAILABLE", payload
    assert payload.get("chain_complete") is True, payload


def test_f1d_zero_egress_denial_on_cache_hit_carries_signed_proof(monkeypatch, tmp_path) -> None:
    """Auch ein `allowed=False` des Egress-Gates ohne eigene Exception muss signieren."""
    import archon.core.dispatch_budget_cache as dbc
    import backend.compliance_engine as ce
    import backend.llm_egress_guard as eg
    from backend.llm_egress_guard import ZeroEgressBlockedError

    log = _isolated_audit(monkeypatch, tmp_path)
    monkeypatch.setattr(
        ce.compliance_engine,
        "check_activation_allowed",
        lambda *_a, **_kw: {"allowed": True},
    )
    monkeypatch.setattr(
        eg,
        "evaluate_and_gate_llm_dispatch",
        lambda **_kw: {"allowed": False, "reason": "zero egress deny"},
    )

    with pytest.raises(ZeroEgressBlockedError) as excinfo:
        dbc._validate_cache_hit_gate("f1d_zero", "omniroute", "model-x", "prompt")

    assert excinfo.value.error_code == "LLM_DISPATCH_GATE_BLOCKED"
    assert excinfo.value.audit_event, "Zero-Egress-Block ohne signierten Proof"
    entries = _dispatch_entries(log)
    assert len(entries) == 1, entries
    payload = entries[0].get("payload_parsed") or {}
    assert payload.get("error_code") == "LLM_DISPATCH_GATE_BLOCKED", payload
    assert payload.get("chain_complete") is True, payload


def test_f1d_proof_write_failure_marks_chain_incomplete_no_silent_pass(monkeypatch, tmp_path, caplog) -> None:
    """Proof-Schreibfehler: hart blockieren und Kette explizit unvollstaendig markieren."""
    import archon.core.dispatch_budget_cache as dbc
    import backend.compliance_engine as ce
    from backend.llm_egress_guard import ZeroEgressBlockedError

    log = _isolated_audit(monkeypatch, tmp_path)
    monkeypatch.setattr(
        ce.compliance_engine,
        "check_activation_allowed",
        lambda *_a, **_kw: {
            "allowed": False,
            "error_code": "NON_COMPLIANT_BLOCKED",
            "reason": "F1d: NON_COMPLIANT",
        },
    )

    def _sink_down(**_kwargs):
        raise RuntimeError("audit_sink_down")

    monkeypatch.setattr(log, "record_llm_dispatch", _sink_down)

    with pytest.raises(ZeroEgressBlockedError) as excinfo:
        dbc._validate_cache_hit_gate("f1d_sink_down", "omniroute", "model-x", "prompt")

    proof: Dict[str, Any] = excinfo.value.audit_event
    assert proof.get("chain_complete") is False, proof
    assert proof.get("error_code") == "AUDIT_PROOF_WRITE_FAILED", proof
    # Der Egress-Guard wrappt den Sink-Fehler als `audit_write_failed`; der
    # Originalgrund muss mindestens sichtbar im Log stehen (kein stiller Fallback).
    assert "audit_write_failed" in str(proof.get("error") or ""), proof
    assert "audit_sink_down" in caplog.text, caplog.text
    assert _dispatch_entries(log) == [], "kein signierter Block — Kette bleibt unvollstaendig"


def test_f1d_allowed_cache_hit_stays_allowed_without_extra_proof(monkeypatch, tmp_path) -> None:
    """Positivkontrolle: ein erlaubter Cache-Hit bleibt unveraendert zulaessig."""
    import archon.core.dispatch_budget_cache as dbc
    import backend.compliance_engine as ce
    import backend.llm_egress_guard as eg

    log = _isolated_audit(monkeypatch, tmp_path)
    monkeypatch.setattr(
        ce.compliance_engine,
        "check_activation_allowed",
        lambda *_a, **_kw: {"allowed": True},
    )
    expected = {"allowed": True, "routed_to_local": False, "data_category": "general"}
    monkeypatch.setattr(eg, "evaluate_and_gate_llm_dispatch", lambda **_kw: expected)

    result = dbc._validate_cache_hit_gate("f1d_allowed", "omniroute", "model-x", "prompt")

    assert result is expected
    assert _dispatch_entries(log) == [], "erlaubter Cache-Hit darf keinen Block-Proof erzeugen"
