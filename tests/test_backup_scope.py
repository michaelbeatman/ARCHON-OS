"""Umfang der Sicherung: Betriebsdateien und versiegelte Zugangsdaten."""
import gzip
import json
import os
import sqlite3

import pytest

import backend.db_backup_manager as dbm
from scripts import backup_mirror as mirror

STAMP = "20261229_120000"


def test_state_files_come_from_config_and_data(tmp_path, monkeypatch):
    for folder in ("config", "data", "out"):
        (tmp_path / folder).mkdir()
    expected = {}
    for folder, names in (("config", dbm.STATE_FILES), ("data", dbm.DATA_STATE_FILES)):
        for name in names:
            expected[name] = {"quelle": f"{folder}/{name}"}
            (tmp_path / folder / name).write_text(json.dumps(expected[name]))
    monkeypatch.setattr(dbm, "WORKSPACE_DIR", str(tmp_path))
    monkeypatch.setattr(dbm, "_APP_DATA_DIR", str(tmp_path / "data"))
    manager = dbm.DBBackupManager()
    manager.backup_dir = str(tmp_path / "out")
    errors = []
    saved = manager._backup_state_files(STAMP, errors)
    assert errors == []
    got = {e["db_name"]: json.loads(gzip.open(e["backup_file"]).read()) for e in saved}
    assert got == expected


@pytest.fixture()
def copied(tmp_path, monkeypatch):
    source, target = tmp_path / "db", tmp_path / "nas"
    target.mkdir()
    code = mirror.setup_key(str(source))
    mirror.init_target(str(target))
    conn = sqlite3.connect(tmp_path / "ops.db")
    conn.execute("CREATE TABLE t (a)")
    conn.commit()
    conn.close()
    name = f"ops.db_{STAMP}.db.gz"
    (source / name).write_bytes(gzip.compress((tmp_path / "ops.db").read_bytes()))
    entry = {"name": name, "sha256": mirror._sha256(str(source / name))}
    (source / f"set_{STAMP}.json").write_text(json.dumps({"stamp": STAMP, "files": [entry]}))
    env = tmp_path / ".env"
    env.write_text("BEISPIEL_KEY=nur-ein-test\n")
    monkeypatch.setattr(mirror, "ENV_FILE", str(env))
    mirror.mirror(str(source), str(target))
    return target, code


def test_env_is_only_stored_sealed_and_can_be_restored(copied, tmp_path):
    target, code = copied
    for root, _dirs, files in os.walk(target):
        for name in files:
            with open(os.path.join(root, name), "rb") as handle:
                assert b"nur-ein-test" not in handle.read()
    out = tmp_path / "zurueck"
    result = mirror.restore(str(target), "neueste", str(out), code)
    assert result["databases"] == 1 and result["others"] == 1
    assert (out / "env.secret").read_text() == "BEISPIEL_KEY=nur-ein-test\n"


def test_env_cannot_be_opened_with_another_code(copied, tmp_path):
    target, _ = copied
    other, _public = mirror.generate_recovery_code()
    with pytest.raises(mirror.SealedFileError):
        mirror.restore(str(target), "neueste", str(tmp_path / "zurueck"), other)


def test_keys_from_plugin_studio_are_backed_up():
    assert dbm.SECRET_FILES["arcx_keys"].replace("\\", "/").endswith("/data/arcx_keys.env")
    assert dbm._SECRET_NAME_RE.fullmatch(f"arcx_keys_{STAMP}.secret.gz")
