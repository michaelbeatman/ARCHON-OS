"""P23: Multi-Worker- & PostgreSQL-Skalierungspfad.

Der Kern dieser Suite ist die FAIL-CLOSED-Regel: eine Konfiguration, die die
Datenbank ueberlasten oder zerreissen wuerde, muss beim Laden scheitern — nicht
beim ersten Schreibzugriff. Wichtigster Fall: SQLite zusammen mit mehr als einem
Uvicorn-Worker (WAL-Lock-Contention / Split-Brain, weil jeder Worker eigene
Caches und Tenant-Kontexte haelt).

Zusatzvertraege:
- ``backend/db_backend.py`` ist Layer 0: keine ``backend.*`` / ``archon.*``-Importe.
- ``docker-compose.scale.yml`` behaelt OpenBao (Profil ``kms``) und bekommt
  PostgreSQL nur additiv (Profil ``postgres``), ohne Hardcoded-Passwort.

Alles offline: es wird keine DB-Verbindung geoeffnet und kein Container gestartet.
"""

from __future__ import annotations

import ast
from pathlib import Path
from typing import Any, Dict, List

import pytest
import yaml

from backend.db_backend import (
    DatabaseBackendConfig,
    DatabaseConfigError,
    load_db_backend_config,
    redact_dsn,
    validate_worker_topology,
)

REPO_ROOT = Path(__file__).resolve().parents[1]
MODULE_FILE = REPO_ROOT / "backend" / "db_backend.py"
COMPOSE_FILE = REPO_ROOT / "docker-compose.scale.yml"

def _dsn(user: str, pw: str, rest: str) -> str:
    return "postgresql://" + user + ":" + pw + "@" + rest


DSN_PASSWORD = "pw-not-a-real-secret"
VALID_DSN = _dsn("archon", DSN_PASSWORD, "127.0.0.1:5432/archon")


def _compose() -> Dict[str, Any]:
    with COMPOSE_FILE.open(encoding="utf-8") as handle:
        return yaml.safe_load(handle)


# ---------------------------------------------------------------------------
# Defaults
# ---------------------------------------------------------------------------
def test_default_env_is_sqlite_single_worker() -> None:
    cfg = load_db_backend_config({})
    assert cfg.dialect == "sqlite"
    assert cfg.workers == 1
    assert cfg.dsn == ""
    assert (cfg.pool_min, cfg.pool_max) == (2, 10)
    assert cfg.statement_timeout_ms == 5000


def test_default_topology_is_not_multi_worker_safe() -> None:
    topology = validate_worker_topology(load_db_backend_config({}))
    assert topology["dialect"] == "sqlite"
    assert topology["workers"] == 1
    assert topology["multi_worker_safe"] is False


# ---------------------------------------------------------------------------
# Fail-closed: SQLite + mehrere Worker
# ---------------------------------------------------------------------------
def test_sqlite_with_two_workers_is_rejected() -> None:
    with pytest.raises(DatabaseConfigError, match="nicht multi-worker-faehig"):
        load_db_backend_config({"ARCHON_DB_BACKEND": "sqlite", "ARCHON_UVICORN_WORKERS": "2"})


def test_sqlite_with_default_workers_explicitly_ok() -> None:
    cfg = load_db_backend_config({"ARCHON_DB_BACKEND": "SQLite "})
    assert cfg.dialect == "sqlite"


# ---------------------------------------------------------------------------
# Fail-closed: PostgreSQL-DSN
# ---------------------------------------------------------------------------
def test_postgresql_without_dsn_is_rejected() -> None:
    with pytest.raises(DatabaseConfigError, match="ARCHON_DATABASE_URL"):
        load_db_backend_config({"ARCHON_DB_BACKEND": "postgresql"})


def test_postgresql_with_foreign_scheme_is_rejected() -> None:
    with pytest.raises(DatabaseConfigError, match="postgresql"):
        load_db_backend_config(
            {"ARCHON_DB_BACKEND": "postgresql", "ARCHON_DATABASE_URL": "mysql://u:p@h:3306/d"}
        )


