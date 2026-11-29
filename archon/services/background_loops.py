"""Hintergrund-Loops, Task-Registry & Shutdown-Abbruch (M1 aus main.py).

Reine Extraktion nach dem S3-Muster (Call-Time-Dependency-Injection ueber
``register_background_loop_deps_provider``):
* Kein Rueckimport auf ``main``.
* Alle Listen/Locks (``_BACKGROUND_TASKS``, ``_FAILED_CANCELS``,
  ``_WATCHDOG_STOP_FAILED``, ``_STARTUP_RECOVERY_FAILED``,
  ``_DB_MAINTENANCE_STATUS``, ``_RAG_SYNC_LOCK``, ``_ANCHOR_WRITE_LOCK``)
  werden in ``main.py`` als identische Objekte re-exportiert.
"""

from __future__ import annotations

import asyncio
import logging
import threading
import time
from typing import Any, Callable, Dict, List, NamedTuple, Optional

from backend.process_lock import exclusive_loop as _exclusive_loop

logger = logging.getLogger("archon_os")

_LOOPS_STARTED: bool = False

_BACKGROUND_TASKS: List[asyncio.Task[Any]] = []
_RAG_SYNC_LOCK = asyncio.Lock()

# D07/MED: fehlgeschlagene Abbrueche duerfen nicht als Erfolg quittiert werden.
_FAILED_CANCELS: List[Dict[str, Any]] = []
_WATCHDOG_STOP_FAILED: List[Dict[str, Any]] = []
_STARTUP_RECOVERY_FAILED: List[Dict[str, Any]] = []

# D08/MED: Audit-Schreibpfade im 30-s-Loop laufen im Thread + Lock.
_ANCHOR_WRITE_LOCK = threading.Lock()

# A3-DELEGATED: DB-Wartungsstatus fuer /readyz.
_DB_MAINTENANCE_STATUS: Dict[str, Any] = {"status": "not_started", "error": None, "ts": 0.0}


class BackgroundLoopDeps(NamedTuple):
    """Zur Aufrufzeit injizierte Abhaengigkeiten aus main.py."""

    load_mission_control_data: Callable[..., Any]
    update_mission_control_data: Callable[..., Any]
    mc_async_lock: Any
    run_synthesis_cascade: Callable[..., Any]
    orch_fan_in_maybe_start_synthesis: Callable[..., Any]
    verify_all_audit_chains: Callable[[], Dict[str, Dict[str, Any]]]
    mark_audit_compromised: Callable[[str, Dict[str, Any]], None]
    get_service_token: Callable[[], str]
    get_rag_sync_process: Callable[[], Any]
    set_rag_sync_process: Callable[[Any], None]
    gateway_idle_stop_loop: Callable[[], Any]


_DEPS_PROVIDER: Optional[Callable[[], BackgroundLoopDeps]] = None


def register_background_loop_deps_provider(provider: Callable[[], BackgroundLoopDeps]) -> None:
    """Registriert den Call-Time-Resolver fuer main.py (S3-Muster)."""
    global _DEPS_PROVIDER
    _DEPS_PROVIDER = provider


def _resolve_deps() -> BackgroundLoopDeps:
    if _DEPS_PROVIDER is None:
        raise RuntimeError("BackgroundLoopDeps provider nicht registriert")
    return _DEPS_PROVIDER()


def reset_loops_started() -> None:
    """Setzt den In-Process-Restart-Guard beim Shutdown zurueck."""
    global _LOOPS_STARTED
    _LOOPS_STARTED = False


@_exclusive_loop("email_imap")
async def _email_imap_background_loop() -> None:
    await asyncio.sleep(15)
    while True:
        try:
            from backend.email_service import sync_imap_inbox

            await asyncio.to_thread(sync_imap_inbox, limit=20)
        except Exception as e:
            logger.warning("[EmailService] Background sync error: %s", e)
        await asyncio.sleep(180)


def _record_failed_cancel(task_name: str, detail: str) -> Dict[str, Any]:
    """Persistiert einen gescheiterten cancel() ueber das signierte Pflicht-Audit (F14)."""
    entry: Dict[str, Any] = {
        "task": str(task_name),
        "detail": str(detail),
        "ts": time.time(),
        "audit_status": "pending",
    }
    _FAILED_CANCELS.append(entry)
    logger.error("[Shutdown] Cancel fehlgeschlagen: %s — %s", task_name, detail)
    try:
        from backend.audit_log import _require_audit_event

        _require_audit_event(
            category="recovery",
            action="cancel_failed",
            agent_id="system",
            payload=dict(entry),
        )
        entry["audit_status"] = "ok"
        return entry
    except Exception as audit_exc:
        entry["audit_status"] = "error"
        entry["audit_error"] = f"{type(audit_exc).__name__}: {audit_exc}"
        logger.error("[Shutdown] Cancel-Fehler nicht auditierbar: %s", audit_exc)
        from backend.audit_log import _is_audit_strict

        if _is_audit_strict():
            raise RuntimeError("audit_write_failed") from audit_exc
        return entry


