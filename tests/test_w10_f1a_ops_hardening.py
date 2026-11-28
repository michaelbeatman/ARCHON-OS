# -*- coding: utf-8 -*-
"""Welle F1a / Domäne 10 — Betriebs-Härtung ohne Container-Restart.

Die Tests lesen ausschließlich die ausgelieferten Dateien und simulieren
Cron-Shellpfade mit einem Fake-`curl`. Es werden keine Container gestartet,
keine Dienste neu geladen und keine Geheimnisse benötigt.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

TASKS = ROOT / "ansible" / "roles" / "archon_node" / "tasks" / "main.yml"
VARS = ROOT / "ansible" / "roles" / "archon_node" / "vars" / "main.yml"
CI = ROOT / ".github" / "workflows" / "ci.yml"


def _task_block(task_name: str) -> list[str]:
    """Zeilen eines Ansible-Tasks (bis zur nächsten `- name:`/Top-Level-Keys)."""
    lines = TASKS.read_text(encoding="utf-8").splitlines()
    start = next(
        i for i, line in enumerate(lines)
        if line.strip() == f"- name: {task_name}"
    )
    block: list[str] = []
    for line in lines[start + 1:]:
        if line.startswith("- ") or (line and not line[0].isspace()):
            break
        block.append(line)
    return block


def _cron_job(task_name: str) -> str:
    """`job:` eines Cron-Tasks, aufgelöst für einfache und gefaltete Scalare."""
    block = _task_block(task_name)
    idx = next(i for i, line in enumerate(block) if line.strip().startswith("job:"))
    raw = block[idx].split("job:", 1)[1].strip()
    if raw in (">-", ">", "|", "|-"):
        parts: list[str] = []
        for line in block[idx + 1:]:
            if not line.strip():
                continue
            if line.startswith("    ") and not line.startswith("      "):
                break
            parts.append(line.strip())
        return " ".join(parts)
    # YAML-Double-Quoted-Scalar: \" == " (Shell sieht später echte Anführungszeichen)
    return raw.strip('"').replace('\\"', '"')


def _env_example() -> dict[str, str]:
    values: dict[str, str] = {}
    for raw in (ROOT / ".env.example").read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            values[key.strip()] = value.strip()
    return values


# ---------------------------------------------------------------------------
# HIGH — externer Dead-Man-Cron darf nicht bedingungslos "ok" senden
# ---------------------------------------------------------------------------


_FAKE_CURL = """curl() {
  payload=""
  prev=""
  for arg in "$@"; do
    if [ "$prev" = "-d" ] || [ "$prev" = "--data-binary" ]; then payload="$arg"; fi
    prev="$arg"
  done
  case " $* " in
    *"127.0.0.1:8501/livez"*) return "__LIVEZ_RC__" ;;
  esac
  if [ -n "$payload" ]; then printf '%s' "$payload" > posted.json; fi
  return 0
}
"""


def _run_deadman_cron(tmp_path: Path, *, livez_rc: int) -> dict:
    job = _FAKE_CURL.replace("__LIVEZ_RC__", str(livez_rc))
    job += _cron_job("Schedule independent external dead-man heartbeat (Audit D10/M4)").replace(
        "{{ archon_install_root }}", "."
    )
    (tmp_path / ".env").write_text(
        "ARCHON_HEARTBEAT_WEBHOOK_URL=http://receiver.invalid/hook\n",
        encoding="utf-8", newline="\n",
    )
    (tmp_path / "logs").mkdir(exist_ok=True)

    capture = tmp_path / "posted.json"
    (tmp_path / "job.sh").write_text(job, encoding="utf-8", newline="\n")
    result = subprocess.run(["bash", "job.sh"], cwd=tmp_path, capture_output=True, text=True)
    assert result.returncode == 0, result.stderr
    assert capture.exists(), f"Cron hat keinen Webhook-POST abgesetzt: {result.stdout} {result.stderr}"
    return json.loads(capture.read_text(encoding="utf-8"))


def test_f1a_deadman_cron_sends_critical_when_livez_fails(tmp_path):
    posted = _run_deadman_cron(tmp_path, livez_rc=1)
    assert posted["status"] == "critical", posted
    assert posted["source"] == "archon-cron-heartbeat", posted
    assert posted["reason"] == "livez_probe_failed", posted


def test_f1a_deadman_cron_sends_ok_only_after_successful_livez(tmp_path):
    posted = _run_deadman_cron(tmp_path, livez_rc=0)
    assert posted["status"] == "ok", posted
    assert posted["source"] == "archon-cron-heartbeat", posted
    assert "reason" in posted, "Contract muss den Grund mittragen"


# ---------------------------------------------------------------------------
# MED — 180-Tage-NAS-Backup automatisieren und Exit-Fehler alarmieren
# ---------------------------------------------------------------------------


def test_f1a_nas_backup_dir_is_configurable_at_deploy_time(tmp_path):
    script = (
        "import backup_archon as b; print(b.NAS_BACKUP_DIR)"
    )
    env = os.environ.copy()
    env["PYTHONPATH"] = str(ROOT)
    env["ARCHON_NAS_BACKUP_DIR"] = str(tmp_path / "nas")
    out = subprocess.check_output(
        [sys.executable, "-c", script], cwd=ROOT, env=env, text=True
    ).strip()
    assert out == str(tmp_path / "nas"), (
        f"backup_archon.py ignoriert ARCHON_NAS_BACKUP_DIR: {out!r}"
    )


def test_f1a_nas_backup_is_scheduled_with_alarm():
    job = _cron_job("Schedule daily 7d/180d NAS backup (Audit D10)")
    job = job.replace("{{ archon_local_backup_days }}", "7")
    job = job.replace("{{ archon_nas_backup_days }}", "180")
    assert "backup_archon.py" in job
    assert "--local-days 7" in job and "--nas-days 180" in job
    assert "||" in job, "Exit 1 muss den Alarmpfad auslösen"
    assert "archon-nas-backup-cron" in job
    vars_text = VARS.read_text(encoding="utf-8")
    assert "archon_nas_backup_dir:" in vars_text
    assert "Y:\\\\_ARCHON Backups" in vars_text


def test_f1a_periodic_test_crons_alarm_on_exit_error():
    for task in (
        "Schedule periodic Litestream restore test (Audit D10)",
        "Schedule periodic chaos resilience suite (Audit D10/F043)",
    ):
        job = _cron_job(task)
        assert "||" in job, f"{task}: Exit 1 landet nur im Log"
        assert "critical" in job, f"{task}: kein kritischer Alarm konfiguriert"


# ---------------------------------------------------------------------------
# MED — Caddy: veröffentlichter Port 443 braucht echten TLS-Listener + HSTS
# ---------------------------------------------------------------------------


def test_f1a_caddy_443_has_tls_hsts_and_same_routes():
    caddy = (ROOT / "config" / "caddy" / "Caddyfile").read_text(encoding="utf-8")
    compose = (ROOT / "docker-compose.yml").read_text(encoding="utf-8")
    assert '"443:443"' in compose, "Port 443 darf nicht ohne Listener veröffentlicht werden"
    assert re.search(r"(?m)^:443\s*\{", caddy), "kein :443-Site-Block"
    block = caddy.split(":443 {", 1)[1].split("\n}", 1)[0]
    assert "tls internal" in block, ":443 ohne TLS-Terminierung"
    assert "Strict-Transport-Security" in block, ":443 ohne HSTS-Header"
    assert 'X-Content-Type-Options "nosniff"' in caddy
    assert "import gateway_routes" in block, "HTTPS darf nicht andere Routen bedienen"
    assert caddy.count("{") == caddy.count("}"), "Caddyfile-Klammern unausgeglichen"


# ---------------------------------------------------------------------------
# MED — Authelia: keine Dummy-Hashes im Repo, Bootstrap hart gegated
# ---------------------------------------------------------------------------


def test_f1a_authelia_contract_is_real_and_gated():
    users = (ROOT / "config" / "authelia" / "users_database.yml").read_text(encoding="utf-8")
    config = (ROOT / "config" / "authelia" / "configuration.yml").read_text(encoding="utf-8")
    ci_text = CI.read_text(encoding="utf-8")
    tasks = TASKS.read_text(encoding="utf-8")

    assert "dummyhash" not in users.lower(), "Dummy-Argon2id-Hash ausgeliefert"
    assert "$argon2id$" not in users, "kein echter Hash darf ins Repo"
    assert "BOOTSTRAP_REQUIRED" in users, "Placeholder muss explizit fail-closed sein"
    assert "algorithm: argon2" in config
    assert "disable: false" in config and "issuer: ArchonOS" in config
    assert "max_retries: 5" in config
    assert "Authelia-Bootstrap-Gate" in ci_text, "CI-Gate fehlt"
    assert "argon2id" in ci_text or "dummyhash" in ci_text
    assert "Authelia Bootstrap-Gate" in tasks, "Deploy-Gate fehlt"


# ---------------------------------------------------------------------------
# MED — Chaos-SLA als echter CI-Gate statt nur Cron-Log
# ---------------------------------------------------------------------------


def test_f1a_ci_wires_resolved_compose_chaos_gate():
    ci_text = CI.read_text(encoding="utf-8")
    assert "Chaos-SLA-Gate" in ci_text, "kein Chaos-Gate in CI"
    assert '"docker", "compose", "--env-file", ".env.example", "config"' in ci_text
    assert "AUTOHEAL_INTERVAL_S" in ci_text and "AUTOHEAL_HEALTH_GATE" in ci_text
    assert "continue-on-error" not in ci_text.split("Chaos-SLA-Gate", 1)[1].split("frontend-build:", 1)[0]

    alerts = (ROOT / "config" / "prometheus" / "alerts.yml").read_text(encoding="utf-8")
    assert "nicht verdrahtet" not in alerts.lower(), "veraltete Falschbehauptung im Alert-Kommentar"
    assert "Chaos-SLA-Gate" in alerts


# ---------------------------------------------------------------------------
# MED — verschluckter Watchdog-Startfehler: externe Eskalation ist wirksam
# ---------------------------------------------------------------------------


def test_f1a_watchdog_start_failure_escalates_via_deployed_autoheal(monkeypatch):
    """Der ausgelieferte Autoheal restartet auch ohne Docker-Health-Gate.

    `main.py` darf in dieser Welle nicht angefasst werden; der Beweis läuft
    deshalb über den externen Supervisionspfad (/livez 503 + watchdog_stale).
    """
    deployed = _env_example()
    assert deployed["AUTOHEAL_HEALTH_GATE"] == "0"
    assert deployed["AUTOHEAL_INTERVAL_S"] == "5"
    assert deployed["AUTOHEAL_FAILURES"] == "2"

    import scripts.archon_autoheal as autoheal

    monkeypatch.setattr(
        autoheal, "probe",
        lambda: {"ok": False, "watchdog_stale": True, "detail": "watchdog alive=false"},
    )
    monkeypatch.setattr(
        autoheal, "container_state",
        lambda: {"status": "running", "health": "healthy"},
    )
    calls: list[tuple[str, str]] = []

    class _Stop(Exception):
        pass

    def _restart() -> bool:
        calls.append(("POST", "stop+start"))
        raise _Stop  # Loop nach dem ersten Eingriff verlassen

    monkeypatch.setattr(autoheal, "_do_restart", _restart)
    monkeypatch.setattr(autoheal.time, "sleep", lambda _s: None)
    try:
        autoheal.main()
    except _Stop:
        pass
    assert calls == [("POST", "stop+start")], "watchdog_stale wurde nicht eskaliert"

    src = (ROOT / "scripts" / "archon_autoheal.py").read_text(encoding="utf-8")
    stale = src.index('elif result.get("watchdog_stale")')
    gate = src.index("elif HEALTH_GATE and state.get")
    assert stale < gate, "Health-Gate darf den Watchdog-Eingriff nicht blockieren"
