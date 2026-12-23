"""Ordner ohne Datenbank zaehlen in der Wartungsschleife nicht als Mandant."""
from types import SimpleNamespace


def test_folder_without_db_is_no_tenant(tmp_path, monkeypatch):
    import backend.tenant_context as tc
    from backend import workflow_scheduler as ws

    for name, filename in (("with-db", "memory.db"), ("profile-only", "company_profile.json")):
        (tmp_path / name).mkdir()
        (tmp_path / name / filename).write_bytes(b"")
    monkeypatch.setattr(tc, "tenant_context", SimpleNamespace(
        tenants_base_dir=str(tmp_path), get_active_tenant_id=lambda: "with-db"))
    assert ws._integration_tenant_ids() == ["with-db"]
