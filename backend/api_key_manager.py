"""
Archon OS - API Key Manager mit Scopes, Rate-Limits und GoBD/ISO 27001 Auditierung (t-6fad7a)
Verwaltung sicherer API-Tokens fuer n8n, Telegram und MCP-Clients mit Einmalanzeige,
gehashter Speicherung (SHA-256) und Sliding-Window Drosselung.
"""

import datetime
import hashlib
import hmac
import json
import logging
import math
import os
import secrets
import sqlite3
import threading
import time
from typing import Any, Dict, List, Optional, Tuple

from backend.credential_masking import mask_secret
from backend.mcp_rights import clean_rights

logger = logging.getLogger(__name__)


class AuditWriteFailedError(RuntimeError):
    """D05/M: Zentralketten-Eintrag fehlt — Operation NICHT als Erfolg quittieren.

    ``status_code`` ist die vom Router zu mappende HTTP-Antwort (503): der
    Schreibfehler ist ein serverseitiger, nicht wiederholbarer Audit-Ausfall.
    """

    status_code = 503

    def __init__(self, operation: str, audit_error: str = ""):
        detail = f" ({audit_error})" if audit_error else ""
        super().__init__(f"audit_write_failed: {operation}{detail}")
        self.operation = operation
        self.audit_status = "error"
        self.audit_error = audit_error


def _raise_if_audit_failed(audit_result: Dict[str, Any], operation: str) -> None:
    """D05/M: audit_status=='error' aus _emit_global_audit() eskalieren."""
    if isinstance(audit_result, dict) and audit_result.get("audit_status") == "error":
        raise AuditWriteFailedError(
            operation, str(audit_result.get("audit_error") or "")
        )


class RateLimitError(str):
    """D04/M4b: str-kompatibler Drosselungsfehler mit Retry-After-Signal.

    Die Klasse erbt von ``str``, damit bestehende Konsumenten (insbesondere
    ``backend/mcp_gateway.py``, M4/tabu) unveraendert ``detail=err`` nutzen
    koennen. Nur der Router im Produktivpfad liest ``error``/``retry_after``
    und mappt gezielt auf HTTP 429 statt 401.
    """

    error = "rate_limited"
    retry_after: int = 1

    def __new__(cls, message: str, retry_after: int) -> "RateLimitError":
        instance = super().__new__(cls, message)
        instance.retry_after = max(1, int(retry_after))
        return instance


def _retry_after_seconds(now: float, oldest: float, window: float) -> int:
    """Sekunden bis der aelteste Eintrag aus dem Sliding Window faellt."""
    remaining = window - max(0.0, now - oldest)
    return max(1, min(int(window), math.ceil(remaining)))


WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
try:
    from backend.db_paths import resolve_db
    DB_FILE = resolve_db("agentic_memory.db")
except Exception:
    DB_FILE = os.path.join(WORKSPACE_DIR, "data", "agentic_memory.db")
GENESIS_HASH = "0000000000000000000000000000000000000000000000000000000000000000"

# D04/H-04-2: der Pepper ist ein echtes ENV-Secret. Es gibt KEINEN hartcodierten
# Salt und KEinen Legacy-Hash-Pfad mehr. Fehlt der Pepper in Produktion, wird
# hart abgebrochen (siehe main._assert_api_key_pepper). In isolierter Entwicklung
# wird ein prozesslokaler Zufalls-Pepper verwendet — niemals eine öffentlich
# bekannte Konstante. Damit sind Dev-Keys bewusst nicht über einen Neustart
# hinweg gültig (kein Platzhalter-Fallback, kein kompromittierter Salz).
_EPHEMERAL_PEPPER: str = ""
_EPHEMERAL_PEPPER_LOCK = threading.Lock()
_EPHEMERAL_PEPPER_WARNED = False
_PRODUCTION_ENV = frozenset({"production", "prod", "live"})


class ApiKeyPepperMissingError(RuntimeError):
    """D04/H-04-2: Produktion ohne ARCHON_API_KEY_PEPPER — hart fail-closed."""

    status_code = 503


