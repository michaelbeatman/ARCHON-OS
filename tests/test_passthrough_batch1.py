"""Batch 1: 16 ehemalige PassthroughBody-Handler nutzen typisierte Schemas.

Je Handler ein Happy-Path und ein 422-Negativfall (falscher Typ bzw. ungueltiger
Wert). Unbekannte Zusatzfelder werden wegen extra="ignore" still verworfen.
"""
from __future__ import annotations

from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient


def _make_client(module, *, override_forbid: bool = True):
    app = FastAPI()
    app.include_router(module.router)
    if override_forbid and hasattr(module, "_forbid_viewer_writes"):
        app.dependency_overrides[module._forbid_viewer_writes] = lambda: None
    return TestClient(app)


@pytest.fixture
def theme_client(tmp_path, monkeypatch):
    from archon.routers import theme

    (tmp_path / "themes").mkdir()
    monkeypatch.setattr(theme, "_get_theme_live_file", lambda: str(tmp_path / "theme_live.json"))
    monkeypatch.setattr(theme, "_get_theme_file", lambda: str(tmp_path / "theme.json"))
    monkeypatch.setattr(theme, "_get_themes_dir", lambda: str(tmp_path / "themes"))
    monkeypatch.setattr(theme, "_get_design_themes_targets", lambda: [str(tmp_path / "design_themes.json")])
    client = _make_client(theme)
    client.app.dependency_overrides[theme._check_admin] = lambda: None
    return client, theme, tmp_path


# --- autonomy_settings.py ---------------------------------------------------


def test_autonomy_modules_happy_path_and_422(monkeypatch):
    from archon.routers import autonomy_settings

    monkeypatch.setattr(autonomy_settings, "_require_admin", lambda _req: None)
    monkeypatch.setattr("archon.core.provider_registry.get_provider", lambda _name: None)
    saved: list[dict] = []
    monkeypatch.setattr(
        "backend.autonomy_settings.save_autonomy_settings",
        lambda updates: saved.append(updates) or {"concurrency": updates.get("concurrency", {})},
    )
    client = _make_client(autonomy_settings)

    resp = client.post(
        "/api/settings/autonomy-modules",
        json={"concurrency": {"max_concurrent_agents": 3}, "unbekannt": {"x": 1}},
    )
    assert resp.status_code == 200, resp.text
    assert saved == [{"concurrency": {"max_concurrent_agents": 3}}]

    bad = client.post("/api/settings/autonomy-modules", json={"concurrency": "kaputt"})
    assert bad.status_code == 422


def test_semantic_cache_store_happy_path_and_422(monkeypatch):
    from archon.routers import autonomy_settings

    calls: list[dict] = []

    class _FakeCache:
        def store(self, prompt, response, model):
            calls.append({"prompt": prompt, "response": response, "model": model})
            return {"stored": True}

    monkeypatch.setattr("backend.semantic_cache.semantic_cache_manager", _FakeCache())
    client = _make_client(autonomy_settings)

    resp = client.post("/api/cache/semantic-store", json={"prompt": "frage", "response": "antwort", "model": "m"})
    assert resp.status_code == 200, resp.text
    assert calls == [{"prompt": "frage", "response": "antwort", "model": "m"}]

    bad = client.post("/api/cache/semantic-store", json={"prompt": 123})
    assert bad.status_code == 422


def test_optimize_role_prompt_happy_path_and_422(monkeypatch):
    from archon.routers import autonomy_settings

    monkeypatch.setattr(autonomy_settings, "_require_admin", lambda _req: None)
    calls: list[dict] = []

    class _FakeOptimizer:
        def optimize_role_prompt(self, agent_role, current_prompt, recent_failures):
            calls.append((agent_role, current_prompt, recent_failures))
            return {"optimized": False}

    monkeypatch.setattr("backend.prompt_optimizer.prompt_optimizer", _FakeOptimizer())
    client = _make_client(autonomy_settings)

    resp = client.post(
        "/api/evolution/optimize-prompt",
        json={"agent_role": "coder", "current_prompt": "Sei knapp.", "recent_failures": ["f1"]},
    )
    assert resp.status_code == 200, resp.text
    assert calls == [("coder", "Sei knapp.", ["f1"])]

    bad = client.post("/api/evolution/optimize-prompt", json={"recent_failures": "keine-liste"})
    assert bad.status_code == 422


