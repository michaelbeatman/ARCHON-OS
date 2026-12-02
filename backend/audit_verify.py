"""Mixin fuer ``ChainedAuditLog.verify_integrity()`` (GoBD / ISO 27001).

Ausgelagert aus ``backend/audit_log.py`` (reines Leaf-Modul, 0 Import-Zyklen).
"""

from __future__ import annotations

import json
import os
import sqlite3
import sys
from typing import Any, Dict, List, Optional, Tuple

from backend.audit_crypto import (
    HMAC_PREFIX,
    _chain_hash,
    _has_documented_missing_prompt_version,
    _hmac_epochs,
    _is_fabricated_prompt_version,
    _is_placeholder_version,
    _read_snapshot,
    _verify_hash,
)
from backend.audit_verify_anchor import (
    _evaluate_empty_and_anchor_gates,
    _verify_external_anchor,
)

GENESIS_HASH = "0" * 64


def _verify_chain_rows(
    rows: List[sqlite3.Row],
    *,
    key_active: bool,
    hmac_blocks: int,
    legacy_max: int,
    has_event_type_col: bool,
    has_dispatch_cols: bool,
    has_correlation_cols: bool,
) -> Tuple[Optional[Dict[str, Any]], int, List[int], List[str], str]:
    """Prueft alle Kettenglieder, HMAC-Signaturen, Dispatch- und Korrelationsspalten."""
    expected_prev = GENESIS_HASH
    llm_dispatch_count = 0
    unverified_version_blocks: List[int] = []
    chain_hashes: List[str] = []

    for r in rows:
        if r["prev_hash"] != expected_prev:
            return (
                {
                    "valid": False,
                    "hmac_active": key_active,
                    "hmac_blocks": hmac_blocks,
                    "corrupted_id": r["id"],
                    "reason": f"Kettenbruch bei Block #{r['id']}: Vorheriger Hash stimmt nicht mit vorherigem Block überein.",
                    "expected_prev": expected_prev,
                    "actual_prev": r["prev_hash"],
                },
                llm_dispatch_count,
                unverified_version_blocks,
                chain_hashes,
                expected_prev,
            )

        raw_new = (
            f"{r['prev_hash']}|{r['timestamp']}|{r['category']}|{r['action']}|"
            f"{r['agent_id']}|{r['company_id'] if 'company_id' in r.keys() else ''}|{r['payload_json']}"
        )
        raw_legacy = (
            f"{r['prev_hash']}|{r['timestamp']}|{r['category']}|{r['action']}|"
            f"{r['agent_id']}|{r['payload_json']}"
        )
        stored_hash = str(r["current_hash"] or "")
        ok = _verify_hash(raw_new, stored_hash, r["id"])
        if not ok and not stored_hash.startswith(HMAC_PREFIX):
            if int(r["id"]) <= legacy_max:
                ok = _verify_hash(raw_legacy, stored_hash, r["id"])

        if not ok:
            return (
                {
                    "valid": False,
                    "hmac_active": key_active,
                    "hmac_blocks": hmac_blocks,
                    "corrupted_id": r["id"],
                    "reason": f"Manipulationsalarm bei Block #{r['id']}: Inhalt oder Zeitstempel weicht vom signierten Hash ab.",
                    "expected_hash": _chain_hash(raw_new, r["id"], allow_legacy=True),
                    "actual_hash": stored_hash,
                },
                llm_dispatch_count,
                unverified_version_blocks,
                chain_hashes,
                expected_prev,
            )

        if has_event_type_col:
            ev_type_val = str(r["event_type"] or "").strip()
            if ev_type_val and ev_type_val != str(r["action"] or "").strip():
                return (
                    {
                        "valid": False,
                        "hmac_active": key_active,
                        "hmac_blocks": hmac_blocks,
                        "corrupted_id": r["id"],
                        "reason": f"Spaltenmanipulation bei Block #{r['id']}: event_type ('{ev_type_val}') weicht von action ('{r['action']}') ab.",
                    },
                    llm_dispatch_count,
                    unverified_version_blocks,
                    chain_hashes,
                    expected_prev,
                )

        parsed_payload: Optional[Dict[str, Any]] = None
        if r["category"] == "llm_dispatch":
            llm_dispatch_count += 1
            try:
                parsed_payload = json.loads(r["payload_json"])
            except Exception:
                return (
                    {
                        "valid": False,
                        "corrupted_id": r["id"],
                        "reason": f"Ungültiges Payload-JSON in LLM-Dispatch Block #{r['id']}.",
                    },
                    llm_dispatch_count,
                    unverified_version_blocks,
                    chain_hashes,
                    expected_prev,
                )
            for req_key in ("provider", "model", "target_host", "target_endpoint", "egress_zone"):
                if not str(parsed_payload.get(req_key, "")).strip():
                    return (
                        {
                            "valid": False,
                            "corrupted_id": r["id"],
                            "reason": f"Unvollständiger LLM-Dispatch-Nachweis bei Block #{r['id']}: Feld '{req_key}' fehlt.",
                        },
                        llm_dispatch_count,
                        unverified_version_blocks,
                        chain_hashes,
                        expected_prev,
                    )
            dispatch_payload = parsed_payload if isinstance(parsed_payload, dict) else {}
            if _is_fabricated_prompt_version(dispatch_payload.get("prompt_version")):
                return (
                    {
                        "valid": False,
                        "hmac_active": key_active,
                        "hmac_blocks": hmac_blocks,
                        "corrupted_id": r["id"],
                        "reason": (
                            f"Erfundene Prompt-Version (prompt_version) bei Block #{r['id']} "
                            "(R3/F3 05-01) ist kein Nachweis."
                        ),
                    },
                    llm_dispatch_count,
                    unverified_version_blocks,
                    chain_hashes,
                    expected_prev,
                )
            documented_missing = _has_documented_missing_prompt_version(dispatch_payload)
            for req_key in ("prompt_version", "canary_version"):
                req_value = str(dispatch_payload.get(req_key, "") or "").strip()
                placeholder = _is_placeholder_version(req_value)
                if int(r["id"]) > legacy_max and (not req_value or placeholder):
                    if documented_missing and placeholder:
                        continue
                    if placeholder:
                        unverified_version_blocks.append(int(r["id"]))
                    return (
                        {
                            "valid": False,
                            "hmac_active": key_active,
                            "hmac_blocks": hmac_blocks,
                            "corrupted_id": r["id"],
                            "reason": (
                                f"Unvollständiger LLM-Dispatch-Nachweis bei Block #{r['id']}: "
                                f"Pflichtfeld '{req_key}' "
                                f"{f'enthält nur einen Platzhalter ({req_value})' if placeholder else 'fehlt'}."
                            ),
                        },
                        llm_dispatch_count,
                        unverified_version_blocks,
                        chain_hashes,
                        expected_prev,
                    )
            zone_val = str(parsed_payload.get("egress_zone", "") or "").strip()
            if zone_val not in {"LOCAL_ON_PREM", "INTERNAL_GATEWAY", "EXTERNAL_CLOUD"}:
                return (
                    {
                        "valid": False,
                        "corrupted_id": r["id"],
                        "reason": (
                            f"Ungueltige egress_zone bei LLM-Dispatch Block #{r['id']}: "
                            f"'{zone_val}'."
                        ),
                    },
                    llm_dispatch_count,
                    unverified_version_blocks,
                    chain_hashes,
                    expected_prev,
                )
        elif has_dispatch_cols:
            try:
                parsed_payload = json.loads(r["payload_json"])
            except Exception:
                parsed_payload = None

        if has_dispatch_cols and isinstance(parsed_payload, dict):
            dispatch_keys = ("provider", "model", "target_host", "target_endpoint", "egress_zone")
            col_values = {k: str(r[k] or "") for k in dispatch_keys}
            if any(col_values.values()):
                for col_key in dispatch_keys:
                    col_val = col_values[col_key]
                    pay_val = str(parsed_payload.get(col_key, "") or "")
                    if col_val != pay_val:
                        return (
                            {
                                "valid": False,
                                "hmac_active": key_active,
                                "hmac_blocks": hmac_blocks,
                                "corrupted_id": r["id"],
                                "reason": f"Spaltenmanipulation bei Block #{r['id']}: Indexspalte '{col_key}' ('{col_val}') weicht vom signierten Hash-Payload ('{pay_val}') ab.",
                            },
                            llm_dispatch_count,
                            unverified_version_blocks,
                            chain_hashes,
                            expected_prev,
                        )

        if has_correlation_cols:
            if parsed_payload is None:
                try:
                    parsed_payload = json.loads(r["payload_json"])
                except Exception:
                    parsed_payload = None
            if isinstance(parsed_payload, dict):
                for col_key in ("trace_id", "span_id", "session_id", "correlation_id"):
                    col_val = str(r[col_key] or "")
                    pay_val = str(parsed_payload.get(col_key, "") or "")
                    if col_val != pay_val:
                        return (
                            {
                                "valid": False,
                                "hmac_active": key_active,
                                "hmac_blocks": hmac_blocks,
                                "corrupted_id": r["id"],
                                "reason": f"Spaltenmanipulation bei Block #{r['id']}: Korrelationsspalte '{col_key}' ('{col_val}') weicht vom signierten Payload ('{pay_val}') ab.",
                            },
                            llm_dispatch_count,
                            unverified_version_blocks,
                            chain_hashes,
                            expected_prev,
                        )

        chain_hashes.append(str(r["current_hash"] or ""))
        expected_prev = str(r["current_hash"] or "")

    return None, llm_dispatch_count, unverified_version_blocks, chain_hashes, expected_prev


