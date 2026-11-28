"""P3-A — Neutrale Brücke von den ERP-Domänenservices zur Fassade.

Die Modul-Helfer bleiben autoritär in ``backend/erp_manager.py`` (u. a. wegen
der source-pinnenden Audittests und der ``TENANTS_BASE_DIR``-Monkeypatches).
Die hier definierten Proxies lösen sie erst zur Laufzeit auf — damit greift
ein Patch auf ``backend.erp_manager.TENANTS_BASE_DIR`` auch in den
ausgelagerten Methoden unverändert durch. Kein Importzyklus beim Import eines
Domänenservices zuerst.
"""

from __future__ import annotations

import logging
import os
from typing import Any, Dict, Optional

from backend.db_paths import APP_DATA_DIR as _APP_DATA_DIR
from backend.db_paths import DB_BUSY_TIMEOUT_MS  # noqa: F401

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TENANTS_BASE_DIR = os.path.join(_APP_DATA_DIR, "tenants")
logger = logging.getLogger("archon.erp_manager")


def _facade() -> Any:
    from backend import erp_manager as facade

    return facade


def _as_dict(value: Any) -> Dict[str, Any]:
    return _facade()._as_dict(value)


def _sanitize_company_id(company_id: Optional[str]) -> str:
    return _facade()._sanitize_company_id(company_id)


def get_tenant_db_path(company_id: Optional[str] = None) -> str:
    return _facade().get_tenant_db_path(company_id)


def ensure_gobd_trigger(conn: Any) -> None:
    _facade().ensure_gobd_trigger(conn)


def pocketbase_allowed_hosts(url: str) -> set[str]:
    return _facade().pocketbase_allowed_hosts(url)


def _pocketbase_trace_headers(base: Optional[Dict[str, str]] = None) -> Dict[str, str]:
    return _facade()._pocketbase_trace_headers(base)


def _persist_pocketbase_trace(conn: Any, headers: Dict[str, str]) -> None:
    _facade()._persist_pocketbase_trace(conn, headers)
