"""
Kryptographische Passkey / WebAuthn (FIDO2) Verifizierung fuer HITL-Freigaben (M101).
Pro-User-Konfiguration & Signaturpruefung mittels `cryptography`.
"""

from __future__ import annotations

import base64
import datetime
import hashlib
import hmac
import ipaddress
import json
import logging
import os
import secrets
import shutil
import threading
import time
from typing import Any, Dict, List, Optional, Tuple

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, padding, rsa

_archon_exc_logger = logging.getLogger("passkey_hitl")


def _audit_strict() -> bool:
    raw = str(os.environ.get("ARCHON_AUDIT_STRICT", "1") or "1").strip().lower()
    return raw not in {"0", "false", "no", "off", "none"}

CONFIG_DIR = os.path.normpath(os.path.join(os.path.dirname(__file__), "..", "config"))
PASSKEY_FILE = os.path.join(CONFIG_DIR, "passkey_hitl.json")

_LOCK = threading.Lock()
_CHALLENGES: Dict[str, Dict[str, Any]] = {}
_CHALLENGE_TTL_SECONDS = 300
_PROOF_TOKENS: Dict[str, Dict[str, Any]] = {}
_PROOF_TTL_SECONDS = 120
_HIGH_RISK_CATEGORIES = {"payments", "destructive_actions", "system", "governance"}

# Fail-closed 403 muss den Weg zur Erstregistrierung zeigen. Die
# Registrierungs-Routen selbst duerfen NIE is_passkey_required() aufrufen
# (sonst Lockout: niemand koennte den ersten Credential anlegen).
PASSKEY_REGISTRATION_HINT = (
    "Passkey-Registrierung erforderlich: /api/auth/passkey/register/options "
    "(danach /api/auth/passkey/register/verify)."
)

DEFAULT_CATEGORIES = {
    "payments": True,
    "project_start": True,
    "budget_overrun": True,
    "destructive_actions": True,
    "system": True,
    "governance": True,
}


_LOCAL_PASSKEY_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})


def _normalize_origin(raw: str) -> str:
    """Validiert und normalisiert eine WebAuthn-Origin (fail-closed)."""
    from urllib.parse import urlparse

    val = str(raw or "").strip().rstrip("/")
    if (
        not val.startswith(("http://", "https://"))
        or any(c.isspace() or ord(c) < 32 for c in val)
        or val in ("http://", "https://")
    ):
        raise ValueError("Ungueltige Passkey-Origin (WebAuthn fail-closed).")
    parsed = urlparse(val)
    if not parsed.hostname or parsed.path not in ("", "/") or parsed.query or parsed.fragment:
        raise ValueError("Passkey-Origin darf nur Schema, Host und optional Port enthalten.")
    scheme = parsed.scheme.lower()
    host = parsed.hostname.lower()
    port = parsed.port
    if ":" in host:
        host = f"[{host}]"
    if port and not ((scheme == "http" and port == 80) or (scheme == "https" and port == 443)):
        return f"{scheme}://{host}:{port}"
    return f"{scheme}://{host}"


def _parse_identity_entry(entry: str) -> tuple[str, str]:
    """Parst ``origin`` oder ``rp_id=origin`` aus ARCHON_PASSKEY_ORIGINS."""
    from urllib.parse import urlparse

    item = str(entry or "").strip()
    if not item:
        raise ValueError("Leerer Eintrag in ARCHON_PASSKEY_ORIGINS.")
    explicit_rp = ""
    raw_origin = item
    if "=" in item and not item.startswith(("http://", "https://")):
        explicit_rp, raw_origin = item.split("=", 1)
        explicit_rp = explicit_rp.strip().lower()
    origin = _normalize_origin(raw_origin)
    hostname = str(urlparse(origin).hostname or "").strip().lower()
    rp_id = explicit_rp or hostname
    if not rp_id or any(c.isspace() for c in rp_id):
        raise ValueError("Ungueltige RP-ID in ARCHON_PASSKEY_ORIGINS.")
    if hostname != rp_id and not hostname.endswith("." + rp_id):
        raise ValueError(f"RP-ID '{rp_id}' passt nicht zur Origin '{origin}'.")
    return rp_id, origin


def passkey_server_identity() -> tuple[str, str]:
    """R3-04-04/HIGH: RP-ID und erwartete Origin aus serverseitiger SSOT.

    Der clientkontrollierte Host-Header (inkl. ``X-Forwarded-Host``) ist
    niemals eine Vertrauensquelle für WebAuthn. Deployment-spezifische Werte
    kommen ausschließlich aus der Serverkonfiguration; ohne Konfiguration gilt
    der lokale Loopback. Eine ungültige Origin wird deny-closed abgelehnt.
    """
    rp_id = str(os.environ.get("ARCHON_PASSKEY_RP_ID") or "localhost").strip().lower()
    if not rp_id or any(c.isspace() for c in rp_id):
        raise ValueError("Ungueltige ARCHON_PASSKEY_RP_ID (WebAuthn fail-closed).")
    configured = str(os.environ.get("ARCHON_PASSKEY_ORIGIN") or "").strip()
    origin = configured or f"http://{rp_id}"
    if (
        not origin.startswith(("http://", "https://"))
        or any(c.isspace() or ord(c) < 32 for c in origin)
        or origin.rstrip("/") in ("http://", "https://")
    ):
        raise ValueError("Ungueltige ARCHON_PASSKEY_ORIGIN (WebAuthn fail-closed).")
    return rp_id, origin.rstrip("/")


def _normalize_mobile_access_lists(raw_origins: Any, raw_proxies: Any) -> Dict[str, List[str]]:
    """Normalisiert und validiert Listen fuer mobile Origins und vertraute Proxys."""
    clean_origins: List[str] = []
    if isinstance(raw_origins, list):
        for item in raw_origins:
            text = str(item or "").strip()
            if not text:
                continue
            norm = validate_mobile_origin(text)
            if norm not in clean_origins:
                clean_origins.append(norm)
    clean_proxies: List[str] = []
    if isinstance(raw_proxies, list):
        for item in raw_proxies:
            text = str(item or "").strip()
            if not text:
                continue
            norm = validate_trusted_proxy(text)
            if norm not in clean_proxies:
                clean_proxies.append(norm)
    return {"mobile_origins": clean_origins, "trusted_proxies": clean_proxies}


def validate_mobile_origin(raw: str) -> str:
    """Validiert eine mobile Passkey-Origin streng (fail-closed)."""
    from urllib.parse import urlparse

    text = str(raw or "").strip()
    if not text:
        raise ValueError("Leere Adresse ist nicht erlaubt.")
    norm = _normalize_origin(text)
    parsed = urlparse(norm)
    host = str(parsed.hostname or "").strip().lower()
    scheme = str(parsed.scheme or "").strip().lower()
    if host not in _LOCAL_PASSKEY_HOSTS and scheme != "https":
        raise ValueError(
            "Für Adressen außerhalb von localhost ist HTTPS (https://...) zwingend erforderlich."
        )
    _parse_identity_entry(norm)
    return norm


def validate_trusted_proxy(raw: str) -> str:
    """Validiert eine vertraute Proxy-IP oder CIDR-Angabe (fail-closed)."""
    entry = str(raw or "").strip().lower()
    if not entry:
        raise ValueError("Leere Proxy-Adresse ist nicht erlaubt.")
    if entry == "localhost":
        return "localhost"
    try:
        ipaddress.ip_network(entry, strict=False)
    except ValueError as exc:
        raise ValueError(f"Ungültige Proxy-IP oder CIDR-Angabe: '{raw}'.") from exc
    return entry


def _read_mobile_access_from_store(store: Dict[str, Any]) -> Dict[str, List[str]]:
    raw = store.get("mobile_access")
    if not isinstance(raw, dict):
        return {"mobile_origins": [], "trusted_proxies": []}
    raw_origins = raw.get("mobile_origins")
    raw_proxies = raw.get("trusted_proxies")
    if raw_origins is None:
        raw_origins = []
    if raw_proxies is None:
        raw_proxies = []
    if not isinstance(raw_origins, list) or not isinstance(raw_proxies, list):
        raise ValueError("Ungueltiges mobile_access-Format in passkey_hitl.json.")
    return _normalize_mobile_access_lists(raw_origins, raw_proxies)


