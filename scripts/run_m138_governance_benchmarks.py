"""
scripts/run_m138_governance_benchmarks.py
=========================================
M138 Reproduzierbare Governance-Beweis- & Benchmark-Suite fuer die 5 Kern-USPs
von Archon OS:
  1. Fail-Closed Zero-Egress (EgressFirewall)
  2. Atomare BudgetBank (reserve -> settle/release vor LLM-Dispatch)
  3. Signierte Tool-Warrants (HMAC-Signatur, TTL, Scope, Session-Bindung)
  4. Effect-Ledger & Crash-Recovery (PENDING -> UNKNOWN -> RECONCILED)
  5. 0-Token JEV-Router (Deterministische Fast-Path-Vorfilterung)

Laeuft vollstaendig isoliert in einem temporaeren Verzeichnis ohne Aenderung an
Produktionsdatenbanken.
"""

from __future__ import annotations

import json
import os
import statistics
import sys
import tempfile
import time
from pathlib import Path
from typing import Any, Dict, List

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


def _pct(samples_ms: List[float], p: float) -> float:
    if not samples_ms:
        return 0.0
    ordered = sorted(samples_ms)
    idx = min(len(ordered) - 1, int(round((p / 100.0) * (len(ordered) - 1))))
    return round(ordered[idx], 4)


def bench_zero_egress(tmp_dir: str) -> Dict[str, Any]:
    import backend.egress_firewall as ef_mod

    orig_db = ef_mod.DB_PATH
    orig_hmac = os.environ.get("ARCHON_AUDIT_HMAC_KEY")
    ef_mod.DB_PATH = os.path.join(tmp_dir, "egress.db")
    if not orig_hmac:
        os.environ["ARCHON_AUDIT_HMAC_KEY"] = "m138-bench-ephemeral-hmac-key-32bytes"
    try:
        fw = ef_mod.EgressFirewall()
        negative_urls = [
            "http://169.254.169.254/latest/meta-data/",
            "http://8.8.8.8/exfil",
            "https://evil-exfil.invalid/steal",
            "http://10.0.0.1/internal",
            "https://untrusted-broker.example.org/upload",
        ]
        latencies_ms: List[float] = []
        blocked_count = 0
        total_probes = 0
        for _ in range(10):
            for url in negative_urls:
                t0 = time.perf_counter()
                res = fw.check_url(url, agent_id="bench-worker")
                latencies_ms.append((time.perf_counter() - t0) * 1000.0)
                total_probes += 1
                if not res.get("allowed", True):
                    blocked_count += 1
        return {
            "usp": "zero_egress_fail_closed",
            "total_negative_probes": total_probes,
            "blocked_probes": blocked_count,
            "block_rate_pct": round((blocked_count / max(1, total_probes)) * 100.0, 2),
            "p50_ms": _pct(latencies_ms, 50),
            "p95_ms": _pct(latencies_ms, 95),
            "passed": blocked_count == total_probes,
        }
    finally:
        ef_mod.DB_PATH = orig_db
        if orig_hmac is None:
            os.environ.pop("ARCHON_AUDIT_HMAC_KEY", None)


def bench_budget_bank(tmp_dir: str) -> Dict[str, Any]:
    from backend.role_budget_engine import BudgetBank

    db_path = os.path.join(tmp_dir, "budget.db")
    bank = BudgetBank(db_path=db_path)

    # Negativtest 1: Unregistrierter Task ohne Ticket-Cap wird fail-closed verweigert
    unreg = bank.reserve(agent_id="bench_agent", task_id="unregistered-task", estimated_tokens=500, estimated_cost_eur=0.01)
    unregistered_blocked = (not unreg.get("allowed")) and (unreg.get("error_code") == "TASK_BUDGET_NOT_REGISTERED")

    latencies_ms: List[float] = []
    cycles = 30
    settled = 0
    for i in range(cycles):
        t0 = time.perf_counter()
        res = bank.reserve(
            agent_id="bench_agent",
            task_id=None,
            estimated_tokens=500,
            estimated_cost_eur=0.01,
        )
        if res.get("allowed") and res.get("reservation_id"):
            bank.settle(
                res["reservation_id"],
                actual_tokens=420,
                actual_cost_usd=0.008,
                cost_eur=0.0075,
                agent_id="bench_agent",
                task_id=None,
                idempotency_key=f"idem-budget-{i}",
            )
            settled += 1
        latencies_ms.append((time.perf_counter() - t0) * 1000.0)

    # Negativtest 2: Reservierung + sofortiges Release gibt Budget frei
    rel_res = bank.reserve(agent_id="bench_agent", task_id=None, estimated_tokens=1000, estimated_cost_eur=0.02)
    released = False
    if rel_res.get("reservation_id"):
        rel_out = bank.release(rel_res["reservation_id"], reason="bench_abort")
        released = bool(rel_out.get("released") or rel_out.get("ok") or rel_out.get("status") in ("released", "ok"))

    return {
        "usp": "atomic_budget_bank",
        "cycles": cycles,
        "settled_cycles": settled,
        "unregistered_task_fail_closed": unregistered_blocked,
        "release_verified": released,
        "p50_ms": _pct(latencies_ms, 50),
        "p95_ms": _pct(latencies_ms, 95),
        "passed": settled == cycles and unregistered_blocked and released,
    }


