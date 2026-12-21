# Contributing to ARCHON-NEXUS (`ARCX v1.1`)

We welcome open-source tools, API connectors, MCP servers, WASM modules, IoT bridges, and robotics adapters!

## Checklist for Pull Requests

1. Create `extensions/<your-slug>/arcx.json` (valid `ARCX v1.1` schema) and `extensions/<your-slug>/README.md`.
2. **Never commit secrets or API keys.** Declare required keys under `credentials` (`env_key`) only.
3. **Never re-host third-party source code, binaries, or trademarked brand logos.** Link to `source.repo_url` or `source.homepage` and state the upstream SPDX license.
4. **No auto-confirm or shell injection flags:** `-y`, `--yes`, `--force`, pipes (`|`), or command chaining (`&&`, `;`) are rejected automatically by CI.
5. **No `core_hook` adapters:** `core_hook` is restricted to built-in Archon OS kernel hooks.
6. Set `safety.side_effects` honestly (`read_only`, `write_reversible`, `write_irreversible`, or `physical_actuation`).
7. Regenerate `registry.json` (including SHA-256 hashes) before opening the PR.
