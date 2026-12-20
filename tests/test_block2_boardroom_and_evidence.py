"""Tests für Block 2: Boardroom Skeptiker-Vetorecht, REM-Evidenzpflicht & Customer-Panel-Audit."""
from __future__ import annotations

from archon.core.dispatch_boardroom_guards import (
    DEFAULT_CUSTOMER_SEGMENTS,
    build_customer_panel_prompt_pack,
    evaluate_skeptic_veto,
)


def test_skeptic_veto_triggers_on_explicit_marker_and_missing_evidence():
    # Explicit veto blocks even if sources are present
    res_veto = evaluate_skeptic_veto(
        "VETO: Die Umsatzannahme widerspricht dem Q4-Report.",
        sources=["https://example.com/q4"],
        require_evidence=True,
    )
    assert res_veto["vetoed"] is True
    assert res_veto["explicit_veto"] is True
    assert res_veto["requires_hitl"] is True

    # Missing evidence blocks under REM requirement
    res_no_src = evaluate_skeptic_veto("Sieht grundsätzlich solide aus.", sources=[], require_evidence=True)
    assert res_no_src["vetoed"] is True
    assert res_no_src["missing_evidence"] is True

    # Clean approval with evidence passes
    res_ok = evaluate_skeptic_veto(
        "Geprüft, alle Zahlen decken sich mit der Audit-Chain.",
        sources=["audit://block-42", "https://example.com/benchmark"],
        require_evidence=True,
    )
    assert res_ok["vetoed"] is False
    assert res_ok["evidence_count"] == 2
    assert res_ok["requires_hitl"] is False


def test_customer_panel_prompt_pack_structure():
    pack = build_customer_panel_prompt_pack(
        "Archon OS Team-Lizenz 99 EUR/Monat",
        competitor_pains=["Cloud-Zwang", "Unkalkulierbare Token-Kosten"],
    )
    assert pack["framework"] == "customer_panel_audit"
    assert len(pack["panel_segments"]) == len(DEFAULT_CUSTOMER_SEGMENTS)
    assert "skeptic_evidence_check" in pack["required_outputs"]
    assert pack["competitor_pains"] == ["Cloud-Zwang", "Unkalkulierbare Token-Kosten"]


def test_new_boardroom_frameworks_registered_de_and_en():
    from archon.core.dispatcher_frameworks import (
        DEFAULT_CATEGORIZED_FRAMEWORKS,
        DEFAULT_CATEGORIZED_FRAMEWORKS_EN,
    )

    de_cat5 = DEFAULT_CATEGORIZED_FRAMEWORKS["5. Kognitive Entzerrung & Kritisches Denken"]
    en_cat5 = DEFAULT_CATEGORIZED_FRAMEWORKS_EN["5. Cognitive Debiasing & Critical Thinking"]

    assert "Customer-Panel & Competitor-Pain-Audit" in de_cat5
    assert "Skeptiker-Veto & REM-Evidenz-Audit" in de_cat5
    assert "Customer-Panel & Competitor-Pain-Audit" in en_cat5
    assert "Skeptic-Veto & REM Evidence Audit" in en_cat5
