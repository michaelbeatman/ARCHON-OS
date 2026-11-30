"""2b — App-Lifespan (Startup-/Shutdown-Pfad) aus main.py extrahiert.

Reine Extraktion: der Koerper von ``main._archon_lifespan`` (frueher Zeilen
764-813) ist 1:1 hierher gewandert. Alle stabilen Contracts bleiben PHYSISCH
in ``main.py`` und werden zur Aufrufzeit als Parameter uebergeben:

* ``_STARTUP_HOOKS`` + die 5 ``insert(0, ...)``-Stellen (Ausfuehrungsreihenfolge)
* ``_SHUTDOWN_HOOKS`` in ``reversed()``
* ``_FAIL_FAST_HOOKS`` (raise statt Log)
* ``_init_readiness_probe_table`` (D08/H-08-2: einmalig im Lifespan)

Dependency-Injection (S3): kein Modul-Level-Rueckimport nach ``main``. Der
Logger-Name bleibt bewusst ``archon_os`` (kein stiller Kanal-Wechsel, vgl. B9).
"""

from __future__ import annotations

import asyncio
import logging
import time
from contextlib import asynccontextmanager
from typing import Any, AsyncIterator, Callable, List, Set

logger = logging.getLogger("archon_os")

__all__ = ["lifespan_context"]

# D07-M7 / D10-F1e: Gesamtbudget fuer den kompletten Shutdown (Hooks +
# Liveness-Stop). Die Summe der Phasen (Drain 5 s, gather 10 s, Watchdog-Stopp
# bis ~10 s) braucht mehr als das alte 10-s-Budget.
_SHUTDOWN_BUDGET_SECONDS = 20.0
# D10-F1e: Einzelfenster je Hook, damit ein einzelner Hook nicht das gesamte
# Budget auffressen kann. Das alte 3-s-Fenster hat den inneren 10-s-gather,
# die 5-s-Drainphase und den Watchdog-Stopp abgeschnitten, waehrend die
# to_thread-Arbeit weiterlief (Use-after-close / unvollstaendiger Checkpoint).
_HOOK_TIMEOUT_SECONDS = 10.0
# D10-F1e: die drei kritischen Hook-Namen sind unabhaengig vom globalen
# Default auf mindestens 10 s festgelegt. `_hook_timeout_seconds` nimmt das
# Maximum, damit ein kleineres Globalsfenster (z. B. in Skalierungstests)
# diese Phasen nicht wieder kappt.
_HOOK_TIMEOUT_OVERRIDES_SECONDS = {
    "on_shutdown_graceful": 10.0,      # Drain 5 s + Checkpoint/WAL-Flush
    "_cancel_background_tasks": 10.0,  # asyncio.gather(..., timeout=10.0)
    "_stop_watchdog_daemon": 10.0,     # join + terminate + kill (~10 s)
}


def _hook_timeout_seconds(name: str) -> float:
    """D10-F1e: wirksames Einzelfenster eines Shutdown-Hooks in Sekunden."""
    return max(_HOOK_TIMEOUT_SECONDS, _HOOK_TIMEOUT_OVERRIDES_SECONDS.get(name, 0.0))

# D10-M7: die Hook-Liste kommt aus main.py (dort in REVERSED order gedacht).
# main.py gehoert nicht zu dieser Partition — die Reihenfolge-Korrektur
# "Background-Loops vor HTTP-Pool-Close" wird daher hier am Injektionspunkt
# erzwungen. Alle uebrigen Hooks behalten ihre relative Reihenfolge.
_LOOP_STOP_HOOK_NAMES = frozenset({
    "_cancel_background_tasks",
    "cancel_background_tasks",
})
_POOL_CLOSE_HOOK_NAMES = frozenset({
    "_close_all_http_clients",
    "_close_dispatcher_clients",
    "_close_proxy_clients",
    "close_all_http_clients",
    "close_dispatcher_clients",
    "close_proxy_clients",
})


def _order_shutdown_hooks(hooks: List[Any]) -> List[Any]:
    """D10-M7: Loop-Stop-Hooks vor Pool-Close-Hooks, sonst stabil."""
    ordered = list(hooks)
    loop_indices = {
        i for i, hook in enumerate(ordered)
        if getattr(hook, "__name__", repr(hook)) in _LOOP_STOP_HOOK_NAMES
    }
    if not loop_indices:
        return ordered
    pool_indices = [
        i for i, hook in enumerate(ordered)
        if getattr(hook, "__name__", repr(hook)) in _POOL_CLOSE_HOOK_NAMES
    ]
    if not pool_indices or min(loop_indices) < min(pool_indices):
        return ordered
    loop_hooks = [hook for i, hook in enumerate(ordered) if i in loop_indices]
    rest = [hook for i, hook in enumerate(ordered) if i not in loop_indices]
    insert_at = min(
        i for i, hook in enumerate(rest)
        if getattr(hook, "__name__", repr(hook)) in _POOL_CLOSE_HOOK_NAMES
    )
    return rest[:insert_at] + loop_hooks + rest[insert_at:]


