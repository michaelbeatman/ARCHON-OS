r"""P21 / M122 — Externes KMS: austauschbare Secret-Provider.

Zwei Implementierungen, ein Vertrag:

* :class:`LocalEnvFileProvider` — Default. Liest ausschliesslich aus
  ``os.environ``. Damit laeuft jedes Self-Hosting ohne Zusatz-Stack exakt wie
  vorher (0 Bruch, kein Netzwerk, keine Dependency).
* :class:`OpenBaoVaultProvider` — opt-in. Liest KV-v2-Secrets ueber die
  HTTP-API von OpenBao/Vault. Der Transport ist injizierbar, damit die Tests
  vollstaendig offline laufen.

Fail-closed-Regel: jeder Providerfehler (HTTP != 200, Timeout, kaputtes JSON,
fehlender KV-v2-Envelope) wird als :class:`SecretProviderError` geworfen —
niemals still ein Default zurueckgegeben. Nur *fehlende* Secrets duerfen
``default`` liefern.

stdlib-only (urllib.request), keine ``archon.*``-Importe.
"""

from __future__ import annotations

import json
import logging
import os
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Callable, Dict, Optional, Protocol, runtime_checkable

logger = logging.getLogger(__name__)

#: HTTP-Transport: (url, headers, timeout_s) -> (status_code, body_bytes).
#: Injizierbar, damit Tests nie ein echtes Socket oeffnen.
HttpTransport = Callable[[str, Dict[str, str], float], "tuple[int, bytes]"]

DEFAULT_OPENBAO_URL = "http://openbao:8200"
DEFAULT_MOUNT = "secret"
DEFAULT_TIMEOUT_S = 5.0
_ALLOWED_SCHEMES = frozenset({"http", "https"})
_MAX_BODY_BYTES = 1_048_576


class SecretProviderError(RuntimeError):
    """Fail-closed: Provider konnte das Secret nicht liefern."""


@runtime_checkable
class SecretProvider(Protocol):
    """Vertrag fuer jeden Secret-Provider."""

    #: Stabiler Name fuer Health/Telemetrie, z. B. ``"env"``.
    provider_name: str

    def get_secret(self, key: str, *, default: Optional[str] = None) -> Optional[str]:
        """Liefert das Secret zu ``key`` oder ``default``, wenn es fehlt."""
        ...

    def health(self) -> Dict[str, Any]:
        """Kurzer, nicht-geheimer Statusbericht (kein Secret-Inhalt!)."""
        ...


class LocalEnvFileProvider:
    """Default-Provider: ``os.environ`` als Secret-Store.

    Der Name erinnert an die Herkunft (dotenv wurde beim Prozessstart in die
    Umgebung geladen), das Modul liest aber bewusst nur die Umgebung — so
    bleibt der Provider zustandslos und ohne Dateizugriff.
    """

    provider_name = "env"

    def __init__(self, env: Optional[Dict[str, str]] = None) -> None:
        self._env: Dict[str, str] = dict(env) if env is not None else dict(os.environ)

    def get_secret(self, key: str, *, default: Optional[str] = None) -> Optional[str]:
        if not key:
            return default
        value = self._env.get(key)
        if value is None or value == "":
            return default
        return value

    def health(self) -> Dict[str, Any]:
        return {"provider": self.provider_name, "status": "ok", "source": "os.environ"}


def _default_transport(url: str, headers: Dict[str, str], timeout_s: float) -> "tuple[int, bytes]":
    """Minimaler urllib-Transport. Keine Redirects, keine Retries."""
    request = urllib.request.Request(url, headers=headers, method="GET")
    try:
        with urllib.request.urlopen(request, timeout=timeout_s) as response:  # noqa: S310
            return int(response.status), response.read(_MAX_BODY_BYTES)
    except urllib.error.HTTPError as exc:  # 4xx/5xx -> Status weiterreichen
        return int(exc.code), b""


