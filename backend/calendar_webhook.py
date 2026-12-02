"""
calendar_webhook.py
===================
Webhook-Watches, Push-Verarbeitung und RSVP-IMAP.
P3-B Strangler: Logik aus backend/operations_calendar.py (Verhalten unveraendert).
"""

from __future__ import annotations

import datetime
import hmac
import json
import os
import secrets
import uuid
from typing import Any, Dict, List

from archon.core.runtime import logger
from backend._mixin_protocols import CalendarMixinBase


class CalendarWebhookMixin(CalendarMixinBase):
    """Domänenmixin des Operations-Kalenders."""

    def register_webhook_watch(self, src_id: str, webhook_url: str) -> Dict[str, Any]:
        import urllib.request

        sources = self.list_sources()
        src = next((s for s in sources if s.get("id") == src_id), None)
        if not src:
            raise KeyError("source_not_found")
        prov = str(src.get("provider") or "")
        token = self._ensure_fresh_oauth_token(src)
        watch_id = f"archon_{src_id}_{uuid.uuid4().hex[:8]}"
        # M8a: clientState ist ein UNABHÄNGIGES Geheimnis, nicht die öffentliche
        # watch_id. Nur serverseitig in den Sources speichern, nie im Response.
        client_state = secrets.token_urlsafe(32)

        if prov == "google_oauth":
            # clientState ist der gemeinsame Geheimwert für eingehende Pushs.
            # Ohne ihn kann der Webhook-Endpunkt keine legitimen von fremden
            # Notifications unterscheiden (Audit-Lauf 5, K1).
            body = json.dumps({
                "id": watch_id,
                "type": "web_hook",
                "address": webhook_url,
                "clientState": client_state,
            }).encode("utf-8")
            req = urllib.request.Request(
                "https://www.googleapis.com/calendar/v3/calendars/primary/events/watch",
                data=body,
                headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=12) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            exp = data.get("expiration")
        elif prov == "outlook_oauth":
            exp_dt = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=2)).strftime("%Y-%m-%dT%H:%M:%SZ")
            body = json.dumps({
                "changeType": "created,updated,deleted",
                "notificationUrl": webhook_url,
                "resource": "me/events",
                "expirationDateTime": exp_dt,
                "clientState": client_state,
            }).encode("utf-8")
            req = urllib.request.Request(
                "https://graph.microsoft.com/v1.0/subscriptions",
                data=body,
                headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=12) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            watch_id = str(data.get("id") or watch_id)
            exp = data.get("expirationDateTime") or exp_dt
        else:
            raise ValueError("Webhook Watch wird nur fuer google_oauth und outlook_oauth unterstuetzt.")

        with self._lock:
            all_s = self.list_sources()
            for item in all_s:
                if item.get("id") == src_id:
                    item["watch_id"] = watch_id
                    item["client_state"] = client_state
                    item["watch_expires_at"] = exp
                    break
            self.save_sources(all_s)
        return {"watch_id": watch_id, "expires_at": exp, "provider": prov}

    def handle_webhook_push(self, channel_id: str = "", client_state: str = "") -> Dict[str, Any]:
        """Nur Pushs mit bekannter watch_id/clientState dürfen Syncs auslösen (K1).

        Google liefert die watch_id in `X-Goog-Channel-ID` und den clientState in
        `X-Goog-Channel-Token`; Microsoft Graph sendet den clientState im Body.
        Ein Match allein auf den Provider würde jeden unauthentifizierten POST
        auf den Webhook-Endpunkt zum Sync aller OAuth-Quellen machen.
        """
        sources = self.list_sources()
        known = [s for s in sources if s.get("enabled") and s.get("watch_id")]

        def _matches(source: Dict[str, Any], candidate: str) -> bool:
            if not candidate:
                return False
            expected = str(source.get("watch_id") or "")
            return bool(expected) and hmac.compare_digest(expected, str(candidate))

        # D06/MED: Kanal-ID UND clientState — niemals ODER. Ohne gespeicherten
        # clientState (Legacy-Watch) darf KEIN Push gematcht werden; die
        # oeffentliche watch_id allein ist kein Authentifizierungsbeweis.
        matched: List[Dict[str, Any]] = []
        for source in known:
            stored_state = str(source.get("client_state") or "").strip()
            channel_ok = _matches(source, channel_id)
            state_ok = (
                bool(stored_state) and bool(client_state)
                and hmac.compare_digest(stored_state, str(client_state))
            )
            if channel_ok and state_ok:
                matched.append(source)
        if not matched:
            logger.info("[Calendar] Push-Webhook ohne gueltigen Kanal verworfen")
            return {"synced": [], "matched": False, "authenticated": False}

        synced: List[Dict[str, Any]] = []
        for s in matched:
            try:
                res = self.sync_source(s["id"])
                synced.append({
                    "source_id": s["id"],
                    "status": "success",
                    "imported": int(res.get("imported", 0) or 0),
                })
            except Exception as exc:
                synced.append({"source_id": s["id"], "status": "error", "error": str(exc)})

        failed = [e for e in synced if e.get("status") == "error"]
        succeeded = [e for e in synced if e.get("status") != "error"]
        imported_count = sum(int(e.get("imported", 0) or 0) for e in succeeded)
        if failed:
            status = "partial_failure" if succeeded else "error"
            logger.error(
                "[Calendar] Push-Webhook Sync unvollständig: %s Fehler, %s Erfolge, %s Importe",
                len(failed), len(succeeded), imported_count,
            )
            # Fassade bleibt der Patch-Punkt für den Audit-Hook (wie vor P3-B).
            from backend.runtime_hooks import resolve_hook
            _audit_webhook_status = resolve_hook("backend.operations_calendar", "_audit_webhook_status")
            _audit_webhook_status(
                status=status,
                failed_count=len(failed),
                succeeded_count=len(succeeded),
                imported_count=imported_count,
                errors=[str(e.get("error") or "") for e in failed],
            )
        else:
            status = "success"

        try:
            from backend.workflow_scheduler import dispatch_workflow_event
            dispatch_workflow_event(
                source="calendar",
                event_type="webhook_synced",
                title=f"Push-Webhook Sync ({status}, {len(synced)} Quelle(n))",
                summary=str(synced),
                payload={"synced": synced, "status": status, "failed_count": len(failed),
                         "imported_count": imported_count},
            )
        except Exception as exc:
            logger.warning(f"[Calendar] Push-Webhook Event-Dispatch fehlgeschlagen: {exc}")
        return {
            "synced": synced,
            "matched": True,
            "authenticated": True,
            "status": status,
            "failed_count": len(failed),
            "succeeded_count": len(succeeded),
            "imported_count": imported_count,
        }

    def process_rsvp_ics_text(self, ics_text: str) -> List[Dict[str, Any]]:
        import re

        txt = str(ics_text or "").replace("\r\n ", "").replace("\n ", "")
        if "METHOD:REPLY" not in txt.upper() and "PARTSTAT=" not in txt.upper():
            return []
        uid_m = re.search(r"UID:([^\r\n]+)", txt, re.IGNORECASE)
        if not uid_m:
            return []
        uid_raw = uid_m.group(1).strip()
        ev_id = uid_raw.replace("archon-", "").split("@")[0]

        updates: List[Dict[str, Any]] = []
        for m in re.finditer(r"ATTENDEE([^:\r\n]*):mailto:([^\r\n]+)", txt, re.IGNORECASE):
            params, email = m.group(1).upper(), m.group(2).strip().lower()
            p_m = re.search(r"PARTSTAT=(ACCEPTED|DECLINED|TENTATIVE|NEEDS-ACTION)", params)
            partstat = p_m.group(1).lower() if p_m else "pending"
            if partstat == "needs-action":
                partstat = "pending"
            try:
                res = self.update_rsvp(ev_id, email=email, status=partstat)
                updates.append({"event_id": ev_id, "email": email, "status": partstat, "rsvp_status": res.get("rsvp_status")})
            except KeyError as exc:
                logger.debug(f"[Calendar] RSVP-Event {ev_id} nicht gefunden: {exc}")
        return updates

    def poll_imap_rsvp_replies(self) -> Dict[str, Any]:
        import email as py_email
        import imaplib

        host = os.environ.get("IMAP_HOST", "").strip()
        user = os.environ.get("IMAP_USER", "").strip()
        pw = os.environ.get("IMAP_PASS", "").strip()
        port = int(os.environ.get("IMAP_PORT", "993") or 993)

        cfg_path = os.path.join(os.path.dirname(self.data_dir), "config", "email_config.json")
        if (not host or not user or not pw) and os.path.isfile(cfg_path):
            try:
                with open(cfg_path, "r", encoding="utf-8") as f:
                    cfg = json.load(f) or {}
                host = host or str(cfg.get("imap_host") or "")
                user = user or str(cfg.get("imap_user") or cfg.get("email") or "")
                pw = pw or str(cfg.get("imap_pass") or cfg.get("password") or "")
            except (OSError, ValueError) as exc:
                logger.warning(f"[Calendar] IMAP-Konfiguration konnte nicht gelesen werden: {exc}")

        if not host or not user or not pw:
            return {"polled": 0, "updated": [], "reason": "imap_not_configured"}

        all_updates: List[Dict[str, Any]] = []
        polled = 0
        with imaplib.IMAP4_SSL(host, port) as imap:
            imap.login(user, pw)
            imap.select("INBOX")
            _, data = imap.search(None, "UNSEEN")
            ids = (data[0] or b"").split()[-25:]
            for msg_id in ids:
                polled += 1
                msg_id_str = msg_id.decode("ascii", errors="ignore") if isinstance(msg_id, bytes) else str(msg_id)
                _, msg_data = imap.fetch(msg_id_str, "(RFC822)")
                if not msg_data or not isinstance(msg_data[0], tuple):
                    continue
                msg = py_email.message_from_bytes(msg_data[0][1])
                for part in msg.walk():
                    ctype = part.get_content_type()
                    fname = str(part.get_filename() or "").lower()
                    if ctype == "text/calendar" or fname.endswith(".ics"):
                        payload_b = part.get_payload(decode=True)
                        if isinstance(payload_b, bytes) and payload_b:
                            all_updates.extend(self.process_rsvp_ics_text(payload_b.decode("utf-8", errors="ignore")))
        return {"polled": polled, "updated": all_updates}
