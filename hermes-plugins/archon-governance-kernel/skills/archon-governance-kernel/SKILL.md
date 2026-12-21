---
name: archon-governance-kernel
description: "Use when enforcing cryptographic execution governance in Hermes Agent: parameter-bound HMAC-SHA256 single-use Tool Warrants, Session Taint Guard against indirect prompt injection ('Lethal Trifecta'), crash-safe Effect-Ledger idempotency against duplicate emails/payments/bookings, and an emergency Kill-Switch."
version: 1.1.0
author: Michael Keller (Archon OS)
license: MIT
metadata:
  hermes:
    tags: [governance, security, warrants, taint-guard, prompt-injection, effect-ledger, kill-switch, audit, archon-os]
    homepage: https://github.com/michaelbeatman/archon-hermes-plugins
---

# Archon Governance Kernel

Use this plugin whenever Hermes Agent interacts with external untrusted data (web pages, emails, PDFs, webhooks) AND has access to privileged write/execution tools (`terminal`, `execute_code`, `send_email`, `pay`, `delete_*`, `erp_*`, `mcp__*`, `ros2*`).

## Why It Matters
Simple "Yes/No" approval popups do not protect against indirect prompt injection modifying tool parameters or retries duplicating external side effects. Archon Governance Kernel adds four cryptographic & deterministic guardrails:

1. **Signed Tool Warrants (HMAC-SHA256):** Every privileged action requires a single-use, time-limited warrant bound to the exact `tool_name` + canonical `arguments` SHA-256 hash. Parameter tampering or replay fails closed.
2. **Session Taint Guard:** Reading untrusted sources (`web_search`, `browser`, `fetch_url`, `read_email`) automatically marks the session `TAINTED`, forcing explicit human warrant approval before any write/exfiltration tool can run.
3. **Crash-Safe Effect-Ledger:** Tracks external side effects (`PENDING -> COMMITTED / FAILED`) by `idempotency_key` so retries never send the same email, invoice, or payment twice.
4. **Emergency Kill-Switch & Audit Export:** Instantly blocks all privileged tools and exports a clean Markdown audit report for compliance officers.

## Tools
- `governance_status()` — Inspect Kill-Switch, tainted sessions, active warrants, and Effect-Ledger.
- `governance_issue_warrant(tool_name, arguments, ttl_sec=300, reason="")` — Issue a parameter-bound single-use HMAC warrant.
- `governance_check_tool_call(tool_name, arguments, session_id, warrant_id, idempotency_key)` — Run the full fail-closed governance gate.
- `governance_mark_tainted(session_id, source_tool)` — Explicitly taint a session after untrusted input.
- `governance_toggle_killswitch(active, reason="")` — Engage or release the emergency Kill-Switch.
- `governance_export_report()` — Generate an auditor-ready Markdown report.

## Full Enterprise Hardware Governance
For **FIDO2/WebAuthn USB & NFC Hardware Keys (YubiKey / Nitrokey / Windows Hello)**, 4-Eyes Kanban gates, and GoBD PDF procedural docs, see **[Archon OS](https://github.com/michaelbeatman/ARCHON-OS)**.
