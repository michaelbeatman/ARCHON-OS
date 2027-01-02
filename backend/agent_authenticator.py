"""
backend/agent_authenticator.py
==============================
M66 (Phase 1) — Hardware-gebundene Agent-Authentifizierung ("Agent Authenticator")
auf Basis des offenen FIDO2 / WebAuthn (CTAP2) Standards.

Prinzip (Dynamic Linking / Action-Bound Hardware Signing):
  1. Fuer jede geschuetzte Aktion wird ein deterministischer SHA-256-Hash ueber
     ``(agent_id, on_behalf_of, action_category, tool_name, target, payload_hash, origin, nonce)``
     berechnet.
  2. Dieser ``action_hash`` dient direkt als FIDO2/WebAuthn-Challenge fuer einen
     USB-/NFC-Hardware-Key (YubiKey 5, Nitrokey 3, SoloKey) oder Plattform-Authenticator
     (Windows Hello, Touch ID).
  3. Vier vom Nutzer frei waehlbare Schutz-Stufen (``off``, ``guard``, ``strict``, ``paranoid``)
     sowie der Schalter ``hardware_key_only`` (``authenticatorAttachment: "cross-platform"``).
     Als Hardware-Key zaehlt nur ein Schluessel, dessen Bauart (AAGUID) der Betreiber
     freigegeben hat; die Angabe des Browsers reicht nicht.
     Die Stufe wirkt an der Freigabe: Was ein Agent, ein Workflow oder ein MCP-Client
     beantragt und ein Mensch erlaubt, braucht je nach Stufe einen Passkey
     (``approval_needs_passkey``). Freigaben der Domain ``system`` brauchen ihn immer.
  4. Jede verifizierte oder abgelehnte Freigabe wird als signierter Action-Record in
     ``backend/audit_log.py`` protokolliert.

Stdlib-only Kern ohne ``archon.*``-Importe (zyklusfrei).
"""

from __future__ import annotations

import base64
import hashlib
import json
import logging
import os
import secrets
import threading
import time
from typing import Any, Dict, List, Literal, Mapping, Optional, Set

logger = logging.getLogger("agent_authenticator")

ProtectionProfile = Literal["off", "guard", "strict", "paranoid"]

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SETTINGS_PATH = os.path.join(WORKSPACE_DIR, "settings.json")

GUARD_CATEGORIES: Set[str] = {
    "payments",
    "destructive_actions",
    "tool_install",
    "budget_overrun",
    "egress_override",
}

STRICT_CATEGORIES: Set[str] = GUARD_CATEGORIES | {
    "project_start",
    "workflow_start",
    "mcp_tool_add",
    "policy_change",
    "role_change",
}

PROTECTION_PROFILES: Dict[str, Dict[str, Any]] = {
    "off": {
        "level": 0,
        "label": "Off (nur Grundschutz)",
        "description": "Kein zusätzlicher Schlüssel. Rechte-Änderungen, Installationen und Missionen brauchen ihn weiterhin immer.",
        "categories": [],
        "require_all_mutations": False,
    },
    "guard": {
        "level": 1,
        "label": "Guard (High-Risk — Empfohlen)",
        "description": "Schlüssel für Freigaben zu Geld (auch Preisabweichungen), löschenden Befehlen, Installationen, Budget-Überschreitungen und Datenschutz-Ausnahmen.",
        "categories": sorted(GUARD_CATEGORIES),
        "require_all_mutations": False,
    },
    "strict": {
        "level": 2,
        "label": "Strict (Zero-Trust)",
        "description": "Wie Guard, dazu Freigaben für Aufgaben, Workflow-Haltepunkte, neue Werkzeuge sowie Regel- und Rollen-Änderungen.",
        "categories": sorted(STRICT_CATEGORIES),
        "require_all_mutations": False,
    },
    "paranoid": {
        "level": 3,
        "label": "Paranoid (jede Freigabe)",
        "description": "Jede einzelne Freigabe braucht den Schlüssel. Ablehnen geht immer ohne.",
        "categories": sorted(STRICT_CATEGORIES),
        "require_all_mutations": True,
    },
}