# D07-M4: aufeinanderfolgende Fehler der 30-s-Recovery-Loops. Ein erfolgreicher
# Durchlauf setzt den Zaehler zurueck; ab dem dritten Fehler geht ein externer
# Alarm an die gemeinsame Dedup-Kette (metrics_collector).
_LOOP_FAILURE_COUNTS: Dict[str, int] = {}
_LOOP_ALARM_THRESHOLD = 3


def _reset_loop_failures(loop_name: str) -> None:
    """Erfolgreicher Loop-Durchlauf: Fehlerzaehler dieses Loops leeren."""
    _LOOP_FAILURE_COUNTS[loop_name] = 0


def _record_loop_failure(loop_name: str, exc: BaseException) -> None:
    """D07-M4: Recovery-Fehler sind ERROR + signiertes Pflicht-Event, nie DEBUG."""
    count = _LOOP_FAILURE_COUNTS.get(loop_name, 0) + 1
    _LOOP_FAILURE_COUNTS[loop_name] = count
    detail = f"{loop_name}: {type(exc).__name__}: {exc}"
    logger.error(
        "[RecoveryLoop] %s (aufeinanderfolgend %s/%s)",
        detail, count, _LOOP_ALARM_THRESHOLD,
    )
    from backend.audit_log import _require_audit_event

    _require_audit_event(
        category="recovery",
        action=f"{loop_name}_loop_failed",
        agent_id="system",
        payload={
            "loop": loop_name,
            "error": detail,
            "consecutive_failures": count,
            "ts": time.time(),
        },
    )
    if count < _LOOP_ALARM_THRESHOLD:
        return
    try:
        from backend.metrics_collector import report_external_alert

        report_external_alert(f"{loop_name}_loop_failed", "CRITICAL", "archon-os", detail)
        _require_audit_event(
            category="recovery",
            action="loop_external_alarm",
            agent_id="system",
            payload={"loop": loop_name, "consecutive_failures": count, "ts": time.time()},
        )
    except Exception as alarm_exc:
        logger.error("[RecoveryLoop] Externer Alarm fehlgeschlagen: %s", alarm_exc)


def _spawn_background(coro: Any, name: str = "", priority: int = 1) -> Optional[asyncio.Task[Any]]:
    """Startet einen Background-Task, registriert ihn fuer Shutdown und loggt unhandled exceptions."""
    from backend.graceful_shutdown_coordinator import graceful_shutdown_coordinator as _coord

    allowed, reason = _coord.can_start_task(name or "background", priority=priority)
    if not allowed:
        logger.warning("[BackgroundTask] Start verweigert (%s): %s", name or "background", reason)
        close = getattr(coro, "close", None)
        if callable(close):
            close()
        return None
    task: asyncio.Task[Any] = asyncio.create_task(coro, name=name) if name else asyncio.create_task(coro)
    _BACKGROUND_TASKS.append(task)

    def _done_cb(t: asyncio.Task[Any]) -> None:
        try:
            _BACKGROUND_TASKS.remove(t)
        except ValueError as rm_exc:
            logger.debug(f"[BackgroundTask] Task {t.get_name()} bereits aus Registry entfernt: {rm_exc}")
        if not t.cancelled():
            exc = t.exception()
            if exc:
                logger.error(f"[BackgroundTask] Unhandled exception in {t.get_name()}: {exc}", exc_info=exc)

    task.add_done_callback(_done_cb)
    return task


