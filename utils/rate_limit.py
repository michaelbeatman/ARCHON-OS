"""
Rate-Limiting als ASGI-Middleware (In-Memory, Token-Bucket).

Ausgangslage: 200+ Endpunkte ohne jede Bremse — darunter teure und gefährliche
Ziele wie `/api/sandbox`, `/api/v1/container/exec`, die Update-Endpunkte und die
Proxy-Pfade. Ein einzelner Client konnte den Stack mit wenigen hundert
Requests/s ausbremsen.

Bewusste Entscheidungen:

* **Kein neues Paket.** `slowapi`/`limits` sind nicht installiert und ein
  Paket-Nachinstallieren in einem live laufenden Container ist ein eigenes
  Risiko. Der Bucket ist ~60 Zeilen und reicht für einen Single-Host-Deployment.
* **Kein neuer Endpunkt.** Routen-Parität (585 Pfade / 861 Operationen) bleibt
  unangetastet; alles passiert in der Middleware.
* **Zwei Klassen statt eines Limits.** Die UI pollt legitim alle 10–30 s; ein
  pauschales hartes Limit würde das Dashboard treffen. Deshalb ein großzügiges
  Standardlimit und ein enges Limit für teure/gefährliche Pfade.
* **Ausnahmen.** `/health` (Liveness, muss immer antworten), `/metrics`,
  statische Dateien, SSE-Stream und die OpenAPI-Dokumente.

Konfiguration über Umgebung:
  ARCHON_RATE_LIMIT_ENABLED=0        schaltet den Limiter ab (Notaus)
  ARCHON_RATE_LIMIT_DEFAULT=600      Requests/Minute pro Client (Standard)
  ARCHON_RATE_LIMIT_STRICT=20        Requests/Minute für STRICT_PREFIXES
  ARCHON_RATE_LIMIT_TRUST_FORWARDED=1  X-Forwarded-For auswerten (nur hinter Proxy)
  ARCHON_RATE_LIMIT_TRUSTED_PROXIES=10.0.0.0/8,192.0.2.7,caddy
                                   explizite SSOT vertrauenswuerdiger Proxys.
                                   Ohne Wert wird XFF IMMER ignoriert — eine
                                   private IP des Peer allein ist kein Vertrauensbeweis.
"""

from __future__ import annotations

import asyncio
import hashlib
import ipaddress
import os
import re
import socket
import threading
import time
from typing import Dict, List, Optional, Tuple

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse

from archon.core.config import config

__all__ = ["RateLimitMiddleware", "STRICT_PREFIXES", "EXEMPT_PREFIXES", "client_ip"]

# Teure oder gefaehrliche Ziele: enges Limit.
STRICT_PREFIXES: Tuple[str, ...] = (
    "/api/sandbox",
    "/api/v1/sandbox",
    "/api/v1/container/exec",
    "/api/hermes/update",
    "/api/v1/hermes/update",
    "/api/system/update",
    "/api/v1/system/update",
    "/api/proxy",
    "/api/router/hedged",
    "/api/auth",
    "/api/healing/attempt",
    "/api/fleet/heal",
    "/api/documents/parse",
    "/api/v1/documents/parse",
    "/api/llm-providers/test-connection",
    "/api/v1/library/upload",
    # LLM-triggerende Pfade: jeder Request kann einen bezahlten Provider-Call
    # ausloesen. Vorher waren sie nur mit 600/min gedrosselt und erlaubten
    # dem Aufrufer sogar die Modellwahl (Kosten-DoS, OWASP LLM10).
    "/api/chat",
    "/api/v1/chat",
    "/api/quickchat",
    "/api/research",
    "/api/v1/research",
    "/api/prompts/optimize",
    "/api/v1/security/scan-email",
    "/api/v1/security/validate-output",
    "/api/boardroom/run",
    "/api/v2/workflows/dag/run",
)

# LLM- und DAG-triggerende Pfade: nur Schreib-/Dispatch-Methoden (POST/PUT/PATCH/DELETE)
# loesen bezahlte Modell-Calls oder Runs aus. Reine Lesezugriffe (z. B. GET /api/chat/sessions,
# GET /api/chat/context-status, GET /api/v2/workflows/dag/runs) laufen im Standard-Bucket (600/min),
# damit normale UI-Tab-Wechsel nicht in HTTP 429 laufen.
STRICT_WRITE_ONLY_PREFIXES: Tuple[str, ...] = (
    "/api/chat",
    "/api/v1/chat",
    "/api/quickchat",
    "/api/research",
    "/api/v1/research",
    "/api/prompts/optimize",
    "/api/v1/security/scan-email",
    "/api/v1/security/validate-output",
    "/api/boardroom/run",
    "/api/v2/workflows/dag/run",
)

