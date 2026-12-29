"""Feed-Leser und API-Finder laufen ueber die echte ARCX-Laufzeit, ohne Netzzugriff."""
from __future__ import annotations

import json
import urllib.error
from email.message import Message

import pytest

from backend.arcx_api_finder import describe
from backend.arcx_feed_reader import feed_url, parse_feed
from backend.arcx_runtime import _load_manifest_by_id, execute_aex_plugin
from backend.delegation_isolation import PolicyEngine

ATOM = ('<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Neues Modell</title>'
        '<link href="https://youtu.be/abc"/><published>2026-12-28T10:00:00Z</published></entry></feed>')
RSS = ('<?xml version="1.0" encoding="UTF-8"?><rss><channel><item><title>Erster</title><link>https://a.example/1</link></item>'
       '<item><title>Zweiter</title><link>javascript:alert(1)</link></item></channel></rss>')


@pytest.fixture()
def web(monkeypatch):
    """Antworten je Adresse. Unbekannte Adressen liefern 404."""
    pages: dict = {}
    calls: list = []

    def request(url, **kw):
        assert kw["public_only"] is True
        calls.append(url)
        if url not in pages:
            raise urllib.error.HTTPError(url, 404, "Not Found", Message(), None)
        return 200, {}, pages[url].encode("utf-8")

    monkeypatch.setattr("utils.safe_http.safe_http_request", request)
    monkeypatch.setattr("backend.topic_sources.clean_text", lambda text, limit=140: str(text or "")[:limit])
    monkeypatch.setattr("backend.arcx_feed_reader.strict_privacy", lambda: False)
    pages_calls = type("Web", (), {"pages": pages, "calls": calls})
    return pages_calls


@pytest.fixture()
def run(tmp_path, monkeypatch):
    def enabled(aex_id, root_dir=None):
        return _load_manifest_by_id(aex_id).model_copy(update={"enabled": True})

    async def go(aex_id, params):
        with monkeypatch.context() as patch:
            patch.setattr("backend.arcx_runtime._load_manifest_by_id", enabled)
            return await execute_aex_plugin(aex_id, params, {"id": "s"}, artifact_base_dir=tmp_path)

    return go


async def test_feed_leser_liefert_eintraege(web, run):
    web.pages["https://a.example/atom"] = ATOM
    res = await run("feed-reader", {"source_type": "rss", "target": "https://a.example/atom"})
    assert res["status"] == "ok" and "Neues Modell (2026-12-28) https://youtu.be/abc" in res["content"]


def test_rss_ohne_gefaehrliche_links_und_ohne_dtd(web):
    assert [i["url"] for i in parse_feed(RSS, 10)] == ["https://a.example/1", ""]
    assert len(parse_feed(RSS, 1)) == 1
    with pytest.raises(ValueError):
        parse_feed('<!DOCTYPE x [<!ENTITY a "b">]><rss/>', 10)


@pytest.mark.parametrize("kind,target", [
    ("reddit", "LocalLLaMA"), ("youtube_channel", "UCkurz"), ("rss", "http://a.example/feed"), ("rss", "file:///etc/passwd"), ("x", "y")])
def test_unpassende_eingaben(kind, target):
    with pytest.raises(ValueError):
        feed_url(kind, target)


async def test_eingeschleuste_anweisung_faellt_weg(web, run, monkeypatch):
    web.pages["https://a.example/f"] = RSS
    monkeypatch.setattr("backend.topic_sources.clean_text", lambda text, limit=140: "" if text == "Erster" else str(text))
    res = await run("feed-reader", {"source_type": "rss", "target": "https://a.example/f"})
    assert [i["title"] for i in res["items"]] == ["Zweiter"]


async def test_api_finder_prueft_den_inhalt(web, run):
    web.pages["https://a.example/openapi.json"] = json.dumps(
        {"openapi": "3.1.0", "info": {"title": "Shop"}, "paths": {"/orders": {}, "/items": {}}})
    web.pages["https://a.example/swagger.json"] = "<html>Startseite</html>"
    web.pages["https://a.example/sitemap.xml"] = "<urlset><url><loc>x</loc></url></urlset>"
    res = await run("api-finder", {"url": "https://a.example/shop?x=1"})
    assert res["has_api"] and [e["kind"] for e in res["endpoints"]] == ["api", "sitemap"]
    assert "Shop, 2 Pfade" in res["content"]


async def test_api_finder_ohne_treffer(web, run):
    res = await run("api-finder", {"url": "https://a.example"})
    assert res["status"] == "ok" and not res["has_api"] and "Keine API-Beschreibung" in res["content"]
    assert describe('{"paths": 1}') is None and describe("[]") is None


@pytest.mark.parametrize("url", ["http://127.0.0.1:8501", "http://169.254.169.254/", "http://192.168.1.1/", "http://localhost/"])
async def test_eigenes_netz_ist_gesperrt(run, monkeypatch, url):
    """Ohne nachgestelltes Netz: Die vorhandene Sperre greift vor jeder Verbindung."""
    monkeypatch.setattr("backend.arcx_feed_reader.strict_privacy", lambda: False)
    res = await run("api-finder", {"url": url})
    assert res["status"] == "blocked"


@pytest.mark.parametrize("aex_id,params", [
    ("feed-reader", {"source_type": "rss", "target": "https://a.example/f"}), ("api-finder", {"url": "https://a.example"})])
async def test_strenger_datenschutz_und_pfadsperre(web, run, monkeypatch, aex_id, params):
    # Die Pfadsperre des Planers kennt die Eingabenamen und laesst Webadressen durch.
    assert PolicyEngine._enforce_file_jail(f"node_plugin:aex:{aex_id}", params) is None
    monkeypatch.setattr("backend.arcx_feed_reader.strict_privacy", lambda: True)
    assert (await run(aex_id, params))["status"] == "blocked" and not web.calls


def test_ab_werk_aus():
    assert not _load_manifest_by_id("feed-reader").enabled and not _load_manifest_by_id("api-finder").enabled


async def test_website_suche_liefert_die_fundstellen(web, run):
    seite = "https://docs.example.com/.well-known/search"
    web.pages[f"{seite}?q=Wie+gross"] = "# Search results\n## limits.md (score: 1.000)\n64 MiB"
    res = await run("website-search", {"website": "https://Docs.example.com/start", "query": "Wie gross"})
    assert res["status"] == "ok" and "64 MiB" in res["content"] and res["source_url"] == seite
    web.pages[f"{seite}?q=Wie+gross"] = "<!DOCTYPE html><html>Startseite</html>"
    assert (await run("website-search", {"website": "docs.example.com", "query": "Wie gross"}))["error_code"] == "NOT_SUPPORTED"


@pytest.mark.parametrize("website", ["localhost", "127.0.0.1", "http://[::1]/", "a b.de", "intern"])
async def test_website_suche_nimmt_nur_oeffentliche_namen(web, run, website):
    assert (await run("website-search", {"website": website, "query": "Wie gross"}))["error_code"] == "INPUT_INVALID"
