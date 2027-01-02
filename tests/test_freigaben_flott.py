"""Die Freigaben duerfen nicht je Eintrag Dateien und Datenbanken neu oeffnen."""

from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import Any, Dict, List, Mapping

import pytest

import archon.routers.operations_approvals as oa
import backend.agent_authenticator as auth
import backend.approval_content_hash as pruefwert


@pytest.fixture
def engine(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Any:
    import backend.approval_policy_engine as ape

    eng = ape.ApprovalPolicyEngine(db_path=str(tmp_path / "freigaben.db"))
    monkeypatch.setattr(ape, "approval_engine", eng)
    for i in range(6):
        eng.evaluate_and_enqueue(
            domain="finance" if i % 2 else "email", title=f"Auftrag {i}", amount=90000 + i if i % 2 else 0,
            reference_id=f"r{i}", payload={"body": "Text äöü", "n": i}, requester_id="anna",
        )
    return eng


def test_liste_liefert_dieselben_pruefwerte_und_schutzstufen(engine: Any) -> None:
    from archon.routers._approval_passkey import _needs_passkey

    zeilen = engine.get_requests()
    assert len(zeilen) == 6
    for eintrag, zeile in zip(oa._enrich_approval_items(zeilen), zeilen):
        # Genau dieser Wert wird beim Freigeben frisch nachgerechnet und verglichen.
        assert eintrag["content_hash"] == pruefwert.resolve_request_content_hash(zeile["id"])
        assert eintrag["requires_passkey"] is _needs_passkey(zeile)


def test_liste_liest_nicht_je_eintrag_nach(engine: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    zeilen = engine.get_requests()
    gelesen: List[str] = []
    echt = auth.get_authenticator_policy

    def _policy(*a: Any, **k: Any) -> Dict[str, Any]:
        gelesen.append("schutzstufe")
        return echt(*a, **k)

    def _verboten(*_a: Any, **_k: Any) -> Any:
        raise AssertionError("je Eintrag eine eigene Datenbankverbindung")

    monkeypatch.setattr(auth, "get_authenticator_policy", _policy)
    monkeypatch.setattr(sqlite3, "connect", _verboten)
    assert len(oa._enrich_approval_items(zeilen * 5)) == 30
    assert len(gelesen) <= 2


def test_unvollstaendige_zeile_wird_nachgeschlagen(engine: Any) -> None:
    zeile = engine.get_requests()[0]
    eintrag = oa._enrich_approval_items([{"id": zeile["id"], "domain": zeile["domain"]}])[0]
    assert eintrag["content_hash"] == pruefwert.resolve_request_content_hash(zeile["id"])


def test_compliance_beleg_entsteht_einmal_je_mandant(monkeypatch: pytest.MonkeyPatch) -> None:
    import backend.compliance_inventory as inventar
    import backend.needs_me_panel as panel

    gebaut: List[str] = []

    def _beleg(subject: Mapping[str, Any]) -> List[Dict[str, str]]:
        gebaut.append(str(subject.get("tenant_id")))
        return [{"kind": "compliance_policy", "reference": "p", "checksum": "abc"}]

    monkeypatch.setattr(inventar, "collect_evidence", _beleg)
    zeilen = [{"id": f"a{i}", "title": f"Punkt {i}", "domain": "finance", "status": "pending"} for i in range(5)]

    def _sammeln(**kw: Any) -> Any:
        return panel.collect_needs_me(
            "michael", "default", approval_provider=lambda _t: zeilen, mission_provider=lambda _t: [],
            question_provider=lambda _t: [], abort_provider=lambda _t: [], **kw,
        )

    bundle = _sammeln()
    assert len(bundle.items) == 5
    assert gebaut == ["default"]
    assert all(item.evidence[0].checksum == "abc" for item in bundle.items)

    eigene: List[str] = []

    def _eigener(subject: Mapping[str, Any]) -> List[Dict[str, str]]:
        eigene.append(str(subject["request_id"]))
        return []

    _sammeln(evidence_provider=_eigener)
    assert len(eigene) == 5, "Ein fremder Provider darf je Punkt antworten"