@_exclusive_loop("deadlock_supervisor")
async def _deadlock_supervisor_loop() -> None:
    """30-Sekunden Watchdog/Deadlock-Loop (Pillar 1): befreit stagnierende Kanban-Tasks."""
    await asyncio.sleep(15)
    while True:
        deps = _resolve_deps()
        try:
            from backend.deadlock_supervisor import deadlock_supervisor

            res = await asyncio.to_thread(deadlock_supervisor.detect_and_resolve_deadlocks)
            if isinstance(res, dict) and res.get("resolved_count", 0) > 0:
                logger.warning(f"[DeadlockSupervisor] {res['resolved_count']} blockierte(r) Task(s) reaktiviert.")
            _reset_loop_failures("deadlock_supervisor")
        except Exception as e:
            _record_loop_failure("deadlock_supervisor", e)

        try:
            from archon.core.orchestration import recover_stale_synthesis
            from archon.core.task_registry import spawn as _tracked_spawn

            _loop = asyncio.get_running_loop()

            def _schedule_synthesis_restart(pid: str) -> None:
                _loop.call_soon_threadsafe(
                    _tracked_spawn,
                    deps.orch_fan_in_maybe_start_synthesis(
                        pid,
                        mc_async_lock=deps.mc_async_lock,
                        run_cascade=deps.run_synthesis_cascade,
                    ),
                    f"synthesis_restart:{pid}",
                )

            stale = await asyncio.to_thread(
                recover_stale_synthesis,
                deps.load_mission_control_data,
                deps.update_mission_control_data,
                ttl_seconds=30,  # D13/Soll 13.6: 30-s-Watchdog im 30-s-Deadlock-Loop
                restart=_schedule_synthesis_restart,
            )
            if stale:
                logger.warning("[Synthese-Recovery] %s Kaskade(n) neu gestartet.", len(stale))
            _reset_loop_failures("synthesis_recovery")
        except Exception as e:
            _record_loop_failure("synthesis_recovery", e)

        try:
            from backend.metrics_collector import check_and_dispatch_alerts_now

            alerts = await asyncio.to_thread(check_and_dispatch_alerts_now)
            if isinstance(alerts, dict) and alerts.get("dispatched"):
                logger.info("[Alerting] %s Alarm(e) versendet.", alerts["dispatched"])
            _reset_loop_failures("alerting")
        except Exception as e:
            _record_loop_failure("alerting", e)

        try:
            from backend.resource_backpressure import resource_backpressure_protector

            bp = await asyncio.to_thread(
                resource_backpressure_protector.check_health_and_backpressure
            )
            if isinstance(bp, dict) and bp.get("disk_critical"):
                logger.error("[Backpressure] Disk kritisch: %s", bp)
        except Exception as e:
            logger.error(f"[Backpressure] Periodischer Check fehlgeschlagen: {e}")

        try:
            results = await asyncio.to_thread(deps.verify_all_audit_chains)
            for label, audit_res in results.items():
                if isinstance(audit_res, dict) and audit_res.get("valid") is False:
                    deps.mark_audit_compromised(label, audit_res)
        except Exception as e:
            logger.error(f"[Integritaet] Kettenverifikation nicht pruefbar: {e}")
            deps.mark_audit_compromised(
                "Kettenverifikation", {"valid": False, "reason": str(e)}
            )

        def _write_chain_anchors() -> Dict[str, Any]:
            from backend.audit_log import anchor_secondary_chains

            with _ANCHOR_WRITE_LOCK:
                return anchor_secondary_chains()

        try:
            anchors = await asyncio.to_thread(_write_chain_anchors)
            failed = [
                k
                for k, v in anchors.items()
                if isinstance(v, dict)
                and v.get("written") is False
                and ("error" in v or v.get("violation") is True)
            ]
            if failed:
                logger.error("[Integritaet] Head-Anker fehlgeschlagen: %s", failed)
                violations = [k for k in failed if anchors[k].get("violation") is True]
                if violations:
                    deps.mark_audit_compromised(
                        "Head-Anker",
                        {"valid": False, "reason": f"Tail-Loeschung/Rollback: {violations}"},
                    )
        except Exception as e:
            logger.error(f"[Integritaet] Head-Anker-Loop fehlgeschlagen: {e}")

        try:
            from backend.approval_policy_engine import approval_engine as _approval_timeout

            escalated = await asyncio.to_thread(_approval_timeout.check_and_escalate_timeouts)
            if escalated:
                logger.warning("[Approval] %s Freigabe(n) automatisch eskaliert.", escalated)
        except Exception as e:
            logger.error(f"[Approval] Timeout-Eskalation fehlgeschlagen: {e}")

        # V06: 15-s-Intervall < 30-s-Synthese-TTL, damit der Watchdog nicht
        # seltener laeuft als seine eigene Schwelle.
        await asyncio.sleep(15)


def _alert_db_backup_failure(reason: str) -> None:
    """D10-B4: Backup-Fehler in die gemeinsame CRITICAL-Dedup-Kette geben."""
    try:
        from backend.metrics_collector import report_external_alert

        report_external_alert(
            "db_backup_failed", "CRITICAL", "archon-os", str(reason)
        )
    except Exception as alarm_exc:
        logger.error("[DBMaintenance] CRITICAL-Alarm fehlgeschlagen: %s", alarm_exc)