def get_stored_mobile_access() -> Dict[str, List[str]]:
    """Liest gespeicherte mobile Origins und vertraute Proxys aus passkey_hitl.json."""
    with _LOCK:
        store = _load_store()
    return _read_mobile_access_from_store(store)


def save_mobile_access(
    mobile_origins: List[str],
    trusted_proxies: Optional[List[str]] = None,
) -> Dict[str, List[str]]:
    """Validiert und speichert mobile Zugangsdaten in passkey_hitl.json (niemals .env)."""
    cleaned = _normalize_mobile_access_lists(
        list(mobile_origins or []),
        list(trusted_proxies or []),
    )
    with _LOCK:
        store = _load_store()
        store["mobile_access"] = cleaned
        _save_store(store)
    return cleaned


def is_tailscale_installed() -> bool:
    """Prueft lokal (ohne Secrets/Subprocess), ob ein tailscale-Binary vorhanden ist."""
    if shutil.which("tailscale"):
        return True
    return os.path.isfile(r"C:\Program Files\Tailscale\tailscale.exe")


def build_mobile_access_env_snippet(
    mobile_origins: List[str],
    trusted_proxies: List[str],
) -> str:
    """Erstellt ein fertiges .env-Snippet fuer Docker-/Serverbetrieb."""
    origins: List[str] = ["http://localhost:8501"]
    env_raw = str(os.environ.get("ARCHON_PASSKEY_ORIGINS") or "").strip()
    if env_raw:
        for part in env_raw.split(","):
            item = part.strip()
            if item and item not in origins:
                origins.append(item)
    for origin in mobile_origins:
        if origin and origin not in origins:
            origins.append(origin)
    proxies = [p for p in trusted_proxies if p]
    return "\n".join([
        "ARCHON_BIND_IP=127.0.0.1",
        "ARCHON_DOMAIN=",
        f"ARCHON_PASSKEY_ORIGINS={','.join(origins)}",
        f"ARCHON_TRUSTED_PROXIES={','.join(proxies)}",
    ])


def _append_unique_identities(
    identities: List[tuple[str, str]],
    entries: List[str],
) -> None:
    for entry in entries:
        if not entry.strip():
            continue
        pair = _parse_identity_entry(entry)
        if pair not in identities:
            identities.append(pair)


def passkey_allowed_identities() -> tuple[tuple[str, str], ...]:
    """Feste Server-Allowlist erlaubter (rp_id, origin)-Paare (M1 / Paket 1)."""
    raw = str(os.environ.get("ARCHON_PASSKEY_ORIGINS") or "").strip()
    stored_origins = get_stored_mobile_access()["mobile_origins"]
    if not raw and not stored_origins:
        return (passkey_server_identity(),)
    identities: List[tuple[str, str]] = []
    if (
        not raw
        or os.environ.get("ARCHON_PASSKEY_RP_ID")
        or os.environ.get("ARCHON_PASSKEY_ORIGIN")
    ):
        identities.append(passkey_server_identity())
    if raw:
        _append_unique_identities(identities, raw.split(","))
    if stored_origins:
        _append_unique_identities(identities, stored_origins)
    if not identities:
        raise ValueError("ARCHON_PASSKEY_ORIGINS enthaelt keine gueltige Adresse.")
    return tuple(identities)


def resolve_passkey_identity(
    *,
    origin_header: str = "",
    host_header: str = "",
    scheme: str = "http",
) -> tuple[str, str]:
    """Waehlt eine Identitaet NUR aus der festen Server-Allowlist (fail-closed)."""
    from urllib.parse import urlparse

    allowed = passkey_allowed_identities()
    by_origin = {_normalize_origin(o): (rp, o) for rp, o in allowed}
    raw_origin = str(origin_header or "").strip()
    raw_host = str(host_header or "").strip().lower()

    if raw_origin:
        norm_origin = _normalize_origin(raw_origin)
        matched = by_origin.get(norm_origin)
        if not matched:
            raise ValueError("Unbekannte Passkey-Origin (nicht in ARCHON_PASSKEY_ORIGINS).")
        if raw_host:
            parsed_origin = urlparse(norm_origin)
            origin_host = str(parsed_origin.hostname or "").lower()
            host_only = urlparse(f"http://{raw_host}").hostname or ""
            if host_only.lower() != origin_host:
                raise ValueError("Host-Header passt nicht zur erlaubten Passkey-Origin.")
        return matched

    if raw_host:
        eff_scheme = scheme.lower() if str(scheme).lower() in ("http", "https") else "http"
        cand = _normalize_origin(f"{eff_scheme}://{raw_host}")
        matched = by_origin.get(cand)
        if matched:
            return matched

    raise ValueError("Unbekannte Passkey-Adresse (nicht in ARCHON_PASSKEY_ORIGINS).")


def has_non_local_passkey_identity() -> bool:
    """True, sobald eine Passkey-Adresse ausserhalb von localhost konfiguriert ist."""
    from urllib.parse import urlparse

    has_env = any(
        str(os.environ.get(k) or "").strip()
        for k in ("ARCHON_PASSKEY_ORIGINS", "ARCHON_PASSKEY_ORIGIN", "ARCHON_PASSKEY_RP_ID")
    )
    has_stored = bool(get_stored_mobile_access()["mobile_origins"])
    if not has_env and not has_stored:
        return False
    for rp_id, origin in passkey_allowed_identities():
        host = str(urlparse(origin).hostname or "").strip().lower()
        if rp_id.strip().lower() not in _LOCAL_PASSKEY_HOSTS or host not in _LOCAL_PASSKEY_HOSTS:
            return True
    return False


def trusted_passkey_hosts() -> frozenset[str]:
    """Hosts, die als Proxy-Vermittlung der SSOT-Origin akzeptiert werden."""
    from urllib.parse import urlparse

    hosts = {"localhost", "127.0.0.1", "::1"}
    for rp_id, origin in passkey_allowed_identities():
        hosts.add(rp_id)
        host = urlparse(origin).hostname
        if host:
            hosts.add(str(host).lower())
    hosts.update(
        str(h).strip().lower().split(":")[0]
        for h in os.environ.get("ARCHON_PASSKEY_TRUSTED_HOSTS", "").split(",")
        if h.strip()
    )
    return frozenset(h for h in hosts if h)


def decision_proof_action(typ: str, ref: str) -> str:
    """EINZIGE SSOT fuer die Aktionsbindung von Decision-HITL-Proofs.

    Decide-Endpoint, Gate-Executor und Frontend muessen exakt diesen String
    erzeugen bzw. abfragen. Die historischen Labels bleiben erhalten, damit
    bereits ausgestellte Proofs weiterhin gueltig sind. Eine leere ref_id
    wird abgelehnt (fail-closed): ohne Zielbindung ist kein Proof moeglich.
    """
    rid = str(ref or "").strip()
    if not rid:
        raise ValueError("Entscheidung ohne ref_id — kein HITL-Proof moeglich.")
    prefix = (
        "Gate-Freigabe "
        if str(typ or "").strip() == "permission_gate"
        else "Mission-Freigabe "
    )
    return prefix + rid


def _b64u_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64u_decode(val: str) -> bytes:
    s = str(val or "").strip()
    pad = "=" * ((4 - len(s) % 4) % 4)
    return base64.urlsafe_b64decode(s + pad)


