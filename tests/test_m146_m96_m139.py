"""Tests für M146 (Provider-Status-Endpoint ohne Secrets) & M139 (SQLite + FTS5 Projekt-Index)."""
from __future__ import annotations

from archon.routers.llm_providers import get_profile_provider_status
from backend.project_index import OperationsProjectIndex


def test_m146_profile_provider_status_returns_booleans_never_secrets(monkeypatch):
    dummy_val = "test-provider-credential-placeholder-98765"
    monkeypatch.setenv("OPENROUTER_API_KEY", dummy_val)
    res = get_profile_provider_status("default")
    assert res["status"] == "ok"
    provs = res["providers"]
    assert provs["openrouter"]["configured"] is True
    assert provs["ollama"]["is_local"] is True
    assert provs["bitnet"]["is_local"] is True
    # Ensure secret value is NEVER leaked anywhere in response
    assert dummy_val not in str(res)


def test_katalog_nennt_nur_eigenen_rechner_lokal(monkeypatch):
    """OmniRoute vermittelt an Cloud-Modelle und darf keine Lokal-Plakette bekommen."""
    from archon.routers import llm_providers

    monkeypatch.setattr(llm_providers, "get_llm_prices", lambda refresh=0: {"prices": {}})
    lokal = {
        provider: llm_providers.api_get_models_catalog(provider)["local_dsgvo"]
        for provider in ("omniroute", "openrouter", "ollama")
    }
    assert lokal == {"omniroute": False, "openrouter": False, "ollama": True}


def test_m139_project_index_fts5_search_pagination_and_vault_sync(tmp_path):
    idx = OperationsProjectIndex(db_path=tmp_path / "ops_test.db")

    # Sync from simulated Obsidian vault
    vault = tmp_path / "vault"
    p1 = vault / "01_PROJEKTE" / "archon_zero_egress"
    (p1 / "03_Endprodukte").mkdir(parents=True)
    (p1 / "03_Endprodukte" / "audit_report.pdf").write_text("pdf", encoding="utf-8")
    (p1 / "README.md").write_text("Zero-Egress Datenschutz Audit für KMU", encoding="utf-8")

    p2 = vault / "01_PROJEKTE" / "marketing_campaign"
    p2.mkdir(parents=True)
    (p2 / "README.md").write_text("LinkedIn und YouTube Kampagne Q4", encoding="utf-8")

    sync_res = idx.sync_vault_projects(vault)
    assert sync_res["indexed"] == 2

    # FTS5 query matches exact project
    fts_res = idx.query_projects(q="Zero-Egress")
    assert fts_res["total"] == 1
    assert fts_res["items"][0]["project_id"] == "archon_zero_egress"
    assert fts_res["items"][0]["deliverable_count"] == 1

    # Pagination works cleanly
    page1 = idx.query_projects(limit=1, offset=0)
    page2 = idx.query_projects(limit=1, offset=1)
    assert page1["total"] == 2
    assert len(page1["items"]) == 1
    assert len(page2["items"]) == 1
    assert page1["items"][0]["project_id"] != page2["items"][0]["project_id"]