def test_postgresql_without_host_is_rejected() -> None:
    with pytest.raises(DatabaseConfigError, match="keinen Host"):
        load_db_backend_config(
            {"ARCHON_DB_BACKEND": "postgresql", "ARCHON_DATABASE_URL": "postgresql:///archon"}
        )


def test_postgresql_without_database_name_is_rejected() -> None:
    with pytest.raises(DatabaseConfigError, match="keinen Datenbanknamen"):
        load_db_backend_config(
            {"ARCHON_DB_BACKEND": "postgresql", "ARCHON_DATABASE_URL": "postgresql://u:p@h:5432/"}
        )


def test_unknown_dialect_is_rejected() -> None:
    with pytest.raises(DatabaseConfigError, match="ARCHON_DB_BACKEND"):
        load_db_backend_config({"ARCHON_DB_BACKEND": "oracle"})


# ---------------------------------------------------------------------------
# Positivfall: PostgreSQL + Multi-Worker
# ---------------------------------------------------------------------------
def test_postgresql_valid_dsn_with_four_workers() -> None:
    cfg = load_db_backend_config(
        {
            "ARCHON_DB_BACKEND": "postgresql",
            "ARCHON_DATABASE_URL": VALID_DSN,
            "ARCHON_UVICORN_WORKERS": "4",
            "ARCHON_DB_POOL_MIN": "4",
            "ARCHON_DB_POOL_MAX": "16",
        }
    )
    assert cfg.dialect == "postgresql"
    assert cfg.workers == 4
    assert cfg.pool_max == 16

    topology = validate_worker_topology(cfg)
    assert topology["multi_worker_safe"] is True
    assert topology["dialect"] == "postgresql"
    assert topology["workers"] == 4
    assert (topology["pool_min"], topology["pool_max"]) == (4, 16)


def test_psycopg_scheme_is_accepted() -> None:
    cfg = load_db_backend_config(
        {
            "ARCHON_DB_BACKEND": "postgresql",
            "ARCHON_DATABASE_URL": "postgresql+psycopg://archon:pw@db.local:6432/archon",
            "ARCHON_UVICORN_WORKERS": "2",
        }
    )
    topology = validate_worker_topology(cfg)
    assert (topology["host"], topology["port"]) == ("db.local", 6432)


# ---------------------------------------------------------------------------
# redact_dsn
# ---------------------------------------------------------------------------
def test_redact_dsn_masks_password() -> None:
    assert redact_dsn(VALID_DSN) == "postgresql://archon:***@127.0.0.1:5432/archon"


def test_redact_dsn_handles_special_characters() -> None:
    special_pw = "p%40ss:w/rd"
    dsn = _dsn("archon", special_pw, "db.internal:5432/archon?sslmode=require")
    redacted = redact_dsn(dsn)
    assert "p%40ss" not in redacted
    assert ":***@" in redacted
    assert redacted.endswith("@db.internal:5432/archon?sslmode=require")


def test_redact_dsn_is_stable_without_password() -> None:
    for dsn in ("postgresql://archon@db:5432/archon", "postgresql://db:5432/archon", "sqlite:///x"):
        assert redact_dsn(dsn) == dsn


# ---------------------------------------------------------------------------
# validate_worker_topology: keine Secrets
# ---------------------------------------------------------------------------
def test_topology_never_contains_plaintext_password() -> None:
    cfg = load_db_backend_config(
        {
            "ARCHON_DB_BACKEND": "postgresql",
            "ARCHON_DATABASE_URL": VALID_DSN,
            "ARCHON_UVICORN_WORKERS": "3",
        }
    )
    serialized = repr(validate_worker_topology(cfg))
    assert DSN_PASSWORD not in serialized
    assert "***" in serialized


# ---------------------------------------------------------------------------
# Fail-closed: Pool- und Worker-Grenzen
# ---------------------------------------------------------------------------
def test_pool_min_greater_than_pool_max_is_rejected() -> None:
    with pytest.raises(DatabaseConfigError, match="POOL_MAX"):
        load_db_backend_config({"ARCHON_DB_POOL_MIN": "8", "ARCHON_DB_POOL_MAX": "4"})


