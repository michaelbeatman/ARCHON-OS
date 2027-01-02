"""Sekundaere Chain-Head-Anker, Trigger-Pruefung und Strict-Flags (d05 F-03).

Ausgelagert aus ``backend/audit_log.py`` (zyklenfreies Leaf-Modul via
``backend.runtime_hooks``). Alle oeffentlichen und internen Symbole werden
in ``backend/audit_log.py`` re-exportiert.
"""

from __future__ import annotations

import json
import logging
import os
import sqlite3
import sys
from typing import Any, Dict, List, Optional

from backend.runtime_hooks import resolve_hook

logger = logging.getLogger("backend.audit_log")

CHAIN_ANCHOR_CATEGORY = "chain_anchor"

SECONDARY_CHAIN_HEADS = {
    "api_key_audit_log": ("api_key_audit_log", "block_hash", "id"),
    "approval_policy_audit_chain": ("approval_policy_audit_chain", "current_hash", "id"),
    "treasury_transactions": ("treasury_transactions", "entry_hash", "rowid"),
    "email_draft_audit_log": ("email_draft_audit_log", "block_hash", "id"),
    "gdpr_audit_log": ("gdpr_audit_log", "hash", "id"),
    "execution_receipts_ledger": ("execution_receipts_ledger", "receipt_hash", "id"),
}

SECONDARY_CHAIN_TRIGGERS = {
    "api_key_audit_log": ("api_key_audit_no_update", "api_key_audit_no_delete"),
    "approval_policy_audit_chain": ("approval_chain_no_hash_update", "approval_chain_no_delete"),
    "treasury_transactions": ("treasury_tx_no_tamper", "treasury_tx_no_delete"),
    "email_draft_audit_log": ("email_draft_audit_no_update", "email_draft_audit_no_delete"),
    "gdpr_audit_log": ("gdpr_audit_no_update", "gdpr_audit_no_delete"),
    "execution_receipts_ledger": (
        "execution_receipts_no_update", "execution_receipts_no_delete",
        "execution_receipt_bypass_no_update", "execution_receipt_bypass_no_delete",
    ),
}


def _audit_mod() -> Any:
    return sys.modules.get("backend.audit_log")


def _audit_db_path() -> str:
    mod = _audit_mod()
    if mod is not None and hasattr(mod, "DB_PATH"):
        return str(mod.DB_PATH)
    return str(resolve_hook("backend.audit_log", "DB_PATH"))


def _workspace_dir() -> str:
    mod = _audit_mod()
    if mod is not None and hasattr(mod, "WORKSPACE_DIR"):
        return str(mod.WORKSPACE_DIR)
    return os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _is_production() -> bool:
    return str(os.environ.get("ENVIRONMENT") or "").strip().lower() in ("production", "prod", "live")


def _anchor_failure_is_fatal() -> bool:
    """07-01: Anchorschreibfehler sind fatal sobald ein externer Anchor konfiguriert ist."""
    anchor = str(os.environ.get("ARCHON_AUDIT_ANCHOR_PATH", "") or "").strip()
    soft = str(os.environ.get("ARCHON_AUDIT_ANCHOR_SOFT_FAIL", "") or "").strip().lower()
    soft_fail = soft in {"1", "true", "yes", "on"} and not _is_production()
    return bool(anchor) and not soft_fail


def _is_audit_strict() -> bool:
    """D05/H: Fail-Closed-Platzhalterpruefung — Default AN, unabhaengig von ENVIRONMENT."""
    raw = str(os.environ.get("ARCHON_AUDIT_STRICT", "1") or "1").strip().lower()
    return raw not in {"0", "false", "no", "off", "none"}


def _allow_insecure_audit_dev() -> bool:
    """D05/H: expliziter, laut geloggter Dev-Opt-out fuer Strukturpruefungen."""
    raw = str(os.environ.get("ARCHON_ALLOW_INSECURE_AUDIT_DEV", "") or "").strip().lower()
    if raw not in {"1", "true", "yes", "on"}:
        return False
    if _is_production():
        logger.error(
            "[Audit] ARCHON_ALLOW_INSECURE_AUDIT_DEV wird in Produktion ignoriert (fail-closed)."
        )
        return False
    logger.warning(
        "[Audit] ARCHON_ALLOW_INSECURE_AUDIT_DEV=1: Trigger-/Anker-Strukturpruefungen "
        "sind deaktiviert — keine Revisionssicherheit in diesem Prozess."
    )
    return True


