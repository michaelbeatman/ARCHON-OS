# -*- coding: utf-8 -*-
"""Unit- und Router-Tests fuer den Watchdog Free-Tier-Radar (5 Quellen, 5 Stufen)."""

from __future__ import annotations

import datetime
import json
from typing import Any, Dict

from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend import free_tier_radar as ftr


# Relative Testdaten: Die Tier-Klassifikation haengt am Alter zum Scan-
# Zeitpunkt (fresh_drop <= 14 Tage). Feste Kalenderdaten altern aus der
# Fresh-Grenze heraus (Zeitbombe, z. B. 2026-11-26 am 2026-12-11).
_SAMPLE_NOW = datetime.datetime.now(tz=datetime.timezone.utc)


def _days_ago(days: int) -> str:
    return (_SAMPLE_NOW - datetime.timedelta(days=days)).strftime("%Y-%m-%d")


def _sample_opencode_payload() -> Dict[str, Any]:
    return {
        "object": "list",
        "data": [
            {
                "id": "seaglass-alpha-free",
                "name": "Seaglass Alpha Free",
                "description": "Stealth reasoning model, free for a limited time",
                "release_date": _days_ago(5),
                "open_weights": False,
                "limit": {"context": 1048576, "output": 131072},
                "capabilities": {"tools": {"supported": True}, "reasoning": {"supported": True}},
                "modalities": {"input": ["text"], "output": ["text"]},
                "cost": {"text": {"input": {"price": 0}, "output": {"price": 0}}},
                "api": {"chat-completions": {"base_url": "https://opencode.ai/inference/openai/v1"}},
            },
            {
                "id": "iceman-free",
                "name": "Iceman Free",
                "description": "Stealth model, free for a limited time",
                "release_date": _days_ago(25),
                "limit": {"context": 262144, "output": 131072},
                "capabilities": {"tools": {"supported": True}, "reasoning": {"supported": True}},
                "cost": {"text": {"input": {"price": 0}, "output": {"price": 0}}},
            },
            {
                "id": "hy4-flash-free",
                "name": "Hy4 flash Free",
                "description": "Tencent lower-cost Hy4 tier for everyday agent tasks",
                "release_date": _days_ago(15),
                "open_weights": False,
                "limit": {"context": 1048576, "output": 65536},
                "capabilities": {"tools": {"supported": True}, "reasoning": {"supported": True}},
                "modalities": {"input": ["text", "image/png"], "output": ["text"]},
                "cost": {"text": {"input": {"price": 0}, "output": {"price": 0}}},
                "api": {"chat-completions": {"base_url": "https://opencode.ai/inference/openai/v1"}},
            },
            {
                "id": "paid-model",
                "name": "Paid Model",
                "limit": {"context": 128000},
                "cost": {"text": {"input": {"price": 1.5}, "output": {"price": 6.0}}},
            },
        ],
    }


def _sample_vercel_payload() -> Dict[str, Any]:
    return {
        "data": [
            {
                "id": "nvidia/nemotron-3.5-lightning-free",
                "name": "Nemotron 3.5 Lightning Free",
                "description": "Fast NVIDIA model on Vercel Gateway",
                "context_window": 1000000,
                "max_tokens": 32768,
                "released": 1786452751,
                "tags": ["tool-use", "reasoning"],
                "pricing": {"input": "0", "output": "0"},
            },
            {
                "id": "stealth/glyph-cluster",
                "name": "Glyph Cluster",
                "description": "Anonymous reasoning model",
                "context_window": 256000,
                "released": 1791331200,
                "tags": ["tool-use", "reasoning"],
                "pricing": {"input": "0", "output": "0"},
            },
            {
                "id": "reflection/beam",
                "name": "Beam 1.0",
                "context_window": 1048576,
                "pricing": {"input": "0", "output": "0", "varies_by_provider": True},
            },
        ]
    }


def _sample_openrouter_payload() -> Dict[str, Any]:
    return {
        "data": [
            {
                "id": "nvidia/nemotron-3.5-super-vl:free",
                "name": "NVIDIA: Nemotron 3.5 Super VL (free)",
                "description": "Shared free pool model",
                "context_length": 1000000,
                "created": 1792076662,
                "pricing": {"prompt": "0", "completion": "0"},
                "supported_parameters": ["tools", "reasoning"],
                "top_provider": {"max_completion_tokens": 32768},
                "architecture": {"input_modalities": ["text", "image"]},
            },
            {
                "id": "anthropic/claude-paid",
                "name": "Paid Claude",
                "context_length": 200000,
                "pricing": {"prompt": "0.000003", "completion": "0.000015"},
            },
        ]
    }


