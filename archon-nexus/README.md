<div align="center">

<img src="assets/archon_os_logo.png" alt="Archon OS — ARCHON-NEXUS" width="380" />

# ARCHON-NEXUS — Open Extension Registry for Archon OS (`ARCX v1.1`)

**Maximum Connectivity under EU AI Act & GDPR Governance — 1-Click Manifests for Tools, ERPs, Media, IoT & Robotics**

[![Archon OS Core](https://img.shields.io/badge/Archon%20OS-v0.7.2%20Core-111827.svg)](https://github.com/michaelbeatman/ARCHON-OS)
[![Standard: ARCX v1.1](https://img.shields.io/badge/Standard-ARCX%20v1.1-ef233c.svg)](https://github.com/michaelbeatman/ARCHON-OS/blob/main/docs/system/ARCX_EXTENSION_STANDARD_SPEC.md)
[![Registry: 27 Extensions](https://img.shields.io/badge/Extensions-27%20Verified%20Manifests-6366f1.svg)](registry.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg)](LICENSE)
[![EU AI Act & GDPR](https://img.shields.io/badge/Governance-EU%20AI%20Act%20%26%20GDPR%20Ready-0ea5e9.svg)](https://michaelbeatman.github.io/ARCHON-OS/gdpr-zero-egress/)

[🏠 **Archon OS Core Repository**](https://github.com/michaelbeatman/ARCHON-OS) | [🌐 **Landing Page (EN)**](https://michaelbeatman.github.io/ARCHON-OS/) | [🇩🇪 **Landing Page (DE)**](https://michaelbeatman.github.io/ARCHON-OS/de/) | [📘 **ARCX v1.1 Spec**](https://github.com/michaelbeatman/ARCHON-OS/blob/main/docs/system/ARCX_EXTENSION_STANDARD_SPEC.md) | [🤝 **Contribute a PR**](CONTRIBUTING.md)

<br />

<img src="assets/davinci_creation.webp" alt="Archon OS — Connectivity & Human-in-the-Loop" width="680" />

</div>

---

## What is ARCHON-NEXUS?

**ARCHON-NEXUS** is the open, free, MIT-licensed community extension registry for **[Archon OS](https://github.com/michaelbeatman/ARCHON-OS)** — the self-hosted, governance-first Agentic Operating System.

Instead of locking users into proprietary ecosystems or bundling bloated monolithic software, **ARCX v1.1** connects any external tool, API, ERP, media generator, IoT broker, or robot through **one declarative `arcx.json` manifest** — with **SHA-256 integrity checks**, **Zero-Egress enforcement**, **`.env` secret isolation**, **Opt-In sandboxed UI surfaces**, and **hardware-key safety gates**.

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/davinci_wheel_dark.webp" />
  <source media="(prefers-color-scheme: light)" srcset="assets/davinci_wheel_light.webp" />
  <img src="assets/davinci_wheel_light.webp" alt="Archon OS — Precision Engineering & Modular Connectivity" width="520" />
</picture>
</div>

---

## 9 Universal ARCX v1.1 Adapters (Zero Core Bloat)

| Adapter | Protocols / Execution | Examples in ARCHON-NEXUS |
|---|---|---|
| **`cli`** | Local binaries (`shell=False`, no auto-confirm flags) | `ffmpeg-transcode`, `opencode-agent`, `kinocut`, `scrapling-fetch`, `graphify-index`, `remotion-render` |
| **`http`** | REST, JSON-RPC, GraphQL, OpenAPI, Webhooks | **ERP Connectors:** `erp-odoo`, `erp-lexoffice`, `erp-sevdesk` · `n8n-webhook`, `timesfm-forecast` |
| **`mcp`** | Model Context Protocol via Archon PolicyEngine | External MCP servers with signed tool warrants |
| **`python_module`** | Audited local Python adapters (`run_aex()`) | `erp-datev-zugferd`, `meeting-transcribe` · **Creative tools:** `elevenlabs`, `google-media`, `runway`, `fal`, `higgsfield`, `figma`, `pexels`, `ace-step` |
| **`wasm`** | `wasmtime` sandbox (fuel & RAM caps, 0 FS/net) | Untrusted third-party compute plugins |
| **`a2a`** | Agent-to-Agent Protocol (`/.well-known/agent-card.json`) | `a2a-peer-agent` (federated Archon instances) |
| **`mqtt`** | Pure stdlib asyncio MQTT v3.1.1 | `mqtt-iot-bridge` (Home Assistant, ESP32, Industry 4.0) |
| **`ros2`** | ROS 2 `rosbridge_suite` JSON-over-WebSocket | `ros2-robot-bridge` (**Supervisory Control Only** + mandatory HITL, FIDO2 Passkey & Simulate-First) |
| **`ui_surface`** *(Opt-In)* | Sandboxed iframe or builtin native route | `comfyui` (Sidebar Opt-In), `n8n-webhook` (Operations Tab) |

> **Security Note:** Internal `core_hook` extensions (`cost-guard`, `security-audit-hook`, `system-metrics`, `core-obsidian-vault`) live exclusively inside **[Archon OS Core](https://github.com/michaelbeatman/ARCHON-OS)** and are blocked fail-closed from external registry installation.

---

## Install in 1 Click inside Archon OS

1. Start **[Archon OS](https://github.com/michaelbeatman/ARCHON-OS)** (`v0.7.2` or newer).
2. Open **Plugins → ARCHON-NEXUS / Neu → ARCHON-NEXUS Katalog**.
3. Search for any extension (works **100 % offline** by default, or click **GitHub Live-Sync** when Zero-Egress is disabled).
4. Click **Installieren** — Archon OS verifies the canonical **SHA-256** checksum against `registry.json` (fail-closed), asks for explicit **Opt-In** if the extension offers a UI menu view (`ui_surface`), and stores API keys strictly in `.env` (`0600`).

---

## Fair-Use, Attribution & Maintainer Opt-In / Opt-Out Policy

<div align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/davinci_vault_dark.webp" />
  <source media="(prefers-color-scheme: light)" srcset="assets/davinci_vault_light.webp" />
  <img src="assets/davinci_vault_light.webp" alt="Archon OS — Zero-Trust & Fair-Use Governance" width="460" />
</picture>
</div>

1. **Manifests & Links Only (No Redistribution):** ARCHON-NEXUS hosts *only* declarative JSON configuration manifests (`arcx.json`), SHA-256 hashes, and plain-text documentation linking to upstream repositories. We do **not** redistribute third-party binaries, proprietary source code, or brand logos.
2. **Clear Community Attribution:** Every listing is marked `"community_adapter": true` and `"official_vendor": false` unless officially verified by the upstream maintainer. All trademarks belong to their respective owners.
3. **Maintainer Opt-In / Opt-Out:** Are you the maintainer of a listed project?
   - **Want to claim or customize your adapter?** Open a Pull Request (see [CONTRIBUTING.md](CONTRIBUTING.md)).
   - **Want a listing removed?** Open an issue titled `Opt-Out: <extension-id>` or email `archon.os.system@gmail.com` — we will remove it promptly without friction.

---

## Links & Ecosystem

- **Archon OS Core Runtime (MIT):** https://github.com/michaelbeatman/ARCHON-OS
- **Official Website (EN / DE / 13 Languages):** https://michaelbeatman.github.io/ARCHON-OS/
- **ARCX v1.1 Technical Specification:** https://github.com/michaelbeatman/ARCHON-OS/blob/main/docs/system/ARCX_EXTENSION_STANDARD_SPEC.md
- **GDPR & Zero-Egress Architecture:** https://michaelbeatman.github.io/ARCHON-OS/gdpr-zero-egress/
- **Author:** Michael Keller ([@michaelbeatman](https://github.com/michaelbeatman))
