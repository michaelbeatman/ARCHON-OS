# -*- coding: utf-8 -*-
"""Tests für backend/provenance.py + Verdrahtung in Exporte (#50)."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from backend import provenance as pv


def _audit_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("ARCHON_AUDIT_HMAC_KEY", "prov-test-" + "b" * 56)
    for name in (
        "ARCHON_AUDIT_HMAC_EPOCHS",
        "ARCHON_AUDIT_ANCHOR_KEY",
        "ARCHON_AUDIT_ANCHOR_EPOCHS",
        "ARCHON_ALLOW_INSECURE_AUDIT_DEV",
        "ARCHON_AUDIT_STRICT",
    ):
        monkeypatch.delenv(name, raising=False)


def test_build_provenance_is_deterministic_and_verifiable() -> None:
    text = "Hallo Welt – ein KI-unterstützter Text."
    a = pv.build_provenance(text, origin="ai_assisted", model="gpt-5", agent_id="content_agent",
                            generated_at="2026-12-16T10:00:00Z")
    b = pv.build_provenance(text, origin="ai_assisted", generated_at="2026-12-16T10:00:00Z")
    assert a["schema"] == pv.SCHEMA == "archon-provenance/1"
    assert a["content_sha256"].startswith("sha256:")
    assert a["provenance_id"] == b["provenance_id"]
    assert a["provenance_id"].startswith("archon-") and len(a["provenance_id"]) == 7 + 16
    assert a["legal_basis"] == "Art. 50 VO (EU) 2024/1689"
    assert "KI-unterstützt" in a["notice"] or "mit KI-Unterstützung" in a["notice"]
    assert pv.verify_provenance(a, text) is True
    assert pv.verify_provenance(a, text + " manipuliert") is False
    assert pv.verify_provenance(dict(a, schema="anders"), text) is False
    assert pv.verify_provenance(dict(a, provenance_id="archon-0000000000000000"), text) is False
    not_a_prov: Any = "kein dict"  # absichtlich falscher Typ: Parser muss false liefern, nicht crashen
    assert pv.verify_provenance(not_a_prov, text) is False


def test_build_provenance_rejects_unknown_origin() -> None:
    with pytest.raises(ValueError):
        pv.build_provenance("x", origin="robot")


def test_markdown_stamp_is_idempotent_and_verifiable() -> None:
    body = "# Bericht\n\nEin Absatz.\n"
    prov = pv.markdown_provenance(body, origin="ai_generated", generated_at="2026-12-16T10:00:00Z")
    once = pv.stamp_markdown(body, prov)
    twice = pv.stamp_markdown(once, prov)
    assert once == twice
    assert once.count("Herkunftsnachweis") == 1
    assert prov["provenance_id"] in once
    assert pv.verify_markdown(once, prov) is True
    assert pv.strip_markdown_footer(once) == body.rstrip("\n")


def test_json_stamp_adds_block_and_keeps_keys() -> None:
    doc = json.dumps({"status": "ok", "n": 1})
    prov = pv.build_provenance(doc, origin="ai_assisted", generated_at="2026-12-16T10:00:00Z")
    stamped = json.loads(pv.stamp_json_text(doc, prov))
    assert stamped["status"] == "ok" and stamped["n"] == 1
    assert stamped["provenance"]["provenance_id"] == prov["provenance_id"]
    with pytest.raises(ValueError):
        pv.stamp_json_text("kein json", prov)
    with pytest.raises(ValueError):
        pv.stamp_json_text("[1,2,3]", prov)


def test_record_provenance_writes_to_audit_chain(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    _audit_env(monkeypatch)
    import backend.audit_log as al

    log = al.ChainedAuditLog(db_path=str(tmp_path / "prov.db"), start_anchor=False)
    prov = pv.build_provenance("Inhalt", origin="ai_assisted", generated_at="2026-12-16T10:00:00Z")
    rec = pv.record_provenance(prov, action="unit_test_marked", audit_log=log)
    assert rec is not None
    rows = log.list_events(limit=5)["entries"]
    assert any(r.get("category") == "provenance" and r.get("action") == "unit_test_marked" for r in rows)


def test_record_provenance_never_raises() -> None:
    class Boom:
        def record_event(self, **kwargs: Any) -> Any:
            raise RuntimeError("db weg")

    prov = pv.build_provenance("Inhalt", origin="ai_assisted")
    assert pv.record_provenance(prov, audit_log=Boom()) is None


def test_audit_compliance_export_carries_provenance(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    _audit_env(monkeypatch)
    import backend.audit_log as al

    log = al.ChainedAuditLog(db_path=str(tmp_path / "exp.db"), start_anchor=False)
    log.record_event(category="auth", action="prov_test", agent_id="t", payload={"x": 1})

    res_json = log.generate_compliance_export("json")
    prov = res_json["metadata"]["provenance"]
    assert prov["schema"] == pv.SCHEMA
    doc = json.loads(res_json["content"])
    assert doc["provenance"]["provenance_id"] == prov["provenance_id"]
    # Hash passt zu den exportierten Bloecken
    assert pv.verify_provenance(prov, json.dumps(doc["blocks"], sort_keys=True, ensure_ascii=False, default=str))

    res_csv = log.generate_compliance_export("csv")
    assert res_csv["metadata"]["provenance"]["provenance_id"].startswith("archon-")
    assert "Ziel_Host" in res_csv["content"]  # CSV-Format unveraendert


def test_ai_act_report_markdown_has_provenance_footer(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    _audit_env(monkeypatch)
    from pathlib import Path

    from backend.eu_ai_act_inventory import EUAIActInventoryManager

    root = Path(__file__).resolve().parents[1]
    mgr = EUAIActInventoryManager(
        profiles_file=str(root / "agent_profiles.json"),
        inventory_file=str(tmp_path / "ai_act_inventory.json"),
    )
    report = mgr.export_report_markdown()
    assert report.count("Herkunftsnachweis") == 1
    assert pv.MARKDOWN_MARKER.strip() in report
    body = pv.strip_markdown_footer(report)
    assert body.startswith("# Offizielles KI-Systemregister")
