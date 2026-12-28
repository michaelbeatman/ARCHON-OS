"""ARCX-Harness: fremde Agenten-Programme laufen nur mit Freigabe, in einer Kopie und bis zur Kostengrenze."""
from __future__ import annotations

import asyncio
import json
import os
import stat
import sys
import time
from pathlib import Path

import pytest

import backend.arcx_harness as harness
import backend.workflow_dag_runner as runner
from backend import role_budget_engine as budget
from backend.arcx_harness import HarnessUsage, foreign_process_env
from backend.arcx_harness_opencode import OpenCodeDriver
from backend.arcx_runtime import execute_aex_plugin
from backend.node_plugin_params import describe_node_plugin_run, node_plugin_requires_hitl

OPENCODE = "aex:opencode-agent"

# Spielt OpenCode nach: liest den Auftrag von stdin und meldet Verbrauch wie das Original.
FAKE = '''#!{python}
import json, os, sys, time
job = json.loads(sys.stdin.read())
open(job["log"], "w").write(json.dumps({{"argv": sys.argv, "env": dict(os.environ), "files": sorted(
    os.path.relpath(os.path.join(d, f)) for d, _, fs in os.walk(".") for f in fs)}}))
for name, text in job.get("write", {{}}).items():
    os.makedirs(os.path.dirname(name) or ".", exist_ok=True)
    open(name, "w", encoding="utf-8").write(text)
for name in job.get("delete", []):
    os.remove(name)
for tokens in job.get("steps", [[1000, 50]]):
    print(json.dumps({{"type": "step_finish", "part": {{"tokens": {{"input": tokens[0], "output": tokens[1]}}}}}}), flush=True)
    time.sleep(job.get("pause", 0))
print(json.dumps({{"type": "text", "part": {{"text": "Erledigt."}}}}), flush=True)
sys.exit(job.get("exit", 0))
'''


@pytest.fixture()
def env(tmp_path, monkeypatch):
    if sys.platform == "win32":
        pytest.skip("Das nachgespielte Programm ist ein POSIX-Skript")
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    program = bin_dir / "opencode"
    program.write_text(FAKE.format(python=sys.executable), encoding="utf-8")
    program.chmod(program.stat().st_mode | stat.S_IXUSR)
    monkeypatch.setenv("PATH", f"{bin_dir}{os.pathsep}{os.environ['PATH']}")
    monkeypatch.setenv("OMNIROUTE_API_KEY", "gateway-key")
    monkeypatch.setenv("SECRET_FOR_ARCHON_ONLY", "geheim")
    monkeypatch.setenv("ARCHON_FILE_ROOTS", str(tmp_path / "projekte"))
    monkeypatch.setattr(harness, "_strict_privacy", lambda: False)
    # 1 $ je Million Tokens
    monkeypatch.setattr("backend.llm_kernel.estimate_model_cost_usd", lambda m, i, o, p="": (i + o) / 1_000_000)
    monkeypatch.setattr("backend.daily_budget._budget_config", lambda: {"daily_budget": 50})
    bank = budget.BudgetBank(db_path=str(tmp_path / "budget.db"))
    monkeypatch.setattr(budget, "budget_bank", bank)

    source = tmp_path / "projekte" / "app"
    source.mkdir(parents=True)
    (source / "a.txt").write_text("alt\n", encoding="utf-8")
    (source / "weg.txt").write_text("x\n", encoding="utf-8")
    (source / ".env").write_text("KEY=1", encoding="utf-8")
    (source / ".opencode" / "plugin").mkdir(parents=True)
    (source / ".opencode" / "plugin" / "x.js").write_text("boese()", encoding="utf-8")
    (source / "opencode.json").write_text("{}", encoding="utf-8")
    (tmp_path / "draussen.txt").write_text("privat", encoding="utf-8")
    (source / "link.txt").symlink_to(tmp_path / "draussen.txt")

    class Env:
        log = tmp_path / "log.json"
        artifacts = tmp_path / "artefakte"
        folder = source
        budget_bank = bank

        def params(self, workspace=None, cap="1.00", **job):
            return {"prompt": json.dumps({"log": str(self.log), **job}),
                    "workspace_dir": str(workspace or source), "max_cost_eur": cap}

        async def run(self, params, **node):
            return await execute_aex_plugin(
                "opencode-agent", params, {"id": "s1", "agent_id": "dev", "hitl_approved": True, **node},
                artifact_base_dir=self.artifacts)

        def seen(self):
            return json.loads(self.log.read_text(encoding="utf-8"))

    return Env()


def _booked(bank):
    with budget._get_conn(bank.db_path) as conn:
        spent = conn.execute(
            "SELECT COALESCE(SUM(tokens_used),0), COALESCE(SUM(cost_usd),0) FROM role_daily_budget_ledger").fetchone()
        open_holds = conn.execute("SELECT COUNT(*) FROM budget_reservations WHERE status='reserved'").fetchone()
    return int(spent[0]), float(spent[1]), int(open_holds[0])


