"""P05 / Welle B — Audit 03-03, 03-04, 03-05.

03-03: ``brain/vault-file`` liest ausschliesslich im aktiven Tenant-Vault.
       ``../``-Traversal und Symlink-Ausbrueche aus dem Tenant-Ordner sind
       fail-closed (403 bei existierendem Ziel, sonst 400).
03-04: ``library/book-content`` bleibt im Bibliotheksbaum (02 primaer, 03 als
       Fallback) und liest nicht ausserhalb davon.
03-05: jeder mutierende Endpunkt in ``archon/routers/vault.py`` traegt den
       Viewer-Write-Guard; ein viewer erhaelt 403.
"""
from __future__ import annotations

import os

import pytest
from fastapi import HTTPException
from fastapi.routing import APIRoute
from starlette.requests import Request

import backend.tenant_context as tenant_context_mod
from archon.routers import brain, vault


def _request(method: str = "POST") -> Request:
    return Request({"type": "http", "method": method, "path": "/api/vault/x", "headers": []})


@pytest.fixture
def tenant_vault(monkeypatch, tmp_path):
    """Isolierte Vault-Wurzel mit genau einem Tenant-Ordner ``tenant_a``."""
    root = tmp_path / "vault"
    tenant = root / "tenant_a"
    tenant.mkdir(parents=True)
    (tenant / "note.md").write_text("TENANT-NOTIZ", encoding="utf-8")
    # Ein Secret direkt in der Wurzel: ausserhalb des Tenant-Jails.
    (root / ".env").write_text("SECRET=1", encoding="utf-8")
    monkeypatch.setenv("OBSIDIAN_VAULT_PATH", str(root))
    monkeypatch.setitem(__import__("sys").modules, "main", None)
    token = tenant_context_mod.set_request_tenant("tenant_a")
    yield root, tenant
    tenant_context_mod.reset_request_tenant(token)


# ---------------------------------------------------------------------------
# 03-03 — Tenant-Path-Jail in brain.py
# ---------------------------------------------------------------------------


def test_vault_file_reads_inside_tenant(tenant_vault):
    _root, tenant = tenant_vault

    res = brain.api_brain_vault_file(path="note.md")

    assert res["content"] == "TENANT-NOTIZ"
    assert res["filename"] == "note.md"


@pytest.mark.parametrize("path", ["../.env", "../../.env", "sub/../../.env", "/../.env"])
def test_vault_file_rejects_traversal(tenant_vault, path):
    """../../.env ist existierend und ausserhalb -> 403, nie ein Leak."""
    with pytest.raises(HTTPException) as exc:
        brain.api_brain_vault_file(path=path)

    assert exc.value.status_code in (400, 403)
    assert "SECRET" not in str(exc.value.detail)


def test_vault_file_rejects_missing_target(tenant_vault):
    with pytest.raises(HTTPException) as exc:
        brain.api_brain_vault_file(path="gibts-nicht.md")

    assert exc.value.status_code == 400


def test_vault_file_rejects_symlink_escape(tenant_vault):
    """Symlink im Tenant-Ordner darf nicht aus dem Vault herausfuehren."""
    root, tenant = tenant_vault
    link = tenant / "evil.md"
    try:
        os.symlink(root / ".env", link)
    except (OSError, NotImplementedError):
        pytest.skip("Symlinks auf diesem System nicht erlaubt (Windows ohne SeCreateSymbolicLink)")

    with pytest.raises(HTTPException) as exc:
        brain.api_brain_vault_file(path="evil.md")

    assert exc.value.status_code in (400, 403)


def test_vault_file_fails_closed_without_tenant(tenant_vault, monkeypatch):
    """Kein aufloesbarer Mandant -> kein Fallback auf einen fremden Vault."""
    monkeypatch.delenv("OBSIDIAN_VAULT_PATH", raising=False)

    def _boom(*_a, **_kw):
        raise RuntimeError("resolver down")

    monkeypatch.setattr(tenant_context_mod.tenant_context, "get_active_tenant_id", _boom)

    with pytest.raises(HTTPException) as exc:
        brain.api_brain_vault_file(path="note.md")

    assert exc.value.status_code == 500


# ---------------------------------------------------------------------------
# 03-04 — book-content bleibt im Bibliotheksbaum
# ---------------------------------------------------------------------------


def test_book_content_rejects_traversal(monkeypatch, tmp_path):
    (tmp_path / "02_Wissensbibliothek").mkdir()
    (tmp_path / ".env").write_text("SECRET=1", encoding="utf-8")
    monkeypatch.setattr("utils.batch_library_importer.resolve_vault_path", lambda: str(tmp_path))

    with pytest.raises(HTTPException) as exc:
        brain.api_library_book_content(rel_path="../.env")

    assert exc.value.status_code in (400, 403)


# ---------------------------------------------------------------------------
# 03-05 — Viewer-Write-Guard in vault.py
# ---------------------------------------------------------------------------


def test_all_mutating_vault_routes_carry_viewer_guard():
    guarded = []
    for route in vault.router.routes:
        if not isinstance(route, APIRoute):
            continue
        if not (set(route.methods or ()) & {"POST", "PUT", "PATCH", "DELETE"}):
            continue
        names = [getattr(d.call, "__name__", "") for d in route.dependant.dependencies]
        assert "forbid_viewer_writes" in names, f"{route.path} ohne Viewer-Guard"
        guarded.append(route.path)

    assert {"/api/vault/edit", "/api/vault", "/api/vault/generate-index"} <= set(guarded)


@pytest.mark.parametrize("path,mutating", [("/api/vault/edit", True), ("/api/vault", True)])
def test_viewer_is_rejected_on_mutation(monkeypatch, path, mutating):
    """Rolle 'viewer' -> 403 Forbidden, noch bevor ein Handler laeuft."""
    import archon.routers.auth as auth_mod

    monkeypatch.setattr(auth_mod, "get_current_user_from_request", lambda _r: {"role": "viewer"})

    request = _request("POST" if mutating else "GET")
    with pytest.raises(HTTPException) as exc:
        vault._forbid_viewer_writes(request)

    assert exc.value.status_code == 403


def test_viewer_may_read(monkeypatch):
    import archon.routers.auth as auth_mod

    monkeypatch.setattr(auth_mod, "get_current_user_from_request", lambda _r: {"role": "viewer"})

    vault._forbid_viewer_writes(_request("GET"))  # kein Raise