# Reine Statusabfragen der Oberflaeche: Ein Seitenaufruf holt mehrere davon
# gleichzeitig. Im engen Topf sperrten sie nach wenigen Klicks auch Anlegen und
# Pruefen eines Passkeys. Nur exakt diese Pfade und nur lesend; Anmelden,
# Passkey-Schritte und alle Aenderungen bleiben im engen Topf.
LIGHT_READ_PATHS = frozenset({
    "/api/auth/status",
    "/api/auth/me",
    "/api/auth/users",
    "/api/auth/passkey/config",
    "/api/auth/passkey/mobile-access",
    "/api/auth/agent-authenticator/policy",
})

# Muss immer antworten bzw. wird nicht als "Nutzung" gezaehlt.
EXEMPT_PREFIXES: Tuple[str, ...] = (
    "/health",
    "/metrics",
    "/static/",
    "/favicon",
    "/docs",
    "/openapi.json",
    "/api/v1/events/stream",
)

# Eingebettete Vite-/Next-UIs (n8n, OmniRoute, AnythingLLM) laden beim Start
# hunderte ES-Modul- und CSS-Chunks parallel; fuer reine Lesezugriffe dürfen
# diese statischen Proxy-Assets nicht am 600/min-Bucket in 429 laufen.
EXEMPT_READ_ASSET_PREFIXES: Tuple[str, ...] = (
    "/n8n-proxy/assets/",
    "/n8n-proxy/static/",
    "/n8n-proxy/favicon",
    "/assets/",
    "/_next/",
    "/omniroute-proxy/_next/",
    "/anythingllm-proxy/assets/",
)

_TRUSTED_PROXY_ENV = "ARCHON_RATE_LIMIT_TRUSTED_PROXIES"
_PROXY_NAME_TTL_S = 30.0
_PROXY_NAME_CACHE: Dict[str, Tuple[float, List[str]]] = {}


def _trusted_proxy_entries() -> List[str]:
    """Explizit konfigurierte Proxy-IPs/CIDRs — keine Heuristik ueber Privatnetze."""
    raw = str(os.environ.get(_TRUSTED_PROXY_ENV, "") or "").strip()
    entries: List[str] = []
    for item in raw.split(","):
        entry = item.strip().lower()
        if re.fullmatch(r"[a-z][a-z0-9_-]*", entry) and entry != "localhost":
            entries.extend(_resolve_proxy_name(entry))
        elif entry:
            entries.append(entry)
    return entries


def _resolve_proxy_name(name: str) -> List[str]:
    """Aktuelle IPs eines Docker-Dienstnamens (z. B. ``caddy``), 30 s gemerkt.

    So muss nur der eine Proxy-Container vertraut werden, nicht das ganze
    Docker-Netz. Ein nicht aufloesbarer Name fuehrt nie zu Vertrauen.
    """
    now = time.monotonic()
    cached = _PROXY_NAME_CACHE.get(name)
    if cached and now - cached[0] < _PROXY_NAME_TTL_S:
        return cached[1]
    try:
        ips = sorted({str(info[4][0]) for info in socket.getaddrinfo(name, None)})
    except OSError:
        ips = []
    _PROXY_NAME_CACHE[name] = (now, ips)
    return ips


def _proxy_lookup_due() -> bool:
    """True, wenn die naechste Pruefung einen Proxy-Namen per DNS aufloesen muesste."""
    if not _trust_forwarded():
        return False
    now = time.monotonic()
    for item in str(os.environ.get(_TRUSTED_PROXY_ENV, "") or "").split(","):
        name = item.strip().lower()
        if re.fullmatch(r"[a-z][a-z0-9_-]*", name) and name != "localhost":
            cached = _PROXY_NAME_CACHE.get(name)
            if not cached or now - cached[0] >= _PROXY_NAME_TTL_S:
                return True
    return False


