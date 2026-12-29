"""
calendar_oauth.py
=================
OAuth-Konfiguration und Token-Ablauf fuer Kalenderquellen.
P3-B Strangler: Logik aus backend/operations_calendar.py (Verhalten unveraendert).
"""

from __future__ import annotations

import datetime
import json
import os
import uuid
from typing import Any, Dict

from archon.core.runtime import logger
from backend._mixin_protocols import CalendarMixinBase


class CalendarOAuthMixin(CalendarMixinBase):
    """Domänenmixin des Operations-Kalenders."""

    _oauth_states: Dict[str, Dict[str, Any]] = {}

    def _oauth_cfg_path(self) -> str:
        cfg = os.path.join(os.path.dirname(self.data_dir), "config")
        os.makedirs(cfg, exist_ok=True)
        return os.path.join(cfg, "calendar_oauth.json")

    def get_oauth_config(self, mask_secret: bool = True) -> Dict[str, Any]:
        p = self._oauth_cfg_path()
        data: Dict[str, Any] = {"google": {"client_id": "", "client_secret": ""}, "outlook": {"client_id": "", "client_secret": ""}}
        if os.path.isfile(p):
            try:
                with open(p, "r", encoding="utf-8") as f:
                    loaded = json.load(f)
                if isinstance(loaded, dict):
                    data.update(loaded)
            except (OSError, ValueError) as exc:
                logger.warning(f"[Calendar] Kalender-Einstellungen {p} nicht lesbar: {exc}")
        if mask_secret:
            out = {}
            for k, v in data.items():
                if isinstance(v, dict):
                    out[k] = {
                        "client_id": v.get("client_id") or "",
                        "has_secret": bool(v.get("client_secret")),
                    }
            return out
        return data

    def save_oauth_config(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        cur = self.get_oauth_config(mask_secret=False)
        for prov in ("google", "outlook"):
            if isinstance(payload.get(prov), dict):
                entry = cur.setdefault(prov, {})
                if "client_id" in payload[prov]:
                    entry["client_id"] = str(payload[prov]["client_id"] or "").strip()
                if payload[prov].get("client_secret"):
                    entry["client_secret"] = str(payload[prov]["client_secret"]).strip()
        p = self._oauth_cfg_path()
        tmp = f"{p}.tmp.{os.getpid()}"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(cur, f, ensure_ascii=False, indent=2)
        os.replace(tmp, p)
        return self.get_oauth_config(mask_secret=True)

    def build_oauth_authorize_url(self, provider: str, redirect_uri: str, source_name: str = "") -> str:
        import urllib.parse

        prov = "google" if "google" in provider else "outlook"
        cfg = self.get_oauth_config(mask_secret=False).get(prov) or {}
        cid = str(cfg.get("client_id") or "").strip()
        if not cid:
            raise ValueError(f"OAuth client_id fuer {prov} fehlt in Settings -> Kalender.")
        state = uuid.uuid4().hex
        self._oauth_states[state] = {
            "provider": prov,
            "redirect_uri": redirect_uri,
            "source_name": source_name or ("Google Calendar" if prov == "google" else "Microsoft 365"),
            "created_at": datetime.datetime.now(datetime.timezone.utc).timestamp(),
        }
        if prov == "google":
            qs = urllib.parse.urlencode({
                "client_id": cid,
                "redirect_uri": redirect_uri,
                "response_type": "code",
                "scope": "https://www.googleapis.com/auth/calendar",
                "access_type": "offline",
                "prompt": "consent",
                "state": state,
            })
            return f"https://accounts.google.com/o/oauth2/v2/auth?{qs}"
        qs = urllib.parse.urlencode({
            "client_id": cid,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": "offline_access Calendars.ReadWrite",
            "state": state,
        })
        return f"https://login.microsoftonline.com/common/oauth2/v2.0/authorize?{qs}"

    def complete_oauth_callback(self, code: str, state: str) -> Dict[str, Any]:
        import urllib.parse
        import urllib.request

        st = self._oauth_states.pop(state, None)
        if not st:
            raise ValueError("invalid_or_expired_oauth_state")
        prov = st["provider"]
        cfg = self.get_oauth_config(mask_secret=False).get(prov) or {}
        token_url = (
            "https://oauth2.googleapis.com/token"
            if prov == "google"
            else "https://login.microsoftonline.com/common/oauth2/v2.0/token"
        )
        form = urllib.parse.urlencode({
            "client_id": cfg.get("client_id") or "",
            "client_secret": cfg.get("client_secret") or "",
            "code": code,
            "redirect_uri": st["redirect_uri"],
            "grant_type": "authorization_code",
        }).encode("utf-8")
        req = urllib.request.Request(token_url, data=form, headers={"Content-Type": "application/x-www-form-urlencoded"}, method="POST")
        with urllib.request.urlopen(req, timeout=15) as resp:
            tok = json.loads(resp.read().decode("utf-8"))
        expires_in = int(tok.get("expires_in") or 3600)
        expires_at = datetime.datetime.now(datetime.timezone.utc).timestamp() + expires_in
        provider = "google_oauth" if prov == "google" else "outlook_oauth"
        known = next((s for s in self.list_sources() if s.get("provider") == provider and s.get("name") == st["source_name"]), None)
        src = self.upsert_source({
            **({"id": known["id"]} if known else {}),
            "name": st["source_name"],
            "provider": provider,
            "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events" if prov == "google" else "https://graph.microsoft.com/v1.0/me/events",
            "access_token": tok.get("access_token") or "",
            "refresh_token": tok.get("refresh_token") or "",
            "expires_at": expires_at,
            "two_way_sync": True,
            "enabled": True,
        })
        return src

    def _ensure_fresh_oauth_token(self, src: Dict[str, Any]) -> str:
        import urllib.parse
        import urllib.request

        token = str(src.get("access_token") or src.get("password") or "").strip()
        refresh = str(src.get("refresh_token") or "").strip()
        expires_at = float(src.get("expires_at") or 0)
        now_ts = datetime.datetime.now(datetime.timezone.utc).timestamp()
        if refresh and expires_at and (now_ts >= expires_at - 60):
            prov = "google" if src.get("provider") == "google_oauth" else "outlook"
            cfg = self.get_oauth_config(mask_secret=False).get(prov) or {}
            token_url = (
                "https://oauth2.googleapis.com/token"
                if prov == "google"
                else "https://login.microsoftonline.com/common/oauth2/v2.0/token"
            )
            form = urllib.parse.urlencode({
                "client_id": cfg.get("client_id") or "",
                "client_secret": cfg.get("client_secret") or "",
                "refresh_token": refresh,
                "grant_type": "refresh_token",
            }).encode("utf-8")
            req = urllib.request.Request(token_url, data=form, headers={"Content-Type": "application/x-www-form-urlencoded"}, method="POST")
            with urllib.request.urlopen(req, timeout=12) as resp:
                tok = json.loads(resp.read().decode("utf-8"))
            if tok.get("access_token"):
                token = str(tok["access_token"])
                new_exp = now_ts + int(tok.get("expires_in") or 3600)
                with self._lock:
                    sources = self.list_sources()
                    for item in sources:
                        if item.get("id") == src.get("id"):
                            item["access_token"] = token
                            item["expires_at"] = new_exp
                            if tok.get("refresh_token"):
                                item["refresh_token"] = tok["refresh_token"]
                            break
                    self.save_sources(sources)
        if not token:
            raise ValueError(f"{src.get('provider')}_token_missing")
        return token
