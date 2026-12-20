# -*- coding: utf-8 -*-
"""
backend/channel_adapters.py
===========================
M133 - Multi-Kanal-Adapter-Architektur neben Telegram.

Ein normalisiertes Nachrichtenmodell + gemeinsame Approval-/Audit-Kette fuer:
  - ``slack``   (Incoming Webhook / Bot)
  - ``discord`` (Webhook)
  - ``matrix``  (Client-Server API / Room-Send)
  - ``webhook`` (Generischer JSON-Webhook)
  - ``signal``  (signal-cli REST Bridge)
"""

from __future__ import annotations

import json
import os
import sqlite3
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

__all__ = [
    "SUPPORTED_ADAPTERS",
    "get_channels_db_path",
    "format_adapter_payload",
    "list_channels",
    "upsert_channel",
    "delete_channel",
    "send_channel_message",
    "receive_channel_message",
    "list_channel_messages",
]

SUPPORTED_ADAPTERS: Dict[str, Dict[str, str]] = {
    "slack": {"label": "Slack Webhook", "payload_key": "text"},
    "discord": {"label": "Discord Webhook", "payload_key": "content"},
    "matrix": {"label": "Matrix Room API", "payload_key": "body"},
    "signal": {"label": "Signal REST Bridge", "payload_key": "message"},
    "webhook": {"label": "Generischer Webhook", "payload_key": "text"},
}

_BLOCKED_HOSTS = frozenset({"169.254.169.254", "metadata.google.internal", "0.0.0.0"})


def _utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def get_channels_db_path(db_path: Optional[Path] = None) -> Path:
    if db_path is not None:
        return Path(db_path)
    env_path = os.environ.get("ARCHON_CHANNELS_DB_PATH", "").strip()
    if env_path:
        return Path(env_path)
    data_dir = Path(os.environ.get("ARCHON_DATA_DIR", "data"))
    return data_dir / "channels.db"


