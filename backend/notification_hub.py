"""
backend/notification_hub.py
Zentraler Multi-Channel Notification Hub für Archon OS (Pillar 3 & 6).
Routet Systemereignisse nach Schweregrad und Ruhezeit-Richtlinien:
- INFO: Nur UI-Toast / Dashboard-Feed
- WARNING: Dashboard-Feed + Audit-Log (+ Telegram tagsüber)
- CRITICAL: P0-Briefing in den CEO-Posteingang + Telegram-Push (durchbricht Ruhezeiten)
- RUHEZEITEN: Nachts (z. B. 22:00–07:00 Uhr) werden nicht-kritische CEO-Pings stummgeschaltet
  und für das Morgen-Standup gepuffert.
"""

import datetime
import json
import os
import sqlite3
import sys
import threading
from typing import Any, Dict, List, Optional, Tuple

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
try:
    from backend.db_paths import resolve_db as _resolve_db
    DB_PATH = _resolve_db("agentic_memory.db")
except Exception:
    DB_PATH = os.path.join(WORKSPACE_DIR, "data", "agentic_memory.db")

def _ceo_inbox_priority(severity: str) -> str:
    """CRITICAL → P0, WARNING → P1, INFO → P2 (CEO-Posteingang zuerst)."""
    return {"CRITICAL": "P0", "WARNING": "P1"}.get(str(severity or "").upper(), "P2")


def _telegram_delivery_from_ceo_chain(briefing: Dict[str, Any]) -> bool:
    """N10-F04/N06-F02: Telegram-Nachweis NUR aus der kanonischen Kette.

    `default -> telegram_bot -> executive_decision_architect -> Teams`.
    Die blosse Persistenzquittung des CEO-Posteingangs ist KEIN Zustellnachweis.
    Dieses Modul sendet nicht direkt; es liest ausschliesslich einen bereits
    signierten Kettenerfolg aus der Quittung.
    """
    if not isinstance(briefing, dict) or briefing.get("submitted") is False:
        return False
    result = briefing.get("result")
    result = result if isinstance(result, dict) else {}
    state = str(result.get("delivery_state") or briefing.get("delivery_state") or "").strip().lower()
    if state not in ("delivered", "forwarded_acknowledged", "telegram_delivered"):
        return False
    chain = result.get("canonical_chain") or result.get("chain") or []
    chain_text = " -> ".join(str(x) for x in chain) if isinstance(chain, (list, tuple)) else str(chain)
    chain_text = chain_text.lower()
    if not all(token in chain_text for token in ("telegram_bot", "executive_decision_architect")):
        return False
    ack = result.get("telegram_ack") or result.get("delivery_ack") or {}
    if not isinstance(ack, dict):
        return False
    return bool(any(str(ack.get(key) or "").strip() for key in
                    ("execution_id", "message_id", "ack_id")))


def _submit_ceo_briefing(text: str, severity: str, title: str, category: str) -> Dict[str, Any]:
    """Meldung mit Prioritätsflag an den CEO-Posteingang, nie direkt Telegram.

    `backend.ceo_inbox` entsteht parallel in einer anderen Welle und wird
    deshalb defensiv importiert. Ist der CEO nicht erreichbar, wird NUR
    ein Eskalationshinweis für `default` zurückgegeben — der gekennzeichnete
    Notfall-Botversand liegt nicht in diesem Modul.
    """
    payload = {
        "text": str(text or ""),
        "priority": _ceo_inbox_priority(severity),
        "source": "notification_hub",
        "channel": "ceo_inbox",
        "title": str(title or "")[:300],
        "category": str(category or "system"),
        "created_at": datetime.datetime.now().isoformat(),
    }
    try:
        import importlib
        ceo_inbox = importlib.import_module("backend.ceo_inbox")
    except Exception as exc:
        logger_like = f"[NotificationHub] CEO-Posteingang nicht verfügbar: {exc}"
        print(logger_like, file=sys.stderr)
        return {**payload, "submitted": False, "delivered": False,
                "fallback": "DEFAULT_ESCALATION_REQUIRED"}
    candidates = ("submit_to_ceo", "submit_briefing", "submit_to_ceo_inbox", "submit_message", "submit")
    for name in candidates:
        fn = getattr(ceo_inbox, name, None)
        if not callable(fn):
            continue
        try:
            if name == "submit_to_ceo":
                result = fn(
                    source=str(payload.get("source") or "notification_hub"),
                    priority=str(payload.get("priority") or "P2"),
                    payload=payload,
                    trace_id=str(payload.get("trace_id") or ""),
                )
            else:
                result = fn(payload)
        except TypeError:
            try:
                result = fn(**payload)
            except TypeError:
                continue
        delivered = bool(result.get("delivered", True)) if isinstance(result, dict) else bool(result)
        return {**payload, "submitted": True, "delivered": delivered, "result": result}
    return {**payload, "submitted": False, "delivered": False,
            "fallback": "DEFAULT_ESCALATION_REQUIRED"}