def _load_store() -> Dict[str, Any]:
    if not os.path.exists(PASSKEY_FILE):
        return {"users": {}}
    try:
        with open(PASSKEY_FILE, "r", encoding="utf-8") as fh:
            data = json.load(fh)
    except Exception as exc:
        # C9: Parser-/IO-Fehler duerfen niemals als "kein Passkey noetig"
        # interpretiert werden (HITL-Bypass). Fail-closed.
        _archon_exc_logger.error("[passkey_hitl] Konfiguration nicht lesbar (fail-closed): %s", exc)
        raise RuntimeError("Passkey-HITL-Konfiguration unlesbar — HITL bleibt zwingend erforderlich.") from exc
    if isinstance(data, dict) and isinstance(data.get("users"), dict):
        return data
    _archon_exc_logger.error("[passkey_hitl] Ungueltiges Konfigurationsformat (fail-closed).")
    raise RuntimeError("Passkey-HITL-Konfiguration ungueltig — HITL bleibt zwingend erforderlich.")


def _save_store(data: Dict[str, Any]) -> None:
    os.makedirs(CONFIG_DIR, exist_ok=True)
    tmp = f"{PASSKEY_FILE}.tmp.{os.getpid()}"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=2, ensure_ascii=False)
    os.replace(tmp, PASSKEY_FILE)


def _default_user_entry() -> Dict[str, Any]:
    return {
        "enabled": False,
        "scope": "all",
        "categories": dict(DEFAULT_CATEGORIES),
        "credentials": [],
    }


def get_user_passkey_config(user_id: str) -> Dict[str, Any]:
    uid = str(user_id or "admin").strip() or "admin"
    with _LOCK:
        store = _load_store()
        raw = store["users"].get(uid) or _default_user_entry()
        creds = [
            {
                "id": c.get("id"),
                "label": c.get("label") or "Passkey",
                "alg": c.get("alg", -7),
                "rp_id": c.get("rp_id"),
                "origin": c.get("origin"),
                "created_at": c.get("created_at"),
                "last_used_at": c.get("last_used_at"),
            }
            for c in (raw.get("credentials") or [])
            if isinstance(c, dict) and c.get("id")
        ]
        cats = dict(DEFAULT_CATEGORIES)
        if isinstance(raw.get("categories"), dict):
            for k in cats:
                if k in raw["categories"]:
                    cats[k] = bool(raw["categories"][k])
        return {
            "user_id": uid,
            "enabled": bool(raw.get("enabled", False)),
            "scope": "selected" if raw.get("scope") == "selected" else "all",
            "categories": cats,
            "credentials": creds,
            "has_credentials": len(creds) > 0,
        }


def update_user_passkey_config(
    user_id: str,
    *,
    enabled: Optional[bool] = None,
    scope: Optional[str] = None,
    categories: Optional[Dict[str, bool]] = None,
) -> Dict[str, Any]:
    uid = str(user_id or "admin").strip() or "admin"
    with _LOCK:
        store = _load_store()
        entry = store["users"].setdefault(uid, _default_user_entry())
        if enabled is not None:
            entry["enabled"] = bool(enabled)
        if scope in ("all", "selected"):
            entry["scope"] = scope
        if isinstance(categories, dict):
            cats = entry.setdefault("categories", dict(DEFAULT_CATEGORIES))
            for k in DEFAULT_CATEGORIES:
                if k in categories:
                    cats[k] = bool(categories[k])
        _save_store(store)
    return get_user_passkey_config(uid)


def is_passkey_required(user_id: str, category: str = "all") -> bool:
    try:
        cfg = get_user_passkey_config(user_id)
    except Exception as exc:
        # C9: bei jeder Unklarheit (inkl. Parse-Fehler) HITL verlangen.
        _archon_exc_logger.error("[passkey_hitl] Passkey-Pruefung fehlgeschlagen (fail-closed): %s", exc)
        return True
    cat = str(category).strip().lower()
    if not cfg["enabled"] or not cfg["has_credentials"]:
        if cat in _HIGH_RISK_CATEGORIES:
            # Audit D04/HIGH: fail-closed. Ohne Credentials darf keine
            # Hochrisiko-Freigabe (system / destructive_actions / payments)
            # ohne Step-up durchgehen. Der Aufrufer antwortet 403/503 mit
            # PASSKEY_REGISTRATION_HINT. WICHTIG: gilt NICHT fuer die
            # Registrierungs-Routen — diese rufen diese Funktion nie auf.
            _archon_exc_logger.warning(
                "[passkey_hitl] Hochrisiko-Kategorie '%s' fuer '%s' ohne registrierte "
                "Credentials — HITL hart erforderlich (fail-closed). "
                "Registrierung: /api/auth/passkey/register/options",
                cat, user_id,
            )
            return True
        return False
    if cfg["scope"] == "all":
        return True
    # Hochrisiko ist niemals von einer (evtl. fehlenden) Kategorie-Flag
    # abhaengig — sonst Fail-Open durch Weglassen des Keys.
    if cat in _HIGH_RISK_CATEGORIES:
        return True
    return bool(cfg["categories"].get(cat, False))


def is_disable_protected(user_id: str) -> bool:
    """Braucht das Ausschalten der Passkey-Pflicht einen Passkey-Nachweis?

    Ohne hinterlegten Passkey kann niemand einen Nachweis erbringen, und der
    Schalter hat dann auch keine Wirkung: ``is_passkey_required`` antwortet
    ohne Passkey ein- wie ausgeschaltet gleich, Hochrisiko bleibt gesperrt.
    Eine unlesbare Konfiguration gilt als geschuetzt.
    """
    try:
        cfg = get_user_passkey_config(user_id)
    except Exception:
        return True
    return bool(cfg["has_credentials"]) and is_passkey_required(user_id, "system")


def is_additional_passkey_registration_protected(user_id: str) -> bool:
    """Nur fuer die REGISTRIERUNG EINES WEITEREN Passkeys.

    Bewusst KEIN Aufruf von is_passkey_required(): die Erstregistrierung
    (keine Credentials) bleibt immer moeglich. Ein Step-up wird nur verlangt,
    wenn bereits ein aktivierter Passkey existiert.
    """
    try:
        cfg = get_user_passkey_config(user_id)
    except Exception:
        return True  # unlesbare Config -> kein weiterer Passkey ohne Proof
    return bool(cfg["enabled"] and cfg["has_credentials"])


_MAX_PENDING_ENTRIES = 1024


def _cleanup_challenges() -> None:
    now = time.time()
    expired = [k for k, v in _CHALLENGES.items() if now - v.get("created_ts", 0) > _CHALLENGE_TTL_SECONDS]
    for k in expired:
        _CHALLENGES.pop(k, None)
    if len(_CHALLENGES) >= _MAX_PENDING_ENTRIES:
        oldest = sorted(_CHALLENGES.items(), key=lambda kv: float(kv[1].get("created_ts", 0)))
        for k, _ in oldest[: max(1, len(_CHALLENGES) - _MAX_PENDING_ENTRIES + 1)]:
            _CHALLENGES.pop(k, None)
    expired_proofs = [k for k, v in _PROOF_TOKENS.items() if now - v.get("created_ts", 0) > _PROOF_TTL_SECONDS]
    for k in expired_proofs:
        _PROOF_TOKENS.pop(k, None)
    if len(_PROOF_TOKENS) >= _MAX_PENDING_ENTRIES:
        oldest_p = sorted(_PROOF_TOKENS.items(), key=lambda kv: float(kv[1].get("created_ts", 0)))
        for k, _ in oldest_p[: max(1, len(_PROOF_TOKENS) - _MAX_PENDING_ENTRIES + 1)]:
            _PROOF_TOKENS.pop(k, None)


def _content_hash_matches(bound: str, expected: str) -> bool:
    want = str(expected or "").strip().lower()
    have = str(bound or "").strip().lower()
    if not want:
        return True
    if not have:
        return False
    return hmac.compare_digest(have, want)


def check_hitl_proof_content_hash(token: Optional[str], expected_content_hash: str) -> bool:
    """Prueft ohne Verbrauch, ob ein Proof-Token zu `expected_content_hash` passt (fail-closed)."""
    want = str(expected_content_hash or "").strip().lower()
    raw = str(token or "").strip()
    if not want or not raw:
        return False
    with _LOCK:
        _cleanup_challenges()
        entry = _PROOF_TOKENS.get(raw)
        if not entry:
            return False
        bound = str(entry.get("content_hash") or "").strip().lower()
        if not bound:
            _PROOF_TOKENS.pop(raw, None)
            return False
        if hmac.compare_digest(bound, want):
            return True
        _PROOF_TOKENS.pop(raw, None)
    _archon_exc_logger.warning("[passkey_hitl] Proof content_hash mismatch — verworfen.")
    return False