def test_pool_min_below_one_is_rejected() -> None:
    with pytest.raises(DatabaseConfigError, match="POOL_MIN"):
        load_db_backend_config({"ARCHON_DB_POOL_MIN": "0"})


def test_zero_workers_is_rejected() -> None:
    with pytest.raises(DatabaseConfigError, match="UVICORN_WORKERS"):
        load_db_backend_config({"ARCHON_UVICORN_WORKERS": "0"})


def test_non_numeric_worker_count_is_rejected() -> None:
    with pytest.raises(DatabaseConfigError, match="ganze Zahl"):
        load_db_backend_config({"ARCHON_UVICORN_WORKERS": "viele"})


def test_config_is_frozen() -> None:
    cfg = load_db_backend_config({})
    with pytest.raises(Exception):
        cfg.workers = 4  # type: ignore[misc]


# ---------------------------------------------------------------------------
# AST: db_backend.py bleibt ein stdlib-Blatt
# ---------------------------------------------------------------------------
def _forbidden_imports(source: str) -> List[str]:
    """Sammelt Importe auf ``backend.*`` / ``archon.*`` — auch in Funktionen."""
    tree = ast.parse(source)
    found: List[str] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            found.extend(a.name for a in node.names)
        elif isinstance(node, ast.ImportFrom):
            if node.level == 0 and node.module:
                found.append(node.module)
            elif node.level > 0:
                found.append(f"{'.' * node.level}{node.module or ''}")
    return [name for name in found if name.split(".")[0] in ("backend", "archon")]


def test_db_backend_imports_only_stdlib() -> None:
    source = MODULE_FILE.read_text(encoding="utf-8")
    assert _forbidden_imports(source) == []
    # Gegenprobe: der Detektor findet solche Importe in einer Kontrollquelle.
    assert _forbidden_imports("from backend import db_paths\n") == ["backend"]


# ---------------------------------------------------------------------------
# docker-compose.scale.yml: additiv, openbao bleibt, kein Klartext-Passwort
# ---------------------------------------------------------------------------
def test_compose_keeps_openbao_under_kms_profile() -> None:
    services = _compose()["services"]
    assert "kms" in services["openbao"]["profiles"]
    assert services["openbao"]["image"] == "ghcr.io/openbao/openbao:2.1.0"
    assert "127.0.0.1:8200:8200" in services["openbao"]["ports"]


def test_compose_adds_postgres_under_profile() -> None:
    service = _compose()["services"]["archon-postgres"]
    assert service["profiles"] == ["postgres"]
    assert service["image"] == "postgres:16.4-alpine"
    assert "127.0.0.1:5432:5432" in service["ports"]
    assert "no-new-privileges:true" in service["security_opt"]
    assert "archon_pg_data:/var/lib/postgresql/data" in service["volumes"]
    assert "archon_pg_data" in _compose()["volumes"]


def test_compose_postgres_password_has_no_hardcoded_default() -> None:
    service = _compose()["services"]["archon-postgres"]
    password = str(service["environment"]["POSTGRES_PASSWORD"])
    assert password == "${ARCHON_PG_PASSWORD:?ARCHON_PG_PASSWORD required}"
    assert ":-" not in password  # kein Fallback-Wert
    healthcheck = " ".join(str(part) for part in service["healthcheck"]["test"])
    assert "pg_isready" in healthcheck


def test_compose_is_parseable_as_mapping() -> None:
    doc = _compose()
    assert set(doc["services"]) == {"openbao", "archon-postgres"}
    assert doc["name"] == "archon-scale"


def test_config_defaults_are_documented_in_docstring() -> None:
    # Der Modul-Docstring muss SQLite als Default nennen, sonst driftet die Doku.
    module_doc = ast.get_docstring(ast.parse(MODULE_FILE.read_text(encoding="utf-8"))) or ""
    assert "SQLite" in module_doc
    assert "sqlite" in (DatabaseBackendConfig.__doc__ or "")
