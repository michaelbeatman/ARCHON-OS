# ARCHON-NEXUS — Open Extension Registry for Archon OS (`ARCX v1.1`)

**ARCHON-NEXUS** is the open, free, community-driven extension directory for **[Archon OS](https://github.com/michaelbeatman/ARCHON-OS)** built on the **ARCX v1.1** (`arcx.json`) standard.

Connect **CLI tools, ERP/REST/JSON-RPC APIs, MCP servers, WebAssembly modules (`wasmtime`), A2A peer agents, MQTT IoT brokers, and ROS 2 robots** to Archon OS in under 2 minutes — with SHA-256 verification, `.env` credential isolation, and fail-closed HITL/Passkey safety gates.

---

## Fair-Use, Attribution & Maintainer Policy

- **Metadata & Manifests Only:** ARCHON-NEXUS hosts lightweight declarative `arcx.json` manifests and short integration guides. **No third-party source code, binaries, or trademarked logos are re-hosted or redistributed.**
- **Unofficial Community Adapters:** Unless explicitly flagged `"official_vendor": true`, every connector is an independent community adapter linking directly to the upstream project and its original license.
- **Maintainer Control (Opt-In / Opt-Out):** Are you the maintainer of a listed open-source tool or API? Open an Issue or Pull Request anytime to claim, update, or remove your listing — we handle maintainer requests promptly.

---

## How to Use in Archon OS

1. Open **Plugins / Extensions** in Archon OS (`v0.7.1+`).
2. Click **+ Neu / Import → ARCHON-NEXUS Katalog**.
3. Browse by category, review the safety profile and SHA-256 fingerprint, and click **Approve & Installieren**.
4. Configure any required API keys safely in `.env` (`0600`) and run **Dry-Run Test**.

---

## Submit Your Own Project (2 Minutes)

See [CONTRIBUTING.md](CONTRIBUTING.md) for the `arcx.json` schema and automated CI validation rules.
