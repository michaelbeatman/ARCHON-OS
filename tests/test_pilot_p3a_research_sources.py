"""Pilot Paket 3a: verlaessliche Suchwege, ohne Netzwerk getestet."""
from __future__ import annotations

import json
import urllib.error

import pytest

import research_engine as base
import research_engine_v2 as engine
from backend import research_web_search as ws


@pytest.fixture
def audits(monkeypatch):
    import backend.llm_egress_guard as guard

    calls = []
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-or-test")
    monkeypatch.setattr(guard, "enforce_egress_firewall_for_url", lambda *a, **k: {"allowed": True})
    monkeypatch.setattr(guard, "audit_dispatch_sync", lambda **k: calls.append(k) or {})
    return calls


def _answer(cost=0.0072):
    cites = [
        {"url": "https://www.beispiel.de/mandeln", "title": "Mandeln", "content": "Zucker karamellisiert."},
        {"url": "/go/v1/x", "title": "kaputt"},
        {"url": "https://markt.example/geschichte", "title": "Markt"},
    ]
    return {
        "choices": [{"message": {"content": "x", "annotations": [
            {"type": "url_citation", "url_citation": c} for c in cites]}}],
        "usage": {"cost": cost} if cost is not None else {},
    }


def test_query_variants_get_shorter():
    assert ws.query_variants("Gebrannte Mandeln vom Weihnachtsmarkt") == [
        "Gebrannte Mandeln vom Weihnachtsmarkt", "Gebrannte Mandeln Weihnachtsmarkt", "Gebrannte Mandeln"]
    assert ws.query_variants("Warum riecht Weihnachten nach Zimt?")[-1] == "Weihnachten Zimt"
    assert ws.query_variants("") == []


def test_wikipedia_falls_back_to_shorter_query():
    asked = []

    def search(query, lang="de", max_results=3):
        asked.append((lang, query))
        return [{"title": query}] if query == "Gebrannte Mandeln" else []

    meter = {}
    assert ws.wikipedia_with_fallback(search, "Gebrannte Mandeln vom Weihnachtsmarkt", 3, meter)
    assert asked[-1] == ("de", "Gebrannte Mandeln") and not meter.get("warnings")


def test_web_search_returns_sources_cost_and_audit(audits, monkeypatch):
    sent = {}
    monkeypatch.setattr("utils.safe_http.safe_http_json", lambda url, **k: sent.update(k["payload"]) or _answer())
    meter = {}
    hits = ws.search_openrouter_web("Gebrannte Mandeln", meter=meter)
    assert [h["domain"] for h in hits] == ["beispiel.de", "markt.example"]
    assert meter["cost_usd"] == pytest.approx(0.0072)
    assert sent["plugins"] == [{"id": "web", "engine": "exa", "max_results": 5}]
    assert audits[0]["completed"] is True


def test_web_search_failure_is_visible_warning(audits, monkeypatch):
    def boom(url, **k):
        raise urllib.error.HTTPError(url, 402, "Payment Required", None, None)

    monkeypatch.setattr("utils.safe_http.safe_http_json", boom)
    meter = {}
    assert ws.search_openrouter_web("Zimt", meter=meter) == []
    assert "402" in meter["warnings"][0] and audits[0]["completed"] is False


def test_missing_key_and_missing_cost_are_visible(audits, monkeypatch):
    monkeypatch.setattr("utils.safe_http.safe_http_json", lambda url, **k: _answer(cost=None))
    meter = {}
    assert ws.search_openrouter_web("Zimt", meter=meter)
    assert "Kosten" in meter["warnings"][0]
    monkeypatch.setattr(ws, "_openrouter_key", lambda: "")
    meter = {}
    assert ws.search_openrouter_web("Zimt", meter=meter) == []
    assert "Schluessel" in meter["warnings"][0]


def test_sentences_blocked_by_privacy_check_are_removed():
    meter = {}
    kept = ws.drop_blocked_sentences([
        {"title": "Mandel", "snippet": "Mandeln sind Steinfruechte. Fettgehalt: 54 g. Sie schmecken suess."},
        {"title": "Nur Zahl", "snippet": "Zuckergehalt 45 g."},
        {"title": "Harmlos", "snippet": "Zimt duftet."},
    ], meter)
    assert [s["title"] for s in kept] == ["Mandel", "Harmlos"]
    assert kept[0]["snippet"] == "Mandeln sind Steinfruechte. Sie schmecken suess."
    assert "2 Textstellen" in meter["warnings"][0]


def test_youtube_examples_sorted_by_views(monkeypatch):
    def video(vid, title, views):
        return {"videoRenderer": {"videoId": vid, "title": {"runs": [{"text": title}]},
                                  "viewCountText": {"simpleText": views}}}

    page = "var ytInitialData = " + json.dumps(
        {"c": [video("a", "Klein", "12 Aufrufe"), video("b", "Gross", "1.234.567 Aufrufe")]}) + ";</script>"
    monkeypatch.setattr("utils.safe_http.safe_http_request", lambda url, **k: (200, {}, page.encode()))
    examples = ws.youtube_hook_examples("Gebrannte Mandeln")
    assert [e["title"] for e in examples] == ["Gross", "Klein"]
    text = ws.format_hook_examples(examples)
    assert "Gross (1.234.567 Aufrufe)" in text and "keine Tatsachenquelle" in text


def test_mission_uses_web_once_and_reports_cost(audits, monkeypatch):
    searches = []
    monkeypatch.setattr("utils.safe_http.safe_http_json", lambda url, **k: searches.append(url) or _answer())
    monkeypatch.setattr(base, "search_wikipedia", lambda *a, **k: [])
    monkeypatch.setattr(engine, "scrape_page", lambda *a, **k: ("", ""))
    monkeypatch.setattr(engine, "reflect", lambda *a, **k: {"sufficient": False, "queries": ["mehr"]})
    monkeypatch.setattr(ws, "youtube_hook_examples", lambda *a, **k: [{"title": "T", "views": 1, "url": ""}])
    res = engine.run_research_mission_v2(
        "Mandeln", engines=["openrouter_web", "wikipedia", "youtube_hooks"],
        llm_call=lambda *a, **k: {"status": "success", "content": "Fakt [1]"})
    assert res["status"] == "success" and res["unique_domains"] == 2
    assert len(searches) == 1, "Folgerunden duerfen keine weitere bezahlte Suche ausloesen"
    assert res["search_cost_usd"] == pytest.approx(0.0072)
    assert res["hook_examples"] and "Wikipedia lieferte keine Treffer." in res["search_warnings"]
