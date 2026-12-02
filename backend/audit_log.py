"""
backend/audit_log.py
Archon OS 2026 - Systemweites GoBD / ISO 27001 Revisionssicheres Audit-Log (Pillar 6 Zero-Trust).
Lückenlose SHA-256 Hashverkettung für alle System-, Rollen-, API-Key-, Finanz-, E-Mail-,
Konfigurations- sowie LLM-Dispatch-Ereignisse (Provider, Modell, Ziel-Endpunkt, Ziel-Host, Egress-Zone)
mit 1-Klick Prüfer-Export (JSON/CSV) und kryptografischer Integritätsprüfung.
"""

import contextlib
import csv
import datetime
import functools
import hashlib
import hmac
import io
import ipaddress
import json
import logging
import os
import sqlite3
import tempfile
import threading
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

logger = logging.getLogger(__name__)

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
try:
    from backend.db_paths import DB_BUSY_TIMEOUT_MS
    from backend.db_paths import resolve_db as _resolve_db
    DB_PATH = _resolve_db("agentic_memory.db")
except Exception:
    DB_PATH = os.path.join(WORKSPACE_DIR, "data", "agentic_memory.db")
    DB_BUSY_TIMEOUT_MS = 5000  # Fallback: SSOT (backend.db_paths) nicht importierbar
GENESIS_HASH = "0" * 64

from backend.audit_crypto import (
    _FABRICATED_PROMPT_VERSIONS,
    _INTERNAL_GATEWAY_HOSTS,
    _LOCAL_ON_PREM_HOSTS,
    _PLACEHOLDER_VERSIONS,
    _SENSITIVE_QUERY_ALLOWLIST,
    _SENSITIVE_QUERY_KEYS,
    _SENSITIVE_QUERY_SUBSTRINGS,
    _TRACE_CONTEXT_KEYS,
    ANCHOR_INTERVAL_SEC,
    HMAC_PREFIX,
    _anchor_key,
    _anchor_key_epochs,
    _anchor_key_for_epoch,
    _anchor_known_keys,
    _anchor_signing_key,
    _chain_hash,
    _forced_audit_sampling_1_0,
    _has_documented_missing_prompt_version,
    _hmac_epochs,
    _hmac_key,
    _is_fabricated_prompt_version,
    _is_failed_dispatch_action,
    _is_placeholder_version,
    _is_sensitive_query_key,
    _is_synthetic_egress_endpoint,
    _key_for_block,
    _read_snapshot,
    _span_id_from_event_context,
    _trace_id_from_event_context,
    _verify_hash,
    sanitize_llm_endpoint,
    sign_block,
)

# M3/D05-H: ein gemeinsamer Prozess-Lock für ALLE Anker-Schreiber.
_ANCHOR_WRITE_LOCK = threading.RLock()


def _dispatch_audit_integrity() -> Dict[str, Any]:
    """Schreibt einen echten llm_dispatch-Block und verifiziert seine Kette."""
    try:
        with tempfile.TemporaryDirectory(prefix="archon_dispatch_audit_") as tmp_dir:
            probe = ChainedAuditLog(
                db_path=os.path.join(tmp_dir, "probe.db"),
                start_anchor=False,
            )
            event = probe.record_event(
                category="llm_dispatch",
                action="enforcement_probe",
                agent_id="system",
                payload={
                    "provider": "local-probe",
                    "model": "probe-model",
                    "target_host": "127.0.0.1",
                    "target_endpoint": "/probe",
                    "egress_zone": "LOCAL_ON_PREM",
                    "prompt_version": "v1",
                    "canary_version": "v1",
                },
            )
            status = dict(probe.verify_integrity())
            status["probe_hash"] = str(event.get("current_hash") or "")
            return status
    except Exception as exc:
        logger.error("[Audit] Dispatch-Audit-Probe fehlgeschlagen: %s", exc)
        return {
            "valid": False,
            "hmac_active": bool(_hmac_epochs()),
            "reason": f"probe_failed: {exc}",
        }


def _dispatch_audit_enforced() -> bool:
    """HMAC-Dispatch-Audit ist aktiv — aus verify_integrity() abgeleitet."""
    status = _dispatch_audit_integrity()
    return (
        bool(status.get("valid"))
        and bool(status.get("hmac_active"))
        and str(status.get("probe_hash") or "").startswith(HMAC_PREFIX)
    )