def consume_hitl_proof_token(
    token: Optional[str],
    user_id: str,
    category: str = "all",
    action: str = "",
    resource: str = "",
    *,
    consume: bool = True,
    content_hash: str = "",
) -> bool:
    """Prueft und verbraucht ein Einmal-Passkey-Proof-Token.

    C8 (Audit 23.11.2026): Fuer hochriskante Kategorien (payments, system,
    destructive_actions) ist die Bindung an ``action`` und ``resource``
    ZWINGEND. Ein Proof ohne oder mit abweichender Zielangabe wird abgelehnt —
    sonst konnte ein Proof fuer Zahlung A beliebige Zahlung B freigeben.

    ``consume=False`` (Audit A, HITL-Bypass): nur PRUEFEN, nicht aus dem Store
    entfernen. Der Decision-Followup muss denselben Proof unverbraucht an den
    Gate-Endpoint weiterleiten, wo er genau einmal konsumiert wird. Ohne diese
    Option wuerde eine Vorab-Pruefung den Proof verbrauchen und die Weiterleitung
    scheitern lassen (oder einen Bypass erzwingen).
    """
    raw = str(token or "").strip()
    if not raw:
        return False
    uid = str(user_id or "admin").strip() or "admin"
    with _LOCK:
        _cleanup_challenges()
        entry = _PROOF_TOKENS.pop(raw, None) if consume else _PROOF_TOKENS.get(raw)
    if not entry:
        return False
    if entry.get("user_id") != uid:
        return False
    token_cat = str(entry.get("category") or "all")
    if category != "all" and token_cat not in ("all", category):
        return False
    if category in _HIGH_RISK_CATEGORIES and not entry.get("uv_verified"):
        return False

    bound_action = str(entry.get("action") or entry.get("action_label") or "")
    bound_resource = str(entry.get("resource") or "")
    want_action = str(action or "").strip()
    want_resource = str(resource or "").strip()
    if category in _HIGH_RISK_CATEGORIES:
        # Fail-closed: bei kritischen Aktionen ist ein ungebundener Proof kein
        # gueltiger Proof. Beide Seiten (Ausstellung und Verbrauch) muessen die
        # exakt gleichen Werte liefern.
        if not want_action or not bound_action or not hmac.compare_digest(want_action, bound_action):
            _archon_exc_logger.warning("[passkey_hitl] Proof-Action fehlt oder stimmt nicht — abgelehnt.")
            return False
        # Fail-closed: wenn entweder der Verbrauchs-Pfad oder der Proof eine
        # Ressource verlangt/bindet, muessen BEIDE vorhanden und identisch sein.
        if (bound_resource or want_resource) and (
            not bound_resource or not want_resource or not hmac.compare_digest(want_resource, bound_resource)
        ):
            _archon_exc_logger.warning("[passkey_hitl] Proof-Resource fehlt oder stimmt nicht — abgelehnt.")
            return False
    else:
        if want_action and (not bound_action or not hmac.compare_digest(want_action, bound_action)):
            _archon_exc_logger.warning("[passkey_hitl] Proof-Action mismatch — abgelehnt.")
            return False
        if want_resource and (not bound_resource or not hmac.compare_digest(want_resource, bound_resource)):
            _archon_exc_logger.warning("[passkey_hitl] Proof-Resource mismatch — abgelehnt.")
            return False
    if content_hash and not _content_hash_matches(str(entry.get("content_hash") or ""), content_hash):
        _archon_exc_logger.warning("[passkey_hitl] Proof-Content-Hash mismatch — abgelehnt.")
        return False
    return True


def _hardware_allowlist() -> set[str]:
    """Freigegebene Bauarten (AAGUID) aus ``ARCHON_PASSKEY_AAGUID_ALLOWLIST``.

    Mit Liste gilt der strenge Betrieb: nur Schluessel mit geprueftem
    Herstellernachweis und Zaehler. Ohne Liste sind normale Passkeys (Windows
    Hello, Handy, Passwortmanager) zugelassen (Entscheidung vom 29.12.2026).
    """
    return {
        s.strip().lower().replace("-", "")
        for s in os.environ.get("ARCHON_PASSKEY_AAGUID_ALLOWLIST", "").split(",") if s.strip()
    }


def create_registration_options(user_id: str, username: str, rp_id: str) -> Dict[str, Any]:
    uid = str(user_id or "admin").strip() or "admin"
    challenge_bytes = secrets.token_bytes(32)
    challenge_b64 = _b64u_encode(challenge_bytes)
    with _LOCK:
        _cleanup_challenges()
        _CHALLENGES[challenge_b64] = {
            "kind": "register",
            "user_id": uid,
            "rp_id": rp_id,
            "created_ts": time.time(),
        }
        store = _load_store()
        existing = (store["users"].get(uid) or {}).get("credentials") or []
        exclude = [
            {"type": "public-key", "id": c["id"]}
            for c in existing
            if c.get("id") and (not c.get("rp_id") or c.get("rp_id") == rp_id)
        ]

    return {
        "challenge": challenge_b64,
        "rp": {"name": "Archon OS", "id": rp_id},
        "user": {
            "id": _b64u_encode(uid.encode("utf-8")),
            "name": username or uid,
            "displayName": username or uid,
        },
        "pubKeyCredParams": [
            {"type": "public-key", "alg": -7},    # ES256
            {"type": "public-key", "alg": -257},  # RS256
        ],
        "timeout": 60000,
        # Audit D04/MED: im strengen Betrieb ist der Herstellernachweis Pflicht.
        # Ohne Liste wird er nicht angefragt, weil ihn niemand auswertet.
        "attestation": "direct" if _hardware_allowlist() else "none",
        "excludeCredentials": exclude,
        "authenticatorSelection": {
            "residentKey": "preferred",
            "userVerification": "required",
        },
    }


def _attestation_format(attestation_object_b64: str) -> str:
    """Liest das fmt-Feld des CBOR-Attestation-Objects (ohne hartes cbor2-Requirement)."""
    raw = _b64u_decode(attestation_object_b64)
    if not raw:
        return ""
    try:
        import cbor2
        data = cbor2.loads(raw)
        if isinstance(data, dict):
            return str(data.get("fmt") or "").strip().lower()
    except Exception:
        pass
    # Minimal-Fallback: CBOR-Text 'fmt' gefolgt vom Format-String.
    for candidate in (b"fmt",):
        idx = raw.find(candidate)
        if idx >= 0:
            tail = raw[idx + len(candidate):idx + len(candidate) + 40]
            for fmt in (b"packed", b"fido-u2f", b"tpm", b"android-key", b"android-safetynet", b"apple", b"none"):
                pos = tail.find(fmt)
                if pos >= 0:
                    return fmt.decode("ascii")
    return ""


_FIDO_AAGUID_OID = "1.3.6.1.4.1.45724.1.1.4"


