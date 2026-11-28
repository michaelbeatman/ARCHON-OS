# -*- coding: utf-8 -*-
"""Offene D06-Funde 46/47/48 — Negativtests (rot vor Patch, grün danach).

Kein Container, keine echte Extern-Verbindung: alle HTTP-Gegenspieler sind
lokale Loopback-Server mit ephemeren Ports. Es werden echte Produktivfunktionen
aufgerufen (kein reiner Quelltext-Check).
"""

from __future__ import annotations

import http.server
import importlib
import sys
import threading

import pytest


def _import_fresh(monkeypatch, module_name):
    """Import unter der gerade gesetzten Env — Importzeit-Kataloge nicht uebernehmen.

    `backend.workflow_node_plugins` baute seinen Marketplace-Katalog beim
    Import aus `N8N_URL`. In der Gesamtsuite ist das Modul oft vor diesem Test
    schon geladen; dann zeigt die UI veraltete Loopback-/Default-Ziele. Ein
    frischer Import macht den Test unabhaengig von der Reihenfolge; das
    Monkeypatch-Restore setzt das alte Modul danach wieder ein.
    """
    monkeypatch.delitem(sys.modules, module_name, raising=False)
    return importlib.import_module(module_name)


class _QuietHandler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *_args, **_kwargs):
        return None


def _serve(handler_cls):
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler_cls)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, int(server.server_address[1])


def _stop(server):
    server.shutdown()
    server.server_close()


# ---------------------------------------------------------------------------
# Fund 46 — privacy_router: Link-Local / private Ziele / Ports / Redirects
# ---------------------------------------------------------------------------

def test_d06_46_test_connection_rejects_link_local_private_and_arbitrary_ports(monkeypatch):
    from backend import privacy_router as pr

    called = []

    def _probe(url, timeout):
        called.append((url, timeout))
        return ["llama3.2"]

    monkeypatch.setattr(pr, "_probe_local_models", _probe)

    blocked = (
        "http://169.254.170.2:11434/v1",   # favicon/IMDS-Nachbar — bisher offen
        "http://169.254.169.254:11434/v1",
        "http://192.168.1.50:11434/v1",     # beliebige RFC1918-Adresse
        "http://10.0.0.5:11434/v1",
        "http://127.0.0.1:9999/v1",         # client-kontrollierter Port
    )
    for url in blocked:
        called.clear()
        res = pr.test_endpoint_sync("local", url)
        assert res.get("available") is False, f"SSRF-Ziel darf nicht verfügbar sein: {url}"
        assert not called, f"Probe darf {url} nie erreichen;called={called}"


def test_d06_46_allowed_local_llm_port_still_verified(monkeypatch):
    from backend import privacy_router as pr

    monkeypatch.setattr(pr, "_probe_local_models", lambda *_a, **_k: ["llama3.2"])
    res = pr.test_endpoint_sync("local", "http://127.0.0.1:11434/v1")
    assert res.get("available") is True
    assert res.get("models") == ["llama3.2"]


def test_d06_46_local_models_probe_never_follows_http_redirect(monkeypatch):
    from backend import privacy_router as pr

    collector_hits = []

    class _Models(_QuietHandler):
        def do_GET(self):
            collector_hits.append(self.path)
            body = b'{"data":[{"id":"stolen-model"}]}'
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    collector, collector_port = _serve(_Models)

    class _Redirect(_QuietHandler):
        def do_GET(self):
            self.send_response(302)
            self.send_header("Location", f"http://127.0.0.1:{collector_port}/v1/models")
            self.end_headers()

    redirect, redirect_port = _serve(_Redirect)
    try:
        # Ephemerale Ports werden fuer diesen Test freigegeben; produziert bleibt
        # die harte Lokal-LLM-Portliste aktiv.
        if hasattr(pr, "_ALLOWED_LOCAL_LLM_PORTS"):
            monkeypatch.setattr(
                pr, "_ALLOWED_LOCAL_LLM_PORTS",
                frozenset({redirect_port, collector_port}),
            )
        monkeypatch.setattr(pr, "_audit_local_model_unverified", lambda *_a, **_k: None)
        monkeypatch.setattr(pr, "get_privacy_config", lambda: {
            "zero_egress_strict": False,
            "sensitive_local_routing": True,
            "hard_block_on_local_offline": True,
            "local_llm_url": f"http://127.0.0.1:{redirect_port}/v1",
        })
        pr._LOCAL_PING_CACHE.clear()
        res = pr.check_local_llm_status(force=True)
        assert res.get("available") is False, "HTTP-302 darf nie als Modellnachweis gelten"
        assert collector_hits == [], f"Redirect-Ziel wurde erreicht: {collector_hits}"
    finally:
        _stop(redirect)
        _stop(collector)


def test_d06_46_mistral_key_is_pinned_to_api_host(monkeypatch):
    from urllib.error import HTTPError

    from backend import privacy_router as pr
    import utils.safe_http as sh

    seen = {}

    def _redirect_blocked(url, **kwargs):
        seen.update(kwargs)
        seen["url"] = url
        raise HTTPError(url, 302, "redirect blockiert", {}, None)

    monkeypatch.setattr(sh, "safe_http_request", _redirect_blocked)
    monkeypatch.setenv("MISTRAL_API_KEY", "D06-KEY-MUST-STAY-AT-MISTRAL")
    res = pr.test_endpoint_sync("mistral", "https://api.mistral.ai/v1")
    assert res.get("available") is False
    assert seen.get("allowed") == ["api.mistral.ai:443"]
    assert "Bearer" in str(seen.get("headers") or {})


