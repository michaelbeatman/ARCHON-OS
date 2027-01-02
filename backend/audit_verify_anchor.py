"""Externe Anker- & Struktur-Gate-Pruefung fuer ``ChainedAuditLog.verify_integrity``.

Ausgelagert aus ``backend/audit_log.py`` (reines Leaf-Modul, 0 Import-Zyklen).
"""

from __future__ import annotations

import hashlib
import hmac
import logging
import os
import sqlite3
from typing import Any, Callable, Dict, List, Optional, Tuple

from backend.audit_anchors import _allow_insecure_audit_dev, _is_production
from backend.audit_crypto import _anchor_key_for_epoch
from backend.runtime_hooks import resolve_hook

logger = logging.getLogger("backend.audit_log")


def _resolve_anchor_snapshot(
    *,
    rows: Optional[List[sqlite3.Row]],
    id_to_hash: Optional[Dict[int, str]],
    max_id: Optional[int],
    live_head_hash: Optional[str],
    has_rows: Optional[bool],
) -> Tuple[Dict[int, str], int, str, bool]:
    """Loest die kompakten Streaming-Summen bzw. die Legacy-rows-Liste auf."""
    resolved_hashes = (
        id_to_hash
        if id_to_hash is not None
        else {int(r["id"]): str(r["current_hash"] or "") for r in (rows or [])}
    )
    resolved_max_id = max_id if max_id is not None else (int(rows[-1]["id"]) if rows else 0)
    resolved_head = (
        live_head_hash
        if live_head_hash is not None
        else (str(rows[-1]["current_hash"] or "") if rows else "")
    )
    resolved_has_rows = bool(rows) if has_rows is None else has_rows
    return resolved_hashes, resolved_max_id, resolved_head, resolved_has_rows


def _verify_external_anchor(
    *,
    anchor_path: str,
    anchor_lock: Any,
    get_conn_fn: Callable[[], sqlite3.Connection],
    chain_hashes: List[str],
    key_active: bool,
    rows: Optional[List[sqlite3.Row]] = None,
    id_to_hash: Optional[Dict[int, str]] = None,
    max_id: Optional[int] = None,
    live_head_hash: Optional[str] = None,
    has_rows: Optional[bool] = None,
) -> Tuple[Optional[bool], int, int, int, str, str]:
    """Prueft externe Ankerzeilen (v1/v2/v3) gegen DB-Snapshot und Live-Head.

    WB-1: Der Aufrufer darf statt der vollstaendigen ``rows``-Liste die
    kompakten Streaming-Summen (``id_to_hash``, ``max_id``, ``live_head_hash``,
    ``has_rows``) uebergeben, damit verify_integrity ohne Voll-Materialisierung
    der Audit-Kette auskommt.
    """
    anchor_ok: Optional[bool] = None
    prev_anchor_id = -1
    prev_legacy_idx = -1
    id_to_hash, max_id, live_head_hash, has_rows = _resolve_anchor_snapshot(
        rows=rows,
        id_to_hash=id_to_hash,
        max_id=max_id,
        live_head_hash=live_head_hash,
        has_rows=has_rows,
    )
    known_anchor_keys = resolve_hook("backend.audit_log", "_anchor_known_keys")()
    effective_max_id = max_id
    anchor_id_to_hash = dict(id_to_hash)
    last_anchor_hash = ""

    if not anchor_path or not os.path.isfile(anchor_path):
        return anchor_ok, prev_anchor_id, prev_legacy_idx, effective_max_id, live_head_hash, last_anchor_hash

    lines: List[str] = []
    with anchor_lock:
        try:
            live_conn = get_conn_fn()
            try:
                live_head = live_conn.execute(
                    "SELECT id, current_hash FROM audit_log ORDER BY id DESC LIMIT 1"
                ).fetchone()
                if live_head:
                    effective_max_id = int(live_head["id"])
                    live_head_hash = str(live_head["current_hash"] or "")
                    if effective_max_id > max_id:
                        for extra_row in live_conn.execute(
                            "SELECT id, current_hash FROM audit_log WHERE id > ? ORDER BY id ASC",
                            (max_id,),
                        ):
                            anchor_id_to_hash[int(extra_row["id"])] = str(
                                extra_row["current_hash"] or ""
                            )
            finally:
                live_conn.close()
            with open(anchor_path, "r", encoding="utf-8") as fh:
                lines = [ln for ln in fh.read().splitlines() if ln.strip()]
            if lines:
                anchor_ok = True
                for ln in lines:
                    parts = ln.split("\t")
                    if len(parts) >= 4:
                        ts_val, bid_str = parts[0], parts[1]
                        a_hash, a_sig = parts[2].strip(), parts[3].strip()
                        try:
                            bid = int(bid_str)
                        except ValueError:
                            anchor_ok = False
                            break
                        if len(parts) >= 5:
                            try:
                                epoch_from = int(parts[4].strip())
                            except ValueError:
                                anchor_ok = False
                                break
                            epoch_key = _anchor_key_for_epoch(epoch_from)
                            candidate_keys = [epoch_key] if epoch_key else known_anchor_keys
                        else:
                            candidate_keys = known_anchor_keys
                        if candidate_keys:
                            msg = f"{ts_val}|{bid}|{a_hash}".encode("utf-8")
                            signature_ok = bool(a_sig) and any(
                                hmac.compare_digest(
                                    hmac.new(k, msg, hashlib.sha256).hexdigest(), a_sig
                                )
                                for k in candidate_keys
                            )
                            if not signature_ok:
                                anchor_ok = False
                                break
                        elif not _allow_insecure_audit_dev():
                            anchor_ok = False
                            break
                        if bid <= prev_anchor_id or bid > effective_max_id:
                            anchor_ok = False
                            break
                        if anchor_id_to_hash.get(bid) != a_hash:
                            anchor_ok = False
                            break
                        prev_anchor_id = bid
                        last_anchor_hash = a_hash
                    else:
                        if key_active and not _allow_insecure_audit_dev():
                            anchor_ok = False
                            break
                        a_hash = parts[-1].strip()
                        if a_hash not in chain_hashes:
                            anchor_ok = False
                            break
                        idx = chain_hashes.index(a_hash)
                        if idx < prev_legacy_idx:
                            anchor_ok = False
                            break
                        prev_legacy_idx = idx
                        last_anchor_hash = a_hash
        except Exception as exc:
            logger.error("Audit-Log: Anker nicht lesbar: %s", exc)
            anchor_ok = False
        if not lines:
            anchor_ok = False

    anchor_head_mismatch = False
    if anchor_ok is True and has_rows:
        if prev_anchor_id >= 0:
            if prev_anchor_id != effective_max_id and not (
                effective_max_id > max_id and prev_anchor_id == max_id
            ):
                anchor_head_mismatch = True
        elif prev_legacy_idx >= 0:
            if effective_max_id > max_id:
                if last_anchor_hash != live_head_hash:
                    anchor_head_mismatch = True
            elif prev_legacy_idx != len(chain_hashes) - 1:
                anchor_head_mismatch = True
    if anchor_head_mismatch:
        anchor_ok = False

    return anchor_ok, prev_anchor_id, prev_legacy_idx, effective_max_id, live_head_hash, last_anchor_hash


