"""Funde auf Deutsch nur mit Gratis- oder lokalem Modell; Stichwörter je Quelle."""

import asyncio

import pytest

from backend import internet_watchdog, model_routing, watchdog_digest


def _route(model, provider="openrouter"):
    return lambda task: {"task": task, "provider": provider, "model": model}


def test_paid_model_is_refused(monkeypatch):
    monkeypatch.setattr(model_routing, "resolve", _route("anthropic/claude"))
    with pytest.raises(watchdog_digest.NoFreeModel):
        watchdog_digest.free_route()
    monkeypatch.setattr(model_routing, "resolve", _route("llama3", "ollama"))
    assert watchdog_digest.free_route()["model"] == "llama3"


def test_titles_are_translated_once(monkeypatch, tmp_path):
    monkeypatch.setattr(watchdog_digest, "WORKSPACE_DIR", str(tmp_path))
    calls = []

    async def ask(system, user):
        calls.append(user)
        return 'Hier: ["Eins", "Zwei"]'

    monkeypatch.setattr(watchdog_digest, "_ask", ask)
    items = [{"id": "a", "title": "One"}, {"id": "b", "title": "Two"}]
    assert asyncio.run(watchdog_digest.translate_titles(items))["b"]["title_de"] == "Zwei"
    asyncio.run(watchdog_digest.translate_titles(items))
    assert len(calls) == 1


def test_search_feed_becomes_news_search():
    assert internet_watchdog.feed_url_for("search_feed", "Neubau KfW").startswith("https://news.google.com/rss/search?q=Neubau%20KfW")
    assert internet_watchdog.feed_url_for("rss", "https://x.de/feed") == "https://x.de/feed"


def test_free_only_drops_paid_fallbacks():
    from backend.router_steps import FREE_ONLY, free_candidates

    chain = ["a/model:free", "deepseek/deepseek-chat", "openai/gpt-4o-mini"]
    assert free_candidates("openrouter", chain) == chain
    token = FREE_ONLY.set(True)
    try:
        assert free_candidates("openrouter", chain) == ["a/model:free"]
        assert free_candidates("local", ["llama3"]) == ["llama3"]
        with pytest.raises(RuntimeError):
            free_candidates("openrouter", ["openai/gpt-4o-mini"])
    finally:
        FREE_ONLY.reset(token)


def test_own_idea_waits_on_the_side_track(monkeypatch, tmp_path):
    from backend import topic_suggestions

    monkeypatch.setattr(topic_suggestions, "STATE_FILE", tmp_path / "themen.json")
    first = topic_suggestions.add_idea("Schlamm am Auto", "Erfindung", "https://youtu.be/x", "Winter")
    assert topic_suggestions.add_idea("schlamm am auto", "", "", "") == first
    parked = topic_suggestions.overview()["parked"]
    assert [i["topic"] for i in parked] == ["Schlamm am Auto"]
    assert parked[0]["links"] == [{"title": "Erfindung", "url": "https://youtu.be/x"}]
