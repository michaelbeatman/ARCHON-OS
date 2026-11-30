"""
backend/speculative_hedger.py
Paket 1 (Feature 3): Speculative Fast-Routing & Latenz-Hedging.
Überwacht die Antwortzeit des primären LLM-Providers. Antwortet der Primär-Call nicht innerhalb von
`hedge_delay_seconds` (Standard: 2.5s), wird automatisch ein paralleler Hedge-Request an das
schnelle Fallback-Modell gestartet. Wer zuerst antwortet, gewinnt; der langsamere Task wird abgebrochen.
"""

import asyncio
import logging
import os
import sqlite3
import time
import uuid
from datetime import datetime
from typing import Any, Callable, Dict, Optional

logger = logging.getLogger("archon_os.speculative_hedger")


class _ArchonClosingConn(sqlite3.Connection):
    def __enter__(self):
        super().__enter__()
        return self
    def __exit__(self, exc_type, exc_val, exc_tb):
        try:
            super().__exit__(exc_type, exc_val, exc_tb)
        finally:
            self.close()


WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
try:
    from backend.db_paths import resolve_db as _resolve_db
    DB_PATH = _resolve_db("agentic_memory.db")
except Exception:
    DB_PATH = os.path.join(WORKSPACE_DIR, "data", "agentic_memory.db")


def _get_cfg() -> Dict[str, Any]:
    try:
        from backend.autonomy_settings import get_module_config
        return get_module_config("speculative_hedger")
    except Exception:
        return {
            "enabled": True,
            "hedge_delay_seconds": 2.5,
            "fallback_model": "deepseek/deepseek-chat",
            "max_hedged_calls_per_minute": 20
        }


def make_dispatcher_coro(
    prompt: str,
    model: str,
    agent_id: str = "hedge_worker",
    agent_name: str = "HedgeWorker",
    role: str = "Analyst",
) -> Callable:
    """Echte Provider-Coroutine fuer das Hedging (H-01-2/F042).

    Die Coroutine ruft den zentralen Dispatcher mit dem konkreten Modell und
    liefert dessen echte Response. Blockierte/leere Antworten werden als Fehler
    geworfen, damit der Hedger keinen synthetischen Gewinner erfindet.
    Ohne injizierte Coroutines bleibt der Aufruf ein explizit gekennzeichneter
    Demo-Simulator (``demo_only=True``).
    """
    async def _coro() -> str:
        import core_dispatcher

        res = await core_dispatcher.dispatch_to_omniroute_or_container(
            agent_id=agent_id,
            agent_name=agent_name,
            prompt=prompt,
            role=role,
            model=model,
            task_id=f"hedge-{model.replace('/', '-')}",
        )
        if not isinstance(res, dict) or res.get("status") != "success":
            reason = ""
            if isinstance(res, dict):
                reason = str(res.get("error") or res.get("error_code") or res.get("content") or "")[:200]
            raise RuntimeError(f"dispatcher_blocked: {reason or 'no successful response'}")
        content = str(res.get("content") or "")
        if not content.strip():
            raise RuntimeError("dispatcher returned empty content")
        return content

    return _coro


def _init_db() -> None:
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    with sqlite3.connect(DB_PATH, timeout=15.0, factory=_ArchonClosingConn) as conn:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA synchronous = NORMAL;")
        conn.execute("""
            CREATE TABLE IF NOT EXISTS speculative_hedge_logs (
                call_id TEXT PRIMARY KEY,
                primary_model TEXT,
                fallback_model TEXT,
                hedge_triggered INTEGER,
                winning_source TEXT,
                winning_model TEXT,
                total_latency_ms REAL,
                hedge_delay_seconds REAL,
                created_at TEXT
            )
        """)
        conn.commit()