def _sample_kilo_payload() -> Dict[str, Any]:
    return {
        "data": [
            {
                "id": "reflection/beam-free",
                "name": "Reflection: Beam 1.0 (Free)",
                "description": "Kilo exclusive free model",
                "context_length": 1048576,
                "created": 1792108800,
                "pricing": {"prompt": "0", "completion": "0"},
                "supported_parameters": ["tools", "reasoning"],
            },
            {
                "id": "nvidia/nemotron-3.5-super-vl:free",
                "name": "Mirrored OpenRouter Free",
                "context_length": 1000000,
                "pricing": {"prompt": "0", "completion": "0"},
            },
        ]
    }


def _sample_aipromonow_html() -> str:
    promo_live = {
        "id": "promo_1",
        "slug": "opper-kolibri-free",
        "title": "Aleph Alpha Kolibri 1.1 Free on Opper, $0 Input and Output",
        "content": "Free on Opper AI gateway for launch week with 256K context.",
        "startsAt": "2026-11-30",
        "expiresAt": "2099-12-31",
        "state": "live",
    }
    promo_expired = {
        "id": "promo_2",
        "slug": "old-expired-promo",
        "title": "Expired Free API Promo",
        "content": "$0 API free",
        "startsAt": "2026-10-01",
        "expiresAt": "2026-10-15",
        "state": "live",
    }
    promo_black_friday = {
        "id": "promo_3",
        "slug": "grok-bf-discount",
        "title": "Grok Premium Black Friday, $30 for two months",
        "content": "50% off Black Friday sale",
        "startsAt": "2026-11-25",
        "expiresAt": "2026-12-05",
        "state": "live",
    }
    raw_json = json.dumps([promo_live, promo_expired, promo_black_friday]).replace('"', '\\"')
    return f'<html><script>self.__next_f.push([1,"{raw_json}"])</script></html>'


def test_parsers_classify_all_five_tiers_and_filter_promos():
    now_dt = _SAMPLE_NOW

    oc = ftr.parse_opencode_zen_models(_sample_opencode_payload(), now_dt)
    assert len(oc) == 3
    by_id = {m["model_id"]: m for m in oc}
    # 5 Tage alt -> fresh_drop + is_codename=True
    assert by_id["seaglass-alpha-free"]["tier"] == "fresh_drop"
    assert by_id["seaglass-alpha-free"]["is_codename"] is True
    assert by_id["seaglass-alpha-free"]["days_since_release"] == 5
    # 25 Tage alt -> codename_test (nicht faelschlicherweise fresh_drop)
    assert by_id["iceman-free"]["tier"] == "codename_test"
    assert by_id["iceman-free"]["is_codename"] is True
    # 15 Tage alt, benannt -> gateway_exclusive
    assert by_id["hy4-flash-free"]["tier"] == "gateway_exclusive"
    assert by_id["hy4-flash-free"]["is_codename"] is False

    vc = ftr.parse_vercel_gateway_models(_sample_vercel_payload(), now_dt)
    vc_by_id = {m["model_id"]: m for m in vc}
    assert set(vc_by_id.keys()) == {"nvidia/nemotron-3.5-lightning-free", "stealth/glyph-cluster"}
    assert vc_by_id["stealth/glyph-cluster"]["tier"] == "codename_test"
    assert vc_by_id["nvidia/nemotron-3.5-lightning-free"]["tier"] == "gateway_exclusive"

    or_models = ftr.parse_openrouter_models(_sample_openrouter_payload(), now_dt)
    assert len(or_models) == 1
    assert or_models[0]["tier"] == "shared_pool"

    kilo_models = ftr.parse_kilo_gateway_models(
        _sample_kilo_payload(),
        now_dt,
        openrouter_free_ids={m["model_id"] for m in or_models},
    )
    assert [m["model_id"] for m in kilo_models] == ["reflection/beam-free"]

    promos = ftr.parse_aipromonow_html(_sample_aipromonow_html(), now_dt)
    # Abgelaufene und Black-Friday-Rabatte werden herausgefiltert
    assert [p["model_id"] for p in promos] == ["opper-kolibri-free"]
    assert promos[0]["tier"] == "curated_promo"
    assert promos[0]["expires_at"] == "2099-12-31"
    assert promos[0]["context_length"] == 256 * 1024