@_exclusive_loop("db_maintenance")
async def _db_maintenance_loop() -> None:
    """Periodische DB-Sicherung & Optimierung (WAL-Truncate, Backup, VACUUM alle 6h)."""
    await asyncio.sleep(120)
    while True:
        backup_error = ""
        opt_error = ""
        try:
            from backend.db_backup_manager import db_backup_manager
            from backend.db_optimizer import optimize_all_databases

            try:
                # D10-B4: vorher wurde das Result komplett verworfen — ein
                # Totalausfall der Sicherung blieb unsichtbar und /readyz gruen.
                backup_result = await asyncio.to_thread(
                    db_backup_manager.checkpoint_and_backup
                )
                if not isinstance(backup_result, dict):
                    backup_error = "Backup-Ergebnis nicht auswertbar"
                elif backup_result.get("status") == "error":
                    backup_error = str(backup_result.get("error") or "Backup-Fehler")
                elif int(backup_result.get("expected_targets") or 0) > int(
                    backup_result.get("db_backed_up_count") or 0
                ):
                    backup_error = "Nicht alle Backup-Ziele gesichert"
            except Exception as e:
                backup_error = f"{type(e).__name__}: {e}"

            if backup_error:
                _DB_MAINTENANCE_STATUS.update(
                    status="error", error=f"db_backup_failed: {backup_error}",
                    ts=time.time(),
                )
                logger.error("[DBMaintenance] Backup fehlgeschlagen: %s", backup_error)
                _alert_db_backup_failure(backup_error)

            try:
                result = await asyncio.to_thread(optimize_all_databases)
                if isinstance(result, dict) and result.get("status") == "error":
                    opt_error = str(result.get("error") or "Optimierung fehlgeschlagen")
            except Exception as e:
                opt_error = f"{type(e).__name__}: {e}"

            if opt_error:
                if not backup_error:
                    _DB_MAINTENANCE_STATUS.update(
                        status="error", error=opt_error, ts=time.time()
                    )
                logger.error("[DBMaintenance] Optimierung fehlgeschlagen: %s", opt_error)
            elif not backup_error:
                _DB_MAINTENANCE_STATUS.update(
                    status="ok", error=None, ts=time.time()
                )
        except Exception as e:
            _DB_MAINTENANCE_STATUS.update(status="error", error=str(e), ts=time.time())
            _alert_db_backup_failure(str(e))
            logger.error("[DBMaintenance] Loop fehlgeschlagen: %s", e)
        await asyncio.sleep(21600)


@_exclusive_loop("fleet_self_healing")
async def _fleet_self_healing_loop() -> None:
    """C13: Core-Dienste periodisch pruefen und ausgefallene Container neu starten."""
    await asyncio.sleep(45)
    while True:
        try:
            from backend.fleet_self_healing import check_fleet_and_heal

            res = await asyncio.to_thread(check_fleet_and_heal)
            if isinstance(res, dict) and res.get("status") == "ok":
                missing = res.get("missing_services") or []
                if missing or res.get("healed_count", 0):
                    logger.warning(
                        "[FleetSelfHealing] vermisst/unhealthy=%s, geheilt=%s, übersprungen=%s",
                        missing,
                        res.get("healed_count", 0),
                        res.get("skipped_not_deployed") or [],
                    )
            elif isinstance(res, dict):
                logger.debug("[FleetSelfHealing] Loop-Hinweis: %s", res.get("error"))
        except Exception as e:
            logger.debug(f"[FleetSelfHealing] Loop-Hinweis: {e}")
        await asyncio.sleep(120)


