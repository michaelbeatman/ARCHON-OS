"""Codex als Baustein: eigene Anmeldung, Preis aus dem Protokoll, Dateien nur ueber eigene Werkzeuge."""
from __future__ import annotations

import json
import os
import stat
import subprocess
import sys

import pytest

import backend.arcx_harness as harness
import backend.arcx_harness_files_mcp as files_mcp
from backend import role_budget_engine as budget
from backend.arcx_harness import HarnessUsage
from backend.arcx_harness_codex import CodexDriver, _request_cost
from backend.arcx_runtime import execute_aex_plugin
from backend.node_plugin_params import node_plugin_requires_hitl

TID = "01a2bd1b-24b3-7640-931b-51b15aafac46"
# Spielt Codex nach: Anmeldestatus, Zeilen von --json und das Protokoll in CODEX_HOME.
FAKE = '''#!{python}
import json, os, pathlib, sys, time
if sys.argv[1:] == ["login", "status"]:
    login = {login!r}
    print(login or "Not logged in", file=sys.stderr)
    sys.exit(0 if login else 1)
job = json.loads(sys.stdin.read())
open(job["log"], "w").write(json.dumps({{"argv": sys.argv, "env": dict(os.environ)}}))
open("a.txt", "w").write("neu\\n")
say = lambda **event: print(json.dumps(event), flush=True)
say(type="thread.started", thread_id="{tid}")
say(type="turn.started")
folder = pathlib.Path(os.environ["CODEX_HOME"], "sessions/2026/12/28"); folder.mkdir(parents=True, exist_ok=True)
total = dict(input_tokens=0, cached_input_tokens=0, output_tokens=0)
with open(folder / "rollout-x-{tid}.jsonl", "w") as log:
    for _ in range(job.get("steps", 2)):
        for key, value in dict(input_tokens=100000, cached_input_tokens=50000, output_tokens=1000).items():
            total[key] += value
        entry = {{"type": "event_msg", "payload": {{"type": "token_count", "info": {{"total_token_usage": total}}}}}}
        print(json.dumps(entry), file=log); print(json.dumps(entry), file=log, flush=True)
        say(type="item.completed", item={{"type": "mcp_tool_call"}})
        time.sleep(job.get("pause", 0))
if job.get("fail"):
    say(type="turn.failed", error={{"message": job["fail"]}})
    sys.exit(1)
say(type="item.completed", item={{"type": "agent_message", "text": "Erledigt."}})
say(type="turn.completed", usage=total)
'''
# Je Schritt: 50.000 neu x 2 $ + 50.000 Cache x 0,10 $ + 1.000 Ausgabe x 10 $, je Million.
STEP = 0.115


@pytest.fixture()
def run(tmp_path, monkeypatch):
    if sys.platform == "win32":
        pytest.skip("Das nachgespielte Programm ist ein POSIX-Skript")
    folder = tmp_path / "projekte" / "app"
    folder.mkdir(parents=True)
    (folder / "a.txt").write_text("alt\n", encoding="utf-8")
    program = tmp_path / "bin" / "codex"
    program.parent.mkdir()
    monkeypatch.setenv("PATH", f"{program.parent}{os.pathsep}{os.environ['PATH']}")
    monkeypatch.setenv("CODEX_HOME", str(tmp_path / "codex"))
    monkeypatch.setenv("OPENAI_API_KEY", "archon-key")
    monkeypatch.setenv("ARCHON_FILE_ROOTS", str(tmp_path / "projekte"))
    monkeypatch.setattr(harness, "_strict_privacy", lambda: False)
    monkeypatch.setattr("backend.daily_budget._budget_config", lambda: {"daily_budget": 50})
    bank = budget.BudgetBank(db_path=str(tmp_path / "budget.db"))
    monkeypatch.setattr(budget, "budget_bank", bank)

    async def go(login="Logged in using ChatGPT", node=None, model=None, cap="1.00", **job):
        program.write_text(FAKE.format(python=sys.executable, login=login, tid=TID), encoding="utf-8")
        program.chmod(program.stat().st_mode | stat.S_IXUSR)
        params = {"prompt": json.dumps({"log": str(tmp_path / "log.json"), **job}),
                  "workspace_dir": str(folder), "max_cost_eur": cap, "model": model}
        res = await execute_aex_plugin(
            "codex", params, {"id": "s", "agent_id": "dev", "hitl_approved": True, **(node or {})},
            artifact_base_dir=tmp_path / "artefakte")
        assert (folder / "a.txt").read_text(encoding="utf-8") == "alt\n"
        # Das Protokoll mit Auftrag und Dateiinhalten bleibt auf keinem Weg liegen.
        assert not list((tmp_path / "codex").rglob("*.jsonl"))
        return res

    go.log = tmp_path / "log.json"
    go.bank = bank
    return go