def _audit_hook_timeout(name: str, duration_ms: float) -> None:
    """D10-M7: Hook-Timeout auch ins cancel_failed-Audit spiegeln."""
    try:
        from archon.services.background_loops import _record_failed_cancel

        _record_failed_cancel(
            f"shutdown_hook:{name}",
            f"timeout_after_{duration_ms:.1f}ms: hook_still_running",
        )
    except Exception as exc:
        # Ein Audit-Fehler darf den Shutdown nicht erneut blockieren.
        logger.error(
            "[Lifespan] Cancel-Failed-Audit fuer Hook '%s' fehlgeschlagen: %s",
            name, exc,
        )


def _shutdown_hook_audit_status(result: Any) -> str:
    """I3: Audit-Status aus dem echten ``execute_graceful_shutdown()``-Ergebnis.

    Der Hook liefert {"status": "shutdown_ready" | "degraded" | "error", ...}.
    Frueher wurde sein Rueckgabewert verworfen und jede zurueckgekehrte
    Koroutine pauschal als "ok" quittiert — ein fehlgeschlagener WAL-Flush
    blieb im Audit unsichtbar. Nur Ergebnisse mit den charakteristischen
    Coordinator-Schluesseln werden als Shutdown-Status interpretiert;
    unbekannte/teilweise Status werden fail-closed als "degraded" gemeldet.
    """
    if not isinstance(result, dict):
        return "ok"
    # D07/HIGH: on_shutdown_graceful() liefert bei einer Exception
    # {"status": "error", "error": ...} — ohne die Coordinator-Schluessel.
    # Der alte Schluessel-Check sah das nicht und schrieb shutdown_hook/status=ok
    # in die signierte Kette. Terminale Fehler immer zuerst pruefen.
    status = str(result.get("status") or "").strip().lower()
    if status in ("error", "cancelled", "incomplete", "failed", "aborted"):
        return "error"
    if not {"draining", "checkpoints_created", "wal_flush"}.intersection(result):
        return "ok"
    if status == "shutdown_ready":
        return "ok"
    if status == "error":
        return "error"
    return "degraded"


def _audit_shutdown_hook(name: str, status: str, duration_ms: float) -> None:
    """D07-M7: Hook-Name und Dauer im signierten Pflicht-Audit festhalten."""
    from backend.audit_log import _is_audit_strict, _require_audit_event

    try:
        _require_audit_event(
            category="shutdown",
            action="shutdown_hook",
            agent_id="system",
            payload={
                "hook": name,
                "status": status,
                "duration_ms": round(duration_ms, 3),
                "ts": time.time(),
            },
        )
    except RuntimeError:
        if _is_audit_strict():
            raise
        logger.error("[Lifespan] Shutdown-Hook-Audit fehlgeschlagen: %s", name)