def _cbor_loads_prefix(raw: bytes, start: int = 0) -> Tuple[Any, int]:
    """Minimaler, abgesicherter CBOR-Reader fuer WebAuthn-Objekte und COSE-Keys."""
    pos = start

    def _take(size: int) -> bytes:
        nonlocal pos
        if size < 0 or pos + size > len(raw):
            raise ValueError("Attestation-CBOR ungueltig (Laenge ausserhalb des Objekts).")
        chunk = raw[pos:pos + size]
        pos += size
        return chunk

    def _head() -> Tuple[int, int]:
        major, extra = divmod(_take(1)[0], 32)
        if extra < 24:
            return major, extra
        if extra == 24:
            return major, int.from_bytes(_take(1), "big")
        if extra == 25:
            return major, int.from_bytes(_take(2), "big")
        if extra == 26:
            return major, int.from_bytes(_take(4), "big")
        if extra == 27:
            return major, int.from_bytes(_take(8), "big")
        raise ValueError("Attestation-CBOR ungueltig (Additional Info).")

    def _value(depth: int = 0) -> Any:
        if depth > 8:
            raise ValueError("Attestation-CBOR zu tief verschachtelt.")
        major, size = _head()
        if size > len(raw):
            raise ValueError("Attestation-CBOR ungueltig (Container zu gross).")
        if major == 0:
            return size
        if major == 1:
            return -1 - size
        if major == 2:
            return _take(size)
        if major == 3:
            return _take(size).decode("utf-8")
        if major == 4:
            return [_value(depth + 1) for _ in range(size)]
        if major == 5:
            out: Dict[Any, Any] = {}
            for _ in range(size):
                key = _value(depth + 1)
                out[key if isinstance(key, (str, int, bytes)) else str(key)] = _value(depth + 1)
            return out
        if major == 7:
            if size == 20:
                return False
            if size == 21:
                return True
            if size == 22:
                return None
        raise ValueError("Attestation-CBOR ungueltig (unbekannter Typ).")

    parsed = _value()
    return parsed, pos


def _cbor_loads(raw: bytes) -> Any:
    """Minimaler, abgesicherter CBOR-Reader fuer attestationObject (ohne cbor2-Pflicht).

    Unterstuetzt Integers, Byte-/Textstrings, Arrays, Maps und die Boolean-
    Konstanten — genau der Teil, den WebAuthn fuer attStmt benoetigt. Jede
    ungueltige Laengenangabe oder jeder Rest byte fuehrt zum Abbruch.
    """
    parsed, pos = _cbor_loads_prefix(raw, 0)
    if pos != len(raw):
        raise ValueError("Attestation-CBOR ungueltig (nachgelagerte Bytes).")
    return parsed


def _cose_key_to_spki(cose_key: Any) -> Tuple[bytes, int]:
    """Konvertiert einen WebAuthn-COSE-Key (EC2 P-256 oder RSA) in DER-SPKI."""
    if not isinstance(cose_key, dict):
        raise ValueError("COSE-Public-Key in authenticatorData ist keine CBOR-Map.")
    kty = cose_key.get(1)
    alg = cose_key.get(3)
    if kty == 2 and alg == -7:
        if cose_key.get(-1) != 1:
            raise ValueError("Nicht unterstuetzte EC2-Kurve im COSE-Key (nur P-256).")
        x_raw = cose_key.get(-2)
        y_raw = cose_key.get(-3)
        if not isinstance(x_raw, (bytes, bytearray)) or not isinstance(y_raw, (bytes, bytearray)):
            raise ValueError("EC2-Koordinaten im COSE-Key fehlen.")
        if len(x_raw) != 32 or len(y_raw) != 32:
            raise ValueError("EC2-Koordinaten im COSE-Key haben ungueltige Laenge.")
        pub_ec = ec.EllipticCurvePublicNumbers(
            int.from_bytes(x_raw, "big"),
            int.from_bytes(y_raw, "big"),
            ec.SECP256R1(),
        ).public_key()
        return (
            pub_ec.public_bytes(
                serialization.Encoding.DER,
                serialization.PublicFormat.SubjectPublicKeyInfo,
            ),
            -7,
        )
    if kty == 3 and alg in (-257, -65535):
        n_raw = cose_key.get(-1)
        e_raw = cose_key.get(-2)
        if not isinstance(n_raw, (bytes, bytearray)) or not isinstance(e_raw, (bytes, bytearray)):
            raise ValueError("RSA-Parameter im COSE-Key fehlen.")
        n_int = int.from_bytes(n_raw, "big")
        e_int = int.from_bytes(e_raw, "big")
        if n_int.bit_length() < 2048 or e_int < 3:
            raise ValueError("RSA-COSE-Key ist zu schwach oder ungueltig.")
        pub_rsa = rsa.RSAPublicNumbers(e_int, n_int).public_key()
        return (
            pub_rsa.public_bytes(
                serialization.Encoding.DER,
                serialization.PublicFormat.SubjectPublicKeyInfo,
            ),
            int(alg),
        )
    raise ValueError("Nicht unterstuetzter COSE-Schluesseltyp in authenticatorData.")


def _parse_attested_credential_data(auth_data: bytes) -> Dict[str, Any]:
    """Extrahiert und validiert attestedCredentialData aus authenticatorData (WebAuthn §6.5.1)."""
    if len(auth_data) < 55:
        raise ValueError(
            "authenticatorData bei Registrierung zwingend erforderlich "
            "(attestedCredentialData unvollstaendig)."
        )
    flags = auth_data[32]
    if not (flags & 0x40):  # AT
        raise ValueError("Attested-Credential-Data-Flag (AT) fehlt in authenticatorData.")
    aaguid = auth_data[37:53]
    cred_id_len = int.from_bytes(auth_data[53:55], "big")
    if cred_id_len <= 0 or 55 + cred_id_len >= len(auth_data):
        raise ValueError("credentialIdLength in authenticatorData ungueltig.")
    cred_id_bytes = auth_data[55 : 55 + cred_id_len]
    cose_offset = 55 + cred_id_len
    cose_key, next_pos = _cbor_loads_prefix(auth_data, cose_offset)
    if not (flags & 0x80) and next_pos != len(auth_data):
        raise ValueError("Nachgelagerte Bytes in authenticatorData ohne Extension-Flag.")
    spki_der, cose_alg = _cose_key_to_spki(cose_key)
    return {
        "aaguid": aaguid,
        "credential_id_bytes": cred_id_bytes,
        "spki_der": spki_der,
        "alg": cose_alg,
    }


def _credential_id_matches(client_credential_id: str, attested_cred_bytes: bytes) -> bool:
    """Vergleicht die uebermittelte credential_id mit den Bytes aus authenticatorData."""
    if not client_credential_id:
        return False
    try:
        decoded = _b64u_decode(client_credential_id)
        if decoded and hmac.compare_digest(decoded, attested_cred_bytes):
            return True
    except Exception:
        pass
    return hmac.compare_digest(client_credential_id.encode("utf-8"), attested_cred_bytes)


def _load_trusted_attestation_cas() -> List[Any]:
    """Laedt vertrauenswuerdige Root-/MDS-CA-Zertifikate (PEM) fuer x5c-Verifikation."""
    from cryptography import x509

    pem_chunks: List[bytes] = []
    ca_file = (os.environ.get("ARCHON_PASSKEY_ATTESTATION_CA_FILE") or "").strip()
    if ca_file:
        with open(ca_file, "rb") as handle:
            pem_chunks.append(handle.read())
    ca_pem = (os.environ.get("ARCHON_PASSKEY_ATTESTATION_CA_PEM") or "").strip()
    if ca_pem:
        pem_chunks.append(ca_pem.encode("utf-8"))
    certs: List[Any] = []
    for chunk in pem_chunks:
        if not chunk.strip():
            continue
        if hasattr(x509, "load_pem_x509_certificates"):
            certs.extend(x509.load_pem_x509_certificates(chunk))
        else:
            certs.append(x509.load_pem_x509_certificate(chunk))
    return certs


def _cert_time_bounds(cert: Any) -> Tuple[datetime.datetime, datetime.datetime]:
    nb = getattr(cert, "not_valid_before_utc", None) or cert.not_valid_before.replace(tzinfo=datetime.timezone.utc)
    na = getattr(cert, "not_valid_after_utc", None) or cert.not_valid_after.replace(tzinfo=datetime.timezone.utc)
    return nb, na


