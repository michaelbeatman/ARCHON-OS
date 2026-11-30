"""Final MED C18 (14-03): die Eskalationsfrist (``expires_at``) haengt an der
Domain und kommt per Policy-SSOT — nicht pauschal aus der Finance-Policy.

Vorher las ``evaluate_and_enqueue`` immer ``finance_timeout_hours`` (24 h), auch
fuer ``domain="system"`` (Seed 6 h) und ``domain="email"`` (Seed 12 h).
"""

from __future__ import annotations

import datetime

from backend.approval_policy_engine import ApprovalPolicyEngine


def _hours_until(expires_at: str) -> float:
    dt = datetime.datetime.fromisoformat(expires_at)
    now = datetime.datetime.now(datetime.timezone.utc)
    return (dt - now).total_seconds() / 3600.0


def _enqueue(tmp_path, domain: str, amount: float = 0.0) -> dict:
    eng = ApprovalPolicyEngine(db_path=str(tmp_path / "appr.db"))
    return eng.evaluate_and_enqueue(
        domain=domain, title="Antrag", amount=amount, requester_id="alice"
    )


def test_system_domain_uses_six_hour_policy(tmp_path):
    res = _enqueue(tmp_path, "system")
    assert 5.5 <= _hours_until(res["expires_at"]) <= 6.5


def test_email_domain_uses_twelve_hour_policy(tmp_path):
    res = _enqueue(tmp_path, "email")
    assert 11.5 <= _hours_until(res["expires_at"]) <= 12.5


def test_finance_domain_keeps_twentyfour_hour_policy(tmp_path):
    res = _enqueue(tmp_path, "finance", amount=1000.0)
    assert 23.5 <= _hours_until(res["expires_at"]) <= 24.5


def test_unknown_domain_falls_back_fail_safe(tmp_path):
    res = _enqueue(tmp_path, "irgendeine-fremd-domain")
    assert 23.5 <= _hours_until(res["expires_at"]) <= 24.5