@asynccontextmanager
async def lifespan_context(
    *,
    startup_hooks: List[Any],
    shutdown_hooks: List[Any],
    fail_fast_hooks: Set[str],
    init_readiness_probe_table: Callable[[], None],
) -> AsyncIterator[None]:
    """Einziger geordneter Startup/Shutdown-Pfad der App.

    Fail-Fast-Hooks raisen (Start bricht ab); alle uebrigen Hook-Fehler werden
    nur geloggt. Shutdown laeuft in ``reversed()`` (mit der D10-M7-Korrektur
    Loops vor Pools) und ist durch ``finally`` auch bei GeneratorExit/
    Exceptions garantiert.
    """
    try:
        from backend.loop_liveness import start_loop_heartbeat, stop_loop_heartbeat

        await start_loop_heartbeat()
    except Exception as _ll_start_err:
        stop_loop_heartbeat = None  # type: ignore[assignment]
        logger.warning(f"[Lifespan] Loop-Liveness-Start fehlgeschlagen: {_ll_start_err}")

    # D08/H-08-2: die Readiness-Schreibprobe wird EINMAL im Lifespan angelegt,
    # nicht bei jedem Healthcheck-Scrape (vorher CREATE TABLE pro /readyz).
    try:
        await asyncio.to_thread(init_readiness_probe_table)
    except Exception as _probe_err:
        # Kein Fail-Fast: /readyz meldet den Fehler ueber _readiness_sync_checks.
        logger.warning(f"[Lifespan] Readiness-Probe-Tabelle nicht anlegbar: {_probe_err}")

    for hook in list(startup_hooks):
        name = getattr(hook, "__name__", repr(hook))
        try:
            if asyncio.iscoroutinefunction(hook):
                await hook()
            else:
                result = await asyncio.to_thread(hook)
                if asyncio.iscoroutine(result):
                    await result
        except Exception as e:  # ein defekter Hook darf den Start nicht kippen
            # KRITISCH: der Router-Health-Hook ist KEIN normaler Hook — sein
            # Scheitern muss den Start abbrechen (sonst 404 bei healthy /health).
            if name in fail_fast_hooks:
                logger.error(f"[Lifespan] KRITISCH: {e}")
                raise
            logger.warning(f"[Lifespan] Startup-Hook '{name}' fehlgeschlagen: {e}")

    try:
        yield
    finally:
        # D07-M7: ein haengender Hook darf den Prozess nicht unbegrenzt
        # blockieren. Ein einziges Budget gilt fuer ALLE Hooks; der
        # Liveness-Stop laeuft in einem inneren finally immer weiter.
        _deadline = time.monotonic() + _SHUTDOWN_BUDGET_SECONDS
        try:
            # D10-M7: main.py registriert die Pools VOR den Loops; reversed()
            # wuerde daher die Pools zuerst schliessen. Am Injektionspunkt
            # korrigieren (Loops zuerst), ohne main.py anzufassen.
            for hook in _order_shutdown_hooks(list(reversed(shutdown_hooks))):
                name = getattr(hook, "__name__", repr(hook))
                _started = time.monotonic()
                _remaining = _deadline - time.monotonic()
                if _remaining <= 0:
                    logger.error(f"[Lifespan] Shutdown-Budget erschöpft — Hook '{name}' übersprungen")
                    _audit_shutdown_hook(name, "budget_exhausted", 0.0)
                    continue
                try:
                    if asyncio.iscoroutinefunction(hook):
                        _awaited = hook()
                    else:

                        def _invoke() -> Any:
                            result = hook()
                            return result if asyncio.iscoroutine(result) else None

                        _awaited = asyncio.to_thread(_invoke)
                    # D10-M7: Gesamt- UND Einzelfenster; bei to_thread laeuft
                    # der Worker-Thread weiter, der Shutdown wartet nicht mehr.
                    _result = await asyncio.wait_for(
                        _awaited, timeout=min(_remaining, _hook_timeout_seconds(name))
                    )
                    _audit_shutdown_hook(
                        name,
                        _shutdown_hook_audit_status(_result),
                        (time.monotonic() - _started) * 1000.0,
                    )
                except asyncio.TimeoutError as e:
                    _duration_ms = (time.monotonic() - _started) * 1000.0
                    logger.error(
                        f"[Lifespan] Shutdown-Hook '{name}' Timeout nach {_duration_ms:.0f}ms"
                    )
                    # Statusformat aus W3 beibehalten (bestehende Tests),
                    # zusaetzlich cancel_failed-Audit laut D10-M7.
                    _audit_shutdown_hook(
                        name, f"failed: {type(e).__name__}", _duration_ms
                    )
                    _audit_hook_timeout(name, _duration_ms)
                except Exception as e:
                    _duration_ms = (time.monotonic() - _started) * 1000.0
                    logger.error(f"[Lifespan] Shutdown-Hook '{name}' fehlgeschlagen: {e}")
                    _audit_shutdown_hook(
                        name, f"failed: {type(e).__name__}", _duration_ms
                    )
        finally:
            if stop_loop_heartbeat is not None:
                try:
                    # Der Stop darf NIE entfallen (finally immer ausfuehren).
                    # Ist das Hook-Budget aufgebraucht, bekommt er eine kleine
                    # eigene Restfrist statt still übersprungen zu werden.
                    _remaining = max(0.05, _deadline - time.monotonic())
                    await asyncio.wait_for(stop_loop_heartbeat(), timeout=_remaining)
                except Exception as _ll_stop_err:
                    logger.warning(f"[Lifespan] Loop-Liveness-Stop fehlgeschlagen: {_ll_stop_err}")