class AuditVerifyMixin:
    """Mixin fuer ``ChainedAuditLog.verify_integrity()``."""

    def verify_integrity(self) -> Dict[str, Any]:
        """Vollständige GoBD / ISO 27001 Revisionsprüfung der Audit-Kette."""
        audit_mod = sys.modules.get("backend.audit_log")
        anchor_lock = getattr(audit_mod, "_ANCHOR_WRITE_LOCK", None)
        central_db_path = str(getattr(audit_mod, "DB_PATH", getattr(self, "db_path", "")))
        get_conn_fn = getattr(self, "_get_conn")
        conn = get_conn_fn()
        with _read_snapshot(getattr(self, "_lock"), conn):
            try:
                cur = conn.cursor()
                cols: Any = getattr(self, "cols", set())
                select_cols = [
                    "id", "timestamp", "category", "action", "agent_id",
                    "company_id", "payload_json", "prev_hash", "current_hash",
                ]
                if "company_id" not in cols:
                    select_cols.remove("company_id")
                has_event_type_col = "event_type" in cols
                if has_event_type_col:
                    select_cols.append("event_type")
                has_dispatch_cols = all(
                    c in cols for c in ("provider", "model", "target_host", "target_endpoint", "egress_zone")
                )
                if has_dispatch_cols:
                    select_cols.extend(["provider", "model", "target_host", "target_endpoint", "egress_zone"])
                has_correlation_cols = all(
                    c in cols for c in ("trace_id", "span_id", "session_id", "correlation_id")
                )
                if has_correlation_cols:
                    select_cols.extend(["trace_id", "span_id", "session_id", "correlation_id"])

                existing_triggers = {
                    str(tr[0])
                    for tr in cur.execute(
                        "SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name='audit_log'"
                    ).fetchall()
                }
                triggers_intact = {"audit_log_no_update", "audit_log_no_delete"}.issubset(existing_triggers)

                cur.execute(f"SELECT {', '.join(select_cols)} FROM audit_log ORDER BY id ASC")
                rows = cur.fetchall()

                key_active = bool(_hmac_epochs())
                hmac_blocks = sum(1 for r in rows if str(r["current_hash"] or "").startswith(HMAC_PREFIX))
                try:
                    legacy_max = int(os.environ.get("ARCHON_AUDIT_LEGACY_MAX_BLOCK", "0") or 0)
                except ValueError:
                    legacy_max = 0

                if key_active:
                    plain_ids = [
                        int(r["id"]) for r in rows
                        if not str(r["current_hash"] or "").startswith(HMAC_PREFIX) and int(r["id"]) > legacy_max
                    ]
                    if plain_ids:
                        return {
                            "valid": False,
                            "hmac_active": True,
                            "hmac_blocks": hmac_blocks,
                            "plain_sha_blocks": len(rows) - hmac_blocks,
                            "corrupted_id": plain_ids[0],
                            "reason": (
                                "HMAC-Key ist aktiv, aber Block(e) ohne HMAC-Signatur "
                                "vorhanden — moeglicher Downgrade auf nacktes SHA-256."
                            ),
                        }

                if hmac_blocks and not key_active:
                    return {
                        "valid": False,
                        "hmac_active": False,
                        "hmac_blocks": hmac_blocks,
                        "reason": (
                            "HMAC-signierte Audit-Bloecke vorhanden, aber ARCHON_AUDIT_HMAC_KEY "
                            "fehlt — Kette nicht verifizierbar (fail-closed)."
                        ),
                    }

                err, llm_dispatch_count, unverified_version_blocks, chain_hashes, expected_prev = _verify_chain_rows(
                    rows,
                    key_active=key_active,
                    hmac_blocks=hmac_blocks,
                    legacy_max=legacy_max,
                    has_event_type_col=has_event_type_col,
                    has_dispatch_cols=has_dispatch_cols,
                    has_correlation_cols=has_correlation_cols,
                )
                if err is not None:
                    return err

                anchor_path = os.environ.get("ARCHON_AUDIT_ANCHOR_PATH", "").strip()
                anchor_ok, *_ = _verify_external_anchor(
                    anchor_path=anchor_path,
                    anchor_lock=anchor_lock,
                    get_conn_fn=get_conn_fn,
                    rows=rows,
                    chain_hashes=chain_hashes,
                    key_active=key_active,
                )
                gate_err = _evaluate_empty_and_anchor_gates(
                    rows=rows,
                    anchor_ok=anchor_ok,
                    triggers_intact=triggers_intact,
                    key_active=key_active,
                    anchor_path=anchor_path,
                    db_path=str(getattr(self, "db_path", "")),
                    central_db_path=central_db_path,
                )
                if gate_err is not None:
                    return gate_err

                return {
                    "valid": True,
                    "triggers_intact": triggers_intact,
                    "anchor_verified": anchor_ok,
                    "hmac_active": key_active,
                    "hmac_blocks": hmac_blocks,
                    "total_records": len(rows),
                    "llm_dispatch_records": llm_dispatch_count,
                    "unverified_version_blocks": sorted(set(unverified_version_blocks)),
                    "genesis_hash": GENESIS_HASH,
                    "latest_hash": expected_prev,
                    "message": f"Kryptografische GoBD/ISO Audit-Kette vollständig intakt ({len(rows)} Blöcke verifiziert, davon {llm_dispatch_count} LLM-Dispatches).",
                }
            finally:
                conn.close()