DEFAULT_POLICY: Dict[str, Any] = {
    "profile": "guard",
    "hardware_key_only": False,
    "challenge_ttl_seconds": 120,
    "extra_categories": [],
}

_CHALLENGE_LOCK = threading.Lock()
_PENDING_CHALLENGES: Dict[str, Dict[str, Any]] = {}


def compute_action_hash(
    *,
    agent_id: str,
    on_behalf_of: str,
    action_category: str,
    tool_name: str,
    target: str,
    payload_hash: str,
    origin: str,
    nonce: str,
) -> str:
    """Berechnet den deterministischen SHA-256 Action-Hash fuer FIDO2 Dynamic Linking."""
    canonical = json.dumps(
        {
            "agent_id": str(agent_id or "").strip(),
            "on_behalf_of": str(on_behalf_of or "").strip(),
            "action_category": str(action_category or "").strip().lower(),
            "tool_name": str(tool_name or "").strip(),
            "target": str(target or "").strip(),
            "payload_hash": str(payload_hash or "").strip().lower(),
            "origin": str(origin or "").strip().lower(),
            "nonce": str(nonce or "").strip(),
        },
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    ).encode("utf-8")
    return hashlib.sha256(canonical).hexdigest()


def get_authenticator_policy(settings_path: Optional[str] = None) -> Dict[str, Any]:
    path = settings_path or SETTINGS_PATH
    policy = dict(DEFAULT_POLICY)
    if os.path.exists(path):
        try:
            with open(path, "r", encoding="utf-8") as fh:
                data = json.load(fh)
            raw = data.get("agent_authenticator") if isinstance(data, dict) else None
            if isinstance(raw, dict):
                prof = str(raw.get("profile") or DEFAULT_POLICY["profile"]).strip().lower()
                if prof in PROTECTION_PROFILES:
                    policy["profile"] = prof
                policy["hardware_key_only"] = bool(raw.get("hardware_key_only", False))
                ttl = int(raw.get("challenge_ttl_seconds", DEFAULT_POLICY["challenge_ttl_seconds"]))
                policy["challenge_ttl_seconds"] = max(30, min(ttl, 300))
                extras = raw.get("extra_categories")
                if isinstance(extras, list):
                    policy["extra_categories"] = sorted({str(x).strip().lower() for x in extras if str(x).strip()})
        except Exception as exc:
            # WP-3 M-04: Fail-closed bei korrupter/unlesbarer settings.json (nie still auf schwaechere Stufe).
            logger.error("[AgentAuthenticator] settings.json unlesbar — falle fail-closed auf 'strict' zurueck: %s", exc)
            policy["profile"] = "strict"
    meta = PROTECTION_PROFILES[policy["profile"]]
    return {
        **policy,
        "level": meta["level"],
        "label": meta["label"],
        "description": meta["description"],
        "effective_categories": sorted(set(meta["categories"]) | set(policy["extra_categories"])),
        "require_all_mutations": bool(meta["require_all_mutations"]),
        "authenticator_attachment": "cross-platform" if policy["hardware_key_only"] else "any",
        "supported_standards": ["FIDO2", "WebAuthn", "CTAP2"],
        "profiles": PROTECTION_PROFILES,
    }