def test_scan_diff_tracks_new_drops_removed_promos_and_notifies_ceo_only(tmp_path, monkeypatch):
    state_file = str(tmp_path / "free_tier_radar.json")
    notifications = []

    def _fake_notify(items):
        notifications.append(items)
        return {"submitted": True}

    monkeypatch.setattr(ftr, "_notify_new_free_tiers", _fake_notify)

    oc_v1 = _sample_opencode_payload()
    vc_v1 = _sample_vercel_payload()
    kilo_v1 = _sample_kilo_payload()
    or_v1 = _sample_openrouter_payload()
    html_v1 = _sample_aipromonow_html()

    def _html_v1(_u: str, _t: float = 15.0) -> str:
        return html_v1

    def fetch_json_v1(url: str, timeout: float = 15.0):
        if "opencode.ai" in url:
            return oc_v1
        if "vercel.sh" in url:
            return vc_v1
        if "kilo.ai" in url:
            return kilo_v1
        return or_v1

    res1 = ftr.run_free_tier_scan(
        force=True,
        state_file=state_file,
        fetcher=fetch_json_v1,
        html_fetcher=_html_v1,
    )
    assert res1["status"] == "success"
    assert res1["counts"]["fresh_drop"] >= 1
    assert res1["counts"]["curated_promo"] == 1
    assert res1["counts"]["codename_test"] >= 2
    assert res1["counts"]["shared_pool"] == 1
    assert res1["new_drops_count"] == 0
    assert notifications == []

    # Zweiter Scan: hy4-flash-free entfernt, neues fresh_drop + neues shared_pool hinzugefuegt
    oc_v2 = {
        "data": [
            oc_v1["data"][0],
            oc_v1["data"][1],
            {
                "id": "nova-drop-free",
                "name": "Nova Drop Free",
                "description": "Brand new launch preview",
                "release_date": datetime.datetime.now(tz=datetime.timezone.utc).strftime("%Y-%m-%d"),
                "limit": {"context": 512000, "output": 32000},
                "capabilities": {"tools": {"supported": True}},
                "cost": {"text": {"input": {"price": 0}, "output": {"price": 0}}},
            },
        ]
    }
    or_v2 = {
        "data": or_v1["data"] + [
            {
                "id": "vendor/shared-small:free",
                "name": "Shared Small (free)",
                "context_length": 128000,
                "pricing": {"prompt": "0", "completion": "0"},
            }
        ]
    }

    def fetch_json_v2(url: str, timeout: float = 15.0):
        if "opencode.ai" in url:
            return oc_v2
        if "vercel.sh" in url:
            return vc_v1
        if "kilo.ai" in url:
            return kilo_v1
        return or_v2

    res2 = ftr.run_free_tier_scan(
        force=True,
        state_file=state_file,
        fetcher=fetch_json_v2,
        html_fetcher=_html_v1,
    )
    assert res2["new_drops_count"] == 2
    assert res2["notified_count"] == 1
    assert [m["model_id"] for m in notifications[0]] == ["nova-drop-free"]
    assert "hy4-flash-free" in [r["model_id"] for r in res2["removed_recently"]]


def test_watchdog_router_free_tier_endpoints_and_rbac(tmp_path, monkeypatch):
    from archon.routers import watchdog as wd_router

    state_file = str(tmp_path / "ft_api.json")
    monkeypatch.setattr(ftr, "STATE_FILE", state_file)

    app = FastAPI()
    app.include_router(wd_router.router)
    client = TestClient(app)

    r_get = client.get("/api/v1/watchdog/free-tier")
    assert r_get.status_code == 200
    assert r_get.json()["never_scanned"] is True

    # Fail-closed ohne Auth
    from backend.auth_service import auth_service

    monkeypatch.setattr(auth_service, "is_auth_enabled", lambda: True)
    r_unauth = client.post("/api/v1/watchdog/free-tier/config", json={"interval_minutes": 180})
    assert r_unauth.status_code in (401, 403, 503)

    app.dependency_overrides[wd_router._forbid_viewer_writes] = lambda: None
    monkeypatch.setattr(wd_router, "_require_admin", lambda req: None)

    r_cfg = client.post(
        "/api/v1/watchdog/free-tier/config",
        json={"interval_minutes": 180, "sources": {"vercel_gateway": False, "aipromonow": True}},
    )
    assert r_cfg.status_code == 200
    cfg = r_cfg.json()["config"]
    assert cfg["interval_minutes"] == 180
    assert cfg["sources"]["vercel_gateway"] is False
    assert cfg["sources"]["aipromonow"] is True