def test_eval_regression_suite_happy_path_and_422(monkeypatch):
    from archon.routers import autonomy_settings

    monkeypatch.setattr(autonomy_settings, "require_admin_or_503", lambda _req: None)
    calls: list[tuple] = []

    class _FakeRunner:
        def run_suite(self, candidate_label, simulated_outputs):
            calls.append((candidate_label, simulated_outputs))
            return {"status": "success"}

    monkeypatch.setattr("backend.eval_regression_runner.eval_regression_runner", _FakeRunner())
    client = _make_client(autonomy_settings)

    resp = client.post("/api/evolution/eval-suite/run", json={"candidate_label": "v1"})
    assert resp.status_code == 200, resp.text
    assert calls == [("v1", None)]

    bad = client.post("/api/evolution/eval-suite/run", json={"candidate_label": 123})
    assert bad.status_code == 422


# --- theme.py ---------------------------------------------------------------


def test_save_theme_by_name_happy_path_and_422(theme_client):
    client, _theme, tmp_path = theme_client

    resp = client.post("/api/themes/mein_theme", json={"css": "body{}", "sidebarWidth": 240, "extra": "weg"})
    assert resp.status_code == 200, resp.text
    saved = (tmp_path / "themes" / "mein_theme.json").read_text(encoding="utf-8")
    assert '"css": "body{}"' in saved or '"css":"body{}"' in saved
    assert "sidebarWidth" in saved and "extra" not in saved

    bad = client.post("/api/themes/mein_theme", json={"css": 123})
    assert bad.status_code == 422


def test_save_design_themes_happy_path_and_422(theme_client):
    client, _theme, tmp_path = theme_client

    resp = client.post(
        "/api/design/themes",
        json={"active_theme_id": "t1", "themes": {"t1": {"id": "t1", "name": "Eins"}}},
    )
    assert resp.status_code == 200, resp.text
    assert (tmp_path / "design_themes.json").exists()

    bad = client.post("/api/design/themes", json={"active_mode": 123})
    assert bad.status_code == 422


def test_save_theme_happy_path_and_422(theme_client):
    client, _theme, tmp_path = theme_client

    resp = client.post("/api/theme", json={"colorBg": "#ffffff", "sidebarWidth": "240"})
    assert resp.status_code == 200, resp.text
    saved = (tmp_path / "theme.json").read_text(encoding="utf-8")
    assert "colorBg" in saved and "sidebarWidth" in saved

    bad = client.post("/api/theme", json={"sidebarWidth": {"kein": "skalar"}})
    assert bad.status_code == 422


def test_save_theme_live_overrides_happy_path_and_422(theme_client):
    client, _theme, tmp_path = theme_client

    resp = client.post("/api/theme/live-overrides", json={"rawCss": "body { color: red; }"})
    assert resp.status_code == 200, resp.text
    saved = (tmp_path / "theme_live.json").read_text(encoding="utf-8")
    assert "rawCss" in saved

    bad = client.post("/api/theme/live-overrides", json={"rawCss": 123})
    assert bad.status_code == 422


