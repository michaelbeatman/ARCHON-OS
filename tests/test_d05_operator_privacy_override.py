"""D05/M9 — bewusstes Abschalten der Zero-Egress-Härtung durch einen Admin.

Die Regeln:
- Ohne Freigabe bleibt Strengthening-Only/Fail-Closed unverändert aktiv.
- Ein authentifizierter Admin-Save (Legacy-Modul-Settings oder Privacy-Routing)
  darf die Härtungs-Booleans explizit auf False setzen.
- Eine harte ENV-Policy (PRIVACY_ZERO_EGRESS=true) bleibt davon unberührt.
"""
from __future__ import annotations

import json
from typing import Any

import pytest


@pytest.fixture
def isolated_privacy(tmp_path: Any, monkeypatch: Any) -> tuple[Any, Any]:
    from backend import privacy_router as pr

    priv_file = tmp_path / "privacy_routing.json"
    settings_file = tmp_path / "settings.json"
    priv_file.write_text(json.dumps({}), encoding="utf-8")
    settings_file.write_text(json.dumps({}), encoding="utf-8")
    monkeypatch.setattr(pr, "PRIVACY_CFG_FILE", str(priv_file))
    monkeypatch.setattr(pr, "ROOT_SETTINGS_FILE", str(settings_file))
    monkeypatch.delenv("PRIVACY_ZERO_EGRESS", raising=False)
    return priv_file, settings_file


def test_override_allows_explicit_off(isolated_privacy: tuple[Any, Any], monkeypatch: Any) -> None:
    """Mit Freigabe in settings.json gelten die expliziten false-Werte."""
    _priv_file, settings_file = isolated_privacy
    settings_file.write_text(
        json.dumps(
            {
                "zero_egress_governance": {
                    "zero_egress_strict": False,
                    "sensitive_local_routing": False,
                    "hard_block_on_local_offline": False,
                    "block_crm_erp_prefetch_on_cloud": False,
                    "allow_operator_disable": True,
                }
            }
        ),
        encoding="utf-8",
    )
    from backend import privacy_router as pr

    cfg = pr.get_privacy_config()
    assert cfg["zero_egress_strict"] is False
    assert cfg["sensitive_local_routing"] is False
    assert cfg["hard_block_on_local_offline"] is False
    assert cfg["block_crm_erp_prefetch_on_cloud"] is False


def test_env_policy_still_wins_over_override(
    isolated_privacy: tuple[Any, Any], monkeypatch: Any
) -> None:
    """PRIVACY_ZERO_EGRESS=true ist eine harte Policy und bleibt aktiv."""
    _priv_file, settings_file = isolated_privacy
    settings_file.write_text(
        json.dumps(
            {
                "zero_egress_governance": {
                    "zero_egress_strict": False,
                    "allow_operator_disable": True,
                }
            }
        ),
        encoding="utf-8",
    )
    monkeypatch.setenv("PRIVACY_ZERO_EGRESS", "true")
    from backend import privacy_router as pr

    cfg = pr.get_privacy_config()
    assert cfg["zero_egress_strict"] is True
    assert cfg["hard_block_on_local_offline"] is True


def test_save_without_override_still_cannot_weaken(
    isolated_privacy: tuple[Any, Any], monkeypatch: Any
) -> None:
    """Ohne Freigabe im Payload greift weiterhin Strengthening-Only."""
    priv_file, _settings_file = isolated_privacy
    from backend import audit_log as al
    from backend import privacy_router as pr

    monkeypatch.setattr(al.chained_audit_log, "record_event", lambda **_kw: None)
    pr.save_privacy_config(
        {"zero_egress_strict": False, "hard_block_on_local_offline": False}
    )
    saved = json.loads(priv_file.read_text(encoding="utf-8"))
    assert saved["zero_egress_strict"] is False  # Default war False, nichts zu haerten
    assert saved["hard_block_on_local_offline"] is True  # Default True bleibt


def test_save_with_override_persists_off(
    isolated_privacy: tuple[Any, Any], monkeypatch: Any
) -> None:
    """Mit Freigabe werden false-Werte und das Freigabe-Flag persistiert."""
    priv_file, settings_file = isolated_privacy
    from backend import audit_log as al
    from backend import privacy_router as pr

    monkeypatch.setattr(al.chained_audit_log, "record_event", lambda **_kw: None)
    saved = pr.save_privacy_config(
        {
            "zero_egress_strict": False,
            "hard_block_on_local_offline": False,
            "allow_operator_disable": True,
        },
        operator="admin",
    )
    assert saved["zero_egress_strict"] is False
    assert saved["hard_block_on_local_offline"] is False
    gov = json.loads(settings_file.read_text(encoding="utf-8"))["zero_egress_governance"]
    assert gov["allow_operator_disable"] is True
    assert gov["zero_egress_strict"] is False
    assert gov["hard_block_on_local_offline"] is False
    assert json.loads(settings_file.read_text(encoding="utf-8"))["privacy"]["zero_egress"] is False
    assert json.loads(priv_file.read_text(encoding="utf-8"))["hard_block_on_local_offline"] is False


def test_legacy_admin_save_turns_off_end_to_end(
    isolated_privacy: tuple[Any, Any], monkeypatch: Any, tmp_path: Any
) -> None:
    """Der Legacy-Pfad (/api/settings/autonomy-modules) schaltet wirklich ab."""
    priv_file, settings_file = isolated_privacy
    settings_file.write_text(
        json.dumps(
            {
                "privacy": {"zero_egress": True},
                "zero_egress_governance": {
                    "zero_egress_strict": True,
                    "sensitive_local_routing": True,
                    "hard_block_on_local_offline": True,
                    "block_crm_erp_prefetch_on_cloud": True,
                    "local_llm_url": "http://omniroute:20128/v1",
                    "local_llm_model": "auto/free",
                },
            }
        ),
        encoding="utf-8",
    )
    priv_file.write_text(
        json.dumps({"zero_egress_strict": True, "hard_block_on_local_offline": True}),
        encoding="utf-8",
    )

    from backend import audit_log as al
    from backend import autonomy_settings as aut
    from backend import privacy_router as pr

    monkeypatch.setattr(al.chained_audit_log, "record_event", lambda **_kw: None)
    monkeypatch.setattr(aut, "SETTINGS_FILE", str(settings_file))

    saved_hooks = dict(aut._HOOKS)
    aut.register_autonomy_hooks(
        privacy_get=pr.get_privacy_config,
        privacy_save=pr.save_privacy_config,
        audit_enforced=lambda: True,
        compactor_validate=None,
    )
    try:
        aut.save_autonomy_settings(
            {
                "zero_egress_governance": {
                    "zero_egress_strict": False,
                    "sensitive_local_routing": False,
                    "hard_block_on_local_offline": False,
                    "block_crm_erp_prefetch_on_cloud": False,
                    "local_llm_url": "http://omniroute:20128/v1",
                    "local_llm_model": "auto/free",
                }
            }
        )
    finally:
        aut._HOOKS.clear()
        aut._HOOKS.update(saved_hooks)

    data = json.loads(settings_file.read_text(encoding="utf-8"))
    assert data["privacy"]["zero_egress"] is False
    assert data["zero_egress_governance"]["zero_egress_strict"] is False
    assert data["zero_egress_governance"]["allow_operator_disable"] is True
    effective = pr.get_privacy_config()
    assert effective["zero_egress_strict"] is False
    assert effective["hard_block_on_local_offline"] is False
