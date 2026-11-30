"""P4-A / crypto: HMAC-Signatur und strikte Payload-Validierung der Delegations-Übergabekante.

Aus archon/core/delegation.py extrahiert; Verhalten unverändert.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
from typing import Any, Dict, Tuple


def _core():
    """Fassade zur Laufzeit: Re-Exporte und Monkeypatch-Ziele bleiben wirksam."""
    import importlib
    import sys
    mod = sys.modules.get("archon.core.delegation")
    if mod is None:
        mod = importlib.import_module("archon.core.delegation")
    return mod


def _delegation_is_production() -> bool:
    return str(os.environ.get("ENVIRONMENT", "") or "").strip().lower() in {
        "production", "prod", "live"
    }


def _delegation_hmac_key() -> bytes:
    """HMAC-Key ausschließlich aus ENV, nie aus dem Payload (Zero-Trust).

    R3/F3 05-07: der zentrale Audit-Key ist KEIN Delegations-Key. Ein
    Legacy-Fallback ist nur außerhalb der Produktion mit explizitem Opt-in
    erlaubt; in Produktion fehlt der Key => hart verweigert.
    """
    env_name = str(_core()._DELEGATION_HMAC_ENV or "ARCHON_DELEGATION_HMAC_KEY")
    key = os.environ.get(env_name, "").strip().encode("utf-8")
    if key:
        return key
    if _delegation_is_production():
        raise RuntimeError(
            f"[Delegation] {env_name} fehlt in Produktion — kein Fallback auf "
            "ARCHON_AUDIT_HMAC_KEY (getrennte Key-Namespaces)."
        )
    legacy_allowed = str(
        os.environ.get("ARCHON_ALLOW_LEGACY_DELEGATION_KEY", "") or ""
    ).strip().lower() in {"1", "true", "yes", "on"}
    if legacy_allowed:
        legacy = os.environ.get("ARCHON_AUDIT_HMAC_KEY", "").strip().encode("utf-8")
        if legacy:
            return legacy
    raise RuntimeError(
        f"[Delegation] Kein HMAC-Key: {env_name} muss gesetzt sein — "
        "Übergaben werden verweigert."
    )

def _delegation_signed_bytes(payload: Dict[str, Any]) -> bytes:
    fields: Tuple[str, ...] = _core()._SIGNED_DELEGATION_FIELDS
    canonical = {k: payload.get(k) for k in fields}
    # Die Signatur kann sich nicht selbst signieren. Das Feld liegt als
    # Platzhalter in der kanonischen Menge, damit Aenderungen am Dokumenttyp
    # (Feld entfernt/umbenannt) die Pruefung brechen, sein Wert aber nicht
    # zirkulaer vom eigenen Digest abhaengt.
    canonical["payload_signature"] = ""
    return json.dumps(
        canonical, sort_keys=True, ensure_ascii=False, separators=(",", ":"),
        default=str,
    ).encode("utf-8")
def _legacy_signed_bytes(payload: Dict[str, Any]) -> bytes:
    """Nur für die Verifikation in-flight signierter Legacy-Payloads."""
    fields: Tuple[str, ...] = _core()._SIGNED_DELEGATION_FIELDS
    if not payload.get("span_id") and not payload.get("traceparent"):
        fields = tuple(f for f in fields if f not in ("span_id", "traceparent"))
    if "tracestate" not in payload:
        fields = tuple(f for f in fields if f != "tracestate")
    canonical = {k: payload.get(k) for k in fields}
    canonical["payload_signature"] = ""
    return json.dumps(
        canonical, sort_keys=True, ensure_ascii=False, separators=(",", ":"),
        default=str,
    ).encode("utf-8")
def sign_delegation_payload(payload: Dict[str, Any]) -> str:
    """Signiert die serverseitig aufgelösten Kontextfelder einer Übergabe."""
    digest = hmac.new(
        _delegation_hmac_key(), _delegation_signed_bytes(payload), hashlib.sha256
    ).hexdigest()
    return f"{_core()._DELEGATION_HMAC_PREFIX}{digest}"
def verify_delegation_payload(payload: Dict[str, Any]) -> bool:
    """Constant-time-Prüfung der Signatur gegen den ENV-Key (fail-closed)."""
    signature = str(payload.get("payload_signature") or "")
    if not signature.startswith(_core()._DELEGATION_HMAC_PREFIX):
        return False
    try:
        expected = sign_delegation_payload(payload)
        if hmac.compare_digest(expected, signature):
            return True
        if not any(payload.get(k) for k in ("span_id", "traceparent", "tracestate")):
            normalized = {k: v for k, v in payload.items()
                          if k not in ("span_id", "traceparent", "tracestate")}
            for raw in (_delegation_signed_bytes(normalized), _legacy_signed_bytes(payload)):
                candidate = _core()._DELEGATION_HMAC_PREFIX + hmac.new(
                    _delegation_hmac_key(), raw, hashlib.sha256
                ).hexdigest()
                if hmac.compare_digest(candidate, signature):
                    return True
        return False
    except RuntimeError:
        return False
def is_signed_delegation_payload(raw: Any) -> bool:
    """Erkennt die vom Produzenten signierte Übergabe (SSOT im created-Event).

    Nur rational für die Klassifikation: echte Prüfung ist immer
    :func:`verify_delegation_payload` **vor** jeder Kanonisierung.
    """
    if isinstance(raw, _core().HandoffDelegationPayload):
        raw = raw.model_dump()
    if isinstance(raw, (str, bytes)):
        try:
            raw = json.loads(raw)
        except (TypeError, ValueError):
            return False
    return (
        isinstance(raw, dict)
        and str(raw.get("payload_signature") or "").startswith(_core()._DELEGATION_HMAC_PREFIX)
    )
def _delegation_dict(raw: Any) -> Dict[str, Any]:
    """Einzige Dict-Konvertierung an der Übergabekante (kein zweites Schema)."""
    if raw is None:
        raise ValueError("Delegations-Payload fehlt (None)")
    if isinstance(raw, (str, bytes)):
        data = json.loads(raw)
    elif isinstance(raw, _core().HandoffDelegationPayload):
        data = raw.model_dump()
    elif isinstance(raw, dict):
        data = dict(raw)
    else:
        raise ValueError("Delegations-Payload muss JSON-String oder Dict sein")
    if not isinstance(data, dict):
        raise ValueError("Delegations-Payload muss ein JSON-Objekt sein")
    return data
def load_verified_delegation_payload(
    raw: Any,
    *,
    require_signature: bool = False,
    task_id: str = "",
) -> Dict[str, Any]:
    """D11-H1/H2: Signatur **vor** jeder Kanonisierung prüfen.

    Für signierte Übergaben (Produzent → ``task_events.created``) wird das
    exakt gespeicherte Payload nach der HMAC-Prüfung nur schema-validiert und
    **unverändert** zurückgegeben — keine Server-Neuberechnung, keine
    ``model_dump()``-Projektion, keine zweite Signatur. Unsignierte Legacy-
    Events behalten den dokumentierten Kanonisierungspfad.
    """
    data = _delegation_dict(raw)
    signed = str(data.get("payload_signature") or "").startswith(_core()._DELEGATION_HMAC_PREFIX)
    if require_signature and not signed:
        raise ValueError("Delegations-Signatur fehlt (require_signature=True)")
    if signed and not verify_delegation_payload(data):
        raise ValueError("Delegations-Signatur ungueltig (Manipulation oder falscher ENV-Key)")
    if signed:
        return _core().HandoffDelegationPayload.model_validate(data).model_dump()
    return _core().canonicalize_delegation_payload(data, task_id=task_id)
