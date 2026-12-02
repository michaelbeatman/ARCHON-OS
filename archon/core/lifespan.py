"""P18 — Lifespan-Registrierung (Startup-/Shutdown-Reihenfolge) aus main.py.

Diese Datei besitzt die *Verdrahtung* des App-Lifespans, die bisher als
Modul-Level-Code am Ende von ``main.py`` stand:

* die geordnete Start-Reihenfolge (inkl. der 5 Fail-Fast-Guards, die per
  ``insert(0, ...)`` VOR allen uebrigen Hooks landen),
* die Shutdown-Reihenfolge (von ``lifespan_context`` in ``reversed()``
  ausgefuehrt — ``on_shutdown_graceful`` steht deshalb bewusst ZULETZT),
* die effektive Fail-Fast-Menge (``fail_fast_hooks``) inkl. Watchdog-Hook,
* die Fabrik ``build_app_lifespan``, die daraus den ASGI-Lifespan baut.

Schicht-Regel (``.importlinter`` / D09-M2): ``archon.core`` darf WEDER
``archon.routers`` NOCH ``archon.services`` importieren — auch nicht transitiv
und nicht aus einem Funktionskoerper heraus. Diese Datei haelt deshalb
0 Router- UND 0 Service-Importe; die Ausfuehrung kommt als Callback
(``runner`` / ``configure_runner``) aus ``main.py`` herein.
"""

from __future__ import annotations

import logging
import time
from contextlib import AbstractAsyncContextManager, asynccontextmanager
from typing import Any, AsyncIterator, Callable, List, Mapping, Optional, Set

logger = logging.getLogger("archon_os")

__all__ = [
    "FAIL_FAST_HOOK_NAMES",
    "SHUTDOWN_HOOK_NAMES",
    "WATCHDOG_STARTUP_HOOK_NAME",
    "build_app_lifespan",
    "build_shutdown_hooks",
    "build_startup_hooks",
    "build_watchdog_stopper",
    "configure_runner",
    "effective_fail_fast_hooks",
]

# D10-F1e: der Watchdog-Supervisor ist kein optionaler Hook — nur sein Name
# verbindet hier die Verdrahtung, der Hook selbst (``_start_watchdog_daemon``)
# bleibt als Test-Patch-Ziel PHYSISCH in main.py.
WATCHDOG_STARTUP_HOOK_NAME = "_start_watchdog_daemon"

# KRITISCH (Audit 23.11.2026): Sicherheits-Hooks duerfen niemals nur geloggt
# werden. Ein fehlgeschlagener Router-Health- oder Audit-HMAC-Check muss den
# Start abbrechen — sonst laeuft die Anwendung mit faelschbarer Revisionskette
# bzw. still 404-enden Router weiter.
#
# Reihenfolge = Reihenfolge der frueheren ``insert(0, ...)``-Aufrufe: jeder
# insert schiebt NEU vorne ein, deshalb steht der zuletzt eingefuegte Guard
# (``_assert_api_key_pepper``) hier ZUERST und laeuft als erster.
FAIL_FAST_HOOK_NAMES: tuple[str, ...] = (
    "_assert_api_key_pepper",
    "_assert_auth_on_nonloopback_bind",
    "_assert_audit_integrity",
    "_assert_audit_hmac",
    "_assert_router_health",
)

# Registrierungsreihenfolge (wird in reversed() ausgefuehrt), Kommentar-Slots
# wie am bisherigen Ort beibehalten, damit die Absicht nicht verloren geht.
SHUTDOWN_HOOK_NAMES: tuple[str, ...] = (
    "_close_dispatcher_clients",     # reversed: zuletzt
    "_close_proxy_clients",          # F-054: Proxy-HTTP-Clients (id(loop))
    "_cancel_tracked_tasks",         # TaskRegistry-Cascades abbrechen
    "_stop_watchdog_daemon",         # Watchdog-Thread stoppen
    "_cancel_background_tasks",      # Hintergrund-Loops stoppen
    "_close_all_http_clients",       # reversed: frueh — HTTP-Pools vor Cancel
    "_m112_stop_anchor_worker",      # reversed: nach Drain — Anker stoppen
    "_stop_calendar_maintenance",    # C6 (07-04): Kalender-Wartung
    "on_shutdown_graceful",          # reversed: ZUERST — Drain & Checkpoint
)


