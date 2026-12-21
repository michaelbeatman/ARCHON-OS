# Archon NEXUS Bridge (`ARCX v1.1`) for Hermes Agent

**Unified Hermes Agent Plugin** bringing the open **[ARCHON-NEXUS](https://github.com/michaelbeatman/archon-nexus)** extension registry directly into Hermes Agent (CLI & Desktop App).

- **No workflow editor required:** Installed `arcx.json` extensions become directly callable Hermes tools (`arcx_run_extension`).
- **Fail-Closed Security:** Canonical SHA-256 verification against `registry.json`, `core_hook` block, forbidden CLI flag block (`-y`/`--force`), and `physical_actuation` safety gate.
- **Native Desktop App Catalog:** Browse, search, and 1-click install extensions directly from the **ARCHON-NEXUS** sidebar view.

## Installation

```bash
cp -r hermes-plugins/archon-nexus-bridge ~/.hermes/plugins/archon-nexus-bridge
hermes plugins enable archon-nexus-bridge
```

## Ecosystem
- **Registry:** https://github.com/michaelbeatman/archon-nexus
- **Full Agentic OS (Visual Workflows, 72 Agents, GDPR/Passkeys):** https://github.com/michaelbeatman/ARCHON-OS