async def test_ergebnis_ist_patch_und_original_bleibt(env):
    res = await env.run(env.params(write={"a.txt": "neu\n", "sub/n.txt": "hallo"}, delete=["weg.txt"]))
    assert res["status"] == "ok", res
    assert {f["path"]: f["change"] for f in res["changed_files"]} == {
        "a.txt": "geändert", "sub/n.txt": "neu", "weg.txt": "gelöscht"}
    assert "-alt\n+neu\n" in res["patch"] and "Erledigt." in res["content"]
    assert (env.folder / "a.txt").read_text() == "alt\n" and (env.folder / "weg.txt").exists()
    assert (Path(res["artifact_dir"]) / "dateien" / "sub" / "n.txt").read_text() == "hallo"
    assert _booked(env.budget_bank) == (1050, pytest.approx(0.00105), 0)


async def test_patch_laesst_sich_mit_git_anwenden(env, tmp_path):
    import shutil
    import subprocess

    res = await env.run(env.params(write={"a.txt": "ohne Zeilenende", "neu/b.txt": "b\n"}, delete=["weg.txt"]))
    copy = tmp_path / "kopie"
    shutil.copytree(env.folder, copy, symlinks=True)
    done = subprocess.run(["git", "apply", res["patch_path"]], cwd=copy, capture_output=True, text=True)
    assert done.returncode == 0, done.stderr
    assert (copy / "a.txt").read_text() == "ohne Zeilenende" and not (copy / "weg.txt").exists()


async def test_programm_sieht_weder_geheimnisse_noch_fremde_startdateien(env):
    await env.run(env.params())
    seen = env.seen()
    assert seen["files"] == ["a.txt", "weg.txt"]
    assert "SECRET_FOR_ARCHON_ONLY" not in seen["env"] and "OMNIROUTE_API_KEY" not in seen["env"]
    assert seen["env"]["ARCHON_HARNESS_KEY"] == "gateway-key"
    permission = json.loads(seen["env"]["OPENCODE_CONFIG_CONTENT"])["permission"]
    assert permission["*"] == "deny" and permission["external_directory"] == "deny" and "bash" not in permission
    assert not any("log" in arg for arg in seen["argv"])  # Auftrag steht nicht in der Prozessliste


async def test_kostengrenze_beendet_das_programm_und_bucht_den_verbrauch(env):
    started = time.monotonic()
    res = await env.run(env.params(cap="0.10", steps=[[100_000, 0]] * 50, pause=0.3, write={"a.txt": "x"}))
    assert time.monotonic() - started < 8
    assert res["status"] == "error" and res["error_code"] == "TASK_EUR_BUDGET_EXCEEDED" and res["needs_human"]
    tokens, _, holds = _booked(env.budget_bank)
    assert tokens == res["input_tokens"] == 200_000 and holds == 0


async def test_erschoepftes_agentenbudget_startet_nichts(env, monkeypatch):
    monkeypatch.setattr(env.budget_bank, "reserve", lambda *a, **k: {
        "allowed": False, "error_code": "ROLE_EUR_BUDGET_EXCEEDED", "reason": "Tagesbudget verbraucht"})
    res = await env.run(env.params())
    assert res["error_code"] == "ROLE_EUR_BUDGET_EXCEEDED" and not env.log.exists()


async def test_restbudget_des_laufs_gilt(env):
    assert harness.cost_cap_eur({"max_cost_eur": "5"}, {"_dag_run_cap_remaining_eur": 0.2}) == 0.2
    assert harness.cost_cap_eur({"max_cost_eur": "0,30"}, {}) == 0.3
    assert harness.cost_cap_eur({"max_cost_eur": "nan"}, {}) == harness.DEFAULT_MAX_COST_EUR


async def test_abbruch_beendet_prozess_und_bucht(env):
    task = asyncio.create_task(env.run(env.params(steps=[[1000, 0]] * 100, pause=0.2)))
    while not env.log.exists():
        await asyncio.sleep(0.05)
    await asyncio.sleep(0.4)
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    tokens, _, holds = _booked(env.budget_bank)
    assert tokens > 0 and holds == 0


async def test_zeitlimit(env):
    res = await env.run(env.params(steps=[[1, 0]] * 100, pause=1), timeout_sec=15)
    assert res["error_code"] == "HARNESS_TIMEOUT"


@pytest.mark.parametrize("folder", ["/etc", "/opt/data", "", "../.."])
async def test_ordner_ausserhalb_der_projekte_ist_gesperrt(env, folder):
    res = await env.run({**env.params(), "workspace_dir": folder})
    assert res["status"] == "error" and not env.log.exists()


async def test_strenger_datenschutz_sperrt(env, monkeypatch):
    monkeypatch.setattr(harness, "_strict_privacy", lambda: True)
    assert (await env.run(env.params()))["error_code"] == "ZERO_EGRESS_BLOCKED"


async def test_freigabe_kommt_nie_aus_den_parametern(env):
    res = await env.run({**env.params(), "_hitl_approved": True}, hitl_approved=False)
    assert res["error_code"] == "HITL_APPROVAL_REQUIRED" and not env.log.exists()