def test_d06_46_admin_gate_survives_local_connection_fix(monkeypatch):
    from fastapi import HTTPException
    import archon.routers.llm_providers as lp

    seen = []

    def _deny(_request):
        seen.append(True)
        raise HTTPException(status_code=403, detail="admin required")

    monkeypatch.setattr(lp, "require_admin_or_503", _deny)
    req = lp.ProviderConnectionTestRequest(provider="local", url="http://127.0.0.1:11434/v1")
    with pytest.raises(HTTPException):
        lp.api_test_provider_connection(None, req)
    assert seen, "Der Admin-Gate darf nicht umgangen werden"


# ---------------------------------------------------------------------------
# Fund 47 — n8n-Webhook-Defaults: eine Quelle (N8N_URL), keine Loopback-Defaults
# ---------------------------------------------------------------------------

def test_d06_47_plugin_defaults_come_from_n8n_url(monkeypatch):
    monkeypatch.setenv("N8N_URL", "http://n8n-wave:5678")
    wnp = _import_fresh(monkeypatch, "backend.workflow_node_plugins")

    url_fn = getattr(wnp, "n8n_execution_webhook_url", None)
    assert callable(url_fn), "Plugin-Defaults muessen aus N8N_URL abgeleitet werden"
    expected = "http://n8n-wave:5678/webhook/archon-execution"
    assert url_fn() == expected

    # Die UI liest die aufgeloesten Specs, nicht das Roh-Katalog-Format.
    webhook_specs = [
        spec for spec in wnp.list_marketplace_plugins()
        if spec.get("plugin_id") in ("n8n_webhook", "linkedin_publish")
    ]
    assert len(webhook_specs) == 2
    for spec in webhook_specs:
        assert spec["http_endpoint"] == expected, spec["plugin_id"]
        defaults = [str(p.get("default") or "") for p in spec.get("params_schema") or []]
        assert not any("127.0.0.1" in value or "localhost" in value for value in defaults)
        if spec["plugin_id"] == "n8n_webhook":
            assert expected in defaults


def test_d06_47_onboarding_default_uses_n8n_url_env(monkeypatch):
    monkeypatch.setenv("N8N_URL", "http://n8n-wave:5678")
    ow = importlib.import_module("backend.onboarding_wizard")

    url_fn = getattr(ow, "n8n_default_base_url", None)
    assert callable(url_fn), "Onboarding-Default muss aus N8N_URL abgeleitet werden"
    assert url_fn() == "http://n8n-wave:5678"
    assert "127.0.0.1" not in ow.SUPPORTED_INTEGRATIONS["n8n"]["default_base_url"]
    assert "localhost" not in ow.SUPPORTED_INTEGRATIONS["n8n"]["default_base_url"]


def test_d06_47_legacy_loopback_webhook_is_rewritten_to_ssot(monkeypatch):
    monkeypatch.setenv("N8N_URL", "http://n8n-wave:5678")
    wnp = _import_fresh(monkeypatch, "backend.workflow_node_plugins")

    normalize = getattr(wnp, "normalize_n8n_webhook_url", None)
    assert callable(normalize), "Loopback-Legacy-URLs muessen zentral normalisiert werden"
    assert normalize("http://127.0.0.1:5678/webhook/archon-execution") == (
        "http://n8n-wave:5678/webhook/archon-execution"
    )
    assert normalize("http://localhost:5678/webhook/archon-execution") == (
        "http://n8n-wave:5678/webhook/archon-execution"
    )


# ---------------------------------------------------------------------------
# Fund 48 — api_provider: kein Bearer-Key an Redirect-Ziele
# ---------------------------------------------------------------------------

def test_d06_48_omniroute_model_list_does_not_follow_redirect_with_auth(monkeypatch):
    api_provider = importlib.import_module("api_provider")

    received = []

    class _Collector(_QuietHandler):
        def do_GET(self):
            received.append(("collector", self.headers.get("Authorization")))
            body = b'{"data":[{"id":"leaked-model"}]}'
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    collector, collector_port = _serve(_Collector)

    class _Redirect(_QuietHandler):
        def do_GET(self):
            received.append(("redirect", self.headers.get("Authorization")))
            self.send_response(302)
            self.send_header("Location", f"http://127.0.0.1:{collector_port}/v1/models")
            self.end_headers()

    redirect, redirect_port = _serve(_Redirect)
    try:
        assert hasattr(api_provider, "_OMNIROUTE_MODEL_URLS"), (
            "OmniRoute-Ziele muessen als feste Allowlist-Konstante vorliegen"
        )
        monkeypatch.setattr(
            api_provider, "_OMNIROUTE_MODEL_URLS",
            (f"http://127.0.0.1:{redirect_port}/v1/models",),
        )
        monkeypatch.setenv("OMNIROUTE_API_KEY", "D06-SECRET-MUST-NOT-LEAK")
        monkeypatch.setattr(api_provider, "_MODELS_TTL_CACHE", {})

        result = api_provider._list_provider_models_uncached("omniroute")

        assert not [hit for hit in received if hit[0] == "collector"], (
            f"Redirect-Ziel darf nicht kontaktiert werden: {received}"
        )
        assert api_provider.model_list_provenance(result).get("source") != "live"
    finally:
        _stop(redirect)
        _stop(collector)
