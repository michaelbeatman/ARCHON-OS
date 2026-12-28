"""Backend-Speicher fuer gelesene Android-Systembenachrichtigungen (Variante B, Paket 6).

Sicherheitsgrundsaetze:
- Alle eingehenden Handy-Benachrichtigungen werden strikt als
  ``origin="untrusted_android_notification"`` und ``triggers_action=False``
  abgelegt. Sie loesen niemals eigenstaendig Aktionen oder Aufgaben aus.
- Serverseitige Sperrliste fuer sensible App-Pakete (Banking, TAN,
  Passwortmanager, Authenticatoren sowie ``de.archon.mobil``).
- Textlaengenbegrenzung (``title`` max. 160, ``text_preview`` max. 400 Zeichen)
  und Entfernung von Steuerzeichen.
- Speicherung in SQLite (WAL), max. 200 Eintraege pro Nutzer, automatische
  Loeschung nach 48 Stunden sowie sofortige Loeschung per DELETE-Endpunkt.
"""

from __future__ import annotations

import datetime
import logging
import re
import threading
import uuid
from typing import Any, Dict, Iterable, List, Mapping, Union

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter

from backend import db_paths

logger = logging.getLogger("archon.mobile_notifications")

UNTRUSTED_ORIGIN = "untrusted_android_notification"
MAX_TITLE_LEN = 160
MAX_TEXT_PREVIEW_LEN = 400
MAX_PACKAGE_NAME_LEN = 200
MAX_APP_LABEL_LEN = 120
MAX_DEVICE_LABEL_LEN = 120
MAX_POSTED_AT_LEN = 64
MAX_NOTIFICATIONS_PER_USER = 200
MAX_BATCH_SIZE = 50
RETENTION_HOURS = 48

_CONTROL_SPACE_RE = re.compile(r"[\r\n\t]+")
_CONTROL_STRIP_RE = re.compile(
    r"[\x00-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]"
)
_PACKAGE_RE = re.compile(r"^[a-zA-Z0-9._:-]{1,200}$")

_SENSITIVE_PACKAGE_SUBSTRINGS: tuple[str, ...] = (
    "de.archon.mobil",
    "authenticator",
    "bitwarden",
    "onepassword",
    "1password",
    "keepass",
    "dashlane",
    "lastpass",
    "nordpass",
    "protonpass",
    "enpass",
    "sparkasse",
    "pushtan",
    "phototan",
    "chiptan",
    "securego",
    "tan2go",
    "paypal",
    "commerzbank",
    "deutschebank",
    "postbank",
    "volksbank",
    "consorsbank",
    "comdirect",
    "traderepublic",
    "trade.republic",
    "revolut",
    "klarna",
    "number26",
    "authy",
    "duosecurity",
    "starfinanz",
    "finanzassistent",
)

_SENSITIVE_PACKAGE_SEGMENTS: frozenset[str] = frozenset(
    {
        "dkb",
        "ing",
        "n26",
        "vr",
        "vrbanking",
        "bank",
        "banking",
        "tan",
        "totp",
        "otp",
        "fido",
        "passkey",
        "password",
        "passwords",
        "vault",
        "wallet",
        "finanzen",
        "finance",
        "broker",
        "scalable",
        "wise",
        "bunq",
        "vivid",
        "c24",
        "sparda",
        "targobank",
        "santander",
        "hypovereinsbank",
        "unicredit",
        "barclays",
        "amex",
    }
)

_SCHEMA_LOCK = threading.Lock()
_INITIALIZED_DBS: set[str] = set()


def reset_schema_cache() -> None:
    """Leert den Schema-Cache (fuer isolierte Tests)."""
    with _SCHEMA_LOCK:
        _INITIALIZED_DBS.clear()


def _db_name() -> str:
    return db_paths.resolve_db("agentic_memory.db")


def _dict_row_factory(cursor: Any, row: tuple[Any, ...]) -> Dict[str, Any]:
    return {col[0]: row[idx] for idx, col in enumerate(cursor.description)}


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


