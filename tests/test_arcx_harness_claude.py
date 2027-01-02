"""Claude Code als Baustein: eigene Anmeldung, eigene Kostengrenze, Abo kostet in Archon nichts."""
from __future__ import annotations

import json
import os
import stat
import sys

import pytest

import backend.arcx_harness as harness
from backend import role_budget_engine as budget
from backend.arcx_harness import HarnessUsage
from backend.arcx_harness_claude import ClaudeCodeDriver
from backend.arcx_runtime import check_harness_login, execute_aex_plugin
from backend.node_plugin_params import node_plugin_requires_hitl

# Spielt Claude Code nach: Anmeldestatus und die Zeilen von --output-format stream-json.
FAKE = '''#!{python}
import json, os, sys, time
if sys.argv[1:] == ["auth", "status"]:
    login = {login!r}
    print(json.dumps({{"loggedIn": bool(login), "authMethod": login or "none"}}))
    sys.exit(0 if login else 1)
job = json.loads(sys.stdin.read())
open(job["log"], "w").write(json.dumps({{"argv": sys.argv, "env": dict(os.environ)}}))
open("a.txt", "w").write("neu\\n")
usage = {{"input_tokens": 1000, "cache_read_input_tokens": 5000, "output_tokens": 100}}
for _ in range(2):
    print(json.dumps({{"type": "assistant", "message": {{"id": "m1", "usage": usage}}}}), flush=True)
time.sleep(job.get("pause", 0))
print(json.dumps({{"type": "result", "subtype": job.get("subtype", "success"), "is_error": job.get("is_error", False),
    "result": job.get("result", "Erledigt."), "total_cost_usd": 0.25,
    "modelUsage": {{"x": {{"inputTokens": 2000, "cacheReadInputTokens": 9000, "outputTokens": 200}}}}}}), flush=True)
sys.exit(1 if job.get("is_error") else 0)
'''


@pytest.fixture()
def run(tmp_path, monkeypatch):
    if sys.platform == "win32":
        pytest.skip("Das nachgespielte Programm ist ein POSIX-Skript")
    folder = tmp_path / "projekte" / "app"
    folder.mkdir(parents=True)
    (folder / "a.txt").write_text("alt\n", encoding="utf-8")
    program = tmp_path / "bin" / "claude"
    program.parent.mkdir()
    monkeypatch.setenv("PATH", f"{program.parent}{os.pathsep}{os.environ['PATH']}")
    monkeypatch.setenv("CLAUDE_CONFIG_DIR", str(tmp_path / "claude"))
    monkeypatch.setenv("ANTHROPIC_API_KEY", "archon-key")
    monkeypatch.setenv("ARCHON_FILE_ROOTS", str(tmp_path / "projekte"))
    monkeypatch.setattr(harness, "_strict_privacy", lambda: False)
    monkeypatch.setattr("backend.daily_budget._budget_config", lambda: {"daily_budget": 50})
    bank = budget.BudgetBank(db_path=str(tmp_path / "budget.db"))
    monkeypatch.setattr(budget, "budget_bank", bank)

    async def go(login="claude.ai", node=None, model=None, cap="1.00", **job):
        program.write_text(FAKE.format(python=sys.executable, login=login), encoding="utf-8")
        program.chmod(program.stat().st_mode | stat.S_IXUSR)
        params = {"prompt": json.dumps({"log": str(tmp_path / "log.json"), **job}),
                  "workspace_dir": str(folder), "max_cost_eur": cap, "model": model}
        res = await execute_aex_plugin(
            "claude-code", params, {"id": "s", "agent_id": "dev", "hitl_approved": True, **(node or {})},
            artifact_base_dir=tmp_path / "artefakte")
        assert (folder / "a.txt").read_text(encoding="utf-8") == "alt\n"
        return res

    setattr(go, "log", tmp_path / "log.json")
    setattr(go, "bank", bank)
    return go


def _booked(bank):
    with budget._get_conn(bank.db_path) as conn:
        row = conn.execute(
            "SELECT COALESCE(SUM(tokens_used),0), COALESCE(SUM(cost_usd),0) FROM role_daily_budget_ledger").fetchone()
        holds = conn.execute("SELECT COUNT(*) FROM budget_reservations WHERE status='reserved'").fetchone()
    return int(row[0]), round(float(row[1]), 4), int(holds[0])