def _secondary_db_path(chain: str, db_path: Optional[str] = None) -> str:
    """Nebenketten liegen meist in agentic_memory.db — Treasury in treasury.db."""
    if db_path:
        return db_path
    if chain == "treasury_transactions":
        try:
            resolve_db = resolve_hook("backend.db_paths", "resolve_db")
            return str(resolve_db("treasury.db"))
        except Exception:
            return os.path.join(_workspace_dir(), "data", "treasury.db")
    return _audit_db_path()


def get_chain_anchors(
    chain: str, limit: int = 20, *, db_path: Optional[str] = None
) -> List[Dict[str, Any]]:
    """Liefert die letzten gespeicherten Head-Anker (neueste zuerst) aus der Zentralkette."""
    anchors: List[Dict[str, Any]] = []
    conn = sqlite3.connect(_audit_db_path(), timeout=10.0)
    conn.row_factory = sqlite3.Row
    expected_db = os.path.abspath(db_path) if db_path else ""
    try:
        rows = conn.execute(
            "SELECT id, payload_json FROM audit_log WHERE category=? AND action='chain_head_anchor' ORDER BY id DESC LIMIT ?",
            (CHAIN_ANCHOR_CATEGORY, max(1, int(limit) * 40)),
        ).fetchall()
        for r in rows:
            try:
                p = json.loads(r["payload_json"])
            except Exception:
                continue
            if str(p.get("chain", "")) != chain:
                continue
            anchor_db = str(p.get("db_path") or "")
            if expected_db:
                if anchor_db:
                    if os.path.abspath(anchor_db) != expected_db:
                        continue
                elif expected_db != os.path.abspath(_secondary_db_path(chain)):
                    continue
            anchors.append({
                "id": int(r["id"]),
                "head": str(p.get("head", "") or ""),
                "count": int(p.get("count", 0) or 0),
                "db_path": anchor_db,
            })
            if len(anchors) >= int(limit):
                break
    except Exception as exc:
        logger.error("[Audit] Head-Anker fuer %s nicht lesbar (fail-closed): %s", chain, exc)
    finally:
        conn.close()
    return anchors


def get_chain_anchor(chain: str, *, db_path: Optional[str] = None) -> Optional[Dict[str, Any]]:
    mod = _audit_mod()
    getter = getattr(mod, "get_chain_anchors", get_chain_anchors) if mod is not None else get_chain_anchors
    anchors = (
        getter(chain, limit=1)
        if db_path is None
        else getter(chain, limit=1, db_path=db_path)
    )
    return anchors[0] if anchors else None


def record_chain_anchor(
    chain: str, head: str, count: int, *, db_path: Optional[str] = None
) -> Dict[str, Any]:
    """Schreibt einen signierten Head-Anker in die Zentralkette (idempotent bei unveraendertem Head)."""
    mod = _audit_mod()
    get_anchor_fn = getattr(mod, "get_chain_anchor", get_chain_anchor) if mod is not None else get_chain_anchor
    chained_log = getattr(mod, "chained_audit_log", None) if mod is not None else None
    if chained_log is None:
        chained_log = resolve_hook("backend.audit_log", "chained_audit_log")

    existing = get_anchor_fn(chain) if db_path is None else get_anchor_fn(chain, db_path=db_path)
    if existing and existing["head"] == str(head or "") and existing["count"] == int(count):
        return {"chain": chain, "written": False, "head": existing["head"], "count": existing["count"]}
    if existing:
        old_count = int(existing.get("count") or 0)
        old_head = str(existing.get("head") or "")
        new_count = int(count)
        new_head = str(head or "")
        if new_count < old_count or (new_count == old_count and new_head != old_head):
            logger.error(
                "[Audit] Chain-Head-Anker-Verletzung fuer %s: count %s -> %s, head %s -> %s",
                chain, old_count, new_count, old_head[:16], new_head[:16],
            )
            try:
                ev = chained_log.record_event(
                    category=CHAIN_ANCHOR_CATEGORY,
                    action="chain_anchor_violation",
                    agent_id="system",
                    payload={
                        "chain": chain,
                        "expected_count": old_count,
                        "expected_head": old_head,
                        "observed_count": new_count,
                        "observed_head": new_head,
                    },
                )
            except Exception as exc:
                logger.error("[Audit] Signiertes Anker-Verletzungs-Event fehlgeschlagen: %s", exc)
                failure = RuntimeError("audit_write_failed")
                setattr(failure, "audit_status", "error")
                raise failure from exc
            return {
                "chain": chain, "written": False, "violation": True,
                "audit_status": "error", "escalated": True,
                "event_id": ev.get("event_id") if isinstance(ev, dict) else None,
                "head": new_head, "count": new_count,
                "expected_head": old_head, "expected_count": old_count,
            }
    ev = chained_log.record_event(
        category=CHAIN_ANCHOR_CATEGORY,
        action="chain_head_anchor",
        agent_id="system",
        payload={
            "chain": chain,
            "head": str(head or ""),
            "count": int(count),
            "db_path": str(db_path or ""),
        },
    )
    return {
        "chain": chain,
        "written": True,
        "head": str(head or ""),
        "count": int(count),
        "event_id": ev.get("event_id"),
    }


