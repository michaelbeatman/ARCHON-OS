"""Wiederherstellungstest: ruhende Datenbanken und archivierte Mandanten."""
import os
import time

import scripts.automated_restore_test as rt


def _setup(tmp_path, monkeypatch, source_age, replica_age):
    source = tmp_path / "tenants" / "firma" / "deals.db"
    replica = tmp_path / "replicas" / "tenants" / "firma" / "deals.db"
    now = time.time()
    for path, age in ((source, source_age), (replica, replica_age)):
        path.parent.mkdir(parents=True)
        path.write_bytes(b"x")
        os.utime(path, (now - age, now - age))
    monkeypatch.setattr(rt, "_litestream_source_path", lambda _replica: source.as_posix())
    return source, str(replica)


def test_idle_database_is_not_stale(tmp_path, monkeypatch):
    _, replica = _setup(tmp_path, monkeypatch, source_age=90000, replica_age=89995)
    assert rt._litestream_replica_lag_s(replica, rt._litestream_replica_age_s(replica)) == 0


def test_replica_behind_live_database_is_stale(tmp_path, monkeypatch):
    _, replica = _setup(tmp_path, monkeypatch, source_age=10, replica_age=5000)
    lag = rt._litestream_replica_lag_s(replica, rt._litestream_replica_age_s(replica))
    assert lag > rt.LITESTREAM_MAX_AGE_S


def test_only_replica_of_removed_tenant_is_orphaned(tmp_path, monkeypatch):
    source, replica = _setup(tmp_path, monkeypatch, 10, 10)
    other = str(tmp_path / "tenants" / "firma" / "ops.db")
    monkeypatch.setattr(rt, "_tenant_dbs_present", lambda: [str(source), other])
    assert not rt._is_orphaned_tenant_replica(replica)
    monkeypatch.setattr(rt, "_tenant_dbs_present", lambda: [other])
    assert rt._is_orphaned_tenant_replica(replica)
    monkeypatch.setattr(rt, "_tenant_dbs_present", lambda: [])
    assert not rt._is_orphaned_tenant_replica(replica)
