"""P01 (Audit 14-02/14-03/14-04): Policy-as-Code YAML-Loader + Waehrungs-Guard.

Deckt ab:
- deterministischer SHA-256-Fingerprint ueber die echte config/approval_policy.yaml
- Fail-Closed bei korruptem YAML und bei verletzter Schwellen-Invariante
- normalize_amount_eur(): USD-Betraege rutschen nicht unter die EUR-Schwelle,
  unbekannte Waehrungen werden hart abgelehnt
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from backend import approval_policy_engine as ape
from backend.approval_policy_loader import (
    DEFAULT_POLICY_PATH,
    PolicyConfigError,
    compute_policy_sha256,
    load_approval_policy,
    normalize_amount_eur,
    reload_approval_policy,
)

VALID_POLICY = Path(DEFAULT_POLICY_PATH).read_text(encoding="utf-8")


# ---------------------------------------------------------------------------
# 1. Happy Path: echte SSOT laedt, Fingerprint ist stabil und 64-stellig
# ---------------------------------------------------------------------------


def test_shipped_policy_loads_with_deterministic_sha256() -> None:
    loaded = load_approval_policy()
    assert loaded.source_path == str(DEFAULT_POLICY_PATH)
    assert loaded.version == "1.0.0"
    assert len(loaded.sha256) == 64
    assert all(c in "0123456789abcdef" for c in loaded.sha256)
    # Monoton steigend: 50 / 500 / 5000 EUR
    assert loaded.auto_max_eur < loaded.four_eyes_min_eur < loaded.admin_min_eur
    # Zweiter Lauf (Cache aus) muss denselben Fingerprint liefern.
    assert reload_approval_policy().sha256 == loaded.sha256
    # Kanonisierung: sortiertes, kompaktes JSON -> byte-identisch reproduzierbar.
    canonical = json.dumps(loaded.data, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    assert compute_policy_sha256(json.loads(canonical)) == loaded.sha256


def test_fingerprint_changes_with_content(tmp_path: Path) -> None:
    base = load_approval_policy().sha256
    changed = tmp_path / "changed.yaml"
    changed.write_text(VALID_POLICY.replace("max_amount_eur: 50.00", "max_amount_eur: 40.00"),
                       encoding="utf-8")
    other = load_approval_policy(str(changed))
    assert other.auto_max_eur == pytest.approx(40.0)
    assert other.sha256 != base


# ---------------------------------------------------------------------------
# 2. Fail-Closed: korruptes YAML, kaputte Invariante, fehlende Datei
# ---------------------------------------------------------------------------


def test_corrupt_yaml_raises_policy_config_error(tmp_path: Path) -> None:
    broken = tmp_path / "broken.yaml"
    broken.write_text("schema_version: 1\napproval_levels: [unclosed\n", encoding="utf-8")
    with pytest.raises(PolicyConfigError):
        load_approval_policy(str(broken))


def test_auto_above_four_eyes_is_rejected(tmp_path: Path) -> None:
    bad = tmp_path / "thresholds.yaml"
    bad.write_text(VALID_POLICY.replace("max_amount_eur: 50.00", "max_amount_eur: 600.00"),
                   encoding="utf-8")
    with pytest.raises(PolicyConfigError, match="streng monoton"):
        load_approval_policy(str(bad))


def test_missing_file_and_wrong_schema_fail_closed(tmp_path: Path) -> None:
    with pytest.raises(PolicyConfigError):
        load_approval_policy(str(tmp_path / "does_not_exist.yaml"))
    wrong = tmp_path / "schema.yaml"
    wrong.write_text(VALID_POLICY.replace("schema_version: 1", "schema_version: 99"),
                     encoding="utf-8")
    with pytest.raises(PolicyConfigError, match="schema_version"):
        load_approval_policy(str(wrong))


def test_empty_policy_version_is_rejected(tmp_path: Path) -> None:
    bad = tmp_path / "version.yaml"
    bad.write_text(VALID_POLICY.replace('policy_version: "1.0.0"', 'policy_version: "  "'),
                   encoding="utf-8")
    with pytest.raises(PolicyConfigError, match="policy_version"):
        load_approval_policy(str(bad))


# ---------------------------------------------------------------------------
# 3. Waehrungs-Guard (14-04)
# ---------------------------------------------------------------------------


def test_normalize_amount_eur_factors() -> None:
    assert normalize_amount_eur(100.0, "EUR") == pytest.approx(100.0)
    assert normalize_amount_eur(100.0, "USD") == pytest.approx(100.0)
    assert normalize_amount_eur(100.0, "GBP") == pytest.approx(125.0)
    assert normalize_amount_eur(100.0, "CHF") == pytest.approx(110.0)
    # Gross-/Kleinschreibung und Whitespace duerfen nicht umgehen.
    assert normalize_amount_eur(10.0, " gbp ") == pytest.approx(12.5)
    assert normalize_amount_eur(None, "USD") is None


def test_unknown_currency_is_fail_closed() -> None:
    with pytest.raises(ValueError, match="XYZ"):
        normalize_amount_eur(600.0, "XYZ")


# ---------------------------------------------------------------------------
# 4. Engine-Anbindung: USD-Betrag loest mindestens 4-Augen aus
# ---------------------------------------------------------------------------


def test_usd_amount_triggers_four_eyes(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    engine = ape.ApprovalPolicyEngine(db_path=str(tmp_path / "p01_usd.db"))
    monkeypatch.setattr(ape, "approval_engine", engine)

    # 600 USD == 600 EUR (Faktor 1.0) -> ueber 500 EUR -> 4-Augen-Pflicht.
    created = engine.evaluate_and_enqueue(
        "finance", "USD-Rechnung", amount=600.0, payload={"currency": "USD"}
    )
    assert created["requires_four_eyes"] is True
    assert created["status"] == "pending"
    # Betrag wird als EUR-Wert gespeichert (Label "amount" der Engine).
    assert created["amount"] == pytest.approx(600.0)
    assert created["policy_version"] == "1.0.0"
    assert len(created["policy_sha256"]) == 64


def test_unknown_currency_blocks_enqueue(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    engine = ape.ApprovalPolicyEngine(db_path=str(tmp_path / "p01_xyz.db"))
    monkeypatch.setattr(ape, "approval_engine", engine)
    with pytest.raises(ape.PolicyValidationError):
        engine.evaluate_and_enqueue(
            "finance", "Fremdwaehrung", amount=10.0, payload={"currency": "XYZ"}
        )
    assert engine.get_requests() == []


def test_thresholds_never_open_against_ssot() -> None:
    # Ein DB-Override ueber der SSOT darf die Auto-Freigabe nicht verbreitern (clamped auf 50.0).
    lo = ape.resolve_amount_thresholds(
        {"finance_auto_approval_max": "10000.00", "finance_four_eyes_min": "1.00"}
    )
    assert lo["auto_max"] == pytest.approx(50.0)
    assert lo["four_eyes_min"] == pytest.approx(1.0)
    assert lo["policy_sha256"] == load_approval_policy().sha256
