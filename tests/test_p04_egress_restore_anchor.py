"""Prompt 04 (Welle A): Fail-Closed-Cloud-Provider, Restore-Pflichtmenge, Anchor-Eskalation.

Deckt die Audit-Findings 04-03 (Cloud-Provider-Default), 03-02 (Restore-Gate
verlangt die volle Pflichtmenge) und 07-01 (Anchor-Schreibfehler eskalieren
auch ausserhalb von ENVIRONMENT=production) ab.
"""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any, Dict, List

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

ZERO_EGRESS_CFG = {
    "zero_egress_strict": True,
    "sensitive_local_routing": False,
    "hard_block_on_local_offline": True,
    "fallback_to_eu": False,
    "local_llm_url": "http://127.0.0.1:11434/v1",
    "local_llm_model": "llama3.2",
}


def _passthrough_router():
    """Privacy-Router neutralisieren: die Egress-Policy soll selbst entscheiden.

    Ohne diesen Stub blockt `route_sensitive_payload` im Zero-Strict-Modus zuerst mit
    `LOCAL_LLM_OFFLINE_HARD_BLOCK` (kein verifiziertes Lokalmodell) und die
    04-03-Policy kaeme nie zum Zug. Hier steht bewusst nur die Policy auf dem Pruefstand.
    """
    from unittest.mock import patch

    def _decide(category: str, messages, default_provider: str, default_model: str) -> Dict[str, Any]:
        return {
            "routed": False,
            "blocked": False,
            "provider": default_provider,
            "model": default_model,
            "reason": "p04-test: kein Rerouting",
        }

    return patch("backend.llm_egress_guard.route_sensitive_payload", side_effect=_decide)


# ---------------------------------------------------------------------------
# 04-03 — Zero-Egress blockt bekannte neue UND unbekannte Provider
# ---------------------------------------------------------------------------

@pytest.mark.parametrize(
    "provider,model",
    [
        ("groq", "llama-3.1-70b-versatile"),
        ("mistral", "mistral-large-latest"),
        ("cohere", "command-r-plus"),
        ("xai", "grok-2-1212"),
        # 04-03 Kern: ein 2027 erfundener Anbieter ist KEIN Freifahrtschein.
        ("new_cloud_2027", "brand-new-model-9b"),
    ],
)
def test_zero_egress_blocks_cloud_and_unknown_providers(provider: str, model: str, tmp_path, monkeypatch):
    from unittest.mock import patch

    from backend import privacy_router as pr
    from backend.audit_log import ChainedAuditLog
    from backend.llm_egress_guard import ZeroEgressBlockedError, evaluate_and_gate_llm_dispatch

    monkeypatch.setenv("ARCHON_ALLOW_INSECURE_AUDIT_DEV", "1")
    alog = ChainedAuditLog(db_path=str(tmp_path / "p04_gate.db"))

    with patch("backend.llm_egress_guard.get_privacy_config", return_value=dict(ZERO_EGRESS_CFG)), \
         patch("backend.privacy_router.get_privacy_config", return_value=dict(ZERO_EGRESS_CFG)), \
         _passthrough_router():
        with pytest.raises(ZeroEgressBlockedError) as exc_info:
            evaluate_and_gate_llm_dispatch(
                agent_id="general_coder",
                provider=provider,
                model=model,
                audit_logger=alog,
            )

    assert exc_info.value.error_code == "ZERO_EGRESS_CLOUD_ENDPOINT_BLOCKED"
    # Der Block ist als signierter Beweis in der Kette — kein stiller Drop.
    ver = alog.verify_integrity()
    assert ver["valid"] is True
    assert ver["llm_dispatch_records"] == 1


@pytest.mark.parametrize(
    "intended_url",
    [
        "",
        "http://127.0.0.1:11434/v1/chat/completions",
    ],
)
def test_zero_egress_allows_ollama_as_local(intended_url: str, tmp_path, monkeypatch):
    from unittest.mock import patch

    from backend.audit_log import ChainedAuditLog
    from backend.llm_egress_guard import evaluate_and_gate_llm_dispatch

    monkeypatch.setenv("ARCHON_ALLOW_INSECURE_AUDIT_DEV", "1")
    alog = ChainedAuditLog(db_path=str(tmp_path / "p04_ollama.db"))

    with patch("backend.llm_egress_guard.get_privacy_config", return_value=dict(ZERO_EGRESS_CFG)), \
         patch("backend.privacy_router.get_privacy_config", return_value=dict(ZERO_EGRESS_CFG)), \
         _passthrough_router():
        result = evaluate_and_gate_llm_dispatch(
            agent_id="general_coder",
            provider="ollama",
            model="llama3.2",
            intended_url=intended_url,
            audit_logger=alog,
        )

    assert result["allowed"] is True
    assert result["provider"] == "ollama"