def save_authenticator_policy(
    *,
    profile: Optional[str] = None,
    hardware_key_only: Optional[bool] = None,
    challenge_ttl_seconds: Optional[int] = None,
    extra_categories: Optional[List[str]] = None,
    settings_path: Optional[str] = None,
) -> Dict[str, Any]:
    path = settings_path or SETTINGS_PATH
    current = get_authenticator_policy(settings_path=path)

    next_profile = str(profile if profile is not None else current["profile"]).strip().lower()
    if next_profile not in PROTECTION_PROFILES:
        raise ValueError(f"Ungueltiges Schutz-Profil: {next_profile}")

    next_hw_only = bool(current["hardware_key_only"] if hardware_key_only is None else hardware_key_only)
    next_ttl = int(
        current["challenge_ttl_seconds"] if challenge_ttl_seconds is None else challenge_ttl_seconds
    )
    next_ttl = max(30, min(next_ttl, 300))
    next_extras = (
        sorted({str(x).strip().lower() for x in extra_categories if str(x).strip()})
        if extra_categories is not None
        else list(current["extra_categories"])
    )

    # Im Container ist settings.json ein Bind-Mount in einem schreibgeschuetzten Ordner.
    from backend.settings_json import atomic_update_settings

    atomic_update_settings(path, lambda data: data.update(agent_authenticator={
        "profile": next_profile,
        "hardware_key_only": next_hw_only,
        "challenge_ttl_seconds": next_ttl,
        "extra_categories": next_extras,
    }))
    return get_authenticator_policy(settings_path=path)


def requires_hardware_approval(
    action_category: str,
    *,
    is_mutation: bool = False,
    settings_path: Optional[str] = None,
) -> bool:
    """Entscheidet anhand der konfigurierten Schutz-Stufe, ob ein Hardware-Touch noetig ist."""
    pol = get_authenticator_policy(settings_path=settings_path)
    if pol["profile"] == "off":
        return False
    if pol["require_all_mutations"] and is_mutation:
        return True
    return str(action_category or "").strip().lower() in set(pol["effective_categories"])


# Freigaben nennen eine Domain, die Stufen kennen Kategorien. Unbekannte Domains
# behalten ihren Namen und lassen sich ueber ``extra_categories`` schuetzen.
_DOMAIN_CATEGORY: Dict[str, str] = {
    "finance": "payments",
    "treasury": "payments",
    "ai_act": "policy_change",
    "governance": "policy_change",
    "workflow_authoring": "workflow_start",
    "agent_dispatch": "project_start",
    "boardroom": "project_start",
    "kanban": "project_start",
}
_DECISION_CATEGORY: Dict[str, str] = {
    "workflow_hitl_gate": "workflow_start",
    "cadre_model_change": "role_change",
}


# Diese Entscheidungen brauchen in jeder Stufe einen Passkey.
PASSKEY_DECISION_TYPES = {"permission_gate", "mission_freigabe", "boardroom_no_consensus", "synthesis_freigabe"}


def approval_category(record: Optional[Mapping[str, Any]]) -> str:
    """Kategorie einer Freigabe-Anfrage. Ein Geldbetrag zaehlt immer als Zahlung."""
    rec = record or {}
    rid = str(rec.get("id") or "")
    domain = str(rec.get("domain") or "").strip().lower()
    try:
        if float(rec.get("amount") or 0.0) > 0.0:
            return "payments"
    except (TypeError, ValueError):
        return "payments"
    if domain == "code_mode":
        payload = rec.get("payload_json") or rec.get("payload") or {}
        if isinstance(payload, str):
            try:
                payload = json.loads(payload)
            except ValueError:
                payload = {}
        risk = str(payload.get("risk_level") or "") if isinstance(payload, dict) else ""
        return "code_write" if risk == "write" else "destructive_actions"
    if not domain and rid.startswith("dec:"):
        from backend.approval_content_hash import _load_ops_task

        try:
            meta = json.loads(str((_load_ops_task(rid[4:]) or {}).get("meta_json") or "{}"))
        except ValueError:
            meta = {}
        typ = str(meta.get("decision_type") or meta.get("typ") or "") if isinstance(meta, dict) else ""
        return decision_category(typ)
    if not domain and rid.startswith("gate-"):
        return "role_change"
    if not domain and rid.startswith("kanban:"):
        domain = "kanban"
    return _DOMAIN_CATEGORY.get(domain, domain)


def decision_category(typ: str, ref_id: str = "") -> str:
    """Kategorie einer Entscheidungskarte. Ein Haltepunkt der Preisregel ist eine Zahlung."""
    if str(typ or "") == "workflow_hitl_gate" and ref_id:
        from backend.workflow_gate_context import is_price_gate

        if is_price_gate(ref_id):
            return "payments"
    return _DECISION_CATEGORY.get(str(typ or ""), "project_start")


