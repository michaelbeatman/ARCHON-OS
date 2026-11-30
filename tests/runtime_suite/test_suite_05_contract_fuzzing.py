"""Agent 05 — Handoff-Contract und malformed Payload-Fuzzing (Neudurchlauf).

Läuft ausschließlich gegen isolierte tmp_path-States. Kein Docker, kein Git,
keine echten Provider-/Netzwerk-Calls (nur httpx.MockTransport).
Produktivcode wird nicht verändert; echte Bugs werden xfail(strict=True) dokumentiert.
"""

from __future__ import annotations

import asyncio
import json
from typing import Any

import httpx
import pytest
from pydantic import ValidationError

BUILD = {
    "ziel_agent": "spezialist",
    "auftrag": "Pruefe den Vertrag.",
}


@pytest.fixture(autouse=True)
def _isolated_handoff_env(monkeypatch, tmp_path):
    """HMAC-Key und Flightlog-DB ausschließlich im Test-Tempdir."""
    monkeypatch.setenv("ARCHON_DELEGATION_HMAC_KEY", "suite05-test-key")
    monkeypatch.delenv("ARCHON_TEST_DB_ISOLATION", raising=False)
    from backend import flightlog_backtester as fb

    monkeypatch.setattr(fb, "DEFAULT_DB_PATH", str(tmp_path / "flightlog.db"))
    yield


@pytest.fixture
def payload_cls():
    from archon.core.delegation import HandoffDelegationPayload

    return HandoffDelegationPayload


@pytest.fixture
def canonicalize():
    from archon.core.delegation_context import canonicalize_delegation_payload

    return canonicalize_delegation_payload


# ---------------------------------------------------------------------------
# SZENARIO 1: Schema-Fuzzing der Handoff-Übergabekante
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("missing", ["ziel_agent", "auftrag"])
def test_p01_pflichtfeld_fehlt(payload_cls, missing):
    """Fehlende Pflichtfelder müssen vor jeder Verarbeitung abbrechen."""
    data = dict(BUILD)
    data.pop(missing)
    with pytest.raises(ValidationError) as exc:
        payload_cls.model_validate(data)
    assert missing in str(exc.value)


@pytest.mark.parametrize("bad", [123, 1.5, True, [], {}, ["x"], {"a": 1}])
@pytest.mark.parametrize("field", ["ziel_agent", "auftrag"])
def test_p02_falsche_datentypen(payload_cls, field, bad):
    data = dict(BUILD)
    data[field] = bad
    with pytest.raises(ValidationError):
        payload_cls.model_validate(data)


@pytest.mark.parametrize("field", ["ziel_agent", "auftrag"])
def test_p03_none_werte(payload_cls, field):
    data = dict(BUILD)
    data[field] = None
    with pytest.raises(ValidationError):
        payload_cls.model_validate(data)


def test_p04_100kb_ziel_agent_ueber_max(payload_cls):
    data = dict(BUILD, ziel_agent="a" * 100_000)
    with pytest.raises(ValidationError) as exc:
        payload_cls.model_validate(data)
    assert "ziel_agent" in str(exc.value)


def test_p05_100kb_auftrag_mit_steuerzeichen(payload_cls):
    """100 kB allein sind schema-erlaubt (max 200 kB), Control-Chars nicht."""
    data = dict(BUILD, auftrag="a" * 99_999 + "\x00")
    with pytest.raises(ValidationError) as exc:
        payload_cls.model_validate(data)
    assert "auftrag" in str(exc.value)


def test_p06_auftrag_ueber_schema_limit(payload_cls):
    with pytest.raises(ValidationError):
        payload_cls.model_validate(dict(BUILD, auftrag="x" * 200_001))


@pytest.mark.parametrize("ctrl", ["\x00", "\x01", "\x1f", "\x7f"])
@pytest.mark.parametrize("field", ["ziel_agent", "auftrag"])
def test_p07_unicode_control_chars(payload_cls, field, ctrl):
    data = dict(BUILD)
    data[field] = "prefix" + ctrl + "suffix"
    with pytest.raises(ValidationError):
        payload_cls.model_validate(data)


