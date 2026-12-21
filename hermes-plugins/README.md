# Archon OS — Official Unified Plugins for Hermes Agent (`M126`)

Four standalone, MIT-licensed **Unified Hermes Agent Plugins** — each shipping Python hooks/tools, a FastAPI dashboard API (`dashboard/plugin_api.py`), a native **Hermes Desktop App** UI (`desktop/plugin.js`, uncompiled ESM via `@hermes/plugin-sdk`), and a bundled `SKILL.md`:

| # | Plugin | Purpose | Desktop App UI |
|---|---|---|---|
| 1 | **[`archon-eu-guard`](archon-eu-guard/README.md)** | Fail-closed `pre_llm_call` Zero-Egress, GDPR PII/IBAN/Tax-ID blocker, EU AI Act classifier & SHA-256 audit chain | Sidebar page **EU Guard** + Statusbar live indicator |
| 2 | **[`archon-ai-boardroom`](archon-ai-boardroom/README.md)** | Structured 3-phase executive deliberation (6 compact core roles, 12 frameworks, Phase-2 isolation & Devil's Advocate) | Sidebar page **AI Boardroom** + `::boardroom` chat card |
| 3 | **[`archon-nexus-bridge`](archon-nexus-bridge/README.md)** | Connects Hermes directly to **[ARCHON-NEXUS](https://github.com/michaelbeatman/archon-nexus)** (`ARCX v1.1`) for ERP, OCR, Media, MQTT & ROS 2 tools | Sidebar page **ARCHON-NEXUS** 1-click catalog |
| 4 | **[`archon-free-tier-radar`](archon-free-tier-radar/README.md)** | Live `$0` OpenRouter `:free` & local Ollama model finder with 1-click `hermes config set` commands | Sidebar page **$0 Radar** + Statusbar chip |

## Quick Install (any plugin)

```bash
cp -r hermes-plugins/<plugin-id> ~/.hermes/plugins/<plugin-id>
hermes plugins enable <plugin-id>
```
In **Hermes Desktop App**: toggle the plugin on in *Settings → Plugins* and run `⌘K → Reload desktop plugins`.

## Full Ecosystem
- **Archon OS Core:** https://github.com/michaelbeatman/ARCHON-OS
- **ARCHON-NEXUS Extension Registry:** https://github.com/michaelbeatman/archon-nexus
- **Website (13 Languages):** https://michaelbeatman.github.io/ARCHON-OS/
