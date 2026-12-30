"""Regression test: apply_hermes_update persists latest_release_tag to version state."""

from unittest.mock import patch

from backend import hermes_updater


class _FakeDockerCli:
    def post(self, endpoint, body=None):
        return 200, '{"status":"Status: Image is up to date"}'

    def get_json(self, endpoint):
        if endpoint.startswith("/containers/"):
            return {"Image": "sha256:newimage112", "State": {"Running": True, "Status": "running"}}
        return None


def test_apply_hermes_update_persists_latest_release_tag(tmp_path, monkeypatch):
    state_file = tmp_path / "hermes_installed_version.json"
    monkeypatch.setattr(hermes_updater, "_version_state_path", lambda: state_file)
    monkeypatch.setattr(hermes_updater, "_make_docker_client", lambda: _FakeDockerCli())
    monkeypatch.setattr(hermes_updater, "_resolve_core_container", lambda _cli: ("hermes", {"Image": "sha256:newimage112", "State": {"Running": True, "Status": "running"}}))
    monkeypatch.setattr(hermes_updater, "_exec_hermes_version", lambda _cli, _name: None)
    monkeypatch.setattr(hermes_updater, "recreate_container_with_new_image", lambda _cli, _name, _img: (True, "ok"))

    fake_updates = {
        "latest_release_tag": "v1.1.2",
        "latest_commit_sha": "d87785571234567890",
    }
    with patch.object(hermes_updater, "check_hermes_updates", return_value=fake_updates):
        res = hermes_updater.apply_hermes_update(channel="latest", auto_restart=True)

    assert res["status"] == "success"
    assert res["installed_version"] == "v1.1.2"
    assert res["installed_sha"] == "d87785571234567890"
    assert state_file.exists()
