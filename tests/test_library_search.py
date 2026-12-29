"""Bibliothek: Suche im Inhalt, Verweise, keine Zugangsdaten, Fragen nur aus Fundstellen."""

import asyncio
from pathlib import Path

from backend import library_ask, library_search, watchdog_digest


def _vault(tmp_path: Path) -> str:
    (tmp_path / "Projekte").mkdir()
    (tmp_path / "Projekte" / "Marktanalyse.md").write_text("Modulbau kostet 2400 Euro je Quadratmeter. Siehe [[Newsletter Januar|hier]].", encoding="utf-8")
    (tmp_path / "Newsletter_Januar.md").write_text("Rückblick. [[Marktanalyse]]", encoding="utf-8")
    (tmp_path / "API-Keys.md").write_text("Modulbau sk-geheim", encoding="utf-8")
    return str(tmp_path)


def test_search_reads_content_and_skips_secrets(tmp_path):
    root = _vault(tmp_path)
    hits = library_search.search(root, "Quadratmeter Modulbau")
    assert [h["path"] for h in hits] == ["Projekte/Marktanalyse.md"]
    assert "2400" in hits[0]["snippet"]
    assert library_search.search(root, "Modulbau", scope="Agenten") == []


def test_links_and_backlinks(tmp_path):
    root = _vault(tmp_path)
    found = library_search.links(root, "Projekte/Marktanalyse.md")
    assert found["targets"] == {"Newsletter Januar": "Newsletter_Januar.md"}
    assert [b["path"] for b in found["backlinks"]] == ["Newsletter_Januar.md"]


def test_ask_without_hits_uses_no_model(tmp_path, monkeypatch):
    async def forbidden(*_args, **_kwargs):
        raise AssertionError("kein Modellaufruf ohne Fundstelle")

    monkeypatch.setattr(watchdog_digest, "_ask", forbidden)
    result = asyncio.run(library_ask.ask(_vault(tmp_path), "Zebrastreifen Ampelphasen"))
    assert result["answer"] == library_ask.NOTHING and result["sources"] == []


def test_ask_cites_sources(tmp_path, monkeypatch):
    seen = {}

    async def fake(system, user, route=None):
        seen["user"] = user
        return "2400 Euro [1]."

    monkeypatch.setattr(watchdog_digest, "_ask", fake)
    monkeypatch.setattr(library_ask, "reading_route", lambda: {"provider": "ollama", "model": "llama3.2"})
    result = asyncio.run(library_ask.ask(_vault(tmp_path), "Was kostet Modulbau je Quadratmeter?"))
    assert result["local"] is True and result["sources"][0]["path"] == "Projekte/Marktanalyse.md"
    assert "sk-geheim" not in seen["user"]
