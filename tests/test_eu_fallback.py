"""Lokales Modell offline: ohne passenden EU-Ersatz verlaesst nichts das Haus."""
from __future__ import annotations

from typing import Any, Dict
from unittest.mock import patch

import pytest

from backend import privacy_router as pr
from backend.audit_log import ChainedAuditLog
from backend.llm_egress_guard import ZeroEgressBlockedError, evaluate_and_gate_llm_dispatch

MISTRAL_URL = "https://api.mistral.ai/v1/chat/completions"
OFFLINE = {"available": False, "models": [], "error_code": "LOCAL_MODEL_UNVERIFIED"}


@pytest.fixture(autouse=True)
def _kein_schluessel_aus_der_umgebung(monkeypatch):
    monkeypatch.delenv("MISTRAL_API_KEY", raising=False)


def _cfg(**extra: Any) -> Dict[str, Any]:
    return {
        **pr.DEFAULT_PRIVACY_CONFIG,
        "zero_egress_strict": False,
        "sensitive_local_routing": True,
        "hard_block_on_local_offline": False,
        "fallback_to_eu": True,
        "mistral_api_key": "test-key",
        "local_llm_model": "llama3.2",
        **extra,
    }


def _gate(tmp_path, cfg: Dict[str, Any], provider: str, url: str) -> Dict[str, Any]:
    with patch("backend.privacy_router.get_privacy_config", return_value=cfg), \
         patch("backend.privacy_router.check_local_llm_status", return_value=OFFLINE):
        return evaluate_and_gate_llm_dispatch(
            agent_id="buchhaltung", provider=provider, model="modell-x", messages=[],
            explicit_category="finance", intended_url=url,
            audit_logger=ChainedAuditLog(db_path=str(tmp_path / "audit.db")),
        )


@pytest.mark.parametrize("extra", [
    {"fallback_to_eu": False},
    {"mistral_api_key": ""},
    {"hard_block_on_local_offline": True},
    {"zero_egress_strict": True},
], ids=["nicht-freigegeben", "kein-schluessel", "hard-block", "strikt"])
@pytest.mark.parametrize("model", ["llama3.2", ""])
def test_ohne_zulaessigen_eu_ersatz_geht_nichts_raus(tmp_path, extra, model):
    with pytest.raises(ZeroEgressBlockedError) as exc:
        _gate(tmp_path, _cfg(local_llm_model=model, **extra), "mistral", MISTRAL_URL)
    assert exc.value.error_code == "LOCAL_LLM_OFFLINE_HARD_BLOCK"


@pytest.mark.parametrize("provider,url", [
    ("openrouter", "https://openrouter.ai/api/v1/chat/completions"),
    ("omniroute", "http://omniroute:20128/v1/chat/completions"),
    ("mistral", "https://openrouter.ai/api/v1/chat/completions"),
    ("mistral", "https://api.mistral.ai.example.com/v1/chat/completions"),
    ("mistral", "http://api.mistral.ai/v1/chat/completions"),
    ("mistral", ""),
])
def test_freigegebener_ersatz_oeffnet_keinen_anderen_anbieter(tmp_path, provider, url):
    with pytest.raises(ZeroEgressBlockedError) as exc:
        _gate(tmp_path, _cfg(), provider, url)
    assert exc.value.error_code == "EU_FALLBACK_TARGET_MISMATCH"


def test_freigegebener_eu_ersatz_wird_genutzt(tmp_path):
    gate = _gate(tmp_path, _cfg(), "mistral", MISTRAL_URL)
    assert gate["allowed"] is True
    assert gate["routed_to_local"] is False
    assert (gate["provider"], gate["target_url"]) == ("mistral", MISTRAL_URL)


def test_offline_modell_gilt_nicht_als_verifiziert():
    with patch("backend.privacy_router.get_privacy_config", return_value=_cfg(fallback_to_eu=False)), \
         patch("backend.privacy_router.check_local_llm_status", return_value=OFFLINE):
        decision = pr.route_sensitive_payload("finance", [], "groq", "gpt-x")
    assert decision["blocked"] is True
    assert decision["provider"] is None