def _evaluate_empty_and_anchor_gates(
    *,
    anchor_ok: Optional[bool],
    triggers_intact: bool,
    key_active: bool,
    anchor_path: str,
    db_path: str,
    central_db_path: str,
    rows: Optional[List[sqlite3.Row]] = None,
    row_count: Optional[int] = None,
) -> Optional[Dict[str, Any]]:
    """Wertet Anker-, Trigger- und Leer-Ketten-Gates fail-closed aus."""
    has_rows = (row_count > 0) if row_count is not None else bool(rows)
    if anchor_ok is False:
        return {
            "valid": False,
            "triggers_intact": triggers_intact,
            "corrupted_id": "audit_anchor",
            "reason": (
                "Externer Audit-Anker ungueltig oder weicht vom Ketten-Head ab "
                "(Tail-Loeschung, Rollback oder Signaturbruch)."
            ),
        }
    if not triggers_intact and not _allow_insecure_audit_dev():
        return {
            "valid": False,
            "triggers_intact": False,
            "corrupted_id": "audit_triggers",
            "reason": "Append-only SQLite-Trigger auf audit_log fehlen (moegliche Manipulation).",
        }
    if not has_rows:
        empty_result: Dict[str, Any] = {
            "valid": False,
            "triggers_intact": triggers_intact,
            "anchor_verified": anchor_ok,
            "hmac_active": key_active,
            "total_records": 0,
            "llm_dispatch_records": 0,
            "corrupted_id": "audit_log_empty",
            "reason": "empty_audit_log_without_anchor",
            "message": "Leere Audit-Kette ist nicht verifizierbar (Fail-Closed).",
        }
        if (
            _is_production()
            or bool(anchor_path)
            or os.path.abspath(db_path) == os.path.abspath(central_db_path)
        ):
            return empty_result
        empty_result.update({
            "valid": True,
            "reason": "",
            "message": "Audit-Log ist leer. Keine Transaktionen vorhanden.",
        })
        return empty_result
    if _is_production() and not anchor_path and not _allow_insecure_audit_dev():
        return {
            "valid": False,
            "triggers_intact": triggers_intact,
            "corrupted_id": "audit_anchor",
            "reason": "Kein externer Audit-Anker konfiguriert — Produktion fail-closed.",
        }
    if (
        anchor_ok is not True
        and not _allow_insecure_audit_dev()
        and (
            os.path.abspath(db_path) == os.path.abspath(central_db_path)
            or (_is_production() and bool(anchor_path))
        )
    ):
        return {
            "valid": False,
            "triggers_intact": triggers_intact,
            "corrupted_id": "audit_anchor",
            "reason": "Kein verifizierbarer externer Audit-Anker — Revisionssicherheit nicht nachweisbar.",
        }
    return None
