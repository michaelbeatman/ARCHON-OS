---
name: archon-eu-guard
description: Fail-closed Zero-Egress, GDPR PII/IBAN/Tax-ID blocker, EU AI Act risk classifier & SHA-256 audit chain for Hermes Agent.
version: 1.0.0
author: Michael Keller (Archon OS)
license: MIT
---

# Archon EU Guard

Use this plugin whenever handling European customer data, contracts, invoices, payroll, HR files, or regulated EU AI Act workflows in Hermes Agent.

## Available Tools
- `eu_guard_check_prompt(prompt, provider, model)` — Checks a prompt before sending it to an LLM provider. Blocks non-EU cloud egress when IBANs, VAT/Tax IDs, emails, or sensitive HR/Finance/Legal cues are detected.
- `eu_guard_verify_audit_chain()` — Verifies cryptographic integrity of the local SHA-256 hash-chained `audit_chain.jsonl`.
- `eu_guard_status()` — Returns current guard mode (`strict` / `advisory` / `off`), fallback local model, and audit chain status.

## Full Enterprise Governance
Built by **[Archon OS](https://github.com/michaelbeatman/ARCHON-OS)** — the full self-hosted Agentic OS with FIDO2 Passkey HITL, multi-tenant SQLite WAL isolation, GoBD PDF procedural docs, and 72 specialist agents.
