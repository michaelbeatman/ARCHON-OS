"""M138 Governance-Beweis-Suite: Automatisierte Negativtests & Performance-Gates."""

from scripts.run_m138_governance_benchmarks import run_all_benchmarks


def test_m138_all_five_governance_proofs_and_benchmarks_pass():
    report = run_all_benchmarks()
    assert report["all_passed"] is True, f"M138 Benchmark/Proof fehlgeschlagen: {report}"

    by_usp = {b["usp"]: b for b in report["benchmarks"]}

    # 1. Zero-Egress: 100 % aller negativen Probes blockiert
    assert by_usp["zero_egress_fail_closed"]["block_rate_pct"] == 100.0
    # 2. BudgetBank: alle Reserve->Settle-Zyklen + Release verifiziert
    assert by_usp["atomic_budget_bank"]["release_verified"] is True
    # 3. Tool-Warrants: 100 % aller manipulierten/abgelaufenen Warrants abgelehnt
    assert by_usp["signed_tool_warrants"]["negative_rejected"] == by_usp["signed_tool_warrants"]["negative_tests"]
    # 4. Effect-Ledger: 100 % Duplikate geblockt & Crash-Recoveries verifiziert
    assert by_usp["effect_ledger_crash_recovery"]["duplicates_blocked"] == by_usp["effect_ledger_crash_recovery"]["cycles"]
    assert by_usp["effect_ledger_crash_recovery"]["crash_recoveries_verified"] == by_usp["effect_ledger_crash_recovery"]["cycles"]
    # 5. JEV-Router: Deterministischer 0-Token Fast-Path < 5 ms p95
    assert by_usp["jev_zero_token_router"]["zero_token_hits"] > 0
    assert by_usp["jev_zero_token_router"]["p95_ms"] < 5.0
