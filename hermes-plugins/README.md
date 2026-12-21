<div align="center">

<img src="assets/archon_os_logo.png" alt="Archon OS — Official Plugins for Hermes Agent" width="380" />

# Archon OS — Official Unified Plugins for Hermes Agent

**Zero-Egress EU/GDPR Guard · Multi-Perspective AI Boardroom · ARCX v1.1 Bridge · `$0` Free-Tier Radar · Cryptographic Governance Kernel**

[![Archon OS Core](https://img.shields.io/badge/Archon%20OS-v0.7.2%20Core-111827.svg)](https://github.com/michaelbeatman/ARCHON-OS)
[![ARCHON-NEXUS](https://img.shields.io/badge/ARCHON--NEXUS-ARCX%20v1.1%20Registry-ef233c.svg)](https://github.com/michaelbeatman/archon-nexus)
[![Plugins: 5 Unified](https://img.shields.io/badge/Hermes%20Plugins-5%20Unified%20(CLI%20%2B%20Desktop)-6366f1.svg)](#included-plugins)
[![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg)](LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/Python%20Core-Zero%20External%20Deps-0ea5e9.svg)](#installation)

[🏠 **Archon OS Core**](https://github.com/michaelbeatman/ARCHON-OS) | [🧩 **ARCHON-NEXUS Registry**](https://github.com/michaelbeatman/archon-nexus) | [🌐 **Website (EN)**](https://michaelbeatman.github.io/ARCHON-OS/) | [🇩🇪 **Website (DE)**](https://michaelbeatman.github.io/ARCHON-OS/de/)

<br />

<img src="assets/davinci_creation.webp" alt="Archon OS — Human-in-the-Loop & Sovereign Connectivity" width="660" />

</div>

---

## Why This Suite?

Every plugin in this repository is a **Unified Hermes Agent Plugin** — shipping **Python lifecycle hooks & tools**, a **FastAPI dashboard backend**, a **native Hermes Desktop App UI** (`desktop/plugin.js` via `@hermes/plugin-sdk`, DE + EN), and a bundled **`agentskills.io`-compliant `SKILL.md`** in one self-contained folder with **zero external Python dependencies**.

---

## Included Plugins

| # | Plugin | Solves This Real Problem | CLI / Agent | Hermes Desktop App UI |
|---|---|---|---|---|
| 1 | **[`archon-eu-guard`](archon-eu-guard/README.md)** | Stops sensitive EU/GDPR data (IBAN, VAT/Tax IDs, HR/Contract/Medical cues) from leaking to US/non-EU clouds via `pre_llm_call`, classifies EU AI Act risk (Art. 5 / Annex III), and writes a **SHA-256 hash-chained audit log**. | `pre_llm_call` hook + 3 tools | **EU Guard** sidebar page + Statusbar indicator |
| 2 | **[`archon-ai-boardroom`](archon-ai-boardroom/README.md)** | Replaces single-LLM sycophancy with structured **3-phase executive deliberation** (Phase-2 isolation, Devil's Advocate kill criteria, **6 compact C-Suite roles**, **12 frameworks** incl. Pre-Mortem & VC Scorecard). | 3 tools + isolated prompt packets | **AI Boardroom** sidebar page + `::boardroom` chat card |
| 3 | **[`archon-nexus-bridge`](archon-nexus-bridge/README.md)** | Connects Hermes directly to **[ARCHON-NEXUS](https://github.com/michaelbeatman/archon-nexus)** (`ARCX v1.1`) — browse, SHA-256-verify, install & run ERP (Odoo, Lexoffice, sevDesk, DATEV), OCR, Media, MQTT & ROS 2 tools directly from chat. | 3 tools + `physical_actuation` safety gate | **ARCHON-NEXUS** 1-click catalog page |
| 4 | **[`archon-free-tier-radar`](archon-free-tier-radar/README.md)** | Finds live **`$0.00` OpenRouter `:free`** and **local Ollama** models, ranks them by task (`coding`, `reasoning`, `long-context`, `local` GDPR) with 1-click `hermes config set` switch commands. | 2 tools + offline fallback | **$0 Radar** sidebar page + `$0 Radar` statusbar chip |
| 5 | **[`archon-governance-kernel`](archon-governance-kernel/README.md)** | Cryptographic execution governance: **HMAC-SHA256 parameter-bound single-use Tool Warrants**, **Session Taint Guard** against indirect prompt injection, crash-safe **Idempotent Effect-Ledger** & **Emergency Kill-Switch**. | `pre_tool_call` / `post_tool_call` hooks + 6 tools | **Governance** sidebar page + `Gov Kernel` statusbar chip |

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/davinci_wheel_dark.webp" />
  <source media="(prefers-color-scheme: light)" srcset="assets/davinci_wheel_light.webp" />
  <img src="assets/davinci_wheel_light.webp" alt="Archon OS — Precision Modularity" width="480" />
</picture>
</div>

---

## Installation

### 1. Install via Git (CLI & Desktop App)

```bash
git clone https://github.com/michaelbeatman/archon-hermes-plugins.git /tmp/archon-hermes-plugins

# Copy any or all plugins into your Hermes plugins directory:
cp -r /tmp/archon-hermes-plugins/archon-eu-guard ~/.hermes/plugins/
cp -r /tmp/archon-hermes-plugins/archon-ai-boardroom ~/.hermes/plugins/
cp -r /tmp/archon-hermes-plugins/archon-nexus-bridge ~/.hermes/plugins/
cp -r /tmp/archon-hermes-plugins/archon-free-tier-radar ~/.hermes/plugins/
cp -r /tmp/archon-hermes-plugins/archon-governance-kernel ~/.hermes/plugins/

# Enable in Hermes CLI:
hermes plugins enable archon-eu-guard
hermes plugins enable archon-ai-boardroom
hermes plugins enable archon-nexus-bridge
hermes plugins enable archon-free-tier-radar
hermes plugins enable archon-governance-kernel
```

### 2. Enable Native UI in Hermes Desktop App
Open **Hermes Desktop → Settings → Plugins**, flip the toggle **ON** for the installed plugins, and run `⌘K → Reload desktop plugins`.

---

## Standalone Plugins vs. Full Archon OS

| Capability | Standalone Hermes Plugins (this repo) | Full [Archon OS](https://github.com/michaelbeatman/ARCHON-OS) (MIT) |
|---|---|---|
| Zero-Egress & GDPR Gate | `pre_llm_call` scanner + SHA-256 JSONL log | + Docker `internal: true` Zero-Egress worker net, FIDO2 Passkey HITL, Multi-Tenant DBs & 1-Click GoBD PDF |
| AI Boardroom | 6 compact C-Suite roles & 12 frameworks | **72 domain specialists**, **80 frameworks**, **VC Scorecard Simulator** & Obsidian Vault archive |
| ARCX v1.1 Extensions | Direct chat tool invocation & catalog UI | + Visual DAG Workflow Studio, Cron Scheduler, 4-Eyes Kanban & Opt-In sandboxed UI surfaces |
| `$0` Free-Tier Routing | Live scan + 1-click switch command | + Automatic OmniRoute failover chains & atomic pre-dispatch BudgetBank caps |
| Execution Governance | Software HMAC Tool Warrants, Taint Guard, Effect-Ledger & Kill-Switch | + **Hardware FIDO2/WebAuthn USB & NFC Passkeys** (YubiKey / Windows Hello), 4-Eyes Kanban & GoBD PDF |

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/davinci_vault_dark.webp" />
  <source media="(prefers-color-scheme: light)" srcset="assets/davinci_vault_light.webp" />
  <img src="assets/davinci_vault_light.webp" alt="Archon OS — Zero-Trust Governance" width="420" />
</picture>
</div>

---

## Security & Trust Disclosures
- **Zero External Python Dependencies:** All four Python cores use Python's standard library only.
- **No Telemetry / No Hidden Egress:** `archon-eu-guard` and `archon-ai-boardroom` operate 100 % locally. `archon-nexus-bridge` only contacts GitHub HTTPS (`raw.githubusercontent.com`) when syncing the registry, and verifies canonical SHA-256 hashes fail-closed. `archon-free-tier-radar` only queries local Ollama and OpenRouter's public `/api/v1/models` endpoint when `allow_remote=True`.
- **License:** MIT — Author: Michael Keller ([@michaelbeatman](https://github.com/michaelbeatman)).
