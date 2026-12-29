"""Vorlagen fuer kleine Betriebe: laufen wirklich, halten beim Menschen und verschicken nichts selbst."""
from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient

from backend import smb_workflow_templates as smb
from backend.dag_validation import validate_dag_def
from backend.workflow_templates import _build_dag_def_from_template, get_workflow_template
from tests.test_pilot_p2b_decision_flow_e2e import (
    _build_isolated_env,
    _shown_hash,
    _wait_for_gate,
    _wait_for_status,
)

HEADERS = {"X-Test-User": "admin"}
RECHNUNG = "Muster GmbH, Rechnung R-17, netto 4.134,45 €, USt 785,55 €, brutto 4.920,00 €"


@pytest.fixture
def env(tmp_path, monkeypatch):
    """Echter Runner, echte Freigabe, echter Entwurfs-Speicher; nur das Sprachmodell antwortet aus einer Tabelle."""
    import backend.approval_policy_engine as ape
    import backend.dag_execution as dexec
    import backend.email_draft_engine as ede

    ctx = _build_isolated_env(tmp_path, monkeypatch)
    drafts = ede.EmailDraftEngine(db_path=str(tmp_path / "mails.db"))
    monkeypatch.setattr(ede, "email_draft_engine", drafts)
    monkeypatch.setattr(ape, "approval_engine", ape.ApprovalPolicyEngine(db_path=str(tmp_path / "regeln.db")))
    monkeypatch.setattr("backend.workflow_nodes.business_nodes._notify_draft", lambda *a: ctx["meldungen"].append(a))
    monkeypatch.setattr("backend.email_service.send_email", lambda *a, **k: pytest.fail("Es darf nichts verschickt werden"))
    ctx["meldungen"], ctx["antworten"], ctx["gelaufen"] = [], {}, []
    ctx["vorher"] = {d["draft_id"] for d in drafts.list_drafts()}

    async def _executor(node, upstream):
        if node["type"] != "agent":
            return await dexec.default_agent_node_executor(node, upstream)
        ctx["gelaufen"].append(node["id"])
        out = ctx["antworten"].get(node["id"], {"betreff": "Betreff", "text": "Guten Tag,\n\nText"})
        return {"status": "success", "content": json.dumps(out), "parsed_output": out, "cost_usd": 0.001}

    monkeypatch.setattr(ctx["dr"], "default_agent_node_executor", _executor)
    orig = ctx["dres"].resume_workflow_run

    def _resume(run_id, gate_approvals=None, **kw):
        import asyncio

        return asyncio.get_running_loop().create_task(
            orig(run_id, gate_approvals=gate_approvals, executor_fn=_executor, db_path=ctx["wf_db"])
        )

    monkeypatch.setattr("backend.workflow_dag_runner.schedule_workflow_resume", _resume)
    ctx["neue_entwuerfe"] = lambda: [d for d in drafts.list_drafts() if d["draft_id"] not in ctx["vorher"]]
    return ctx


def _start(env, tpl, **inputs):
    return env["wt_mod"].launch_workflow_run(tpl, inputs=inputs, execute=True)["run_id"]


def _bestellung(env, neu, einkauf="ja"):
    env["antworten"].update(
        einkauf={"in_ordnung": einkauf, "begruendung": "x"}, controlling={"in_ordnung": "ja", "begruendung": "x"},
    )
    return _start(env, "kb_preiszuschlag", bestellung="B-7", freigegeben="4.800,00", neuer_preis=neu,
                  nachricht="Rohstoffe teurer", kalkulation="Verkauf 7000", empfaenger="lieferant@example.org")


@pytest.mark.parametrize("tpl", smb.get_small_business_templates(), ids=lambda t: t["id"])
def test_vorlage_ist_startbar(tpl):
    assert get_workflow_template(tpl["id"])["builtin"] is True
    inputs = {i["key"]: "Beispiel" for i in tpl["inputs"]}
    dag = _build_dag_def_from_template(tpl, inputs, {})
    assert validate_dag_def(dag) == {"valid": True, "errors": [], "node_count": len(tpl["nodes"])}
    for key in inputs:
        assert f"{{{{{key}}}}}" not in json.dumps(dag, ensure_ascii=False)
    # Kein Schritt darf Werkzeuge mit Aussenwirkung tragen.
    assert {n["type"] for n in tpl["nodes"]} <= {"agent", "price_check", "email_draft"}


def test_kleiner_aufschlag_laeuft_durch_bis_zum_entwurf(env):
    with TestClient(env["app"]):
        run = _wait_for_status(env["dres"], _bestellung(env, "4.890,00"), {"completed", "failed"}, env["wf_db"])
    assert run["status"] == "completed", run
    assert "innerhalb der Grenze" in run["nodes"]["preis"]["output"]["content"]
    (draft,) = env["neue_entwuerfe"]()
    assert (draft["recipient"], draft["status"]) == ("lieferant@example.org", "pending")
    assert len(env["meldungen"]) == 1


