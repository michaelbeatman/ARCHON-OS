"""Gemeinsamer Rahmen fuer ARCX-Connectoren zu fremder Software (Lexware Office, Odoo, Shopify ...).

Ein Connector beschreibt nur Adresse, Anmeldung und Aktionen. Der Rahmen sorgt fuer dasselbe Verhalten:
Zugangsdaten gehen nur an die eingetragene Adresse, Schreiben braucht die Freigabe, Schreibzugriffe
werden nie wiederholt, und ein Probelauf sagt klar, dass nichts gesendet wurde.
"""
from __future__ import annotations

import asyncio
import json
import math
import mimetypes
import urllib.error
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Awaitable, Callable, Dict, List, Mapping, Optional, Tuple
from urllib.parse import urlencode, urlsplit

MAX_ROWS = 100
_MAX_RESPONSE = 25 * 1024 * 1024
_READ_TRIES = 3
_HINTS = {
    401: "Der Zugangsschlüssel ist ungültig oder abgelaufen.",
    402: "Der Tarif bei {name} erlaubt diesen Zugriff nicht.",
    403: "Der Zugangsschlüssel darf das nicht.",
    404: "Nicht gefunden.",
    429: "{name} nimmt gerade keine weiteren Anfragen an. Bitte später erneut starten.",
}


class ConnectorError(Exception):
    """Abbruch mit einer Meldung, die der Mensch im Workflow liest."""

    def __init__(self, code: str, message: str, status: int = 0) -> None:
        super().__init__(message)
        self.code, self.status = code, status


@dataclass
class Result:
    """Ergebnis einer Aktion: ein Satz, dazu Zeilen (Liste) oder eine Datei."""

    summary: str
    rows: List[Dict[str, Any]] = field(default_factory=list)
    file: Optional[Tuple[str, bytes]] = None
    record_id: str = ""


