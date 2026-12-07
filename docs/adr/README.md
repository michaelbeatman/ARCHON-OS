# Archon OS — Architecture Decision Records (ADRs)

Diese ADRs dokumentieren die fünf zentralen Governance- und Orchestrierungs-Alleinstellungsmerkmale von **Archon OS v1.0 Core** inklusive reproduzierbarer Negativtests und Benchmarks.

| ADR | Thema | Status | Beleg-Code |
|---|---|---|---|
| [ADR-001](ADR-001-zero-egress-fail-closed.md) | Fail-Closed Zero-Egress Privacy-Router & Egress-Firewall | Akzeptiert | `backend/egress_firewall.py` |
| [ADR-002](ADR-002-atomic-budget-bank.md) | Atomare BudgetBank (`reserve → settle/release`) vor LLM-Dispatch | Akzeptiert | `backend/role_budget_engine.py` |
| [ADR-003](ADR-003-signed-tool-warrants-passkey-hitl.md) | Signierte Tool-Warrants & Passkey-HITL-Freigaben | Akzeptiert | `backend/tool_warrants.py`, `backend/passkey_hitl.py` |
| [ADR-004](ADR-004-effect-ledger-crash-recovery.md) | Effect-Ledger (`PENDING → COMMITTED/FAILED/UNKNOWN`) & Crash-Recovery | Akzeptiert | `backend/event_mesh.py` |
| [ADR-005](ADR-005-jev-zero-token-router.md) | 0-Token JEV-Router (Deterministische Intent-Vorfilterung) | Akzeptiert | `jev_router.py` |
| [ADR-006](ADR-006-hardware-agent-authenticator-fido2.md) | Hardware-gebundener Agent Authenticator (FIDO2/WebAuthn USB/NFC & Dynamic Linking) | Akzeptiert | `backend/agent_authenticator.py` |

## Reproduzierbare Verifikation (M138)

Alle Zahlen in diesen ADRs lassen sich jederzeit isoliert (ohne Berührung von Produktionsdatenbanken) nachmessen:

```bash
python scripts/run_m138_governance_benchmarks.py
pytest -q tests/test_m138_governance_proofs.py
```
