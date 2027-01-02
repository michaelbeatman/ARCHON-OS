"""
backend/web_push.py
Web-Push-Dienst fuer Archon Mobil (Paket 3).

Grundsaetze:
- Eigene VAPID-Schluessel (P-256) aus Env (`ARCHON_VAPID_PRIVATE_KEY` /
  `ARCHON_VAPID_PUBLIC_KEY`) oder persistent in `<data_dir>/vapid_keys.json`.
  Private Schluessel werden niemals geloggt oder an Clients ausgeliefert.
- Sparsamer Inhalt: Push-Payloads enthalten NUR Wer (kurzer Name), welche Art
  (`approval`, `video`, `budget`, `agent_blocked`, `test`, `info`), `task_id`,
  relative `url` (`/app/mobil?task=<id>`) und sichere Knoepfe.
  NIEMALS Befehle, Kundendaten, Betraege, Secrets oder Details.
- Niemals „Freigeben“-Knopf in der Push-Meldung: nur „Ansehen“ (immer) und
  „Ablehnen“ (nur bei Freigaben mit aktiver Anmeldung).
- Subscriptions in SQLite (WAL) an `user_id` und `session_token_hash` gebunden.
  Abgelaufene/abgemeldete Sessions erhalten keinen Push. HTTP 404/410 vom
  Push-Dienst bereinigt die Subscription sofort.
- Bei aktivem `zero_egress_strict` wird kein Push versendet.
"""

from __future__ import annotations

import base64
import datetime
import json
import logging
import os
import re
import threading
import uuid
from typing import Any, Callable, Dict, List, Optional
from urllib.parse import quote, urlparse

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec

from backend import db_paths

logger = logging.getLogger("archon.web_push")

DEFAULT_CATEGORIES: Dict[str, bool] = {
    "approvals": True,
    "videos": True,
    "budget": True,
    "agent_blocked": True,
}

_KIND_TO_CATEGORY: Dict[str, str] = {
    "approval": "approvals",
    "video": "videos",
    "budget": "budget",
    "agent_blocked": "agent_blocked",
}

_KIND_TEMPLATES: Dict[str, tuple[str, str]] = {
    "approval": ("{who} braucht deine Freigabe", "Freigabe wartet"),
    "video": ("Ein Video ist fertig", "Video-Abnahme"),
    "budget": ("Budget fast aufgebraucht", "Tagesbudget prüfen"),
    "agent_blocked": ("{who} kommt nicht weiter", "Rückmeldung nötig"),
    "test": ("Archon Testmeldung", "Push-Meldungen sind auf diesem Gerät aktiv."),
    "info": ("{who} hat eine Meldung", "Neue Meldung in Archon"),
}

_UNSAFE_WHO_RE = re.compile(
    r"[;|`$\\/@<>{}\[\]€£\r\n\t]|(?:\b(?:EUR|USD|CHF|IBAN|DE\d{2}|rm|sudo|curl|pip|npm)\b)|(?:\d{4,})",
    re.IGNORECASE,
)
_SAFE_TASK_ID_RE = re.compile(r"[^A-Za-z0-9_.:-]")
_FORBIDDEN_ACTION_RE = re.compile(r"(approve|freigeb|accept|confirm|bestaet|ok$)", re.IGNORECASE)

_VAPID_LOCK = threading.Lock()
_SCHEMA_LOCK = threading.Lock()
_INITIALIZED_DBS: set[str] = set()


def _b64u_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _vapid_keys_path() -> str:
    data_dir = os.path.abspath(str(getattr(db_paths, "APP_DATA_DIR", "data")))
    return os.path.join(data_dir, "vapid_keys.json")


def _db_name() -> str:
    return db_paths.resolve_db("agentic_memory.db")


