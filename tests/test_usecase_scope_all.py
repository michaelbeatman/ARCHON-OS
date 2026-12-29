"""Reiter „Alle“: Merkliste und Archiv zusammen, ohne Doppelte und ohne Verworfene."""

from archon.routers import usecase_catalog as uc


def _query(scope):
    return uc.api_query(scope=scope, limit=200, offset=0, source="", category="", min_rating=0, min_evidence=0, q="")


def test_scope_all_merges_both_lists(monkeypatch):
    state = {"shortlist_ids": ["a", "b"], "archive_ids": ["b", "c", "d"], "discarded_ids": ["d"], "rating_overrides": {}, "sources": []}
    monkeypatch.setattr(uc, "_load_state", lambda: state)
    monkeypatch.setattr(uc, "_all_entries", lambda _state: {i: {"id": i, "name": i} for i in "abcd"})
    assert [e["id"] for e in _query("all")["items"]] == ["a", "b", "c"]
    assert [e["id"] for e in _query("shortlist")["items"]] == ["a", "b"]