def test_local_provider_allowlist_is_explicit_and_cloud_default_is_fail_closed():
    from backend import llm_egress_guard as leg

    assert leg._LOCAL_PROVIDERS == frozenset(
        {
            "ollama", "local", "lmstudio", "vllm", "llamacpp", "llama.cpp", "omniroute_local",
            "llama_cpp", "lm-studio", "lm_studio", "llama-cpp",  # Schreibvarianten
            "bitnet", "bitnet.cpp", "bitnet_cpp", "magnitude", "bonsai",  # Lokale 1-Bit / MoE-Tiers (Block 3A)
        }
    )
    for cloud in ("groq", "together", "fireworks", "mistral", "cohere", "perplexity",
                  "xai", "grok", "deepseek", "bedrock", "vertex", "azure", "openrouter",
                  "openai", "anthropic", "google", "gemini"):
        assert cloud in leg._CLOUD_PROVIDERS, cloud
        assert leg._is_cloud_provider(cloud) is True, cloud
    # Unbekannt = Cloud (Default-Deny), nicht umgekehrt.
    assert leg._is_cloud_provider("new_cloud_2027") is True
    assert leg._is_cloud_provider("ollama") is False


def test_zero_egress_blocks_local_provider_pointing_to_cloud_endpoint(tmp_path, monkeypatch):
    from unittest.mock import patch

    from backend.audit_log import ChainedAuditLog
    from backend.llm_egress_guard import ZeroEgressBlockedError, evaluate_and_gate_llm_dispatch

    monkeypatch.setenv("ARCHON_ALLOW_INSECURE_AUDIT_DEV", "1")
    alog = ChainedAuditLog(db_path=str(tmp_path / "p04_mixed.db"))

    with patch("backend.llm_egress_guard.get_privacy_config", return_value=dict(ZERO_EGRESS_CFG)), \
         patch("backend.privacy_router.get_privacy_config", return_value=dict(ZERO_EGRESS_CFG)), \
         _passthrough_router():
        with pytest.raises(ZeroEgressBlockedError):
            evaluate_and_gate_llm_dispatch(
                agent_id="general_coder",
                provider="ollama",
                model="llama3.2",
                intended_url="https://api.groq.com/openai/v1/chat/completions",
                audit_logger=alog,
            )


# ---------------------------------------------------------------------------
# 03-02 — Restore-Gate verlangt die volle Pflichtmenge (kein any(...))
# ---------------------------------------------------------------------------

def _replica_entry(name: str, *, ok: bool = True, age: float = 3.0) -> Dict[str, Any]:
    return {
        "database": f"LITESTREAM_RESTORE:{name}",
        "source_path": f"/opt/litestream_replicas/{name}",
        "source_exists": True,
        "source_size_bytes": 4096,
        "integrity_check": "ok" if ok else "FAILED",
        "foreign_key_check": "OK",
        "smoke_test": "OK (1 Einträge in tasks)",
        "source_kind": "litestream_replica",
        "status": "PASSED" if ok else "FAILED",
        "restore_returncode": 0 if ok else 1,
        "replica_age_sec": age,
    }


def test_required_set_needs_all_three_core_dbs(monkeypatch):
    import scripts.automated_restore_test as rt

    required = rt._required_replica_keys(["ops.db", "business.db", "memory.db"], [])
    assert set(required) == {"db:ops.db", "db:business.db", "db:memory.db"}

    # Nur 1 von 3 Pflicht-DBs hat ein Replikat -> Pflichtmenge verletzt.
    one = {"details": [_replica_entry("ops.db")]}
    missing_one = set(required) - set(rt._verified_replica_keys(one))
    assert missing_one == {"db:business.db", "db:memory.db"}

    # 2 von 3 -> weiterhin unvollstaendig.
    two = {"details": [_replica_entry("ops.db"), _replica_entry("business.db")]}
    assert set(required) - set(rt._verified_replica_keys(two)) == {"db:memory.db"}

    # Vollstaendige Menge -> Pflichtmenge erfuellt.
    three = {
        "details": [
            _replica_entry("ops.db"),
            _replica_entry("business.db"),
            _replica_entry("memory.db"),
        ]
    }
    assert not (set(required) - set(rt._verified_replica_keys(three)))


