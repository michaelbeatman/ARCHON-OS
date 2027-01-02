"""Kryptografische Signatur, Epochen-Keys, Endpunkt-Bereinigung & Trace-Kontext-Helfer.

Ausgelagert aus ``backend/audit_log.py`` (reines Leaf-Modul, 0 Import-Zyklen).
Alle oeffentlichen und internen Symbole werden in ``backend/audit_log.py``
re-exportiert.
"""

from __future__ import annotations

import contextlib
import functools
import hashlib
import hmac
import ipaddress
import json
import logging
import os
import sqlite3
import threading
from typing import Any, Callable, Dict, Iterator, List, Optional, Tuple
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

from backend.runtime_hooks import resolve_hook

logger = logging.getLogger("backend.audit_log")

HMAC_PREFIX = "hmac-sha256:"
ANCHOR_INTERVAL_SEC = 300

_PLACEHOLDER_VERSIONS = frozenset({
    "unknown", "none", "null", "n/a", "na", "-", "unspecified",
    "unverified", "no_active_prompt_version", "v1-static", "v1_static",
})
_FABRICATED_PROMPT_VERSIONS = frozenset({"v1-static", "v1_static", "stable"})


@contextlib.contextmanager
def _read_snapshot(lock: threading.RLock, conn: sqlite3.Connection) -> Iterator[None]:
    """In-Process-Lock nur fuer den Transaktionsstart halten (WAL-Snapshot)."""
    with lock:
        conn.execute("BEGIN")
    try:
        yield
    finally:
        try:
            conn.rollback()
        except Exception:
            pass


def _is_fabricated_prompt_version(value: Any) -> bool:
    return str(value or "").strip().lower() in _FABRICATED_PROMPT_VERSIONS


def _is_placeholder_version(value: Any) -> bool:
    text = str(value or "").strip().lower()
    return not text or text in _PLACEHOLDER_VERSIONS


def _is_failed_dispatch_action(value: Any) -> bool:
    """Nur wirklich fehlgeschlagene/blockierte Dispatches dürfen den Sonderfall nutzen."""
    text = str(value or "").strip().lower()
    return text.startswith(("llm_dispatch_blocked", "llm_dispatch_failed"))


def _has_documented_missing_prompt_version(payload: Any) -> bool:
    """Ehrlicher Nachweis für einen Dispatch, der vor der Prompt-Wahl blockiert wurde."""
    if not isinstance(payload, dict):
        return False
    if str(payload.get("prompt_provenance_verified", "")).strip().lower() != "false":
        return False
    info = payload.get("effective_prompt_info")
    if not isinstance(info, dict):
        return False
    return str(info.get("error", "") or "").strip() in {
        "no_active_prompt_version", "no_prompt_version"
    }


def _is_synthetic_egress_endpoint(value: Any) -> bool:
    """Erkennt markerhafte Endpunkte, die keinem realen Ziel entsprechen."""
    text = str(value or "").strip().lower()
    if not text:
        return True
    return (
        text.startswith("egress-firewall://")
        or text in {"unknown", "(outbound-payload)", "no-target", "proof.local"}
        or "no-target" in text
        or "proof.local" in text
    )


def _hmac_epochs() -> List[Tuple[int, bytes]]:
    """Sortierte (from_block, key)-Epochen aus der Umgebung."""
    epochs: List[Tuple[int, bytes]] = []
    raw = os.environ.get("ARCHON_AUDIT_HMAC_EPOCHS", "").strip()
    if raw:
        try:
            data = json.loads(raw)
            if isinstance(data, list):
                for item in data:
                    key = str(item.get("key", "")).strip().encode("utf-8")
                    if key:
                        epochs.append((int(item.get("from_block", 0)), key))
        except Exception as exc:
            logger.error("[Audit] ARCHON_AUDIT_HMAC_EPOCHS ungueltig: %s", exc)
    current = os.environ.get("ARCHON_AUDIT_HMAC_KEY", "").strip().encode("utf-8")
    if current:
        epochs.append((int(os.environ.get("ARCHON_AUDIT_HMAC_EPOCH_FROM", "0") or 0), current))
    by_block: Dict[int, bytes] = {}
    for start, key in epochs:
        if start in by_block and by_block[start] != key:
            logger.error(
                "[Audit] Doppelte HMAC-Epoche fuer from_block=%s erkannt — letzter Key ueberschreibt.",
                start,
            )
        by_block[start] = key
    return sorted(by_block.items(), key=lambda item: item[0])


