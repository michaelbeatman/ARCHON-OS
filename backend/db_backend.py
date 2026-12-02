"""P23: Skalierungs-Vorbereitung fuer Multi-Worker + PostgreSQL.

Dieses Modul entscheidet NUR ueber die Datenbank-Topologie (Dialekt, Pool,
Worker-Zahl) und validiert sie fail-closed. Es oeffnet keine Verbindung und
kennt weder SQLAlchemy noch die uebrigen Archon-Module — bewusst stdlib-only,
damit es Layer 0 bleibt (kein Import von backend.* / archon.*).

Default bleibt unveraendert: SQLite im WAL-Modus mit EINEM Uvicorn-Worker.
PostgreSQL ist ein opt-in-Pfad (``ARCHON_DB_BACKEND=postgresql``) und erst ab
dem Moment noetig, in dem mehr als ein Worker sinnvoll ist (> 10 gleichzeitige
Nutzer, siehe ``docs/architecture/MULTI_WORKER_POSTGRES.md``).

Fail-closed-Regel (die wichtigste hier): SQLite + ``workers > 1`` ist ein harter
Konfigurationsfehler. Mehrere Prozesse auf derselben SQLite-Datei erzeugen
WAL-Lock-Contention bis hin zum Split-Brain, weil jeder Worker eigene
In-Memory-Zustaende (Caches, Tenant-Kontext) haelt.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Any, Dict, Literal, Mapping, Optional
from urllib.parse import unquote, urlsplit

__all__ = [
    "DatabaseBackendConfig",
    "DatabaseConfigError",
    "load_db_backend_config",
    "redact_dsn",
    "validate_worker_topology",
]

Dialect = Literal["sqlite", "postgresql"]

# PostgreSQL-DSNs, die wir akzeptieren: reines libpq-Schema sowie die
# SQLAlchemy-Schreibweise mit explizitem psycopg-Treiber.
_PG_SCHEMES = ("postgresql", "postgresql+psycopg")
_REDACTED = "***"

_DEFAULTS: Dict[str, str] = {
    "ARCHON_DB_BACKEND": "sqlite",
    "ARCHON_DB_POOL_MIN": "2",
    "ARCHON_DB_POOL_MAX": "10",
    "ARCHON_UVICORN_WORKERS": "1",
    "ARCHON_DB_STATEMENT_TIMEOUT_MS": "5000",
}
_DEFAULT_PORTS: Dict[str, int] = {"postgresql": 5432}


class DatabaseConfigError(ValueError):
    """Konfiguration ist nicht startbar — bewusst hart, kein stiller Fallback."""


@dataclass(frozen=True)
class DatabaseBackendConfig:
    """Validierte Datenbank-Topologie. ``dsn`` ist bei sqlite immer leer."""

    dialect: Dialect
    dsn: str = ""
    pool_min: int = 2
    pool_max: int = 10
    workers: int = 1
    statement_timeout_ms: int = 5000


def _raw(env: Mapping[str, str], key: str) -> str:
    value = env.get(key)
    if value is None or not str(value).strip():
        return _DEFAULTS.get(key, "")
    return str(value).strip()


def _as_int(env: Mapping[str, str], key: str) -> int:
    raw = _raw(env, key)
    try:
        return int(raw)
    except ValueError as exc:
        raise DatabaseConfigError(f"{key} muss eine ganze Zahl sein, war: {raw!r}") from exc


def _parse_postgres_dsn(dsn: str) -> tuple[str, int]:
    """Prueft Schema/Host/DB-Name eines PostgreSQL-DSN und liefert (host, port)."""
    parts = urlsplit(dsn)
    if parts.scheme not in _PG_SCHEMES:
        raise DatabaseConfigError(
            "ARCHON_DATABASE_URL muss mit 'postgresql://' oder "
            f"'postgresql+psycopg://' beginnen, war: {parts.scheme or '<leer>'}://"
        )
    host = parts.hostname or ""
    if not host:
        raise DatabaseConfigError("ARCHON_DATABASE_URL enthaelt keinen Host.")
    database = unquote(parts.path or "").lstrip("/").strip()
    if not database:
        raise DatabaseConfigError("ARCHON_DATABASE_URL enthaelt keinen Datenbanknamen.")
    try:
        port = parts.port or _DEFAULT_PORTS["postgresql"]
    except ValueError as exc:
        raise DatabaseConfigError(f"ARCHON_DATABASE_URL hat einen ungueltigen Port: {exc}") from exc
    return host, port


def load_db_backend_config(env: Optional[Mapping[str, str]] = None) -> DatabaseBackendConfig:
    """Liest und validiert die Topologie aus der Umgebung (Default: ``os.environ``)."""
    source: Mapping[str, str] = os.environ if env is None else env
    dialect = _raw(source, "ARCHON_DB_BACKEND").lower()
    if dialect not in ("sqlite", "postgresql"):
        raise DatabaseConfigError(
            f"ARCHON_DB_BACKEND kennt nur 'sqlite' und 'postgresql', war: {dialect!r}"
        )

    workers = _as_int(source, "ARCHON_UVICORN_WORKERS")
    pool_min = _as_int(source, "ARCHON_DB_POOL_MIN")
    pool_max = _as_int(source, "ARCHON_DB_POOL_MAX")
    timeout_ms = _as_int(source, "ARCHON_DB_STATEMENT_TIMEOUT_MS")

    if workers < 1:
        raise DatabaseConfigError(f"ARCHON_UVICORN_WORKERS muss >= 1 sein, war: {workers}")
    if pool_min < 1:
        raise DatabaseConfigError(f"ARCHON_DB_POOL_MIN muss >= 1 sein, war: {pool_min}")
    if pool_max < pool_min:
        raise DatabaseConfigError(
            f"ARCHON_DB_POOL_MAX ({pool_max}) darf nicht kleiner als "
            f"ARCHON_DB_POOL_MIN ({pool_min}) sein."
        )
    if timeout_ms < 1:
        raise DatabaseConfigError(
            f"ARCHON_DB_STATEMENT_TIMEOUT_MS muss >= 1 sein, war: {timeout_ms}"
        )

    dsn = ""
    typed_dialect: Dialect
    if dialect == "sqlite":
        typed_dialect = "sqlite"
        if workers > 1:
            raise DatabaseConfigError(
                "SQLite ist nicht multi-worker-faehig: ARCHON_UVICORN_WORKERS="
                f"{workers}. WAL-Lock-Contention/Split-Brain. Entweder workers=1 "
                "setzen oder ARCHON_DB_BACKEND=postgresql verwenden."
            )
    else:
        typed_dialect = "postgresql"
        dsn = str(source.get("ARCHON_DATABASE_URL") or "").strip()
        if not dsn:
            raise DatabaseConfigError(
                "ARCHON_DB_BACKEND=postgresql verlangt ARCHON_DATABASE_URL."
            )
        _parse_postgres_dsn(dsn)

    return DatabaseBackendConfig(
        dialect=typed_dialect,
        dsn=dsn,
        pool_min=pool_min,
        pool_max=pool_max,
        workers=workers,
        statement_timeout_ms=timeout_ms,
    )


def redact_dsn(dsn: str) -> str:
    """Maskiert das Passwort in einem DSN; alles andere bleibt unveraendert.

    Beispiel: ``archon:<pw>@db:5432/archon`` -> ``archon:***@db:5432/archon``.
    Ohne Passwort (oder ohne ``@``) ist die Ausgabe identisch mit der Eingabe.

    Bewusst tolerant statt streng nach RFC 3986: die Userinfo endet am LETZTEN
    ``@``, das Passwort beginnt nach dem ERSTEN ``:``. Ein nicht kodiertes ``/``
    oder ``@`` im Passwort (in der Praxis haeufig) wird dadurch trotzdem
    maskiert — lieber zu viel verdecken als ein Secret ins Log schreiben.
    """
    text = str(dsn or "")
    scheme_sep = text.find("://")
    if scheme_sep < 0:
        return text
    head, rest = text[: scheme_sep + 3], text[scheme_sep + 3 :]
    at = rest.rfind("@")
    if at < 0:
        return text
    userinfo, tail = rest[:at], rest[at:]
    user, sep, _password = userinfo.partition(":")
    if not sep:
        return text
    return f"{head}{user}:{_REDACTED}{tail}"


def validate_worker_topology(cfg: DatabaseBackendConfig) -> Dict[str, Any]:
    """Readiness-Dict fuer Logs/Health — enthaelt niemals das Klartext-Passwort."""
    multi_worker_safe = cfg.dialect == "postgresql" and cfg.workers > 1
    topology: Dict[str, Any] = {
        "dialect": cfg.dialect,
        "workers": cfg.workers,
        "multi_worker_safe": multi_worker_safe,
        "redacted_dsn": redact_dsn(cfg.dsn),
        "pool_min": cfg.pool_min,
        "pool_max": cfg.pool_max,
        "statement_timeout_ms": cfg.statement_timeout_ms,
    }
    if cfg.dialect == "postgresql":
        host, port = _parse_postgres_dsn(cfg.dsn)
        topology["host"] = host
        topology["port"] = port
    return topology
