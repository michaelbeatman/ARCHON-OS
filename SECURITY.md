# Security Policy

## Architecture & Zero-Trust Design

Archon OS is built for **sovereign, self-hosted operation**:

- **Zero-Trust Docker Socket Proxy:** Containers never require a raw `/var/run/docker.sock` mount in production; container status and lifecycle actions flow strictly through an isolated `archon-admin_net` allowlist proxy (`tecnativa/docker-socket-proxy`).
- **Docker Worker Network Isolation (No Internet Route):** Ephemeral sandboxes and dedicated workers execute inside `archon-worker-zero-egress_net` / `archon-sandbox_net` configured with `internal: true` (no default gateway, no NAT masquerading, kernel-enforced `ENETUNREACH` for external IPs) or `--network none`, verified fail-closed before every container launch.
- **Non-Root & Read-Only Container Runtime:** The `archon-os` and `archon-worker` containers run as unprivileged UID `1000`, `read_only: true`, `cap_drop: [ALL]`, and `no-new-privileges:true`.
- **Localhost-First Network Binding:** All services bind to `127.0.0.1` by default unless explicitly opted into LAN/VPN exposure via `ARCHON_BIND_IP`.
- **Zero-Egress Gate & Privacy-Router Hard-Block:** Sensitive categories (`finance`, `contracts`, `crm`, `hr`, `gdpr`) route exclusively to verified `LOCAL_ON_PREM` endpoints and enforce a **hard fail-closed block** (`LOCAL_LLM_OFFLINE_HARD_BLOCK`) whenever the local model is offline — preventing silent cloud fallback or indirect egress via `omniroute`. `zero_egress_strict` extends this lock across all categories system-wide.
- **HMAC-SHA256 Cryptographic LLM-Dispatch Audit Chain (Env-Key):** Every executed and blocked LLM call is atomically recorded in `backend/audit_log.py` (`category="llm_dispatch"`) with sanitized `target_endpoint`, `target_host`, `provider`, `model`, and `egress_zone`, protected by HMAC-SHA256 hash chaining with an environment-supplied key and column-to-payload tamper verification.
- **IP-Pinned SSRF Blocking & Redirect Guard (`utils/safe_http.py`, `utils/egress_guard.py`):** Outbound HTTP calls resolve DNS before connecting, block loopback, RFC1918 private, link-local, CGNAT, and cloud metadata IPs (IPv4 and IPv6), pin the validated IP to the socket to stop DNS-rebinding TOCTOU attacks, and refuse unvalidated 3xx redirects.
- **Fail-Closed Auth-Gate, Scoped Tokens & IP Lockout (`archon/middleware/auth_gate.py`, `archon/routers/_rbac.py`, `backend/auth_service.py`):** Write routes reject `read_only` or unscoped legacy service tokens with HTTP `403`, viewer writes are denied fail-closed, and failed logins enforce per-account and bounded per-IP lockout.
- **Bounded Uploads & Pydantic Input Guards (`archon/core/runtime.py`, `archon/routers/_validated_body.py`):** File uploads enforce strict byte caps (8–50 MB) via `read_upload_capped` before reading into memory; JSON write bodies enforce byte, nesting-depth, and node-count caps alongside typed Pydantic schemas.
- **RBAC & Scoped API Keys:** 3-tier Role-Based Access Control (`admin`, `operator`, read-only `viewer`), PBKDF2-HMAC-SHA256 sessions, and token-bucket rate-limited scoped API keys.
- **Read-Only Showcase Isolation (`ARCHON_DEMO_MODE=true`):** Public demo deployments hard-block all mutations, shell/sandbox execution, container actions, and external LLM egress at the ASGI middleware layer.

## Supported Versions

| Version | Supported |
|---|---|
| `v0.6.6+` | Yes |
| `< v0.6.6` | No |

## Reporting a Vulnerability

Please **do not** open public GitHub issues for exploitable security vulnerabilities.
Use [GitHub Private Vulnerability Reporting](https://github.com/michaelbeatman/ARCHON-OS/security/advisories/new) on this repository so we can validate, patch, and credit your finding responsibly.
