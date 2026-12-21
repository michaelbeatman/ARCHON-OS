# Archon Governance Kernel — Cryptographic Execution Governance for Hermes Agent

**Unified Hermes Agent Plugin** (`pre_tool_call` / `post_tool_call` Hooks + 6 Tools + FastAPI Dashboard API + Native Hermes Desktop App Page & Statusbar Indicator — **Zero External Python Dependencies**).

---

## The Problem: Why Simple "Allow / Deny" Popups Fail in Production

Autonomous agents face three real-world failure modes that basic command allowlists cannot solve:

1. **Indirect Prompt Injection ("The Lethal Trifecta"):** An agent reads an untrusted email, PDF, or webpage containing hidden instructions that trick it into calling `terminal`, `send_email`, or `mcp__*` to exfiltrate data.
2. **Parameter Tampering & Replay:** A blanket session approval ("Always allow `send_email`") lets a hijacked turn email sensitive data to an attacker or change a transfer amount from `€50` to `€5,000`.
3. **Duplicate Side Effects on Retry:** A network timeout after an ERP booking, payment, or email causes the agent to retry — executing the real-world side effect **twice**.

---

## The 4 Hard Controls in Archon Governance Kernel

```mermaid
flowchart LR
    U[Untrusted Input<br/>web / email / PDF] -->|auto-taint| T[Session Taint Guard<br/>TAINTED]
    A[Agent Tool Call] --> K{Kill-Switch?}
    K -->|ACTIVE| B1[BLOCKED<br/>Fail-Closed]
    K -->|OK| P{Privileged Tool?}
    P -->|Yes| W{Valid HMAC Warrant?<br/>Tool + Args SHA-256 + TTL + Single-Use}
    W -->|No / Tampered / Replay| B2[BLOCKED<br/>Fail-Closed]
    W -->|Valid & Consumed| E{Effect-Ledger<br/>Idempotency Key}
    E -->|Duplicate PENDING/COMMITTED| B3[BLOCKED<br/>No Double Execution]
    E -->|New| X[Execute Tool<br/>-> COMMITTED / FAILED]
```

| Control | What It Guarantees |
|---|---|
| **1. Signed Tool Warrants (HMAC-SHA256)** | Every privileged tool (`pay`, `send_email`, `delete_*`, `terminal`, `execute_code`, `erp_*`, `mcp__*`, `ros2*`) requires a single-use, time-limited warrant bound to `tool_name` + canonical `arguments` SHA-256. Any modified argument or replay attempt is rejected fail-closed. |
| **2. Session Taint Guard** | Reading untrusted sources (`web_search`, `browser`, `fetch_url`, `read_email`, `scrape`) automatically marks the session `TAINTED`. Privileged write tools remain locked until an explicit signed warrant is presented. |
| **3. Crash-Safe Effect-Ledger** | Every external write action carries an `idempotency_key` tracked through `PENDING -> COMMITTED / FAILED`. Retries with an already-pending or committed key are blocked automatically. |
| **4. Emergency Kill-Switch & Audit Export** | One click in the Hermes Desktop App (or `governance_toggle_killswitch(True)`) freezes all privileged tools immediately. `governance_export_report()` exports a clean Markdown audit report for compliance officers. |

---

## Installation

```bash
git clone --branch v1.1.0 https://github.com/michaelbeatman/archon-hermes-plugins.git /tmp/archon-hermes-plugins
cp -r /tmp/archon-hermes-plugins/archon-governance-kernel ~/.hermes/plugins/
hermes plugins enable archon-governance-kernel
```
In the **Hermes Desktop App**, toggle **Archon Governance Kernel** on under *Settings → Plugins* and run `⌘K → Reload desktop plugins`.

---

## Complementing `archon-eu-guard` & Full Archon OS

- **[`archon-eu-guard`](../archon-eu-guard/README.md):** Controls **data egress to LLMs** (Zero-Egress, GDPR PII/IBAN/Tax-ID, EU AI Act).
- **`archon-governance-kernel` (this plugin):** Controls **tool execution & liability** (HMAC Warrants, Taint Guard, Effect-Ledger, Kill-Switch).
- **Full [Archon OS](https://github.com/michaelbeatman/ARCHON-OS):** Adds **Hardware FIDO2/WebAuthn USB & NFC Passkeys** (YubiKey / Nitrokey / Windows Hello), 4-Eyes Kanban gates, multi-tenant SQLite WAL isolation, and 1-click GoBD PDF procedural documentation.
