"""archon-governance-kernel/core.py — Execution Governance Engine for Hermes Agent.

Zero external dependencies (pure Python stdlib). Implements 4 hard controls:
1. HMAC-SHA256 Signed Tool Warrants (tool + canonical args hash + TTL + single-use replay guard)
2. Session Taint Guard ("Lethal Trifecta" defense against indirect prompt injection)
3. Crash-Safe Idempotent Effect-Ledger (PENDING -> COMMITTED / FAILED, prevents duplicate side effects)
4. Global Emergency Kill-Switch + verifiable Markdown/JSON compliance report export
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import secrets
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

UNTRUSTED_READ_TOOLS = frozenset({
    "web_search",
    "browser",
    "fetch_url",
    "read_email",
    "inbox_fetch",
    "webhook_read",
    "scrape",
})

PRIVILEGED_WRITE_PREFIXES = (
    "pay",
    "transfer",
    "send_email",
    "delete",
    "rm_",
    "terminal",
    "execute_code",
    "shell",
    "ros2",
    "mqtt_publish",
    "erp_",
    "mcp__",
)


def default_state_dir() -> Path:
    hermes_home = Path(os.environ.get("HERMES_HOME") or (Path.home() / ".hermes"))
    d = hermes_home / "data" / "archon-governance-kernel"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _get_hmac_key(state_dir: Path) -> bytes:
    env_key = os.environ.get("ARCHON_GOVERNANCE_HMAC_KEY", "").strip()
    if env_key:
        return env_key.encode("utf-8")
    key_file = state_dir / ".hmac_key"
    if key_file.is_file():
        return key_file.read_text(encoding="utf-8").strip().encode("utf-8")
    new_key = secrets.token_hex(32)
    key_file.write_text(new_key + "\n", encoding="utf-8")
    try:
        os.chmod(key_file, 0o600)
    except OSError:
        pass
    return new_key.encode("utf-8")


def _load_state(state_dir: Path) -> Dict[str, Any]:
    path = state_dir / "state.json"
    default = {
        "kill_switch": False,
        "kill_reason": "",
        "tainted_sessions": {},
        "warrants": {},
        "consumed_warrants": [],
        "effects": {},
    }
    if path.is_file():
        try:
            loaded = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                default.update(loaded)
        except Exception:
            pass
    return default


def _save_state(state_dir: Path, state: Dict[str, Any]) -> None:
    state_dir.mkdir(parents=True, exist_ok=True)
    tmp = state_dir / "state.json.tmp"
    tmp.write_text(json.dumps(state, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(tmp, state_dir / "state.json")


def canonical_args_hash(arguments: Optional[Dict[str, Any]]) -> str:
    canonical = json.dumps(arguments or {}, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def is_privileged_tool(tool_name: str) -> bool:
    low = (tool_name or "").strip().lower()
    return any(low == p or low.startswith(p) for p in PRIVILEGED_WRITE_PREFIXES)


def set_kill_switch(active: bool, reason: str = "", state_dir: Optional[Path] = None) -> Dict[str, Any]:
    d = state_dir or default_state_dir()
    st = _load_state(d)
    st["kill_switch"] = bool(active)
    st["kill_reason"] = (reason or "").strip() if active else ""
    _save_state(d, st)
    return {"kill_switch": st["kill_switch"], "reason": st["kill_reason"]}


def mark_session_tainted(session_id: str, source_tool: str, state_dir: Optional[Path] = None) -> Dict[str, Any]:
    d = state_dir or default_state_dir()
    st = _load_state(d)
    sid = (session_id or "default").strip()
    st["tainted_sessions"][sid] = {
        "source_tool": source_tool,
        "tainted_at": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
    }
    _save_state(d, st)
    return {"session_id": sid, "tainted": True, "source_tool": source_tool}


def clear_session_taint(session_id: str, state_dir: Optional[Path] = None) -> Dict[str, Any]:
    d = state_dir or default_state_dir()
    st = _load_state(d)
    sid = (session_id or "default").strip()
    st["tainted_sessions"].pop(sid, None)
    _save_state(d, st)
    return {"session_id": sid, "tainted": False}


def issue_warrant(
    tool_name: str,
    arguments: Optional[Dict[str, Any]] = None,
    *,
    ttl_sec: int = 300,
    issued_by: str = "human_operator",
    reason: str = "",
    state_dir: Optional[Path] = None,
) -> Dict[str, Any]:
    """Issues a single-use, time-limited, parameter-bound HMAC-SHA256 Tool Warrant."""
    d = state_dir or default_state_dir()
    key = _get_hmac_key(d)
    now = int(time.time())
    expires_at = now + max(10, min(int(ttl_sec), 3600))
    warrant_id = f"wrt_{secrets.token_hex(8)}"
    args_sha = canonical_args_hash(arguments)

    payload = f"{warrant_id}|{tool_name}|{args_sha}|{expires_at}|{issued_by}"
    sig = hmac.new(key, payload.encode("utf-8"), hashlib.sha256).hexdigest()

    warrant = {
        "warrant_id": warrant_id,
        "tool_name": tool_name,
        "args_sha256": args_sha,
        "issued_at": now,
        "expires_at": expires_at,
        "issued_by": issued_by,
        "reason": reason,
        "signature": sig,
    }
    st = _load_state(d)
    st["warrants"][warrant_id] = warrant
    _save_state(d, st)
    return warrant


def verify_and_consume_warrant(
    warrant_id: str,
    tool_name: str,
    arguments: Optional[Dict[str, Any]] = None,
    *,
    state_dir: Optional[Path] = None,
) -> Dict[str, Any]:
    """Fail-closed verification: checks existence, replay, expiry, tool name, args hash & HMAC."""
    d = state_dir or default_state_dir()
    st = _load_state(d)
    if warrant_id in st.get("consumed_warrants", []):
        return {"valid": False, "error": "WARRANT_REPLAY_BLOCKED: Warrant already consumed (single-use)."}
    warrant = st.get("warrants", {}).get(warrant_id)
    if not warrant:
        return {"valid": False, "error": "WARRANT_NOT_FOUND: Unknown warrant ID."}
    if int(time.time()) > int(warrant.get("expires_at", 0)):
        return {"valid": False, "error": "WARRANT_EXPIRED: Warrant TTL exceeded."}
    if warrant.get("tool_name") != tool_name:
        return {"valid": False, "error": f"WARRANT_TOOL_MISMATCH: Bound to '{warrant.get('tool_name')}', not '{tool_name}'."}
    actual_args_sha = canonical_args_hash(arguments)
    if actual_args_sha != warrant.get("args_sha256"):
        return {
            "valid": False,
            "error": "WARRANT_PARAM_TAMPERING: Arguments SHA-256 does not match signed warrant.",
        }

    key = _get_hmac_key(d)
    payload = f"{warrant['warrant_id']}|{warrant['tool_name']}|{warrant['args_sha256']}|{warrant['expires_at']}|{warrant['issued_by']}"
    expected_sig = hmac.new(key, payload.encode("utf-8"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected_sig, str(warrant.get("signature") or "")):
        return {"valid": False, "error": "WARRANT_SIGNATURE_INVALID: HMAC verification failed."}

    # Single-use consumption
    st["consumed_warrants"] = (st.get("consumed_warrants") or [])[-500:] + [warrant_id]
    st["warrants"].pop(warrant_id, None)
    _save_state(d, st)
    return {"valid": True, "warrant_id": warrant_id, "issued_by": warrant["issued_by"]}


def begin_effect(
    idempotency_key: str,
    tool_name: str,
    arguments: Optional[Dict[str, Any]] = None,
    *,
    state_dir: Optional[Path] = None,
) -> Dict[str, Any]:
    """Crash-safe Effect-Ledger reservation: blocks duplicate side effects on retry."""
    d = state_dir or default_state_dir()
    st = _load_state(d)
    key = (idempotency_key or "").strip()
    if not key:
        raise ValueError("idempotency_key must not be empty.")
    existing = st["effects"].get(key)
    if existing and existing.get("status") in ("PENDING", "COMMITTED"):
        return {
            "duplicate": True,
            "allowed": False,
            "existing_status": existing["status"],
            "effect": existing,
            "message": f"EFFECT_DUPLICATE_BLOCKED: Key '{key}' is already {existing['status']}.",
        }
    rec = {
        "idempotency_key": key,
        "tool_name": tool_name,
        "args_sha256": canonical_args_hash(arguments),
        "status": "PENDING",
        "updated_at": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "result_summary": "",
    }
    st["effects"][key] = rec
    _save_state(d, st)
    return {"duplicate": False, "allowed": True, "effect": rec}


def finalize_effect(
    idempotency_key: str,
    status: str,
    result_summary: str = "",
    *,
    state_dir: Optional[Path] = None,
) -> Dict[str, Any]:
    if status not in ("COMMITTED", "FAILED"):
        raise ValueError("Effect status must be COMMITTED or FAILED.")
    d = state_dir or default_state_dir()
    st = _load_state(d)
    rec = st["effects"].get(idempotency_key)
    if not rec:
        raise KeyError(f"Unknown effect key: {idempotency_key}")
    rec["status"] = status
    rec["result_summary"] = (result_summary or "")[:300]
    rec["updated_at"] = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    _save_state(d, st)
    return rec


def evaluate_tool_call(
    tool_name: str,
    arguments: Optional[Dict[str, Any]] = None,
    *,
    session_id: str = "default",
    warrant_id: Optional[str] = None,
    idempotency_key: Optional[str] = None,
    state_dir: Optional[Path] = None,
) -> Dict[str, Any]:
    """Central fail-closed pre_tool_call governance gate."""
    d = state_dir or default_state_dir()
    st = _load_state(d)
    low = (tool_name or "").strip().lower()

    # 1. Global Kill-Switch blocks all privileged tools immediately
    if st.get("kill_switch") and is_privileged_tool(low):
        return {
            "allowed": False,
            "gate": "kill_switch",
            "reason": f"KILL_SWITCH_ACTIVE: {st.get('kill_reason') or 'Emergency stop engaged by operator.'}",
        }

    # 2. Untrusted read tools taint the session automatically
    if low in UNTRUSTED_READ_TOOLS:
        mark_session_tainted(session_id, low, state_dir=d)
        return {
            "allowed": True,
            "gate": "taint_tracker",
            "session_tainted": True,
            "reason": f"Session '{session_id}' marked TAINTED after reading untrusted source '{low}'.",
        }

    # 3. Privileged tools require a signed HMAC warrant (especially when session is TAINTED)
    tainted_info = st.get("tainted_sessions", {}).get(session_id)
    if is_privileged_tool(low):
        if not warrant_id:
            taint_note = f" (Session TAINTED by {tainted_info['source_tool']})" if tainted_info else ""
            return {
                "allowed": False,
                "gate": "warrant_required",
                "session_tainted": bool(tainted_info),
                "reason": (
                    f"WARRANT_REQUIRED{taint_note}: Privileged tool '{tool_name}' requires a "
                    "parameter-bound HMAC-SHA256 Tool Warrant."
                ),
            }
        w_check = verify_and_consume_warrant(warrant_id, tool_name, arguments, state_dir=d)
        if not w_check.get("valid"):
            return {"allowed": False, "gate": "warrant_invalid", "reason": w_check["error"]}

    # 4. Idempotent Effect-Ledger guard
    if idempotency_key:
        eff = begin_effect(idempotency_key, tool_name, arguments, state_dir=d)
        if eff["duplicate"]:
            return {"allowed": False, "gate": "effect_ledger", "reason": eff["message"]}

    return {
        "allowed": True,
        "gate": "passed",
        "session_tainted": bool(tainted_info),
        "reason": "Governance checks passed.",
    }


def get_governance_status(state_dir: Optional[Path] = None) -> Dict[str, Any]:
    d = state_dir or default_state_dir()
    st = _load_state(d)
    effects = list(st.get("effects", {}).values())
    return {
        "kill_switch": bool(st.get("kill_switch")),
        "kill_reason": st.get("kill_reason", ""),
        "tainted_sessions": st.get("tainted_sessions", {}),
        "active_warrants": list(st.get("warrants", {}).values()),
        "consumed_warrants_count": len(st.get("consumed_warrants", [])),
        "effects": effects[-25:],
        "upgrade_note": (
            "Software HMAC warrants active. For Hardware FIDO2/WebAuthn Passkeys (YubiKey/Windows Hello), "
            "4-Eyes Kanban & GoBD PDF export, see Archon OS: https://github.com/michaelbeatman/ARCHON-OS"
        ),
    }


def export_governance_report(state_dir: Optional[Path] = None) -> str:
    """Exports an auditor-friendly Markdown summary of current governance state."""
    st = get_governance_status(state_dir)
    lines = [
        "# Archon Governance Kernel — Compliance & Execution Report",
        f"- **Generated (UTC):** {datetime.now(timezone.utc).replace(microsecond=0).isoformat()}",
        f"- **Emergency Kill-Switch:** {'ACTIVE (' + st['kill_reason'] + ')' if st['kill_switch'] else 'INACTIVE'}",
        f"- **Tainted Sessions:** {len(st['tainted_sessions'])}",
        f"- **Active Warrants:** {len(st['active_warrants'])} (Consumed single-use: {st['consumed_warrants_count']})",
        f"- **Recorded Effects (Effect-Ledger):** {len(st['effects'])}",
        "",
        "## Recent Effect-Ledger Entries",
    ]
    if not st["effects"]:
        lines.append("- *No external side effects recorded yet.*")
    else:
        for e in st["effects"][-15:]:
            lines.append(
                f"- `{e['idempotency_key']}` · **{e['tool_name']}** · `{e['status']}` · args `{e['args_sha256'][:12]}…` · {e['updated_at']}"
            )
    lines.append("")
    lines.append("---")
    lines.append("*Powered by Archon OS Governance Kernel — https://github.com/michaelbeatman/ARCHON-OS*")
    return "\n".join(lines) + "\n"
