# -*- coding: utf-8 -*-
"""M7b-Regressionstests: Citation-BLOCKER B7, Retry-After-Cap, Webhook-Signatur.

Diese Datei gehoert ausschliesslich zu Modul M7b. Alle Tests sind gegen den
Stand VOR dem Patch rot (Negativfaelle) bzw. dienen als Positivkontrolle.
"""

import hashlib
import hmac
import time

import pytest


def _cfg(enabled: bool = True, min_cov: float = 60.0) -> dict:
    return {
        "enabled": enabled,
        "require_inline_citations": True,
        "min_citation_coverage_pct": min_cov,
        "auto_append_sources_footer": True,
    }


# --- Block B7: CitationPinner ------------------------------------------------

def test_m7b_no_sources_never_claims_full_coverage(monkeypatch):
    import backend.citation_pinner as cp

    monkeypatch.setattr(cp, "_get_cfg", lambda: _cfg(True))
    text = "Die Studie belegt einen Effekt ohne Beleg."
    result = cp.CitationPinner().pin_citations(text, [])

    assert result["enabled"] is True
    assert result["meets_policy"] is False
    assert result["citation_coverage_pct"] == 0.0
    assert result["error_code"] == "NO_SOURCES"
    assert result["policy_evaluated"] is True
    assert result["annotated_response"] == text


def test_m7b_disabled_pinner_never_evaluates_policy(monkeypatch):
    import backend.citation_pinner as cp

    monkeypatch.setattr(cp, "_get_cfg", lambda: _cfg(False))
    sources = [{"doc_id": "DOC-9", "title": "Studie", "content": "Effekt ist belegt"}]
    result = cp.CitationPinner().pin_citations("Effekt ist belegt.", sources)

    assert result["enabled"] is False
    assert result["meets_policy"] is False
    assert result["policy_evaluated"] is False
    assert result["citation_coverage_pct"] == 0.0


def test_m7b_disabled_pinner_without_sources_never_claims_full_coverage(monkeypatch):
    import backend.citation_pinner as cp

    monkeypatch.setattr(cp, "_get_cfg", lambda: _cfg(False))
    result = cp.CitationPinner().pin_citations("Unbelegt.", [])

    assert result["citation_coverage_pct"] == 0.0
    assert result["meets_policy"] is False
    assert result["policy_evaluated"] is False


def test_m7b_real_sources_still_produce_real_coverage(monkeypatch):
    import backend.citation_pinner as cp
    from backend import offline_memory_vault as ovm

    monkeypatch.setattr(cp, "_get_cfg", lambda: _cfg(True))
    # Soll (backend/citation_pinner.py:27-63,105-107): ein Beleg zaehlt nur mit
    # SSOT-Hash-Treffer im Vault. Selbst gelieferter `content` allein wird
    # verworfen — der Test muss den Vault-Treffer jetzt selbst bereitstellen.
    text = "Der Effekt ist belegt."
    digest = hashlib.sha256(text.encode("utf-8")).hexdigest()
    monkeypatch.setattr(
        ovm, "recall_memory",
        lambda namespace, query, top_k=5, **_kw: [
            {"id": "DOC-1", "content": text, "sha256": digest}
        ],
    )
    sources = [{"doc_id": "DOC-1", "title": "Studie", "content_sha256": digest, "content": text}]
    result = cp.CitationPinner().pin_citations(text, sources)

    assert result["verified_sources"] == 1
    assert result["citation_coverage_pct"] == 100.0
    assert result["meets_policy"] is True
    assert result["policy_evaluated"] is True
    assert "[Quelle: DOC-1]" in result["annotated_response"]


# --- EventMesh: Retry-After-Cap 3 s und audited value -------------------------

def test_m7b_retry_after_header_is_capped_to_three_seconds():
    from backend.event_mesh import EventMesh

    status, definitive, retry, ack_confirmed, body = EventMesh._parse_delivery_response(
        429, b"", {"retry-after": "3600"}, ack_required=True
    )
    assert status == "dead"
    assert definitive is True
    assert ack_confirmed is True
    assert retry == 3.0


