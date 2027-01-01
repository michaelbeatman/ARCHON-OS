"""Linux-Update: startet als Skript, baut neu und lässt fremde Datenträger in Ruhe."""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from unittest.mock import patch

import pytest

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "scripts" / "update_archon.sh"


def test_system_updater_starts_as_script() -> None:
    env = {k: v for k, v in os.environ.items() if k != "PYTHONPATH"}
    res = subprocess.run(
        [sys.executable, "backend/system_updater.py", "--list-snapshots"],
        cwd=ROOT, env=env, capture_output=True, text=True, timeout=60,
    )
    assert res.returncode == 0, res.stderr


def test_stash_survives_conflict() -> None:
    from backend import system_updater

    calls: list[list[str]] = []

    def fake_git(args: list[str], timeout: int = 60) -> dict[str, object]:
        calls.append(args[:2])
        if args[0] == "status":
            return {"success": True, "stdout": " M config/teams.json", "stderr": ""}
        return {"success": args[:2] != ["stash", "pop"], "stdout": "", "stderr": ""}

    with patch.object(system_updater, "_run_git", side_effect=fake_git), \
         patch.object(system_updater, "_has_git_repo", return_value=True):
        res = system_updater.apply_update(make_backup=False)

    assert res["status"] == "success"
    assert res["stash_kept"] is True
    assert ["stash", "drop"] not in calls


@pytest.mark.skipif(sys.platform == "win32" or not shutil.which("bash"), reason="nur Linux")
@pytest.mark.parametrize("planned, code", [("t1_archon_data", 0), ("andere_daten", 1)])
def test_check_stops_when_data_volume_would_change(tmp_path: Path, planned: str, code: int) -> None:
    repo, bin_dir = tmp_path / "repo", tmp_path / "bin"
    (repo / "scripts").mkdir(parents=True)
    bin_dir.mkdir()
    shutil.copy(SCRIPT, repo / "scripts")
    subprocess.run(["git", "init", "-q"], cwd=repo, check=True)
    subprocess.run(
        ["git", "-c", "user.name=t", "-c", "user.email=t@example.org", "commit", "-q", "--allow-empty", "-m", "x"],
        cwd=repo, check=True,
    )
    cfg = {
        "services": {"archon-os": {"volumes": [{"type": "volume", "source": "d", "target": "/app/data"}]}},
        "volumes": {"d": {"name": planned}},
    }
    (tmp_path / "cfg.json").write_text(json.dumps(cfg))
    docker = bin_dir / "docker"
    docker.write_text(f"""#!/usr/bin/env bash
echo "$*" >> "{tmp_path}/calls"
case "$*" in
  *working_dir*) echo "{repo}" ;;
  *config_files*) echo "{repo}/docker-compose.yml" ;;
  *project.service*|*compose.service*) echo archon-os ;;
  *compose.project*) echo t1 ;;
  *'"/app/data"'*) echo t1_archon_data ;;
  *"config --format json"*) cat "{tmp_path}/cfg.json" ;;
esac
""")
    docker.chmod(0o755)
    res = subprocess.run(
        ["bash", "scripts/update_archon.sh", "--check"], cwd=repo, capture_output=True, text=True, timeout=60,
        env={**os.environ, "PATH": f"{bin_dir}:{os.environ['PATH']}"},
    )
    assert res.returncode == code, res.stdout + res.stderr
    calls = (tmp_path / "calls").read_text()
    assert " up " not in calls and "build" not in calls


@pytest.mark.skipif(sys.platform == "win32" or not shutil.which("bash"), reason="nur Linux")
@pytest.mark.parametrize("running, expected", [("ARCHON-OS-dev", "ARCHON-OS-dev"), ("keiner", "ARCHON-OS")])
def test_running_container_wins(tmp_path: Path, running: str, expected: str) -> None:
    docker = tmp_path / "docker"
    docker.write_text(f"""#!/usr/bin/env bash
if [[ "${{@: -1}}" == "{running}" ]]; then echo true; else echo false; fi
""")
    docker.chmod(0o755)
    text = SCRIPT.read_text(encoding="utf-8")
    func = text[text.index("find_container() {"):text.index("label() {")]
    res = subprocess.run(
        ["bash", "-euo", "pipefail", "-c", func + "find_container"], capture_output=True, text=True, timeout=30,
        env={"PATH": f"{tmp_path}:{os.environ['PATH']}"},
    )
    assert res.stdout.strip() == expected, res.stderr


def test_update_rebuilds_image_and_ui() -> None:
    text = SCRIPT.read_text(encoding="utf-8")
    assert "--target ui-build" in text
    assert '"${COMPOSE[@]}" build "$SERVICE"' in text
    assert "docker restart" not in text
    assert "down" not in text.split()


def test_server_stack_reloads_only_on_request() -> None:
    compose = (ROOT / "docker-compose.dev.yml").read_text(encoding="utf-8")
    command = next(line for line in compose.splitlines() if "uvicorn main:app" in line)
    assert command.count("--reload") == 1 and "${ARCHON_DEV_RELOAD:+--reload}" in command
