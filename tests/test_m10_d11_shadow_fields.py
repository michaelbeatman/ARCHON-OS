"""M10 [D11] shadow fields must not silently land in extensions."""
from __future__ import annotations

import importlib
import logging


def test_d11_nested_unknown_fields_are_logged(caplog, monkeypatch):
    mod = importlib.import_module("archon.core.delegation_context")
    # archon/core/delegation_crypto.py:37-53: der canonicalize-Pfad signiert
    # den Payload und verweigert den Dienst ohne HMAC-Key (fail-closed).
    monkeypatch.setenv("ARCHON_DELEGATION_HMAC_KEY", "m10-d11-shadow-key")
    payload = {
        "ziel_agent": "coder",
        "auftrag": "task",
        "deliverables": {"result": "shadow"},
        "extra_scalar": "shadow",
    }
    with caplog.at_level(logging.WARNING):
        result = mod.canonicalize_delegation_payload(payload)
    assert "deliverables" in result["extensions"]
    assert "deliverables" in caplog.text, "nested shadow field was moved without a warning"
    assert "extra_scalar" in caplog.text