def test_bake_theme_happy_path_and_422(theme_client):
    client, _theme, tmp_path = theme_client

    resp = client.post(
        "/api/theme/bake-into-main-design",
        json={"rules": {".os-tab": {"color": "red"}}, "textOverrides": {}},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["status"] == "success" and body["baked_rules_count"] >= 1
    assert (tmp_path / "custom_studio.css").exists()

    bad = client.post("/api/theme/bake-into-main-design", json={"grunddesign": "vielleicht"})
    assert bad.status_code == 422


def test_design_text_locate_happy_path_and_422(theme_client):
    client, _theme, _tmp_path = theme_client

    resp = client.post("/api/design/text-locate", json={"needle": "definitely-not-present-xyz"})
    assert resp.status_code == 200, resp.text
    assert resp.json()["needle"] == "definitely-not-present-xyz"

    bad = client.post("/api/design/text-locate", json={"needle": 123})
    assert bad.status_code == 422


def test_design_text_replace_happy_path_and_422(theme_client, monkeypatch):
    client, theme, tmp_path = theme_client
    target = tmp_path / "view.html"
    target.write_text("<p>alt</p>", encoding="utf-8")
    monkeypatch.setattr(theme, "_text_edit_jailed_path", lambda rel: str(target) if rel == "static/views/test.html" else None)

    resp = client.post(
        "/api/design/text-replace",
        json={"needle": "alt", "replacement": "neu", "file": "static/views/test.html"},
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "success"
    assert target.read_text(encoding="utf-8") == "<p>neu</p>"

    bad = client.post("/api/design/text-replace", json={"needle": 123, "file": "static/views/test.html"})
    assert bad.status_code == 422


# --- hermes_config.py -------------------------------------------------------


def test_save_hermes_form_config_happy_path_and_422(tmp_path, monkeypatch):
    from archon.routers import hermes_config

    cfg = tmp_path / "config.yaml"
    monkeypatch.setattr(hermes_config, "require_admin_or_503", lambda _req: None)
    monkeypatch.setattr(hermes_config, "_get_hermes_config_paths", lambda: (str(cfg), [str(cfg)]))
    monkeypatch.setattr(hermes_config, "_safe_config_target", lambda p: str(cfg))
    monkeypatch.setattr("archon.core.provider_registry.get_provider", lambda _name: None)
    client = _make_client(hermes_config)

    resp = client.post(
        "/api/hermes/settings",
        json={"config_path": str(cfg), "settings": {"model_default": "test-modell", "reasoning_effort": "low"}},
    )
    assert resp.status_code == 200, resp.text
    assert "test-modell" in cfg.read_text(encoding="utf-8")

    bad = client.post("/api/hermes/settings", json={"settings": "kein-dict"})
    assert bad.status_code == 422


def test_save_hermes_raw_config_happy_path_and_422(tmp_path, monkeypatch):
    from archon.routers import hermes_config

    cfg = tmp_path / "config.yaml"
    monkeypatch.setattr(hermes_config, "require_admin_or_503", lambda _req: None)
    monkeypatch.setattr(hermes_config, "_get_hermes_config_paths", lambda: (str(cfg), [str(cfg)]))
    monkeypatch.setattr(hermes_config, "_safe_config_target", lambda p: str(cfg))
    monkeypatch.setattr(hermes_config, "add_ticker", lambda *_a, **_k: None)
    client = _make_client(hermes_config)

    resp = client.post(
        "/api/hermes/raw_config",
        json={"config_path": str(cfg), "yaml_content": "model:\n  default: test\n"},
    )
    assert resp.status_code == 200, resp.text
    assert "default: test" in cfg.read_text(encoding="utf-8")

    bad = client.post("/api/hermes/raw_config", json={"yaml_content": 123})
    assert bad.status_code == 422


# --- hermes_ops.py ----------------------------------------------------------


def test_save_hermes_config_happy_path_and_422(tmp_path, monkeypatch):
    from archon.routers import hermes_ops

    cfg = tmp_path / "hermes_config.json"
    monkeypatch.setattr(hermes_ops, "_require_admin", lambda _req: None)
    monkeypatch.setattr(hermes_ops, "_get_hermes_config_path", lambda: str(cfg))
    monkeypatch.setattr("archon.core.provider_registry.get_provider", lambda _name: SimpleNamespace())
    client = _make_client(hermes_ops)

    resp = client.post("/api/hermes/config", json={"config": {"default_model": "test-modell"}})
    assert resp.status_code == 200, resp.text
    assert "test-modell" in cfg.read_text(encoding="utf-8")

    bad = client.post("/api/hermes/config", json={"config": "kein-dict"})
    assert bad.status_code == 422


def test_hermes_memory_purge_happy_path_and_422(monkeypatch):
    from archon.routers import hermes_ops

    seen: list[dict] = []
    monkeypatch.setattr(hermes_ops, "_require_admin", lambda _req: None)
    monkeypatch.setattr(
        hermes_ops,
        "_purge_state_memory",
        lambda opts: seen.append(opts) or {"status": "success", "mode": opts.get("mode")},
    )
    client = _make_client(hermes_ops)

    resp = client.post("/api/hermes/memory/purge", json={"mode": "all_sessions"})
    assert resp.status_code == 200, resp.text
    assert seen[-1]["mode"] == "all_sessions"

    bad = client.post("/api/hermes/memory/purge", json={"mode": "unbekannt"})
    assert bad.status_code == 422


# --- updater.py -------------------------------------------------------------


def test_hermes_update_apply_happy_path_and_422(monkeypatch):
    from archon.routers import updater

    monkeypatch.setattr(
        "archon.core.provider_registry.get_provider",
        lambda _name: SimpleNamespace(get_current_user_from_request=lambda _req: {"role": "admin"}),
    )
    calls: list[tuple] = []
    monkeypatch.setattr(
        "backend.hermes_updater.apply_hermes_update",
        lambda channel, auto_restart: calls.append((channel, auto_restart)) or {"status": "success"},
    )
    client = _make_client(updater)

    resp = client.post("/api/v1/hermes/update/apply", json={"channel": "latest", "restart": False})
    assert resp.status_code == 200, resp.text
    assert calls == [("latest", False)]

    bad = client.post("/api/v1/hermes/update/apply", json={"restart": "vielleicht"})
    assert bad.status_code == 422
