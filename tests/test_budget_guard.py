"""Bezahlte Aufrufe ausserhalb von Dispatcher und Chat stoppen am Budget und buchen."""
from __future__ import annotations

import asyncio

import httpx
import pytest
from fastapi import HTTPException

from backend import daily_budget
from backend import role_budget_engine as rbe
from backend.budget_guard import BudgetStop, paid_call


@pytest.fixture
def bank(monkeypatch, tmp_path):
    """Leere BudgetBank mit 1 $ Tagesbudget."""
    monkeypatch.setattr(rbe.budget_bank, "db_path", str(tmp_path / "budget.db"))
    monkeypatch.setattr(daily_budget, "_budget_config", lambda: {"daily_budget": 1.0})
    monkeypatch.delenv("ARCHON_BUDGET_OVERRIDE", raising=False)
    monkeypatch.delenv("ARCHON_GLOBAL_DAILY_COST_CAP_EUR", raising=False)
    return rbe.budget_bank


def _spent(bank) -> float:
    rbe.init_budget_tables(bank.db_path)
    with rbe._get_conn(bank.db_path) as conn:
        return round(daily_budget.spent_today_usd(conn), 6)


def _open(bank) -> int:
    with rbe._get_conn(bank.db_path) as conn:
        return conn.execute(
            "SELECT COUNT(*) FROM budget_reservations WHERE status = 'reserved'"
        ).fetchone()[0]


def _exhaust(bank) -> None:
    assert bank.settle(None, 0, 1.0, agent_id="andere")["status"] == "settled"


def test_erreichtes_tagesbudget_startet_den_aufruf_nicht(bank):
    _exhaust(bank)
    with pytest.raises(BudgetStop) as stop, paid_call("dienst", cost_usd=0.01):
        pytest.fail("Aufruf trotz erreichtem Budget")
    assert stop.value.error_code == "GLOBAL_DAILY_EUR_BUDGET_EXCEEDED"
    assert "Tagesbudget erreicht" in stop.value.message


def test_echter_verbrauch_ersetzt_die_schaetzung(bank):
    with paid_call("dienst", cost_usd=0.5) as call:
        call.book_response({"usage": {"prompt_tokens": 10, "completion_tokens": 5, "cost": 0.02}})
    assert (_spent(bank), _open(bank)) == (0.02, 0)


def test_ohne_verbrauchsangabe_gilt_die_schaetzung(bank):
    with paid_call("dienst", cost_usd=0.5) as call:
        call.book_response({"choices": []})
    assert _spent(bank) == 0.5


@pytest.mark.parametrize(("gebucht", "kosten"), [(False, 0.0), (True, 0.02)])
def test_fehler_bucht_nur_was_schon_angefallen_ist(bank, gebucht, kosten):
    with pytest.raises(ValueError), paid_call("dienst", cost_usd=0.5) as call:
        if gebucht:
            call.book(15, 0.02)
        raise ValueError("Antwort unbrauchbar")
    assert (_spent(bank), _open(bank)) == (kosten, 0)


def test_fehlerantwort_des_anbieters_ist_kostenlos(bank):
    with paid_call("dienst", cost_usd=0.5) as call:
        call.book_http_status(500)
    assert _spent(bank) == 0.0


def test_dienst_ohne_eigenes_budget_bekommt_kein_erfundenes_limit(bank):
    tokens = 50_000_000
    assert not rbe.has_own_budget("dienst", bank.db_path)
    with paid_call("dienst", input_tokens=tokens, cost_usd=0.0):
        pass
    rbe.set_role_budget_policy("dienst", daily_token_budget=1000, db_path=bank.db_path)
    with pytest.raises(BudgetStop) as stop, paid_call("dienst", input_tokens=tokens, cost_usd=0.0):
        pytest.fail("eigenes Limit ignoriert")
    assert stop.value.error_code == "ROLE_TOKEN_BUDGET_EXCEEDED"


def test_reflexions_recherche_stoppt_vor_dem_modellaufruf(bank, monkeypatch):
    import research_engine_v2 as re2

    monkeypatch.setattr(re2, "OMNIROUTE_KEY", "test")
    monkeypatch.setattr("backend.llm_egress_guard.enforce_egress_firewall_for_url", lambda *_a, **_k: {})
    monkeypatch.setattr("utils.safe_http.safe_http_json", lambda *_a, **_k: pytest.fail("Aufruf trotz Budget"))
    _exhaust(bank)
    with pytest.raises(BudgetStop):
        re2._chat("openai/gpt-4o", "system", "frage", 200)