class NotificationHub:
    def __init__(self, db_path: str = DB_PATH):
        self.db_path = db_path
        self._dedup_lock = threading.Lock()
        try:
            os.makedirs(os.path.dirname(os.path.abspath(self.db_path)), exist_ok=True)
        except Exception as exc:
            print(f"[NotificationHub] Warnung: Datenverzeichnis konnte nicht erstellt werden: {exc}", file=sys.stderr)
        self._init_db()

    def _get_conn(self):
        conn = sqlite3.connect(self.db_path, timeout=10.0)
        conn.execute("PRAGMA busy_timeout=5000;")
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self):
        with self._get_conn() as conn:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS system_notifications (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT NOT NULL,
                    message TEXT NOT NULL,
                    severity TEXT NOT NULL DEFAULT 'INFO',
                    category TEXT NOT NULL DEFAULT 'system',
                    channels_dispatched TEXT,
                    suppressed_by_quiet_hours INTEGER DEFAULT 0,
                    dedup_key TEXT,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            """)
            # Sichere Spalten-Migration falls Tabelle bereits existiert
            try:
                conn.execute("ALTER TABLE system_notifications ADD COLUMN suppressed_by_quiet_hours INTEGER DEFAULT 0")
            except Exception as exc:
                print(f"[NotificationHub] Warnung: Spalten-Migration 'suppressed_by_quiet_hours' übersprungen (vermutlich bereits vorhanden): {exc}", file=sys.stderr)
            try:
                conn.execute("ALTER TABLE system_notifications ADD COLUMN dedup_key TEXT")
            except Exception:
                pass
            conn.execute("CREATE INDEX IF NOT EXISTS idx_system_notifications_dedup ON system_notifications(dedup_key)")
            conn.commit()

    def _get_policy(self) -> Dict[str, Any]:
        """Liest die Benachrichtigungs- und Ruhezeit-Einstellungen aus settings.json."""
        default_policy = {
            "enabled": True,
            "quiet_hours_enabled": True,
            "quiet_hours_start": "22:00",
            "quiet_hours_end": "07:00",
            "allow_critical_during_quiet_hours": True,
            "telegram_enabled": True,
            "telegram_min_severity": "WARNING",
            "web_push_enabled": True,
        }
        try:
            from backend.autonomy_settings import get_module_config
            cfg = get_module_config("notification_policy")
            if cfg and isinstance(cfg, dict):
                default_policy.update(cfg)
        except Exception as exc:
            print(f"[NotificationHub] Warnung: Benachrichtigungs-Policy nicht lesbar, nutze Defaults: {exc}", file=sys.stderr)
        return default_policy

    def get_policy(self) -> Dict[str, Any]:
        """Gibt die aktuellen Richtlinien zurück."""
        return self._get_policy()

    def update_policy(self, updates: Dict[str, Any]) -> Dict[str, Any]:
        """Aktualisiert die Benachrichtigungs- und Ruhezeit-Einstellungen persistent."""
        try:
            from backend.autonomy_settings import save_autonomy_settings
            save_autonomy_settings({"notification_policy": updates})
        except Exception as e:
            print(f"[NotificationHub] Fehler beim Speichern der Policy: {e}", file=sys.stderr)
        return self._get_policy()

    def is_in_quiet_hours(self, now: Optional[datetime.datetime] = None) -> bool:
        """Prüft, ob die aktuelle Zeit im konfigurierten Ruhezeit-Intervall liegt."""
        policy = self._get_policy()
        if not policy.get("enabled", True) or not policy.get("quiet_hours_enabled", True):
            return False

        if now is None:
            now = datetime.datetime.now()

        current_time = now.time()
        try:
            s_hour, s_min = map(int, policy.get("quiet_hours_start", "22:00").split(":"))
            e_hour, e_min = map(int, policy.get("quiet_hours_end", "07:00").split(":"))
            start = datetime.time(s_hour, s_min)
            end = datetime.time(e_hour, e_min)
        except Exception:
            start = datetime.time(22, 0)
            end = datetime.time(7, 0)

        if start <= end:
            return start <= current_time <= end
        else:
            # Nachtübergreifend (z. B. 22:00 bis 07:00)
            return current_time >= start or current_time <= end

    def _dispatch_web_push(
        self,
        *,
        sev: str,
        category: str,
        policy: Dict[str, Any],
        in_quiet: bool,
        metadata: Optional[Dict[str, Any]],
        dispatched_channels: List[str],
    ) -> Tuple[Optional[Dict[str, Any]], bool]:
        """Leitet sparsame Meldungen an Web Push weiter (nie Nachrichtentext/Befehle)."""
        if not policy.get("enabled", True) or not policy.get("web_push_enabled", True):
            return None, False
        meta = metadata if isinstance(metadata, dict) else {}
        cat_l = str(category or "").lower()
        is_critical = sev == "CRITICAL"
        is_warning = sev == "WARNING"
        should_push = (
            is_critical
            or (is_warning and policy.get("telegram_min_severity", "WARNING") == "WARNING")
            or any(tok in cat_l for tok in ("approval", "freigabe", "gate", "decision", "video", "budget", "blocked"))
            or bool(meta.get("push_kind"))
        )
        if not should_push:
            return None, False
        allow_crit = bool(policy.get("allow_critical_during_quiet_hours", True))
        if in_quiet and not (is_critical and allow_crit):
            dispatched_channels.append("web_push_quiet_suppressed")
            return {"sent": 0, "suppressed_by_quiet_hours": True, "reason": "quiet_hours"}, True
        try:
            from backend.web_push import send_notification_push

            res = send_notification_push(
                who=meta.get("who"),
                kind=meta.get("push_kind"),
                category=category,
                task_id=str(meta.get("task_id") or ""),
                user_id=meta.get("user_id"),
                in_quiet_hours=in_quiet,
                is_critical=is_critical,
                allow_critical_during_quiet_hours=allow_crit,
            )
        except Exception as exc:
            print(f"[NotificationHub] Web-Push-Versand fehlgeschlagen: {exc}", file=sys.stderr)
            dispatched_channels.append("web_push_failed")
            return {"sent": 0, "failed": 1, "reason": "error"}, False
        if res.get("blocked_zero_egress"):
            dispatched_channels.append("web_push_blocked_zero_egress")
        elif res.get("sent", 0) > 0:
            dispatched_channels.append("web_push")
        elif res.get("failed", 0) > 0:
            dispatched_channels.append("web_push_failed")
        return res, False

    def dispatch_notification(
        self,
        title: str,
        message: str,
        severity: str = "INFO",
        category: str = "system",
        metadata: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        """Verteilt eine Benachrichtigung basierend auf Dringlichkeit und Ruhezeiten."""
        meta = metadata if isinstance(metadata, dict) else {}
        dedup_key = str(meta.get("dedup_key") or "").strip()[:180]
        skip_telegram = bool(meta.get("skip_telegram"))
        if dedup_key:
            with self._dedup_lock:
                with self._get_conn() as conn:
                    existing = conn.execute(
                        "SELECT id FROM system_notifications WHERE dedup_key = ? LIMIT 1",
                        (dedup_key,),
                    ).fetchone()
                if existing:
                    return {
                        "status": "deduplicated",
                        "deduplicated": True,
                        "notification_id": existing["id"],
                        "severity": severity.upper().strip(),
                        "channels": [],
                        "in_quiet_hours": False,
                        "suppressed_by_quiet_hours": False,
                        "telegram_delivered": None,
                        "web_push": {
                            "sent": 0,
                            "failed": 0,
                            "pruned": 0,
                            "skipped_expired": 0,
                            "skipped_prefs": 0,
                            "blocked_zero_egress": False,
                            "suppressed_by_quiet_hours": False,
                            "reason": "deduplicated",
                        },
                        "title": title,
                    }

        sev = severity.upper().strip()
        is_critical = sev == "CRITICAL"
        policy = self._get_policy()
        in_quiet = self.is_in_quiet_hours()
        dispatched_channels = ["ui_feed"]
        was_suppressed = False
        # N10-F04: CRITICAL ohne Zustellnachweis ist KEIN Erfolg.
        telegram_delivered: Optional[bool] = None

        # Maskiere sensible Daten in der Nachricht
        try:
            from backend.secret_masker import mask_sensitive_text
            clean_msg, _ = mask_sensitive_text(message)
        except Exception:
            clean_msg = message

        # Telegram-Entscheidung (skip_telegram=True verhindert Doppelversand bei direktem Telegram-Pfad)
        tg_allowed = policy.get("telegram_enabled", True) and not skip_telegram
        if tg_allowed:
            # Relevanz prüfen
            is_critical = (sev == "CRITICAL")
            is_warning = (sev == "WARNING")
            is_budget_warn = (is_warning and "budget" in category.lower())
            
            should_push = is_critical or is_budget_warn or (is_warning and policy.get("telegram_min_severity") == "WARNING")

            if should_push:
                if in_quiet and not (is_critical and policy.get("allow_critical_during_quiet_hours", True)):
                    # Stummgeschaltet wegen Ruhezeit
                    was_suppressed = True
                    dispatched_channels.append("ceo_inbox_quiet_suppressed")
                else:
                    # N10-F04: CRITICAL durchbricht die Ruhezeit. Der Push
                    # läuft AUSSCHLIESSLICH über die kanonische Kette
                    # default -> telegram_bot -> executive_decision_architect
                    # -> Teams. Dieses Modul sendet NICHT direkt an Telegram.
                    # Der CEO-Posteingang ist der Zustellnachweis; eine
                    # Nichtzustellung wird unten als ceo_inbox_unavailable
                    # sichtbar und nie als Erfolg quittiert.
                    try:
                        briefing = _submit_ceo_briefing(
                            clean_msg, sev, title, category,
                        )
                        # Soll (kanonische Kette): Zustellnachweis NUR aus
                        # einem echten Bot-Ack der CEO-Kette. `delivered` der
                        # Inbox ist eine Persistenzquittung und zaehlt nicht.
                        telegram_delivered = _telegram_delivery_from_ceo_chain(briefing)
                        dispatched_channels.append(
                            "ceo_inbox" if briefing.get("submitted") else "ceo_inbox_unavailable"
                        )
                        dispatched_channels.append(
                            "telegram" if telegram_delivered else "telegram_failed"
                        )
                        if not telegram_delivered:
                            print(
                                f"[NotificationHub] Telegram-Ack der kanonischen Kette fehlt: "
                                f"{briefing.get('fallback') or 'no_chain_ack'}",
                                file=sys.stderr,
                            )
                    except Exception as e:
                        print(f"[NotificationHub] CEO-Briefing fehlgeschlagen: {e}", file=sys.stderr)
                        telegram_delivered = False
                        dispatched_channels.append("ceo_inbox_unavailable")
                        dispatched_channels.append("telegram_failed")

        web_push_result, push_suppressed = self._dispatch_web_push(
            sev=sev,
            category=category,
            policy=policy,
            in_quiet=in_quiet,
            metadata=metadata,
            dispatched_channels=dispatched_channels,
        )
        was_suppressed = was_suppressed or push_suppressed

        # In SQLite protokollieren (unter dedup_key-Lock, damit parallele Aufrufe nicht doppelt schreiben)
        with self._dedup_lock:
            if dedup_key:
                with self._get_conn() as conn:
                    existing = conn.execute(
                        "SELECT id FROM system_notifications WHERE dedup_key = ? LIMIT 1",
                        (dedup_key,),
                    ).fetchone()
                if existing:
                    return {
                        "status": "deduplicated",
                        "deduplicated": True,
                        "notification_id": existing["id"],
                        "severity": sev,
                        "channels": [],
                        "in_quiet_hours": in_quiet,
                        "suppressed_by_quiet_hours": False,
                        "telegram_delivered": None,
                        "web_push": {"sent": 0, "failed": 0, "pruned": 0, "skipped_expired": 0, "skipped_prefs": 0, "blocked_zero_egress": False, "suppressed_by_quiet_hours": False, "reason": "deduplicated"},
                        "title": title,
                    }
            with self._get_conn() as conn:
                cur = conn.cursor()
                cur.execute("""
                    INSERT INTO system_notifications (
                        title, message, severity, category, channels_dispatched, 
                        suppressed_by_quiet_hours, dedup_key, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                """, (title, clean_msg, sev, category, json.dumps(dispatched_channels), 1 if was_suppressed else 0, dedup_key or None))
                conn.commit()
                notif_id = cur.lastrowid

        return {
            "status": "error" if (is_critical and telegram_delivered is False) else "success",
            "notification_id": notif_id,
            "severity": sev,
            "channels": dispatched_channels,
            "in_quiet_hours": in_quiet,
            "suppressed_by_quiet_hours": was_suppressed,
            "telegram_delivered": telegram_delivered,
            "web_push": web_push_result,
            "title": title
        }

    def get_suppressed_digest(self, since_hours: int = 12) -> List[Dict[str, Any]]:
        """Liefert während der Ruhezeiten gepufferte Benachrichtigungen (z. B. für das 08:00 Standup)."""
        with self._get_conn() as conn:
            cur = conn.cursor()
            cur.execute("""
                SELECT * FROM system_notifications 
                WHERE suppressed_by_quiet_hours = 1 
                  AND created_at >= datetime('now', ?)
                ORDER BY id ASC
            """, (f"-{since_hours} hours",))
            return [dict(r) for r in cur.fetchall()]

    def list_recent(self, limit: int = 50) -> List[Dict[str, Any]]:
        with self._get_conn() as conn:
            cur = conn.cursor()
            cur.execute("SELECT * FROM system_notifications ORDER BY id DESC LIMIT ?", (limit,))
            rows = []
            for r in cur.fetchall():
                d = dict(r)
                try:
                    d["channels_dispatched"] = json.loads(d["channels_dispatched"])
                except Exception:
                    d["channels_dispatched"] = []
                rows.append(d)
            return rows

# Globales Singleton
notification_hub = NotificationHub()

def get_notification_hub() -> NotificationHub:
    return notification_hub