class ChainedAuditLog:
    def __init__(self, db_path: str = DB_PATH, start_anchor: bool = True):
        self.db_path = db_path
        os.makedirs(os.path.dirname(self.db_path), exist_ok=True)
        self._lock = threading.Lock()
        # W3: stoppbarer Anker-Thread. Vorher konnte der Daemon beim
        # Graceful Shutdown mitten in _write_anchor() abgebrochen werden
        # -> halb geschriebene Integritätsdatei.
        self._anchor_stop = threading.Event()
        self._init_db()
        if start_anchor:
            self._start_anchor_worker()

    def _start_anchor_worker(self) -> None:
        """Optionaler externer Anker als Daemon-Thread: nur Hintergrund, nie im
        Request-Pfad, ohne Netzwerkzugriff (offline und im Container nutzbar)."""
        path = os.environ.get("ARCHON_AUDIT_ANCHOR_PATH", "").strip()
        if not path:
            # H-05-2: in Produktion ist "kein externes Ziel" ein Integritätsvorfall
            # (verify_integrity() fail-closed) — hier zusaetzlich laut im Log.
            if _is_production() and not _allow_insecure_audit_dev():
                logger.error(
                    "[Audit] ARCHON_AUDIT_ANCHOR_PATH fehlt — externe Verankerung "
                    "in Produktion inaktiv (fail-closed via verify_integrity)."
                )
            return
        worker = threading.Thread(
            target=self._anchor_loop, args=(path,), name="archon-audit-anchor", daemon=True
        )
        worker.start()

    def _anchor_loop(self, path: str) -> None:
        while not self._anchor_stop.is_set():
            try:
                self._write_anchor(path)
            except Exception as exc:
                # d05 F-05: Audit-Schreibfehler nie auf WARNING verschlucken.
                logger.error("Audit-Log: Anker-Schreibfehler: %s", exc)
            # Event.wait statt time.sleep: sofortiger, kontrollierter Stopp.
            if self._anchor_stop.wait(ANCHOR_INTERVAL_SEC):
                break

    def stop_anchor_worker(self) -> None:
        """Wird vom Graceful-Shutdown-Coordinator aufgerufen."""
        self._anchor_stop.set()
        try:
            self._write_anchor()
        except Exception as exc:
            logger.error("Audit-Log: Finaler Shutdown-Anker fehlgeschlagen: %s", exc)

    def _write_anchor(self, path: Optional[str] = None) -> Optional[str]:
        anchor = (path or os.environ.get("ARCHON_AUDIT_ANCHOR_PATH", "")).strip()
        if not anchor:
            return None
        # Nur die PRIMÄRE Audit-DB darf in die globale Ankerdatei schreiben.
        # Sekundäre/Tenant-DBs haben eigene, bei 1 beginnende ids und würden
        # sonst die Monotonie der Zentralkette zerstören (bid 1 nach bid 20).
        if os.path.abspath(self.db_path) != os.path.abspath(DB_PATH):
            return None
        # M3/HIGH: Head-Lesen, Monotonie-Prüfung und Append MÜSSEN unter
        # demselben Lock liegen. Sonst kann ein verzögerter Daemon den Head
        # vor dem Append eines anderen Schreibers lesen und bid N nach N+1
        # anhängen (verify_integrity -> valid:false, Dauer-Compromised).
        with _ANCHOR_WRITE_LOCK:
            os.makedirs(os.path.dirname(os.path.abspath(anchor)), exist_ok=True)
            last_anchor_bid = -1
            if os.path.isfile(anchor):
                try:
                    with open(anchor, "r", encoding="utf-8") as fh:
                        for ln in fh:
                            parts = ln.strip().split("\t")
                            if len(parts) >= 2:
                                try:
                                    last_anchor_bid = max(last_anchor_bid, int(parts[1]))
                                except ValueError:
                                    continue
                except OSError as exc:
                    logger.error("[Audit] Anker-Head nicht lesbar: %s", exc)
                    return None
            conn = self._get_conn()
            try:
                row = conn.execute(
                    "SELECT id, current_hash FROM audit_log ORDER BY id DESC LIMIT 1"
                ).fetchone()
            finally:
                conn.close()
            if not row:
                return None
            block_id = int(row["id"])
            # Strikt monotone bids: KEIN Duplicate und KEIN Rollback-Anhang.
            if block_id <= last_anchor_bid:
                logger.debug(
                    "[Audit] Anker übersprungen: Block %s <= letztem Anker %s",
                    block_id, last_anchor_bid,
                )
                return None
            latest = str(row["current_hash"] or "")
            ts = datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z")
            # H-05-1: Anker mit dem Key der passenden Epoche signieren und den
            # Epochen-Marker als 5. Spalte mitschreiben. Alte Anker bleiben nach
            # einer Rotation verifizierbar (analog _key_for_block).
            akey, epoch_from = _anchor_signing_key(block_id)
            sig = (
                hmac.new(akey, f"{ts}|{block_id}|{latest}".encode("utf-8"), hashlib.sha256).hexdigest()
                if akey
                else ""
            )
            line = f"{ts}\t{block_id}\t{latest}\t{sig}\t{epoch_from}\n"
            try:
                # H-05-2: 0600 statt umask-abhängiger Default-Rechte. DACL-Härtung
                # auf Windows erfolgt im Installer (utils/secret_files.py).
                fd = os.open(anchor, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600)
            except OSError:
                with open(anchor, "a", encoding="utf-8") as fh:
                    fh.write(line)
            else:
                with os.fdopen(fd, "a", encoding="utf-8") as fh:
                    fh.write(line)
            with contextlib.suppress(OSError):
                os.chmod(anchor, 0o600)
            return latest

    def _get_conn(self):
        conn = sqlite3.connect(self.db_path, timeout=30.0)
        conn.execute(f"PRAGMA busy_timeout={DB_BUSY_TIMEOUT_MS};")
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self):
        conn = self._get_conn()
        try:
            if os.environ.get("ARCHON_DISABLE_WAL", "").strip().lower() not in ("1", "true", "yes"):
                try:
                    conn.execute("PRAGMA journal_mode=WAL;")
                    conn.execute("PRAGMA synchronous=NORMAL;")
                except Exception as exc:
                    logger.warning("Audit-Log: WAL-PRAGMA fehlgeschlagen: %s", exc)
            with conn:
                conn.execute("""
                    CREATE TABLE IF NOT EXISTS audit_log (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        timestamp TEXT NOT NULL,
                        category TEXT NOT NULL,
                        action TEXT NOT NULL,
                        event_type TEXT,
                        agent_id TEXT NOT NULL,
                        company_id TEXT DEFAULT 'default',
                        provider TEXT DEFAULT '',
                        model TEXT DEFAULT '',
                        target_host TEXT DEFAULT '',
                        target_endpoint TEXT DEFAULT '',
                        egress_zone TEXT DEFAULT '',
                        trace_id TEXT DEFAULT '',
                        span_id TEXT DEFAULT '',
                        session_id TEXT DEFAULT '',
                        correlation_id TEXT DEFAULT '',
                        payload_json TEXT NOT NULL,
                        prev_hash TEXT NOT NULL,
                        current_hash TEXT NOT NULL
                    )
                """)

                cur = conn.cursor()
                cur.execute("PRAGMA table_info(audit_log)")
                existing_cols = {c["name"] for c in cur.fetchall()}

                if "timestamp" not in existing_cols and "created_at" in existing_cols:
                    conn.execute("ALTER TABLE audit_log ADD COLUMN timestamp TEXT DEFAULT ''")
                    conn.execute("UPDATE audit_log SET timestamp = created_at WHERE timestamp = ''")
                if "category" not in existing_cols:
                    conn.execute("ALTER TABLE audit_log ADD COLUMN category TEXT DEFAULT 'system'")
                if "action" not in existing_cols and "event_type" in existing_cols:
                    conn.execute("ALTER TABLE audit_log ADD COLUMN action TEXT DEFAULT 'event'")
                    conn.execute("UPDATE audit_log SET action = event_type WHERE action = 'event'")
                if "event_type" not in existing_cols and "action" in existing_cols:
                    conn.execute("ALTER TABLE audit_log ADD COLUMN event_type TEXT DEFAULT ''")
                    conn.execute("UPDATE audit_log SET event_type = action WHERE event_type = ''")
                if "current_hash" not in existing_cols and "hash" in existing_cols:
                    conn.execute("ALTER TABLE audit_log ADD COLUMN current_hash TEXT DEFAULT ''")
                    conn.execute("UPDATE audit_log SET current_hash = hash WHERE current_hash = ''")
                if "payload_json" not in existing_cols and "payload" in existing_cols:
                    conn.execute("ALTER TABLE audit_log ADD COLUMN payload_json TEXT DEFAULT '{}'")
                    conn.execute("UPDATE audit_log SET payload_json = payload WHERE payload_json = '{}'")
                if "company_id" not in existing_cols:
                    conn.execute("ALTER TABLE audit_log ADD COLUMN company_id TEXT DEFAULT 'default'")

                for dispatch_col in (
                    "provider", "model", "target_host", "target_endpoint", "egress_zone",
                    "trace_id", "span_id", "session_id", "correlation_id",
                ):
                    if dispatch_col not in existing_cols:
                        conn.execute(f"ALTER TABLE audit_log ADD COLUMN {dispatch_col} TEXT DEFAULT ''")

                conn.execute("CREATE INDEX IF NOT EXISTS idx_audit_log_category ON audit_log(category)")
                conn.execute("CREATE INDEX IF NOT EXISTS idx_audit_log_target_host ON audit_log(target_host)")
                conn.execute("CREATE INDEX IF NOT EXISTS idx_audit_log_company_id ON audit_log(company_id)")
                conn.execute("CREATE INDEX IF NOT EXISTS idx_audit_log_trace_id ON audit_log(trace_id)")
                # D16/M3: Span→Audit direkt (ohne Join über otel_spans).
                conn.execute("CREATE INDEX IF NOT EXISTS idx_audit_log_span_id ON audit_log(span_id)")
                conn.execute("CREATE INDEX IF NOT EXISTS idx_audit_log_session_id ON audit_log(session_id)")

                # P1: Append-only. Ohne Trigger konnte jemand mit DB-Schreibzugriff
                # die letzten N Bloecke loeschen — verify_integrity() prueft nur
                # vorhandene Bloecke und meldete weiter "valid".
                conn.execute("""
                    CREATE TRIGGER IF NOT EXISTS audit_log_no_update
                    BEFORE UPDATE ON audit_log
                    BEGIN
                        SELECT RAISE(ABORT, 'audit_log is append-only');
                    END
                """)
                conn.execute("""
                    CREATE TRIGGER IF NOT EXISTS audit_log_no_delete
                    BEFORE DELETE ON audit_log
                    BEGIN
                        SELECT RAISE(ABORT, 'audit_log is append-only');
                    END
                """)

            conn.commit()
            cur = conn.cursor()
            cur.execute("PRAGMA table_info(audit_log)")
            self.cols = {c["name"] for c in cur.fetchall()}
        finally:
            conn.close()

    @_forced_audit_sampling_1_0
    def record_event(
        self,
        category: str,
        action: str,
        agent_id: str,
        payload: Dict[str, Any],
        *,
        trace_id: str = "",
        span_id: str = "",
        session_id: str = "",
        correlation_id: str = "",
    ) -> Dict[str, Any]:
        """
        Fügt ein neues manipulationssicheres Ereignis an die SHA-256 Hashkette an.
        Hash = HMAC-SHA256(prev_hash + '|' + timestamp + '|' + category + '|' + action + '|' + agent_id + '|' + company_id + '|' + payload_json)
        Bei `category == 'llm_dispatch'` werden `provider`, `model`, `target_host`,
        `target_endpoint` und `egress_zone` sowohl kryptografisch in `payload_json` signiert
        als auch in dedizierten Index-Spalten abgelegt.
        """
        safe_payload = dict(payload or {})
        # Audit D16: ohne expliziten Parameter den aktiven W3C-Trace aus
        # contextvars übernehmen — damit Audit-Eintrag und OTel-/HTTP-Trace
        # dieselbe Korrelations-ID tragen.
        from backend.trace_context import (
            current_span_id as _current_span_id,
        )
        from backend.trace_context import (
            current_trace_id as _current_trace_id,
        )
        from backend.trace_context import force_sample_audit

        # F5e/D16: expliziter Chokepoint-Aufruf (der Dekorator stellt danach
        # den Ursprungswert wieder her). Auch ein ...-00-Parent wird hier
        # hart auf 1.0 gesetzt.
        force_sample_audit()

        # D16: Reihenfolge — expliziter Parameter > Receipt-/Event-Kontext >
        # aktiver Request-Kontext. Kein Fallback auf neu generierte IDs.
        _active_trace_id = str(_current_trace_id() or "").strip()
        trace_id_val = str(
            trace_id
            or _trace_id_from_event_context(safe_payload)
            or _active_trace_id
            or ""
        ).strip()
        # D16/M3: dieselbe Reihenfolge für die Span-ID. Explizit gesetzt
        # (vom geforkten Hop-Span) > Event-Kontext > aktiver Span. Ein
        # fremder aktiver Span wird nie an einen Event-Trace gehängt.
        _active_span_id = str(_current_span_id() or "").strip()
        if _active_trace_id and trace_id_val and _active_trace_id != trace_id_val:
            _active_span_id = ""
        span_id_val = str(
            span_id
            or _span_id_from_event_context(safe_payload, trace_id_val)
            or _active_span_id
            or ""
        ).strip()
        session_id_val = str(session_id or safe_payload.get("session_id") or "").strip()
        correlation_id_val = str(correlation_id or safe_payload.get("correlation_id") or "").strip()
        if trace_id_val and "trace_id" not in safe_payload:
            safe_payload["trace_id"] = trace_id_val
        # Im signierten payload_json — damit ist span_id im HMAC-Input
        # (raw_str enthält payload_str) und nicht bloss in einer Index-Spalte.
        if span_id_val and "span_id" not in safe_payload:
            safe_payload["span_id"] = span_id_val
        if session_id_val and "session_id" not in safe_payload:
            safe_payload["session_id"] = session_id_val
        if correlation_id_val and "correlation_id" not in safe_payload:
            safe_payload["correlation_id"] = correlation_id_val

        payload_str = json.dumps(safe_payload, sort_keys=True, ensure_ascii=False)
        # GoBD: eindeutige Zeitreferenz mit UTC-Offset (frueher naive Lokalzeit).
        now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z")

        # F-19: tote Bedingung entfernt — Dispatch-Spalten klar aus Payload extrahieren.
        provider_val = str(safe_payload.get("provider", "") or "")
        model_val = str(safe_payload.get("model", "") or "")
        target_host_val = str(safe_payload.get("target_host", "") or "")
        target_ep_val = str(safe_payload.get("target_endpoint", "") or "")
        egress_zone_val = str(safe_payload.get("egress_zone", "") or "")
        company_id_val = str(safe_payload.get("company_id") or "").strip()
        if not company_id_val:
            try:
                from backend.runtime_hooks import resolve_hook
                company_id_val = resolve_hook("backend.tenant_context", "tenant_context").get_active_tenant_id() or "default"
            except Exception:
                company_id_val = "default"
        else:
            try:
                from backend.runtime_hooks import resolve_hook
                company_id_val = resolve_hook("backend.tenant_context", "sanitize_tenant_id")(company_id_val)
            except Exception as exc:
                logger.debug("Audit-Log: sanitize_tenant_id nicht verfuegbar: %s", exc)

        # d05 F-01: Neue Bloecke NEVER mit nacktem SHA-256 schreiben — ohne
        # HMAC-Key gilt immer fail-closed. Nacktes SHA-256 bleibt lesend auf den
        # explizit markierten legacy_max-Bereich beschraenkt (verify_integrity).
        # Ein OPT-OUT existiert nicht mehr.
        if not _hmac_epochs():
            raise RuntimeError(
                "[Audit] ARCHON_AUDIT_HMAC_KEY fehlt: neue Audit-Bloecke duerfen "
                "nicht mit nacktem SHA-256 geschrieben werden (HMAC-Pflicht, kein Abschalter)."
            )

        with self._lock:
            conn = self._get_conn()
            try:
                conn.execute("BEGIN IMMEDIATE")
                cur = conn.cursor()
                # Fremdzeilen-Schutz (Incident 2026-11-30, Block 2882): der Head
                # wird NUR aus einem gueltigen Kettenblock gelesen. Eine Zeile ohne
                # HMAC-Suffix (Datenmigration, Fremdimport, korrupte Seite) darf den
                # prev_hash des naechsten Blocks nicht vergiften — sonst bricht die
                # Kette beim naechsten Start fail-closed ab (Kettenbruch #2882).
                cur.execute(
                    "SELECT id, current_hash FROM audit_log "
                    "WHERE current_hash LIKE ? ORDER BY id DESC LIMIT 1",
                    (f"{HMAC_PREFIX}%",),
                )
                last_row = cur.fetchone()
                prev_hash = (
                    last_row["current_hash"]
                    if last_row and last_row["current_hash"]
                    else GENESIS_HASH
                )
                # E (Audit): Schreib- und Lesepfad muessen dieselbe Block-ID
                # verwenden. verify_integrity() uebergibt r["id"] an
                # _verify_hash(); ohne ID naehme _chain_hash() immer den
                # juengsten Key und eine Rotation mit EPOCH_FROM waere wirkungslos.
                next_id = int(cur.execute(
                    "SELECT COALESCE(MAX(id), 0) + 1 FROM audit_log"
                ).fetchone()[0])

                # company_id in den signierten String aufnehmen: sonst kann die
                # Mandantenzuordnung nachträglich geändert werden, ohne dass
                # verify_integrity() alarmiert.
                raw_str = f"{prev_hash}|{now_iso}|{category}|{action}|{agent_id}|{company_id_val}|{payload_str}"
                current_hash = _chain_hash(raw_str, next_id)

                col_map = {
                    "id": next_id,
                    "timestamp": now_iso,
                    "category": category,
                    "action": action,
                    "event_type": action,
                    "agent_id": agent_id,
                    "company_id": company_id_val,
                    "provider": provider_val,
                    "model": model_val,
                    "target_host": target_host_val,
                    "target_endpoint": target_ep_val,
                    "egress_zone": egress_zone_val,
                    "trace_id": trace_id_val,
                    "span_id": span_id_val,
                    "session_id": session_id_val,
                    "correlation_id": correlation_id_val,
                    "payload_json": payload_str,
                    "prev_hash": prev_hash,
                    "current_hash": current_hash,
                    "hash": current_hash,
                    "payload": payload_str,
                    "created_at": now_iso,
                }

                active_cols = [c for c in col_map if c in getattr(self, "cols", col_map.keys())]
                placeholders = ", ".join(["?"] * len(active_cols))
                col_names = ", ".join(active_cols)
                values = [col_map[c] for c in active_cols]

                cur.execute(f"INSERT INTO audit_log ({col_names}) VALUES ({placeholders})", values)
                conn.commit()
                event_id = cur.lastrowid
            except Exception:
                try:
                    conn.rollback()
                except Exception as exc:
                    logger.error("Audit-Log: Rollback fehlgeschlagen: %s", exc)
                raise
            finally:
                conn.close()

            # F1b/MED: Anker bei JEDEM Schreibabschluss (nicht nur im 300-s-Intervall),
            # sonst verletzt die Head-Gleichheit den Normalbetrieb. 07-01: Ankerfehler
            # eskalieren IMMER bei konfiguriertem Anker; Opt-out nur SOFT_FAIL=1.
            try:
                self._write_anchor()
            except Exception as anchor_exc:
                logger.error("[Audit] Anker nach Block %s fehlgeschlagen: %s", event_id, anchor_exc)
                if _anchor_failure_is_fatal():
                    raise RuntimeError("audit_anchor_write_failed") from anchor_exc
            # F1b/HIGH: echter Produzent fuer das Merkle-Event-Ledger. Die
            # Ledger-DB liegt in derselben Heimat wie diese Audit-DB und ist
            # damit bei tmp_path-Tests vollstaendig isoliert.
            try:
                from backend.runtime_hooks import resolve_hook

                resolve_hook("backend.event_ledger", "record_audit_event")(
                    db_path=os.path.join(
                        os.path.dirname(os.path.abspath(self.db_path)), "event_ledger.db"
                    ),
                    event_type=f"audit.{category}",
                    actor=agent_id or "system",
                    payload={
                        "audit_event_id": event_id,
                        "action": action,
                        "category": category,
                    },
                )
            except Exception as ledger_exc:
                logger.error(
                    "[Audit] Event-Ledger-Spiegel fuer Block %s fehlgeschlagen: %s",
                    event_id,
                    ledger_exc,
                )
                if _is_production():
                    raise RuntimeError("event_ledger_write_failed") from ledger_exc

            # F5e/D16: der signierte Audit-Block bekommt seinen eigenen Span
            # im selben Trace. Durch den Chokepoint (Sampling 1.0) bleibt der
            # Span auch bei always_off/...-00 erhalten und trägt den Hash als
            # kryptografische Verbindung zurück in die Audit-Kette.
            if trace_id_val:
                try:
                    from backend.otel_tracer import tracer as _audit_tracer

                    _audit_tracer.record_span(
                        trace_id=trace_id_val,
                        name=f"audit.{category}.{action}",
                        span_type="audit",
                        parent_span_id=span_id_val or None,
                        agent_id=agent_id or None,
                        status="OK",
                        attributes={
                            "audit.event_id": event_id,
                            "audit.category": str(category),
                            "audit.action": str(action),
                            "audit.hash": current_hash,
                            "archon.audit_chain": True,
                        },
                    )
                except Exception as span_exc:
                    logger.warning(
                        "[Audit] Audit-Span für Block %s nicht geschrieben: %s",
                        event_id, span_exc,
                    )

            result = {
                "event_id": event_id,
                "timestamp": now_iso,
                "category": category,
                "action": action,
                "agent_id": agent_id,
                "prev_hash": prev_hash,
                "current_hash": current_hash,
            }
            if category == "llm_dispatch":
                result.update({
                    "provider": provider_val,
                    "model": model_val,
                    "target_host": target_host_val,
                    "target_endpoint": target_ep_val,
                    "egress_zone": egress_zone_val,
                })
            return result

    def record_llm_dispatch(
        self,
        *,
        agent_id: str,
        provider: str,
        model: str,
        target_endpoint: str,
        action: str = "llm_call_dispatched",
        data_category: str = "general",
        http_status: int = 200,
        zero_egress_active: bool = False,
        extra: Optional[Dict[str, Any]] = None,
        prompt_version: str = "",
        canary_version: str = "",
        cost_usd: Optional[float] = None,
        prompt_tokens: Optional[int] = None,
        completion_tokens: Optional[int] = None,
        blocked_proof: bool = False,
        intended_url: str = "",
        trace_id: str = "",
        span_id: str = "",
        session_id: str = "",
        correlation_id: str = "",
    ) -> Dict[str, Any]:
        """
        Protokolliert einen einzelnen LLM-Dispatch (oder geblockten Versuch) revisionssicher
        in der SHA-256-Hashkette mit realem Ziel-Endpunkt, Provider, Modell und Ziel-Host.
        """
        # M3/HIGH: synthetische Endpunkte (egress-firewall://…) und Platzhalter-
        # versionen sind nur im expliziten Block-Proof mit dem echten Ziel
        # zulaessig. Ohne echtes Ziel fail-closed — kein signierter Scheinnachweis.
        requested_ep = str(target_endpoint or "").strip()
        real_url = str(intended_url or "").strip()
        if _is_synthetic_egress_endpoint(requested_ep):
            if not blocked_proof or _is_synthetic_egress_endpoint(real_url):
                raise RuntimeError(
                    "[Audit] Synthetischer Egress-Endpunkt ohne echten intendierten "
                    "Ziel-URL ist kein Nachweis (M3)."
                )
            requested_ep = real_url
        elif blocked_proof and real_url and not _is_synthetic_egress_endpoint(real_url):
            requested_ep = real_url
        clean_ep, target_host, egress_zone = sanitize_llm_endpoint(requested_ep)
        norm_provider = (str(provider or "").strip() or "unknown").lower()
        norm_model = str(model or "").strip() or "unknown"

        # d05 F-04: Prompt-/Canary-Version sind Pflichtfelder des signierten
        # Beweises. Der Dispatcher liefert sie teils unter `version_num`
        # statt `version` (D11-Key-Mismatch) — hier im Audit-Pfad normalisieren.
        info = {}
        if isinstance(extra, dict) and isinstance(extra.get("effective_prompt_info"), dict):
            info = extra["effective_prompt_info"]
        pv_raw = str(prompt_version or "").strip()
        cv_raw = str(canary_version or "").strip()
        if not pv_raw:
            pv_raw = str(info.get("version") or info.get("version_num") or "").strip()
        if not cv_raw:
            cv_raw = str(info.get("canary") or info.get("canary_version") or "").strip()
        # Zentraler Fallback: viele Aufrufer (v. a. geblockte Dispatches) haben
        # keinen Prompt-Kontext im extra-Dict — dann die aktive Registry-Version
        # nachschlagen, statt still "unknown" zu signieren.
        if not pv_raw or not cv_raw:
            try:
                from backend.runtime_hooks import resolve_hook
                for v in resolve_hook("backend.prompt_registry", "prompt_registry").list_versions(str(agent_id or "default")):
                    if v.get("is_active"):
                        if not pv_raw:
                            pv_raw = str(v.get("version") or v.get("version_num") or "").strip()
                        if not cv_raw:
                            # canary_percentage=0 ist der Regelfall (stable),
                            # darf aber nicht als leerer Wert enden (B4).
                            c_raw = v.get("canary")
                            if c_raw is None:
                                c_raw = v.get("canary_version")
                            if c_raw is None:
                                c_raw = v.get("canary_percentage")
                            cv_raw = "stable" if c_raw is None or str(c_raw).strip() in ("", "0") else str(c_raw).strip()
                        break
            except Exception:
                pass
        # R3/F3 05-01: KEINE erfundenen Werte mehr. Fehlt die aktive Registry-
        # Version, wird der Fehler ehrlich signiert: Platzhalter + explizites
        # prompt_provenance_verified=false + effective_prompt_info.error.
        if not pv_raw or not cv_raw:
            pv_raw = "no_active_prompt_version"
            cv_raw = "unverified"
            extra = dict(extra) if isinstance(extra, dict) else {}
            raw_info = extra.get("effective_prompt_info")
            doc_info: Dict[str, Any] = dict(raw_info) if isinstance(raw_info, dict) else {}
            doc_info.setdefault("error", "no_active_prompt_version")
            doc_info["verified"] = False
            extra["prompt_provenance_verified"] = False
            extra["effective_prompt_info"] = doc_info
        # Erfundene Hauptversionen (v1-static/stable) sind immer ein
        # Integritaetsvorfall — auch wenn ein Aufrufer sie selbst uebergibt.
        if _is_fabricated_prompt_version(pv_raw):
            raise RuntimeError(
                "[Audit] Erfundene Prompt-Version ist kein Nachweis (R3/F3 05-01)."
            )
        # M3/HIGH: ein geblockter Egress-Proof darf niemals "unverified" oder
        # "no_active_prompt_version" signieren. Die echte Registry-Version
        # (agent-spezifisch, sonst "default") wird nachgezogen; die fehlende
        # Provenienz bleibt im signierten extra sichtbar.
        if blocked_proof and (_is_placeholder_version(pv_raw) or _is_placeholder_version(cv_raw)):
            try:
                from backend.runtime_hooks import resolve_hook
                prompt_registry = resolve_hook("backend.prompt_registry", "prompt_registry")
                if isinstance(extra, dict):
                    extra = dict(extra)
                for scope in (str(agent_id or "default"), "default"):
                    for v in prompt_registry.list_versions(scope):
                        if not v.get("is_active"):
                            continue
                        if _is_placeholder_version(pv_raw):
                            cand = str(v.get("version") or v.get("version_num") or "").strip()
                            if cand and not _is_placeholder_version(cand):
                                pv_raw = cand
                        if _is_placeholder_version(cv_raw):
                            c_raw = v.get("canary")
                            if c_raw is None:
                                c_raw = v.get("canary_version")
                            if c_raw is None:
                                c_raw = v.get("canary_percentage")
                            cand = "stable" if c_raw is None or str(c_raw).strip() in ("", "0") else str(c_raw).strip()
                            if cand and not _is_placeholder_version(cand):
                                cv_raw = cand
                        break
                    if not _is_placeholder_version(pv_raw) and not _is_placeholder_version(cv_raw):
                        break
            except Exception as exc:
                logger.warning("[Audit] Registry-Fallback fuer Block-Proof nicht lesbar: %s", exc)
            if _is_placeholder_version(pv_raw) or _is_placeholder_version(cv_raw):
                raise RuntimeError(
                    "[Audit] Unverifizierte Prompt-/Canary-Version ist kein Egress-Nachweis (M3)."
                )
            if isinstance(extra, dict):
                extra["prompt_provenance_verified"] = False
                extra["prompt_provenance_source"] = "registry_default_fallback"
        pv = pv_raw
        cv = cv_raw
        if _is_placeholder_version(pv) or _is_placeholder_version(cv):
            # R3/F3 05-01: ein signierter, ehrlich dokumentierter Grund ist
            # zulaessig; jeder unkommentierte Platzhalter bleibt fail-closed.
            documented_missing = _has_documented_missing_prompt_version(extra)
            if not documented_missing:
                logger.error(
                    "[Audit] LLM-Dispatch-Proof ohne vollstaendige Prompt-/Canary-Version "
                    "(agent=%s, action=%s) — 'unknown' gesetzt; Aufrufer pruefen.",
                    agent_id, action,
                )
            # D05/H: fail-closed unabhaengig von ENVIRONMENT. Default
            # ARCHON_AUDIT_STRICT=1; die ausgelieferte Dev-Konfiguration darf
            # ebensowenig einen Platzhalter als GoBD-Nachweis signieren.
            if _is_audit_strict() and not documented_missing:
                raise RuntimeError(
                    "[Audit] LLM-Dispatch-Proof ohne echte Prompt-/Canary-Version "
                    f"(agent={agent_id}, action={action}) — 'unknown' ist kein Nachweis."
                )

        payload: Dict[str, Any] = {
            "provider": norm_provider,
            "model": norm_model,
            "target_endpoint": clean_ep,
            "target_host": target_host,
            "egress_zone": egress_zone,
            "data_category": str(data_category or "general"),
            "http_status": int(http_status),
            "zero_egress_active": bool(zero_egress_active),
            "prompt_version": pv,
            "canary_version": cv,
        }
        if blocked_proof:
            # M3: der Nachweis kennzeichnet sich selbst als Block-Proof und
            # nennt das echte Ziel (niemals den synthetischen Marker).
            payload["blocked_proof"] = True
            payload["intended_url"] = clean_ep
        # H (Audit): Kosten und Token-Verbrauch sind revisionsrelevant und
        # gehoeren in den signierten Payload, sofern der Aufrufer sie liefert.
        # Optionale Parameter -> bestehende Aufrufer bleiben kompatibel.
        if cost_usd is not None:
            payload["cost_usd"] = float(cost_usd)
        if prompt_tokens is not None:
            payload["prompt_tokens"] = int(prompt_tokens)
        if completion_tokens is not None:
            payload["completion_tokens"] = int(completion_tokens)
        if extra and isinstance(extra, dict):
            for k, v in extra.items():
                if k not in payload:
                    payload[k] = v

        return self.record_event(
            category="llm_dispatch",
            action=action,
            agent_id=str(agent_id or "system"),
            payload=payload,
            trace_id=trace_id,
            span_id=span_id,
            session_id=session_id,
            correlation_id=correlation_id,
        )

    def verify_integrity(self) -> Dict[str, Any]:
        """
        Vollständige GoBD / ISO 27001 Revisionsprüfung:
        Prüft jedes Kettenglied von Block 1 bis N auf mathematische Unversehrtheit
        inklusive lückenloser Validierung aller `llm_dispatch`-Nachweisfelder
        (`provider`, `model`, `target_host`, `target_endpoint`, `egress_zone`).
        """
        conn = self._get_conn()
        with _read_snapshot(self._lock, conn):  # type: ignore[arg-type]
            try:
                cur = conn.cursor()
                select_cols = [
                    "id", "timestamp", "category", "action", "agent_id",
                    "company_id", "payload_json", "prev_hash", "current_hash",
                ]
                if "company_id" not in getattr(self, "cols", set()):
                    select_cols.remove("company_id")
                has_event_type_col = "event_type" in getattr(self, "cols", set())
                if has_event_type_col:
                    select_cols.append("event_type")
                has_dispatch_cols = all(
                    c in getattr(self, "cols", set())
                    for c in ("provider", "model", "target_host", "target_endpoint", "egress_zone")
                )
                if has_dispatch_cols:
                    select_cols.extend(["provider", "model", "target_host", "target_endpoint", "egress_zone"])
                has_correlation_cols = all(
                    c in getattr(self, "cols", set())
                    for c in ("trace_id", "span_id", "session_id", "correlation_id")
                )
                if has_correlation_cols:
                    select_cols.extend(["trace_id", "span_id", "session_id", "correlation_id"])

                # F-08: Append-only Trigger-Existenz pruefen.
                existing_triggers = {
                    str(tr[0])
                    for tr in cur.execute(
                        "SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name='audit_log'"
                    ).fetchall()
                }
                triggers_intact = {"audit_log_no_update", "audit_log_no_delete"}.issubset(existing_triggers)

                cur.execute(f"SELECT {', '.join(select_cols)} FROM audit_log ORDER BY id ASC")
                rows = cur.fetchall()

                key_active = bool(_hmac_epochs())
                hmac_blocks = sum(
                    1 for r in rows if str(r["current_hash"] or "").startswith(HMAC_PREFIX)
                )
                try:
                    legacy_max = int(
                        os.environ.get("ARCHON_AUDIT_LEGACY_MAX_BLOCK", "0") or 0
                    )
                except ValueError:
                    legacy_max = 0
                # D05/H: Platzhalter-Versionen sind unabhängig von ENVIRONMENT
                # kein Nachweis (ARCHON_AUDIT_STRICT defaultet auf 1).
                unverified_version_blocks: List[int] = []

                # Audit 23.11.2026 (K-1): mit aktivem HMAC-Key duerfen keine
                # ungesalzten SHA-256-Bloecke ausserhalb des explizit markierten
                # Legacy-Bereichs liegen. Sonst kann ein Angreifer mit
                # DB-Schreibzugriff die PRAEFIXE entfernen, die Kette mit nacktem
                # SHA-256 neu signieren und erhaelt trotzdem valid=True — der
                # HMAC-Schutz waere wirkungslos (Schein-Kryptografie).
                if key_active:
                    plain_ids = [
                        int(r["id"]) for r in rows
                        if not str(r["current_hash"] or "").startswith(HMAC_PREFIX)
                        and int(r["id"]) > legacy_max
                    ]
                    if plain_ids:
                        return {
                            "valid": False,
                            "hmac_active": True,
                            "hmac_blocks": hmac_blocks,
                            "plain_sha_blocks": len(rows) - hmac_blocks,
                            "corrupted_id": plain_ids[0],
                            "reason": (
                                "HMAC-Key ist aktiv, aber Block(e) ohne HMAC-Signatur "
                                "vorhanden — moeglicher Downgrade auf nacktes SHA-256."
                            ),
                        }

                # P1: Ein HMAC-Log ohne Key ist NICHT verifizierbar. Frueher
                # fiel _chain_hash() still auf nacktes SHA-256 zurueck und
                # verify_integrity() meldete trotzdem valid=True.
                if hmac_blocks and not key_active:
                    return {
                        "valid": False,
                        "hmac_active": False,
                        "hmac_blocks": hmac_blocks,
                        "reason": (
                            "HMAC-signierte Audit-Bloecke vorhanden, aber ARCHON_AUDIT_HMAC_KEY "
                            "fehlt — Kette nicht verifizierbar (fail-closed)."
                        ),
                    }

                # F1b/B2: die fruehere Leer-Rueckkehr (valid=True) lag VOR allen
                # Anker-, Trigger- und Produktions-Gates. Eine verschwundene
                # Kette wurde damit als gruen quittiert. Die Bewertung leerer
                # Ketten steht jetzt unten bei den Gates (~1380-1420).
                expected_prev = GENESIS_HASH
                llm_dispatch_count = 0
                chain_hashes: List[str] = []  # G: alle Head-Hashes fuer Anker-Pruefung

                for r in rows:
                    # 1. Kettenglied-Prüfung
                    if r["prev_hash"] != expected_prev:
                        return {
                            "valid": False,
                            "hmac_active": key_active,
                            "hmac_blocks": hmac_blocks,
                            "corrupted_id": r["id"],
                            "reason": f"Kettenbruch bei Block #{r['id']}: Vorheriger Hash stimmt nicht mit vorherigem Block überein.",
                            "expected_prev": expected_prev,
                            "actual_prev": r["prev_hash"],
                        }

                    # 2. Inhalts-Signatur Prüfung (HMAC-SHA256 bzw. Legacy-SHA256)
                    raw_new = (
                        f"{r['prev_hash']}|{r['timestamp']}|{r['category']}|{r['action']}|"
                        f"{r['agent_id']}|{r['company_id'] if 'company_id' in r.keys() else ''}|{r['payload_json']}"
                    )
                    raw_legacy = (
                        f"{r['prev_hash']}|{r['timestamp']}|{r['category']}|{r['action']}|"
                        f"{r['agent_id']}|{r['payload_json']}"
                    )
                    stored_hash = str(r["current_hash"] or "")
                    ok = _verify_hash(raw_new, stored_hash, r["id"])
                    if not ok and not stored_hash.startswith(HMAC_PREFIX):
                        # P1: Der Legacy-Pfad (ohne company_id im signierten
                        # String) erlaubte das Aendern der Mandantenzuordnung
                        # ohne Alarm. Er ist jetzt auf explizit markierte
                        # Alt-Bloecke begrenzt; Default 0 = nie. legacy_max
                        # wird einmalig am Anfang dieser Pruefung bestimmt.
                        if int(r["id"]) <= legacy_max:
                            ok = _verify_hash(raw_legacy, stored_hash, r["id"])

                    if not ok:
                        return {
                            "valid": False,
                            "hmac_active": key_active,
                            "hmac_blocks": hmac_blocks,
                            "corrupted_id": r["id"],
                            "reason": f"Manipulationsalarm bei Block #{r['id']}: Inhalt oder Zeitstempel weicht vom signierten Hash ab.",
                            "expected_hash": _chain_hash(raw_new, r["id"], allow_legacy=True),
                            "actual_hash": stored_hash,
                        }

                    # F-23: event_type-Spalte gegen signierte action pruefen
                    if has_event_type_col:
                        ev_type_val = str(r["event_type"] or "").strip()
                        if ev_type_val and ev_type_val != str(r["action"] or "").strip():
                            return {
                                "valid": False,
                                "hmac_active": key_active,
                                "hmac_blocks": hmac_blocks,
                                "corrupted_id": r["id"],
                                "reason": f"Spaltenmanipulation bei Block #{r['id']}: event_type ('{ev_type_val}') weicht von action ('{r['action']}') ab.",
                            }

                    # 3. Nachweis- & Spaltenkonsistenz-Prüfung
                    parsed_payload: Optional[Dict[str, Any]] = None
                    if r["category"] == "llm_dispatch":
                        llm_dispatch_count += 1
                        try:
                            parsed_payload = json.loads(r["payload_json"])
                        except Exception:
                            return {
                                "valid": False,
                                "corrupted_id": r["id"],
                                "reason": f"Ungültiges Payload-JSON in LLM-Dispatch Block #{r['id']}.",
                            }
                        # F-028: egress_zone ist Pflichtfeld des Beweises
                        # (S-5.2) und darf nicht leer bleiben.
                        for req_key in ("provider", "model", "target_host", "target_endpoint", "egress_zone"):
                            if not str(parsed_payload.get(req_key, "")).strip():
                                return {
                                    "valid": False,
                                    "corrupted_id": r["id"],
                                    "reason": f"Unvollständiger LLM-Dispatch-Nachweis bei Block #{r['id']}: Feld '{req_key}' fehlt.",
                                }
                        # d05 F-04: Prompt-/Canary-Version sind Pflichtfelder.
                        # Alt-Bloecke bis legacy_max bleiben verifizierbar (default 0 =
                        # alle neuen Bloecke streng). Ein vor der Prompt-Wahl
                        # gestoppter Dispatch trägt stattdessen einen signierten Grund
                        # (prompt_provenance_verified=false +
                        # effective_prompt_info.error=no_active_prompt_version) — ein
                        # echter Nachweis, kein Platzhalter-Betrug. R3/F3 05-01:
                        # erfundene Werte sind IMMER invalid, auch in Legacy-Bloecken.
                        dispatch_payload = (
                            parsed_payload if isinstance(parsed_payload, dict) else {}
                        )
                        if _is_fabricated_prompt_version(
                            dispatch_payload.get("prompt_version")
                        ):
                            return {
                                "valid": False,
                                "hmac_active": key_active,
                                "hmac_blocks": hmac_blocks,
                                "corrupted_id": r["id"],
                                "reason": (
                                    f"Erfundene Prompt-Version (prompt_version) bei Block #{r['id']} "
                                    "(R3/F3 05-01) ist kein Nachweis."
                                ),
                            }
                        documented_missing = _has_documented_missing_prompt_version(
                            dispatch_payload
                        )
                        for req_key in ("prompt_version", "canary_version"):
                            req_value = str(dispatch_payload.get(req_key, "") or "").strip()
                            placeholder = _is_placeholder_version(req_value)
                            if int(r["id"]) > legacy_max and (not req_value or placeholder):
                                if documented_missing and placeholder:
                                    continue
                                if placeholder:
                                    unverified_version_blocks.append(int(r["id"]))
                                # D05/H: Platzhalter sind IMMER ungueltig — nicht nur
                                # in Produktion. `unverified_version_blocks` darf
                                # niemals mit valid=True einhergehen.
                                if not req_value or placeholder:
                                    return {
                                        "valid": False,
                                        "hmac_active": key_active,
                                        "hmac_blocks": hmac_blocks,
                                        "corrupted_id": r["id"],
                                        "reason": (
                                            f"Unvollständiger LLM-Dispatch-Nachweis bei Block #{r['id']}: "
                                            f"Pflichtfeld '{req_key}' "
                                            f"{f'enthält nur einen Platzhalter ({req_value})' if placeholder else 'fehlt'}."
                                        ),
                                    }
                        # F-028: zusaetzlich auf eine der drei definierten
                        # Zonen validieren — beliebiger/manipulierter Wert
                        # (z. B. "" oder "GARBAGE") ist kein gueltiger Nachweis.
                        zone_val = str(parsed_payload.get("egress_zone", "") or "").strip()
                        if zone_val not in {"LOCAL_ON_PREM", "INTERNAL_GATEWAY", "EXTERNAL_CLOUD"}:
                            return {
                                "valid": False,
                                "corrupted_id": r["id"],
                                "reason": (
                                    f"Ungueltige egress_zone bei LLM-Dispatch Block #{r['id']}: "
                                    f"'{zone_val}'."
                                ),
                            }
                    elif has_dispatch_cols:
                        # D05/M: record_event() befüllt die Dispatch-Spalten
                        # kategorienunabhängig aus dem Payload. Auch z. B.
                        # rbac-/webhook-/api_keys-/chain_anchor-Blöcke müssen
                        # daher gegen ihr signiertes Payload geprüft werden.
                        try:
                            parsed_payload = json.loads(r["payload_json"])
                        except Exception:
                            parsed_payload = None

                    # D05/M: Spalten-/Payload-Konsistenz für JEDEN Block mit
                    # mindestens einer befüllten Dispatch-Spalte (nicht nur
                    # category == "llm_dispatch").
                    if has_dispatch_cols and isinstance(parsed_payload, dict):
                        dispatch_keys = (
                            "provider", "model", "target_host", "target_endpoint", "egress_zone",
                        )
                        col_values = {k: str(r[k] or "") for k in dispatch_keys}
                        if any(col_values.values()):
                            for col_key in dispatch_keys:
                                col_val = col_values[col_key]
                                pay_val = str(parsed_payload.get(col_key, "") or "")
                                if col_val != pay_val:
                                    return {
                                        "valid": False,
                                        "hmac_active": key_active,
                                        "hmac_blocks": hmac_blocks,
                                        "corrupted_id": r["id"],
                                        "reason": f"Spaltenmanipulation bei Block #{r['id']}: Indexspalte '{col_key}' ('{col_val}') weicht vom signierten Hash-Payload ('{pay_val}') ab.",
                                    }

                    # D05/MED: trace_id/session_id/correlation_id sind denormalisierte
                    # OTel-Korrelationsspalten. Sie werden signiert, aber bisher
                    # nie gegen den Payload geprüft — ein Angreifer konnte die
                    # Trace-Zuordnung ändern, ohne dass valid=False wird.
                    if has_correlation_cols:
                        if parsed_payload is None:
                            try:
                                parsed_payload = json.loads(r["payload_json"])
                            except Exception:
                                parsed_payload = None
                        if isinstance(parsed_payload, dict):
                            for col_key in ("trace_id", "span_id", "session_id", "correlation_id"):
                                col_val = str(r[col_key] or "")
                                pay_val = str(parsed_payload.get(col_key, "") or "")
                                if col_val != pay_val:
                                    return {
                                        "valid": False,
                                        "hmac_active": key_active,
                                        "hmac_blocks": hmac_blocks,
                                        "corrupted_id": r["id"],
                                        "reason": f"Spaltenmanipulation bei Block #{r['id']}: Korrelationsspalte '{col_key}' ('{col_val}') weicht vom signierten Payload ('{pay_val}') ab.",
                                    }

                    chain_hashes.append(str(r["current_hash"] or ""))
                    expected_prev = r["current_hash"]

                # F-02: Signierter externer Anker + Tail-Loeschungs- & Rollback-Pruefung.
                # Format v3 (5 Spalten): ts \t block_id \t current_hash \t hmac_sig \t epoch_from
                # Format v2 (4 Spalten): ts \t block_id \t current_hash \t hmac_sig
                # Format v1 (Legacy, 2 Spalten): ts \t current_hash
                anchor_path = os.environ.get("ARCHON_AUDIT_ANCHOR_PATH", "").strip()
                anchor_ok: Optional[bool] = None
                # F1b/MED: auch ohne Ankerdatei definierte Vergleichswerte —
                # sonst greift die Head-Pruefung auf ungebundene Namen zu.
                prev_anchor_id = -1
                prev_legacy_idx = -1
                id_to_hash = {int(r["id"]): str(r["current_hash"] or "") for r in rows}
                max_id = int(rows[-1]["id"]) if rows else 0
                known_anchor_keys = _anchor_known_keys()
                # R3/F3 05-03: WAL-Snapshot und Ankerdatei stammen aus verschiedenen
                # Zeitpunkten. Unter _ANCHOR_WRITE_LOCK (wie _write_anchor) lesen wir
                # den frischen Head: ein Anker oberhalb des Snapshots ist legitim,
                # wenn die Live-DB denselben Hash traegt (kein Fehlalarm bei Append).
                effective_max_id = max_id
                anchor_id_to_hash = dict(id_to_hash)
                live_head_hash = str(rows[-1]["current_hash"] or "") if rows else ""
                last_anchor_hash = ""
                if anchor_path and os.path.isfile(anchor_path):
                    lines: list[str] = []
                    with _ANCHOR_WRITE_LOCK:
                        try:
                            live_conn = self._get_conn()
                            try:
                                live_head = live_conn.execute(
                                    "SELECT id, current_hash FROM audit_log "
                                    "ORDER BY id DESC LIMIT 1"
                                ).fetchone()
                                if live_head:
                                    effective_max_id = int(live_head["id"])
                                    live_head_hash = str(live_head["current_hash"] or "")
                                    if effective_max_id > max_id:
                                        for extra_row in live_conn.execute(
                                            "SELECT id, current_hash FROM audit_log "
                                            "WHERE id > ? ORDER BY id ASC",
                                            (max_id,),
                                        ).fetchall():
                                            anchor_id_to_hash[int(extra_row["id"])] = str(
                                                extra_row["current_hash"] or ""
                                            )
                            finally:
                                live_conn.close()
                            with open(anchor_path, "r", encoding="utf-8") as fh:
                                lines = [ln for ln in fh.read().splitlines() if ln.strip()]
                            if lines:
                                anchor_ok = True
                                prev_anchor_id = -1
                                prev_legacy_idx = -1
                                for ln in lines:
                                    parts = ln.split("\t")
                                    if len(parts) >= 4:
                                        ts_val, bid_str, a_hash, a_sig = parts[0], parts[1], parts[2].strip(), parts[3].strip()
                                        try:
                                            bid = int(bid_str)
                                        except ValueError:
                                            anchor_ok = False
                                            break
                                        # H-05-1: v3 trägt den Epochen-Marker als 5.
                                        # Spalte — der historische Key wird
                                        # verwendet, damit Rotation alte Anker
                                        # nicht ungültig macht. v2 akzeptiert jeden
                                        # bekannten Anker-/Audit-Epochen-Key.
                                        if len(parts) >= 5:
                                            try:
                                                epoch_from = int(parts[4].strip())
                                            except ValueError:
                                                anchor_ok = False
                                                break
                                            epoch_key = _anchor_key_for_epoch(epoch_from)
                                            # Marker evtl. durch Konfigaenderung
                                            # verschoben -> alle bekannten Keys,
                                            # nie ein unbekannter Key.
                                            candidate_keys = (
                                                [epoch_key] if epoch_key else known_anchor_keys
                                            )
                                        else:
                                            candidate_keys = known_anchor_keys
                                        if candidate_keys:
                                            msg = f"{ts_val}|{bid}|{a_hash}".encode("utf-8")
                                            signature_ok = bool(a_sig) and any(
                                                hmac.compare_digest(
                                                    hmac.new(k, msg, hashlib.sha256).hexdigest(), a_sig
                                                )
                                                for k in candidate_keys
                                            )
                                            if not signature_ok:
                                                anchor_ok = False
                                                break
                                        elif not _allow_insecure_audit_dev():
                                            # Ohne bekannten Key ist eine signierte
                                            # Ankerzeile nicht pruefbar.
                                            anchor_ok = False
                                            break
                                        # Monotonie (kein Rollback-Anhang) & Tail-Loeschung (bid > max_id)
                                        if bid <= prev_anchor_id or bid > effective_max_id:
                                            anchor_ok = False
                                            break
                                        if anchor_id_to_hash.get(bid) != a_hash:
                                            anchor_ok = False
                                            break
                                        prev_anchor_id = bid
                                        last_anchor_hash = a_hash
                                    else:
                                        # D05/H: Legacy-2-Spalten-Anker (unsigniert)
                                        # sind bei aktivem HMAC-Key nie ein Nachweis.
                                        if key_active and not _allow_insecure_audit_dev():
                                            anchor_ok = False
                                            break
                                        a_hash = parts[-1].strip()
                                        if a_hash not in chain_hashes:
                                            anchor_ok = False
                                            break
                                        idx = chain_hashes.index(a_hash)
                                        if idx < prev_legacy_idx:
                                            anchor_ok = False
                                            break
                                        prev_legacy_idx = idx
                                        last_anchor_hash = a_hash
                        except Exception as exc:
                            logger.error("Audit-Log: Anker nicht lesbar: %s", exc)
                            anchor_ok = False
                        if not lines:
                            # BUG-07-01: eine konfigurierte, aber LEERE Ankerdatei
                            # ist kein Nachweis — anchor_ok darf nicht None
                            # bleiben und damit als "nicht schlecht" gelten.
                            anchor_ok = False
                # F1b/MED: der letzte Anker muss dem Ketten-Head entsprechen.
                # Vorher genuegte bid <= max_id; ein Anker auf Block N-1 bei
                # vorhandenem Block N liess Tail-Loeschung unentdeckt.
                anchor_head_mismatch = False
                if anchor_ok is True and rows:
                    if prev_anchor_id >= 0:
                        # Ein Append zwischen Snapshot und Ankerlesen darf den
                        # Head weitergezogen haben: der Anker auf dem alten
                        # Snapshot-Head ist dann genauso gueltig wie der neue
                        # Live-Head (beide wurden oben gegen die DB geprueft).
                        if prev_anchor_id != effective_max_id and not (
                            effective_max_id > max_id and prev_anchor_id == max_id
                        ):
                            anchor_head_mismatch = True
                    elif prev_legacy_idx >= 0:
                        if effective_max_id > max_id:
                            if last_anchor_hash != live_head_hash:
                                anchor_head_mismatch = True
                        elif prev_legacy_idx != len(chain_hashes) - 1:
                            anchor_head_mismatch = True
                if anchor_head_mismatch:
                    anchor_ok = False
                if anchor_ok is False:
                    return {
                        "valid": False,
                        "triggers_intact": triggers_intact,
                        "corrupted_id": "audit_anchor",
                        "reason": (
                            "Externer Audit-Anker ungueltig oder weicht vom Ketten-Head ab "
                            "(Tail-Loeschung, Rollback oder Signaturbruch)."
                        ),
                    }
                # F1b/B2: Struktur- und Leer-Gates VOR dem frueheren Early-Return.
                if not triggers_intact and not _allow_insecure_audit_dev():
                    return {
                        "valid": False,
                        "triggers_intact": False,
                        "corrupted_id": "audit_triggers",
                        "reason": "Append-only SQLite-Trigger auf audit_log fehlen (moegliche Manipulation).",
                    }
                if not rows:
                    empty_result: Dict[str, Any] = {
                        "valid": False,
                        "triggers_intact": triggers_intact,
                        "anchor_verified": anchor_ok,
                        "hmac_active": key_active,
                        "total_records": 0,
                        "llm_dispatch_records": 0,
                        "corrupted_id": "audit_log_empty",
                        "reason": "empty_audit_log_without_anchor",
                        "message": "Leere Audit-Kette ist nicht verifizierbar (Fail-Closed).",
                    }
                    if (
                        _is_production()
                        or bool(anchor_path)
                        or os.path.abspath(self.db_path) == os.path.abspath(DB_PATH)
                    ):
                        return empty_result
                    # Isolierte Dev-/Test-DB ohne Ankerziel: bewusst weiterhin
                    # als leere, aber unverankerte Kette ausgewiesen.
                    empty_result.update(
                        {
                            "valid": True,
                            "reason": "",
                            "message": "Audit-Log ist leer. Keine Transaktionen vorhanden.",
                        }
                    )
                    return empty_result
                # H-05-2: externer Anker ist Produktions-Default. Ohne Ziel
                # fail-closed statt inaktiv — kein stilles "valid=True".
                if _is_production() and not anchor_path and not _allow_insecure_audit_dev():
                    return {
                        "valid": False,
                        "triggers_intact": triggers_intact,
                        "corrupted_id": "audit_anchor",
                        "reason": "Kein externer Audit-Anker konfiguriert — Produktion fail-closed.",
                    }
                # F1b/B2: Trigger-Gate steht VOR der Leer-Pruefung (siehe oben).
                # D05/H: Auf der produktiven Zentral-DB ist ein fehlender externer
                # Anker KEIN Erfolg; tmp_path-Test-DBs weisen nur eine vorhandene/
                # gebrochene Anker-Datei ab. BUG-07-01: auch sekundaere GoBD-Ketten
                # duerfen in Produktion nicht ohne verifizierbaren Anker gelten.
                if (
                    anchor_ok is not True
                    and not _allow_insecure_audit_dev()
                    and (
                        os.path.abspath(self.db_path) == os.path.abspath(DB_PATH)
                        # BUG-07-01: auch sekundaere GoBD-Ketten duerfen in
                        # Produktion nicht ohne verifizierbaren Anker als
                        # gueltig gelten (z. B. compliance_inventory.py:518).
                        or (_is_production() and bool(anchor_path))
                    )
                ):
                    return {
                        "valid": False,
                        "triggers_intact": triggers_intact,
                        "corrupted_id": "audit_anchor",
                        "reason": "Kein verifizierbarer externer Audit-Anker — Revisionssicherheit nicht nachweisbar.",
                    }

                return {
                    "valid": True,
                    "triggers_intact": triggers_intact,
                    "anchor_verified": anchor_ok,
                    "hmac_active": key_active,
                    "hmac_blocks": hmac_blocks,
                    "total_records": len(rows),
                    "llm_dispatch_records": llm_dispatch_count,
                    # D05/M: auch ausserhalb Produktion sichtbar machen, wie viele
                    # Dispatch-Proofs nur Platzhalter-Versionen tragen.
                    "unverified_version_blocks": sorted(set(unverified_version_blocks)),
                    "genesis_hash": GENESIS_HASH,
                    "latest_hash": expected_prev,
                    "message": f"Kryptografische GoBD/ISO Audit-Kette vollständig intakt ({len(rows)} Blöcke verifiziert, davon {llm_dispatch_count} LLM-Dispatches).",
                }
            finally:
                conn.close()

    def list_events(
        self,
        category: Optional[str] = None,
        search: Optional[str] = None,
        limit: int = 100,
        offset: int = 0,
        provider: Optional[str] = None,
        target_host: Optional[str] = None,
        company_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Liefert gefilterte Audit-Events mit Paginierung für UI und Dashboards."""
        conn = self._get_conn()
        try:
            cur = conn.cursor()
            query = "SELECT * FROM audit_log WHERE 1=1"
            params: List[Any] = []

            if company_id and str(company_id).strip():
                try:
                    from backend.runtime_hooks import resolve_hook
                    cid = resolve_hook("backend.tenant_context", "sanitize_tenant_id")(str(company_id).strip())
                except Exception:
                    cid = str(company_id).strip()
                query += " AND company_id = ?"
                params.append(cid)

            if category and category.lower() not in ("all", "alle"):
                query += " AND category = ?"
                params.append(category)

            if provider and provider.strip():
                query += " AND provider = ?"
                params.append(provider.strip().lower())

            if target_host and target_host.strip():
                query += " AND target_host LIKE ?"
                params.append(f"%{target_host.strip().lower()}%")

            if search:
                query += " AND (action LIKE ? OR agent_id LIKE ? OR payload_json LIKE ? OR target_host LIKE ? OR model LIKE ?)"
                term = f"%{search}%"
                params.extend([term, term, term, term, term])

            count_query = query.replace("SELECT *", "SELECT COUNT(*)")
            cur.execute(count_query, params)
            total = cur.fetchone()[0]

            query += " ORDER BY id DESC LIMIT ? OFFSET ?"
            params.extend([limit, offset])

            cur.execute(query, params)
            res = []
            for r in cur.fetchall():
                d = dict(r)
                d["hash"] = d.get("current_hash")
                d["event_type"] = d.get("action")
                d["payload"] = d.get("payload_json", "{}")
                try:
                    parsed = json.loads(d.get("payload_json", "{}"))
                except Exception:
                    parsed = {}
                d["payload_parsed"] = parsed
                # Rückwärtskompatible Anreicherung aus Payload falls Spalte leer
                for f_key in ("provider", "model", "target_host", "target_endpoint", "egress_zone"):
                    if not d.get(f_key) and isinstance(parsed, dict) and parsed.get(f_key):
                        d[f_key] = parsed.get(f_key)
                res.append(d)

            return {
                "total": total,
                "limit": limit,
                "offset": offset,
                "entries": res,
            }
        finally:
            conn.close()

    def list_llm_dispatches(
        self,
        limit: int = 50,
        offset: int = 0,
        provider: Optional[str] = None,
        target_host: Optional[str] = None,
        company_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """Liefert die chronologisch neuesten kryptografisch verketteten LLM-Dispatch-Nachweise."""
        res = self.list_events(
            category="llm_dispatch",
            limit=limit,
            offset=offset,
            provider=provider,
            target_host=target_host,
            company_id=company_id,
        )
        out: List[Dict[str, Any]] = []
        for entry in res.get("entries", []):
            p = entry.get("payload_parsed") or {}
            out.append({
                "id": entry.get("id"),
                "timestamp": entry.get("timestamp"),
                "action": entry.get("action"),
                "agent_id": entry.get("agent_id"),
                "provider": entry.get("provider") or p.get("provider", ""),
                "model": entry.get("model") or p.get("model", ""),
                "target_host": entry.get("target_host") or p.get("target_host", ""),
                "target_endpoint": entry.get("target_endpoint") or p.get("target_endpoint", ""),
                "egress_zone": entry.get("egress_zone") or p.get("egress_zone", ""),
                "data_category": p.get("data_category", "general"),
                "http_status": p.get("http_status", 0),
                "zero_egress_active": bool(p.get("zero_egress_active", False)),
                "prev_hash": entry.get("prev_hash"),
                "current_hash": entry.get("current_hash"),
            })
        return out

    def generate_compliance_export(
        self,
        format_type: str = "json",
        company_id: Optional[str] = None,
        limit: Optional[int] = None,
    ) -> Dict[str, Any]:
        """
        Generiert einen revisionssicheren Prüfbericht für GoBD / ISO 27001 Auditoren.
        Enthält alle Blöcke, die Merkle-/SHA-256-Prüfsumme, LLM-Dispatch-Nachweise und Validierungs-Signatur.
        """
        verification = self.verify_integrity()
        conn = self._get_conn()
        try:
            cur = conn.cursor()
            # Mandantenfilter (IDOR-Schutz): ein Admin sieht nur die Blöcke
            # seines aktiven Mandanten (Audit 23.11.2026).
            if company_id and str(company_id).strip() and "company_id" in getattr(self, "cols", set()):
                try:
                    from backend.runtime_hooks import resolve_hook
                    cid = resolve_hook("backend.tenant_context", "sanitize_tenant_id")(str(company_id).strip())
                except Exception:
                    cid = str(company_id).strip()
                sql = "SELECT * FROM audit_log WHERE company_id = ? ORDER BY id ASC"
                params: tuple = (cid,)
            else:
                sql = "SELECT * FROM audit_log ORDER BY id ASC"
                params = ()
            if limit and limit > 0:
                sql += " LIMIT ?"
                params = params + (int(limit),)
            cur.execute(sql, params)
            rows = [dict(r) for r in cur.fetchall()]
        finally:
            conn.close()

        # M3/MED: ein mandantenfilterter Export ist KEIN Nachweis der
        # Gesamtkette. Scope explizit ausweisen, fehlende Prev-Hashes als
        # Lücken listen und den Gesamt-Status nie auf den Teil-Export stempeln.
        filtered = bool(
            company_id and str(company_id).strip() and "company_id" in getattr(self, "cols", set())
        )
        included_ids = {int(r["id"]) for r in rows}
        missing_prev = sorted({
            str(r["prev_hash"] or "")
            for r in rows
            if str(r["prev_hash"] or "") and int(r["id"]) > 1 and int(r["id"]) - 1 not in included_ids
        })
        scope = "tenant_filtered" if filtered else "full_chain"
        meta = {
            "standard": "GoBD & ISO/IEC 27001 Revisionssicherheits-Nachweis",
            "system": "Archon OS - Zero-Trust Cryptographic Ledger",
            "exported_at": datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z"),
            "scope": scope,
            "company_id": str(company_id).strip() if filtered else "",
            "verification_status": (
                ("VALID_INTACT" if verification["valid"] else "COMPROMISED")
                if not filtered else "SCOPE_INCOMPLETE"
            ),
            "scope_note": (
                "Export enthaelt nur Bloecke des angegebenen Mandanten; die "
                "Prev-Hash-Verkettung ueber ausgelassene Bloecke ist nicht "
                "rekonstruierbar."
                if filtered else "Export enthaelt die vollstaendige Zentralkette."
            ),
            "missing_predecessor_hashes": missing_prev,
            "full_chain_verification": {
                "valid": bool(verification.get("valid")),
                "corrupted_id": verification.get("corrupted_id"),
            },
            "total_blocks": len(rows),
            "llm_dispatch_blocks": verification.get("llm_dispatch_records", 0),
            "genesis_hash": GENESIS_HASH,
            "latest_hash": verification.get("latest_hash", GENESIS_HASH),
        }

        if format_type.lower() == "csv":
            output = io.StringIO()
            writer = csv.writer(output, delimiter=";", quoting=csv.QUOTE_MINIMAL)
            writer.writerow([
                "#ID", "Zeitstempel", "Kategorie", "Aktion", "Agent/Initiator",
                "Provider", "Modell", "Ziel_Host", "Ziel_Endpunkt", "Egress_Zone",
                "Vorheriger_Hash", "Block_Hash", "Payload_JSON",
            ])
            for r in rows:
                try:
                    p = json.loads(r.get("payload_json") or "{}")
                except Exception:
                    p = {}
                writer.writerow([
                    r["id"],
                    r["timestamp"],
                    r["category"],
                    r["action"],
                    r["agent_id"],
                    r.get("provider") or p.get("provider", ""),
                    r.get("model") or p.get("model", ""),
                    r.get("target_host") or p.get("target_host", ""),
                    r.get("target_endpoint") or p.get("target_endpoint", ""),
                    r.get("egress_zone") or p.get("egress_zone", ""),
                    r["prev_hash"],
                    r["current_hash"],
                    r["payload_json"],
                ])
            return {
                "filename": f"archon_gobd_audit_export_{int(datetime.datetime.now().timestamp())}.csv",
                "content_type": "text/csv; charset=utf-8",
                "content": output.getvalue(),
                "metadata": meta,
            }
        else:
            export_doc = {
                "audit_meta": meta,
                "verification_proof": (
                    verification if not filtered else {
                        "scope": "tenant_filtered",
                        "valid": None,
                        "status": "SCOPE_INCOMPLETE",
                        "reason": meta["scope_note"],
                        "missing_predecessor_hashes": missing_prev,
                    }
                ),
                "full_chain_verification": verification,
                "blocks": rows,
            }
            return {
                "filename": f"archon_gobd_audit_export_{int(datetime.datetime.now().timestamp())}.json",
                "content_type": "application/json; charset=utf-8",
                "content": json.dumps(export_doc, indent=2, ensure_ascii=False),
                "metadata": meta,
            }


from backend.audit_anchors import (
    CHAIN_ANCHOR_CATEGORY,
    SECONDARY_CHAIN_HEADS,
    SECONDARY_CHAIN_TRIGGERS,
    _allow_insecure_audit_dev,
    _anchor_failure_is_fatal,
    _is_audit_strict,
    _is_production,
    _secondary_chain_hashes,
    _secondary_db_path,
    anchor_secondary_chains,
    finalize_secondary_chain_verification,
    get_chain_anchor,
    get_chain_anchors,
    get_secondary_chain_head,
    record_chain_anchor,
)


# ---------------------------------------------------------------------------
# F024: einheitlicher Pflicht-Audit-Helper für sicherheitsrelevante Pfade.
# Schreibfehler werden nie verschluckt; der Aufrufer entscheidet über die
# fail-closed-Reaktion (typisch: ARCHON_AUDIT_STRICT=1 => HTTP 503 / deny).
# ---------------------------------------------------------------------------
def is_audit_strict() -> bool:
    """Öffentliche Lesart des Strict-Flags (Default AN)."""
    return _is_audit_strict()


def audit_actor_context(*, ip_address: str = "", user_agent: str = "") -> Dict[str, str]:
    """Hashes für IP/User-Agent — keine Klartext-PII in signierten Payloads."""
    salt = _hmac_key() or b"archon-audit-context"
    def _digest(value: str) -> str:
        text = str(value or "").strip()
        if not text:
            return ""
        return hmac.new(salt, text.encode("utf-8"), hashlib.sha256).hexdigest()[:32]
    return {
        "client_ip_hash": _digest(ip_address),
        "user_agent_hash": _digest(user_agent),
    }


def _require_audit_event(
    category: str,
    action: str,
    agent_id: str,
    payload: Dict[str, Any],
    **kwargs: Any,
) -> Dict[str, Any]:
    """Pflicht-Event: bei Schreibfehler immer RuntimeError('audit_write_failed')."""
    try:
        return chained_audit_log.record_event(
            category=category,
            action=action,
            agent_id=agent_id,
            payload=payload,
            **kwargs,
        )
    except Exception as exc:
        logger.error("[Audit] Pflicht-Event %s/%s fehlgeschlagen: %s", category, action, exc)
        raise RuntimeError("audit_write_failed") from exc


# Singleton Instanz
chained_audit_log = ChainedAuditLog()


# ---------------------------------------------------------------------------
# M112: Additive Bruecke fuer das Event-Ledger.
# Reine Weiterleitung an die bestehende HMAC-Kette — keine Aenderung an
# Signatur-, Epochen- oder Verify-Logik. Das Ledger nutzt dieselben ENV-Keys
# (ARCHON_AUDIT_HMAC_KEY / _EPOCHS) und damit dieselbe Key-Rotation wie die
# Zentralkette. Ohne Key bleibt das Schreiben fail-closed (_chain_hash raises).
# ---------------------------------------------------------------------------
def ledger_block_hash(raw_str: str, block_id: int) -> str:
    """Signiert einen Ledger-Block mit der SSOT-HMAC-Kette (M112)."""
    return _chain_hash(raw_str, block_id=block_id)


def ledger_verify_block_hash(raw_str: str, stored_hash: str, block_id: int) -> bool:
    """Verifiziert einen Ledger-Block mit der SSOT-HMAC-Kette (M112)."""
    return _verify_hash(raw_str, stored_hash, block_id=block_id)


def ledger_hmac_active() -> bool:
    """True, wenn mindestens ein HMAC-Key fuer die Ledger-Kette konfiguriert ist."""
    return bool(_hmac_epochs())

from backend.autonomy_settings import register_autonomy_hooks as _reg_autonomy  # noqa: E402

_reg_autonomy(audit_enforced=_dispatch_audit_enforced)