def _is_trusted_proxy_ip(client: str) -> bool:
    """Nur explizit konfigurierte Proxys duerfen X-Forwarded-For liefern.

    N04-F02: frueher genuegte ``ip.is_private`` — jeder Client im selben
    Docker-Netz war damit „vertrauenswuerdig“ und konnte sich mit wechselndem
    XFF einen neuen Strict-Bucket erzeugen (Brute-Force auf /api/auth/login).
    """
    low = str(client or "").strip().lower()
    if not low:
        return False
    entries = _trusted_proxy_entries()
    if not entries:
        return False
    if low == "localhost":
        return "localhost" in entries
    try:
        peer = ipaddress.ip_address(low)
    except ValueError:
        return False
    for entry in entries:
        # CIDR ZUERST: ip_address() wirft bei "172.16.0.0/12" ValueError und
        # wuerde die dokumentierte SSOT-Netzangabe sonst verwerfen.
        try:
            if peer in ipaddress.ip_network(entry, strict=False):
                return True
        except ValueError:
            pass
        try:
            if peer == ipaddress.ip_address(entry):
                return True
        except ValueError:
            # Ungueltige Konfiguration darf nie zu Vertrauen fuehren.
            continue
    return False


def _env_int(name: str, default: int) -> int:
    return config.rate_limit_value(name, default)


def _enabled() -> bool:
    return config.rate_limit_enabled


def _trust_forwarded() -> bool:
    return config.rate_limit_trust_forwarded


def client_ip(request: Request) -> str:
    """Client-IP; X-Forwarded-For zaehlt nur von einem vertrauten Proxy."""
    client = request.client.host if request.client else "unknown"
    if _trust_forwarded() and _is_trusted_proxy_ip(client):
        forwarded = request.headers.get("x-forwarded-for", "")
        hops = [hop.strip() for hop in forwarded.split(",") if hop.strip()]
        if hops:
            # N04-F02: der LETZTE Hop stammt vom vertrauenswuerdigen Proxy
            # und ist damit nicht clientgesteuert. Der erste Hop ist frei
            # waehlbar und darf niemals den Bucket bestimmen.
            candidate = hops[-1]
            try:
                ipaddress.ip_address(candidate)
            except ValueError:
                # Kein IP-Literal (Hostname/Spoof) -> Peer-IP als Key.
                return client
            return candidate
    return client


def _session_token(request: Request) -> str:
    """Session-Token aus denselben Quellen und in derselben Reihenfolge wie im auth_gate."""
    auth_header = request.headers.get("authorization", "")
    if auth_header.lower().startswith("bearer "):
        return auth_header[7:].strip()
    if "x-archon-session" in request.headers:
        return request.headers.get("x-archon-session", "").strip()
    return request.cookies.get("archon_session", "").strip()


def _verified_principal(request: Request) -> str:
    """Principal aus der VERIFIZIERTEN Session (Audit 23.11.2026).

    Der Limiter liegt als aeusserste Schicht VOR dem auth_gate — zum Zeitpunkt
    von ``dispatch()`` ist ``request.state.user`` daher noch nicht gesetzt.
    Ein direkter Client-Header darf nie als Principal dienen (Token-Rotation
    wuerde den Strict-Bucket beliebig umgehen). Deshalb hier dieselben
    Token-Quellen wie im auth_gate lesen und serverseitig verifizieren.
    """
    token = _session_token(request)
    if not token:
        return "anon"
    try:
        from backend.auth_service import auth_service
        user = auth_service.verify_session(token)
        if user:
            # Das auth_gate derselben Anfrage muss nicht noch einmal pruefen.
            request.state.verified_session = (token, dict(user))
            uid = str(user.get("id") or user.get("username") or "").strip()
            if uid:
                return hashlib.sha256(uid.encode("utf-8")).hexdigest()[:12]
    except Exception:
        pass
    return "anon"


class _Bucket:
    """Token-Bucket: capacity = Limit pro Minute, Nachfuellung gleichmaessig."""

    __slots__ = ("tokens", "last")

    def __init__(self, capacity: int) -> None:
        self.tokens = float(capacity)
        self.last = time.monotonic()

    def take(self, capacity: int) -> bool:
        now = time.monotonic()
        rate = capacity / 60.0  # Tokens pro Sekunde
        self.tokens = min(float(capacity), self.tokens + (now - self.last) * rate)
        self.last = now
        if self.tokens < 1.0:
            return False
        self.tokens -= 1.0
        return True