def _secondary_chain_hashes(chain: str, db_path: Optional[str] = None) -> List[str]:
    spec = SECONDARY_CHAIN_HEADS.get(chain)
    if not spec:
        return []
    table, hash_col, order_col = spec
    conn = sqlite3.connect(_secondary_db_path(chain, db_path), timeout=10.0)
    try:
        has_tbl = conn.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (table,)
        ).fetchone()
        if not has_tbl:
            return []
        rows = conn.execute(
            f"SELECT {hash_col} FROM {table} ORDER BY {order_col} ASC"
        ).fetchall()
        return [str(r[0] or "") for r in rows]
    finally:
        conn.close()


def get_secondary_chain_head(chain: str, db_path: Optional[str] = None) -> Dict[str, Any]:
    """Kopf und Laenge direkt abfragen; die ganze Kette liest nur die Verifikation."""
    spec = SECONDARY_CHAIN_HEADS.get(chain)
    if not spec:
        return {"chain": chain, "head": "", "count": 0}
    table, hash_col, order_col = spec
    conn = sqlite3.connect(_secondary_db_path(chain, db_path), timeout=10.0)
    try:
        if not conn.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (table,)
        ).fetchone():
            return {"chain": chain, "head": "", "count": 0}
        # Eine Anweisung, damit Kopf und Anzahl aus demselben Stand kommen.
        row = conn.execute(
            f"SELECT (SELECT COUNT(*) FROM {table}), "
            f"(SELECT {hash_col} FROM {table} ORDER BY {order_col} DESC LIMIT 1)"
        ).fetchone()
        return {"chain": chain, "head": str(row[1] or ""), "count": int(row[0] or 0)}
    finally:
        conn.close()


def anchor_secondary_chains(db_path: Optional[str] = None) -> Dict[str, Any]:
    """Wird aus dem 30-s-Loop aufgerufen: verankert alle sechs Nebenketten-Heads."""
    mod = _audit_mod()
    rec_fn = getattr(mod, "record_chain_anchor", record_chain_anchor) if mod is not None else record_chain_anchor
    head_fn = getattr(mod, "get_secondary_chain_head", get_secondary_chain_head) if mod is not None else get_secondary_chain_head
    result: Dict[str, Any] = {}
    for chain in SECONDARY_CHAIN_HEADS:
        try:
            head_info = head_fn(chain, db_path=db_path)
            anchored = rec_fn(
                chain, head_info["head"], head_info["count"],
                db_path=_secondary_db_path(chain, db_path),
            )
            result[chain] = anchored
            if anchored.get("violation") or str(anchored.get("audit_status") or "") == "error":
                escalate = RuntimeError("chain_anchor_violation")
                setattr(escalate, "audit_status", "error")
                raise escalate
        except RuntimeError as exc:
            logger.error("[Audit] Head-Anker %s fehlgeschlagen: %s", chain, exc)
            result[chain] = {
                "chain": chain, "written": False, "error": type(exc).__name__,
                "audit_status": "error",
            }
            raise
        except Exception as exc:
            logger.error("[Audit] Head-Anker %s fehlgeschlagen: %s", chain, exc)
            result[chain] = {"chain": chain, "written": False, "error": type(exc).__name__}
            raise
    return result