def test_agenten_konsole_meldet_das_budget_statt_einer_antwort(bank, monkeypatch):
    from archon.routers import container_ops as co

    monkeypatch.setattr("backend.llm_egress_guard.enforce_egress_firewall_for_url", lambda *_a, **_k: {})
    monkeypatch.setattr(httpx.Client, "post", lambda *_a, **_k: pytest.fail("Aufruf trotz Budget"))
    _exhaust(bank)
    antwort = co.send_prompt_to_agent("ceo", {"model": "openai/gpt-4o", "port": 1}, "Hallo")
    assert "Tagesbudget erreicht" in antwort
    assert (antwort.status, antwort.error_code) == ("blocked", "GLOBAL_DAILY_EUR_BUDGET_EXCEEDED")


def test_recherche_seite_meldet_429_vor_der_websuche(monkeypatch):
    from archon.routers import research

    monkeypatch.setattr(daily_budget, "exhausted_message", lambda: "Tagesbudget erreicht: Test")
    monkeypatch.setattr(research, "_run_mission", lambda *_a: pytest.fail("Suche trotz Budget"))
    import main  # noqa: F401  (registriert app_main)

    with pytest.raises(HTTPException) as err:
        research.api_run_research_mission(research.ResearchMissionRequest(query="Test"))
    assert err.value.status_code == 429
    assert err.value.detail["message"].startswith("Tagesbudget erreicht")


def test_sprachnachricht_liefert_hinweis_statt_cloud_aufruf(bank, monkeypatch):
    from backend import voice_pipeline as vp

    monkeypatch.setattr(vp, "GROQ_API_KEY", "test")
    monkeypatch.setattr("backend.privacy_router.get_privacy_config", lambda: {})
    monkeypatch.setattr(vp, "_gate_cloud_voice_dispatch", lambda *_a, **_k: {})
    monkeypatch.setattr(httpx, "AsyncClient", lambda **_k: pytest.fail("Aufruf trotz Budget"))
    _exhaust(bank)
    text = asyncio.run(vp.transcribe_audio_bytes(b"x" * 1000))
    assert text.startswith(vp._VOICE_FAILURE_PREFIX)
    assert "GLOBAL_DAILY_EUR_BUDGET_EXCEEDED" in text


def _router(monkeypatch, bank, pieces):
    from backend import agent_router as ar

    monkeypatch.setattr(ar.router_failures, "_detect_chat_silent_failure", lambda *_a: [])
    monkeypatch.setattr("backend.llm_kernel.estimate_model_cost_usd", lambda _m, i, o, **_k: (i + o) / 1000)
    router = ar.AgentRouter()

    async def _stream(*_args, **_kwargs):
        for piece in pieces:
            yield piece

    async def _reserve(*_args, **_kwargs):
        res = bank.reserve("ceo", estimated_tokens=500, estimated_cost_eur=0.5)
        return res["reservation_id"], 500, 0.5, ""

    monkeypatch.setattr(router, "_stream_chat_completion_unreserved", _stream)
    monkeypatch.setattr(router, "_reserve_task_budget", _reserve)
    return router


async def _read(router, limit=None):
    stream = router.stream_chat_completion(
        [{"role": "user", "content": "a" * 40}], "openrouter", "m", {})
    out = []
    async for piece in stream:
        out.append(piece)
        if limit and len(out) >= limit:
            break
    await stream.aclose()
    return out


def test_abgebrochener_chat_bucht_den_gelieferten_teil(bank, monkeypatch):
    router = _router(monkeypatch, bank, ["b" * 40] * 10)
    asyncio.run(_read(router, limit=2))
    # 10 Token Eingabe und 20 Token gelieferter Text, Rest der Reservierung frei.
    assert _spent(bank) == pytest.approx(0.03, abs=1e-4)
    assert _open(bank) == 0


def test_vollstaendiger_chat_wird_genau_einmal_gebucht(bank, monkeypatch):
    asyncio.run(_read(_router(monkeypatch, bank, ["b" * 40] * 2)))
    assert _spent(bank) == pytest.approx(0.5 / 0.92, abs=1e-4)
    assert _open(bank) == 0


def test_reiner_fehler_im_chat_kostet_nichts(bank, monkeypatch):
    asyncio.run(_read(_router(monkeypatch, bank, ["ERROR: [HTTP 500]"])))
    assert (_spent(bank), _open(bank)) == (0.0, 0)