def _get_api_key_pepper() -> str:
    """Liefert den ENV-Pepper; Produktion ohne Pepper -> harter Fehler."""
    global _EPHEMERAL_PEPPER, _EPHEMERAL_PEPPER_WARNED
    pepper = str(os.environ.get("ARCHON_API_KEY_PEPPER") or "").strip()
    if pepper:
        return pepper
    env_name = str(
        os.environ.get("ENVIRONMENT") or os.environ.get("ARCHON_ENV") or ""
    ).strip().lower()
    if env_name in _PRODUCTION_ENV:
        raise ApiKeyPepperMissingError(
            "ARCHON_API_KEY_PEPPER fehlt in Produktion — API-Key-Hashkette fail-closed."
        )
    if not _EPHEMERAL_PEPPER_WARNED:
        _EPHEMERAL_PEPPER_WARNED = True
        logger.warning(
            "ARCHON_API_KEY_PEPPER ist nicht gesetzt; verwende einen prozesslokalen "
            "Zufalls-Pepper (nur für isolierte Entwicklung, nicht produktiv)."
        )
    with _EPHEMERAL_PEPPER_LOCK:
        if not _EPHEMERAL_PEPPER:
            _EPHEMERAL_PEPPER = secrets.token_urlsafe(32)
        return _EPHEMERAL_PEPPER

# Erlaubte Standard-Scopes
VALID_SCOPES = {
    "read_only": "Nur lesender Zugriff (Status, Logs, Telemetrie, Profile)",
    "kanban_rw": "Kanban Lese- und Schreibzugriff (Aufgaben anlegen, verschieben, schließen)",
    "agent_execute": "Agenten-Ausführung & Autonomie-Trigger (Remote-Befehle, Chat)",
    "admin_full": "Vollzugriff auf alle System-APIs & Konfigurationen"
}

def _normalize_tenant_id(value: Any) -> str:
    """F1c/F04-07: einheitliche, serverseitig validierte Mandanten-ID."""
    tid = str(value or "default").strip()
    if not tid or len(tid) > 64 or not all(ch.isalnum() or ch in "-_" for ch in tid):
        raise ValueError("tenant_id ungueltig (nur [A-Za-z0-9_-], 1..64 Zeichen).")
    return tid


def _default_tenant_id() -> str:
    """F1c/F04-07: Default-Mandant aus dem Kontext, nie aus dem Token."""
    try:
        from backend.tenant_context import tenant_context

        return _normalize_tenant_id(tenant_context.get_active_tenant_id() or "default")
    except Exception:
        return "default"


def _management_tenant_id(tenant_id: Optional[str] = None) -> str:
    """D04/HIGH: Jede Key-Verwaltungsoperation ist mandantengebunden.

    Ohne expliziten, verifizierten Parameter gilt der serverseitig aus dem
    Request-Kontext (tenant_context) stammende Mandant — niemals ein
    clientgesteuerter Header.
    """
    return _normalize_tenant_id(
        tenant_id if tenant_id is not None else _default_tenant_id()
    )


def _audit_detail_tenant(details: Any) -> str:
    """Mandant aus einem historischen Audit-Details-Feld (Default = legacy)."""
    try:
        parsed = json.loads(str(details or "{}"))
    except Exception:
        parsed = {}
    return str((parsed or {}).get("tenant_id") or "default").strip().lower()


def _expiry_from_days(days: int) -> Optional[str]:
    if int(days or 0) <= 0:
        return None
    return (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=int(days))).isoformat()


def _is_expired(expires_at: Optional[str]) -> bool:
    """Ohne Datum nie abgelaufen, ein unlesbares Datum sperrt (fail-closed)."""
    if not expires_at:
        return False
    try:
        return datetime.datetime.fromisoformat(expires_at) <= datetime.datetime.now(datetime.timezone.utc)
    except (TypeError, ValueError):
        return True


def _stored_rights(value: Any) -> Optional[Dict[str, str]]:
    """Gespeicherte Rechte lesen; Unlesbares heisst "nichts erlaubt", nicht "wie bisher"."""
    if value is None:
        return None
    try:
        return clean_rights(json.loads(value))
    except ValueError:
        return {}