def _hmac_key() -> bytes:
    """Aktueller (juengster) Key — rueckwaerts kompatibel mit alten Aufrufern."""
    epochs = _hmac_epochs()
    return epochs[-1][1] if epochs else b""


def _anchor_key_epochs() -> List[Tuple[int, bytes]]:
    """(from_block, key)-Epochen des dedizierten Anker-Keys (H-05-1)."""
    epochs: List[Tuple[int, bytes]] = []
    raw = os.environ.get("ARCHON_AUDIT_ANCHOR_EPOCHS", "").strip()
    if raw:
        try:
            data = json.loads(raw)
            if isinstance(data, list):
                for item in data:
                    key = str(item.get("key", "")).strip().encode("utf-8")
                    if key:
                        epochs.append((int(item.get("from_block", 0)), key))
        except Exception as exc:
            logger.error("[Audit] ARCHON_AUDIT_ANCHOR_EPOCHS ungueltig: %s", exc)
    current = os.environ.get("ARCHON_AUDIT_ANCHOR_KEY", "").strip().encode("utf-8")
    if current:
        try:
            start = int(os.environ.get("ARCHON_AUDIT_ANCHOR_EPOCH_FROM", "0") or 0)
        except ValueError:
            start = 0
        epochs.append((start, current))
    by_block: Dict[int, bytes] = {}
    for start, key in epochs:
        if start in by_block and by_block[start] != key:
            logger.error("[Audit] Doppelte Anker-HMAC-Epoche fuer from_block=%s.", start)
        by_block[start] = key
    return sorted(by_block.items(), key=lambda item: item[0])


def _anchor_key() -> bytes:
    """Aktueller Anker-Key: dedizierter Key, sonst Fallback auf Audit-HMAC-Key."""
    epochs = _anchor_key_epochs()
    return epochs[-1][1] if epochs else _hmac_key()


def _anchor_key_for_epoch(epoch_from: int) -> bytes:
    """Key zum Epochen-Marker einer Ankerzeile (dediziert oder Audit-Fallback)."""
    for source in (_anchor_key_epochs(), _hmac_epochs()):
        for start, key in source:
            if start == epoch_from:
                return key
    return b""


def _anchor_known_keys() -> List[bytes]:
    """Alle bekannten Anker-Keys — für Legacy-Ankerzeilen ohne Epochen-Marker."""
    keys: List[bytes] = []
    for _start, key in (_anchor_key_epochs() or _hmac_epochs()):
        if key not in keys:
            keys.append(key)
    return keys


def _anchor_signing_key(block_id: Any) -> Tuple[bytes, int]:
    """(Key, epoch_from) für eine neue Ankerzeile — epochenbewusst (H-05-1)."""
    epochs = _anchor_key_epochs() or _hmac_epochs()
    if not epochs:
        return b"", 0
    try:
        bid: Optional[int] = int(block_id)
    except (TypeError, ValueError):
        bid = None
    usable = [(start, key) for start, key in epochs if bid is None or start <= bid]
    start, key = usable[-1] if usable else epochs[-1]
    return key, start


def _key_for_block(block_id: Any) -> bytes:
    epochs = _hmac_epochs()
    if not epochs:
        return b""
    if block_id is None:
        return epochs[-1][1]
    try:
        block_num = int(block_id)
    except (TypeError, ValueError):
        return epochs[-1][1]
    usable = [key for start, key in epochs if start <= block_num]
    # EPOCH_FROM zaehlt in der Haupt-Kette. Neue und eigene Ketten (Integritaetsprobe,
    # E-Mail-, DSGVO-, API-Key-Protokoll) beginnen bei 1: dort gilt der aelteste Key,
    # sonst scheitert jeder Eintrag mit "Key fehlt", obwohl er gesetzt ist.
    return usable[-1] if usable else epochs[0][1]