def approval_needs_passkey(category: str) -> bool:
    """Ob die eingestellte Stufe fuer eine Freigabe dieser Kategorie einen Passkey verlangt."""
    return requires_hardware_approval(category, is_mutation=True)


def decision_needs_passkey(typ: str, ref_id: str) -> bool:
    """Feste Pflicht-Typen immer, Workflow-Haltepunkte je nach Schutzstufe."""
    if typ in PASSKEY_DECISION_TYPES:
        return True
    return typ == "workflow_hitl_gate" and approval_needs_passkey(decision_category(typ, ref_id))


def hardware_key_enforced(user_id: str) -> bool:
    """Ob ``hardware_key_only`` fuer diese Person greift.

    Ohne einen einzigen geprueften Hardware-Schluessel wuerde der Schalter jede Freigabe
    und damit auch das eigene Zuruecknehmen sperren. Er wirkt deshalb erst mit Schluessel.
    """
    if not get_authenticator_policy()["hardware_key_only"]:
        return False
    if has_trusted_hardware_key(user_id):
        return True
    logger.warning("[M66] hardware_key_only ist an, aber '%s' hat keinen geprueften Hardware-Schluessel.", user_id)
    return False


def has_trusted_hardware_key(user_id: str) -> bool:
    from backend import passkey_hitl

    credentials = passkey_hitl.get_user_passkey_config(user_id)["credentials"]
    return any(passkey_hitl.is_trusted_hardware_credential(user_id, str(c["id"])) for c in credentials)


def weakens_policy(current: Dict[str, Any], new: Dict[str, Any]) -> bool:
    """Ob eine Aenderung Schutz wegnimmt. Dann braucht sie selbst einen Passkey."""
    profile = str(new.get("profile") or current["profile"]).strip().lower()
    level = PROTECTION_PROFILES.get(profile, {"level": current["level"]})["level"]
    extras = new.get("extra_categories")
    kept = {str(x).strip().lower() for x in extras} if extras is not None else set(current["extra_categories"])
    return (
        level < current["level"]
        or (current["hardware_key_only"] and new.get("hardware_key_only") is False)
        or not set(current["extra_categories"]) <= kept
    )


def create_action_challenge(
    *,
    agent_id: str,
    on_behalf_of: str,
    action_category: str,
    tool_name: str,
    target: str,
    payload_hash: str,
    user_id: str,
    rp_id: str,
    origin: str = "http://localhost:8501",
    settings_path: Optional[str] = None,
) -> Dict[str, Any]:
    """Erzeugt eine kurzlebige, aktionsgebundene FIDO2/WebAuthn-Challenge (Dynamic Linking).

    Ohne registrierten Passkey fuer ``user_id`` gibt es keine Challenge (``ValueError``).
    """
    from backend.passkey_hitl import create_hitl_assertion_options

    pol = get_authenticator_policy(settings_path=settings_path)
    nonce = secrets.token_hex(16)
    action_hash = compute_action_hash(
        agent_id=agent_id,
        on_behalf_of=on_behalf_of,
        action_category=action_category,
        tool_name=tool_name,
        target=target,
        payload_hash=payload_hash,
        origin=origin,
        nonce=nonce,
    )
    challenge_id = f"m66-{secrets.token_hex(8)}"
    now = time.time()
    ttl = int(pol["challenge_ttl_seconds"])
    challenge_b64url = base64.urlsafe_b64encode(bytes.fromhex(action_hash)).decode("ascii").rstrip("=")

    options = create_hitl_assertion_options(
        user_id,
        rp_id,
        category=action_category,
        action_label=action_hash,
        resource=challenge_id,
        challenge_b64=challenge_b64url,
        expected_origin=origin,
    )

    record = {
        "challenge_id": challenge_id,
        "user_id": user_id,
        "action_hash": action_hash,
        "challenge_b64url": challenge_b64url,
        "nonce": nonce,
        "agent_id": agent_id,
        "on_behalf_of": on_behalf_of,
        "action_category": action_category,
        "tool_name": tool_name,
        "target": target,
        "payload_hash": payload_hash,
        "origin": origin,
        "hardware_key_only": bool(pol["hardware_key_only"]),
        "authenticator_attachment": pol["authenticator_attachment"],
        "created_at": round(now, 3),
        "expires_at": round(now + ttl, 3),
        "consumed": False,
    }
    with _CHALLENGE_LOCK:
        _PENDING_CHALLENGES[challenge_id] = record

    return {
        "challenge_id": challenge_id,
        "action_hash": action_hash,
        "challenge": challenge_b64url,
        "rpId": rp_id,
        "allowCredentials": options["allowCredentials"],
        "expires_at": record["expires_at"],
        "authenticator_attachment": pol["authenticator_attachment"],
        "hardware_key_only": bool(pol["hardware_key_only"]),
        "user_verification": "required",
    }


