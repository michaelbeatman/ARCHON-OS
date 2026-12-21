# Archon EU Guard — Zero-Egress, GDPR & EU AI Act Plugin for Hermes Agent

**Unified Hermes Agent Plugin** (Python `pre_llm_call` Hook + Tools + FastAPI Dashboard API + Native Hermes Desktop App Page & Statusbar Indicator).

- **Blocks sensitive EU/GDPR data** (IBAN, German USt-IdNr/Tax IDs, PII, HR/Contract/Finance cues) from leaking to non-EU cloud LLMs (`openai`, `anthropic`, `google`, etc.) — fail-closed in `strict` mode with automatic local fallback recommendation (`ollama` / EU sovereign cloud).
- **EU AI Act Risk Classifier:** Flags Art. 5 prohibited practices and Annex III high-risk tasks.
- **SHA-256 Hash-Chained Audit Log:** Tamper-evident local JSONL log without storing raw PII.
- **Hermes Desktop App UI:** Adds a dedicated **EU Guard** sidebar page + live statusbar indicator + `⌘K` command.

## Installation (Hermes Agent)

```bash
cp -r hermes-plugins/archon-eu-guard ~/.hermes/plugins/archon-eu-guard
hermes plugins enable archon-eu-guard
```
In the **Hermes Desktop App**, toggle **Archon EU Guard** on under *Settings → Plugins* and run `⌘K → Reload desktop plugins`.

## Powered by Archon OS
Need FIDO2 Passkey hardware approvals, Docker `internal: true` Zero-Egress networks, GoBD PDF exports, 80 Boardroom frameworks, and 72 specialist profiles?
→ **[Archon OS](https://github.com/michaelbeatman/ARCHON-OS)** · **[ARCHON-NEXUS Registry](https://github.com/michaelbeatman/archon-nexus)** · **[Website](https://michaelbeatman.github.io/ARCHON-OS/)**