def test_p08_nul_am_feldanfang(payload_cls):
    with pytest.raises(ValidationError):
        payload_cls.model_validate(dict(BUILD, ziel_agent="\x00" + "a"))


def test_p09_tief_verschachteltes_objekt_in_stringfeld(payload_cls):
    nested: Any = "leaf"
    for _ in range(80):
        nested = {"n": nested}
    with pytest.raises(ValidationError):
        payload_cls.model_validate(dict(BUILD, auftrag=nested))


def test_p10_tief_verschachtelte_liste_in_listenfeld(payload_cls):
    nested: Any = "leaf"
    for _ in range(80):
        nested = [nested]
    with pytest.raises(ValidationError):
        payload_cls.model_validate(dict(BUILD, allowed_tools=nested))


def test_p11_unbekannte_schattenfelder_strikt(payload_cls):
    with pytest.raises(ValidationError) as exc:
        payload_cls.model_validate(dict(BUILD, shadow_field="x"))
    assert "extra" in str(exc.value).lower() or "shadow_field" in str(exc.value)


@pytest.mark.parametrize("raw", [None, 42, [], "no-json", '["array"]'])
def test_p12_json_handoff_fuzzing(canonicalize, raw):
    """JSON-Handoff-Konverter muss Nicht-Objekte hart ablehnen."""
    with pytest.raises((ValueError, ValidationError)):
        canonicalize(raw)


def test_p13_canonicalize_pflichtfelder_kein_stiller_fallback(canonicalize):
    with pytest.raises(ValueError) as exc:
        canonicalize({"assignee": "agent", "title": "Auftrag"})
    assert "Pflichtfeld" in str(exc.value)


def test_p14_canonicalize_whitespace_only(canonicalize):
    with pytest.raises((ValueError, ValidationError)):
        canonicalize({"ziel_agent": "   ", "auftrag": "   "})


def test_p15_canonicalize_falsche_typen(canonicalize):
    with pytest.raises((ValueError, ValidationError)):
        canonicalize({"ziel_agent": {"nested": 1}, "auftrag": [1, 2]})


def test_p16_canonicalize_control_char(canonicalize):
    with pytest.raises((ValueError, ValidationError)):
        canonicalize(dict(BUILD, auftrag="ok\x1fconsole"))


def test_p17_canonicalize_100kb_ziel(canonicalize):
    with pytest.raises((ValueError, ValidationError)):
        canonicalize(dict(BUILD, ziel_agent="z" * 100_000))


def test_p18_canonicalize_unbekannte_felder_in_extensions(canonicalize):
    result = canonicalize(dict(BUILD, shadow_field="visible"))
    assert result["extensions"]["shadow_field"] == "visible"


def test_p19_canonicalize_signatur_pflicht_verify(canonicalize):
    with pytest.raises(ValueError) as exc:
        canonicalize(dict(BUILD), require_signature=True)
    assert "Signatur" in str(exc.value)


def test_p20_canonicalize_signierter_payload_rundlauf(canonicalize):
    unsigned = canonicalize(dict(BUILD))
    signed = canonicalize(unsigned, require_signature=True)
    assert signed["ziel_agent"] == BUILD["ziel_agent"]
    assert signed["payload_signature"]


def test_p21_legacy_alias_fallback_nur_explizit(canonicalize):
    raw = {"assignee": "legacy-agent", "title": "Legacy Auftrag"}
    with pytest.raises(ValueError):
        canonicalize(raw)
    legacy = canonicalize(raw, legacy_alias_fallback=True)
    assert legacy["ziel_agent"] == "legacy-agent"
    assert legacy["auftrag"] == "Legacy Auftrag"