def _record_audit_attestation(action: str, agent_id: str, payload: Dict[str, Any]) -> bool:
    try:
        from backend.audit_log import chained_audit_log

        chained_audit_log.record_event(
            category="agent_authenticator",
            action=action,
            agent_id=agent_id or "system",
            payload=payload,
        )
        return True
    except Exception:
        return False


def _signature_is_valid(
    rec: Dict[str, Any],
    *,
    credential_id: str,
    client_data_b64: str,
    authenticator_data_b64: str,
    signature_b64: str,
) -> bool:
    """Prueft die WebAuthn-Signatur ueber genau diesen Action-Hash (fail-closed)."""
    from backend.passkey_hitl import consume_hitl_proof_token, verify_hitl_assertion

    try:
        proof = verify_hitl_assertion(
            user_id=rec["user_id"],
            credential_id=str(credential_id or ""),
            client_data_b64=client_data_b64,
            authenticator_data_b64=authenticator_data_b64,
            signature_b64=signature_b64,
            expected_origin=rec["origin"],
            require_uv=True,
            action=rec["action_hash"],
            resource=rec["challenge_id"],
        )
    except Exception as exc:
        logger.warning("[M66] Signaturpruefung abgelehnt: %s", exc)
        return False
    # Der Nachweis gilt nur fuer diesen Aufruf und bleibt nicht im Speicher liegen.
    return consume_hitl_proof_token(
        proof["proof_token"],
        rec["user_id"],
        rec["action_category"],
        action=rec["action_hash"],
        resource=rec["challenge_id"],
    )


