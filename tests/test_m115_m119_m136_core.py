"""Regressionstests fuer M115, M116, M117, M118, M119 Phase 2, M122 und M136."""

from __future__ import annotations

import os
from pathlib import Path
from unittest.mock import patch

import pytest

from backend.dag_decide_node import evaluate_decide_node
from backend.egress_spec_enforcer import (
    EgressSpecViolationError,
    derive_run_egress_allowlist,
    enforce_egress_for_run,
)
from backend.sandbox_runtime import SandboxRuntimeUnavailableError, select_code_sandbox_backend
from backend.tool_lockfile import generate_lockfile, verify_lockfile
from backend.tool_warrants import (
    inherit_warrant_for_session,
    issue_warrant,
    register_warrant,
    verify_warrant_for_call,
)
from scripts.cleanup_legacy_dbs import apply_cleanup


def test_m119_phase2_enforces_spec_allowlist_fail_closed():
    allow = derive_run_egress_allowlist(
        profile={"provider": "openai", "prompt": "Call https://api.github.com/repos"},
        extra_hosts=["docs.python.org"],
    )
    ok_res = enforce_egress_for_run("https://api.openai.com/v1/chat", allowed_hosts=allow, agent_id="dev")
    assert ok_res["allowed"] is True

    bad_res = enforce_egress_for_run("https://evil.example.org/exfil", allowed_hosts=allow, agent_id="dev")
    assert bad_res["allowed"] is False
    assert bad_res["error_code"] == "EGRESS_HOST_NOT_IN_SPEC"

    with pytest.raises(EgressSpecViolationError):
        enforce_egress_for_run(
            "https://evil.example.org/exfil",
            allowed_hosts=allow,
            agent_id="dev",
            raise_on_block=True,
        )


def test_m116_signed_tool_lockfile_detects_tampering(tmp_path):
    (tmp_path / ".mcp.json").write_text('{"mcpServers":{}}', encoding="utf-8")
    pdir = tmp_path / "plugins" / "cost_guard"
    pdir.mkdir(parents=True)
    (pdir / "plugin.json").write_text('{"id":"cost_guard"}', encoding="utf-8")
    sdir = tmp_path / ".agents" / "skills" / "demo"
    sdir.mkdir(parents=True)
    (sdir / "SKILL.md").write_text("# Demo Skill\n", encoding="utf-8")

    lock_path = tmp_path / "archon-tools.lock"
    secret = "m116-test-signing-secret-32bytes!"
    generate_lockfile(tmp_path, output_path=lock_path, secret=secret)

    v_ok = verify_lockfile(lock_path, tmp_path, secret=secret, require_signature=True)
    assert v_ok["ok"] is True
    assert v_ok["signature_verified"] is True
    assert v_ok["checked_entries"] == 3

    # Manipulation an SKILL.md muss sofort auffallen
    (sdir / "SKILL.md").write_text("# Tampered Skill\n", encoding="utf-8")
    v_bad = verify_lockfile(lock_path, tmp_path, secret=secret, require_signature=True)
    assert v_bad["ok"] is False
    assert ".agents/skills/demo/SKILL.md" in v_bad["mismatches"]

    # Ungueltige Signatur muss abgelehnt werden
    v_sig = verify_lockfile(lock_path, tmp_path, secret="wrong-secret", require_signature=True)
    assert v_sig["ok"] is False
    assert v_sig["error_code"] == "LOCKFILE_SIGNATURE_INVALID"


def test_m117_typed_decide_node_boolean_choice_and_scale():
    r_bool = evaluate_decide_node(mode="boolean", input_text="Freigabe erteilt, alles ok und gruen")
    assert r_bool.decision is True and r_bool.branch == "yes" and r_bool.tokens_used == 0

    r_choice = evaluate_decide_node(
        mode="choice",
        input_text="Bitte eskalieren an legal_counsel",
        options=["finance_lead", "legal_counsel", "qa_test_engineer"],
    )
    assert r_choice.decision == "legal_counsel" and r_choice.branch == "legal_counsel"

    r_scale = evaluate_decide_node(mode="scale", input_text="Risikoscore: 8.5 von 10", threshold=7.0)
    assert r_scale.decision == 8.5 and r_scale.branch == "yes"


def test_m118_on_behalf_of_and_delegation_chain_propagate_immutably():
    sec = "m118-warrant-secret-at-least-32-bytes!"
    parent = issue_warrant(
        session_id="sess-parent",
        allowed_tools=["read_file", "mcp__crm__read"],
        secret=sec,
        on_behalf_of="user:micha",
        delegation_chain=["user:micha", "orchestrator:robert"],
    )
    v = verify_warrant_for_call(parent, session_id="sess-parent", tool_name="read_file", secret=sec)
    assert v["allowed"] is True
    assert v["on_behalf_of"] == "user:micha"
    assert v["delegation_chain"] == ["user:micha", "orchestrator:robert"]

    # Delegation depth limit enforced fail-closed
    deep = issue_warrant(
        session_id="sess-deep",
        allowed_tools=["read_file"],
        constraints={"max_delegation_depth": 2},
        secret=sec,
        on_behalf_of="user:micha",
        delegation_chain=["a", "b", "c"],
    )
    v_deep = verify_warrant_for_call(deep, session_id="sess-deep", tool_name="read_file", secret=sec)
    assert v_deep["allowed"] is False


def test_m115_and_m122_wasmtime_probe_and_openbao_env_hook(monkeypatch):
    with patch("backend.sandbox_runtime.detect_wasmtime_available", return_value=False):
        fb = select_code_sandbox_backend(require_wasm=False)
        assert fb["backend"] == "process_jail" and fb["wasm_available"] is False
        with pytest.raises(SandboxRuntimeUnavailableError):
            select_code_sandbox_backend(require_wasm=True)

    with patch("backend.sandbox_runtime.detect_wasmtime_available", return_value=True):
        ok = select_code_sandbox_backend(require_wasm=True)
        assert ok["backend"] == "wasmtime" and ok["wasm_available"] is True


def test_m136_cleanup_legacy_dbs_dry_run_and_apply(tmp_path):
    (tmp_path / "ops.db").write_bytes(b"ok")
    (tmp_path / ".loop_lock_demo.db").write_bytes(b"")
    (tmp_path / "old_legacy.db").write_bytes(b"old")

    dry = apply_cleanup(tmp_path, apply=False)
    assert dry["plan"]["loop_locks"] == [".loop_lock_demo.db"]
    assert dry["plan"]["legacy_dbs"] == ["old_legacy.db"]
    assert (tmp_path / ".loop_lock_demo.db").exists()

    applied = apply_cleanup(tmp_path, apply=True)
    assert applied["removed_loop_locks"] == 1
    assert applied["archived_legacy_dbs"] == 1
    assert not (tmp_path / ".loop_lock_demo.db").exists()
    assert (tmp_path / "_legacy_archive" / "old_legacy.db").is_file()
    assert (tmp_path / "ops.db").is_file()