class SpeculativeHedger:
    def __init__(self):
        _init_db()

    async def execute_hedged_call(
        self,
        prompt: str,
        primary_model: str = "openai/gpt-4o",
        fallback_model_override: Optional[str] = None,
        hedge_delay_override: Optional[float] = None,
        simulate_primary_latency_sec: Optional[float] = None,
        simulate_fallback_latency_sec: float = 0.05,
        primary_coro_fn: Optional[Callable] = None,
        fallback_coro_fn: Optional[Callable] = None
    ) -> Dict[str, Any]:
        t0 = time.perf_counter()
        cfg = _get_cfg()
        # Ohne injizierte echte Coroutines ist dieser Call ein Demo-Simulat:
        # die "Antworten" sind synthetische Platzhalter, kein LLM-Ergebnis.
        demo_only = primary_coro_fn is None or fallback_coro_fn is None
        mode = "demo_only" if demo_only else "live_functions"
        enabled = bool(cfg.get("enabled", True))
        hedge_delay = float(
            hedge_delay_override if hedge_delay_override is not None else cfg.get("hedge_delay_seconds", 2.5)
        )
        fallback_model = str(fallback_model_override or cfg.get("fallback_model", "deepseek/deepseek-chat"))
        call_id = f"hedge-{uuid.uuid4().hex[:10]}"

        async def _run_primary():
            if primary_coro_fn is not None:
                text = await primary_coro_fn()
                if not str(text or "").strip():
                    raise RuntimeError("primary_coro_fn returned empty content")
                return text
            sim_wait = simulate_primary_latency_sec if simulate_primary_latency_sec is not None else 0.04
            await asyncio.sleep(sim_wait)
            return f"[Primary:{primary_model}] Antwort für: {prompt[:100]}"

        async def _run_fallback():
            if fallback_coro_fn is not None:
                text = await fallback_coro_fn()
                if not str(text or "").strip():
                    raise RuntimeError("fallback_coro_fn returned empty content")
                return text
            await asyncio.sleep(simulate_fallback_latency_sec)
            return f"[Hedged-Fallback:{fallback_model}] Schnelle Ersatz-Antwort für: {prompt[:100]}"

        primary_task = asyncio.create_task(_run_primary())
        fallback_task: Optional[asyncio.Task] = None
        hedge_triggered = False
        winning_source = "none"
        winning_model = ""
        result_text = ""
        error_code = ""
        error_detail = ""
        max_seconds = float(cfg.get("max_call_seconds", 30.0) or 30.0)
        if max_seconds <= 0:
            max_seconds = 30.0
        deadline = time.monotonic() + max_seconds

        def _remaining() -> float:
            return max(0.01, deadline - time.monotonic())

        async def _outcome(task) -> tuple[bool, str, str]:
            """Nur erfolgreiche Tasks liefern einen Text; Fehler werden Daten."""
            try:
                text = await asyncio.wait_for(asyncio.shield(task), timeout=_remaining())
            except asyncio.CancelledError:
                raise
            except asyncio.TimeoutError:
                return False, "", "TIMEOUT"
            except Exception as exc:
                return False, "", f"{type(exc).__name__}: {exc}"
            text = str(text or "")
            if not text.strip():
                return False, "", "EMPTY_CONTENT"
            return True, text, ""

        try:
            if not enabled:
                ok, text, detail = await _outcome(primary_task)
                if ok:
                    result_text, winning_source, winning_model = text, "primary", primary_model
                else:
                    error_code, error_detail = "PRIMARY_FAILED", detail
            else:
                done, _pending = await asyncio.wait(
                    {primary_task}, timeout=min(hedge_delay, _remaining())
                )
                if primary_task in done:
                    ok, text, detail = await _outcome(primary_task)
                    if ok:
                        result_text, winning_source, winning_model = text, "primary", primary_model
                    else:
                        # R3-07-01: Primärfehler (inkl. dispatcher_blocked) darf
                        # NIEMALS ungefiltert durchgeworfen werden — Fallback.
                        hedge_triggered = True
                        fallback_task = asyncio.create_task(_run_fallback())
                        ok_fb, text_fb, detail_fb = await _outcome(fallback_task)
                        if ok_fb:
                            result_text = text_fb
                            winning_source, winning_model = "hedged_fallback", fallback_model
                        else:
                            error_code = "FALLBACK_FAILED"
                            error_detail = f"primary={detail}; fallback={detail_fb}"
                else:
                    hedge_triggered = True
                    fallback_task = asyncio.create_task(_run_fallback())
                    while time.monotonic() < deadline:
                        done_race, _pending_race = await asyncio.wait(
                            {primary_task, fallback_task},
                            timeout=_remaining(), return_when=asyncio.FIRST_COMPLETED,
                        )
                        # R3-07-01: nur ERFOLGREICHE Tasks sind Kandidaten.
                        successes = []
                        for task in done_race:
                            ok, text, _detail = await _outcome(task)
                            if ok:
                                successes.append((task, text))
                        if successes:
                            winner, result_text = successes[0]
                            if winner is fallback_task:
                                winning_source, winning_model = "hedged_fallback", fallback_model
                            else:
                                winning_source, winning_model = "primary", primary_model
                            break
                        if primary_task.done() and fallback_task.done():
                            p_ok, _p_text, p_detail = await _outcome(primary_task)
                            f_ok, _f_text, f_detail = await _outcome(fallback_task)
                            error_code = "PRIMARY_AND_FALLBACK_FAILED"
                            error_detail = f"primary={p_detail}; fallback={f_detail}"
                            break
                    else:
                        error_code = "HEDGE_TIMEOUT"
                        error_detail = f"kein erfolgreicher Call innerhalb {max_seconds:g}s"
        finally:
            # R3-07-01: keine Zombie-Coroutines nach Erfolg/Fehler/Timeout.
            for maybe_task in (primary_task, fallback_task):
                if maybe_task is not None and not maybe_task.done():
                    maybe_task.cancel()
            await asyncio.gather(
                *(t for t in (primary_task, fallback_task) if t is not None),
                return_exceptions=True,
            )

        total_ms = round((time.perf_counter() - t0) * 1000, 2)
        now_iso = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        status = "success" if result_text.strip() else "failed"
        if status == "failed" and not error_code:
            error_code = "NO_SUCCESSFUL_RESPONSE"

        def _persist_hedge():
            with sqlite3.connect(DB_PATH, timeout=15.0, factory=_ArchonClosingConn) as conn:
                conn.execute("""
                    INSERT INTO speculative_hedge_logs
                    (call_id, primary_model, fallback_model, hedge_triggered, winning_source,
                     winning_model, total_latency_ms, hedge_delay_seconds, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (
                    call_id, primary_model, fallback_model, int(hedge_triggered),
                    winning_source, winning_model, total_ms, hedge_delay, now_iso
                ))
                conn.commit()

        try:
            await asyncio.to_thread(_persist_hedge)
        except Exception as persist_exc:
            # R3-07-01: Protokollierungsfehler darf das echte Ergebnis nicht
            # verschlucken oder als Erfolg ausgeben.
            logger.error("[Hedger] Hedge-Log %s nicht persistiert: %s", call_id, persist_exc)

        return {
            "call_id": call_id,
            "enabled": enabled,
            "status": status,
            "error_code": error_code,
            "error": error_detail,
            "demo_only": demo_only,
            "mode": mode,
            "hedge_triggered": hedge_triggered,
            "winning_source": winning_source,
            "winning_model": winning_model,
            "primary_model": primary_model,
            "fallback_model": fallback_model,
            "hedge_delay_seconds": hedge_delay,
            "total_latency_ms": total_ms,
            "response": result_text
        }

    def get_stats(self) -> Dict[str, Any]:
        cfg = _get_cfg()
        with sqlite3.connect(DB_PATH, timeout=15.0, factory=_ArchonClosingConn) as conn:
            row = conn.execute("""
                SELECT
                    COUNT(*) AS total_calls,
                    COALESCE(SUM(hedge_triggered), 0) AS total_hedges,
                    COALESCE(SUM(CASE WHEN winning_source = 'hedged_fallback' THEN 1 ELSE 0 END), 0) AS fallback_wins,
                    ROUND(COALESCE(AVG(total_latency_ms), 0), 2) AS avg_latency_ms
                FROM speculative_hedge_logs
            """).fetchone()
        return {
            "enabled": bool(cfg.get("enabled", True)),
            "hedge_delay_seconds": float(cfg.get("hedge_delay_seconds", 2.5)),
            "fallback_model": str(cfg.get("fallback_model", "deepseek/deepseek-chat")),
            "total_calls": row[0] if row else 0,
            "total_hedges_triggered": row[1] if row else 0,
            "fallback_wins": row[2] if row else 0,
            "avg_latency_ms": row[3] if row else 0.0
        }


speculative_hedger = SpeculativeHedger()