def sign_block(raw_str: str, block_id: Any = None, *, allow_legacy: bool = False) -> str:
    """Zentrale Signier-API fuer Haupt- und alle Nebenketten (d05 F-01)."""
    key = _key_for_block(block_id)
    if key:
        digest = hmac.new(key, raw_str.encode("utf-8"), hashlib.sha256).hexdigest()
        return f"{HMAC_PREFIX}{digest}"
    if not allow_legacy:
        raise RuntimeError(
            "[Audit] ARCHON_AUDIT_HMAC_KEY fehlt: neue Audit-Bloecke duerfen "
            "nicht mit nacktem SHA-256 geschrieben werden (HMAC-Pflicht, kein Abschalter)."
        )
    return hashlib.sha256(raw_str.encode("utf-8")).hexdigest()


def _chain_hash(raw_str: str, block_id: Any = None, *, allow_legacy: bool = False) -> str:
    return sign_block(raw_str, block_id=block_id, allow_legacy=allow_legacy)


def _verify_hash(raw_str: str, stored: str, block_id: Any = None) -> bool:
    stored = str(stored or "")
    if stored.startswith(HMAC_PREFIX):
        key = _key_for_block(block_id)
        if not key:
            return False
        expected = HMAC_PREFIX + hmac.new(key, raw_str.encode("utf-8"), hashlib.sha256).hexdigest()
        return hmac.compare_digest(expected, stored)
    return hmac.compare_digest(hashlib.sha256(raw_str.encode("utf-8")).hexdigest(), stored)


_SENSITIVE_QUERY_KEYS = frozenset({
    "key", "api_key", "apikey", "token", "access_token", "secret", "password", "auth",
})
_SENSITIVE_QUERY_SUBSTRINGS = (
    "token", "secret", "key", "sig", "auth", "password", "code", "session",
)
_SENSITIVE_QUERY_ALLOWLIST = frozenset({
    "design", "designer", "signal", "signals", "keyword", "keywords",
    "keyboard", "author", "authors", "codec", "encode", "decode",
})


def _is_sensitive_query_key(key: str) -> bool:
    kl = (key or "").strip().lower()
    if not kl:
        return False
    if kl in _SENSITIVE_QUERY_ALLOWLIST:
        return False
    if kl in _SENSITIVE_QUERY_KEYS:
        return True
    return any(token in kl for token in _SENSITIVE_QUERY_SUBSTRINGS)


_LOCAL_ON_PREM_HOSTS = frozenset({
    "localhost", "127.0.0.1", "::1", "host.docker.internal",
    "ollama", "ollama-embed", "vllm", "lmstudio", "local-llm",
})

_INTERNAL_GATEWAY_HOSTS = frozenset({
    "omniroute", "hermes", "hermes-agent", "hermes-dashboard",
    "odysseus", "openclaw", "openclaw-docker",
})


