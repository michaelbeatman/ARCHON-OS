"""P4-B: Run-Abfrage, Resume, suspendierte Laeufe und Resume-Cleanup.

Exakt aus workflow_dag_runner.py extrahiert; keine Verhaltensaenderung.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from typing import Any, Dict, List, Optional

from backend.trace_context import note_local_trace_error

logger = logging.getLogger("archon.workflow_dag")

from backend.dag_observability import _recovery_audit  # noqa: E402
from backend.dag_persistence import (  # noqa: E402
    ExecutorFn,
    _claim_kernel_run,
    _connect,
    _kernel_for_run,
    _lease_heartbeat,
    _LeaseGuard,
    _ledger_tenant,
    recover_orphaned_runs,
)
from backend.dag_run import run_workflow_dag  # noqa: E402


def get_workflow_run(
    run_id: str, db_path: Optional[str] = None,
    tenant_id: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    with _connect(db_path, tenant_id=tenant_id) as conn:
        ledger_tenant = _ledger_tenant()
        run_cols = {r[1] for r in conn.execute("PRAGMA table_info(workflow_runs)").fetchall()}
        cost_col = ", total_cost_usd" if "total_cost_usd" in run_cols else ""
        run_row = conn.execute(
            f"SELECT run_id, workflow_id, status, dag_json, created_at, updated_at{cost_col} "
            "FROM workflow_runs WHERE tenant_id = ? AND run_id = ?",
            (ledger_tenant, run_id),
        ).fetchone()
        if not run_row:
            return None
        node_rows = conn.execute(
            "SELECT node_id, fingerprint, status, output_json, updated_at "
            "FROM workflow_node_states "
            "WHERE tenant_id = ? AND run_id = ? ORDER BY updated_at ASC",
            (ledger_tenant, run_id),
        ).fetchall()
    nodes = {}
    for nr in node_rows:
        try:
            out_parsed = json.loads(nr["output_json"] or "{}")
        except Exception:
            out_parsed = {}
        nodes[nr["node_id"]] = {
            "status": nr["status"],
            "fingerprint": nr["fingerprint"],
            "output": out_parsed,
            "updated_at": nr["updated_at"],
        }
    try:
        dag_parsed = json.loads(run_row["dag_json"] or "{}")
    except Exception:
        dag_parsed = {}
    return {
        "run_id": run_row["run_id"],
        "tenant_id": ledger_tenant,
        "workflow_id": run_row["workflow_id"],
        "status": run_row["status"],
        "dag": dag_parsed,
        "nodes": nodes,
        "total_cost_usd": float(run_row["total_cost_usd"] or 0.0) if "total_cost_usd" in run_row.keys() else 0.0,
        "total_cost_eur": _cost_eur(run_row["total_cost_usd"] if "total_cost_usd" in run_row.keys() else 0),
        "created_at": run_row["created_at"],
        "updated_at": run_row["updated_at"],
    }


def _cost_eur(cost_usd: Any) -> float:
    from backend.role_budget_engine import USD_TO_EUR_RATE

    return round(float(cost_usd or 0.0) * USD_TO_EUR_RATE, 6)


def _run_outline(dag_json: str, done: int, problem_node: str) -> Dict[str, Any]:
    """Thema, Schrittzahl und auffaelliger Schritt eines Laufs fuer die Liste."""
    try:
        dag = json.loads(dag_json or "{}")
    except (TypeError, ValueError):
        dag = {}
    nodes = [n for n in dag.get("nodes") or [] if isinstance(n, dict)]
    ids = [str(n.get("id") or "") for n in nodes]
    at = ids.index(problem_node) if problem_node in ids else -1
    values = [str(i.get("value") or "").strip() for i in dag.get("inputs") or [] if isinstance(i, dict)]
    return {
        "title": str(dag.get("title") or ""),
        "topic": next((v for v in values if v), ""),
        "step_count": len(nodes),
        "done_count": done,
        "current_step": at + 1,
        "current_title": str(nodes[at].get("title") or "") if at >= 0 else "",
    }


def list_workflow_runs(
    limit: int = 50, db_path: Optional[str] = None,
    tenant_id: Optional[str] = None,
) -> List[Dict[str, Any]]:
    with _connect(db_path, tenant_id=tenant_id) as conn:
        run_cols = {r[1] for r in conn.execute("PRAGMA table_info(workflow_runs)").fetchall()}
        cost_col = ", total_cost_usd" if "total_cost_usd" in run_cols else ""
        rows = conn.execute(
            f"SELECT run_id, tenant_id, workflow_id, status, dag_json, created_at, updated_at{cost_col} "
            "FROM workflow_runs WHERE tenant_id = ? ORDER BY updated_at DESC LIMIT ?",
            (_ledger_tenant(), max(1, min(200, int(limit)))),
        ).fetchall()
        done: Dict[str, int] = {}
        problem: Dict[str, str] = {}
        # Nur die Schritte der gezeigten Läufe lesen, nicht die aller je gespeicherten.
        run_ids = [row["run_id"] for row in rows]
        for state in conn.execute(
            "SELECT run_id, node_id, status FROM workflow_node_states "
            f"WHERE tenant_id = ? AND run_id IN ({','.join('?' * len(run_ids))}) ORDER BY updated_at",
            (_ledger_tenant(), *run_ids),
        ):
            if state["status"] in ("completed", "skipped_cached"):
                done[state["run_id"]] = done.get(state["run_id"], 0) + 1
            elif not str(state["status"]).startswith("skipped"):
                problem.setdefault(state["run_id"], state["node_id"])
    runs = []
    for row in rows:
        run = dict(row)
        outline = _run_outline(run.pop("dag_json"), done.get(run["run_id"], 0), problem.get(run["run_id"], ""))
        runs.append({**run, **outline, "total_cost_eur": _cost_eur(run.get("total_cost_usd"))})
    return runs


async def resume_workflow_run(
    run_id: str,
    gate_approvals: Optional[Dict[str, bool]] = None,
    executor_fn: Optional[ExecutorFn] = None,
    db_path: Optional[str] = None,
    *,
    fencing_token: Optional[str] = None,
    tenant_id: Optional[str] = None,
) -> Dict[str, Any]:
    existing = get_workflow_run(run_id, db_path=db_path, tenant_id=tenant_id)
    if not existing:
        raise KeyError(f"Workflow run '{run_id}' not found")
    dag_def = existing.get("dag") or {}
    if not dag_def.get("nodes"):
        raise ValueError(f"Workflow run '{run_id}' besitzt keine gespeicherte DAG-Definition fuer Resume.")
    # P2/Durable Execution: CAS-Claim + Fencing-Token statt prozesslokaler Locks.
    # FRUEHER fail-open: ein verweigerter Claim wurde ignoriert und der Run
    # lief trotzdem — zwei Worker konnten denselben DAG parallel ausfuehren.
    # Jetzt fail-closed: ohne Claim kein Resume.
    try:
        from backend.durable_execution_kernel import COMPLETED as _COMPLETED
        from backend.durable_execution_kernel import FAILED as _FAILED
        kernel = _kernel_for_run(db_path)
        claim = _claim_kernel_run(
            kernel,
            run_id,
            json.dumps(dag_def, sort_keys=True, ensure_ascii=False),
            fencing_token or None,
        )
        if not claim.get("claimed"):
            logger.warning(
                "[WorkflowDAG] Run '%s': CAS-Claim verweigert (%s/%s) — Resume nicht gestartet.",
                run_id, claim.get("reason"), claim.get("state"),
            )
            return {
                "status": "skipped",
                "run_id": run_id,
                "reason": "durable_claim_not_acquired",
                "claim_reason": claim.get("reason"),
                "claim_state": claim.get("state"),
            }
        token = str(claim["fencing_token"])
    except Exception as kc_exc:
        logger.error(
            "[WorkflowDAG] Durable-Kernel Claim nicht verfuegbar — Resume blockiert (fail-closed): %s",
            kc_exc,
        )
        return {
            "status": "skipped",
            "run_id": run_id,
            "reason": "durable_kernel_unavailable",
            "error": str(kc_exc)[:300],
        }

    # D02/MED: Heartbeat alle 30 s (statt 60 s) — gemeinsam mit dem
    # Initiallauf. Bei renew=False wird `guard.lost` gesetzt und die DAG-
    # Hauptausfuehrung bricht fail-closed ab (statt still weiterzulaufen).
    guard = _LeaseGuard()
    heartbeat = asyncio.create_task(
        _lease_heartbeat(run_id, kernel, token, guard), name=f"dag_lease_{run_id}"
    )

    result = None
    failed_cancels: List[str] = []
    try:
        result = await run_workflow_dag(
            dag_def=dag_def,
            executor_fn=executor_fn,
            run_id=run_id,
            gate_approvals=gate_approvals or {},
            db_path=db_path,
            fencing_token=token,
            lease_guard=guard,
            kernel=kernel,
            tenant_id=tenant_id,
        )
    except Exception as run_exc:
        if not guard.suspended.is_set():
            try:
                kernel.transition(run_id, _FAILED, token, reason=str(run_exc)[:300])
            except Exception as tr_exc:
                # D07/F2: kein nacktes `pass` mehr — Transition ist ein
                # Terminalzustand und darf nicht still verloren gehen.
                detail = f"status_transition_failed: {type(tr_exc).__name__}: {tr_exc}"[:500]
                failed_cancels.append(detail)
                logger.error(
                    "[WorkflowDAG] Run '%s': FAILED-Transition nach %s fehlgeschlagen: %s",
                    run_id, type(run_exc).__name__, detail, exc_info=tr_exc,
                )
                _recovery_audit("status_transition_failed", {
                    "run_id": run_id, "detail": detail,
                    "original": f"{type(run_exc).__name__}: {run_exc}"[:300],
                })
        raise
    finally:
        heartbeat.cancel()
        heartbeat_results = await asyncio.gather(heartbeat, return_exceptions=True)
        # D07/MED (A9-Delegation): Result-Liste auswerten statt still zu
        # verwerfen. CancelledError ist der erwartete Normalfall; jede andere
        # Exception ist ein fehlgeschlagener Abbruch des Lease-Heartbeats und
        # wird persistiert (Audit) und im Result sichtbar gemacht.
        for hres in heartbeat_results:
            if isinstance(hres, asyncio.CancelledError):
                continue
            if isinstance(hres, BaseException):
                detail = f"{type(hres).__name__}: {hres}"[:500]
                failed_cancels.append(detail)
                logger.error(
                    "[WorkflowDAG] Run '%s': Lease-Heartbeat-Abbruch fehlgeschlagen: %s",
                    run_id, detail,
                )
                try:
                    from backend.audit_log import chained_audit_log

                    chained_audit_log.record_event(
                        category="recovery",
                        action="cancel_failed",
                        payload={
                            "task": heartbeat.get_name(),
                            "run_id": run_id,
                            "detail": detail,
                            "ts": time.time(),
                        },
                    )
                except Exception as audit_exc:
                    note_local_trace_error("Heartbeat-Cancel-Audit fehlgeschlagen", audit_exc)

    if guard.lost.is_set():
        # Fencing-Token ist veraltet: NICHT mit diesem Token transitionieren.
        # D07/F4: der Orphan-Drainer holt den Run mit frischem Claim in einen
        # harten Terminalzustand (FAILED, reason="lease_lost"), statt ihn als
        # RUNNING zurueckzulassen. Bei gueltiger fremder Lease bleibt die Hoheit
        # beim uebernehmenden Worker — aber auch das wird auditiert.
        logger.error("[WorkflowDAG] Run '%s': Lease verloren — Resume als fehlgeschlagen markiert.", run_id)
        if isinstance(result, dict):
            result["status"] = "failed"
            result["error"] = "lease_lost"
        recovery = await asyncio.to_thread(
            recover_orphaned_runs, db_path, kernel, 10, run_id,
        )
        if isinstance(result, dict):
            result["lease_lost_recovery"] = recovery
        if not recovery.get("recovered"):
            _recovery_audit("lease_lost_unrecovered", {
                "run_id": run_id,
                "skipped": recovery.get("skipped") or [],
                "reason": recovery.get("reason") or "fencing_token superseded",
            })
    elif guard.suspended.is_set():
        # Am HITL-Gate suspendiert: Run bleibt 'paused' bis zur Entscheidung.
        logger.info("[WorkflowDAG] Run '%s' wurde am HITL-Gate suspendiert.", run_id)
    else:
        try:
            final_state = _COMPLETED if str(result.get("status", "")).lower() in ("success", "completed") else _FAILED
            kernel.transition(run_id, final_state, token, reason=str(result.get("status", "")))
        except Exception as tr_exc:
            # D07/F3: nicht mehr logger.debug — Split-Brain zwischen
            # workflow_runs und Durable Kernel wird sichtbar + auditiert.
            detail = f"terminal_transition_failed: {type(tr_exc).__name__}: {tr_exc}"[:500]
            failed_cancels.append(detail)
            logger.error(
                "[WorkflowDAG] Run '%s': Durable-Kernel Transition fehlgeschlagen: %s",
                run_id, detail, exc_info=tr_exc,
            )
            _recovery_audit("terminal_transition_failed", {"run_id": run_id, "detail": detail})
            if isinstance(result, dict):
                result["kernel_state"] = "unpersisted"

    # Nach den Transition-Bloecken setzen, damit auch spaeter hinzugefuegte
    # Fehler im Result sichtbar sind (frueher stand dies vor allem und verlor
    # genau die hier neu gemeldeten Fehler).
    if failed_cancels and isinstance(result, dict):
        result["failed_cancels"] = failed_cancels

    # P1: Die Asset-Finalisierung hing bisher nur am decisions.py-Pfad. Wurde
    # derselbe Run ueber den generischen Resume-Endpoint fortgesetzt, blieben
    # die Assets dauerhaft auf 'review'. Jetzt zentral im Resume verankert
    # (idempotent — ein zweiter Aufruf durch decisions.py trifft 0 Zeilen).
    try:
        from backend.content_machine import finalize_assets_for_workflow_run
        # KRITISCH: all([]) ist True. Der generische Resume-Endpoint uebergibt
        # standardmaessig {} — frueher wurden Assets damit ohne jede Freigabe
        # freigegeben (HITL-Bypass). Nur ein expliziter True am Editorial-Gate
        # (oder ein expliziter boolescher approved-Wert) zaehlt.
        approvals = gate_approvals or {}
        if isinstance(approvals, dict) and approvals:
            approved = all(bool(v) for v in approvals.values())
        else:
            approved = False
        # WICHTIG: nur ein explizites Dict mit True am Editorial-Gate zaehlt.
        # `gate_approvals: true` aus dem Request-Body darf die Freigabe nicht
        # erzwingen (Single-Admin-Self-Approval / HITL-Bypass).
        finalized = await asyncio.to_thread(
            lambda: finalize_assets_for_workflow_run(run_id, approved=approved)
        )
        if finalized.get("updated"):
            logger.info(
                "[WorkflowDAG] Content-Assets fuer Run '%s' finalisiert: %s (%s)",
                run_id, finalized["updated"], finalized.get("target_status"),
            )
    except Exception as exc:
        # Keine Eskalation: die Finalisierung ist ein Folge-Schritt, der
        # DAG-Run selbst ist bereits erfolgreich durchgelaufen.
        logger.warning("[WorkflowDAG] Content-Finalisierung fuer '%s' fehlgeschlagen: %s", run_id, exc)
    return result


async def resume_suspended_workflow_run(
    run_id: str,
    *,
    executor_fn: ExecutorFn = None,  # type: ignore[assignment]
    db_path: Optional[str] = None,
    max_missing_outputs: int = 0,
    tenant_id: Optional[str] = None,
) -> Dict[str, Any]:
    """P2: SUSPENDED → RUNNING pragmatisch ueber Checkpoints + Node-States.

    Kein schwergewichtiges Coroutinen-Replay: der DAG-Runner persistiert jeden
    Node-Output in ``workflow_node_states``. Beim Resume laedt er den
    Kernel-Checkpoint, verifiziert, dass alle als 'completed' markierten Nodes
    auch einen Output haben, transitioniert SUSPENDED → RUNNING und startet
    ``resume_workflow_run`` neu. Der bestehende Fingerprint-Cache ueberspringt
    alle bereits abgeschlossenen Knoten (``skipped_cached``); nur die
    unfertigen Nodes werden erneut ausgefuehrt.
    """
    from backend.durable_execution_kernel import SUSPENDED, durable_kernel

    ctx = await asyncio.to_thread(durable_kernel.resume_context, run_id)
    if not ctx:
        raise KeyError(f"Kein Durable-Checkpoint fuer Run '{run_id}' vorhanden.")
    if ctx["state"] != SUSPENDED:
        return {
            "status": "not_suspended",
            "run_id": run_id,
            "state": ctx["state"],
            "reason": "Nur SUSPENDED-Runs koennen ueber dieses Portal fortgesetzt werden.",
        }

    # Persistierte Node-States pruefen: jeder 'completed' muss einen Output haben (F34: to_thread).
    def _load_node_rows_sync() -> List[Dict[str, Any]]:
        with _connect(db_path, tenant_id=tenant_id) as conn:
            rows = conn.execute(
                "SELECT node_id, status, output_json FROM workflow_node_states "
                "WHERE tenant_id = ? AND run_id = ?",
                (_ledger_tenant(), run_id),
            ).fetchall()
            return [dict(r) for r in rows]

    node_rows = await asyncio.to_thread(_load_node_rows_sync)
    missing: List[str] = []
    completed = 0
    for row in node_rows:
        if str(row["status"]) in ("completed", "skipped_cached"):
            completed += 1
            raw = str(row["output_json"] or "").strip()
            if raw in ("", "{}", "null"):
                missing.append(str(row["node_id"]))
    if len(missing) > max_missing_outputs:
        return {
            "status": "resume_blocked",
            "run_id": run_id,
            "reason": f"{len(missing)} bereits abgeschlossene Nodes haben keinen persistierten Output.",
            "missing_outputs": missing[:20],
        }

    resumed = await asyncio.to_thread(
        durable_kernel.resume_suspended, run_id, ctx.get("fencing_token")
    )
    logger.info(
        "[WorkflowDAG] Run '%s' von Schritt %s fortgesetzt (%s Node-Outputs uebernommen).",
        run_id, resumed["resume_from_step"], completed,
    )
    result = await resume_workflow_run(
        run_id=run_id, executor_fn=executor_fn, db_path=db_path,
        fencing_token=resumed["fencing_token"], tenant_id=tenant_id,
    )
    result["resume"] = resumed
    result["resumed_from_step"] = resumed["resume_from_step"]
    result["reused_node_outputs"] = completed
    return result


_PENDING_RESUME_CLEANUP_FUTURES: "set[asyncio.Future[Any]]" = set()


async def drain_pending_resume_cleanups(timeout: float = 5.0) -> int:
    """Wartet auf laufende Failed-Status-Persistierungen aus _on_resume_done (v0.6 MED-1)."""
    pending = [f for f in list(_PENDING_RESUME_CLEANUP_FUTURES) if not f.done()]
    if not pending:
        return 0
    await asyncio.wait_for(asyncio.gather(*pending, return_exceptions=True), timeout=timeout)
    return len(pending)


def schedule_workflow_resume(
    run_id: str,
    gate_approvals: Optional[Dict[str, bool]] = None,
    executor_fn: Optional[ExecutorFn] = None,
    db_path: Optional[str] = None,
    tenant_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Feuert einen Fire-and-Forget-Resume-Task ab (fire-and-sauber-vergessen).

    Eine Exception im Hintergrund-Task wird NICHT still geschluckt: der
    Done-Callback loggt sie mit traceback und setzt den Run in workflow_runs
    auf 'failed' (statt fuer immer 'running'/'paused' zu bleiben).
    Wird von decisions.py / v2_capabilities.py benutzt.
    """
    async def _resume_runner() -> Dict[str, Any]:
        return await resume_workflow_run(
            run_id=run_id,
            gate_approvals=gate_approvals,
            executor_fn=executor_fn,
            db_path=db_path,
            tenant_id=tenant_id,
        )

    def _on_resume_done(task: "asyncio.Task[Dict[str, Any]]") -> None:
        try:
            task.result()
        except asyncio.CancelledError:
            logger.debug(f"[WorkflowDAG] Resume-Task fuer Run '{run_id}' wurde abgebrochen.")
        except Exception as exc:
            logger.error(f"[WorkflowDAG] Resume-Task fuer Run '{run_id}' fehlgeschlagen: {exc}", exc_info=exc)

            def _mark_failed_sync() -> None:
                try:
                    # D03/H2: expliziter Mandant; Injections-/Test-Doubles mit
                    # altem Callable-Signaturvertrag bleiben kompatibel.
                    try:
                        _conn_ctx = _connect(db_path, tenant_id=tenant_id)
                    except TypeError:
                        _conn_ctx = _connect(db_path)
                    with _conn_ctx as conn:
                        conn.execute(
                            "UPDATE workflow_runs SET status = 'failed', updated_at = ? "
                            "WHERE tenant_id = ? AND run_id = ?",
                            (time.time(), _ledger_tenant(), run_id),
                        )
                        conn.commit()
                except Exception as persist_exc:
                    logger.error(
                        f"[WorkflowDAG] Failed-Status fuer Run '{run_id}' konnte nicht persistiert werden: {persist_exc}",
                        exc_info=persist_exc,
                    )

            try:
                loop = asyncio.get_running_loop()
                fut = loop.run_in_executor(None, _mark_failed_sync)
                _PENDING_RESUME_CLEANUP_FUTURES.add(fut)
                fut.add_done_callback(_PENDING_RESUME_CLEANUP_FUTURES.discard)
            except RuntimeError:
                _mark_failed_sync()

    from archon.core.task_registry import spawn

    task = spawn(
        _resume_runner(), name=f"dag_resume:{run_id}"
    )
    task.add_done_callback(_on_resume_done)
    return {"status": "scheduled", "run_id": run_id, "scheduled": True}

