"""Die Verfahrensdokumentation nennt die installierte Version, keine alte feste Zahl."""

from __future__ import annotations

import json

from backend import compliance_engine


def test_version_comes_from_config_when_no_version_file(tmp_path, monkeypatch):
    (tmp_path / "config").mkdir()
    (tmp_path / "config" / "version.json").write_text(json.dumps({"version": "v9.9.9"}), encoding="utf-8")
    monkeypatch.setattr(compliance_engine, "WORKSPACE_DIR", str(tmp_path))

    engine = object.__new__(compliance_engine.ComplianceEngine)

    assert engine._read_system_version() == "v9.9.9"