def _verify_leaf_aaguid_extension(leaf: Any, aaguid_bytes: bytes) -> None:
    from cryptography import x509
    from cryptography.x509.oid import ObjectIdentifier

    try:
        ext = leaf.extensions.get_extension_for_oid(ObjectIdentifier(_FIDO_AAGUID_OID))
    except x509.ExtensionNotFound:
        return
    raw_val = bytes(getattr(ext.value, "value", b""))
    if len(raw_val) == 18 and raw_val[0] == 0x04 and raw_val[1] == 0x10:
        cert_aaguid = raw_val[2:18]
    elif len(raw_val) == 16:
        cert_aaguid = raw_val
    else:
        raise ValueError("Attestation-AAGUID-Extension (OID) hat ungueltiges Format.")
    if not hmac.compare_digest(cert_aaguid, aaguid_bytes):
        raise ValueError("Attestation-Zertifikat-AAGUID stimmt nicht mit authenticatorData ueberein.")


def _verify_chain_against_trusted_cas(top: Any, trusted_cas: List[Any], now: datetime.datetime) -> None:
    for ca in trusted_cas:
        ca_nb, ca_na = _cert_time_bounds(ca)
        if now < ca_nb or now > ca_na:
            continue
        try:
            if top.fingerprint(hashes.SHA256()) == ca.fingerprint(hashes.SHA256()):
                return
            top.verify_directly_issued_by(ca)
            return
        except Exception:
            continue
    raise ValueError("Attestation-Zertifikatskette stammt von keiner vertrauenswuerdigen CA.")


def _verify_x5c_chain(chain: List[Any], aaguid_bytes: bytes) -> Tuple[Any, bool]:
    """Prueft x5c-Leaf-Zertifikat, Zeitfenster, AAGUID-OID, Kette und CA-Anker (K-01)."""
    from cryptography import x509

    certs = [x509.load_der_x509_certificate(bytes(raw)) for raw in chain if isinstance(raw, (bytes, bytearray))]
    if not certs or len(certs) != len(chain):
        raise ValueError("Attestation-Zertifikatskette (x5c) enthaelt ungueltige Eintraege.")

    now = datetime.datetime.now(datetime.timezone.utc)
    for idx, cert in enumerate(certs):
        if cert.version != x509.Version.v3:
            raise ValueError("Attestation-Zertifikat muss X.509 v3 sein.")
        nb, na = _cert_time_bounds(cert)
        if now < nb or now > na:
            raise ValueError("Attestation-Zertifikat ist abgelaufen oder noch nicht gueltig.")
        try:
            bc = cert.extensions.get_extension_for_class(x509.BasicConstraints).value
        except x509.ExtensionNotFound:
            bc = None
        if idx == 0 and bc is not None and bc.ca:
            raise ValueError("Attestation-Leaf-Zertifikat darf kein CA-Zertifikat sein.")
        if idx > 0 and (bc is None or not bc.ca):
            raise ValueError("Zwischenzertifikat in x5c hat kein BasicConstraints CA=True.")

    leaf = certs[0]
    _verify_leaf_aaguid_extension(leaf, aaguid_bytes)
    for idx in range(len(certs) - 1):
        try:
            certs[idx].verify_directly_issued_by(certs[idx + 1])
        except Exception as exc:
            raise ValueError("Attestation-Zertifikatskette (x5c) ist ungueltig.") from exc

    trusted_cas = _load_trusted_attestation_cas()
    if not trusted_cas:
        return leaf, False
    _verify_chain_against_trusted_cas(certs[-1], trusted_cas, now)
    return leaf, True


def _verify_attestation_statement(
    *,
    attestation_object_b64: str,
    client_raw: bytes,
    auth_data: bytes,
    spki_bytes: bytes,
) -> Dict[str, Any]:
    """Prueft das Attestation-Statement kryptografisch (Welle F1c / F04-06 / WP-3 K-01).

    Self-Attestation (packed ohne x5c) prueft den Schluesselbesitz kryptografisch,
    gilt aber NICHT als Herkunftsnachweis fuer hardware_key_only (verified=False).
    Hardware-Attestation (verified=True) erfordert eine gueltige x5c-Kette bis zu
    einer konfigurierten vertrauenswuerdigen CA.
    """
    raw = _b64u_decode(attestation_object_b64)
    if not raw:
        raise ValueError("Attestation-Statement fehlt (attestationObject leer).")
    obj = _cbor_loads(raw)
    if not isinstance(obj, dict):
        raise ValueError("Attestation-Objekt ist kein CBOR-Map.")
    fmt = str(obj.get("fmt") or "").strip().lower()
    statement = obj.get("attStmt")
    embedded = obj.get("authData")
    if not isinstance(embedded, (bytes, bytearray)) or not hmac.compare_digest(bytes(embedded), auth_data):
        raise ValueError(
            "Attestation-authData weicht vom uebermittelten authenticatorData ab."
        )
    if not isinstance(statement, dict):
        raise ValueError("Attestation-Statement fehlt oder ist ungueltig.")
    signature = statement.get("sig")
    if not isinstance(signature, (bytes, bytearray)) or not signature:
        raise ValueError("Attestation-Signatur fehlt.")
    alg = statement.get("alg")
    signed_bytes = auth_data + hashlib.sha256(client_raw).digest()

    def _verify_with(public_key: Any) -> None:
        try:
            if alg == -7 and isinstance(public_key, ec.EllipticCurvePublicKey):
                public_key.verify(bytes(signature), signed_bytes, ec.ECDSA(hashes.SHA256()))
                return
            if alg in (-257, -65535) and isinstance(public_key, rsa.RSAPublicKey):
                public_key.verify(
                    bytes(signature), signed_bytes, padding.PKCS1v15(), hashes.SHA256()
                )
                return
        except Exception as exc:
            # Ein manipuliertes Statement muss als Registrierungsablehnung
            # (ValueError) sichtbar werden, nicht als kryptografische 500.
            raise ValueError("Attestation-Signatur ungueltig (fail-closed).") from exc
        raise ValueError("Attestation-Algorithmus wird nicht unterstuetzt (fail-closed).")

    if fmt == "packed":
        chain = statement.get("x5c")
        if isinstance(chain, list) and chain:
            leaf, ca_anchored = _verify_x5c_chain(chain, auth_data[37:53])
            _verify_with(leaf.public_key())
            return {
                "fmt": fmt,
                "verified": ca_anchored,
                "mode": "attestation_certificate" if ca_anchored else "attestation_certificate_unanchored",
            }
        _verify_with(serialization.load_der_public_key(spki_bytes))
        return {"fmt": fmt, "verified": False, "mode": "self_attestation"}

    raise ValueError(
        f"Attestation-Format '{fmt or 'unbekannt'}' ist nicht kryptografisch verifizierbar."
    )


def _registration_origin(expected_origin: Optional[str], client_data: Dict[str, Any]) -> str:
    raw = expected_origin if expected_origin else client_data.get("origin")
    return str(raw or "").strip().rstrip("/")


def _bind_registration_spki(
    public_key_spki_b64: str, alg: int, attested: Dict[str, Any]
) -> Tuple[bytes, str]:
    attested_spki = bytes(attested["spki_der"])
    if public_key_spki_b64:
        spki_bytes = _b64u_decode(public_key_spki_b64)
        serialization.load_der_public_key(spki_bytes)
        if not hmac.compare_digest(spki_bytes, attested_spki):
            raise ValueError("Attestation: public_key_spki_b64 weicht vom COSE-Schluessel in authenticatorData ab.")
    else:
        spki_bytes = attested_spki
        public_key_spki_b64 = _b64u_encode(attested_spki)
    if int(alg) != int(attested["alg"]):
        raise ValueError("Attestation: Algorithmus weicht vom COSE-Schluessel in authenticatorData ab.")
    return spki_bytes, public_key_spki_b64


def _verify_registration_auth_data(auth_data: bytes, expected_rp_id: str) -> Tuple[Dict[str, Any], str]:
    if len(auth_data) < 53:
        raise ValueError(
            "authenticatorData bei Registrierung zwingend erforderlich "
            "(mind. 53 Byte inkl. AAGUID)."
        )
    if auth_data[:32] != hashlib.sha256(expected_rp_id.encode("utf-8")).digest():
        raise ValueError("rpIdHash stimmt bei Registrierung nicht ueberein.")
    flags = auth_data[32]
    if not (flags & 0x01):  # UP
        raise ValueError("User-Presence-Flag fehlt bei Registrierung.")
    if not (flags & 0x04):  # UV
        raise ValueError("User-Verification-Flag fehlt bei Registrierung (Attestation).")
    attested = _parse_attested_credential_data(auth_data)
    return attested, bytes(attested["aaguid"]).hex()