def _connect(db_path: Optional[Path] = None) -> sqlite3.Connection:
    path = get_channels_db_path(db_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), timeout=10.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS channel_configs (
            channel_id TEXT PRIMARY KEY,
            adapter_type TEXT NOT NULL,
            name TEXT NOT NULL,
            enabled INTEGER NOT NULL DEFAULT 1,
            endpoint_url TEXT NOT NULL DEFAULT '',
            require_hitl INTEGER NOT NULL DEFAULT 0,
            extra_json TEXT NOT NULL DEFAULT '{}',
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS channel_messages (
            id TEXT PRIMARY KEY,
            channel_id TEXT NOT NULL,
            direction TEXT NOT NULL,
            sender TEXT NOT NULL,
            text TEXT NOT NULL,
            status TEXT NOT NULL,
            delivery_note TEXT NOT NULL DEFAULT '',
            metadata_json TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL
        );
        """
    )
    conn.commit()
    return conn


def _validate_endpoint_url(url: str) -> str:
    clean = url.strip()
    if not clean:
        return ""
    parsed = urllib.parse.urlparse(clean)
    if parsed.scheme not in {"http", "https"}:
        raise ValueError("Nur http:// oder https:// Endpunkte sind erlaubt.")
    host = (parsed.hostname or "").lower()
    if not host or host in _BLOCKED_HOSTS:
        raise ValueError(f"Ziel-Host nicht erlaubt (SSRF-Schutz): {host!r}")
    return clean


def format_adapter_payload(
    adapter_type: str,
    *,
    text: str,
    sender: str = "Archon OS",
    metadata: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Erzeugt den kanalspezifischen JSON-Payload aus dem normalisierten Nachrichtenmodell."""
    kind = adapter_type.strip().lower()
    meta = metadata or {}
    if kind == "slack":
        return {"text": text, "username": sender}
    if kind == "discord":
        return {"content": text, "username": sender}
    if kind == "matrix":
        return {"msgtype": "m.text", "body": text}
    if kind == "signal":
        return {"message": text, "number": str(meta.get("number") or ""), "recipients": list(meta.get("recipients") or [])}
    return {
        "event": "archon.channel.message",
        "sender": sender,
        "text": text,
        "metadata": meta,
        "timestamp": _utc_now(),
    }


def _row_to_channel(row: sqlite3.Row) -> Dict[str, Any]:
    return {
        "channel_id": str(row["channel_id"]),
        "adapter_type": str(row["adapter_type"]),
        "name": str(row["name"]),
        "enabled": bool(row["enabled"]),
        "endpoint_url": str(row["endpoint_url"]),
        "require_hitl": bool(row["require_hitl"]),
        "extra": json.loads(row["extra_json"] or "{}"),
        "updated_at": str(row["updated_at"]),
    }


def list_channels(*, db_path: Optional[Path] = None) -> List[Dict[str, Any]]:
    with _connect(db_path) as conn:
        rows = conn.execute("SELECT * FROM channel_configs ORDER BY name ASC").fetchall()
        return [_row_to_channel(r) for r in rows]


def upsert_channel(
    *,
    channel_id: str,
    adapter_type: str,
    name: str,
    endpoint_url: str = "",
    enabled: bool = True,
    require_hitl: bool = False,
    extra: Optional[Dict[str, Any]] = None,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    cid = channel_id.strip().lower()
    if not cid:
        raise ValueError("channel_id darf nicht leer sein.")
    atype = adapter_type.strip().lower()
    if atype not in SUPPORTED_ADAPTERS:
        raise ValueError(f"Unbekannter Adapter-Typ {adapter_type!r}; erlaubt: {', '.join(SUPPORTED_ADAPTERS)}")
    clean_name = name.strip() or cid
    clean_url = _validate_endpoint_url(endpoint_url)
    now = _utc_now()

    with _connect(db_path) as conn:
        conn.execute(
            """
            INSERT INTO channel_configs (channel_id, adapter_type, name, enabled, endpoint_url, require_hitl, extra_json, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(channel_id) DO UPDATE SET
                adapter_type = excluded.adapter_type,
                name = excluded.name,
                enabled = excluded.enabled,
                endpoint_url = excluded.endpoint_url,
                require_hitl = excluded.require_hitl,
                extra_json = excluded.extra_json,
                updated_at = excluded.updated_at
            """,
            (cid, atype, clean_name, 1 if enabled else 0, clean_url, 1 if require_hitl else 0, json.dumps(extra or {}, ensure_ascii=False), now),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM channel_configs WHERE channel_id = ?", (cid,)).fetchone()
        assert row is not None
        return _row_to_channel(row)


def delete_channel(channel_id: str, *, db_path: Optional[Path] = None) -> bool:
    with _connect(db_path) as conn:
        cur = conn.execute("DELETE FROM channel_configs WHERE channel_id = ?", (channel_id.strip().lower(),))
        conn.commit()
        return cur.rowcount > 0


def send_channel_message(
    channel_id: str,
    *,
    text: str,
    sender: str = "Archon OS",
    metadata: Optional[Dict[str, Any]] = None,
    dry_run: bool = False,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    clean_text = text.strip()
    if not clean_text:
        raise ValueError("Nachrichtentext darf nicht leer sein.")
    cid = channel_id.strip().lower()
    msg_id = f"chm-{uuid.uuid4().hex[:12]}"
    now = _utc_now()

    with _connect(db_path) as conn:
        row = conn.execute("SELECT * FROM channel_configs WHERE channel_id = ?", (cid,)).fetchone()
        if row is None:
            raise KeyError(f"Kanal '{cid}' nicht gefunden.")
        ch = _row_to_channel(row)
        payload = format_adapter_payload(ch["adapter_type"], text=clean_text, sender=sender, metadata=metadata)

        if not ch["enabled"]:
            status = "blocked"
            note = "channel_disabled"
        elif ch["require_hitl"]:
            status = "pending_hitl"
            note = "awaiting_human_approval"
        elif dry_run or not ch["endpoint_url"]:
            status = "dry_run" if dry_run else "queued_no_endpoint"
            note = "simulated_delivery" if dry_run else "no_endpoint_configured"
        else:
            req = urllib.request.Request(
                ch["endpoint_url"],
                data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
                headers={"Content-Type": "application/json", "User-Agent": "Archon-OS-ChannelAdapter/1.0"},
                method="POST",
            )
            try:
                with urllib.request.urlopen(req, timeout=8.0) as resp:
                    code = int(getattr(resp, "status", 200))
                status = "delivered" if 200 <= code < 300 else "failed"
                note = f"http_{code}"
            except Exception as exc:
                status = "failed"
                note = type(exc).__name__

        conn.execute(
            """
            INSERT INTO channel_messages (id, channel_id, direction, sender, text, status, delivery_note, metadata_json, created_at)
            VALUES (?, ?, 'outbound', ?, ?, ?, ?, ?, ?)
            """,
            (msg_id, cid, sender, clean_text, status, note, json.dumps(metadata or {}, ensure_ascii=False), now),
        )
        conn.commit()
        return {
            "id": msg_id,
            "channel_id": cid,
            "adapter_type": ch["adapter_type"],
            "direction": "outbound",
            "status": status,
            "delivery_note": note,
            "payload": payload,
            "created_at": now,
        }


def receive_channel_message(
    channel_id: str,
    *,
    sender: str,
    text: str,
    metadata: Optional[Dict[str, Any]] = None,
    db_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Normalisiert eingehende Kanal-Nachrichten in das zentrale Audit-Protokoll."""
    cid = channel_id.strip().lower()
    clean_text = text.strip()
    if not clean_text:
        raise ValueError("Eingehende Nachricht darf nicht leer sein.")
    msg_id = f"chm-{uuid.uuid4().hex[:12]}"
    now = _utc_now()
    with _connect(db_path) as conn:
        conn.execute(
            """
            INSERT INTO channel_messages (id, channel_id, direction, sender, text, status, delivery_note, metadata_json, created_at)
            VALUES (?, ?, 'inbound', ?, ?, 'received', 'normalized', ?, ?)
            """,
            (msg_id, cid, sender.strip() or "external", clean_text, json.dumps(metadata or {}, ensure_ascii=False), now),
        )
        conn.commit()
    return {
        "id": msg_id,
        "channel_id": cid,
        "direction": "inbound",
        "sender": sender.strip() or "external",
        "text": clean_text,
        "status": "received",
        "created_at": now,
    }


def list_channel_messages(*, channel_id: Optional[str] = None, limit: int = 50, db_path: Optional[Path] = None) -> List[Dict[str, Any]]:
    cap = max(1, min(200, int(limit)))
    with _connect(db_path) as conn:
        if channel_id:
            rows = conn.execute(
                "SELECT * FROM channel_messages WHERE channel_id = ? ORDER BY created_at DESC LIMIT ?",
                (channel_id.strip().lower(), cap),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM channel_messages ORDER BY created_at DESC LIMIT ?",
                (cap,),
            ).fetchall()
        return [
            {
                "id": str(r["id"]),
                "channel_id": str(r["channel_id"]),
                "direction": str(r["direction"]),
                "sender": str(r["sender"]),
                "text": str(r["text"]),
                "status": str(r["status"]),
                "delivery_note": str(r["delivery_note"]),
                "metadata": json.loads(r["metadata_json"] or "{}"),
                "created_at": str(r["created_at"]),
            }
            for r in rows
        ]
