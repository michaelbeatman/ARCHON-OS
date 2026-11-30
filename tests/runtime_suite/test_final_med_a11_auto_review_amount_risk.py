"""Final MED A11 (14-05): das Risiko wird serverseitig aus dem Betrag abgeleitet;
der Client-Wert ist nur eine Untergrenze.

Vorher bevorzugte ``_risk_of`` den Client-Wert: ``amount=100000, risk="low"``
ergab ``evidence_required=False`` und ein ``prepared``-Gate ohne M68-Beleg.
"""

from __future__ import annotations

import backend.auto_review as auto_review


def _review(monkeypatch, **kwargs):
    # Ohne verfuegbaren M68-Beleg bleibt bei ``evidence_required=True`` der
    # Pre-Gate blockiert — genau der fail-closed Fall aus dem Befund.
    monkeypatch.setattr(auto_review, "collect_evidence_refs", lambda *a, **k: [])
    return auto_review.run_auto_review(auto_review.AutoReviewRequest(**kwargs))


def test_high_amount_forces_evidence_required_even_with_client_low_risk(monkeypatch):
    res = _review(monkeypatch, request_id="r1", domain="finance", amount=100000.0, risk="low")
    assert res.evidence_required is True
    assert res.gate_status == "blocked"
    assert res.ready_for_human_gate is False


def test_low_amount_with_low_client_risk_stays_low(monkeypatch):
    res = _review(monkeypatch, request_id="r2", domain="finance", amount=10.0, risk="low")
    assert res.evidence_required is False
    assert res.gate_status == "prepared"


def test_client_high_risk_is_kept_as_lower_bound(monkeypatch):
    res = _review(monkeypatch, request_id="r3", domain="finance", amount=10.0, risk="high")
    assert res.evidence_required is True
    assert res.gate_status == "blocked"