def test_p22_client_trajectory_wird_nicht_vertraut(canonicalize):
    result = canonicalize(dict(BUILD, trajectory_id="client-forged"), trajectory_id="server-traj")
    assert result["trajectory_id"] == "server-traj"
    assert result["extensions"]["_client_trajectory_id"] == "client-forged"


# ---------------------------------------------------------------------------
# SZENARIO 2: Silent-Failure-Matrix (Mock-Transporte, tmp_path-DB)
# ---------------------------------------------------------------------------


def _mock_http_response(status: int, body: str, headers: dict | None = None) -> httpx.Response:
    """Echter httpx.Request/Response über MockTransport — kein Socket-Zugriff."""
    seen: list[httpx.Response] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(
            httpx.Response(status, content=body.encode("utf-8"), headers=headers or {}, request=request)
        )
        return seen[-1]

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        client.get("http://mock.invalid/v1/chat/completions")
    assert len(seen) == 1
    return seen[0]


@pytest.fixture
def parse_omniroute():
    from archon.core.dispatch_parsing import parse_omniroute_response

    return parse_omniroute_response


@pytest.mark.parametrize(
    "body",
    [
        "",
        "   ",
        '{"error":{"message":"rate limited"}}',
        '{"choices":[]}',
        '{"choices":[{"message":{"content":""}}]}',
        '{"choices":[{"delta":{"content":"abgeschnitten"',
        'data: {"choices":[{"delta":{"content":"teil"',
    ],
)
def test_s01_omniroute_keine_stille_default_antwort(parse_omniroute, body):
    resp = _mock_http_response(200, body)
    assert resp.status_code == 200
    with pytest.raises(RuntimeError) as exc:
        parse_omniroute(resp.text)
    assert "EMPTY_OR_INVALID_RESPONSE" in str(exc.value)


def test_s02_omniroute_gueltige_antwort(parse_omniroute):
    body = json.dumps({"choices": [{"message": {"content": "gueltig"}}]})
    assert parse_omniroute(_mock_http_response(200, body).text) == "gueltig"


def test_s03_omniroute_sse_teilstream_gueltig(parse_omniroute):
    body = 'data: {"choices":[{"delta":{"content":"teil-1"}}]}\ndata: [DONE]\n'
    assert parse_omniroute(_mock_http_response(200, body).text) == "teil-1"


@pytest.mark.parametrize("status", [429, 503])
def test_s04_backoff_verzoegert(monkeypatch, status):
    from core_dispatcher import _provider_backoff

    sleeps: list[float] = []

    async def fake_sleep(delay: float):
        sleeps.append(delay)

    monkeypatch.setattr(asyncio, "sleep", fake_sleep)
    resp = _mock_http_response(status, "busy", {"Retry-After": "0.5"})
    asyncio.run(_provider_backoff(resp, provider="mock-omniroute"))
    assert sleeps and sleeps[0] > 0


def test_s05_provider_backoff_respektiert_retry_after_429(monkeypatch):
    """Retry-After bei 429 darf nicht auf 3 s gekürzt werden."""
    from core_dispatcher import _provider_backoff

    sleeps: list[float] = []

    async def fake_sleep(delay: float):
        sleeps.append(delay)

    monkeypatch.setattr(asyncio, "sleep", fake_sleep)
    resp = _mock_http_response(429, "rate limited", {"Retry-After": "6"})
    asyncio.run(_provider_backoff(resp, provider="mock-omniroute"))
    assert sleeps and sleeps[0] >= 6.0


def test_s06_provider_backoff_respektiert_retry_after_503(monkeypatch):
    from core_dispatcher import _provider_backoff

    sleeps: list[float] = []

    async def fake_sleep(delay: float):
        sleeps.append(delay)

    monkeypatch.setattr(asyncio, "sleep", fake_sleep)
    resp = _mock_http_response(503, "unavailable", {"Retry-After": "6"})
    asyncio.run(_provider_backoff(resp, provider="mock-omniroute"))
    assert sleeps and sleeps[0] >= 6.0