def _hook_table(hooks: Any) -> Mapping[str, Any]:
    """Hook-Buendel normalisieren: Namespace ODER ``main.globals()``.

    ``main.py`` reicht bewusst sein ``globals()``-Dict herein (ein Injektions-
    punkt, kein 14-Zeilen-Buendel); der Nachschlag passiert hier. Weil erst
    beim ``build_*``-Aufruf gelesen wird, greifen Patches auf ``main`` weiter.
    """
    if isinstance(hooks, Mapping):
        return hooks
    return vars(hooks)


def _record_stop_failure(module: Any, reason: str) -> None:
    """``_WATCHDOG_STOP_FAILED`` der App fuellen (Liste lebt in background_loops)."""
    failed = getattr(module, "_WATCHDOG_STOP_FAILED", None)
    if failed is None:  # pragma: no cover - Verdrahtungsfehler
        return
    failed.append({"reason": reason, "ts": time.time()})


def build_watchdog_stopper(module: Any) -> Callable[[], None]:
    """Shutdown-Hook ``_stop_watchdog_daemon`` als Fabrik (P18).

    Das globale ``main.watchdog_runner`` bleibt die EINZIGE Quelle der Wahrheit:
    ``archon/routers/watchdog.py`` und ``archon/routers/container_ops.py`` lesen
    es live per ``getattr(app_main, "watchdog_runner", None)``, und
    ``tests/test_f1e_domain10_shutdown_watchdog.py`` patcht es. Der Stop-Hook
    darf es deshalb weder kopieren noch zwischenlagern — er liest und
    schreibt ausschliesslich ``module.watchdog_runner`` zur Laufzeit.

    ``module`` ist das App-Modul (``main``); es wird nur als Handle gehalten,
    kein Attribut wird vorab aufgeloest.
    """
    def _stop_watchdog_daemon() -> None:
        """Watchdog-Supervisor (Prozess ODER Thread) beim Shutdown verifiziert stoppen."""
        runner = getattr(module, "watchdog_runner", None)
        if runner is None:
            return
        module.watchdog_runner = None
        try:
            stopped = runner.stop()  # Event setzen + join + terminate/kill-Fallback
            if stopped is False:
                _record_stop_failure(module, "stop() returned False")
                logger.error(
                    "[Shutdown] Watchdog-Supervisor konnte nicht verifiziert gestoppt werden."
                )
        except Exception as exc:
            # F-042: frueher nur DEBUG -> der NameError im stop() war im
            # Produktivlog unsichtbar und der Thread lief beim Reload weiter.
            _record_stop_failure(module, str(exc))
            logger.error(
                f"[Shutdown] Watchdog-Stop fehlgeschlagen: {type(exc).__name__}: {exc}"
            )

    return _stop_watchdog_daemon


def _require(hooks: Any, name: str) -> Any:
    """Holt einen benannten Hook fail-closed (ein fehlender Guard ist ein Bug)."""
    table = _hook_table(hooks)
    try:
        return table[name]
    except KeyError as exc:  # pragma: no cover - Verdrahtungsfehler
        raise AttributeError(
            f"P18: Lifespan-Hook '{name}' fehlt im Hook-Buendel — main.py "
            "muss alle benannten Guards bereitstellen."
        ) from exc


def build_startup_hooks(hooks: Any, ordered_startup: List[Any]) -> List[Any]:
    """Effektive Startup-Reihenfolge: 5 Fail-Fast-Guards VOR allen Hooks.

    Semantik-Doppel der frueheren fuenf ``_STARTUP_HOOKS.insert(0, ...)``:
    die Guards stehen vorne, in umgekehrter Namen-Reihenfolge (siehe
    ``FAIL_FAST_HOOK_NAMES``), die uebrigen Hooks behalten ihre Reihenfolge.

    Diese Funktion ist die EINE Stelle, an der die ``insert(0, ...)``-Semantik
    noch existiert; ``main.py`` ruft sie beim Import genau einmal auf.
    """
    guards = [_require(hooks, name) for name in FAIL_FAST_HOOK_NAMES]
    return guards + list(ordered_startup)