@pytest.mark.parametrize(("neu", "einkauf"), [("4.920,00", "ja"), ("4.810,00", "nein")])
def test_haelt_an_und_laeuft_erst_nach_freigabe_weiter(env, neu, einkauf, monkeypatch):
    from fastapi import HTTPException

    from archon.routers import _decision_api
    from backend.for_you import _gate_definition
    from backend.workflow_gate_context import load_workflow_gate_context

    with TestClient(env["app"]) as client:
        run_id = _bestellung(env, neu, einkauf)
        _, decision = _wait_for_gate(env["dres"], run_id, "preis", env["wf_db"])
        assert decision and "antwort" not in env["gelaufen"]
        shown = load_workflow_gate_context(f"{run_id}:preis", db_path=env["wf_db"])
        assert any("4.800,00 €" in w and f"{neu} €" in w for w in shown["warnings"])
        assert any(f["label"] == "Preisvergleich" for f in shown["facts"])
        assert _gate_definition("kb_preiszuschlag", "preis")["step"] == 1
        body = {"task_id": decision, "decision": "approve", "content_hash": _shown_hash(client, decision, HEADERS)}

        # Ein hoeherer Preis ist eine Zahlung: Ab Schutzstufe Guard geht es nur mit Passkey weiter.
        def _proof(request, body, typ, ref):
            if not body.get("passkey_proof_token"):
                raise HTTPException(status_code=403, detail="Passkey-Verifizierung erforderlich")
            return body["passkey_proof_token"], "admin"

        monkeypatch.setattr(_decision_api, "_decision_hitl_proof", _proof)
        monkeypatch.setattr(_decision_api, "_verify_decision_content_hash", lambda *a, **k: None)
        assert client.post("/api/decisions/decide", json=body, headers=HEADERS).status_code == 403
        assert "antwort" not in env["gelaufen"]
        body["passkey_proof_token"] = "nachweis"
        assert client.post("/api/decisions/decide", json=body, headers=HEADERS).status_code == 200
        run = _wait_for_status(env["dres"], run_id, {"completed", "failed"}, env["wf_db"])
    assert run["status"] == "completed", run
    assert "Ein Mensch hat den neuen Preis freigegeben" in run["nodes"]["preis"]["output"]["content"]
    assert env["gelaufen"].count("einkauf") == 1
    assert len(env["neue_entwuerfe"]()) == 1


def test_ablehnen_beendet_den_lauf(env):
    with TestClient(env["app"]) as client:
        run_id = _bestellung(env, "4.920,00")
        _, decision = _wait_for_gate(env["dres"], run_id, "preis", env["wf_db"])
        body = {"task_id": decision, "decision": "reject"}
        assert client.post("/api/decisions/decide", json=body, headers=HEADERS).status_code == 200
        run = _wait_for_status(env["dres"], run_id, {"failed", "blocked", "completed"}, env["wf_db"])
    assert run["status"] != "completed"
    assert "antwort" not in env["gelaufen"] and env["neue_entwuerfe"]() == []


@pytest.mark.parametrize(
    ("gelesen", "freigegeben", "haelt"),
    [("4.920,00 €", "4.900,00", False), ("4.920,00 €", "4.800,00", True), ("4.902,00 €", "4.900,00", True)],
    ids=["passt", "zu teuer", "falsch abgelesen"],
)
def test_rechnung(env, gelesen, freigegeben, haelt):
    env["antworten"].update(
        auslesen={"bruttobetrag": gelesen, "waehrung": "EUR"}, pruefen={"in_ordnung": "ja", "begruendung": "x"},
    )
    with TestClient(env["app"]):
        run_id = _start(env, "kb_rechnung_pruefen", rechnung=RECHNUNG, freigegeben=freigegeben, bestellung="B-7")
        if haelt:
            _wait_for_gate(env["dres"], run_id, "preis", env["wf_db"])
        else:
            assert _wait_for_status(env["dres"], run_id, {"completed", "failed"}, env["wf_db"])["status"] == "completed"
    assert ("vorlage" in env["gelaufen"]) is not haelt


@pytest.mark.parametrize(("noetig", "anzahl"), [("ja", 1), ("nein", 0)])
def test_eingangspost(env, noetig, anzahl):
    env["antworten"]["sortieren"] = {"kategorie": "Anfrage", "antwort_noetig": noetig}
    with TestClient(env["app"]):
        run_id = _start(env, "kb_eingangspost", nachricht="Was kostet das?", absender="kunde@example.org")
        assert _wait_for_status(env["dres"], run_id, {"completed", "failed"}, env["wf_db"])["status"] == "completed"
    assert len(env["neue_entwuerfe"]()) == anzahl


@pytest.mark.parametrize(
    ("empfaenger", "status"), [("kunde@example.org", "completed"), ("a@example.org, b@example.org", "failed"), ("", "failed")]
)
def test_angebot_nachfassen(env, empfaenger, status):
    with TestClient(env["app"]):
        run_id = _start(env, "kb_angebot_nachfassen", angebot="A-3", kunde="Beispiel AG", empfaenger=empfaenger)
        run = _wait_for_status(env["dres"], run_id, {"completed", "failed", "blocked"}, env["wf_db"])
    assert (run["status"] == "completed") is (status == "completed"), run
    assert len(env["neue_entwuerfe"]()) == (1 if status == "completed" else 0)
