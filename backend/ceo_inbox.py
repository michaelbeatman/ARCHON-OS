"""Zentraler CEO-Posteingang (Vertrag 28.11.2026, TELEGRAM_ORG_CONTRACT.md §2).

Alle Ausgangsmeldungen anderer Module (Watchdog, Notification-Hub, Kanban,
Permissions, Agent-Router, …) landen hier. Der Posteingang ist ausdrücklich
KEIN Telegram-Kanal: `telegram_bot` ist nur Sprachorgan und sendet ausschließlich,
was `executive_decision_architect` ihm übergibt.

Speicher: ``config/ceo_inbox.json`` — atomar (Temp im selben Verzeichnis,
fsync, os.replace), prozessweiter Lock über die komplette Read-Modify-Write-
Sequenz. Ein fehlgeschlagener Schreibzug gibt keine Quittung zurück.
"""

from __future__ import annotations

import datetime
import hashlib
import hmac
import json
import os
import secrets
import tempfile
import threading
from typing import Any, Dict, List, Optional

_APP_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INBOX_FILE = os.path.join(_APP_ROOT, "config", "ceo_inbox.json")

_LOCK = threading.RLock()
_PRIORITÄTEN = ("P0", "P1", "P2")
_MAX_NACHRICHTEN = 500
_CACHE_KEY: Optional[tuple] = None
_CACHE_DATA: Optional[Dict[str, Any]] = None

__all__ = [
    "INBOX_FILE", "submit_to_ceo", "list_messages", "count_messages",
    "sign_chain_ack", "verify_receipt_signature", "CANONICAL_CEO_CHAIN",
]

# H10: die kanonische Kette ist SSOT. Der Posteingang versendet NIRGENDS
# direkt; er quittiert ausschliesslich einen bereits signierten Kettenerfolg.
CANONICAL_CEO_CHAIN = (
    "default", "telegram_bot", "executive_decision_architect", "teams"
)
_CHAIN_ACK_DOMAIN = b"archon.ceo_inbox.chain_ack.v1"
_RECEIPT_DOMAIN = b"archon.ceo_inbox.receipt.v1"


def _canonical(data: Dict[str, Any]) -> bytes:
    return json.dumps(
        data, sort_keys=True, separators=(",", ":"), ensure_ascii=False
    ).encode("utf-8")


def _sign_domain(domain: bytes, data: Dict[str, Any]) -> str:
    key = str(os.environ.get("ARCHON_AUDIT_HMAC_KEY", "") or "").strip().encode("utf-8")
    if not key:
        key = hashlib.sha256(_RECEIPT_DOMAIN).digest()
    domain_key = hmac.new(key, domain, hashlib.sha256).digest()
    return hmac.new(domain_key, _canonical(data), hashlib.sha256).hexdigest()


def sign_chain_ack(
    execution_id: str, trace_id: str = "", channel: str = "telegram"
) -> Dict[str, Any]:
    """Signierter Zustellnachweis der kanonischen Kette (vom CEO-/Kettenpfad)."""
    payload: Dict[str, Any] = {
        "v": 1,
        "chain": list(CANONICAL_CEO_CHAIN),
        "execution_id": str(execution_id or "").strip(),
        "trace_id": str(trace_id or "").strip(),
        "channel": str(channel or "telegram").strip(),
        "nonce": secrets.token_hex(8),
    }
    if not payload["execution_id"]:
        raise ValueError("Ketten-Quittung ohne execution_id ist kein Zustellnachweis.")
    payload["signature"] = _sign_domain(_CHAIN_ACK_DOMAIN, payload)
    return payload


def _verify_chain_ack(proof: Any, trace_id: str) -> Optional[Dict[str, Any]]:
    if not isinstance(proof, dict) or int(proof.get("v") or 0) != 1:
        return None
    if list(proof.get("chain") or []) != list(CANONICAL_CEO_CHAIN):
        return None
    expected_trace = str(trace_id or "").strip()
    if expected_trace and str(proof.get("trace_id") or "").strip() != expected_trace:
        return None
    if not str(proof.get("execution_id") or "").strip():
        return None
    signature = str(proof.get("signature") or "")
    unsigned = {k: v for k, v in proof.items() if k != "signature"}
    if not hmac.compare_digest(signature, _sign_domain(_CHAIN_ACK_DOMAIN, unsigned)):
        return None
    return unsigned


def _signed_receipt(receipt: Dict[str, Any]) -> Dict[str, Any]:
    unsigned = {k: v for k, v in receipt.items() if k != "receipt_signature"}
    return {**unsigned, "receipt_signature": _sign_domain(_RECEIPT_DOMAIN, unsigned)}


def verify_receipt_signature(receipt: Any) -> bool:
    """Prueft, ob delivery_state/telegram_ack unveraendert quittiert wurden."""
    if not isinstance(receipt, dict):
        return False
    signature = str(receipt.get("receipt_signature") or "")
    unsigned = {k: v for k, v in receipt.items() if k != "receipt_signature"}
    return bool(
        signature
        and hmac.compare_digest(signature, _sign_domain(_RECEIPT_DOMAIN, unsigned))
    )


def _leer() -> Dict[str, Any]:
    return {"messages": []}


