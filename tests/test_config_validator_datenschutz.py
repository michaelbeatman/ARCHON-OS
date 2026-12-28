import pytest

from backend import privacy_router
from backend.config_validator import validator


@pytest.mark.parametrize(
    ("strict", "sensitive", "is_error"), [(False, False, False), (True, True, True), (False, True, True)]
)
def test_gateway_statt_lokalem_modell_ist_nur_mit_datenschutz_ein_fehler(monkeypatch, strict, sensitive, is_error):
    config = {
        **privacy_router.DEFAULT_PRIVACY_CONFIG,
        "local_llm_url": "http://omniroute:20128/v1",
        "zero_egress_strict": strict,
        "sensitive_local_routing": sensitive,
    }
    monkeypatch.setattr(privacy_router, "get_privacy_config", lambda: config)

    errors, warnings, _ = validator.validate_settings()

    assert any("local_llm_url" in e for e in errors) is is_error
    assert any("local_llm_url" in w for w in warnings) is not is_error