@dataclass(frozen=True)
class Api:
    """HTTP-Zugang zu genau einem Server."""

    name: str
    base: str
    headers: Mapping[str, str]
    # Nur fuer Server, deren Adresse der Mensch selbst eintraegt (auch im eigenen Netz).
    private: bool = False
    # Weitere Geheimnisse ausser den Kopfzeilen, die in keiner Meldung stehen duerfen.
    secrets: Tuple[str, ...] = ()
    timeout: float = 30
    # False fuer lokale Rechenprogramme: Dort entsteht kein Beleg, den man nach einem Abbruch suchen muesste.
    records: bool = True
    max_bytes: int = _MAX_RESPONSE

    async def get(self, path: str, query: Optional[Mapping[str, Any]] = None, *, accept: str = "application/json", once: bool = False) -> bytes:
        """``once`` fuer Abfragen, die Geld kosten: Sie werden bei einer Stoerung nicht wiederholt."""
        clean = {k: v for k, v in (query or {}).items() if v not in (None, "")}
        return await self._send("GET", path + (f"?{urlencode(clean)}" if clean else ""), None, {"Accept": accept}, 1 if once else _READ_TRIES)

    async def get_json(self, path: str, query: Optional[Mapping[str, Any]] = None, *, once: bool = False) -> Any:
        return self._json(await self.get(path, query, once=once))

    async def post_json(self, path: str, body: Any, *, reads: bool = False) -> Any:
        """``reads=True`` fuer Schnittstellen, die auch Lesen per POST erwarten. Nur das wird wiederholt."""
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        headers = {"Accept": "application/json", "Content-Type": "application/json"}
        return self._json(await self._send("POST", path, data, headers, _READ_TRIES if reads else 1))

    async def post_raw(self, path: str, body: Any) -> bytes:
        """JSON hin, Datei zurueck."""
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        return await self._send("POST", path, data, {"Accept": "*/*", "Content-Type": "application/json"}, 1)

    async def post_form(self, path: str, fields: Mapping[str, str]) -> Any:
        """Nur fuer die Anmeldung: legt nichts an und darf deshalb wiederholt werden."""
        headers = {"Accept": "application/json", "Content-Type": "application/x-www-form-urlencoded"}
        return self._json(await self._send("POST", path, urlencode(fields).encode("utf-8"), headers, _READ_TRIES))

    async def post_file(self, path: str, file: Path, fields: Mapping[str, str], *, field_name: str = "file") -> Any:
        return self._json(await self.post_file_raw(path, file, fields, field_name=field_name, accept="application/json"))

    async def post_file_raw(
        self, path: str, file: Path, fields: Mapping[str, str], *, field_name: str = "file", accept: str = "*/*",
    ) -> bytes:
        boundary = uuid.uuid4().hex
        name = "".join(c for c in file.name if c.isprintable() and c not in '"\\')
        parts = [f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in fields.items()]
        kind = mimetypes.guess_type(file.name)[0] or "application/octet-stream"
        head = f'--{boundary}\r\nContent-Disposition: form-data; name="{field_name}"; filename="{name}"\r\nContent-Type: {kind}\r\n\r\n'
        body = b"".join([*parts, head.encode("utf-8"), await asyncio.to_thread(file.read_bytes), f"\r\n--{boundary}--\r\n".encode()])
        return await self._send("POST", path, body, {"Accept": accept, "Content-Type": f"multipart/form-data; boundary={boundary}"}, 1)

    def _json(self, raw: bytes) -> Any:
        if not raw.strip():
            return {}
        try:
            return json.loads(raw)
        except ValueError as exc:
            raise ConnectorError("CONNECTOR_BAD_ANSWER", f"{self.name} antwortet nicht wie erwartet. Stimmt die Adresse?") from exc

    async def _send(self, method: str, path: str, data: Optional[bytes], headers: Mapping[str, str], tries: int) -> bytes:
        for attempt in range(1, tries + 1):
            try:
                return await asyncio.to_thread(self._request, method, path, data, {**self.headers, **headers})
            except urllib.error.HTTPError as exc:
                if attempt == tries or not (exc.code == 429 or exc.code >= 500):
                    raise self._refused(method, exc) from exc
            except (OSError, ValueError) as exc:
                if attempt == tries:
                    unclear = "" if method == "GET" or tries > 1 or not self.records else (
                        f" Ob {self.name} den Auftrag noch ausgeführt hat, ist unklar. Bitte dort nachsehen, bevor du ihn wiederholst.")
                    raise ConnectorError("CONNECTOR_UNREACHABLE", f"{self.name} ist nicht erreichbar: {exc}.{unclear}") from exc
            await asyncio.sleep(2 * attempt)
        raise AssertionError("unerreichbar")

    def _request(self, method: str, path: str, data: Optional[bytes], headers: Dict[str, str]) -> bytes:
        from utils.safe_http import safe_http_request

        target: Dict[str, Any] = {"allowed": [urlsplit(self.base).hostname or ""]} if self.private else {"public_only": True}
        return safe_http_request(
            f"{self.base}/{path}", method=method, data=data, timeout=self.timeout, max_bytes=self.max_bytes,
            headers={"User-Agent": "Archon-OS", **headers}, **target)[2]

    def _refused(self, method: str, exc: urllib.error.HTTPError) -> ConnectorError:
        try:
            detail = _readable(exc.read(20_000).decode("utf-8", errors="replace").strip())
        except (OSError, ValueError, AttributeError):
            detail = ""
        for secret in (*self.headers.values(), *self.secrets):
            detail = detail.replace(secret.split(" ")[-1], "***")
        hint = _HINTS.get(exc.code, "").format(name=self.name)
        unclear = " Ob der Auftrag ausgeführt wurde, ist unklar. Bitte dort nachsehen." if self.records and method != "GET" and exc.code >= 500 else ""
        text = f"{self.name} meldet Fehler {exc.code}. {hint}{unclear}".strip()
        return ConnectorError("CONNECTOR_REFUSED", f"{text} Antwort: {detail[:500]}" if detail else text, exc.code)


def _readable(answer: str) -> str:
    """Laesst technische Anhaenge weg (Odoo schickt den ganzen Fehlerverlauf mit)."""
    try:
        data = json.loads(answer)
    except ValueError:
        return answer
    if isinstance(data, dict) and isinstance(data.get("message"), str):
        issues = data.get("IssueList") or data.get("details") or ""
        return data["message"] + (f" {json.dumps(issues, ensure_ascii=False)}" if issues else "")
    return answer


