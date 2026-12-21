---
name: archon-free-tier-radar
description: Live $0 / Free-Tier & Local Ollama model finder for Hermes Agent — ranks free coding, reasoning & long-context models with 1-click switch commands.
version: 1.0.0
author: Michael Keller (Archon OS)
license: MIT
---

# Archon Free-Tier Radar

Use this plugin when a user wants to run Hermes Agent on a **$0 budget** or find the strongest currently available `:free` OpenRouter or local Ollama model.

## Tools
- `free_tier_scan_models(allow_remote=True)` — Lists all detected local Ollama models + live `$0` OpenRouter `:free` models.
- `free_tier_recommend(task_type="coding", require_local_gdpr=False)` — Recommends the best `$0` model for `coding`, `reasoning`, `long-context`, or `local` GDPR privacy.

## Automatic Failover & BudgetBank
For automatic free-tier failover chains, hard atomic daily token caps, and Zero-Egress routing, see **[Archon OS](https://github.com/michaelbeatman/ARCHON-OS)**.