def sanitize_llm_endpoint(endpoint: str) -> Tuple[str, str, str]:
    """Bereinigt LLM-Ziel-Endpunkt und liefert `(clean_endpoint, target_host, egress_zone)`."""
    raw = (endpoint or "").strip()
    if not raw:
        return "unknown://unspecified", "unspecified", "UNKNOWN"

    to_parse = raw if "://" in raw else f"http://{raw}"
    parsed = urlparse(to_parse)
    scheme = (parsed.scheme or "http").lower()
    hostname = (parsed.hostname or "").lower().rstrip(".")
    if not hostname:
        return raw, "unspecified", "UNKNOWN"

    try:
        port = parsed.port
    except ValueError:
        port = None

    netloc_host = f"[{hostname}]" if (":" in hostname and not hostname.startswith("[")) else hostname
    default_port = (scheme == "http" and port == 80) or (scheme == "https" and port == 443)
    if port and not default_port:
        target_host = f"{hostname}:{port}"
        clean_netloc = f"{netloc_host}:{port}"
    else:
        target_host = hostname
        clean_netloc = netloc_host

    clean_query = ""
    if parsed.query:
        filtered_pairs = [
            (k, "REDACTED" if _is_sensitive_query_key(k) else v)
            for k, v in parse_qsl(parsed.query, keep_blank_values=True)
        ]
        clean_query = urlencode(filtered_pairs)

    clean_endpoint = urlunparse((scheme, clean_netloc, parsed.path or "/", "", clean_query, ""))

    if hostname in _INTERNAL_GATEWAY_HOSTS:
        zone = "INTERNAL_GATEWAY"
    elif hostname in _LOCAL_ON_PREM_HOSTS:
        zone = "LOCAL_ON_PREM"
    else:
        zone = "EXTERNAL_CLOUD"
        try:
            ip_obj = ipaddress.ip_address(hostname)
            if not ip_obj.is_link_local and (ip_obj.is_loopback or ip_obj.is_private):
                zone = "LOCAL_ON_PREM"
        except ValueError:
            extra_local = {
                h.strip().lower()
                for h in (os.environ.get("ARCHON_LOCAL_LLM_HOSTS", "")).split(",")
                if h.strip()
            }
            if hostname in extra_local or hostname == "localhost.localdomain":
                zone = "LOCAL_ON_PREM"

    return clean_endpoint, target_host, zone


_TRACE_CONTEXT_KEYS = (
    "receipt", "event", "context", "trace_context", "trace",
    "extra", "meta", "metadata",
)


def _trace_id_from_event_context(payload: Any, _depth: int = 0) -> str:
    """Trace-ID aus einem uebergebenen Receipt/Event ziehen — nie neu erfinden."""
    if not isinstance(payload, dict) or _depth > 2:
        return ""
    direct = str(payload.get("trace_id") or "").strip()
    if direct:
        return direct
    tp = str(payload.get("traceparent") or "").strip()
    if tp:
        try:
            parse_tp = resolve_hook("backend.trace_context", "parse_traceparent")
            parsed = parse_tp(tp)
            if parsed:
                return str(parsed[0])
        except Exception:
            pass
    for key in _TRACE_CONTEXT_KEYS:
        nested = payload.get(key)
        if isinstance(nested, dict):
            found = _trace_id_from_event_context(nested, _depth + 1)
            if found:
                return found
    return ""


def _span_id_from_event_context(
    payload: Any, expected_trace_id: str = "", _depth: int = 0
) -> str:
    """D16/M3: Span-ID aus Receipt-/Event-Kontext — nie neu erfinden."""
    if not isinstance(payload, dict) or _depth > 2:
        return ""
    direct = str(payload.get("span_id") or "").strip()
    if direct:
        return direct
    tp = str(payload.get("traceparent") or "").strip()
    if tp:
        try:
            parse_tp = resolve_hook("backend.trace_context", "parse_traceparent")
            parsed = parse_tp(tp)
            if parsed and (not expected_trace_id or parsed[0] == expected_trace_id):
                return str(parsed[1])
        except Exception:
            pass
    for key in _TRACE_CONTEXT_KEYS:
        nested = payload.get(key)
        if isinstance(nested, dict):
            found = _span_id_from_event_context(nested, expected_trace_id, _depth + 1)
            if found:
                return found
    return ""


def _forced_audit_sampling_1_0(fn: Callable[..., Any]) -> Callable[..., Any]:
    """F5e/D16: Audit-Chokepoint mit harter Sampling-Regel 1.0."""
    @functools.wraps(fn)
    def _wrapped(*args: Any, **kwargs: Any) -> Any:
        forced_ctx = resolve_hook("backend.trace_context", "forced_audit_sampling")
        with forced_ctx():
            return fn(*args, **kwargs)
    return _wrapped