Action = Callable[[Api, "Inputs"], Awaitable[Result]]


@dataclass(frozen=True)
class Connector:
    name: str
    connect: Callable[[Mapping[str, str]], Api]
    read: Mapping[str, Action]
    write: Mapping[str, Action]


class Inputs:
    """Eingaben des Bausteins mit klaren Fehlermeldungen."""

    def __init__(self, raw: Mapping[str, Any]) -> None:
        self._raw = raw
        self.payload = self._payload(raw.get("payload"))

    @staticmethod
    def _payload(raw: Any) -> Dict[str, Any]:
        if isinstance(raw, str) and raw.strip():
            try:
                raw = json.loads(raw)
            except ValueError as exc:
                raise ConnectorError("INPUT_INVALID", f"Das Feld payload ist kein gültiges JSON: {exc}") from exc
        if raw in (None, ""):
            return {}
        if not isinstance(raw, dict):
            raise ConnectorError("INPUT_INVALID", "Das Feld payload muss ein JSON-Objekt sein.")
        return raw

    def text(self, key: str) -> str:
        return str(self._raw.get(key) or "").strip()

    def need(self, key: str) -> str:
        """Pflichtangabe aus den Daten fuer eine Schreibaktion."""
        value = str(self.payload.get(key) or "").strip()
        if not value:
            raise ConnectorError("INPUT_INVALID", f"In payload fehlt „{key}“.")
        return value

    def limit(self) -> int:
        try:
            return max(1, min(int(self.text("limit") or 25), MAX_ROWS))
        except ValueError as exc:
            raise ConnectorError("INPUT_INVALID", "limit muss eine ganze Zahl sein.") from exc

    def number_id(self, value: Any = None) -> int:
        raw = str(self.text("record_id") if value is None else value).strip()
        if not raw.isascii() or not raw.isdigit():
            raise ConnectorError("INPUT_INVALID", "Bitte eine Nummer als record_id oder contact_id angeben.")
        return int(raw)

    def uuid(self, value: Any = None) -> str:
        try:
            return str(uuid.UUID(str(self.text("record_id") if value is None else value).strip()))
        except ValueError as exc:
            raise ConnectorError("INPUT_INVALID", "Bitte eine gültige ID als record_id oder contact_id angeben.") from exc

    def items(self, price: str = "price_net") -> List[Dict[str, Any]]:
        """Positionen: ``[{"name", "quantity", "price_net", "tax_rate"}]``, dazu bei Bedarf ``product_id``."""
        raw = self.payload.get("items")
        if not isinstance(raw, list) or not raw or not all(isinstance(i, dict) for i in raw):
            raise ConnectorError("INPUT_INVALID", 'In payload fehlt "items", eine Liste mit Positionen. Die Felder stehen in der Anleitung.')
        return [{
            **item, "name": str(item.get("name") or "").strip(),
            "quantity": number(item.get("quantity", 1), "quantity"),
            price: number(item.get(price), price),
        } for item in raw]

    def file(self) -> Path:
        from backend.arcx_harness import workspace_roots
        from utils.path_jail import PathJailError, safe_path_within

        try:
            path = Path(safe_path_within(self.text("file_path"), workspace_roots(), must_exist=True, allow_dirs=False))
        except PathJailError as exc:
            raise ConnectorError("INPUT_INVALID", f"Die Datei ist nicht erlaubt: {exc}") from exc
        if not path.is_file():
            raise ConnectorError("INPUT_INVALID", "Die Datei wurde nicht gefunden.")
        return path


def number(value: Any, label: str) -> float:
    try:
        result = float(str(value).strip().replace(",", ".")) if not isinstance(value, bool) else math.nan
    except ValueError:
        result = math.nan
    if not math.isfinite(result):
        raise ConnectorError("INPUT_INVALID", f"„{label}“ muss eine Zahl sein, zum Beispiel 119.50.")
    return result