def test_restore_gate_status_fails_with_single_replica_and_passes_with_all(monkeypatch, tmp_path):
    """End-to-End ueber run_restore_test: 1/3 -> FAILED, 3/3 -> PASSED."""
    import scripts.automated_restore_test as rt

    replica_root = tmp_path / "replicas"
    replica_root.mkdir()
    backup_dir = tmp_path / "backups"
    backup_dir.mkdir()
    config = tmp_path / "litestream.yml"
    config.write_text(
        "dbs:\n"
        "  - path: /app/data/ops.db\n"
        "  - path: /app/data/business.db\n"
        "  - path: /app/data/memory.db\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(rt, "LITESTREAM_REPLICA_DIR", str(replica_root))
    monkeypatch.setattr(rt, "BACKUP_DIR", str(backup_dir))
    monkeypatch.setattr(rt, "HISTORY_FILE", str(tmp_path / "history.json"))
    monkeypatch.setattr(rt, "LITESTREAM_CONFIG", str(config))
    monkeypatch.setattr(rt, "LITESTREAM_BIN", sys.executable)
    monkeypatch.setattr(rt, "_tenant_dbs_present", lambda: [])
    monkeypatch.setattr(
        rt,
        "preflight_restore_environment",
        lambda: {
            "ready": True,
            "errors": [],
            "replica_dir_available": True,
            "config_present": True,
        },
    )

    import sqlite3
    import subprocess

    def _fake_restore(cmd: List[str], **_kwargs):
        dest = Path(cmd[cmd.index("-o") + 1])
        conn = sqlite3.connect(str(dest))
        try:
            conn.execute("CREATE TABLE tasks (id INTEGER PRIMARY KEY, title TEXT)")
            conn.execute("INSERT INTO tasks (title) VALUES ('restore-ok')")
            conn.commit()
        finally:
            conn.close()
        return subprocess.CompletedProcess(cmd, 0, "", "")

    monkeypatch.setattr(rt.subprocess, "run", _fake_restore)

    def _make_replica(name: str) -> None:
        target = replica_root / name
        target.mkdir()
        (target / "wal_segment").write_bytes(b"x")

    _make_replica("ops.db")
    tester = rt.AutomatedRestoreTester()
    result = tester.run_restore_test(notify=False)
    tenant = next(d for d in result["details"] if d["database"] == "TENANT_REPLICATION")
    assert tenant["status"] == "FAILED", tenant
    assert tenant["missing_replicas"] == ["db:business.db", "db:memory.db"]
    assert result["overall_status"] == "FAILED"

    _make_replica("business.db")
    _make_replica("memory.db")
    result = tester.run_restore_test(notify=False)
    tenant = next(d for d in result["details"] if d["database"] == "TENANT_REPLICATION")
    assert tenant["status"] == "PASSED", tenant
    assert tenant["missing_replicas"] == []


def test_required_set_requires_every_discovered_tenant_db():
    import scripts.automated_restore_test as rt

    tenants = [
        str(Path("/app/data/tenants/t-a/tenant.db")),
        str(Path("/app/data/tenants/t-b/tenant.db")),
    ]
    required = rt._required_replica_keys([], tenants)
    assert set(required) == {"tenants:t-a/tenant.db", "tenants:t-b/tenant.db"}

    verified = rt._verified_replica_keys(
        {
            "details": [
                {
                    "database": "LITESTREAM_RESTORE:tenant.db",
                    "source_path": "/opt/litestream_replicas/tenants/t-a/tenant.db",
                    "source_exists": True,
                    "integrity_check": "ok",
                    "foreign_key_check": "OK",
                    "status": "PASSED",
                    "restore_returncode": 0,
                    "replica_age_sec": 2.0,
                }
            ]
        }
    )
    assert set(required) - set(verified) == {"tenants:t-b/tenant.db"}


def test_stale_replica_does_not_satisfy_required_set():
    import scripts.automated_restore_test as rt

    required = rt._required_replica_keys(["ops.db"], [])
    verified = rt._verified_replica_keys(
        {"details": [_replica_entry("ops.db", age=rt.LITESTREAM_MAX_AGE_S + 60)]}
    )
    assert set(required) - set(verified) == {"db:ops.db"}


# ---------------------------------------------------------------------------
# 07-01 — Anchor-Schreibfehler eskalieren auch ohne ENVIRONMENT=production
# ---------------------------------------------------------------------------

def _isolated_audit_env(monkeypatch: pytest.MonkeyPatch, anchor_path: Path) -> None:
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("ARCHON_AUDIT_HMAC_KEY", "p04-test-" + "a" * 56)
    monkeypatch.setenv("ARCHON_AUDIT_ANCHOR_PATH", str(anchor_path))
    for name in ("ARCHON_AUDIT_ANCHOR_SOFT_FAIL", "ARCHON_ALLOW_INSECURE_AUDIT_DEV"):
        monkeypatch.delenv(name, raising=False)


def _record_one(alog: Any) -> None:
    alog.record_llm_dispatch(
        agent_id="general_coder",
        provider="local",
        model="llama3.2",
        target_endpoint="http://127.0.0.1:11434/v1/chat/completions",
        data_category="general",
        http_status=200,
    )


def test_anchor_write_failure_escalates_without_production(monkeypatch, tmp_path):
    """07-01: konfigurierter externer Anchor + Schreibfehler => RuntimeError."""
    import backend.audit_log as al

    anchor_file = tmp_path / "anchor.log"
    anchor_file.write_text("", encoding="utf-8")
    _isolated_audit_env(monkeypatch, anchor_file)
    alog = al.ChainedAuditLog(db_path=str(tmp_path / "audit_p04.db"), start_anchor=False)

    def _boom(*_args: Any, **_kwargs: Any) -> str:
        raise OSError("anchor volume read-only")

    monkeypatch.setattr(alog, "_write_anchor", _boom)
    with pytest.raises(RuntimeError, match="audit_anchor_write_failed"):
        _record_one(alog)


def test_anchor_write_failure_is_tolerated_without_external_anchor(monkeypatch, tmp_path):
    """Ohne konfigurierten Anchor bleibt der Schreibfehler ein lautes Log."""
    import backend.audit_log as al

    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("ARCHON_AUDIT_HMAC_KEY", "p04-test-" + "a" * 56)
    for name in ("ARCHON_AUDIT_ANCHOR_PATH", "ARCHON_AUDIT_ANCHOR_SOFT_FAIL",
                 "ARCHON_ALLOW_INSECURE_AUDIT_DEV"):
        monkeypatch.delenv(name, raising=False)
    alog = al.ChainedAuditLog(db_path=str(tmp_path / "audit_noanchor.db"), start_anchor=False)

    monkeypatch.setattr(alog, "_write_anchor", lambda *a, **k: (_ for _ in ()).throw(OSError("x")))
    _record_one(alog)  # kein Raise
    assert alog.verify_integrity()["valid"] is True


def test_anchor_write_failure_honours_explicit_soft_fail(monkeypatch, tmp_path):
    """Einziger Opt-out: ARCHON_AUDIT_ANCHOR_SOFT_FAIL=1 (ausserhalb Produktion)."""
    import backend.audit_log as al

    anchor_file = tmp_path / "anchor.log"
    anchor_file.write_text("", encoding="utf-8")
    _isolated_audit_env(monkeypatch, anchor_file)
    monkeypatch.setenv("ARCHON_AUDIT_ANCHOR_SOFT_FAIL", "1")
    alog = al.ChainedAuditLog(db_path=str(tmp_path / "audit_soft.db"), start_anchor=False)

    monkeypatch.setattr(alog, "_write_anchor", lambda *a, **k: (_ for _ in ()).throw(OSError("x")))
    # Kein Raise: der Opt-out laesst nur lautes Loggen zu.
    _record_one(alog)
    # Der Dispatch-Beweis ist in der Kette geschrieben (Ankerdatei bleibt leer,
    # deshalb ist `valid` hier bewusst nicht massgeblich — darum geht es 07-01 nicht).
    import sqlite3

    conn = sqlite3.connect(str(tmp_path / "audit_soft.db"))
    try:
            n = conn.execute(
                "SELECT COUNT(*) FROM audit_log WHERE category = 'llm_dispatch'"
            ).fetchone()[0]
    finally:
        conn.close()
    assert n == 1


def test_anchor_soft_fail_never_applies_in_production(monkeypatch, tmp_path):
    """In Produktion bleibt die Eskalation hart, auch mit SOFT_FAIL=1."""
    import backend.audit_log as al

    anchor_file = tmp_path / "anchor.log"
    anchor_file.write_text("", encoding="utf-8")
    _isolated_audit_env(monkeypatch, anchor_file)
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("ARCHON_AUDIT_ANCHOR_SOFT_FAIL", "1")
    alog = al.ChainedAuditLog(db_path=str(tmp_path / "audit_prod.db"), start_anchor=False)

    monkeypatch.setattr(alog, "_write_anchor", lambda *a, **k: (_ for _ in ()).throw(OSError("x")))
    with pytest.raises(RuntimeError, match="audit_anchor_write_failed"):
        _record_one(alog)