class OpenBaoVaultProvider:
    """Liest KV-v2-Secrets: ``GET {base_url}/v1/{mount}/data/{key}``.

    Antwortform (KV-v2): ``{"data": {"data": {<feld>: <wert>}, "metadata": ...}}``.
    Enthaelt der Payload genau einen String-Wert, wird dieser direkt geliefert;
    sonst gewinnt das Feld ``value``; sonst das ganze Dict als JSON.
    """

    provider_name = "openbao"

    def __init__(
        self,
        base_url: str = DEFAULT_OPENBAO_URL,
        token: str = "",
        mount: str = DEFAULT_MOUNT,
        timeout_s: float = DEFAULT_TIMEOUT_S,
        *,
        transport: Optional[HttpTransport] = None,
    ) -> None:
        self._base_url = self._validate_base_url(base_url)
        self._token = token
        self._mount = self._validate_segment(mount, "mount")
        self._timeout_s = float(timeout_s)
        self._transport: HttpTransport = transport or _default_transport
        self._last_status: Optional[int] = None

    @staticmethod
    def _validate_base_url(base_url: str) -> str:
        """Nur absolute http/https-URLs ohne Credentials/Query/Fragment."""
        raw = (base_url or "").strip()
        parsed = urllib.parse.urlsplit(raw)
        if parsed.scheme not in _ALLOWED_SCHEMES:
            raise SecretProviderError(
                f"OpenBao base_url muss http/https sein, war: {parsed.scheme or '<leer>'!r}"
            )
        if not parsed.hostname:
            raise SecretProviderError("OpenBao base_url ohne Hostname ist nicht erlaubt")
        if parsed.username or parsed.password:
            raise SecretProviderError("OpenBao base_url darf keine Credentials enthalten")
        if parsed.query or parsed.fragment:
            raise SecretProviderError("OpenBao base_url darf keine Query/Fragment enthalten")
        return f"{parsed.scheme}://{parsed.netloc}{parsed.path.rstrip('/')}"

    @staticmethod
    def _validate_segment(segment: str, label: str) -> str:
        """Ein Pfadsegment: kein '/' , kein '..' , nicht leer."""
        value = (segment or "").strip().strip("/")
        if not value or "/" in value or ".." in value:
            raise SecretProviderError(f"Ungueltiges {label}: {segment!r}")
        return value

    def _secret_url(self, key: str) -> str:
        safe_key = urllib.parse.quote(key.strip().strip("/"), safe="")
        if not safe_key:
            raise SecretProviderError("Leerer Secret-Key")
        return f"{self._base_url}/v1/{self._mount}/data/{safe_key}"

    def _read(self, url: str) -> Dict[str, Any]:
        headers = {"X-Vault-Token": self._token, "Accept": "application/json"}
        try:
            status, body = self._transport(url, headers, self._timeout_s)
        except (urllib.error.URLError, OSError) as exc:
            raise SecretProviderError(f"OpenBao nicht erreichbar: {exc}") from exc
        self._last_status = int(status)
        if int(status) != 200:
            # Fail-closed: 403 (Token/Policy) und 500 (Backend) gleichermassen.
            raise SecretProviderError(f"OpenBao antwortet mit HTTP {status} fuer {url}")
        try:
            payload = json.loads(body.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise SecretProviderError("OpenBao lieferte kein gueltiges JSON") from exc
        if not isinstance(payload, dict):
            raise SecretProviderError("OpenBao-JSON ist kein Objekt")
        return payload

    @staticmethod
    def _extract_data(payload: Dict[str, Any]) -> Dict[str, Any]:
        outer = payload.get("data")
        if not isinstance(outer, dict):
            raise SecretProviderError("KV-v2-Antwort ohne 'data'-Objekt")
        inner = outer.get("data")
        if not isinstance(inner, dict):
            raise SecretProviderError("KV-v2-Antwort ohne 'data.data'-Objekt")
        return inner

    def get_secret(self, key: str, *, default: Optional[str] = None) -> Optional[str]:
        data = self._extract_data(self._read(self._secret_url(key)))
        if not data:
            return default
        if "value" in data and isinstance(data["value"], str):
            return data["value"]
        string_values = [v for v in data.values() if isinstance(v, str)]
        if len(string_values) == 1 and len(data) == 1:
            return string_values[0]
        return json.dumps(data, sort_keys=True, ensure_ascii=False)

    def health(self) -> Dict[str, Any]:
        return {
            "provider": self.provider_name,
            "status": "unconfigured" if not self._token else "configured",
            "base_url": self._base_url,
            "mount": self._mount,
            "last_status": self._last_status,
        }


_PROVIDER_ENV = "ARCHON_SECRETS_PROVIDER"
_KNOWN_PROVIDERS = ("env", "openbao")


def get_secrets_provider(env: Optional[Dict[str, str]] = None) -> SecretProvider:
    """Factory. ``ARCHON_SECRETS_PROVIDER`` = ``env`` (Default) oder ``openbao``.

    Unbekannte Werte werfen ``ValueError`` (fail-closed) statt still auf den
    Default zurueckzufallen — ein Tippfehler darf nicht unbemerkt Secrets aus
    der falschen Quelle ziehen.
    """
    source = env if env is not None else os.environ
    name = (source.get(_PROVIDER_ENV) or "env").strip().lower()
    if name == "env":
        return LocalEnvFileProvider(dict(source))
    if name == "openbao":
        base_url = source.get("ARCHON_OPENBAO_URL") or DEFAULT_OPENBAO_URL
        token = source.get("ARCHON_OPENBAO_TOKEN") or ""
        mount = source.get("ARCHON_OPENBAO_MOUNT") or DEFAULT_MOUNT
        if not token:
            logger.warning("%s=openbao, aber ARCHON_OPENBAO_TOKEN fehlt", _PROVIDER_ENV)
        return OpenBaoVaultProvider(base_url=base_url, token=token, mount=mount)
    raise ValueError(
        f"Unbekannter Secret-Provider {name!r} ({_PROVIDER_ENV}); erlaubt: {_KNOWN_PROVIDERS}"
    )