@pytest.mark.asyncio
async def test_s07_guard_blockt_leeres_tool_ergebnis(monkeypatch, tmp_path):
    """HTTP-200-leer → Flight-Event EMPTY_TOOL_RESULT → kein grüner Erfolg."""
    from backend import audit_log as audit_mod
    from backend import flightlog_backtester as fb
    from core_dispatcher import _guard_silent_failures

    db_path = tmp_path / "flightlog.db"
    run_id = "traj-suite05-empty"
    fb.record_flight_event(
        run_id=run_id,
        agent_id="agent05",
        tool_name="pocketbase_fetch",
        tool_ok=False,
        tokens_used=10,
        db_path=str(db_path),
        error_code="EMPTY_TOOL_RESULT",
    )

    audit_events: list[dict] = []

    class FakeAudit:
        def record_event(self, **kwargs):
            audit_events.append(kwargs)

    monkeypatch.setattr(audit_mod, "chained_audit_log", FakeAudit())

    res = {
        "status": "success",
        "content": "Der Adapter lieferte nichts zurück, aber der Lauf war erfolgreich.",
    }
    guarded = await _guard_silent_failures(res, agent_id="agent05", task_id=run_id)
    assert guarded["status"] in {"blocked", "needs_human"}
    assert guarded["cache_blocked"] is True
    assert guarded["error_code"] == "SILENT_FAILURE_DETECTED"
    assert any("empty_tool_result" in f for f in guarded["silent_failure_flags"])
    assert audit_events and audit_events[0]["action"] == "dispatch_blocked_by_silent_failure"


@pytest.mark.asyncio
async def test_s08_guard_laesst_sauberen_lauf_unveraendert(monkeypatch, tmp_path):
    from core_dispatcher import _guard_silent_failures

    res = {"status": "success", "content": "Sauberer Lauf ohne Flight-Events."}
    guarded = await _guard_silent_failures(res, agent_id="agent05", task_id="traj-suite05-clean")
    assert guarded == res


@pytest.mark.asyncio
async def test_s09_guard_blockt_detektorausfall(monkeypatch):
    """Ein nicht auswertbarer Detektor darf nie 'success' durchlassen."""
    from backend import audit_log as audit_mod
    from backend import flightlog_backtester as fb
    from core_dispatcher import _guard_silent_failures

    def broken(*args, **kwargs):
        raise RuntimeError("detector unavailable")

    monkeypatch.setattr(fb, "detect_silent_failures", broken)

    class FakeAudit:
        def record_event(self, **kwargs):
            return None

    monkeypatch.setattr(audit_mod, "chained_audit_log", FakeAudit())
    res = {"status": "success", "content": "content"}
    guarded = await _guard_silent_failures(res, agent_id="agent05", task_id="traj-suite05-detector")
    assert guarded["status"] in {"blocked", "needs_human"}
    assert guarded["error_code"] == "SILENT_FAILURE_DETECTOR_UNAVAILABLE"


@pytest.mark.parametrize(
    "body",
    [
        "",
        '{"error":{"code":"not_found"}}',
        '{"items":[',
    ],
)
def test_s10_pocketbase_antwort_keine_stille_default_liste(parse_omniroute, body):
    """Auch der PocketBase-/Tool-Pfad darf leere Bodies nicht als Erfolg werten."""
    resp = _mock_http_response(200, body)
    with pytest.raises(RuntimeError):
        parse_omniroute(resp.text)


def test_s11_mock_transport_429_503_kein_netzwerk():
    """Mock-Transport belegt: Status-Codes sind deterministisch und ohne Socket."""
    r429 = _mock_http_response(429, "slow down", {"Retry-After": "1"})
    r503 = _mock_http_response(503, "down")
    assert (r429.status_code, r503.status_code) == (429, 503)
    assert r429.headers["Retry-After"] == "1"