def tax_rate(item: Mapping[str, Any]) -> float:
    """Der Steuersatz wird nie geraten: Er entscheidet ueber den Rechnungsbetrag."""
    if item.get("tax_rate") in (None, ""):
        raise ConnectorError("INPUT_INVALID", "Jede Position braucht einen Steuersatz (tax_rate), zum Beispiel 19, 7 oder 0.")
    return number(item["tax_rate"], "tax_rate")


def credential(credentials: Mapping[str, str], key: str, label: str) -> str:
    value = str(credentials.get(key) or "").strip()
    if not value or any(c in value for c in "\r\n"):
        raise ConnectorError("CREDENTIALS_MISSING", f"Bitte zuerst beim Baustein eintragen: {label}.")
    return value


def own_server(raw: str, *, suffix: str = "") -> str:
    """Adresse, die der Mensch eintraegt. Unverschluesselt nur bei einer IP-Adresse im eigenen Netz."""
    import ipaddress

    parts = urlsplit(raw if "://" in raw else f"https://{raw}")
    host = (parts.hostname or "").lower()
    try:
        private = ipaddress.ip_address(host).is_private
    except ValueError:
        private = False
    valid = bool(host) and not (parts.username or parts.password or parts.query or parts.fragment)
    if not valid or (suffix and not host.endswith(suffix)) or not (parts.scheme == "https" or (parts.scheme == "http" and private)):
        wanted = f"https://…{suffix}" if suffix else "https://…"
        raise ConnectorError("ADDRESS_INVALID", f"Die eingetragene Adresse passt nicht. Erwartet wird {wanted}")
    return f"{parts.scheme}://{parts.netloc}"


def _lines(rows: List[Dict[str, Any]]) -> str:
    return "\n".join("- " + ", ".join(f"{k}: {v}" for k, v in row.items() if v not in (None, "")) for row in rows)


def _save(result: Result, artifact_dir: str) -> Dict[str, Any]:
    saved: Dict[str, Any] = {}
    folder = Path(artifact_dir)
    if result.rows:
        target = folder / f"ergebnis_{uuid.uuid4().hex[:8]}.json"
        target.write_text(json.dumps(result.rows, ensure_ascii=False, indent=2), encoding="utf-8")
        saved["result_path"] = str(target)
    if result.file:
        target = folder / result.file[0]
        target.write_bytes(result.file[1])
        saved["file_path"] = str(target)
    return saved


def _strict_privacy() -> bool:
    from backend.privacy_router import get_privacy_config

    return bool(get_privacy_config().get("zero_egress_strict"))


async def run_connector(
    connector: Connector, inputs: Mapping[str, Any], artifact_dir: str, node: Mapping[str, Any], credentials: Mapping[str, str],
) -> Dict[str, Any]:
    name = str(inputs.get("action") or "").strip()
    try:
        action = connector.read.get(name) or connector.write.get(name)
        if action is None:
            raise ConnectorError("INPUT_INVALID", f"Unbekannte Aktion „{name}“. Möglich sind: {', '.join([*connector.read, *connector.write])}.")
        if _strict_privacy():
            raise ConnectorError("ZERO_EGRESS_BLOCKED", "Der strenge Datenschutz-Modus ist an. Der Baustein darf nicht ins Internet.")
        if name in connector.write and node.get("hitl_approved") is not True:
            raise ConnectorError("HITL_APPROVAL_REQUIRED", f"„{name}“ schreibt in {connector.name} und braucht deine Freigabe.")
        api, wanted = connector.connect(credentials), Inputs(inputs)
        if str(inputs.get("dry_run") or "").lower() in ("true", "1", "ja"):
            return {"dry_run": True, "content": f"Probelauf: Es wurde nichts an {connector.name} gesendet. Aktion „{name}“, Zugangsdaten sind eingetragen."}
        result = await action(api, wanted)
        saved = await asyncio.to_thread(_save, result, artifact_dir)
        content = f"{result.summary}\n{_lines(result.rows)}".strip()
        return {"content": content, "rows": result.rows, "record_id": result.record_id, **saved}
    except ConnectorError as exc:
        return {"status": "error", "error_code": exc.code, "error": str(exc), "content": "", "needs_human": True}