def test_m7b_short_retry_after_is_preserved():
    from backend.event_mesh import EventMesh

    _status, _definitive, retry, _ack, _body = EventMesh._parse_delivery_response(
        503, b"", {"retry-after": "1.25"}, ack_required=True
    )
    assert retry == 1.25


def test_m7b_finalize_audits_capped_retry_after_and_backoff(monkeypatch):
    import backend.event_mesh as em

    audit_payloads = []

    def _audit(action, payload):
        audit_payloads.append((action, dict(payload)))
        return {"audit_status": "unit-test"}

    monkeypatch.setattr(em, "_audit_webhook_event", _audit)

    class _Ledger:
        def mark_unknown(self, _idem, _meta):
            return None

        def commit(self, _idem, _meta):
            return None

        def fail(self, _idem, _meta):
            return None

    executed = []

    class _Conn:
        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def execute(self, sql, params=()):
            executed.append((sql, tuple(params)))
            return self

        def commit(self):
            return None

        def close(self):
            return None

    mesh = em.EventMesh.__new__(em.EventMesh)
    monkeypatch.setattr(mesh, "effect_ledger", _Ledger(), raising=False)
    monkeypatch.setattr(mesh, "_get_conn", lambda *_a, **_k: _Conn())

    result = mesh._finalize_outbox(
        "idem-m7b", 0, "https://webhook.test/hook", "event", "{}",
        503, "rate_limited", 3600.0, False, 0, True, True,
    )

    assert result["retry_after_sec"] == 3.0
    assert result["retry_after_cap_sec"] == 3.0
    assert audit_payloads, "Audit-Event fehlt"
    assert audit_payloads[-1][1]["retry_after_sec"] == 3.0
    update = next(p for sql, p in executed if sql.startswith("UPDATE event_mesh_outbox"))
    assert 0.0 < update[2] - time.time() <= 3.75


# --- safe_http: Webhook-Signatur muss hart eskalieren -------------------------

def test_m7b_webhook_signature_without_secret_raises(monkeypatch):
    from utils import safe_http

    monkeypatch.delenv("ARCHON_WEBHOOK_HMAC_SECRET", raising=False)
    with pytest.raises(RuntimeError, match="ARCHON_WEBHOOK_HMAC_SECRET"):
        safe_http.webhook_signature_headers(b'{"event":"m7b"}')


def test_m7b_webhook_signature_without_secret_never_returns_empty_headers(monkeypatch):
    from utils import safe_http

    monkeypatch.delenv("ARCHON_WEBHOOK_HMAC_SECRET", raising=False)
    with pytest.raises(RuntimeError, match="ARCHON_WEBHOOK_HMAC_SECRET"):
        safe_http.webhook_signature_headers(b"")


def test_m7b_webhook_signature_with_secret_is_verifiable(monkeypatch):
    from utils import safe_http

    monkeypatch.setenv("ARCHON_WEBHOOK_HMAC_SECRET", "m7b-unit-secret")
    body = b'{"event":"m7b"}'
    headers = safe_http.webhook_signature_headers(body)
    digest = hmac.new(b"m7b-unit-secret", body, hashlib.sha256).hexdigest()
    assert headers["X-Archon-Webhook-Signature"] == "sha256=" + digest
    assert headers["X-Archon-Webhook-Algorithm"] == "HMAC-SHA256"


def test_m7b_outbound_headers_fail_closed_without_secret(monkeypatch):
    from backend.event_mesh import EventMesh

    monkeypatch.delenv("ARCHON_WEBHOOK_HMAC_SECRET", raising=False)
    trace = {"trace_id": "", "span_id": "", "traceparent": "", "tracestate": ""}
    with pytest.raises(RuntimeError, match="ARCHON_WEBHOOK_HMAC_SECRET"):
        EventMesh._outbound_headers("idem-m7b", '{"event":"m7b"}', trace, new_child=False)
