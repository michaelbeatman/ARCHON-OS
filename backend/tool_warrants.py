# -*- coding: utf-8 -*-
"""
backend/tool_warrants.py
========================
Meilenstein 90: Signierte, ablaufende Tool-Warrants (hermes-tenuo-Pattern).

Erstellt kryptografisch signierte (HMAC-SHA256), zeitlich begrenzte
Berechtigungs-Warrants mit Parameter-Constraints pro Session, Cron-Job
oder delegiertem Subagenten.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import math
import os
import posixpath
import secrets
import time
from typing import Any, Dict, List, Optional

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_KEY_FILE = os.path.join(WORKSPACE_DIR, "data", "warrant_hmac.key")

# D04/MED: SSOT für alle Pfad-/Betrags-Aliase. delegation_isolation importiert
# diese Tupel — es gibt keine zweite, kürzere Liste mehr.
PATH_ARG_KEYS = (
    "path", "file_path", "filepath", "file", "target_path", "filename",
    "notebook_path", "source_path", "destination_path", "workspace",
    "uri", "target", "src", "dst", "image_path", "url",
    "input_path", "output_path", "output_dir", "input_dir", "media_path",
    "source_dir", "target_dir", "workdir", "cwd", "workspace_dir",
)
AMOUNT_ARG_KEYS = ("amount", "value", "total", "price", "betrag")
# Tools, bei denen eine max_amount-Constraint einen Betrag erzwingt. Ein
# reiner Datei-Tool-Call mit Pfad braucht keinen Betrag, ein pay-Call schon.
_AMOUNT_TOOL_MARKERS = (
    "pay", "invoice", "transfer", "purchase", "order", "buy", "refund",
    "withdraw", "charge", "checkout", "transaction", "payment", "spend",
)


def _get_warrant_secret(key_file: Optional[str] = None) -> str:
    # M122: Optionales externes KMS (OpenBao/Vault), falls ARCHON_SECRETS_PROVIDER aktiv.
    # P0-Fix (fail-closed): bei explizit gewaehltem KMS darf KEIN stiller Fallback auf
    # einen lokal generierten Signing-Key erfolgen.
    provider_name = (os.environ.get("ARCHON_SECRETS_PROVIDER") or "").strip().lower()
    if provider_name in ("openbao", "vault"):
        from backend.secrets_provider import get_secrets_provider

        kms_sec = get_secrets_provider().get_secret("ARCHON_WARRANT_SECRET")
        if kms_sec and len(kms_sec.strip()) >= 32:
            return kms_sec.strip()
        raise RuntimeError(
            f"[ToolWarrants] KMS-Provider '{provider_name}' aktiv, aber ARCHON_WARRANT_SECRET "
            "fehlt oder ist kuerzer als 32 Zeichen (fail-closed, kein lokaler Fallback)."
        )
    env_sec = (os.environ.get("ARCHON_WARRANT_SECRET") or "").strip()
    if env_sec:
        return env_sec
    path = key_file or DEFAULT_KEY_FILE
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if os.path.exists(path):
        with open(path, "r", encoding="utf-8") as f:
            val = f.read().strip()
            if len(val) >= 32:
                return val
    generated = secrets.token_hex(32)
    # Secret-Datei atomar und mit 600 anlegen (vorher open("w") -> default
    # 644, lokaler Key-Diebstall ermoeglichte Warrant-Faelschung).
    try:
        fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        try:
            os.write(fd, generated.encode("utf-8"))
            os.fsync(fd)
        finally:
            os.close(fd)
    except FileExistsError:
        with open(path, "r", encoding="utf-8") as f:
            existing = f.read().strip()
        if len(existing) >= 32:
            return existing
        raise RuntimeError(f"Warrant-Key ungueltig: {path}")
    try:
        os.chmod(path, 0o600)
    except OSError:
        pass
    return generated


def _sign_payload(payload: Dict[str, Any], secret: str) -> str:
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    return hmac.new(secret.encode("utf-8"), canonical, hashlib.sha256).hexdigest()


# Serverseitiges Warrant-Registry + strikter (session, tool)-Lookup sind nach
# backend/warrant_registry.py ausgelagert (LOC-Ratchet); die Namen bleiben hier
# als Re-Export stabil, damit bestehende Importe unveraendert funktionieren.
from backend.warrant_registry import (  # noqa: E402  (Re-Export)
    _REGISTRY_LOCK,
    _REVOKED_WARRANT_IDS,
    _WARRANT_REGISTRY,
    is_warrant_revoked,
    lookup_warrant_strict,
    register_warrant,
    revoke_warrant,
    session_entries,
    set_warrant_verifier,
)


def get_warrant_for_session(
    session_id: str, tool_name: Optional[str] = None, warrant_id: str = ""
) -> Optional[Dict[str, Any]]:
    """Liefert das eindeutige, gueltige Warrant fuer (session, tool).

    04-02: strikt ueber ``lookup_warrant_strict`` — kein stiller Fallback auf
    den "neuesten Treffer". Explizite ``warrant_id`` wird exakt geprueft;
    Mehrdeutigkeit oder Widerruf ⇒ ``None`` (fail-closed).
    """
    sid = str(session_id or "").strip()
    if not str(tool_name or "").strip():
        # Ohne Tool ist die Aufloesung mehrdeutig: nur Signatur/Ablauf/Session
        # pruefen, niemals ein bestimmtes Warrant auswaehlen.
        payload = latest_warrant_payload_for_session(sid)
        if not payload or is_warrant_revoked(str(payload.get("warrant_id") or "")):
            return None
        return next((w for w in session_entries(sid) if isinstance(w, dict) and (w.get("payload") or {}) == payload), None)
    res = lookup_warrant_strict(sid, str(tool_name), warrant_id)
    return res["warrant"] if res.get("allowed") else None


def latest_warrant_payload_for_session(session_id: str) -> Optional[Dict[str, Any]]:
    """D11/W3-C: gueltiges Parent-Warrant lesen (ohne Tool-Filter).

    ``get_warrant_for_session()`` verlangt einen konkreten Tool-Namen und
    wuerde ein Parent-Warrant mit ``allowed_tools``-Whitelist hier ablehnen.
    Diese Variante prueft nur Signatur + Ablauf + Session-Bindung und liefert
    das signierte Payload zur kontrollierten Vererbung an die Kind-Session.
    """
    sid = str(session_id or "").strip()
    if not sid:
        return None
    for w in session_entries(sid):
        payload = w.get("payload") if isinstance(w, dict) else None
        if not isinstance(payload, dict):
            continue
        if float(payload.get("expires_at") or 0) <= time.time():
            continue
        try:
            if not hmac.compare_digest(
                str(w.get("signature") or ""), _sign_payload(payload, _get_warrant_secret())
            ):
                continue
        except Exception:
            continue
        return dict(payload)
    return None


def inherit_warrant_for_session(
    source_session_id: str,
    target_session_id: str,
    *,
    allowed_tools: Optional[List[str]] = None,
    constraints: Optional[Dict[str, Any]] = None,
    ttl_seconds: int = 900,
    delegated_actor: Optional[str] = None,
) -> str:
    """D11/W3-C + M118: Warrant des Parents an die Kind-Session vererben.

    Gibt die ``warrant_id`` des neu ausgestellten, an die Kind-Session
    gebundenen Warrants zurueck (wird signiert in der Delegationsuebergabe
    mitgefuehrt). Propagiert ``on_behalf_of`` unveraenderlich und erweitert
    die ``delegation_chain``.
    """
    source = latest_warrant_payload_for_session(source_session_id)
    if not source:
        return ""
    tools = list(allowed_tools or source.get("allowed_tools") or [])
    if not tools:
        return ""
    parent_obo = str(source.get("on_behalf_of") or "").strip() or None
    parent_chain = list(source.get("delegation_chain") or [])
    hop = str(delegated_actor or target_session_id).strip()
    next_chain = [*parent_chain, hop] if (parent_obo or parent_chain or delegated_actor) else None
    inherited = issue_warrant(
        str(target_session_id),
        tools,
        dict(constraints or source.get("constraints") or {}),
        ttl_seconds=ttl_seconds,
        on_behalf_of=parent_obo,
        delegation_chain=next_chain,
    )
    register_warrant(inherited)
    return str(inherited["payload"]["warrant_id"])


def issue_warrant(
    session_id: str,
    allowed_tools: List[str],
    constraints: Optional[Dict[str, Any]] = None,
    ttl_seconds: int = 900,
    secret: Optional[str] = None,
    on_behalf_of: Optional[str] = None,
    delegation_chain: Optional[List[str]] = None,
) -> Dict[str, Any]:
    # Harte Obergrenze: ein Aufrufer konnte frueher beliebig lange
    # Super-Warrants ausstellen (ttl_seconds ohne Limit).
    ttl_seconds = max(1, min(int(ttl_seconds or 900), 900))
    now = time.time()
    payload: Dict[str, Any] = {
        "warrant_id": f"war-{secrets.token_hex(6)}",
        "session_id": session_id,
        "allowed_tools": sorted(set(allowed_tools)),
        "constraints": constraints or {},
        "issued_at": round(now, 3),
        "expires_at": round(now + max(1, int(ttl_seconds)), 3),
    }
    if on_behalf_of:
        payload["on_behalf_of"] = str(on_behalf_of).strip()
    if delegation_chain:
        payload["delegation_chain"] = [str(x).strip() for x in delegation_chain if str(x).strip()]
    sig = _sign_payload(payload, secret or _get_warrant_secret())
    return {"payload": payload, "signature": sig}


def verify_warrant_for_call(
    warrant: Dict[str, Any],
    session_id: str,
    tool_name: str,
    args: Optional[Dict[str, Any]] = None,
    secret: Optional[str] = None,
    now_ts: Optional[float] = None,
) -> Dict[str, Any]:
    if not isinstance(warrant, dict) or "payload" not in warrant or "signature" not in warrant:
        return {"allowed": False, "reason": "Ungueltiges Warrant-Format."}

    payload = warrant["payload"]
    expected_sig = _sign_payload(payload, secret or _get_warrant_secret())
    if not hmac.compare_digest(str(warrant["signature"]), expected_sig):
        return {"allowed": False, "reason": "Warrant-Signatur ungueltig (Manipulation erkannt)."}

    wid = str(payload.get("warrant_id") or "").strip()
    if wid and is_warrant_revoked(wid):
        return {"allowed": False, "reason": f"Warrant '{wid}' wurde widerrufen.", "reason_code": "warrant_revoked"}

    now = now_ts if now_ts is not None else time.time()
    if float(payload.get("expires_at", 0)) <= now:
        return {"allowed": False, "reason": "Warrant abgelaufen."}

    if payload.get("session_id") != session_id:
        return {"allowed": False, "reason": "Warrant gehoert zu einer anderen Session."}

    allowed_tools = set(payload.get("allowed_tools") or [])
    if "*" not in allowed_tools and tool_name not in allowed_tools:
        return {"allowed": False, "reason": f"Tool '{tool_name}' nicht im Warrant freigegeben."}

    constraints = payload.get("constraints") or {}
    call_args = args or {}

    if "max_amount" in constraints:
        # D04/MED: alle Betrags-Aliase (amount/value/total/price/betrag) müssen
        # gegen das signierte Limit geprüft werden. Bei einem betragspflichtigen
        # Tool ist ein fehlender Betrag hart abzulehnen; ein reiner Pfad-Call
        # (z. B. read_file) benötigt keinen Betrag.
        # M6/D04: ALLE gesetzten Betrags-Aliase gegen das signed Limit pruefen.
        # Ein weiterer Betrag (`value`/`total`/...) darf nicht durchgewinkt werden,
        # weil zufaellig nur `amount` zuerst gefunden wurde.
        amount_values = {
            key: call_args[key]
            for key in AMOUNT_ARG_KEYS
            if key in call_args and call_args[key] is not None
        }
        if not amount_values:
            has_path_arg = any(
                k in call_args and call_args[k] not in (None, "") for k in PATH_ARG_KEYS
            )
            amount_relevant = (
                any(m in str(tool_name).lower() for m in _AMOUNT_TOOL_MARKERS)
                or not has_path_arg
            )
            if amount_relevant:
                return {
                    "allowed": False,
                    "reason": "Warrant verlangt max_amount, aber kein Betrag im Tool-Call (fail-closed).",
                }
        else:
            try:
                max_amt = float(constraints["max_amount"])
            except (TypeError, ValueError):
                return {"allowed": False, "reason": "Ungueltiges Warrant-Limit max_amount."}
            if not math.isfinite(max_amt) or max_amt < 0:
                return {"allowed": False, "reason": "Ungueltiges Warrant-Limit max_amount."}
            parsed = {}
            for key, value in amount_values.items():
                try:
                    amt = float(value)
                except (TypeError, ValueError):
                    return {"allowed": False, "reason": f"Ungueltiger Betrag im Feld {key}."}
                if not math.isfinite(amt) or amt < 0:
                    return {"allowed": False, "reason": "Nicht-finiter oder negativer Betrag im Warrant-Aufruf abgelehnt."}
                if amt > max_amt:
                    return {"allowed": False, "reason": f"Betrag {amt} aus Feld {key} ueberschreitet Warrant-Limit {max_amt}."}
                parsed[key] = amt
            if len(set(parsed.values())) > 1:
                return {
                    "allowed": False,
                    "reason": "Widersprüchliche Betrags-Aliase im selben Tool-Call (amount_alias_divergence).",
                }

    if "allowed_path_prefixes" in constraints:
        # KRITISCH: vorher wurde nur der exakte Key "path" geprueft. Ein Call
        # mit {"file_path": "../warrant_hmac.key"} umging das Constraint und
        # konnte das Warrant-Secret lesen. Alle gaengigen Pfad-Aliase aus der
        # SSOT (PATH_ARG_KEYS) prüfen.
        _PATH_KEYS = PATH_ARG_KEYS
        path_values = [str(call_args[k]) for k in _PATH_KEYS if k in call_args and call_args[k]]
        if any(str(call_args[k]).strip().lower() in ("", "none") for k in _PATH_KEYS if k in call_args):
            return {
                "allowed": False,
                "reason": "Warrant verlangt Pfad-Constraint, aber ein Pfad-Argument ist leer.",
            }
        if not path_values:
            # Pfad-Constraint vorhanden, aber kein Pfad-Argument erkennbar:
            # fail-closed statt still durchzulassen.
            return {"allowed": False, "reason": "Warrant verlangt Pfad-Constraint, aber kein Pfad-Argument im Tool-Call."}
        prefs = [posixpath.normpath(str(p).replace("\\", "/")).lstrip("./") for p in constraints["allowed_path_prefixes"]]

        def _path_in_prefix(p: str, pref: str) -> bool:
            pref = pref.rstrip("/")
            if not pref:
                return False
            try:
                return posixpath.commonpath([p, pref]) == pref
            except ValueError:
                return False

        for raw_p in path_values:
            raw_p = raw_p.replace("\\", "/").strip()
            # B-06-1 (Suite 06): Traversal-Check strikt VOR dem lstrip("./") —
            # posixpath.normpath('../docs/evil.md') laesst sich durch lstrip
            # als 'docs/evil.md' tarnen und fiel unter das signierte Prefix.
            # BUG-06-01: NUL-Byte darf die Prefix-Pruefung nicht passieren.
            if chr(0) in raw_p:
                return {"allowed": False, "reason": "NUL-Byte im Pfad im Warrant abgelehnt."}
            norm_raw = posixpath.normpath(raw_p)
            if (
                norm_raw == ".."
                or norm_raw.startswith("../")
                or "/../" in f"/{norm_raw}/"
                or raw_p.startswith("/")
            ):
                return {"allowed": False, "reason": f"Pfad-Traversal '{raw_p}' im Warrant abgelehnt."}
            norm_p = norm_raw.lstrip("./")
            if not any(_path_in_prefix(norm_p, pr) for pr in prefs if pr):
                return {"allowed": False, "reason": f"Pfad '{norm_p}' ausserhalb der Warrant-Prefixes."}

    # M118: Delegationstiefe pruefen und on_behalf_of + delegation_chain durchreichen
    chain = list(payload.get("delegation_chain") or [])
    max_depth = int(constraints.get("max_delegation_depth", 8))
    if len(chain) > max_depth:
        return {
            "allowed": False,
            "reason": f"Delegationstiefe ({len(chain)}) ueberschreitet Limit ({max_depth}).",
        }

    result: Dict[str, Any] = {
        "allowed": True,
        "warrant_id": payload.get("warrant_id"),
        "tool": tool_name,
    }
    if payload.get("on_behalf_of"):
        result["on_behalf_of"] = payload["on_behalf_of"]
    if chain:
        result["delegation_chain"] = chain
    return result


set_warrant_verifier(verify_warrant_for_call)