def verify_and_store_registration(
    *,
    user_id: str,
    credential_id: str,
    client_data_b64: str,
    public_key_spki_b64: str,
    alg: int = -7,
    label: str = "Passkey",
    expected_origin: Optional[str] = None,
    authenticator_data_b64: str = "",
    attestation_object_b64: str = "",
) -> Dict[str, Any]:
    uid = str(user_id or "admin").strip() or "admin"
    client_raw = _b64u_decode(client_data_b64)
    client_data = json.loads(client_raw.decode("utf-8"))
    if client_data.get("type") != "webauthn.create":
        raise ValueError("Ungueltiger clientData.type fuer Registrierung.")

    challenge_b64 = client_data.get("challenge") or ""
    with _LOCK:
        _cleanup_challenges()
        ch = _CHALLENGES.pop(challenge_b64, None)
    if not ch or ch.get("kind") != "register" or ch.get("user_id") != uid:
        raise ValueError("Registrierungs-Challenge abgelaufen oder ungueltig.")
    if expected_origin and client_data.get("origin") != expected_origin:
        raise ValueError("Origin stimmt nicht ueberein.")

    auth_data = _b64u_decode(authenticator_data_b64)
    attested, aaguid = _verify_registration_auth_data(auth_data, str(ch["rp_id"]))
    allowlist = _hardware_allowlist()
    if allowlist and aaguid not in allowlist:
        raise ValueError("AAGUID des Authenticators ist nicht auf der Allowlist.")

    att_fmt = _attestation_format(attestation_object_b64)
    legacy_none = os.environ.get("ARCHON_PASSKEY_ALLOW_ATTESTATION_NONE", "").strip().lower() in ("1", "true", "yes")
    if not att_fmt or (att_fmt == "none" and allowlist):
        if not legacy_none:
            raise ValueError(
                "Attestation-Statement zwingend erforderlich (fmt != none). "
                "Bitte attestationObject des Authenticators uebermitteln."
            )
        try:
            from backend.audit_log import chained_audit_log
            chained_audit_log.record_event(
                category="security", action="passkey_attestation_none_break_glass",
                agent_id=uid, payload={"user_id": uid, "aaguid": aaguid, "reason": "legacy_break_glass"},
            )
        except Exception as exc:
            _archon_exc_logger.error("[passkey_hitl] Break-Glass-Audit nicht schreibbar: %s", exc)
            if _audit_strict():
                raise RuntimeError("audit_write_failed") from exc

    spki_bytes, public_key_spki_b64 = _bind_registration_spki(public_key_spki_b64, alg, attested)

    att_verified = False
    att_mode = "none"
    if att_fmt and att_fmt != "none":
        proof = _verify_attestation_statement(
            attestation_object_b64=attestation_object_b64,
            client_raw=client_raw,
            auth_data=auth_data,
            spki_bytes=spki_bytes,
        )
        att_verified = bool(proof["verified"])
        att_mode = str(proof.get("mode") or "unknown")
    if not _credential_id_matches(credential_id, bytes(attested["credential_id_bytes"])):
        raise ValueError("Attestation: credential_id weicht von authenticatorData.attestedCredentialData ab.")

    now_iso = datetime.datetime.now().isoformat()
    with _LOCK:
        store = _load_store()
        entry = store["users"].setdefault(uid, _default_user_entry())
        creds = [c for c in (entry.get("credentials") or []) if c.get("id") != credential_id]
        creds.append({
            "id": credential_id,
            "label": str(label or "Passkey")[:64],
            "public_key_spki_b64": public_key_spki_b64,
            "alg": int(alg),
            "rp_id": str(ch["rp_id"]).strip().lower(),
            "origin": _registration_origin(expected_origin, client_data),
            # Audit D04/MED: Attestation-Nachweis mitfuehren.
            "aaguid": aaguid,
            "attestation_fmt": att_fmt or "none_break_glass",
            "attestation_mode": att_mode,
            # F1c/F04-06 + WP-3 K-01: Nur CA-verifizierte Hardware-Statements.
            "attestation_verified": att_verified,
            "sign_count": 0,
            "created_at": now_iso,
            "last_used_at": None,
        })
        entry["credentials"] = creds
        _save_store(store)
    return get_user_passkey_config(uid)


def delete_user_credential(user_id: str, credential_id: str) -> Dict[str, Any]:
    uid = str(user_id or "admin").strip() or "admin"
    with _LOCK:
        store = _load_store()
        entry = store["users"].setdefault(uid, _default_user_entry())
        entry["credentials"] = [c for c in (entry.get("credentials") or []) if c.get("id") != credential_id]
        _save_store(store)
    return get_user_passkey_config(uid)


def is_trusted_hardware_credential(user_id: str, credential_id: str) -> bool:
    """True nur fuer Schluessel mit geprueftem Herkunftsnachweis und freigegebener Bauart.

    Die Angabe ``authenticatorAttachment`` kommt vom Browser und beweist nichts.
    Massgeblich sind der bei der Registrierung verifizierte Nachweis und die
    AAGUID aus ``ARCHON_PASSKEY_AAGUID_ALLOWLIST``. Ohne Liste gilt: nein.
    """
    allowlist = _hardware_allowlist()
    uid = str(user_id or "admin").strip() or "admin"
    with _LOCK:
        entry = _load_store()["users"].get(uid) or {}
    cred = next((c for c in (entry.get("credentials") or []) if c.get("id") == credential_id), None)
    if not cred or not cred.get("attestation_verified"):
        return False
    return str(cred.get("aaguid") or "").strip().lower().replace("-", "") in allowlist


def _credential_matches_identity(
    cred: Dict[str, Any],
    rp_id: str,
    expected_origin: Optional[str] = None,
) -> bool:
    """Prueft, ob ein gespeicherter Passkey zur angeforderten Adresse passt."""
    want_rp = str(rp_id or "").strip().lower()
    want_origin = str(expected_origin or "").strip().rstrip("/")
    cred_rp = str(cred.get("rp_id") or "").strip().lower()
    cred_origin = str(cred.get("origin") or "").strip().rstrip("/")
    if not cred_rp and not cred_origin:
        # Legacy-Passkey ohne gespeicherte Adresse: nur auf der Standard-RP-ID gueltig.
        try:
            default_rp, _ = passkey_server_identity()
        except ValueError:
            return False
        return want_rp == default_rp
    if cred_rp and cred_rp != want_rp:
        return False
    if cred_origin and want_origin and cred_origin.lower() != want_origin.lower():
        return False
    return True


def _build_hitl_challenge(
    rp_id: str,
    uid: str,
    action_label: str,
    resource: str,
    content_hash: str,
    challenge_b64: str = "",
) -> str:
    if challenge_b64:
        return challenge_b64
    ch_hash = str(content_hash or "").strip().lower()
    if not ch_hash:
        return _b64u_encode(secrets.token_bytes(32))
    nonce = secrets.token_bytes(16)
    seed = f"{rp_id}|{uid}|{action_label}|{resource}|{ch_hash}|".encode("utf-8") + nonce
    return _b64u_encode(hashlib.sha256(seed).digest())