def build_shutdown_hooks(hooks: Any) -> List[Any]:
    """Shutdown-Hooks in Registrierungs-Reihenfolge (``reversed()`` macht der Lifecycle)."""
    return [_require(hooks, name) for name in SHUTDOWN_HOOK_NAMES]


def effective_fail_fast_hooks(extra: Optional[Set[str]] = None) -> Set[str]:
    """Fail-Fast-Satz = 5 Audit-/Router-Guards + Watchdog-Hook (+ ``extra``).

    D10-F1e: der Watchdog-Supervisor ist kein optionaler Hook. Sein
    Startfehler muss den Lifespan abbrechen, damit ``restart:
    unless-stopped`` sofort greift.
    """
    result: Set[str] = set(FAIL_FAST_HOOK_NAMES)
    result.add(WATCHDOG_STARTUP_HOOK_NAME)
    if extra:
        result |= set(extra)
    return result


@asynccontextmanager
async def _unconfigured_lifespan_context(**_kwargs: Any) -> AsyncIterator[None]:
    """Notfall-Runner, wenn weder ``runner`` noch ``configure_runner()`` gesetzt ist.

    Bewusst KEIN Lazy-Import auf das Lifecycle-Modul: D09-M2 sperrt
    ``archon.core -> archon.services`` auch transitiv, also auch aus einem
    Funktionskoerper heraus. ``main.py`` registriert den echten Runner per
    ``configure_runner(lifespan_context)``.
    """
    raise RuntimeError(
        "P18: kein Lifespan-Runner konfiguriert — main.py muss "
        "configure_runner(lifespan_context) aufrufen."
    )
    yield  # pragma: no cover - macht die Funktion zum async-Generator


_configured_runner: Optional[Callable[..., Any]] = None


def configure_runner(runner: Callable[..., Any]) -> None:
    """Registriert den echten ``lifespan_context`` (Aufruf aus ``main.py``)."""
    global _configured_runner
    _configured_runner = runner


def build_app_lifespan(
    hooks: Any,
    ordered_startup: List[Any],
    *,
    runner: Optional[Callable[..., Any]] = None,
    ordered_shutdown: Optional[List[Any]] = None,
    extra_fail_fast: Optional[Set[str]] = None,
) -> Callable[[Any], AbstractAsyncContextManager[None]]:
    """Fabrik fuer den FastAPI-Lifespan (async-Generator, gleiche Form wie vorher).

    ``runner`` ist ``lifespan_context`` aus dem Lifecycle-Modul unter
    ``archon.services``, hereingereicht von ``main.py`` (Schicht-Regel: core
    importiert services nicht). Alle Patches auf
    ``archon.services.lifecycle.lifespan_context`` greifen unveraendert — der
    Aufrufer loest den Namen zur Aufrufzeit auf.

    ``ordered_startup``/``ordered_shutdown`` sind die EFFEKTIVEN Listen des
    Aufrufers (``main._STARTUP_HOOKS`` inkl. der 5 vorangestellten Guards bzw.
    ``main._SHUTDOWN_HOOKS`` in Registrierungs-Reihenfolge). ``main.py``
    reicht sie bei JEDEM Start frisch herein — Tests, die die Listen komplett
    ersetzen (``tests/test_d2b_lifespan_characterization.py``), wirken damit
    unveraendert. Ohne ``ordered_shutdown`` werden die Namen aus
    ``SHUTDOWN_HOOK_NAMES`` aufgeloest (Standalone-Aufruf).
    """
    startup = list(ordered_startup)
    if ordered_shutdown is not None:
        shutdown = list(ordered_shutdown)
    else:
        shutdown = build_shutdown_hooks(hooks)
    fail_fast = effective_fail_fast_hooks(extra_fail_fast)
    readiness = _require(hooks, "_init_readiness_probe_table")
    context_factory: Callable[..., Any] = runner or _configured_runner or _unconfigured_lifespan_context

    @asynccontextmanager
    async def _lifespan(_app_instance: Any) -> AsyncIterator[None]:
        # Bewusst ein async-Generator mit yield — gleiche Form, damit FastAPI
        # und die bestehenden Tests (``agen.__anext__()``) unveraendert laufen.
        async with context_factory(
            startup_hooks=startup,
            shutdown_hooks=shutdown,
            fail_fast_hooks=fail_fast,
            init_readiness_probe_table=readiness,
        ):
            yield

    return _lifespan