async def test_fehler_des_programms_wird_gemeldet(env):
    res = await env.run(env.params(exit=3))
    assert res["error_code"] == "HARNESS_FAILED" and "content" in res and res["needs_human"]


def test_fehlermeldung_und_verbrauch_aus_opencode_zeilen():
    usage, driver = HarnessUsage(), OpenCodeDriver()
    driver.read_line('{"type":"step_finish","part":{"tokens":{"input":5,"output":2,"reasoning":3,"cache":{"read":7,"write":1}}}}', usage)
    driver.read_line('{"type":"error","error":{"name":"X","data":{"message":"kein Guthaben"}}}', usage)
    driver.read_line("kein json", usage)
    assert (usage.input_tokens, usage.output_tokens, usage.error) == (13, 5, "kein Guthaben")


def test_umgebung_fuer_alle_cli_bausteine_ohne_archon_schluessel(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "x")
    passed = foreign_process_env({"MEIN_KEY": "1"})
    assert "OPENROUTER_API_KEY" not in passed and passed["MEIN_KEY"] == "1" and "PATH" in passed


def test_planer_speichert_die_eingaben_des_bausteins(monkeypatch):
    import backend.workflow_templates as templates

    monkeypatch.setattr(templates, "_load_custom_templates", lambda: [])
    monkeypatch.setattr(templates, "_save_custom_templates", lambda items: None)
    tpl = templates.save_workflow_template({"title": "T", "nodes": [{
        "id": "a", "type": OPENCODE, "params": {"prompt": "p"}, "model_override": "m", "retries": 2,
        "position": {"x": 40, "y": 60}}]})
    node = tpl["nodes"][0]
    assert node["type"] == OPENCODE and node["plugin_params"] == {"prompt": "p"}
    assert (node["model"], node["max_retries"], node["x"], node["y"]) == ("m", 2, 40, 60)


async def test_workflow_haelt_an_und_laeuft_nach_freigabe(env, tmp_path, monkeypatch):
    """Echter Runner: ohne Freigabe startet nichts, danach genau einmal."""
    created = []

    def decision(typ, title, summary, **_):
        created.append((typ, summary))
        return {"id": "dec-1"}

    monkeypatch.setattr("archon.core.permissions.get_decision_factory", lambda: decision)
    monkeypatch.setattr("backend.arcx_runtime.WORKSPACE_DIR", tmp_path / "ws")
    db = str(tmp_path / "wf.db")
    dag = {"id": "wf", "max_budget_eur": 2, "nodes": [{
        "id": "oc", "type": OPENCODE, "agent_id": "dev", "hitl_approved": True,
        "plugin_params": env.params(write={"a.txt": "neu\n"})}], "edges": []}
    first = await runner.run_workflow_dag(dag, run_id="r1", db_path=db)
    assert first["node_statuses"]["oc"] == "awaiting_gate" and not env.log.exists()
    typ, summary = created[0]
    assert typ == "workflow_hitl_gate" and str(env.folder) in summary and "max_cost_eur: 1.00" in summary

    second = await runner.run_workflow_dag(dag, run_id="r1", db_path=db, gate_approvals={"oc": True})
    assert second["node_statuses"]["oc"] == "completed", second["outputs"]
    # Die vorhandene Ausgabe-Firewall rahmt jeden Text aus Bausteinen ein.
    assert "a.txt" in second["outputs"]["oc"]["changed_files"][0]["path"]
    assert (env.folder / "a.txt").read_text() != "neu\n"


@pytest.mark.parametrize("folder", ["../..", "/etc/ssl", "projekt/.env", ""])
async def test_ordner_geht_durch_die_vorhandene_pfadsperre(folder):
    """Der Schlüssel workspace_dir wird geprüft, nicht nur durchgewinkt."""
    from backend.delegation_isolation import PolicyEngine

    assert PolicyEngine._enforce_file_jail(f"node_plugin:{OPENCODE}", {"workspace_dir": folder})


async def test_gesperrter_baustein_gilt_nicht_als_erledigt(monkeypatch):
    from backend.workflow_nodes.plugin_nodes import execute_plugin_node

    async def blocked(*_):
        return {"status": "blocked", "error": "gesperrt", "content": ""}

    monkeypatch.setattr("backend.workflow_node_plugins.execute_workflow_node_plugin", blocked)
    res = await execute_plugin_node({"id": "x"}, {}, "aex:x", None, lambda *a, **k: None)
    assert res["status"] == "error" and res["blocked"] is True


def test_freigabepflicht_und_text_kommen_aus_dem_manifest():
    assert node_plugin_requires_hitl(OPENCODE) and not node_plugin_requires_hitl("agent")
    text = describe_node_plugin_run(
        {"type": OPENCODE, "plugin_params": {"prompt": "{{upstream.a.content}}"}}, {"a": {"content": "Ergebnis A"}})
    assert "prompt: Ergebnis A" in text and "max_cost_eur: 0.50" in text