def create_hitl_assertion_options(
    user_id: str,
    rp_id: str,
    category: str = "all",
    action_label: str = "",
    resource: str = "",
    *,
    challenge_b64: str = "",
    expected_origin: Optional[str] = None,
    content_hash: str = "",
) -> Dict[str, Any]:
    """Erzeugt die Assertion-Optionen; ``challenge_b64`` bindet einen Action-Hash (M66)."""
    uid = str(user_id or "admin").strip() or "admin"
    cfg = get_user_passkey_config(uid)
    allow = [
        {"type": "public-key", "id": c["id"]}
        for c in cfg["credentials"]
        if _credential_matches_identity(c, rp_id, expected_origin)
    ]
    if not allow:
        raise ValueError("Kein Passkey fuer diese Adresse registriert.")
    ch_hash = str(content_hash or "").strip().lower()
    challenge_b64 = _build_hitl_challenge(
        rp_id, uid, str(action_label or ""), str(resource or ""), ch_hash, challenge_b64
    )
    with _LOCK:
        _cleanup_challenges()
        _CHALLENGES[challenge_b64] = {
            "kind": "hitl_assert",
            "user_id": uid,
            "rp_id": rp_id,
            "origin": str(expected_origin or "").strip().rstrip("/"),
            "category": category,
            "action_label": str(action_label or ""),
            "resource": str(resource or ""),
            "content_hash": ch_hash,
            "created_ts": time.time(),
        }
    return {
        "challenge": challenge_b64,
        "rpId": rp_id,
        "timeout": 60000,
        "userVerification": "required" if (category in _HIGH_RISK_CATEGORIES or category == "all") else "preferred",
        "allowCredentials": allow,
    }


def _issue_hitl_proof_entry(
    *,
    uid: str,
    credential_id: str,
    cat: str,
    uv_ok: bool,
    bound_action: str,
    bound_resource: str,
    ch: Dict[str, Any],
) -> Dict[str, Any]:
    proof_token = secrets.token_urlsafe(32)
    bound_content_hash = str(ch.get("content_hash") or "").strip().lower()
    _cleanup_challenges()
    _PROOF_TOKENS[proof_token] = {
        "user_id": uid,
        "credential_id": credential_id,
        "category": cat,
        "uv_verified": uv_ok,
        "created_ts": time.time(),
        "action": bound_action,
        "resource": bound_resource,
        "content_hash": bound_content_hash,
    }
    return {
        "verified": True,
        "uv_verified": uv_ok,
        "proof_token": proof_token,
        "user_id": uid,
        "credential_id": credential_id,
        "category": cat,
        "action_label": ch.get("action_label") or "",
        "content_hash": bound_content_hash,
        "verified_at": datetime.datetime.now().isoformat(),
    }


def verify_hitl_assertion(
    *,
    user_id: str,
    credential_id: str,
    client_data_b64: str,
    authenticator_data_b64: str,
    signature_b64: str,
    expected_origin: Optional[str] = None,
    require_uv: Optional[bool] = None,
    action: str = "",
    resource: str = "",
) -> Dict[str, Any]:
    uid = str(user_id or "admin").strip() or "admin"
    client_raw = _b64u_decode(client_data_b64)
    client_data = json.loads(client_raw.decode("utf-8"))
    if client_data.get("type") != "webauthn.get":
        raise ValueError("Ungueltiger clientData.type fuer Verifizierung.")

    challenge_b64 = client_data.get("challenge") or ""
    with _LOCK:
        _cleanup_challenges()
        ch = _CHALLENGES.pop(challenge_b64, None)
    if not ch or ch.get("kind") != "hitl_assert" or ch.get("user_id") != uid:
        raise ValueError("Verifizierungs-Challenge abgelaufen oder ungueltig.")
    if expected_origin and client_data.get("origin") != expected_origin:
        raise ValueError("Origin stimmt nicht ueberein.")

    # C8: der ausgestellte Proof darf nur fuer die freigegebene Aktion/Ressource
    # verwendet werden. Wurde beim Verifizieren ein Ziel angegeben, muss es mit
    # der Challenge uebereinstimmen.
    bound_action = str(ch.get("action_label") or "")
    bound_resource = str(ch.get("resource") or "")
    want_action, want_resource = str(action or "").strip(), str(resource or "").strip()
    if want_action and (not bound_action or not hmac.compare_digest(want_action, bound_action)):
        raise ValueError("Passkey-Proof ist an eine andere Aktion gebunden.")
    if want_resource and (not bound_resource or not hmac.compare_digest(want_resource, bound_resource)):
        raise ValueError("Passkey-Proof ist an eine andere Ressource gebunden.")

    auth_data = _b64u_decode(authenticator_data_b64)
    if len(auth_data) < 37:
        raise ValueError("Ungueltige authenticatorData.")
    rp_id_hash = auth_data[:32]
    expected_rp_hash = hashlib.sha256(ch["rp_id"].encode("utf-8")).digest()
    if rp_id_hash != expected_rp_hash:
        raise ValueError("rpIdHash stimmt nicht ueberein.")
    flags = auth_data[32]
    if not (flags & 0x01):  # User Present (UP)
        raise ValueError("User-Presence-Flag fehlt.")
    cat = ch.get("category") or "all"
    must_uv = (cat in _HIGH_RISK_CATEGORIES or cat == "all") if require_uv is None else bool(require_uv)
    uv_ok = bool(flags & 0x04)  # User Verified (UV: Biometrie/PIN)
    if must_uv and not uv_ok:
        raise ValueError("User-Verification-Flag (Biometrie/PIN) fuer diese Risikokategorie erforderlich.")

    sign_count = int.from_bytes(auth_data[33:37], "big")
    sig_bytes = _b64u_decode(signature_b64)
    signed_payload = auth_data + hashlib.sha256(client_raw).digest()

    with _LOCK:
        store = _load_store()
        entry = store["users"].get(uid) or {}
        cred = next((c for c in (entry.get("credentials") or []) if c.get("id") == credential_id), None)
        if not cred:
            raise ValueError("Unbekannter Passkey.")
        eff_origin = str(expected_origin or ch.get("origin") or "").strip().rstrip("/")
        if not _credential_matches_identity(cred, ch["rp_id"], eff_origin or None):
            raise ValueError("Passkey gehoert zu einer anderen Adresse (rpId/Origin).")
        pub = serialization.load_der_public_key(_b64u_decode(cred["public_key_spki_b64"]))

        if isinstance(pub, ec.EllipticCurvePublicKey):
            pub.verify(sig_bytes, signed_payload, ec.ECDSA(hashes.SHA256()))
        elif isinstance(pub, rsa.RSAPublicKey):
            pub.verify(sig_bytes, signed_payload, padding.PKCS1v15(), hashes.SHA256())
        else:
            raise ValueError("Nicht unterstuetzter Public-Key-Typ.")

        stored_count = int(cred.get("sign_count", 0) or 0)
        # Welle F1c / F04-05: die alte `> 0`-Vorbedingung machte den Vergleich
        # bei gespeichertem Zaehler 0 vollstaendig wirkungslos. Ein Klon mit
        # konstant 0 konnte nach jeder neuen Challenge erneut signieren.
        if stored_count and sign_count <= stored_count:
            raise ValueError("Moeglicher Replay/Klon-Angriff (signCount).")
        if sign_count == 0 and stored_count == 0:
            # Passkeys ohne Zaehler (synchronisiert, Handy): immer nur mit
            # Fingerabdruck, Gesicht oder PIN. Eine alte Antwort laesst sich
            # nicht wiederholen, weil jede Challenge nur einmal gilt.
            if not uv_ok:
                raise ValueError(
                    "Passkey ohne Zaehler: Bestaetigung mit Fingerabdruck, Gesicht oder PIN erforderlich."
                )
            # Strenger Betrieb: nur freigegebene Bauart und nur ein Gebrauch.
            allowlist = _hardware_allowlist()
            cred_aaguid = str(cred.get("aaguid") or "").strip().lower().replace("-", "")
            if allowlist and (cred.get("zero_counter_used") or cred_aaguid not in allowlist):
                raise ValueError(
                    "Moeglicher Replay/Klon-Angriff (signCount=0 ohne gueltiges Step-up)."
                )
            cred["zero_counter_used"] = True
        cred["sign_count"] = max(sign_count, stored_count)
        cred["last_used_at"] = datetime.datetime.now().isoformat()
        _save_store(store)
        return _issue_hitl_proof_entry(
            uid=uid,
            credential_id=credential_id,
            cat=cat,
            uv_ok=uv_ok,
            bound_action=bound_action,
            bound_resource=bound_resource,
            ch=ch,
        )