def _booked(bank):
    with budget._get_conn(bank.db_path) as conn:
        row = conn.execute(
            "SELECT COALESCE(SUM(tokens_used),0), COALESCE(SUM(cost_usd),0) FROM role_daily_budget_ledger").fetchone()
        holds = conn.execute("SELECT COUNT(*) FROM budget_reservations WHERE status='reserved'").fetchone()
    return int(row[0]), round(float(row[1]), 4), int(holds[0])


API = "Logged in using an API key - ***"


async def test_abo_kostet_in_archon_nichts(run):
    res = await run()
    assert res["status"] == "ok" and res["changed_files"] == [{"path": "a.txt", "change": "geändert"}]
    assert "Erledigt." in res["content"]
    assert (res["cost_usd"], res["plan_value_usd"], res["cost_unverified"]) == (0.0, 2 * STEP, False)
    assert _booked(run.bank) == (102000, 0.0, 0)


async def test_schluessel_wird_nach_preisliste_gebucht(run):
    res = await run(login=API)
    assert res["cost_usd"] == 2 * STEP and "plan_value_usd" not in res
    assert _booked(run.bank) == (102000, 2 * STEP, 0)


async def test_kostengrenze_beendet_codex_unterwegs(run):
    res = await run(login=API, cap="0.20", steps=50, pause=0.3)
    assert res["error_code"] == "TASK_EUR_BUDGET_EXCEEDED" and res["needs_human"] and res["cost_unverified"]
    assert STEP < _booked(run.bank)[1] < 5 * STEP


async def test_fertiges_ergebnis_wird_nicht_verworfen(run):
    # Der letzte Aufruf ueberschreitet die Grenze, die Arbeit ist aber fertig.
    usage = HarnessUsage(finished=True, reported_cost_usd=9.0, input_tokens=10**9)
    limits = harness._Limits("m", harness._Price(0, 0, False), 0.5, 10, self_limited=True)
    assert limits.exceeded(usage) is None


async def test_codex_eigene_bremse_und_fehler_melden_klartext(run):
    res = await run(fail="budget reached")
    assert res["error_code"] == "TASK_EUR_BUDGET_EXCEEDED" and "Kostengrenze" in res["error"]
    res = await run(fail="usage limit")
    assert res["error_code"] == "HARNESS_FAILED" and "usage limit" in res["error"]


async def test_ohne_anmeldung_startet_nichts(run):
    res = await run(login="")
    assert res["error_code"] == "HARNESS_NOT_LOGGED_IN" and "codex login" in res["error"]
    assert not run.log.exists()


async def test_startbefehl_und_umgebung(run):
    await run(node={"model": "openrouter/irgendwas"})
    seen = json.loads(run.log.read_text(encoding="utf-8"))
    argv = seen["argv"]
    off = {argv[i + 1] for i, part in enumerate(argv) if part == "--disable"}
    assert {"shell_tool", "unified_exec", "hooks", "browser_use", "multi_agent"} <= off
    assert {"--ignore-user-config", "--ignore-rules", "--strict-config"} <= set(argv)
    assert argv[argv.index("--model") + 1] == "gpt-6.2-sol" and argv[argv.index("--web-search") + 1] == "disabled"
    assert 'approval_policy="never"' in argv
    assert 'permissions.archon.filesystem={":minimal"="read",":workspace_roots"={"."="read"}}' in argv
    assert "OPENAI_API_KEY" not in seen["env"] and seen["env"]["HOME"] != os.environ.get("HOME")


async def test_modell_ohne_bekannten_preis(run):
    res = await run(model="gpt-unbekannt")
    assert res["error_code"] == "MODEL_NOT_ALLOWED" and "gpt-6.2-sol" in res["error"] and not run.log.exists()


