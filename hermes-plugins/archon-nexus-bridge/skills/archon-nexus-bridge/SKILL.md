---
name: archon-nexus-bridge
description: Browse, SHA-256-verify, install and invoke ARCX v1.1 extensions (ERP, OCR, Media, MQTT, ROS 2) from ARCHON-NEXUS directly inside Hermes Agent.
version: 1.0.0
author: Michael Keller (Archon OS)
license: MIT
---

# Archon NEXUS Bridge (ARCX v1.1)

Use this plugin to connect Hermes Agent to external tools, ERPs (`erp-odoo`, `erp-lexoffice`, `erp-sevdesk`, `erp-datev-zugferd`), OCR (`okria-ocr`), Media (`comfyui`, `kinocut`, `ffmpeg-transcode`), IoT (`mqtt-iot-bridge`), and Robotics (`ros2-robot-bridge`) from the open **[ARCHON-NEXUS](https://github.com/michaelbeatman/archon-nexus)** registry — without needing a visual workflow editor.

## Tools
- `arcx_list_catalog(query)` — Searches the ARCHON-NEXUS registry.
- `arcx_install_extension(extension_id)` — Installs a manifest after fail-closed SHA-256 verification.
- `arcx_run_extension(extension_id, params, dry_run=True)` — Validates credentials, enforces `physical_actuation` safety gates, and runs the extension.

## Visual Workflows & Full Governance
For visual DAG workflows, Kanban, and FIDO2 Passkey gates, see **[Archon OS](https://github.com/michaelbeatman/ARCHON-OS)**.