def verify_and_record_action(
    *,
    challenge_id: str,
    signed_action_hash: str,
    credential_id: str,
    user_id: str,
    client_data_b64: str = "",
    authenticator_data_b64: str = "",
    signature_b64: str = "",
    origin: Optional[str] = None,
    now_ts: Optional[float] = None,
) -> Dict[str, Any]:
    """Verifiziert eine aktionsgebundene Hardware-Signatur (Einmal-Verbrauch, fail-closed)
    und schreibt den signierten Action-Record ins Audit-Log.

    Die Signatur wird gegen den registrierten Schluessel von ``user_id`` geprueft.
    """
    from backend import passkey_hitl

    with _CHALLENGE_LOCK:
        rec = _PENDING_CHALLENGES.get(challenge_id)
        if not rec:
            return {"verified": False, "error_code": "CHALLENGE_NOT_FOUND"}
        if rec["consumed"]:
            return {"verified": False, "error_code": "CHALLENGE_ALREADY_USED"}

        now = now_ts if now_ts is not None else time.time()
        if float(rec["expires_at"]) <= now:
            rec["consumed"] = True
            return {"verified": False, "error_code": "CHALLENGE_EXPIRED"}

        if origin is not None and origin.strip().lower() != str(rec["origin"]).strip().lower():
            rec["consumed"] = True
            _record_audit_attestation(
                "agent_authenticator_rejected",
                rec["agent_id"],
                {"challenge_id": challenge_id, "reason": "origin_mismatch", "expected_origin": rec["origin"]},
            )
            return {"verified": False, "error_code": "ORIGIN_MISMATCH"}

        if str(user_id or "").strip() != str(rec["user_id"]).strip():
            rec["consumed"] = True
            _record_audit_attestation(
                "agent_authenticator_rejected",
                rec["agent_id"],
                {"challenge_id": challenge_id, "reason": "user_mismatch"},
            )
            return {"verified": False, "error_code": "USER_MISMATCH"}

        is_hardware_key = passkey_hitl.is_trusted_hardware_credential(user_id, credential_id)
        if rec["hardware_key_only"] and not is_hardware_key:
            rec["consumed"] = True
            _record_audit_attestation(
                "agent_authenticator_rejected",
                rec["agent_id"],
                {"challenge_id": challenge_id, "reason": "hardware_key_required"},
            )
            return {"verified": False, "error_code": "HARDWARE_KEY_REQUIRED"}

        if not signed_action_hash or signed_action_hash.strip().lower() != rec["action_hash"]:
            rec["consumed"] = True
            _record_audit_attestation(
                "agent_authenticator_rejected",
                rec["agent_id"],
                {"challenge_id": challenge_id, "reason": "action_hash_mismatch"},
            )
            return {"verified": False, "error_code": "ACTION_HASH_MISMATCH"}

        rec["consumed"] = True

    if not _signature_is_valid(
        rec,
        credential_id=credential_id,
        client_data_b64=client_data_b64,
        authenticator_data_b64=authenticator_data_b64,
        signature_b64=signature_b64,
    ):
        _record_audit_attestation(
            "agent_authenticator_rejected",
            rec["agent_id"],
            {"challenge_id": challenge_id, "reason": "signature_invalid"},
        )
        return {"verified": False, "error_code": "SIGNATURE_INVALID"}

    attestation_level = "fido2_hardware_key" if is_hardware_key else "fido2_passkey"
    action_record = {
        "challenge_id": challenge_id,
        "action_hash": rec["action_hash"],
        "agent_id": rec["agent_id"],
        "on_behalf_of": rec["on_behalf_of"],
        "action_category": rec["action_category"],
        "tool_name": rec["tool_name"],
        "target": rec["target"],
        "origin": rec["origin"],
        "credential_id": str(credential_id or "").strip(),
        "attestation_level": attestation_level,
        "signature_prefix": str(signature_b64 or "")[:32],
    }
    audit_ok = _record_audit_attestation("agent_authenticator_verified", rec["agent_id"], action_record)
    return {
        "verified": True,
        "attestation_level": attestation_level,
        "audit_recorded": audit_ok,
        "action_record": action_record,
    }


def _main(argv: Optional[List[str]] = None) -> int:
    """Notfall-Zugang am Rechner selbst: ``python -m backend.agent_authenticator --stufe off``."""
    import argparse

    parser = argparse.ArgumentParser(description="Schutzstufe anzeigen oder am Rechner ändern")
    parser.add_argument("--stufe", choices=sorted(PROTECTION_PROFILES))
    parser.add_argument("--ohne-hardware-zwang", action="store_true")
    args = parser.parse_args(argv)
    before = get_authenticator_policy()
    if args.stufe or args.ohne_hardware_zwang:
        after = save_authenticator_policy(
            profile=args.stufe, hardware_key_only=False if args.ohne_hardware_zwang else None)
        logged = _record_audit_attestation("agent_authenticator_policy_cli", "console", {
            "before": before["profile"], "after": after["profile"],
            "hardware_key_only": after["hardware_key_only"]})
        print("Im Prüfprotokoll vermerkt." if logged else "Achtung: Eintrag im Prüfprotokoll fehlgeschlagen.")
    current = get_authenticator_policy()
    print(f"Stufe: {current['profile']}, nur Hardware-Schlüssel: {'ja' if current['hardware_key_only'] else 'nein'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(_main())