def _get_conn():
    db_file = _db_name()
    conn = db_paths.get_db_connection(db_file)
    conn.row_factory = _dict_row_factory
    if db_file not in _INITIALIZED_DBS:
        with _SCHEMA_LOCK:
            if db_file not in _INITIALIZED_DBS:
                _ensure_schema(conn)
                _INITIALIZED_DBS.add(db_file)
    return conn


def _dict_row_factory(cursor, row):
    return {col[0]: row[idx] for idx, col in enumerate(cursor.description)}


def _ensure_schema(conn) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS web_push_subscriptions (
            device_id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            session_token_hash TEXT NOT NULL DEFAULT '',
            endpoint TEXT NOT NULL UNIQUE,
            p256dh TEXT NOT NULL,
            auth TEXT NOT NULL,
            device_label TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            last_seen_at TEXT NOT NULL
        )
        """
    )
    conn.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_web_push_user
        ON web_push_subscriptions (user_id)
        """
    )
    conn.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_web_push_session
        ON web_push_subscriptions (session_token_hash)
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS web_push_preferences (
            user_id TEXT PRIMARY KEY,
            enabled INTEGER NOT NULL DEFAULT 1,
            categories_json TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """
    )
    conn.commit()


def reset_schema_cache() -> None:
    """Hilfsfunktion fuer Tests mit wechselndem ARCHON_DATA_DIR."""
    with _SCHEMA_LOCK:
        _INITIALIZED_DBS.clear()


def _generate_vapid_pair(subject: str) -> Dict[str, str]:
    priv = ec.generate_private_key(ec.SECP256R1())
    priv_bytes = priv.private_numbers().private_value.to_bytes(32, "big")
    pub_bytes = priv.public_key().public_bytes(
        serialization.Encoding.X962,
        serialization.PublicFormat.UncompressedPoint,
    )
    return {
        "private_key": _b64u_encode(priv_bytes),
        "public_key": _b64u_encode(pub_bytes),
        "subject": subject or "mailto:archon@localhost",
        "created_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
    }


def _load_or_create_vapid_keys() -> Dict[str, str]:
    env_priv = str(os.environ.get("ARCHON_VAPID_PRIVATE_KEY") or "").strip()
    env_pub = str(os.environ.get("ARCHON_VAPID_PUBLIC_KEY") or "").strip()
    subject = str(os.environ.get("ARCHON_VAPID_SUBJECT") or "mailto:archon@localhost").strip()
    if env_priv and env_pub:
        return {"private_key": env_priv, "public_key": env_pub, "subject": subject}

    path = _vapid_keys_path()
    with _VAPID_LOCK:
        if os.path.isfile(path):
            try:
                with open(path, "r", encoding="utf-8") as fh:
                    data = json.load(fh)
                if (
                    isinstance(data, dict)
                    and str(data.get("private_key") or "").strip()
                    and str(data.get("public_key") or "").strip()
                ):
                    return {
                        "private_key": str(data["private_key"]).strip(),
                        "public_key": str(data["public_key"]).strip(),
                        "subject": str(data.get("subject") or subject).strip(),
                    }
            except (OSError, json.JSONDecodeError) as exc:
                logger.warning("[WebPush] VAPID-Datei unlesbar, erzeuge neu: %s", exc)

        generated = _generate_vapid_pair(subject)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        tmp_path = f"{path}.{os.getpid()}.tmp"
        with open(tmp_path, "w", encoding="utf-8") as fh:
            json.dump(generated, fh, indent=2)
        os.replace(tmp_path, path)
        try:
            os.chmod(path, 0o600)
        except OSError:
            pass
        logger.info("[WebPush] Neues VAPID-Schlüsselpaar erzeugt (%s).", os.path.basename(path))
        return generated


def get_public_vapid_key() -> str:
    """Liefert ausschliesslich den oeffentlichen VAPID-Schluessel (Base64URL)."""
    return _load_or_create_vapid_keys()["public_key"]


def is_zero_egress_strict() -> bool:
    """Prueft, ob strenger Datenschutz (zero_egress_strict) aktiv ist (fail-closed)."""
    try:
        from backend.privacy_router import get_privacy_config

        return bool(get_privacy_config().get("zero_egress_strict", False))
    except Exception:
        return True


def _sanitize_who(who: Optional[str]) -> str:
    raw = str(who or "").strip()
    if not raw or _UNSAFE_WHO_RE.search(raw):
        return "Archon"
    cleaned = re.sub(r"\s+", " ", raw)[:40].strip()
    return cleaned or "Archon"


def _sanitize_task_id(task_id: Optional[str]) -> str:
    raw = str(task_id or "").strip()
    if not raw:
        return ""
    return _SAFE_TASK_ID_RE.sub("", raw)[:80]


def normalize_push_kind(kind: Optional[str], category: str = "") -> str:
    k = str(kind or "").strip().lower()
    if k in _KIND_TEMPLATES:
        return k
    cat = str(category or "").strip().lower()
    if "video" in cat:
        return "video"
    if "budget" in cat:
        return "budget"
    if any(tok in cat for tok in ("approval", "freigabe", "gate", "decision", "hitl")):
        return "approval"
    if any(tok in cat for tok in ("blocked", "stuck", "error", "agent")):
        return "agent_blocked"
    return "info"


def build_sparse_payload(
    *,
    who: Optional[str] = None,
    kind: Optional[str] = None,
    category: str = "",
    task_id: Optional[str] = None,
    allow_reject: bool = False,
) -> Dict[str, Any]:
    """Erstellt eine streng sparsame Push-Payload ohne Befehle, Kundendaten oder Betraege."""
    safe_kind = normalize_push_kind(kind, category)
    safe_who = _sanitize_who(who)
    safe_task_id = _sanitize_task_id(task_id)
    title_tpl, body_text = _KIND_TEMPLATES[safe_kind]
    title = title_tpl.format(who=safe_who)
    url = f"/app/mobil?task={quote(safe_task_id, safe='')}" if safe_task_id else "/app/mobil"

    raw_actions: List[Dict[str, str]] = [{"action": "view", "title": "Ansehen"}]
    if safe_kind == "approval" and allow_reject:
        raw_actions.append({"action": "reject", "title": "Ablehnen"})

    safe_actions = [
        a
        for a in raw_actions
        if not _FORBIDDEN_ACTION_RE.search(a["action"])
        and not _FORBIDDEN_ACTION_RE.search(a["title"])
    ]

    return {
        "title": title,
        "body": body_text,
        "who": safe_who,
        "kind": safe_kind,
        "task_id": safe_task_id,
        "url": url,
        "actions": safe_actions,
    }


_ALLOWED_PUSH_HOST_SUFFIXES: tuple[str, ...] = (
    "fcm.googleapis.com",
    "android.googleapis.com",
    "updates.push.services.mozilla.com",
    "push.services.mozilla.com",
    "web.push.apple.com",
    "push.apple.com",
    "notify.windows.com",
    "wns.windows.com",
    "ntfy.sh",
)


def _allowed_push_hosts() -> tuple[str, ...]:
    extra = [
        h.strip().lower().lstrip(".")
        for h in (os.environ.get("ARCHON_WEBPUSH_ALLOWED_HOSTS") or "").split(",")
        if h.strip()
    ]
    return _ALLOWED_PUSH_HOST_SUFFIXES + tuple(extra)


def _is_allowed_push_host(host: str) -> bool:
    import ipaddress

    clean = (host or "").strip().lower().rstrip(".")
    if not clean or "." not in clean:
        return False
    try:
        ipaddress.ip_address(clean)
        return False
    except ValueError:
        pass
    if clean in ("localhost",) or clean.endswith((".local", ".internal", ".localhost", ".lan", ".home.arpa")):
        return False
    for allowed in _allowed_push_hosts():
        if clean == allowed or clean.endswith("." + allowed):
            return True
    return False


def validate_subscription(endpoint: str, p256dh: str, auth: str) -> tuple[str, str, str]:
    ep = str(endpoint or "").strip()
    key = str(p256dh or "").strip()
    auth_tok = str(auth or "").strip()
    parsed = urlparse(ep)
    if parsed.scheme != "https" or not parsed.netloc or any(c.isspace() for c in ep):
        raise ValueError("Push-Endpunkt muss eine gültige HTTPS-URL sein.")
    if parsed.username or parsed.password or (parsed.port not in (None, 443)):
        raise ValueError("Push-Endpunkt darf keine Zugangsdaten oder Sonderports enthalten.")
    if not _is_allowed_push_host(parsed.hostname or ""):
        raise ValueError("Push-Endpunkt-Host ist kein freigegebener Web-Push-Dienst.")
    if len(key) < 16 or len(auth_tok) < 8:
        raise ValueError("Push-Schlüssel (p256dh/auth) sind unvollständig.")
    return ep, key, auth_tok


def _endpoint_host(endpoint: str) -> str:
    try:
        return urlparse(endpoint).netloc or ""
    except Exception:
        return ""


def _public_device_view(row: Dict[str, Any], current_session_hash: str = "") -> Dict[str, Any]:
    sess_hash = str(row.get("session_token_hash") or "")
    return {
        "device_id": row["device_id"],
        "device_label": row.get("device_label") or "Handy",
        "endpoint_host": _endpoint_host(str(row.get("endpoint") or "")),
        "created_at": row.get("created_at") or "",
        "last_seen_at": row.get("last_seen_at") or "",
        "is_current": bool(current_session_hash and sess_hash == current_session_hash),
        "has_session": bool(sess_hash),
    }


def upsert_subscription(
    *,
    user_id: str,
    session_token_hash: str,
    endpoint: str,
    p256dh: str,
    auth: str,
    device_label: str = "",
) -> Dict[str, Any]:
    ep, key, auth_tok = validate_subscription(endpoint, p256dh, auth)
    uid = str(user_id or "").strip()
    if not uid:
        raise ValueError("user_id fehlt.")
    clean_label = re.sub(r"\s+", " ", str(device_label or "")).strip()[:60] or "Handy"
    now = datetime.datetime.now(datetime.timezone.utc).isoformat()
    sess_hash = str(session_token_hash or "").strip()

    with _get_conn() as conn:
        existing = conn.execute(
            "SELECT device_id FROM web_push_subscriptions WHERE endpoint = ?",
            (ep,),
        ).fetchone()
        device_id = existing["device_id"] if existing else f"dev_{uuid.uuid4().hex[:16]}"
        if existing:
            conn.execute(
                """
                UPDATE web_push_subscriptions
                SET user_id = ?, session_token_hash = ?, p256dh = ?, auth = ?,
                    device_label = ?, last_seen_at = ?
                WHERE device_id = ?
                """,
                (uid, sess_hash, key, auth_tok, clean_label, now, device_id),
            )
        else:
            conn.execute(
                """
                INSERT INTO web_push_subscriptions
                (device_id, user_id, session_token_hash, endpoint, p256dh, auth,
                 device_label, created_at, last_seen_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (device_id, uid, sess_hash, ep, key, auth_tok, clean_label, now, now),
            )
        conn.commit()
        row = conn.execute(
            "SELECT * FROM web_push_subscriptions WHERE device_id = ?",
            (device_id,),
        ).fetchone()
    return _public_device_view(row, sess_hash)


def list_devices(user_id: str, current_session_hash: str = "") -> List[Dict[str, Any]]:
    uid = str(user_id or "").strip()
    if not uid:
        return []
    with _get_conn() as conn:
        rows = conn.execute(
            """
            SELECT * FROM web_push_subscriptions
            WHERE user_id = ?
            ORDER BY last_seen_at DESC
            """,
            (uid,),
        ).fetchall()
    return [_public_device_view(r, current_session_hash) for r in rows]


def delete_device(
    user_id: str,
    device_id: str,
    *,
    revoke_session: bool = True,
) -> Dict[str, Any]:
    uid = str(user_id or "").strip()
    dev_id = str(device_id or "").strip()
    if not uid or not dev_id:
        return {"deleted": False, "session_revoked": False, "session_token_hash": ""}

    with _get_conn() as conn:
        row = conn.execute(
            "SELECT device_id, session_token_hash FROM web_push_subscriptions WHERE device_id = ? AND user_id = ?",
            (dev_id, uid),
        ).fetchone()
        if not row:
            return {"deleted": False, "session_revoked": False, "session_token_hash": ""}
        sess_hash = str(row.get("session_token_hash") or "")
        conn.execute(
            "DELETE FROM web_push_subscriptions WHERE device_id = ? AND user_id = ?",
            (dev_id, uid),
        )
        conn.commit()

    session_revoked = False
    if revoke_session and sess_hash:
        from backend.auth_service import auth_service

        session_revoked = bool(auth_service.revoke_session_by_hash(sess_hash))

    return {
        "deleted": True,
        "device_id": dev_id,
        "session_revoked": session_revoked,
        "session_token_hash": sess_hash,
    }


def _delete_subscription_by_id(device_id: str) -> None:
    with _get_conn() as conn:
        conn.execute("DELETE FROM web_push_subscriptions WHERE device_id = ?", (device_id,))
        conn.commit()


def get_user_preferences(user_id: str) -> Dict[str, Any]:
    uid = str(user_id or "").strip()
    cats = dict(DEFAULT_CATEGORIES)
    if not uid:
        return {"enabled": True, "categories": cats}
    with _get_conn() as conn:
        row = conn.execute(
            "SELECT enabled, categories_json FROM web_push_preferences WHERE user_id = ?",
            (uid,),
        ).fetchone()
    if not row:
        return {"enabled": True, "categories": cats}
    try:
        stored = json.loads(row.get("categories_json") or "{}")
        if isinstance(stored, dict):
            for key in DEFAULT_CATEGORIES:
                if key in stored:
                    cats[key] = bool(stored[key])
    except json.JSONDecodeError:
        pass
    return {"enabled": bool(row.get("enabled", 1)), "categories": cats}


def update_user_preferences(
    user_id: str,
    *,
    enabled: Optional[bool] = None,
    categories: Optional[Dict[str, bool]] = None,
) -> Dict[str, Any]:
    uid = str(user_id or "").strip()
    if not uid:
        raise ValueError("user_id fehlt.")
    current = get_user_preferences(uid)
    new_enabled = current["enabled"] if enabled is None else bool(enabled)
    new_cats = dict(current["categories"])
    if isinstance(categories, dict):
        for key in DEFAULT_CATEGORIES:
            if key in categories:
                new_cats[key] = bool(categories[key])
    now = datetime.datetime.now(datetime.timezone.utc).isoformat()
    with _get_conn() as conn:
        conn.execute(
            """
            INSERT INTO web_push_preferences (user_id, enabled, categories_json, updated_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                enabled = excluded.enabled,
                categories_json = excluded.categories_json,
                updated_at = excluded.updated_at
            """,
            (uid, 1 if new_enabled else 0, json.dumps(new_cats), now),
        )
        conn.commit()
    return {"enabled": new_enabled, "categories": new_cats}


WEBPUSH_TIMEOUT_SECONDS = 8.0
_WEBPUSH_THREAD_LIMIT = threading.Semaphore(8)


def _delete_subscription_by_endpoint(endpoint: str) -> None:
    clean = str(endpoint or "").strip()
    if not clean:
        return
    with _get_conn() as conn:
        conn.execute("DELETE FROM web_push_subscriptions WHERE endpoint = ?", (clean,))
        conn.commit()


def _default_sender(
    subscription_info: Dict[str, Any],
    data: str,
    vapid_private_key: str,
    vapid_claims: Dict[str, str],
) -> None:
    from pywebpush import webpush

    from utils.egress_guard import check_public_url_with_ip

    endpoint = str(subscription_info.get("endpoint") or "")
    parsed = urlparse(endpoint)
    if parsed.scheme != "https" or not _is_allowed_push_host(parsed.hostname or ""):
        logger.warning("[WebPush] SSRF-Schutz: Push-Endpunkt-Host nicht freigegeben.")
        return

    def _run() -> None:
        try:
            # WP-3 H-02: DNS-Aufloesung gegen private/Loopback/IMDS-IPs pruefen (SSRF-Schutz).
            check_public_url_with_ip(endpoint)
            webpush(
                subscription_info=subscription_info,
                data=data,
                vapid_private_key=vapid_private_key,
                vapid_claims=vapid_claims,
                ttl=300,
                timeout=WEBPUSH_TIMEOUT_SECONDS,
            )
        except Exception as exc:
            status_code = _extract_push_status_code(exc)
            if status_code in (404, 410):
                _delete_subscription_by_endpoint(endpoint)
            else:
                logger.warning("[WebPush] Hintergrund-Versand fehlgeschlagen (status=%s).", status_code)
        finally:
            _WEBPUSH_THREAD_LIMIT.release()

    if not _WEBPUSH_THREAD_LIMIT.acquire(blocking=False):
        logger.warning("[WebPush] Versand-Limit erreicht — Meldung uebersprungen.")
        return
    try:
        t = threading.Thread(target=_run, daemon=True, name="archon-webpush")
        t.start()
    except Exception:
        _WEBPUSH_THREAD_LIMIT.release()
        raise


def _extract_push_status_code(exc: Exception) -> Optional[int]:
    resp = getattr(exc, "response", None)
    status = getattr(resp, "status_code", None)
    if isinstance(status, int):
        return status
    return None


def _load_target_subscriptions(
    user_id: Optional[str] = None,
    device_id: Optional[str] = None,
) -> List[Dict[str, Any]]:
    with _get_conn() as conn:
        if user_id and device_id:
            return conn.execute(
                "SELECT * FROM web_push_subscriptions WHERE user_id = ? AND device_id = ?",
                (user_id, device_id),
            ).fetchall()
        if user_id:
            return conn.execute(
                "SELECT * FROM web_push_subscriptions WHERE user_id = ?",
                (user_id,),
            ).fetchall()
        if device_id:
            return conn.execute(
                "SELECT * FROM web_push_subscriptions WHERE device_id = ?",
                (device_id,),
            ).fetchall()
        return conn.execute("SELECT * FROM web_push_subscriptions").fetchall()


def _session_valid_for_subscription(sub: Dict[str, Any], auth_enabled: bool) -> bool:
    sess_hash = str(sub.get("session_token_hash") or "").strip()
    if not sess_hash:
        return not auth_enabled
    from backend.auth_service import auth_service

    return bool(auth_service.is_session_hash_valid(sess_hash))


def send_notification_push(
    *,
    who: Optional[str] = None,
    kind: Optional[str] = None,
    category: str = "",
    task_id: Optional[str] = None,
    user_id: Optional[str] = None,
    device_id: Optional[str] = None,
    is_test: bool = False,
    in_quiet_hours: bool = False,
    is_critical: bool = False,
    allow_critical_during_quiet_hours: bool = True,
    sender: Optional[Callable[..., None]] = None,
) -> Dict[str, Any]:
    """Versendet eine sparsame Web-Push-Meldung an gueltige Geraete."""
    if is_zero_egress_strict():
        return {
            "sent": 0,
            "failed": 0,
            "pruned": 0,
            "skipped_expired": 0,
            "skipped_prefs": 0,
            "blocked_zero_egress": True,
            "suppressed_by_quiet_hours": False,
            "reason": "zero_egress_strict",
        }

    if not is_test and in_quiet_hours and not (is_critical and allow_critical_during_quiet_hours):
        return {
            "sent": 0,
            "failed": 0,
            "pruned": 0,
            "skipped_expired": 0,
            "skipped_prefs": 0,
            "blocked_zero_egress": False,
            "suppressed_by_quiet_hours": True,
            "reason": "quiet_hours",
        }

    safe_kind = "test" if is_test else normalize_push_kind(kind, category)
    pref_category = _KIND_TO_CATEGORY.get(safe_kind)
    keys = _load_or_create_vapid_keys()
    send_fn = sender or _default_sender

    from backend.auth_service import auth_service

    auth_enabled = bool(auth_service.is_auth_enabled())
    subs = _load_target_subscriptions(user_id=user_id, device_id=device_id)
    stats: Dict[str, int] = {
        "sent": 0,
        "failed": 0,
        "pruned": 0,
        "skipped_expired": 0,
        "skipped_prefs": 0,
    }
    pref_cache: Dict[str, Dict[str, Any]] = {}

    for sub in subs:
        sub_uid = str(sub.get("user_id") or "")
        if not is_test:
            if sub_uid not in pref_cache:
                pref_cache[sub_uid] = get_user_preferences(sub_uid)
            prefs = pref_cache[sub_uid]
            if not prefs["enabled"] or (pref_category and not prefs["categories"].get(pref_category, True)):
                stats["skipped_prefs"] += 1
                continue

        if not _session_valid_for_subscription(sub, auth_enabled):
            stats["skipped_expired"] += 1
            continue

        allow_reject = bool(safe_kind == "approval" and str(sub.get("session_token_hash") or "").strip())
        payload = build_sparse_payload(
            who=who,
            kind=safe_kind,
            category=category,
            task_id=task_id,
            allow_reject=allow_reject,
        )
        subscription_info = {
            "endpoint": sub["endpoint"],
            "keys": {"p256dh": sub["p256dh"], "auth": sub["auth"]},
        }
        try:
            send_fn(
                subscription_info=subscription_info,
                data=json.dumps(payload, ensure_ascii=False),
                vapid_private_key=keys["private_key"],
                vapid_claims={"sub": keys["subject"]},
            )
            stats["sent"] += 1
        except Exception as exc:
            status_code = _extract_push_status_code(exc)
            if status_code in (404, 410):
                _delete_subscription_by_id(sub["device_id"])
                stats["pruned"] += 1
            else:
                stats["failed"] += 1
                logger.warning(
                    "[WebPush] Versand fehlgeschlagen (device=%s, status=%s).",
                    sub["device_id"],
                    status_code,
                )

    return {
        **stats,
        "blocked_zero_egress": False,
        "suppressed_by_quiet_hours": False,
        "reason": "",
    }


def get_push_status(
    user_id: str,
    current_session_hash: str = "",
    *,
    quiet_hours_active: bool = False,
) -> Dict[str, Any]:
    from backend.auth_service import auth_service

    zero_strict = is_zero_egress_strict()
    prefs = get_user_preferences(user_id)

    return {
        "status": "success",
        "enabled": False if zero_strict else bool(prefs["enabled"]),
        "user_enabled": bool(prefs["enabled"]),
        "public_key": "" if zero_strict else get_public_vapid_key(),
        "zero_egress_strict": zero_strict,
        "zero_egress_reason": (
            "Strenger Datenschutz (zero_egress_strict) ist aktiv. Web Push bleibt ausgeschaltet."
            if zero_strict
            else ""
        ),
        "quiet_hours_active": bool(quiet_hours_active),
        "categories": prefs["categories"],
        "devices": list_devices(user_id, current_session_hash),
        "auth_required": bool(auth_service.is_auth_enabled()),
    }