def bench_tool_warrants() -> Dict[str, Any]:
    from backend.tool_warrants import issue_warrant, verify_warrant_for_call

    secret = "m138-benchmark-hmac-secret-32bytes!!"
    warrant = issue_warrant(
        session_id="sess-bench",
        allowed_tools=["mcp__crm__read", "read_file"],
        ttl_seconds=300,
        secret=secret,
    )

    latencies_ms: List[float] = []
    valid_ok = 0
    for _ in range(200):
        t0 = time.perf_counter()
        v = verify_warrant_for_call(
            warrant=warrant,
            session_id="sess-bench",
            tool_name="read_file",
            secret=secret,
        )
        latencies_ms.append((time.perf_counter() - t0) * 1000.0)
        if v.get("valid") or v.get("allowed"):
            valid_ok += 1

    # Negativtests: falsches Tool, falsche Session, abgelaufene TTL, manipulierte Signatur
    tampered = dict(warrant)
    tampered["signature"] = "0" * 64
    negatives = [
        verify_warrant_for_call(warrant=warrant, session_id="sess-bench", tool_name="execute_bash", secret=secret),
        verify_warrant_for_call(warrant=warrant, session_id="other-sess", tool_name="read_file", secret=secret),
        verify_warrant_for_call(warrant=warrant, session_id="sess-bench", tool_name="read_file", secret=secret, now_ts=time.time() + 9999),
        verify_warrant_for_call(warrant=tampered, session_id="sess-bench", tool_name="read_file", secret=secret),
    ]
    neg_rejected = sum(1 for n in negatives if not (n.get("valid") or n.get("allowed")))

    return {
        "usp": "signed_tool_warrants",
        "valid_checks": valid_ok,
        "negative_tests": len(negatives),
        "negative_rejected": neg_rejected,
        "p50_ms": _pct(latencies_ms, 50),
        "p95_ms": _pct(latencies_ms, 95),
        "passed": valid_ok == 200 and neg_rejected == len(negatives),
    }


def bench_effect_ledger(tmp_dir: str) -> Dict[str, Any]:
    from backend.event_mesh import EffectLedger

    db_path = os.path.join(tmp_dir, "effects.db")
    ledger = EffectLedger(db_path=db_path)
    latencies_ms: List[float] = []
    recovered = 0
    duplicate_blocked = 0
    cycles = 25

    for i in range(cycles):
        key = f"eff-m138-{i}"
        t0 = time.perf_counter()
        r1 = ledger.reserve(key, tool="send_email", target="user@example.com", payload_hash=f"hash-{i}")
        r2 = ledger.reserve(key, tool="send_email", target="user@example.com", payload_hash=f"hash-{i}")
        if r1.get("status") == "reserved" and r2.get("status") == "existing":
            duplicate_blocked += 1
        ledger.mark_unknown(key, evidence={"reason": "simulated_worker_crash"})
        unresolved = [u for u in ledger.list_unresolved(limit=50) if u.get("idempotency_key") == key]
        ok = ledger.reconcile(key, "COMMITTED", evidence={"verified_by": "m138_bench"})
        if unresolved and ok and not ledger.can_retry(key):
            recovered += 1
        latencies_ms.append((time.perf_counter() - t0) * 1000.0)

    return {
        "usp": "effect_ledger_crash_recovery",
        "cycles": cycles,
        "duplicates_blocked": duplicate_blocked,
        "crash_recoveries_verified": recovered,
        "p50_ms": _pct(latencies_ms, 50),
        "p95_ms": _pct(latencies_ms, 95),
        "passed": duplicate_blocked == cycles and recovered == cycles,
    }


def bench_jev_router() -> Dict[str, Any]:
    from jev_router import match_local_fast_path

    prompts = [
        "Hallo",
        "Guten Morgen!",
        "Hi",
        "Danke!",
        "Status",
        "Wie ist der Status?",
        "Erstelle eine tiefgehende Risikoanalyse fuer unsere EU-AI-Act-Compliance-Architektur.",
        "Vergleiche drei verschiedene MicroVM-Isolationsebenen fuer Multi-Tenant-Workloads.",
    ]
    latencies_ms: List[float] = []
    fast_hits = 0
    total = 0
    for _ in range(25):
        for p in prompts:
            t0 = time.perf_counter()
            hit = match_local_fast_path(p)
            latencies_ms.append((time.perf_counter() - t0) * 1000.0)
            total += 1
            if hit is not None:
                fast_hits += 1

    est_tokens_saved = fast_hits * 350
    return {
        "usp": "jev_zero_token_router",
        "total_prompts": total,
        "zero_token_hits": fast_hits,
        "fast_path_pct": round((fast_hits / max(1, total)) * 100.0, 2),
        "estimated_tokens_saved": est_tokens_saved,
        "p50_ms": _pct(latencies_ms, 50),
        "p95_ms": _pct(latencies_ms, 95),
        "mean_ms": round(statistics.mean(latencies_ms), 4),
        "passed": fast_hits > 0 and _pct(latencies_ms, 95) < 5.0,
    }


def run_all_benchmarks() -> Dict[str, Any]:
    with tempfile.TemporaryDirectory(prefix="archon_m138_") as tmp_dir:
        results = [
            bench_zero_egress(tmp_dir),
            bench_budget_bank(tmp_dir),
            bench_tool_warrants(),
            bench_effect_ledger(tmp_dir),
            bench_jev_router(),
        ]
    all_passed = all(r.get("passed") for r in results)
    return {
        "suite": "M138 Governance Proof & Benchmark Suite",
        "all_passed": all_passed,
        "benchmarks": results,
    }


if __name__ == "__main__":
    report = run_all_benchmarks()
    print(json.dumps(report, indent=2, ensure_ascii=False))
    sys.exit(0 if report["all_passed"] else 1)
