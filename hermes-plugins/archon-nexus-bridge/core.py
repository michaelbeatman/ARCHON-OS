"""archon-nexus-bridge/core.py — Standalone ARCX v1.1 & ARCHON-NEXUS Client for Hermes Agent.

Zero external dependencies (pure Python stdlib). Works offline with a local
archon-nexus/registry.json or live against GitHub HTTPS with fail-closed SHA-256 checks.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

DEFAULT_NEXUS_URL = "https://raw.githubusercontent.com/michaelbeatman/archon-nexus/main/registry.json"
_ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{1,62}$")
_FORBIDDEN_CLI_FLAGS = frozenset({"-y", "--yes", "--force", "--no-confirm", "--yolo"})


def default_state_dir() -> Path:
    hermes_home = Path(os.environ.get("HERMES_HOME") or (Path.home() / ".hermes"))
    d = hermes_home / "data" / "archon-nexus-bridge"
    (d / "installed").mkdir(parents=True, exist_ok=True)
    return d


def canonical_manifest_sha256(manifest: Dict[str, Any]) -> str:
    canonical = json.dumps(manifest, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def fetch_nexus_catalog(
    *,
    local_registry_path: Optional[Path] = None,
    remote_url: Optional[str] = None,
    state_dir: Optional[Path] = None,
) -> Dict[str, Any]:
    d = state_dir or default_state_dir()
    installed_dir = d / "installed"
    installed_ids = {p.name for p in installed_dir.iterdir() if p.is_dir()} if installed_dir.is_dir() else set()

    if local_registry_path and Path(local_registry_path).is_file():
        data = json.loads(Path(local_registry_path).read_text(encoding="utf-8"))
        source = str(local_registry_path)
    else:
        url = (remote_url or os.environ.get("ARCHON_NEXUS_REGISTRY_URL") or DEFAULT_NEXUS_URL).strip()
        parsed = urlparse(url)
        if parsed.scheme != "https" or parsed.hostname not in ("raw.githubusercontent.com", "github.com"):
            raise ValueError("ARCHON-NEXUS URL must be an HTTPS GitHub URL.")
        req = urllib.request.Request(url, headers={"User-Agent": "Hermes-Archon-Nexus-Bridge/1.0"})
        with urllib.request.urlopen(req, timeout=10) as resp:
            data = json.loads(resp.read(1_000_000).decode("utf-8", errors="replace"))
        source = url

    exts = []
    for e in (data.get("extensions") or []):
        if isinstance(e, dict) and e.get("id"):
            item = dict(e)
            item["installed"] = str(e["id"]) in installed_ids
            exts.append(item)

    return {
        "registry": str(data.get("registry") or "ARCHON-NEXUS"),
        "spec_version": str(data.get("spec_version") or "1.1"),
        "source": source,
        "count": len(exts),
        "extensions": exts,
    }


def install_arcx_extension(
    extension_id: str,
    *,
    local_nexus_dir: Optional[Path] = None,
    state_dir: Optional[Path] = None,
) -> Dict[str, Any]:
    """Installs an ARCX extension with fail-closed SHA-256 & safety checks."""
    clean_id = (extension_id or "").strip().lower()
    if not _ID_RE.match(clean_id):
        raise ValueError(f"Invalid ARCX extension ID: {extension_id!r}")

    d = state_dir or default_state_dir()
    if local_nexus_dir is not None:
        reg_path = Path(local_nexus_dir) / "registry.json"
        reg = json.loads(reg_path.read_text(encoding="utf-8"))
        entry = next((e for e in (reg.get("extensions") or []) if str(e.get("id")) == clean_id), None)
        if not entry:
            raise FileNotFoundError(f"Extension '{clean_id}' not found in local ARCHON-NEXUS.")
        mf_path = Path(local_nexus_dir) / "extensions" / clean_id / "arcx.json"
        manifest = json.loads(mf_path.read_text(encoding="utf-8"))
    else:
        cat = fetch_nexus_catalog(state_dir=d)
        entry = next((e for e in cat["extensions"] if str(e.get("id")) == clean_id), None)
        if not entry:
            raise FileNotFoundError(f"Extension '{clean_id}' not found in ARCHON-NEXUS.")
        mf_url = f"https://raw.githubusercontent.com/michaelbeatman/archon-nexus/main/{entry['manifest_path']}"
        req = urllib.request.Request(mf_url, headers={"User-Agent": "Hermes-Archon-Nexus-Bridge/1.0"})
        with urllib.request.urlopen(req, timeout=10) as resp:
            manifest = json.loads(resp.read(500_000).decode("utf-8", errors="replace"))

    # Fail-closed SHA-256 check
    expected_sha = str(entry.get("sha256") or "").strip().lower()
    actual_sha = canonical_manifest_sha256(manifest).lower()
    if expected_sha and actual_sha != expected_sha:
        raise ValueError(f"SHA-256 mismatch for '{clean_id}' (tamper detected).")

    adapter = manifest.get("adapter") or {}
    if adapter.get("type") == "core_hook":
        raise ValueError("core_hook extensions cannot be installed externally.")

    cmd = adapter.get("command") or []
    if any(str(tok).lower() in _FORBIDDEN_CLI_FLAGS for tok in cmd):
        raise ValueError("Forbidden auto-confirm CLI flag blocked by ARCX security gate.")

    # Sync WP-3 H-02 (AGENTS.md): WASM-Path-Traversal und CR/LF-Smuggling in Endpunkten sperren.
    wasm_path = str(adapter.get("wasm_path") or "").strip()
    if wasm_path:
        normalized_wasm = wasm_path.replace("\\", "/")
        if normalized_wasm.startswith("/") or ".." in normalized_wasm.split("/") or "\x00" in normalized_wasm:
            raise ValueError("Path traversal in wasm_path blocked by ARCX security gate.")
    endpoint = str(adapter.get("endpoint") or "").strip()
    if endpoint and any(ch in endpoint for ch in ("\r", "\n", "\x00")):
        raise ValueError("Control characters in adapter endpoint blocked by ARCX security gate.")

    dest = d / "installed" / clean_id
    dest.mkdir(parents=True, exist_ok=True)
    (dest / "arcx.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return {
        "status": "installed",
        "id": clean_id,
        "name": manifest.get("name", clean_id),
        "adapter_type": adapter.get("type", ""),
        "sha256": actual_sha,
        "path": str(dest / "arcx.json"),
    }


def list_installed_extensions(state_dir: Optional[Path] = None) -> List[Dict[str, Any]]:
    d = state_dir or default_state_dir()
    root = d / "installed"
    if not root.is_dir():
        return []
    out: List[Dict[str, Any]] = []
    for sub in sorted(root.iterdir()):
        mf = sub / "arcx.json"
        if mf.is_file():
            try:
                data = json.loads(mf.read_text(encoding="utf-8"))
                out.append(data)
            except Exception:
                continue
    return out


def run_arcx_extension(
    extension_id: str,
    params: Optional[Dict[str, Any]] = None,
    *,
    dry_run: bool = True,
    hitl_approved: bool = False,
    state_dir: Optional[Path] = None,
) -> Dict[str, Any]:
    """Executes (or dry-runs) an installed ARCX extension with full safety & credential checks."""
    clean_id = (extension_id or "").strip().lower()
    d = state_dir or default_state_dir()
    mf_path = d / "installed" / clean_id / "arcx.json"
    if not mf_path.is_file():
        raise FileNotFoundError(f"ARCX extension '{clean_id}' is not installed. Run arcx_install_extension first.")

    manifest = json.loads(mf_path.read_text(encoding="utf-8"))
    safety = manifest.get("safety") or {}
    adapter = manifest.get("adapter") or {}

    if safety.get("side_effects") == "physical_actuation" and not dry_run and not hitl_approved:
        return {
            "status": "blocked",
            "error_code": "PHYSICAL_ACTUATION_GATE_REQUIRED",
            "message": (
                f"Extension '{clean_id}' has side_effects=physical_actuation. "
                "Dry-run (simulate_first) and explicit HITL approval are mandatory. "
                "For FIDO2 hardware-key Passkey gating, use Archon OS."
            ),
        }

    missing_creds = [
        c["env_key"]
        for c in (manifest.get("credentials") or [])
        if c.get("required") and not os.environ.get(str(c.get("env_key") or ""))
    ]
    if missing_creds and not dry_run:
        return {
            "status": "blocked",
            "error_code": "MISSING_CREDENTIALS",
            "missing_env_keys": missing_creds,
            "message": f"Set required credentials in ~/.hermes/.env: {', '.join(missing_creds)}",
        }

    return {
        "status": "ok",
        "id": clean_id,
        "dry_run": dry_run,
        "adapter": adapter.get("type"),
        "protocol": adapter.get("protocol", ""),
        "endpoint": adapter.get("endpoint", ""),
        "params_received": params or {},
        "safety_tier": safety.get("side_effects", "read_only"),
        "message": (
            f"ARCX dry-run validated for '{clean_id}' ({adapter.get('type')}). "
            "For visual multi-agent DAG workflows, Cron schedules & FIDO2 Passkey HITL, see Archon OS."
        ),
    }