class RateLimitMiddleware(BaseHTTPMiddleware):
    def __init__(self, app, *, default_limit: Optional[int] = None,
                 strict_limit: Optional[int] = None) -> None:
        super().__init__(app)
        self.default_limit = default_limit or _env_int("ARCHON_RATE_LIMIT_DEFAULT", 600)
        self.strict_limit = strict_limit or _env_int("ARCHON_RATE_LIMIT_STRICT", 20)
        self._buckets: Dict[Tuple[str, str, str], _Bucket] = {}
        self._lock = threading.Lock()
        self._last_prune = time.monotonic()
        self._blocked_log: Dict[str, float] = {}

    # ---------------- intern ----------------

    @staticmethod
    def _exempt(path: str, method: str = "GET") -> bool:
        if any(path == p or path.startswith(p) for p in EXEMPT_PREFIXES):
            return True
        if method in ("GET", "HEAD") and any(path.startswith(p) for p in EXEMPT_READ_ASSET_PREFIXES):
            return True
        return False

    @staticmethod
    def _strict(path: str, method: str = "POST") -> bool:
        if method in ("GET", "HEAD") and path in LIGHT_READ_PATHS:
            return False
        if method in ("GET", "HEAD") and any(path.startswith(p) for p in STRICT_WRITE_ONLY_PREFIXES):
            return False
        return any(path.startswith(p) for p in STRICT_PREFIXES)

    @staticmethod
    def _client_key(request: Request) -> str:
        return client_ip(request)

    def _prune(self) -> None:
        """Entfernt leere Buckets, damit der Speicher nicht monoton waechst."""
        now = time.monotonic()
        if now - self._last_prune < 300:
            return
        self._last_prune = now
        stale = [k for k, b in self._buckets.items() if now - b.last > 600]
        for k in stale:
            self._buckets.pop(k, None)
        if len(self._blocked_log) > 1000:
            self._blocked_log.clear()

    def _log_block(self, key: str, path: str) -> None:
        """Ein Log-Eintrag pro Client und Minute statt pro Request."""
        now = time.monotonic()
        if now - self._blocked_log.get(key, 0.0) < 60:
            return
        self._blocked_log[key] = now
        print(f"[RateLimit] 429 fuer {key} auf {path}", flush=True)

    # ---------------- ASGI ----------------

    async def dispatch(self, request: Request, call_next):
        if not _enabled():
            return await call_next(request)

        path = request.url.path
        if request.method == "OPTIONS" or self._exempt(path, request.method):
            return await call_next(request)

        strict = self._strict(path, request.method)
        limit = self.strict_limit if strict else self.default_limit
        # Zweiter Bucket-Key neben der IP: Session/Token. Sonst konnten
        # mehrere Sessions hinter einer NAT-IP die LLM-Limits gemeinsam
        # aufbrauchen oder eine Session unbegrenzt durch IP-Wechsel umgehen.
        # KRITISCH: frueher kam der Bucket-Key direkt aus Client-Headern — ein
        # Angreifer konnte mit wechselndem `Authorization: Bearer <zufall>` den
        # Strict-Bucket (20/min) beliebig umgehen. Jetzt: verifizierte Session
        # (siehe _verified_principal), sonst konstanter anon-Bucket pro IP.
        # Datenbank und Namensaufloesung nie im Event-Loop.
        _principal = (
            await asyncio.to_thread(_verified_principal, request)
            if _session_token(request) else "anon"
        )
        # Anmeldung und Passkey haben ihren eigenen engen Topf, sonst leeren ihn
        # Chat und Update-Pruefungen mit und man kommt nicht mehr hinein.
        kind = "default" if not strict else "auth" if path.startswith("/api/auth") else "strict"
        client_key = (
            await asyncio.to_thread(self._client_key, request)
            if _proxy_lookup_due() else self._client_key(request)
        )
        bucket_key = (client_key, _principal, kind)

        with self._lock:
            bucket = self._buckets.get(bucket_key)
            if bucket is None:
                bucket = _Bucket(limit)
                self._buckets[bucket_key] = bucket
            allowed = bucket.take(limit)
            self._prune()

        if not allowed:
            self._log_block(bucket_key[0], path)
            retry_after = max(1, int(60 / limit))
            return JSONResponse(
                status_code=429,
                content={
                    "error": "Zu viele Anfragen",
                    "detail": f"Limit: {limit} Anfragen/Minute auf diesem Pfad",
                    "retry_after_s": retry_after,
                },
                headers={"Retry-After": str(retry_after)},
            )

        return await call_next(request)