def test_langer_kontext_und_cache_schreiben_kosten_mehr():
    spent = {"input_tokens": 300_000, "cached_input_tokens": 100_000, "cache_write_input_tokens": 100_000, "output_tokens": 1000}
    # 100.000 x 4 $ + 100.000 x 5 $ + 100.000 x 0,20 $ + 1.000 x 15 $
    assert _request_cost("gpt-6.2-sol", spent) == pytest.approx(0.935)


def test_freigabepflicht_und_unlesbare_zeilen():
    assert node_plugin_requires_hitl("aex:codex")
    usage = HarnessUsage()
    for line in ("", "kein json", "[]", '{"type": "thread.started", "thread_id": "../../x*"}', '{"type": "item.completed"}'):
        CodexDriver().read_line(line, usage)
    CodexDriver().finish(usage)
    assert usage.tokens == 0 and usage.reported_cost_usd is None


# ---- Dateiwerkzeuge ----
@pytest.fixture()
def tools(tmp_path):
    root = tmp_path / "arbeit"
    (root / "sub").mkdir(parents=True)
    (root / "a.txt").write_bytes(b"eins\r\nzwei\r\n")
    (root / "sub" / "b.py").write_text("print('Zwei')\n", encoding="utf-8")
    (tmp_path / "geheim.txt").write_text("geheim", encoding="utf-8")
    return files_mcp.FileTools(root)


def _call(tools, name, **arguments):
    result = files_mcp.answer(tools, {"id": 1, "method": "tools/call", "params": {"name": name, "arguments": arguments}})["result"]
    return result["isError"], result["content"][0]["text"]


def test_dateiwerkzeuge_arbeiten(tools):
    assert _call(tools, "list_files", pattern="*.py") == (False, "sub/b.py")
    assert _call(tools, "search_files", text="zwei") == (False, "a.txt:2: zwei\nsub/b.py:1: print('Zwei')")
    assert _call(tools, "read_file", path="a.txt", first_line=2, last_line=2) == (False, "zwei\r\n")
    assert not _call(tools, "edit_file", path="a.txt", old_text="eins", new_text="drei")[0]
    assert (tools.root / "a.txt").read_bytes() == b"drei\r\nzwei\r\n"
    assert not _call(tools, "write_file", path="neu/c.txt", content="x")[0]
    assert not _call(tools, "delete_file", path="neu/c.txt")[0] and not (tools.root / "neu" / "c.txt").exists()


def test_dateiwerkzeuge_bleiben_im_ordner(tools, tmp_path):
    outside = str(tmp_path / "geheim.txt")
    for path in ("../geheim.txt", outside, "sub/../../geheim.txt"):
        for name, extra in (("read_file", {}), ("write_file", {"content": "x"}), ("delete_file", {}),
                            ("edit_file", {"old_text": "geheim", "new_text": "x"})):
            failed, text = _call(tools, name, path=path, **extra)
            assert failed and "outside" in text
    if sys.platform != "win32":
        (tools.root / "link").symlink_to(outside)
        assert _call(tools, "read_file", path="link")[0]
        assert "geheim" not in _call(tools, "search_files", text="geheim")[1]
    assert (tmp_path / "geheim.txt").read_text(encoding="utf-8") == "geheim"


def test_dateiserver_als_prozess_und_falsche_aufrufe(tools):
    assert _call(tools, "edit_file", path="a.txt", old_text="e", new_text="x")[0]
    assert _call(tools, "main")[0] and _call(tools, "read_file", falsch=1)[0]
    lines = ['kein json', '{"method":"notifications/initialized"}', '{"id":1,"method":"initialize"}', '{"id":2,"method":"tools/list"}', '{"id":3,"method":"x"}']
    done = subprocess.run([sys.executable, "-I", files_mcp.__file__, str(tools.root)], input="\n".join(lines).encode(),
                          capture_output=True, timeout=30, check=True, env={})
    replies = [json.loads(line) for line in done.stdout.splitlines()]
    assert [r["id"] for r in replies] == [1, 2, 3] and len(replies[1]["result"]["tools"]) == 6 and "error" in replies[2]