async def _start_gateway_idle_loop() -> None:
    """Alle Hintergrund-Loops genau einmal starten."""
    global _LOOPS_STARTED
    if _LOOPS_STARTED:
        logger.warning("[Startup] Hintergrund-Loops laufen bereits — kein zweiter Start.")
        return
    _LOOPS_STARTED = True
    deps = _resolve_deps()
    _spawn_background(deps.gateway_idle_stop_loop())
    _spawn_background(_email_imap_background_loop())
    _spawn_background(_deadlock_supervisor_loop(), name="deadlock_supervisor_30s")
    _spawn_background(_fleet_self_healing_loop(), name="fleet_self_healing_120s")
    _spawn_background(_db_maintenance_loop(), name="db_maintenance_6h")
    try:
        from archon.core.delegation import resume_pending_delegation_watchers

        _spawn_background(resume_pending_delegation_watchers(), name="delegation_watcher_recovery")
    except Exception as e:
        logger.debug(f"[Startup] Delegation-Watcher-Recovery Hinweis: {e}")
    try:
        from backend.inbox_watcher import inbox_watcher_background_loop

        _spawn_background(inbox_watcher_background_loop())
    except Exception as e:
        print(f"[Startup] Inbox Watcher init notice: {e}")
    try:
        from backend.internet_watchdog import internet_watchdog_background_loop

        _spawn_background(internet_watchdog_background_loop())
    except Exception as e:
        print(f"[Startup] Internet Watchdog init notice: {e}")
    try:
        from backend.workflow_scheduler import workflow_scheduler_background_loop

        _spawn_background(workflow_scheduler_background_loop())
    except Exception as e:
        print(f"[Startup] Workflow Scheduler init notice: {e}")
    try:
        from backend.auth_service import auth_service as _auth_svc

        deps = _resolve_deps()
        if _auth_svc.is_auth_enabled() and not deps.get_service_token():
            logger.critical(
                "[Auth] Auth ist aktiv, aber kein ARCHON_SERVICE_TOKEN konfiguriert — "
                "interne Automaten (n8n, Adapter) werden mit 401 abgewiesen."
            )
    except Exception as e:
        logger.debug(f"[Startup] Auth-Token-Pruefung Hinweis: {e}")


async def _cancel_background_tasks() -> None:
    """Bricht die Endlos-Loops ab (inkl. RAG-Sync-Subprocess-Terminate)."""
    deps = _resolve_deps()
    _rag_proc = deps.get_rag_sync_process()
    if _rag_proc is not None and _rag_proc.poll() is None:
        try:
            logger.info("[Shutdown] RAG-Sync-Subprocess wird beendet.")
            _rag_proc.terminate()
            try:
                _rag_proc.wait(timeout=5.0)
            except Exception:
                _rag_proc.kill()
                try:
                    _rag_proc.wait(timeout=5.0)
                except Exception:
                    logger.warning(
                        "[Shutdown] RAG-Sync bleibt nach kill() unresponsive "
                        "(Zombie-Risiko)."
                    )
        except Exception as exc:
            logger.warning("[Shutdown] RAG-Sync konnte nicht beendet werden: %s", exc)
    deps.set_rag_sync_process(None)

    pending = [t for t in _BACKGROUND_TASKS if not t.done()]
    for task in pending:
        task.cancel()
    if pending:
        results = None
        audit_errors: List[RuntimeError] = []
        try:
            try:
                results = await asyncio.wait_for(
                    asyncio.gather(*pending, return_exceptions=True), timeout=10.0
                )
            except asyncio.TimeoutError:
                logger.warning("[Shutdown] %s Task(s) reagierten nicht binnen 10s.", len(pending))
                for task in pending:
                    if not task.done():
                        try:
                            _record_failed_cancel(
                                task.get_name(), "timeout_after_cancel(10s): task_possibly_alive"
                            )
                        except RuntimeError as audit_err:
                            audit_errors.append(audit_err)
                        continue
                    # RT1/1B: wait_for verwirft die gather-Results. Tasks, die
                    # beim Cancel mit einer Exception beendet sind, duerfen nicht
                    # still verschwinden -- sonst fehlen Audit + Strict-Eskalation.
                    if task.cancelled():
                        continue
                    try:
                        task_exc = task.exception()
                    except asyncio.CancelledError:
                        continue
                    if task_exc is None:
                        continue
                    try:
                        _record_failed_cancel(
                            task.get_name(), f"{type(task_exc).__name__}: {task_exc}"
                        )
                    except RuntimeError as audit_err:
                        audit_errors.append(audit_err)
            if results is not None:
                for task, result in zip(pending, results):
                    if isinstance(result, asyncio.CancelledError):
                        continue
                    if isinstance(result, BaseException):
                        try:
                            _record_failed_cancel(
                                task.get_name(), f"{type(result).__name__}: {result}"
                            )
                        except RuntimeError as audit_err:
                            audit_errors.append(audit_err)
            confirmed = sum(1 for t in pending if t.cancelled())
            print(
                f"[Shutdown] {confirmed}/{len(pending)} Hintergrund-Task(s) verifiziert abgebrochen; "
                f"{len(_FAILED_CANCELS)} fehlgeschlagene Abbruch(e) insgesamt."
            )
        finally:
            _BACKGROUND_TASKS[:] = [t for t in _BACKGROUND_TASKS if not t.done()]
        if audit_errors:
            raise audit_errors[0]
    else:
        _BACKGROUND_TASKS[:] = [t for t in _BACKGROUND_TASKS if not t.done()]
