"""M116 — Signiertes Plugin-/Skill-/MCP-Lockfile (``archon-tools.lock``).

Berechnet deterministische SHA-256-Hashes fuer alle:
  - ``plugins/*/plugin.json``
  - ``.agents/skills/*/SKILL.md``
  - ``.mcp.json``

Optional mit HMAC-SHA256-Signatur ueber die kanonische Manifest-Payload.
Fail-closed Verifikation vor dem Laden von Tools/Plugins.
Stdlib-only, keine ``archon.*``-Importe.
"""

from __future__ import annotations

import argparse
import hashlib
import hmac
import json
import os
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional

DEFAULT_LOCKFILE_NAME = "archon-tools.lock"
LOCKFILE_SCHEMA_VERSION = 1


def _sha256_file(path: Path) -> str:
    """Deterministischer SHA-256 ueber LF-normalisierte Bytes (identisch auf Windows & Linux)."""
    raw = path.read_bytes().replace(b"\r\n", b"\n")
    return hashlib.sha256(raw).hexdigest()


def _canonical_payload_bytes(entries: Dict[str, str], schema_version: int = LOCKFILE_SCHEMA_VERSION) -> bytes:
    payload = {"schema_version": schema_version, "entries": dict(sorted(entries.items()))}
    return json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def _sign_entries(entries: Dict[str, str], secret: str, schema_version: int = LOCKFILE_SCHEMA_VERSION) -> str:
    return hmac.new(
        secret.encode("utf-8"),
        _canonical_payload_bytes(entries, schema_version=schema_version),
        hashlib.sha256,
    ).hexdigest()


def collect_tool_artifacts(root_dir: str | Path) -> Dict[str, str]:
    """Sammelt alle zu pinnenden Plugin-/Skill-/MCP-Artefakte relativ zum Repo-Root."""
    root = Path(root_dir).resolve()
    entries: Dict[str, str] = {}

    mcp_json = root / ".mcp.json"
    if mcp_json.is_file():
        entries[".mcp.json"] = _sha256_file(mcp_json)

    for p in sorted(root.glob("plugins/*/plugin.json")):
        if p.is_file():
            rel = p.relative_to(root).as_posix()
            entries[rel] = _sha256_file(p)

    for p in sorted(root.glob(".agents/skills/*/SKILL.md")):
        if p.is_file():
            rel = p.relative_to(root).as_posix()
            entries[rel] = _sha256_file(p)

    return entries


def generate_lockfile(
    root_dir: str | Path,
    *,
    output_path: Optional[str | Path] = None,
    secret: Optional[str] = None,
) -> Dict[str, Any]:
    """Erzeugt (und schreibt optional) ``archon-tools.lock``."""
    root = Path(root_dir).resolve()
    entries = collect_tool_artifacts(root)
    doc: Dict[str, Any] = {
        "schema_version": LOCKFILE_SCHEMA_VERSION,
        "entry_count": len(entries),
        "entries": entries,
    }
    signing_secret = secret if secret is not None else os.environ.get("ARCHON_TOOL_LOCK_SECRET", "")
    if signing_secret:
        doc["signature_alg"] = "hmac-sha256"
        doc["signature"] = _sign_entries(entries, signing_secret, schema_version=LOCKFILE_SCHEMA_VERSION)

    if output_path is not None:
        out = Path(output_path)
        tmp = out.with_suffix(out.suffix + ".tmp")
        tmp.write_text(json.dumps(doc, indent=2, sort_keys=True, ensure_ascii=False) + "\n", encoding="utf-8")
        os.replace(tmp, out)
    return doc


def verify_lockfile(
    lock_path: str | Path,
    root_dir: str | Path,
    *,
    secret: Optional[str] = None,
    require_signature: bool = False,
) -> Dict[str, Any]:
    """Verifiziert das Lockfile fail-closed gegen die Dateien auf Disk."""
    lp = Path(lock_path)
    if not lp.is_file():
        return {
            "ok": False,
            "error_code": "LOCKFILE_MISSING",
            "mismatches": [],
            "missing": [],
            "unexpected": [],
        }

    try:
        doc = json.loads(lp.read_text(encoding="utf-8"))
    except Exception as exc:
        return {
            "ok": False,
            "error_code": "LOCKFILE_INVALID_JSON",
            "error": str(exc),
            "mismatches": [],
            "missing": [],
            "unexpected": [],
        }

    locked_entries = doc.get("entries")
    if not isinstance(locked_entries, dict):
        return {
            "ok": False,
            "error_code": "LOCKFILE_MALFORMED",
            "mismatches": [],
            "missing": [],
            "unexpected": [],
        }

    schema_ver = int(doc.get("schema_version") or LOCKFILE_SCHEMA_VERSION)
    sig = str(doc.get("signature") or "").strip()
    signing_secret = secret if secret is not None else os.environ.get("ARCHON_TOOL_LOCK_SECRET", "")

    if require_signature and not sig:
        return {
            "ok": False,
            "error_code": "LOCKFILE_SIGNATURE_REQUIRED",
            "mismatches": [],
            "missing": [],
            "unexpected": [],
        }
    if sig:
        if not signing_secret:
            return {
                "ok": False,
                "error_code": "LOCKFILE_SECRET_MISSING",
                "mismatches": [],
                "missing": [],
                "unexpected": [],
            }
        expected_sig = _sign_entries(locked_entries, signing_secret, schema_version=schema_ver)
        if not hmac.compare_digest(sig, expected_sig):
            return {
                "ok": False,
                "error_code": "LOCKFILE_SIGNATURE_INVALID",
                "mismatches": [],
                "missing": [],
                "unexpected": [],
            }

    actual_entries = collect_tool_artifacts(root_dir)
    mismatches: List[str] = []
    missing: List[str] = []
    unexpected: List[str] = []

    for rel, expected_hash in locked_entries.items():
        if rel not in actual_entries:
            missing.append(rel)
        elif not hmac.compare_digest(str(expected_hash), str(actual_entries[rel])):
            mismatches.append(rel)

    for rel in actual_entries:
        if rel not in locked_entries:
            unexpected.append(rel)

    ok = not mismatches and not missing and not unexpected
    return {
        "ok": ok,
        "error_code": "" if ok else "LOCKFILE_DRIFT_DETECTED",
        "checked_entries": len(locked_entries),
        "signature_verified": bool(sig),
        "mismatches": mismatches,
        "missing": missing,
        "unexpected": unexpected,
    }


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Archon OS Tool Lockfile (M116)")
    parser.add_argument("--root", default=".", help="Repository root directory")
    parser.add_argument("--lockfile", default=DEFAULT_LOCKFILE_NAME, help="Lockfile path")
    parser.add_argument("--generate", action="store_true", help="Generate/update lockfile")
    parser.add_argument("--verify", action="store_true", help="Verify lockfile against disk")
    parser.add_argument("--require-signature", action="store_true", help="Fail if signature is missing")
    args = parser.parse_args(argv)

    root = Path(args.root).resolve()
    lock_path = Path(args.lockfile)
    if not lock_path.is_absolute():
        lock_path = root / lock_path

    if args.generate:
        doc = generate_lockfile(root, output_path=lock_path)
        print(json.dumps({"status": "generated", "path": str(lock_path), "entry_count": doc["entry_count"]}))
        return 0

    res = verify_lockfile(lock_path, root, require_signature=args.require_signature)
    print(json.dumps(res, indent=2, ensure_ascii=False))
    return 0 if res.get("ok") else 1


if __name__ == "__main__":
    sys.exit(main())