async def test_abo_kostet_in_archon_nichts(run):
    res = await run()
    assert res["status"] == "ok" and res["changed_files"] == [{"path": "a.txt", "change": "geändert"}]
    assert (res["cost_usd"], res["plan_value_usd"], res["cost_unverified"]) == (0.0, 0.25, False)
    assert _booked(run.bank) == (2200, 0.0, 0)


async def test_bezahltes_konto_wird_gebucht(run):
    res = await run(login="console")
    assert res["cost_usd"] == 0.25 and "plan_value_usd" not in res
    assert _booked(run.bank) == (2200, 0.25, 0)


async def test_verbrauchtes_budget_sperrt_nur_bezahlte_laeufe(run, monkeypatch):
    monkeypatch.setattr("backend.daily_budget._budget_config", lambda: {"daily_budget": 0.01})
    blocked = await run(login="console")
    assert blocked["status"] == "error" and not run.log.exists()
    assert (await run())["status"] == "ok"


async def test_ohne_anmeldung_startet_nichts(run):
    res = await run(login="")
    assert res["error_code"] == "HARNESS_NOT_LOGGED_IN" and "claude auth login" in res["error"]
    assert not run.log.exists()


async def test_abgelaufene_anmeldung_sperrt_bis_zur_neuen(run, tmp_path):
    login = tmp_path / "claude" / ".credentials.json"
    login.parent.mkdir()
    login.write_text("{}", encoding="utf-8")
    first = await run(is_error=True, result="OAuth session expired and could not be refreshed")
    assert first["error_code"] == "HARNESS_NOT_LOGGED_IN" and "abgelaufen" in first["error"]
    # Der zweite Auftrag startet das Programm nicht mehr, auch wenn es sich angemeldet meldet.
    run.log.unlink()
    assert (await run())["error_code"] == "HARNESS_NOT_LOGGED_IN" and not run.log.exists()
    with pytest.raises(harness.HarnessError, match="abgelaufen"):
        check_harness_login("claude_print")
    os.utime(login, ns=(1, 1))  # neue Anmeldung
    assert (await run())["status"] == "ok"


async def test_startbefehl_und_umgebung(run):
    await run(node={"model": "openrouter/irgendwas"})
    seen = json.loads(run.log.read_text(encoding="utf-8"))
    argv = seen["argv"]
    assert "--restricted" in argv and argv[argv.index("--tools") + 1] == "Read,Glob,Grep,Edit,Write"
    # Das Modell der Station gehoert zu Archons Liste und gilt hier nicht.
    assert argv[argv.index("--model") + 1] == "sonnet" and float(argv[argv.index("--max-budget-usd") + 1]) > 0
    # Archons Schluessel kommt nicht mit: Sonst liefe der Baustein heimlich auf bezahlte Rechnung.
    assert "ANTHROPIC_API_KEY" not in seen["env"] and seen["env"]["HOME"] != os.environ.get("HOME")


async def test_unerlaubtes_modell(run):
    assert (await run(model="--help"))["error_code"] == "MODEL_NOT_ALLOWED"


async def test_kostengrenze_meldet_klartext(run):
    res = await run(subtype="error_max_budget_usd", is_error=True, result="")
    assert res["error_code"] == "TASK_EUR_BUDGET_EXCEEDED" and res["needs_human"]


async def test_fehlermeldung_kommt_an(run):
    res = await run(is_error=True, result="Limit erreicht")
    assert res["error_code"] == "HARNESS_FAILED" and "Limit erreicht" in res["error"]


async def test_abbruch_vor_der_abrechnung_bucht_die_ganze_grenze(run):
    res = await run(login="console", pause=30, node={"timeout_sec": 15})
    assert res["error_code"] == "HARNESS_TIMEOUT" and res["cost_unverified"]
    assert _booked(run.bank)[1] == round(1.0 / budget.USD_TO_EUR_RATE, 4)


def test_freigabepflicht_und_unlesbare_zeilen():
    assert node_plugin_requires_hitl("aex:claude-code")
    usage = HarnessUsage()
    for line in ("", "kein json", "[]", '{"type": "system"}'):
        ClaudeCodeDriver().read_line(line, usage)
    assert usage.tokens == 0 and usage.reported_cost_usd is None