def finalize_secondary_chain_verification(
    chain: str,
    result: Dict[str, Any],
    *,
    db_path: Optional[str] = None,
) -> Dict[str, Any]:
    """Ergänzt ein verify-Result um Head-Anker- und Trigger-Pruefung (fail-closed in Produktion)."""
    if not isinstance(result, dict):
        return result
    if "valid" not in result and "chain_valid" in result:
        result["valid"] = bool(result["chain_valid"])
    mod = _audit_mod()
    hashes_fn = getattr(mod, "_secondary_chain_hashes", _secondary_chain_hashes) if mod is not None else _secondary_chain_hashes
    hashes = hashes_fn(chain, db_path=db_path)
    count = len(hashes)
    head = hashes[-1] if hashes else ""

    anchors_fn = getattr(mod, "get_chain_anchors", get_chain_anchors) if mod is not None else get_chain_anchors
    anchors = anchors_fn(chain, limit=1, db_path=db_path)
    anchor_verified: Optional[bool] = None
    anchor_reason: Optional[str] = None
    if anchors:
        stored = anchors[0]
        stored_count = int(stored["count"])
        stored_head = str(stored["head"])
        if stored_count > count:
            anchor_verified = False
            anchor_reason = (
                f"Head-Anker von {chain} meldet {stored_count} Bloecke, Kette hat aber nur "
                f"{count} — Tail-Loeschung."
            )
        elif stored_count > 0 and hashes[stored_count - 1] != stored_head:
            anchor_verified = False
            anchor_reason = (
                f"Head-Anker von {chain} stimmt nicht mit Block {stored_count} der Kette "
                "ueberein — Rollback oder nachtraegliche Neu-Signatur."
            )
        else:
            anchor_verified = True

    triggers_intact: Optional[bool] = None
    missing: List[str] = []
    try:
        conn = sqlite3.connect(_secondary_db_path(chain, db_path), timeout=10.0)
        try:
            spec = SECONDARY_CHAIN_HEADS.get(chain)
            table_exists = bool(conn.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (spec[0],)
            ).fetchone()) if spec else False
            existing = {
                str(tr[0]) for tr in conn.execute(
                    "SELECT name FROM sqlite_master WHERE type='trigger'"
                ).fetchall()
            }
        finally:
            conn.close()
        if table_exists:
            missing = [t for t in SECONDARY_CHAIN_TRIGGERS.get(chain, ()) if t not in existing]
            triggers_intact = not missing
        else:
            triggers_intact = None
    except Exception as exc:
        logger.error("[Audit] Trigger-Pruefung %s fehlgeschlagen (fail-closed): %s", chain, exc)
        triggers_intact = False
        missing = ["<unlesbar>"]

    result["count"] = count
    result["latest_hash"] = head
    result["anchor_verified"] = anchor_verified
    result["triggers_intact"] = triggers_intact
    result["missing_triggers"] = missing
    if (
        result.get("valid") is not True
        and count == 0
        and anchor_verified is True
        and triggers_intact is not False
        and str(result.get("reason") or "").startswith(
            "Kein verifizierbarer Head-Anker fuer die leere"
        )
    ):
        result["valid"] = True
        result.pop("reason", None)
    if result.get("valid") is True:
        if triggers_intact is False:
            result["valid"] = False
            result["reason"] = f"Append-only-Trigger fehlen bei {chain}: {missing}"
        elif anchor_verified is False:
            result["valid"] = False
            result["reason"] = anchor_reason or f"Head-Anker von {chain} weicht ab."
        is_prod_fn = getattr(mod, "_is_production", _is_production) if mod is not None else _is_production
        allow_dev_fn = getattr(mod, "_allow_insecure_audit_dev", _allow_insecure_audit_dev) if mod is not None else _allow_insecure_audit_dev
        if is_prod_fn() and not allow_dev_fn() and anchor_verified is not True:
            result["valid"] = False
            result["reason"] = f"Kein verifizierbarer Head-Anker fuer {chain} in Produktion."
    if "chain_valid" in result:
        result["chain_valid"] = result["valid"]
    return result