class ApiKeyManager:
    def __init__(self, db_path: str = DB_FILE):
        self.db_path = db_path
        os.makedirs(os.path.dirname(os.path.abspath(self.db_path)), exist_ok=True)
        # In-Memory Rate-Limiter Tracking: key_id -> [timestamps]
        self._request_history: Dict[str, List[float]] = {}
        self._history_lock = threading.Lock()
        self._init_db()

    def _get_conn(self) -> sqlite3.Connection:
        # ClosingConnection: `with conn` schliesst die Verbindung
        # deterministisch. Ohne das bleiben bei jedem Aufruf offene
        # Dateideskriptoren zurueck (unter Windows blockiert das den
        # Temp-Verzeichnis-Teardown).
        class _ClosingConn(sqlite3.Connection):
            def __enter__(self):
                super().__enter__()
                return self

            def __exit__(self, exc_type, exc_val, exc_tb):
                try:
                    super().__exit__(exc_type, exc_val, exc_tb)
                finally:
                    self.close()

        conn = sqlite3.connect(self.db_path, timeout=15.0, factory=_ClosingConn)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode = WAL;")
        conn.execute("PRAGMA synchronous = NORMAL;")
        return conn

    def _init_db(self):
        with self._get_conn() as conn:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS api_keys (
                    key_id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    key_prefix TEXT NOT NULL,
                    key_hash TEXT NOT NULL UNIQUE,
                    scopes TEXT NOT NULL,
                    rate_limit_rpm INTEGER DEFAULT 60,
                    rate_limit_rpd INTEGER DEFAULT 5000,
                    created_at TEXT NOT NULL,
                    created_by TEXT NOT NULL,
                    tenant_id TEXT NOT NULL DEFAULT 'default',
                    last_used_at TEXT,
                    is_active INTEGER DEFAULT 1,
                    revoked_at TEXT,
                    revoked_by TEXT,
                    expires_at TEXT,
                    rights TEXT
                );
            """)
            # F1c/F04-07: bestehende DBs ohne Mandantenspalte migrieren.
            cols = {str(r["name"]) for r in conn.execute("PRAGMA table_info(api_keys)").fetchall()}
            if "rights" not in cols:
                conn.execute("ALTER TABLE api_keys ADD COLUMN rights TEXT")
            if "expires_at" not in cols:
                conn.execute("ALTER TABLE api_keys ADD COLUMN expires_at TEXT")
            if "tenant_id" not in cols:
                conn.execute(
                    "ALTER TABLE api_keys ADD COLUMN tenant_id TEXT NOT NULL DEFAULT 'default'"
                )
            conn.execute("""
                CREATE TABLE IF NOT EXISTS api_key_audit_log (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    key_id TEXT NOT NULL,
                    action TEXT NOT NULL,
                    details TEXT,
                    prev_hash TEXT NOT NULL,
                    block_hash TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    created_by TEXT NOT NULL
                );
            """)
            # H3 (Audit 23.11.2026): Append-only wie die Zentralkette.
            conn.execute("""
                CREATE TRIGGER IF NOT EXISTS api_key_audit_no_update
                BEFORE UPDATE ON api_key_audit_log
                BEGIN
                    SELECT RAISE(ABORT, 'api_key_audit_log is append-only');
                END
            """)
            conn.execute("""
                CREATE TRIGGER IF NOT EXISTS api_key_audit_no_delete
                BEFORE DELETE ON api_key_audit_log
                BEGIN
                    SELECT RAISE(ABORT, 'api_key_audit_log is append-only');
                END
            """)
            conn.commit()

    @staticmethod
    def _hash_token(raw_token: str) -> str:
        """D04/H-04-2: ausschließlich keyed HMAC-SHA256 mit echtem ENV-Pepper.

        Der frühere SHA256-Salt-Fallback und die Legacy-Hash-Prüfung wurden
        entfernt: der Salt war öffentlich im Quellcode, alle damit erzeugten
        Keys gelten als kompromittiert und müssen rotiert werden.
        """
        pepper = _get_api_key_pepper()
        return hmac.new(pepper.encode("utf-8"), raw_token.encode("utf-8"), hashlib.sha256).hexdigest()

    def _log_audit(self, key_id: str, action: str, details: Dict[str, Any], created_by: str = "admin", conn: Optional[sqlite3.Connection] = None, emit_global: bool = True) -> Dict[str, Any]:
        """Fuegt einen Eintrag in die SHA-256 Hash-Kette fuer API-Keys ein.

        F-031: Fehler beim globalen Audit-Schreiben werden als ERROR geloggt
        und als ``audit_status: "error"`` im Result zurueckgegeben.
        """
        now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
        details_json = json.dumps(details, sort_keys=True, ensure_ascii=False)

        def _do_log(active_conn: sqlite3.Connection):
            row = active_conn.execute("SELECT block_hash FROM api_key_audit_log ORDER BY id DESC LIMIT 1").fetchone()
            prev_hash = row["block_hash"] if row else GENESIS_HASH
            # E (Audit): Block-ID muss mit der ID uebereinstimmen, mit der
            # verify_integrity() den Hash prueft (_verify_hash(payload, hash, id)).
            # Ohne ID wuerde _chain_hash() immer den juengsten Epochen-Key nehmen.
            next_id = int(active_conn.execute(
                "SELECT COALESCE(MAX(id), 0) + 1 FROM api_key_audit_log"
            ).fetchone()[0])
            raw_chain_string = f"{prev_hash}|{key_id}|{action}|{details_json}|{created_by}|{now_iso}"
            # H3: HMAC mit dem zentralen Chain-Secret statt nacktem SHA-256,
            # sonst kann die Kette mit DB-Schreibzugriff ab Block 1 neu
            # signiert werden.
            from backend.audit_log import _chain_hash
            block_hash = _chain_hash(raw_chain_string, next_id)

            active_conn.execute("""
                INSERT INTO api_key_audit_log (id, key_id, action, details, prev_hash, block_hash, created_at, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """, (next_id, key_id, action, details_json, prev_hash, block_hash, now_iso, created_by))

        if conn is not None:
            _do_log(conn)
        else:
            with self._get_conn() as local_conn:
                _do_log(local_conn)
                local_conn.commit()
        audit_result: Dict[str, Any] = {"audit_status": "ok"}
        if emit_global and conn is None:
            try:
                from backend.audit_log import chained_audit_log
                chained_audit_log.record_event(
                    category="api_keys",
                    action=f"api_{action.lower()}",
                    agent_id=created_by,
                    payload={"key_id": key_id, **details}
                )
            except Exception as exc:
                logger.error("API-Key-Manager: Audit-Log-Eintrag fehlgeschlagen: %s", exc)
                audit_result = {"audit_status": "error", "audit_error": type(exc).__name__}
        return audit_result

    def verify_integrity(self) -> Dict[str, Any]:
        """Lauf-5 H-02 + d05 F-03: Kette, Head-Anker und Trigger pruefen."""
        from backend.audit_log import finalize_secondary_chain_verification
        return finalize_secondary_chain_verification(
            "api_key_audit_log", self._verify_integrity_raw(), db_path=self.db_path
        )

    def _verify_integrity_raw(self) -> Dict[str, Any]:
        """Kryptografische Pruefung der API-Key-Audit-Kette."""
        from backend.audit_log import HMAC_PREFIX, _hmac_epochs, _verify_hash
        with self._get_conn() as conn:
            rows = conn.execute(
                "SELECT * FROM api_key_audit_log ORDER BY id ASC"
            ).fetchall()
            if not rows:
                return {"valid": True, "count": 0, "message": "API-Key-Kette ist leer."}
            prev_hash = GENESIS_HASH
            hmac_blocks = 0
            for r in rows:
                if r["prev_hash"] != prev_hash:
                    return {
                        "valid": False,
                        "broken_at_id": r["id"],
                        "message": f"Kettenbruch bei API-Key-Audit ID {r['id']}.",
                    }
                if str(r["block_hash"] or "").startswith(HMAC_PREFIX):
                    hmac_blocks += 1
                payload = (
                    f"{r['prev_hash']}|{r['key_id']}|{r['action']}|"
                    f"{r['details']}|{r['created_by']}|{r['created_at']}"
                )
                if not _verify_hash(payload, str(r["block_hash"] or ""), r["id"]):
                    return {
                        "valid": False,
                        "broken_at_id": r["id"],
                        "message": f"Payload-Manipulation bei API-Key-Audit ID {r['id']}.",
                    }
                prev_hash = r["block_hash"]
            key_active = bool(_hmac_epochs())
            if key_active:
                try:
                    legacy_max = int(os.environ.get("ARCHON_AUDIT_LEGACY_MAX_BLOCK", "0") or 0)
                except ValueError:
                    legacy_max = 0
                # d05 F-01: Voller HMAC-Downgrade (auch wenn hmac_blocks == 0) muss erkannt werden.
                plain_ids = [
                    int(r["id"]) for r in rows
                    if not str(r["block_hash"] or "").startswith(HMAC_PREFIX)
                    and int(r["id"]) > legacy_max
                ]
                if plain_ids:
                    return {
                        "valid": False, "count": len(rows), "hmac_active": True,
                        "hmac_blocks": hmac_blocks,
                        "broken_at_id": plain_ids[0],
                        "message": (
                            "HMAC-Key ist aktiv, aber API-Key-Audit-Block(e) ohne HMAC-Signatur "
                            "vorhanden (moeglicher Downgrade auf nacktes SHA-256)."
                        ),
                    }
            if hmac_blocks and not key_active:
                return {
                    "valid": False, "count": len(rows), "hmac_active": False,
                    "message": "HMAC-Bloecke ohne passenden ARCHON_AUDIT_HMAC_KEY.",
                }
            return {
                "valid": True, "count": len(rows), "hmac_active": key_active,
                "hmac_blocks": hmac_blocks, "latest_hash": prev_hash,
            }

    @staticmethod
    def _emit_global_audit(key_id: str, action: str, details: Dict[str, Any], created_by: str) -> Dict[str, Any]:
        """F-031: globalen Audit-Fehler sichtbar machen (ERROR + audit_status)."""
        try:
            from backend.audit_log import chained_audit_log
            chained_audit_log.record_event(
                category="api_keys",
                action=f"api_{action.lower()}",
                agent_id=created_by,
                payload={"key_id": key_id, **details},
            )
            return {"audit_status": "ok"}
        except Exception as exc:
            logger.error("API-Key-Manager: Globaler Audit-Log-Eintrag fehlgeschlagen: %s", exc)
            return {"audit_status": "error", "audit_error": type(exc).__name__}

    def create_key(
        self,
        name: str,
        scopes: List[str],
        rate_limit_rpm: int = 60,
        rate_limit_rpd: int = 5000,
        created_by: str = "admin",
        tenant_id: Optional[str] = None,
        expires_days: int = 0,
        rights: Optional[Dict[str, str]] = None,
    ) -> Dict[str, Any]:
        """
        Erstellt einen neuen kryptografischen API-Key (``expires_days`` 0 = ohne Ablauf).
        Gibt den Klartext-Token EXAKT EINMALIG zurueck.
        In der Datenbank wird ausschliesslich der Hash gespeichert.
        """
        if not name or not name.strip():
            raise ValueError("Name/Zweck des API-Keys darf nicht leer sein.")

        # Scopes normalisieren und validieren
        cleaned_scopes = [s.strip().lower() for s in scopes if s.strip().lower() in VALID_SCOPES]
        if not cleaned_scopes:
            cleaned_scopes = ["read_only"]

        # Kryptografisch sicheres Token (archon_live_...)
        random_hex = secrets.token_hex(24)
        raw_token = f"archon_live_{random_hex}"
        key_prefix = raw_token[:18] + "..."
        key_hash = self._hash_token(raw_token)
        key_id = f"key_{secrets.token_hex(8)}"
        now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
        clean_tenant = _normalize_tenant_id(
            tenant_id if tenant_id is not None else _default_tenant_id()
        )
        expires_at = _expiry_from_days(expires_days)
        cleaned_rights = clean_rights(rights)

        with self._get_conn() as conn:
            conn.execute("""
                INSERT INTO api_keys (
                    key_id, name, key_prefix, key_hash, scopes,
                    rate_limit_rpm, rate_limit_rpd, created_at, created_by, tenant_id, expires_at, rights, is_active
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
            """, (
                key_id,
                name.strip(),
                key_prefix,
                key_hash,
                json.dumps(cleaned_scopes),
                int(rate_limit_rpm),
                int(rate_limit_rpd),
                now_iso,
                created_by,
                clean_tenant,
                expires_at,
                None if cleaned_rights is None else json.dumps(cleaned_rights),
            ))

            audit_details = {
                "name": name.strip(),
                "key_prefix": key_prefix,
                "scopes": cleaned_scopes,
                "rate_limit_rpm": rate_limit_rpm,
                "rate_limit_rpd": rate_limit_rpd,
                "tenant_id": clean_tenant,
                "expires_at": expires_at,
                "rights": cleaned_rights,
            }
            self._log_audit(key_id, "KEY_CREATED", audit_details, created_by=created_by, conn=conn, emit_global=False)
            conn.commit()
        global_audit = self._emit_global_audit(key_id, "KEY_CREATED", audit_details, created_by)
        # D05/M: kein `raw_token` ohne signierten Zentralketten-Eintrag.
        _raise_if_audit_failed(global_audit, "api_key_create")

        return {
            "key_id": key_id,
            "name": name.strip(),
            "raw_token": raw_token,
            "key_prefix": key_prefix,
            "scopes": cleaned_scopes,
            "rate_limit_rpm": rate_limit_rpm,
            "rate_limit_rpd": rate_limit_rpd,
            "created_at": now_iso,
            "created_by": created_by,
            "tenant_id": clean_tenant,
            # F-031: Audit-Fehler im Aktions-Result sichtbar.
            **global_audit,
        }

    def rotate_key(
        self, key_id: str, rotated_by: str = "admin", *, tenant_id: Optional[str] = None
    ) -> Optional[Dict[str, Any]]:
        """Rotiert einen aktiven Key unter Beibehaltung seiner Metadaten.

        Name, Scopes und Rate-Limits bleiben unveraendert; der alte Hash wird
        verworfen, damit das bisherige Token sofort ungueltig ist. Der neue
        Klartext-Token wird bewusst EXAKT EINMALIG zurueckgegeben (wie
        ``create_key``). Auditierung wie bei ``create_key``: lokale Kette im
        selben Commit, danach Zentralkette -- ein Fehler dort eskaliert zu
        ``AuditWriteFailedError`` (HTTP 503 im Router).
        """
        if not key_id or not key_id.strip():
            raise ValueError("key_id darf nicht leer sein.")
        want_tenant = _management_tenant_id(tenant_id)

        now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
        raw_token = f"archon_live_{secrets.token_hex(24)}"
        key_hash = self._hash_token(raw_token)
        key_prefix = raw_token[:18] + "..."

        with self._get_conn() as conn:
            row = conn.execute("""
                SELECT key_id, name, scopes, rate_limit_rpm, rate_limit_rpd, created_at, is_active, tenant_id
                FROM api_keys WHERE key_id = ? AND tenant_id = ?
            """, (key_id, want_tenant)).fetchone()
            if row is None or not row["is_active"]:
                return None

            conn.execute("""
                UPDATE api_keys SET key_hash = ?, key_prefix = ? WHERE key_id = ? AND tenant_id = ?
            """, (key_hash, key_prefix, key_id, want_tenant))

            try:
                scopes_list = json.loads(row["scopes"])
            except Exception:
                scopes_list = []
            if not isinstance(scopes_list, list):
                scopes_list = []

            # Kein Klartext, kein Hash und kein langer Prefix im Audit-Details-Feld.
            audit_details: Dict[str, Any] = {
                "name": row["name"],
                "scopes": scopes_list,
                "rate_limit_rpm": row["rate_limit_rpm"],
                "rate_limit_rpd": row["rate_limit_rpd"],
                "token_masked": mask_secret(raw_token),
                "rotated_at": now_iso,
                "rotated_by": rotated_by,
                "tenant_id": str(row["tenant_id"] or "default"),
            }
            self._log_audit(
                key_id, "KEY_ROTATED", audit_details,
                created_by=rotated_by, conn=conn, emit_global=False,
            )
            conn.commit()

        global_audit = self._emit_global_audit(key_id, "KEY_ROTATED", audit_details, rotated_by)
        _raise_if_audit_failed(global_audit, "api_key_rotate")

        return {
            "key_id": key_id,
            "name": row["name"],
            # Einmalanzeige: nur die Rotation-Antwort enthaelt den frischen Token.
            "raw_token": raw_token,
            "key_masked": mask_secret(raw_token),
            "key_prefix_masked": mask_secret(key_prefix),
            "scopes": scopes_list,
            "rate_limit_rpm": row["rate_limit_rpm"],
            "rate_limit_rpd": row["rate_limit_rpd"],
            "created_at": row["created_at"],
            "rotated_at": now_iso,
            "rotated_by": rotated_by,
            "tenant_id": str(row["tenant_id"] or "default"),
            **global_audit,
        }

    def list_keys(self, *, tenant_id: Optional[str] = None) -> List[Dict[str, Any]]:
        """Gibt die API-Keys des verifizierten Mandanten zurück (ohne Klardaten)."""
        want_tenant = _management_tenant_id(tenant_id)
        with self._get_conn() as conn:
            rows = conn.execute("""
                SELECT key_id, name, key_prefix, scopes, rate_limit_rpm, rate_limit_rpd,
                       created_at, created_by, last_used_at, is_active, revoked_at, revoked_by, tenant_id,
                       expires_at, rights
                FROM api_keys
                WHERE tenant_id = ?
                ORDER BY created_at DESC
            """, (want_tenant,)).fetchall()

            result = []
            for r in rows:
                scopes_list = []
                try:
                    scopes_list = json.loads(r["scopes"])
                except Exception as exc:
                    logger.debug("API-Key-Manager: Scopes-JSON unlesbar: %s", exc)

                result.append({
                    "key_id": r["key_id"],
                    "name": r["name"],
                    "key_prefix": r["key_prefix"],
                    "scopes": scopes_list,
                    "rate_limit_rpm": r["rate_limit_rpm"],
                    "rate_limit_rpd": r["rate_limit_rpd"],
                    "created_at": r["created_at"],
                    "created_by": r["created_by"],
                    "last_used_at": r["last_used_at"],
                    "is_active": bool(r["is_active"]),
                    "revoked_at": r["revoked_at"],
                    "revoked_by": r["revoked_by"],
                    "tenant_id": str(r["tenant_id"] or "default"),
                    "expires_at": r["expires_at"],
                    "expired": _is_expired(r["expires_at"]),
                    "rights": _stored_rights(r["rights"]),
                })
            return result

    def set_rights(
        self, key_id: str, rights: Optional[Dict[str, str]], changed_by: str = "admin",
        *, tenant_id: Optional[str] = None,
    ) -> bool:
        """Aendert die Rechte je Bereich eines aktiven Keys (``None`` = wie vor den Bereichen)."""
        cleaned = clean_rights(rights)
        want_tenant = _management_tenant_id(tenant_id)
        with self._get_conn() as conn:
            cur = conn.execute(
                "UPDATE api_keys SET rights = ? WHERE key_id = ? AND is_active = 1 AND tenant_id = ?",
                (None if cleaned is None else json.dumps(cleaned), key_id, want_tenant),
            )
            if cur.rowcount == 0:
                return False
            details = {"rights": cleaned, "changed_by": changed_by, "tenant_id": want_tenant}
            self._log_audit(key_id, "KEY_RIGHTS_CHANGED", details, created_by=changed_by, conn=conn, emit_global=False)
            conn.commit()
        global_audit = self._emit_global_audit(key_id, "KEY_RIGHTS_CHANGED", details, changed_by)
        _raise_if_audit_failed(global_audit, "api_key_rights")
        return True

    def revoke_key(
        self, key_id: str, revoked_by: str = "admin", *, tenant_id: Optional[str] = None
    ) -> bool:
        """Deaktiviert einen API-Key des verifizierten Mandanten revisionssicher."""
        now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
        want_tenant = _management_tenant_id(tenant_id)
        with self._get_conn() as conn:
            cur = conn.execute("""
                UPDATE api_keys
                SET is_active = 0, revoked_at = ?, revoked_by = ?
                WHERE key_id = ? AND is_active = 1 AND tenant_id = ?
            """, (now_iso, revoked_by, key_id, want_tenant))

            if cur.rowcount == 0:
                return False

            rev_details = {
                "revoked_at": now_iso, "revoked_by": revoked_by,
                "tenant_id": want_tenant,
            }
            self._log_audit(key_id, "KEY_REVOKED", rev_details, created_by=revoked_by, conn=conn, emit_global=False)
            conn.commit()
        global_audit = self._emit_global_audit(key_id, "KEY_REVOKED", rev_details, revoked_by)
        # D05/M: kein Erfolg ohne signierten Zentralketten-Eintrag.
        _raise_if_audit_failed(global_audit, "api_key_revoke")
        return True

    def delete_key(
        self, key_id: str, deleted_by: str = "admin", *, tenant_id: Optional[str] = None
    ) -> bool:
        """Loescht einen Key des verifizierten Mandanten (Audit bleibt erhalten)."""
        want_tenant = _management_tenant_id(tenant_id)
        with self._get_conn() as conn:
            # D04/HIGH: Mandant ist Autorisierungsprädikat, nicht nur Audit-Detail.
            tenant_row = conn.execute(
                "SELECT tenant_id FROM api_keys WHERE key_id = ? AND tenant_id = ?",
                (key_id, want_tenant),
            ).fetchone()
            if tenant_row is None:
                return False
            cur = conn.execute(
                "DELETE FROM api_keys WHERE key_id = ? AND tenant_id = ?",
                (key_id, want_tenant),
            )
            if cur.rowcount != 1:
                return False

            del_details = {
                "deleted_by": deleted_by,
                "tenant_id": want_tenant,
            }
            self._log_audit(key_id, "KEY_DELETED", del_details, created_by=deleted_by, conn=conn, emit_global=False)
            conn.commit()
        global_audit = self._emit_global_audit(key_id, "KEY_DELETED", del_details, deleted_by)
        # D05/M: kein Erfolg ohne signierten Zentralketten-Eintrag.
        _raise_if_audit_failed(global_audit, "api_key_delete")
        return True

    def validate_and_consume(
        self,
        raw_token: str,
        required_scope: Optional[str] = None,
        expected_tenant: Optional[str] = None,
    ) -> Tuple[bool, Optional[Dict[str, Any]], str]:
        """
        Validiert einen einkommenden API-Key gegen Hash, Scopes und Sliding-Window Rate-Limits.
        Rueckgabe: (is_valid: bool, key_info: dict, error_msg: str)
        """
        if not raw_token or not raw_token.startswith("archon_live_"):
            return False, None, "Ungültiges Token-Format (erwartet: archon_live_...)"

        key_hash = self._hash_token(raw_token)
        with self._get_conn() as conn:
            # D04/H-04-2: KEIN Legacy-Hash-Pfad mehr. Keys unter dem alten,
            # öffentlich bekannten Salt sind kompromittiert und werden abgelehnt.
            row = conn.execute("""
                SELECT key_id, name, scopes, rate_limit_rpm, rate_limit_rpd, is_active, tenant_id, expires_at, rights
                FROM api_keys
                WHERE key_hash = ?
            """, (key_hash,)).fetchone()

            if not row:
                return False, None, "API-Key nicht gefunden oder ungültig."

            if not row["is_active"]:
                return False, None, "API-Key wurde widerrufen (inaktiv)."

            if _is_expired(row["expires_at"]):
                return False, None, "API-Key ist abgelaufen."

            # F1c/F04-07: der Key gilt nur im ausstellenden Mandanten.
            # Ohne erwarteten Mandanten gilt der migrationsfaellige Default;
            # der MCP-Pfad reicht den Header-Mandanten immer explizit durch.
            try:
                want_tenant = _normalize_tenant_id(
                    expected_tenant if expected_tenant is not None else _default_tenant_id()
                )
            except ValueError as exc:
                return False, None, str(exc)
            if str(row["tenant_id"] or "default").strip().lower() != want_tenant.lower():
                return False, None, "tenant_mismatch: API-Key gehoert zu einem anderen Mandanten."

            key_id = row["key_id"]
            rpm = row["rate_limit_rpm"] or 0
            rpd = row["rate_limit_rpd"] or 0

            # Scopes pruefen
            try:
                scopes = json.loads(row["scopes"])
            except Exception:
                scopes = []

            if required_scope:
                if "admin_full" not in scopes and required_scope not in scopes:
                    return False, None, f"Fehlende Berechtigung. Erforderlicher Scope: '{required_scope}'"

            # Rate-Limiter (Sliding Window, thread-safe)
            with self._history_lock:
                now = time.time()
                hist = self._request_history.get(key_id, [])
                cutoff_day = now - 86400.0
                hist = [t for t in hist if t >= cutoff_day]

                # 1. RPM Check (letzte 60 Sekunden)
                if rpm > 0:
                    cutoff_min = now - 60.0
                    rpm_window = [t for t in hist if t >= cutoff_min]
                    if len(rpm_window) >= rpm:
                        self._request_history[key_id] = hist
                        return False, None, RateLimitError(
                            f"Rate-Limit überschritten: Maximal {rpm} Anfragen pro Minute erlaubt.",
                            _retry_after_seconds(now, min(rpm_window), 60.0),
                        )

                # 2. RPD Check (letzte 24 Stunden)
                if rpd > 0 and len(hist) >= rpd:
                    self._request_history[key_id] = hist
                    return False, None, RateLimitError(
                        f"Tageslimit überschritten: Maximal {rpd} Anfragen pro Tag erlaubt.",
                        _retry_after_seconds(now, min(hist), 86400.0),
                    )

                hist.append(now)
                self._request_history[key_id] = hist

            # Letzte Nutzung aktualisieren
            now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
            conn.execute("UPDATE api_keys SET last_used_at = ? WHERE key_id = ?", (now_iso, key_id))
            conn.commit()

            return True, {
                "key_id": key_id,
                "name": row["name"],
                "scopes": scopes,
                "rate_limit_rpm": rpm,
                "rate_limit_rpd": rpd,
                "tenant_id": str(row["tenant_id"] or "default"),
                "rights": _stored_rights(row["rights"]),
            }, "OK"

    def get_audit_trail(
        self, limit: int = 50, *, tenant_id: Optional[str] = None
    ) -> List[Dict[str, Any]]:
        """Liefert die Hash-Kette der Key-Verwaltung des verifizierten Mandanten."""
        want_tenant = _management_tenant_id(tenant_id)
        with self._get_conn() as conn:
            rows = conn.execute("""
                SELECT id, key_id, action, details, prev_hash, block_hash, created_at, created_by
                FROM api_key_audit_log
                ORDER BY id DESC LIMIT ?
            """, (limit,)).fetchall()

            return [
                dict(r) for r in rows
                if _audit_detail_tenant(r["details"]) == want_tenant.lower()
            ]

# Globale Instanz
api_key_manager = ApiKeyManager()
