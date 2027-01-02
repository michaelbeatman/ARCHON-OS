
Current release: v0.7.5.1 (pre-1.0).

<div align="center">

<img src="docs/system/screenshots/archon_header.png" alt="Archon OS — Agentic Operating System" width="1024" />

# ARCHON OS - AGENTIC OPERATING SYSTEM

**Self-Hosted Multi-Agent Orchestration Suite — Governance-First, Fail-Closed Zero-Egress & Local Second Brain**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Release: v0.7.5.1](https://img.shields.io/badge/Release-v0.7.5.1-6366f1.svg)](CHANGELOG.md)
[![ARCHON-NEXUS: ARCX v1.1](https://img.shields.io/badge/ARCHON--NEXUS-ARCX%20v1.1%20Registry-ef233c.svg)](https://github.com/michaelbeatman/archon-nexus)
[![Agents: 73 Profiles](https://img.shields.io/badge/Profiles-73%20in%208%20Domains%20(EN%2FDE)-emerald.svg)](agent_profiles.json)
[![Prompts & Frameworks](https://img.shields.io/badge/Prompts-832%20%7C%2082%20Frameworks-0ea5e9.svg)](prompt_studio_catalog.json)
[![Multi-Arch](https://img.shields.io/badge/Docker-amd64%20%7C%20arm64-2496ED.svg)](Dockerfile)
[![Security: Zero-Trust](https://img.shields.io/badge/Security-Zero--Trust%20Socket%20Proxy-10b981.svg)](SECURITY.md)
[![Glama MCP Score](https://glama.ai/mcp/servers/michaelbeatman/ARCHON-OS/badges/score.svg)](https://glama.ai/mcp/servers/michaelbeatman/ARCHON-OS)

**🇬🇧 English** · [🇩🇪 Deutsch](README.de.md) · [🇪🇸 Español](docs/readme/README.es.md) · [🇫🇷 Français](docs/readme/README.fr.md) · [🇵🇹 Português](docs/readme/README.pt.md) · [🇷🇺 Русский](docs/readme/README.ru.md) · [🇯🇵 日本語](docs/readme/README.ja.md) · [🇰🇷 한국어](docs/readme/README.ko.md) · [🇨🇳 中文](docs/readme/README.zh.md) · [🇮🇹 Italiano](docs/readme/README.it.md) · [🇳🇱 Nederlands](docs/readme/README.nl.md) · [🇵🇱 Polski](docs/readme/README.pl.md) · [🇹🇷 Türkçe](docs/readme/README.tr.md)

[🌐 Live Landing Page](https://michaelbeatman.github.io/ARCHON-OS/) | [🧩 ARCHON-NEXUS Registry](https://github.com/michaelbeatman/archon-nexus) | [🤖 AI Agent Install Protocol](INSTALL_AGENT.md) | [⚡ Zero-Key Live Demo](#option-c-instant-zero-key-read-only-demo-archon_demo_modetrue) | [📘 Manuals & PDFs](#documentation--manuals-pdf)

</div>

---

## What is Archon OS?

Archon OS is a **self-hosted, governance-first multi-agent orchestration suite** built on [Hermes Agent](https://github.com/NousResearch/hermes-agent) (Nous Research). It runs on your own server and orchestrates **73 agent profiles** across 8 domains — backed by a local **Second Brain / RAG**, **55 local / 52 ARCHON-NEXUS ARCX extensions**, **MCP & n8n tools**, and **Operations (Kanban, Calendar, Inbox)**.

### Core Governance & Orchestration Pillars (Archon 1.0 Core)

- **Fail-Closed Zero-Egress:** Sensitive domains (finance, contracts, legal) can be forced strictly onto local LLMs; worker containers run in an `internal: true` Docker network with no internet route once enabled (`privacy.zero_egress`).
- **Atomic BudgetBank & Cost Control:** Pre-dispatch token/cost reservation (`reserve → settle/release`) via OmniRoute and `cost_estimator.py` prevents runaway agent spend before an LLM call is dispatched.
- **Signed Tool Warrants:** Time-limited, cryptographically signed warrants are mandatory for privileged tools (`pay`, `mcp__*`), backed by granular RBAC and path-jails.
- **Hardware Agent Authenticator (FIDO2 / WebAuthn USB & NFC):** Bind Archon OS to standard third-party hardware security keys (YubiKey, Nitrokey, SoloKeys, Token2) or platform passkeys with **4 enforced protection tiers** (`off` / `guard` / `strict` / `paranoid`, default **`guard`**), Multi-Origin support (`ARCHON_PASSKEY_ORIGINS`), optional **Hardware-Key-Only** enforcement (`cross-platform`), and **Dynamic Linking** (cryptographic SHA-256 content/action-hash binding). See [PASSKEY_HITL_GUIDE.md](docs/system/PASSKEY_HITL_GUIDE.md) and [ADRs 001–006](docs/adr/README.md).
- **Effect Ledger & Durable Execution:** Every side-effect is tracked (`PENDING → COMMITTED / FAILED / UNKNOWN`) with mandatory reconciliation, idempotency keys, outbox/DLQ, and worker leases/heartbeats.
- **Tamper-Evident HMAC-SHA256 Audit Chain:** Hash-chained audit log (env key + background anchor) recording every LLM dispatch (provider, model, host) and approval decision.
- **Second Brain, RAG & Operations:** Obsidian Vault sync, AnythingLLM/Chroma hybrid RAG (CRAG, Core Memory), MCP/n8n tool mesh, Kanban (4-eyes gate), and the Operations Calendar for campaigns and scheduled runs.
- **Structured Multi-Agent Debates:** AI Boardroom across 82 decision frameworks (OKR, Pre-Mortem, Six Thinking Hats, …) with isolated perspectives, critic review, and synthesis.

> ![ERP Alpha](https://img.shields.io/badge/ERP%20%2F%20CRM%20%2F%20DATEV%20%2F%20ZUGFeRF-ALPHA%20(Post--1.0)-dc2626.svg) **Optional Business Modules (Post-1.0):** The integrated CRM, ERP, DATEV, and ZUGFeRF modules are strictly **Alpha** and scheduled for post-1.0 delivery. Archon 1.0 focuses on the multi-agent orchestration, governance, Second Brain, and operations core.

**Pre-1.0, and we say that up front:** interfaces and config keys may still evolve before `v1.0`, the ERP/CRM suite is Alpha, and multi-user role enforcement is continuously hardened. Issues and PRs are welcome.

### Current Release State (`v0.7.5.1`, 2027-01-02)

The authoritative release state is [CHANGELOG.md](CHANGELOG.md). Key additions in `v0.7.5.1` and recent releases:

- **MCP Tasks, Kill Switch & Workflow Approvals (new in `v0.7.5.1`):** MCP interface can be switched off in settings; API keys carry an expiry date; MCP clients with the Tasks extension poll status and results and can fetch project text files; custom workflow nodes wait for approval; schedules respect pending approvals; checkpoints resume their run.
- **Stability & Operations Maintenance Release (`v0.7.4.6`):** password manager autofill restricted to login (settings search stays clean); plugin category filter covers `data`, `development`, `operations`, and `governance`; Kanban row-id sorting and single escalation marker; audit-chain verification for short logs after HMAC key rotation; server Docker stack without `uvicorn --reload`, running-container priority in updater, access-log `levelprefix` fix, and automated signed Android APK + updated Windows desktop `.exe` release packaging.
- **Tidier Interface, Slim ARCX Tools & Coding Agents from Chat (new in `v0.7.4.5`):** calmer pages in every area and a dedicated settings page; 27 slim tool extensions (off by default) with an update function; start Claude Code, OpenCode, or Codex from chat, with an approval that shows the full task, folder, and limits, a working copy, and a button to apply the changes; an Antigravity extension via the host updater (off by default); the Master Chat shows who really answered; the Linux update rebuilds UI and image.
- **Hardening Wave & Task Detail Parity (new in `v0.7.4.4`):** all 31 remaining `PassthroughBody` router handlers migrated to typed Pydantic schemas (target 0 reached), 0 MyPy errors across all 760 checked Python modules, 158+ new tests (including 92 tests for the 4 previously untested routers), and full legacy parity in the Kanban Task Detail Drawer (4-eyes quality gate with passkey override, Obsidian project bridge, decision reader, archive clone, governance fields, and parent-task navigation).

- **Studio Look Restored & Fixes (new in `v0.7.4.3`):** the hand-tuned Studio look is the base design again, now built directly into the UI components, with the familiar sidebar and tile tabs; the UI overhaul packages 1–4 and the quick search from `v0.7.4.2` were withdrawn. Fixes for org-chart relations, dunning text, report templates, and two wrong API endpoints.
- **Mobile PWA (`/app/mobil`), Jarvis & Unsigned Android Debug APK (new in `v0.7.4.2`):** Mobile web app with *Now*, *Approvals*, *Video Review*, *Running*, and *Send* (8 MB chunked uploads up to 300 MB & Share Target), **Jarvis** voice assistant via OpenRouter (0.50 EUR daily budget), **Web Push** (`pywebpush`/VAPID), and an **unsigned native Android debug APK** (`android-app/`, optional opt-in `NotificationListenerService` for self-hosted use). Guides: [MOBILE_ZUGANG_GUIDE.md](docs/system/MOBILE_ZUGANG_GUIDE.md) · [ANDROID_APK_GUIDE.md](docs/system/ANDROID_APK_GUIDE.md).
- **Multi-Origin Passkeys, 4 Enforced Protection Tiers & 15 New ARCX Extensions (`v0.7.4.2`):** `ARCHON_PASSKEY_ORIGINS` for localhost + private Tailscale HTTPS (no Funnel), SHA-256 content-hash binding, 4 enforced passkey tiers (`off`/`guard`/`strict`/`paranoid`, default **`guard`**), price-surcharge rule, **1.00 EUR** default workflow cost cap, Tailscale Setup-Wizard/Settings card, and **15 new ARCX extensions** (**55 local / 52 in ARCHON-NEXUS**).
- **Native Windows Desktop App, Solo Scheduler & Companion Installer (`v0.7.4.1`):** Standalone Tauri 2 desktop installer (**currently unsigned**, so Windows SmartScreen will prompt on first launch; no Docker required) with embedded Python 3.13, isolated data folder (`ARCHON_SOLO_MODE=1`), Archon start-screen logo, automatic first-run Setup Wizard with live status and 1-click installation for **Ollama**, **Hermes Agent**, and optional **OmniRoute**, plus 4 built-in system cron schedules replacing n8n in solo mode.
- **MCP Control, YouTube Radar, Verified ARCX Connectors & Server Mode (`v0.7.4`):** Archon can be controlled over MCP, the YouTube radar shows real trends with sorting, all 40 ARCX extensions were audited/repaired (real Odoo/Lexware/sevDesk/DATEV/Shopify/weclapp/JTL/Claude Code/Codex/Higgsfield/local media bridges), and server deployments get HTTPS and passkeys. Permission approvals and package installs now always require a passkey.
- **Human Interaction, Short-Video Template & Shared Daily Budget (`v0.7.3`):** The first Operations tab and a dashboard tile collect every task that is waiting for you. The built-in short-video workflow (9:16) covers research with sources, script, per-scene voice recording, clip collection, and title/description behind four approval stops; **automatic video editing and YouTube upload are not included yet**. Research can use OpenRouter web search, DuckDuckGo, Wikipedia, and YouTube titles. One daily budget now covers chat, workflows, and web search (default 2.00 USD per day; `ARCHON_BUDGET_OVERRIDE` is off by default).
- **ARCX v1.1 Unified Extension Standard, Opt-In UI Surfaces & [ARCHON-NEXUS](https://github.com/michaelbeatman/archon-nexus) (M123, 9 Adapters & 55 Local / 52 Public Extensions):** Connect any external tool, API, ERP, IoT broker, or robot through one declarative `arcx.json` manifest — supporting **9 real adapters** (`cli`, `http` REST/JSON-RPC/GraphQL/OpenAPI/Webhook, `mcp`, `python_module`, `wasm` M115, `core_hook`, `a2a`, `mqtt`, `ros2`), Opt-In **UI Surfaces** (`ui_surface` for Sidebar & Operations tabs with sandboxed iframe isolation), a unified `safety` profile (`physical_actuation` enforces HITL + FIDO2 Passkey + Simulate-First), `.env` secret isolation, the open **[ARCHON-NEXUS](https://github.com/michaelbeatman/archon-nexus)** Fair-Use registry (SHA-256 verification & 1-click catalog), GitHub **Inspect → Approve**, a **3-column Extension Studio**, and **ERP/Commerce connectors** (`erp-odoo`, `erp-lexoffice`, `erp-sevdesk`, `erp-datev-zugferd`, `erp-jtl`, `erp-weclapp`, `commerce-shopify`; ERP Alpha UI is **off by default**). See [ARCX v1.1 Spec & Quickstart](docs/system/ARCX_EXTENSION_STANDARD_SPEC.md).
- **Workflow Studio (M121), SCRUM (M125) & VC Boardroom (M148):** 3-tab workflow station config modal + 1-click Mermaid export; native **Scrum** mode alongside Kanban (sprints, story points, DoD checklists, retrospectives); dedicated **VC-Simulation** tab in AI Boardroom (11-factor / 55-point scorecard + 10-slide Sequoia review).
- **Hardened Sandbox, A2A Ingress & Multi-Channel Adapters (M115, M120, M133):** `wasmtime` tool sandbox with fuel/memory caps and Capability-Broker ABI (`archon.call_capability`), fail-closed A2A task ingress (`POST /api/a2a/tasks`) with automatic HITL gating and active ARCX discovery in `/.well-known/agent-card.json`, plus normalized channel adapters for Slack, Discord, Matrix, Signal-Bridge, and generic webhooks.
- **25-Element Design System, M96 Report Builder & M145 Cleanup:** Live-wired 25-element `.os-*` design editor, drag-and-drop Telegram/Popup/App report designer, full React UI parity, and removal of 19 unused classic HTML templates.
- **Core Governance & Reliability (M66, M110):** FIDO2/WebAuthn hardware keys, central PolicyEngine, atomic BudgetBank (`reserve → settle/release`), signed tool warrants, Effect Ledger with reconciliation, HMAC-SHA256 audit chain, and 24/7 `/livez` event-loop heartbeat.

> **Configuration & security note:** the shipped tracked `settings.json` has **no `auth` block**. When bound to `127.0.0.1` the app runs in an intentional **local single-user mode** (fallback admin, no login), **for local desktop use only**. Non-loopback binds and non-localhost `ARCHON_PASSKEY_ORIGINS` force auth automatically; add `"auth": {"enabled": true}` before any LAN or production exposure. In the tracked `settings.json`, **all Zero-Egress flags default to `false`** (`privacy.zero_egress = false`, `zero_egress_strict = false`, `sensitive_local_routing = false`, `hard_block_on_local_offline = false`; the Python fallback in `backend/privacy_router.py` uses `True` for `hard_block_on_local_offline` only when the key is omitted). The ERP Alpha module (`erp_alpha`) is **off by default**. `config/version.json` reports **v0.7.4.2** (pre-1.0). The Windows installer and Android debug APK are **unsigned**.

> **Counts measured in this checkout:** 73 entries in `agent_profiles.json`, 73 roles in `roles.json`, 82 AI Boardroom frameworks, 55 local / 52 ARCHON-NEXUS ARCX extensions, 8 default Docker containers (`archon-os`, `omniroute`, `docker-socket-proxy`, `hermes`, `anything-llm`, `chroma`, `litestream`, `archon-autoheal`), 312 portrait assets in `static/avatars/`, and 832 prompt templates.

### Product Tour

| Prompt Studio (opened in chat) | 73-Profile Agent Fleet (3-tier SOUL) |
|---|---|
| ![Prompt Studio](docs/system/screenshots/demo_1_prompt_studio.gif) | ![Agent Fleet](docs/system/screenshots/demo_2_agent_fleet.gif) |
| **Org Hierarchy & Teams** | **AI Boardroom Debate (82 frameworks)** |
| ![Org Hierarchy](docs/system/screenshots/demo_3_org_hierarchy.gif) | ![AI Boardroom](docs/system/screenshots/demo_4_boardroom.gif) |

[![Star History](https://api.star-history.com/svg?repos=michaelbeatman/ARCHON-OS&type=Date)](https://star-history.com/#michaelbeatman/ARCHON-OS&Date)

---

## Documentation & Manuals (PDF)

| Document | English (EN) | Deutsch (DE) | Scope |
|---|---|---|---|
| **User & Company Manual (13 Languages)** | [**ARCHON_OS_SYSTEM_MANUAL_2026_EN.pdf**](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_EN.pdf) *(97 pp., 1.9 MB)* | [ARCHON_OS_SYSTEM_HANDBUCH_2026.pdf](docs/system/ARCHON_OS_SYSTEM_HANDBUCH_2026.pdf) *(97 pp., 1.9 MB)* | Installation, Chapters 1–19, 5 Use Cases, Encryption/GDPR Overview & A–Z Glossary · All 13 Languages (PDF): [DE](docs/system/ARCHON_OS_SYSTEM_HANDBUCH_2026.pdf) · [EN](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_EN.pdf) · [ES](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_ES.pdf) · [FR](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_FR.pdf) · [IT](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_IT.pdf) · [JA](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_JA.pdf) · [KO](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_KO.pdf) · [NL](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_NL.pdf) · [PL](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_PL.pdf) · [PT](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_PT.pdf) · [RU](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_RU.pdf) · [TR](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_TR.pdf) · [ZH](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_ZH.pdf) |
| **Complete Feature List (PDF)** | [**ARCHON_OS_FEATURE_LIST_2026_EN.pdf**](docs/system/ARCHON_OS_FEATURE_LIST_2026_EN.pdf) | [ARCHON_OS_FEATURELISTE_2026.pdf](docs/system/ARCHON_OS_FEATURELISTE_2026.pdf) | Full module catalog, Bilingual Global Edition, Live Demo Mode, First-Run Wizard, FinOps & Security *(older PDF export; see [CHANGELOG.md](CHANGELOG.md) for current changes)* |
| **AI Boardroom: 80 Frameworks** | [**ARCHON_OS_BOARDROOM_FRAMEWORKS_2026_EN.pdf**](docs/system/ARCHON_OS_BOARDROOM_FRAMEWORKS_2026_EN.pdf) | [ARCHON_OS_BOARDROOM_FRAMEWORKS_2026.pdf](docs/system/ARCHON_OS_BOARDROOM_FRAMEWORKS_2026.pdf) | All 80 structured Decision Engine methodologies (EN & DE) & index |

*More technical & security guides:* [Mobile Access (Tailscale & Passkeys)](docs/system/MOBILE_ZUGANG_GUIDE.md) · [Android Debug APK Guide](docs/system/ANDROID_APK_GUIDE.md) · [Passkey / HITL Guide (4 tiers)](docs/system/PASSKEY_HITL_GUIDE.md) · [Usecase-Katalog Guide](docs/system/USECASE_KATALOG_GUIDE.md) · [EU AI Act, GoBD PDF & Multi-Tenant Guide (M43/M49)](docs/system/EU_AI_ACT_GOBD_COMPLIANCE_GUIDE.md) · [Enterprise Features & Playbooks Guide](docs/system/ENTERPRISE_FEATURES_2026_GUIDE.md) · [MCP Server (`/mcp`) Guide](docs/system/ARCHON_MCP_SERVER_GUIDE.md) · [Live Demo Mode Guide](docs/system/LIVE_DEMO_MODE_GUIDE.md) · [First-Run Setup Wizard Guide](docs/system/FIRST_RUN_SETUP_WIZARD_GUIDE.md) · [Ecosystem & Migration Guide](docs/system/ECOSYSTEM_AND_MIGRATION_GUIDE.md) · [Security Policy](SECURITY.md) · [Changelog](CHANGELOG.md)


### Use Archon's MCP server

Archon ships an MCP server that exposes its operations core to any MCP client — Claude Desktop, Cursor, Antigravity, Hermes, or your own agent.

[![Archon OS MCP server](https://glama.ai/mcp/servers/michaelbeatman/ARCHON-OS/badges/score.svg)](https://glama.ai/mcp/servers/michaelbeatman/ARCHON-OS)

**[Browse the listing on Glama](https://glama.ai/mcp/servers/michaelbeatman/ARCHON-OS)** — inspect the tool schemas, check the quality score, and test the server online with the MCP Inspector before installing anything.

```bash
pip install archon-operating-system     # MCP bridge only, zero dependencies
archon-mcp --stdio                       # or: python -m archon_os_mcp --stdio
```

Ten tools are exposed: `archon__create_task`, `archon__list_tasks`, `archon__update_task_status`, `archon__search_crm_contacts`, `archon__get_inbox_messages`, `archon__trigger_boardroom_debate`, `archon__get_system_metrics`, `archon__list_workflow_node_plugins`, `archon__create_workflow_template`, `archon__run_workflow_template`.

Claude Desktop (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "archon": { "command": "archon-mcp", "args": ["--stdio"] }
  }
}
```

The bridge talks to a running Archon instance — start Archon first (see *Install Archon OS* above). The package ships the MCP server only, not the application.

---

## Single Chat vs. Super-Agent vs. Archon OS

| Capability | Classic AI Chat | Single "Super-Agent" | **Archon Agentic OS** |
|---|---|---|---|
| **Agent Roster** | 1 generic assistant | 1 generalist with tool plugins | **73 distinct profiles** (`agent_profiles.json`) with **3-tier `SOUL.md`** (`Compact` / `Pro` / `Full`) |
| **Strategic Decisions** | One-shot answer | Iterative tool loop | **AI Boardroom**: isolated multi-perspective debate, critique prompt & synthesis across **82 frameworks** |
| **Long-Term Memory** | Flat chat history | Vector store snippets | **Obsidian Vault sync**, per-agent HR scorecards (`Personalakten/`), WAL SQLite DBs & LRU-K paging |
| **Privacy & Egress** | All data to cloud APIs | API keys in runtime env | **Zero-Egress Gate & Privacy-Router Hard-Block** (fail-closed for finance/contracts/CRM when local LLM is offline) + **`internal: true` Worker Network (no internet route)** + **Dual-LLM Guard** |
| **Governance & Liability** | Blind output | Unchecked tool calls | **EU AI Act Engine (Art. 4 / Annex III)**, **1-Click GoBD Procedural PDF**, **HITL Gates** & **HMAC-SHA256 Audit Chain (Env-Key; incl. per-call LLM-Dispatch provider/model/host proof)** |
| **Operations & Scheduling** | None | External SaaS integrations | **Kanban (4-eyes gate)**, **Operations Calendar**, **Email Triage**, **Multi-Tenant SQLite Isolation** *(ERP/CRM: Alpha, Post-1.0)* |

---

## System Preview

| Mission Control & Operations | 73-Profile Fleet & 3-Tier SOUL |
|---|---|
| ![Mission Control](docs/system/screenshots/mission_control.png) | ![Agenten-Kader](docs/system/screenshots/kader.png) |
| **AI Boardroom (Multi-Agent Debate)** | **Org-Chart & Teams** |
| ![AI Boardroom Debate](docs/system/screenshots/boardroom_debate.png) | ![Org-Chart](docs/system/screenshots/org.png) |

---

## Core Foundations (Required Ecosystem)

Archon OS is built on four essential components working together. Both **Option A** and **Option B** below handle setup for you (Standard Default Profile):

| Component | Role in Archon OS | How It Gets Installed |
|---|---|---|
| **1. Docker** *(Desktop / Engine v2)* | Runs 8 default containers (`archon-os`, `omniroute`, `docker-socket-proxy`, `hermes`, `anything-llm`, `chroma`, `litestream`, `archon-autoheal` — up to 24 with profiles) | **Auto-offered** via `winget` (Windows), `brew` (macOS), or `get.docker.com` (Linux) |
| **2. Hermes Agent** *(`nousresearch/hermes-agent`)* | Core multi-agent runtime, session gateway (port `8644`), and Telegram interface | **Pulled & started automatically** by Docker Compose alongside Archon OS |
| **3. AnythingLLM + Chroma** *(Vector RAG)* | Powers **Central Library → RAG** (`http://localhost:3001`) with semantic indexing | **Pulled & started automatically** in the default `Standard` stack |
| **4. Obsidian** *(Desktop App + Mounted Vault)* | Persistent Markdown Second Brain (`/opt/data/obsidian`) storing reports, HR files, and graphs | Vault folders auto-initialized in `./obsidian_vault`; **Obsidian Desktop** install auto-offered (`winget` / `brew` / Flatpak) |

---

## Install Archon OS (2 Ways)

### Option A: Install with Your AI Agent (1 Prompt — Recommended for Developers)

Open this repository in **Antigravity**, **Claude Code**, **OpenAI Codex**, **Cursor**, or **Windsurf** and paste this prompt:

```text
Read INSTALL_AGENT.md and set up Archon OS on my machine. Run the pre-flight check first and ask me the 6 discovery questions before installing.
```

Your AI agent will check Docker, RAM, and local LLMs, ask you where to install, which language/stack tier you want, your provider API keys or Ollama/LM Studio setup, network exposure, and verify `/health` automatically.

---

### Option B: Interactive 1-Click Installer (Zero-CLI Friendly)

Both installers automatically check/offer **Docker** and **Obsidian Desktop**, initialize your Vault folders, pull **Nous Research Hermes Agent**, build Archon OS, and sync all 73 `SOUL.md` profiles.

#### Windows (Double-Click Setup)
1. Clone or download & extract this repository.
2. Double-click **`setup.bat`** (or right-click `setup.ps1` → *Run with PowerShell*).
3. Answer the guided prompts (or press `Enter` for defaults):
   - Auto-install missing **Docker Desktop** or **Obsidian Desktop** (via `winget`, if desired)
   - Obsidian Vault folder (`./obsidian_vault` default)
   - Language (`en` / `de`) & Stack Size (`Standard` [Default]: Archon + Hermes Agent + AnythingLLM/Chroma RAG + Socket Proxy; `Full Automation`: + n8n + Ollama-Embed; `Minimal Core`)
   - API Key (OpenRouter recommended, shared with Archon & Hermes — or leave blank for Ollama / LM Studio)
   - Network visibility (`127.0.0.1` localhost default vs. `0.0.0.0` LAN)
4. Your browser opens automatically at `http://localhost:8501`. Then open `./obsidian_vault` in Obsidian Desktop (*"Open folder as vault"*).

*(For daily use afterwards: double-click `start.bat` to launch or `stop.bat` to shut down gracefully.)*

#### Linux & macOS (Intel & Apple Silicon ARM64)
```bash
git clone https://github.com/michaelbeatman/ARCHON-OS.git
cd ARCHON-OS
chmod +x install.sh
./install.sh
```
*(Use `./install.sh --yes` for non-interactive setup; on first browser visit, the **4-Step Web Setup Wizard** guides you through company profile, live provider check, channels, and domain activation.)*

### Option C: Instant Zero-Key Read-Only Demo (`ARCHON_DEMO_MODE=true`)

Want to explore the full Cockpit, the **Mittelstand Muster GmbH** 4-phase AI Boardroom debate (+ optional MoA), Kanban cards, and 73 profiles **in 30 seconds without a single API key or LLM cost** (or host a safe public showcase on a €5 VPS)?

```bash
ARCHON_DEMO_MODE=true docker compose -f docker-compose.demo.yml up --build -d
# Open http://localhost:8501 — read-only ASGI guard, zero token egress!
```

---

## System Architecture

```mermaid
flowchart LR
    U["User / LAN Browser / Telegram"] -->|HTTP 8501 + RBAC Auth| UI["Archon Web Cockpit (FastAPI + SPA)"]
    UI --> OR["Orchestrator & 73-Profile Fleet (3-Tier SOUL · EN/DE)"]
    OR --> BR["AI Boardroom (82 Decision Frameworks)"]
    OR --> OM["OmniRoute Switchboard (Port 20128)"]
    OM -->|Local / Zero-Egress| LOC["Ollama / LM Studio (On-Premise)"]
    OM -->|Cloud Providers| CLD["OpenRouter / OpenAI / Anthropic / Gemini"]
    UI --> DB["SQLite WAL + HMAC-SHA256 Audit Log + Obsidian Vault"]
    UI --> ERP["CRM & ERP Module (Alpha) + Kanban HITL"]
    UI <-->|TCP via Socket Proxy| DOC["Docker Socket Proxy (Least Privilege)"]
    UI <-->|Webhooks| N8N["n8n Automation & RSS Watchdog"]
```

### The 4 Navigation Pillars (`ui/` under `/app/`)
1. **Operative Steuerung:** *Operations* (projects, chat, Kanban), *Eingang*, *Agenten-Kader* (73 profiles, 3-tier SOUL), *Showroom*.
2. **Kognition & Wissen:** *Internet-Watchdog*, *Research Lab*, *Zentralbibliothek* (Obsidian Vault + AnythingLLM/Chroma RAG + HR files), *AI-Boardroom* (82 decision frameworks).
3. **Wirtschaft & ERP** *(ALPHA, off by default via `erp_alpha`)*: *Adressen & CRM*, *Artikel & Leistungen*, *Vorgänge & Verträge*, *Rechnungswesen*.
4. **Infrastruktur & Governance:** *Plugins* (55 local / 52 ARCHON-NEXUS ARCX extensions), *Autonomie & Freigaben*, *Token Guard* (budgets & BudgetBank), *Telemetrie & Logs* (Live Audit & telemetry).

### Mobile App (`/app/mobil`) & Private Remote Access
Use the mobile PWA at **`/app/mobil`** (*Jetzt*, *Freigabe*, *Video-Abnahme*, *Läuft*, *Senden* with 8 MB chunked uploads up to 300 MB & Share Target, Jarvis voice assistant via OpenRouter with a 0.50 EUR daily budget, and Web Push via `pywebpush`/VAPID) or the **unsigned Android debug APK** (`android-app/`, optional opt-in `NotificationListenerService`) privately over Tailscale Serve (never Funnel). See [MOBILE_ZUGANG_GUIDE.md](docs/system/MOBILE_ZUGANG_GUIDE.md), [ANDROID_APK_GUIDE.md](docs/system/ANDROID_APK_GUIDE.md), and [PASSKEY_HITL_GUIDE.md](docs/system/PASSKEY_HITL_GUIDE.md).

---

## The 73-Profile Fleet (8 Domains)

| # | Domain | Count | Focus & Guardrails |
|---|---|---|---|
| **1** | **Strategy, Leadership & Life** | 14 | System orchestration, CEO copilot, M&A/decisions, personal strategy, OKRs, cross-domain synthesis & final QA |
| **2** | **Commerce, Procurement & E-Commerce** | 7 | Supply chain, inventory forecasting, sourcing, vendor negotiation, Shopify |
| **3** | **Law, Tax, Finance & Insurance** | 11 | Contracts, GDPR, IP, corporate/tax holdings, debt financing, insurance claims *(Mandatory Legal/Tax Warning Dialog)* |
| **4** | **Real Estate & Construction** | 7 | DCF valuation, zoning/BauGB permits, ESG/KfW, construction management *(Mandatory BauGB/HOAI Warning Dialog)* |
| **5** | **Creation, Media & Content** | 8 | Copywriting, video scripts, keynotes, ghostwriting, UI/UX brand design |
| **6** | **Sales, CRM, Marketing & Growth** | 11 | B2B outreach, pricing, SEO/GEO, paid ads, retention, partner management |
| **7** | **Tech, Software, Data & QA** | 9 | Fullstack architecture, DevOps/CloudSec, DB tuning, test automation |
| **8** | **Medicine, Chemistry, Science & Engineering** | 6 | Clinical advisor, EU-MDR/MedTech regulatory, chemistry/REACH, pharma/biotech, literature synthesis, industrial engineering *(Mandatory EU-MDR/REACH Warning Dialog)* |

---

## Security, Trust & Regulatory Notice

Archon OS ships with concrete, testable security boundaries in the core runtime ([SECURITY.md](SECURITY.md)):

| Control | What Is Enforced | Implementation |
|---|---|---|
| **IP-Pinned SSRF Blocking** | DNS resolution before connect, IPv4/IPv6 private/metadata IP blocklist, socket IP pinning against DNS rebinding, and strict 3xx redirect blocking | `utils/safe_http.py`, `utils/egress_guard.py` |
| **Fail-Closed Auth-Gate & IP Lockout** | Write routes reject `read_only` / unscoped service tokens with `403`; viewer writes blocked fail-closed; per-account and bounded per-IP login lockout | `archon/middleware/auth_gate.py`, `archon/routers/_rbac.py`, `backend/auth_service.py` |
| **GoBD HMAC-SHA256 Hash-Chain** | Every executed and blocked LLM dispatch is hash-chained with an env-supplied HMAC key, tamper-checked on read, and exportable as a 1-click GoBD PDF | `backend/audit_log.py`, `backend/gobd_export.py` |
| **Zero-Egress & Docker Isolation** | Optional fail-closed local routing for finance/contracts/CRM/HR plus `internal: true` worker networks without an internet route and `docker-socket-proxy` | `backend/privacy_router.py`, `docker-compose.yml` |
| **Memory-DoS & Input Bounds** | Capped streaming uploads (8–50 MB) on all upload endpoints plus byte/depth/node limits and typed Pydantic schemas on write payloads | `archon/core/runtime.py`, `archon/routers/_validated_body.py` |
| **Prompt-Injection Quarantine** | Dual-LLM quarantine sanitization isolates untrusted external emails and web payloads before tool execution | `backend/dual_llm_sanitizer.py` |

- **Safe Network Default:** Binds to `127.0.0.1:8501` by default. Enable multi-user login (`auth.enabled = true`) before exposing `ARCHON_BIND_IP=0.0.0.0` on a LAN. The local single-user fallback (no `auth` block in `settings.json`) is **localhost-only by design** — never treat it as an access control for shared or production hosts.
- **Type & Test Verification:** 0 MyPy errors across the Python core (`archon/`, `backend/`, `utils/`, `main.py`) and 4,620+ automated tests.
- **No Professional Advice:** Output from legal, tax, financial, construction, or medical/chemical specialist profiles is **for internal decision support only** and does not constitute licensed legal, tax, investment, engineering, or medical advice ([DISCLAIMER.md](DISCLAIMER.md), [LICENSE](LICENSE) & [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)).
- **Synthetic Avatars:** All 312 local portrait assets in `static/avatars/` are synthetic AI-generated portraits (Gemini Nano Banana 2) representing fictional personas; see [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).

---

## Project Structure & Documentation

```text
ARCHON-OS/
├── archon/                  # Modular FastAPI routers & core runtime (routers/, core/, services/)
├── backend/                 # Auth/RBAC, audit log, privacy router, CRM/ERP, workflow DAG, ~160 modules
├── static/                  # Classic border-first SPA UI, 11 locales & interactive liability modals
├── ui/                      # React 19 / Vite 6 / TypeScript strict Next-UI (18 views under /app/)
├── .hermes/profiles/        # 73 synced SOUL.md profiles (Hermes runtime)
├── .agents/skills/          # Agent skills (LinkedIn suite, SEO, security, MCP bridges, ...)
├── data/                    # Runtime state: ops.db / business.db / memory.db, tenants, secrets, backups
├── obsidian_vault/          # Markdown Second Brain (HR, projects, radar, content)
├── scripts/                 # Bilingual SOUL & profile.yaml sync (sync_soul_modes.py), backups
├── plugins/                 # cost_guard, security_audit_hook, system_metrics, workflow_nodes
├── deploy/ecosystem/        # Self-hosting manifests & ecosystem integration guides
├── docs/system/             # System Architecture, Roadmap (M0–M124) & PDFs
├── INSTALL_AGENT.md         # Structured onboarding guide for AI Coding Agents
├── setup.bat / setup.ps1    # Interactive 1-Click Installer for Windows
├── install.sh               # Interactive Multi-Arch Installer for Linux & macOS
├── docker-compose.yml       # Full production container stack (non-root, socket-proxy, omniroute)
├── docker-compose.demo.yml  # Zero-key read-only showcase container (ARCHON_DEMO_MODE=true)
├── LICENSE                  # MIT License (SPDX: MIT)
├── SECURITY.md              # Zero-Trust Security Architecture & Vulnerability Policy
└── DISCLAIMER.md            # Regulatory & Professional Liability Notice
```

- **User & Company Manual (EN, PDF):** [docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_EN.pdf](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_EN.pdf) *(German: [DE PDF](docs/system/ARCHON_OS_SYSTEM_HANDBUCH_2026.pdf))*
- **Complete Feature List & System Catalog (PDF, EN):** [docs/system/ARCHON_OS_FEATURE_LIST_2026_EN.pdf](docs/system/ARCHON_OS_FEATURE_LIST_2026_EN.pdf) *(older PDF export; see [CHANGELOG.md](CHANGELOG.md))*
- **Decision Engine & 80 Boardroom Frameworks (EN, PDF):** [docs/system/ARCHON_OS_BOARDROOM_FRAMEWORKS_2026_EN.pdf](docs/system/ARCHON_OS_BOARDROOM_FRAMEWORKS_2026_EN.pdf)
- **Live Demo Mode Guide (`ARCHON_DEMO_MODE`):** [docs/system/LIVE_DEMO_MODE_GUIDE.md](docs/system/LIVE_DEMO_MODE_GUIDE.md)
- **First-Run Setup Wizard Guide:** [docs/system/FIRST_RUN_SETUP_WIZARD_GUIDE.md](docs/system/FIRST_RUN_SETUP_WIZARD_GUIDE.md)
- **Ecosystem & Migration Guide:** [docs/system/ECOSYSTEM_AND_MIGRATION_GUIDE.md](docs/system/ECOSYSTEM_AND_MIGRATION_GUIDE.md)
- **System Architecture & Audit:** [docs/system/SYSTEM_ARCHITEKTUR_UND_AUDIT_2026.md](docs/system/SYSTEM_ARCHITEKTUR_UND_AUDIT_2026.md)
- **MyPy Type-Gate Guide:** [docs/system/MYPY_TYPE_GATE_GUIDE.md](docs/system/MYPY_TYPE_GATE_GUIDE.md)
- **Static Analysis Toolchain Guide:** [docs/system/STATIC_ANALYSIS_TOOLCHAIN_GUIDE.md](docs/system/STATIC_ANALYSIS_TOOLCHAIN_GUIDE.md)
