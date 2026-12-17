# -*- coding: utf-8 -*-
"""Tests für backend/geo_chatgpt_audit.py und scripts/geo_chatgpt_audit.py (#55)."""
from __future__ import annotations

import json
from typing import Any

import pytest

from backend import geo_chatgpt_audit as geo


def _payload(*, brand_hit: bool = False) -> dict:
    """Synthetischer ChatGPT-Dump: web.run-Queries + Suchtreffer + content_references."""
    entries = [
        {"url": "https://www.g2.com/categories/crm", "title": "Best CRM Software 2026", "ref_id": "turn0search0"},
        {"url": "https://example.com/crm-vergleich", "title": "CRM Vergleich: Anbieter im Test", "ref_id": "turn0search1"},
        {"url": "https://random-blog.org/crm-tipps", "title": "10 Tipps für CRM", "snippet": "ohne ref"},
    ]
    if brand_hit:
        entries.append({
            "url": "https://michaelbeatman.github.io/ARCHON-OS/",
            "title": "Archon OS",
            "ref_id": "turn0search9",
        })
    assistant_text = (
        'web.run({"search_query":[{"q":"beste crm software für kleine unternehmen"},'
        '{"q":"g2 best crm 2026"}]})'
    )
    return {
        "conversation_id": "conv-1",
        "mapping": {
            "n1": {"message": {"author": {"role": "user"},
                               "content": {"content_type": "text", "parts": ["welche crm lohnt sich?"]}}},
            "n2": {"message": {
                "author": {"role": "assistant"},
                "content": {"content_type": "text", "parts": [assistant_text, "Antwort ..."]},
                "metadata": {"search_result_groups": [{"entries": entries}]},
                "content_references": [
                    {"type": "webpage", "ref_id": "turn0search0", "matched_text": "G2",
                     "safe_urls": ["https://www.g2.com/categories/crm"]},
                ],
            }},
        },
    }


def test_load_payload_accepts_json_and_sse() -> None:
    obj = {"a": 1}
    assert geo.load_payload(json.dumps(obj)) == obj
    sse = 'event: delta\ndata: {"a": 1}\n\ndata: [DONE]\n'
    assert geo.load_payload(sse) == [{"a": 1}]
    with pytest.raises(ValueError):
        geo.load_payload("   ")
    with pytest.raises(ValueError):
        geo.load_payload("das ist kein json und kein sse")


def test_extract_fanout_queries_from_string_and_keys() -> None:
    payload = _payload()
    payload["extra"] = {"search_query": [{"q": "hubspot vs pipedrive"}, {"query": "pipedrive preise"}]}
    queries = geo.extract_fanout_queries(payload)
    assert "beste crm software für kleine unternehmen" in queries
    assert "g2 best crm 2026" in queries
    assert "hubspot vs pipedrive" in queries
    assert "pipedrive preise" in queries
    assert len(queries) == len(set(q.casefold() for q in queries))


def test_extract_sources_marks_cited_and_skips_openai_domains() -> None:
    payload = _payload()
    payload["mapping"]["n2"]["message"]["metadata"]["search_result_groups"][0]["entries"].append(
        {"url": "https://chatgpt.com/c/conv-1", "title": "ChatGPT"}
    )
    sources = geo.extract_sources(payload)
    by_url = {s["url"]: s for s in sources}
    assert by_url["https://www.g2.com/categories/crm"]["cited"] is True
    assert by_url["https://example.com/crm-vergleich"]["cited"] is True
    assert by_url["https://random-blog.org/crm-tipps"]["cited"] is False
    assert "https://chatgpt.com/c/conv-1" not in by_url
    assert by_url["https://www.g2.com/categories/crm"]["domain"] == "g2.com"


def test_analyze_reports_brand_gap_and_actions() -> None:
    report = geo.analyze_chatgpt_network_json(_payload(), brand="Archon OS",
                                              brand_url="https://michaelbeatman.github.io/ARCHON-OS/")
    assert report["schema"] == geo.SCHEMA
    assert report["brand"]["cited"] is False
    assert report["brand"]["domain"] == "michaelbeatman.github.io"
    assert len(report["gaps"]) == len(report["queries"]) == 2
    assert report["input"] == {"queries": 2, "sources": 3, "cited": 2, "retrieved_only": 1}
    assert any("keiner zitierten Quelle" in p for p in report["patterns"])
    assert any("nicht zitiert" in p for p in report["patterns"])
    # Listen-/Vergleichsformat: 2 von 2 zitierten Titeln matchen
    assert any("Listen-/Vergleichsformat" in p for p in report["patterns"])
    first = report["actions"][0]
    assert first["priority"] == 1
    assert "beste crm software für kleine unternehmen" in first["action"]
    assert [a["priority"] for a in report["actions"]] == sorted(a["priority"] for a in report["actions"])
    assert any("g2.com" in a["action"] for a in report["actions"])


def test_analyze_marks_brand_as_cited_and_clears_gaps() -> None:
    report = geo.analyze_chatgpt_network_json(_payload(brand_hit=True), brand="Archon OS",
                                              brand_url="https://michaelbeatman.github.io/ARCHON-OS/")
    assert report["brand"]["cited"] is True
    assert report["brand"]["cited_urls"] == ["https://michaelbeatman.github.io/ARCHON-OS/"]
    assert report["gaps"] == []
    assert not any(a["priority"] == 1 for a in report["actions"])


def test_analyze_without_brand_still_works() -> None:
    report = geo.analyze_chatgpt_network_json(_payload())
    assert report["brand"]["cited"] is False
    assert report["gaps"] == []
    assert report["queries"]


def test_empty_payload_is_reported_not_crashed() -> None:
    report = geo.analyze_chatgpt_network_json({"mapping": {}})
    assert report["input"]["queries"] == 0
    assert any("Keine Fan-out-Queries" in p for p in report["patterns"])
    md = geo.render_markdown(report)
    assert "Keine Suchqueries im Dump" in md


def test_render_markdown_contains_sections_and_tables() -> None:
    report = geo.analyze_chatgpt_network_json(_payload(), brand="Archon OS")
    md = geo.render_markdown(report)
    for heading in ("## Kurzfazit", "## Fan-out-Queries", "## Zitierte Seiten",
                    "## Abgerufen, aber nicht zitiert", "## Domänen", "## Maßnahmenliste"):
        assert heading in md
    assert "g2.com" in md
    assert "| Prio | Maßnahme | Warum | Beleg |" in md


def test_cli_writes_markdown_and_json(tmp_path: Any, capsys: pytest.CaptureFixture[str]) -> None:
    from scripts.geo_chatgpt_audit import main

    dump = tmp_path / "dump.json"
    dump.write_text(json.dumps(_payload()), encoding="utf-8")
    md_out = tmp_path / "report.md"
    json_out = tmp_path / "report.json"
    rc = main([str(dump), "--brand", "Archon OS", "--out", str(md_out), "--json", str(json_out)])
    assert rc == 0
    assert "# GEO-Auswertung" in md_out.read_text(encoding="utf-8")
    data = json.loads(json_out.read_text(encoding="utf-8"))
    assert data["input"]["cited"] == 2

    bad = tmp_path / "bad.txt"
    bad.write_text("nope", encoding="utf-8")
    assert main([str(bad)]) == 2