def _ensure_schema(conn: Any) -> None:
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS mobile_system_notifications (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            package_name TEXT NOT NULL,
            app_label TEXT NOT NULL DEFAULT '',
            title TEXT NOT NULL DEFAULT '',
            text_preview TEXT NOT NULL DEFAULT '',
            posted_at TEXT NOT NULL,
            received_at TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            device_label TEXT NOT NULL DEFAULT '',
            origin TEXT NOT NULL DEFAULT 'untrusted_android_notification',
            triggers_action INTEGER NOT NULL DEFAULT 0
        )
        """
    )
    conn.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_mobile_sys_notif_user_recv
        ON mobile_system_notifications (user_id, received_at DESC)
        """
    )
    conn.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_mobile_sys_notif_expires
        ON mobile_system_notifications (expires_at)
        """
    )
    conn.commit()


def sanitize_text(value: Any, max_len: int) -> str:
    """Entfernt Steuerzeichen und kuerzt auf ``max_len`` Zeichen."""
    if value is None:
        return ""
    text = str(value)
    text = _CONTROL_SPACE_RE.sub(" ", text)
    text = _CONTROL_STRIP_RE.sub("", text)
    text = text.strip()
    if len(text) > max_len:
        return text[:max_len]
    return text


def is_sensitive_package(package_name: str) -> bool:
    """Prueft, ob ein Android-Paketname zur serverseitigen Sperrliste gehoert."""
    pkg = sanitize_text(package_name, MAX_PACKAGE_NAME_LEN).lower()
    if not pkg:
        return True
    for needle in _SENSITIVE_PACKAGE_SUBSTRINGS:
        if needle in pkg:
            return True
    segments = [seg for seg in re.split(r"[._:-]+", pkg) if seg]
    return any(seg in _SENSITIVE_PACKAGE_SEGMENTS for seg in segments)


def _now_utc() -> datetime.datetime:
    return datetime.datetime.now(datetime.timezone.utc)


def _purge_expired(conn: Any, now_iso: str) -> None:
    conn.execute(
        "DELETE FROM mobile_system_notifications WHERE expires_at <= ?",
        (now_iso,),
    )


def _enforce_user_cap(conn: Any, user_id: str) -> None:
    conn.execute(
        """
        DELETE FROM mobile_system_notifications
        WHERE user_id = ?
          AND id NOT IN (
              SELECT id FROM mobile_system_notifications
              WHERE user_id = ?
              ORDER BY received_at DESC, rowid DESC
              LIMIT ?
          )
        """,
        (user_id, user_id, MAX_NOTIFICATIONS_PER_USER),
    )


def _normalize_posted_at(raw: Any, fallback_iso: str) -> str:
    cleaned = sanitize_text(raw, MAX_POSTED_AT_LEN)
    if not cleaned:
        return fallback_iso
    if cleaned.isdigit():
        try:
            num = int(cleaned)
            sec = num / 1000.0 if num > 1_000_000_000_000 else float(num)
            dt = datetime.datetime.fromtimestamp(sec, tz=datetime.timezone.utc)
            return dt.isoformat()
        except (OSError, OverflowError, ValueError):
            return fallback_iso
    return cleaned


def _row_to_dict(row: Mapping[str, Any]) -> Dict[str, Any]:
    return {
        "id": str(row.get("id") or ""),
        "package_name": str(row.get("package_name") or ""),
        "app_label": str(row.get("app_label") or ""),
        "title": str(row.get("title") or ""),
        "text_preview": str(row.get("text_preview") or ""),
        "posted_at": str(row.get("posted_at") or ""),
        "received_at": str(row.get("received_at") or ""),
        "expires_at": str(row.get("expires_at") or ""),
        "device_label": str(row.get("device_label") or ""),
        "origin": UNTRUSTED_ORIGIN,
        "triggers_action": False,
    }


def ingest_notifications(
    user_id: str,
    events: Iterable[Mapping[str, Any]],
    *,
    default_device_label: str = "",
) -> Dict[str, Any]:
    """Speichert erlaubte Benachrichtigungen sicher als untrusted Daten.

    Loest niemals Aktionen aus. Sensible Pakete werden mit
    ``status="ignored_sensitive"`` verworfen.
    """
    uid = sanitize_text(user_id, 120)
    if not uid:
        raise ValueError("user_id erforderlich.")

    event_list = list(events)
    if len(event_list) > MAX_BATCH_SIZE:
        raise ValueError(f"Maximal {MAX_BATCH_SIZE} Benachrichtigungen pro Anfrage erlaubt.")

    now = _now_utc()
    now_iso = now.isoformat()
    expires_iso = (now + datetime.timedelta(hours=RETENTION_HOURS)).isoformat()
    fallback_dev = sanitize_text(default_device_label, MAX_DEVICE_LABEL_LEN)

    results: List[Dict[str, Any]] = []
    stored_count = 0
    ignored_count = 0

    conn = _get_conn()
    try:
        _purge_expired(conn, now_iso)
        for item in event_list:
            pkg = sanitize_text(item.get("package_name"), MAX_PACKAGE_NAME_LEN)
            if not pkg or not _PACKAGE_RE.match(pkg):
                ignored_count += 1
                results.append({"package_name": pkg, "status": "ignored_invalid"})
                continue
            if is_sensitive_package(pkg):
                ignored_count += 1
                results.append({"package_name": pkg, "status": "ignored_sensitive"})
                continue

            notif_id = uuid.uuid4().hex
            app_label = sanitize_text(item.get("app_label"), MAX_APP_LABEL_LEN)
            title = sanitize_text(item.get("title"), MAX_TITLE_LEN)
            text_preview = sanitize_text(item.get("text_preview"), MAX_TEXT_PREVIEW_LEN)
            device_label = sanitize_text(item.get("device_label"), MAX_DEVICE_LABEL_LEN) or fallback_dev
            posted_at = _normalize_posted_at(item.get("posted_at"), now_iso)

            conn.execute(
                """
                INSERT INTO mobile_system_notifications (
                    id, user_id, package_name, app_label, title, text_preview,
                    posted_at, received_at, expires_at, device_label,
                    origin, triggers_action
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
                """,
                (
                    notif_id,
                    uid,
                    pkg,
                    app_label,
                    title,
                    text_preview,
                    posted_at,
                    now_iso,
                    expires_iso,
                    device_label,
                    UNTRUSTED_ORIGIN,
                ),
            )
            stored_count += 1
            results.append({"id": notif_id, "package_name": pkg, "status": "stored"})

        if stored_count > 0:
            _enforce_user_cap(conn, uid)
        conn.commit()
    finally:
        conn.close()

    return {
        "status": "success",
        "stored": stored_count,
        "ignored_sensitive": ignored_count,
        "origin": UNTRUSTED_ORIGIN,
        "triggers_action": False,
        "results": results,
    }


def list_notifications(user_id: str, *, limit: int = 50) -> Dict[str, Any]:
    """Liefert die letzten Handy-Benachrichtigungen eines Nutzers als reine Daten."""
    uid = sanitize_text(user_id, 120)
    if not uid:
        raise ValueError("user_id erforderlich.")
    safe_limit = max(1, min(int(limit), MAX_NOTIFICATIONS_PER_USER))
    now_iso = _now_utc().isoformat()

    conn = _get_conn()
    try:
        _purge_expired(conn, now_iso)
        conn.commit()
        rows = conn.execute(
            """
            SELECT id, package_name, app_label, title, text_preview,
                   posted_at, received_at, expires_at, device_label,
                   origin, triggers_action
            FROM mobile_system_notifications
            WHERE user_id = ?
            ORDER BY received_at DESC, rowid DESC
            LIMIT ?
            """,
            (uid, safe_limit),
        ).fetchall()
    finally:
        conn.close()

    items = [_row_to_dict(r) for r in rows]
    return {
        "status": "success",
        "origin": UNTRUSTED_ORIGIN,
        "triggers_action": False,
        "count": len(items),
        "notifications": items,
    }


def delete_notifications(user_id: str) -> Dict[str, Any]:
    """Loescht alle gespeicherten Handy-Benachrichtigungen eines Nutzers sofort."""
    uid = sanitize_text(user_id, 120)
    if not uid:
        raise ValueError("user_id erforderlich.")

    conn = _get_conn()
    try:
        cur = conn.execute(
            "DELETE FROM mobile_system_notifications WHERE user_id = ?",
            (uid,),
        )
        conn.commit()
        deleted = int(cur.rowcount or 0)
    finally:
        conn.close()

    return {
        "status": "success",
        "deleted": deleted,
    }


class MobileSystemNotificationEvent(BaseModel):
    """Einzelnes gelesenes Android-Systembenachrichtigungs-Event (nur Daten)."""

    model_config = ConfigDict(extra="ignore")

    package_name: str = Field(min_length=1, max_length=250)
    app_label: str = Field(default="", max_length=200)
    title: str = Field(default="", max_length=1000)
    text_preview: str = Field(default="", max_length=2000)
    posted_at: str = Field(default="", max_length=100)
    device_label: str = Field(default="", max_length=200)


class MobileSystemNotificationBatch(BaseModel):
    """Batch-Container fuer mehrere Systembenachrichtigungen."""

    model_config = ConfigDict(extra="ignore")

    notifications: List[MobileSystemNotificationEvent] = Field(default_factory=list)
    items: List[MobileSystemNotificationEvent] = Field(default_factory=list)
    device_label: str = Field(default="", max_length=200)


MobileSystemNotificationPayload = Union[
    List[MobileSystemNotificationEvent],
    MobileSystemNotificationBatch,
    MobileSystemNotificationEvent,
]


def extract_notification_events(
    payload: MobileSystemNotificationPayload,
) -> tuple[List[Dict[str, Any]], str]:
    """Normalisiert Einzel-Event, Liste oder Batch-Objekt in Event-Dicts."""
    if isinstance(payload, list):
        return [item.model_dump() for item in payload], ""
    if isinstance(payload, MobileSystemNotificationBatch):
        raw_items = payload.notifications or payload.items
        return [item.model_dump() for item in raw_items], payload.device_label
    return [payload.model_dump()], payload.device_label


_PAYLOAD_ADAPTER = TypeAdapter(MobileSystemNotificationPayload)


def validate_and_ingest(user_id: str, raw_payload: Any) -> Dict[str, Any]:
    """Validiert rohes JSON (Event, Liste oder Batch) und speichert erlaubte Events."""
    parsed = _PAYLOAD_ADAPTER.validate_python(raw_payload)
    events, default_dev = extract_notification_events(parsed)
    return ingest_notifications(
        user_id,
        events,
        default_device_label=default_dev,
    )