def _laden() -> Dict[str, Any]:
    global _CACHE_KEY, _CACHE_DATA
    try:
        path = os.path.abspath(INBOX_FILE)
        if os.path.exists(path):
            st = os.stat(path)
            key = (path, st.st_mtime_ns, st.st_size)
            if _CACHE_KEY == key and _CACHE_DATA is not None:
                return {"messages": list(_CACHE_DATA["messages"])}
            with open(path, "r", encoding="utf-8") as f:
                daten = json.load(f)
            if isinstance(daten, dict) and isinstance(daten.get("messages"), list):
                _CACHE_KEY = key
                _CACHE_DATA = {"messages": list(daten["messages"])}
                return daten
    except Exception as exc:
        # Kein stiller Verlust: eine unlesbare Inbox darf nicht durch eine
        # frische leere Datei überschrieben werden.
        raise RuntimeError(f"CEO-Posteingang nicht lesbar: {exc}") from exc
    return _leer()


def _speichern(daten: Dict[str, Any]) -> None:
    global _CACHE_KEY, _CACHE_DATA
    abs_path = os.path.abspath(INBOX_FILE)
    os.makedirs(os.path.dirname(abs_path) or ".", exist_ok=True)
    fd, tmp = tempfile.mkstemp(
        dir=os.path.dirname(abs_path) or ".",
        prefix=".ceo_inbox_", suffix=".tmp",
    )
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(daten, f, separators=(",", ":"), ensure_ascii=False)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, abs_path)
        try:
            st = os.stat(abs_path)
            _CACHE_KEY = (abs_path, st.st_mtime_ns, st.st_size)
            _CACHE_DATA = {"messages": list(daten.get("messages", []))}
        except OSError:
            _CACHE_KEY = None
            _CACHE_DATA = None
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def submit_to_ceo(
    source: str,
    priority: str,
    payload: Dict[str, Any],
    trace_id: str = "",
) -> Dict[str, Any]:
    """Nimmt eine Meldung für den CEO an und quittiert nur nach Persistenz.

    `priority` ist P0 (Notfall, zuerst an den CEO), P1 oder P2. Es wird
    ausschließlich der CEO-Posteingang geschrieben — kein Direktversand an
    Telegram. Die Priorisierung/Routine gehört dem CEO, nicht dem Sender.
    """
    quelle = str(source or "").strip()
    prio = str(priority or "").strip().upper()
    if not quelle:
        raise ValueError("source darf nicht leer sein")
    if prio not in _PRIORITÄTEN:
        raise ValueError(f"priority muss eine von {', '.join(_PRIORITÄTEN)} sein")
    if not isinstance(payload, dict):
        raise ValueError("payload muss ein Objekt sein")
    trace = str(trace_id or "").strip()

    state = _verify_chain_ack((payload or {}).get("chain_ack_proof"), trace)
    zustellnachweis: Dict[str, Any] = (
        {
            "status": "acknowledged",
            "execution_id": state["execution_id"],
            "trace_id": state["trace_id"],
            "channel": state["channel"],
            "chain_signature": str(
                (payload or {}).get("chain_ack_proof", {}).get("signature") or ""
            ),
        }
        if state
        else {"status": "not_acknowledged"}
    )
    quittung: Dict[str, Any] = {
        "id": f"ceo-{datetime.datetime.now().strftime('%Y%m%d%H%M%S')}-{secrets.token_hex(3)}",
        "source": quelle,
        "priority": prio,
        "payload": payload,
        "trace_id": trace,
        "received_at": datetime.datetime.now().isoformat(),
        "zustaendig": "executive_decision_architect",
        "status": "eingegangen",
        # H10: Zustellung NUR als signierter Kettennachweis, kein Direktsend.
        "canonical_chain": list(CANONICAL_CEO_CHAIN),
        "delivery_state": "forwarded_acknowledged" if state else "queued",
        "telegram_ack": zustellnachweis,
    }
    quittung = _signed_receipt(quittung)
    with _LOCK:
        daten = _laden()
        nachrichten = daten.setdefault("messages", [])
        nachrichten.append(quittung)
        if len(nachrichten) > _MAX_NACHRICHTEN:
            del nachrichten[:-_MAX_NACHRICHTEN]
        _speichern(daten)
    return quittung


def list_messages(limit: int = 100, priority: Optional[str] = None) -> List[Dict[str, Any]]:
    """Neueste zuerst; optional auf eine Priorität filtern."""
    prio = str(priority or "").strip().upper() or None
    with _LOCK:
        nachrichten = list(_laden().get("messages") or [])
    if prio:
        nachrichten = [m for m in nachrichten if str(m.get("priority") or "").upper() == prio]
    return list(reversed(nachrichten))[:max(1, min(int(limit or 100), 500))]


def count_messages() -> Dict[str, int]:
    with _LOCK:
        nachrichten = list(_laden().get("messages") or [])
    zaehler: Dict[str, int] = {p: 0 for p in _PRIORITÄTEN}
    for nachricht in nachrichten:
        prio = str(nachricht.get("priority") or "").upper()
        if prio in zaehler:
            zaehler[prio] += 1
    zaehler["total"] = len(nachrichten)
    return zaehler
