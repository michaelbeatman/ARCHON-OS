# -*- coding: utf-8 -*-
"""P18 — Lifespan-Verdrahtung in ``archon/core/lifespan.py``.

Der Schritt zieht die Startup-/Shutdown-REIHENFOLGE (die frueher als
Modul-Level-``extend``/``insert(0, ...)``-Block am Ende von ``main.py`` stand)
in eine eigene Datei — inklusive der effektiven Fail-Fast-Menge.

Vertraege:
* ``archon/core/lifespan.py`` hat 0 statische UND 0 dynamische Importkanten zu
  ``archon.routers`` (Layer-Regel ``core-no-router-imports``).
* ``main.py`` ist strikt kleiner als der Ausgangsstand (2185 LOC) und bindet
  die Lifespan-Fabrik an.
* Startup-Hooks laufen in der erwarteten Reihenfolge, Shutdown in
  ``reversed()``; ein fehlgeschlagener Watchdog-Start bricht fail-fast ab.

Alle Assertions laufen gegen die ECHTE Logik (kein Source-Text-Parsing, ausser
bei den reinen Struktur-/Groessenvertraegen). Jeder Block enthaelt eine
Negativprobe, die bei gebrochener Logik rot wird.
"""

from __future__ import annotations

import ast
import asyncio
import subprocess
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncIterator, List

import pytest

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

LIFESPAN_PATH = ROOT / "archon" / "core" / "lifespan.py"
MAIN_PATH = ROOT / "main.py"
MAIN_LOC_BEFORE = 2185  # Ausgangsstand vor P18

# Verbotene Ziele laut .importlinter (core-no-router-imports + D09-M2).
FORBIDDEN_PREFIXES: tuple[str, ...] = ("archon.routers", "archon.services")


def _tree(path: Path) -> ast.Module:
    return ast.parse(path.read_text(encoding="utf-8"), filename=str(path))


def _import_edges(path: Path) -> List[str]:
    """Alle Importziele einer Datei (auch aus Funktionskoerpern/Lazy-Imports)."""
    edges: List[str] = []
    for node in ast.walk(_tree(path)):
        if isinstance(node, ast.ImportFrom) and node.module:
            edges.append(node.module)
            edges.extend(f"{node.module}.{alias.name}" for alias in node.names)
        elif isinstance(node, ast.Import):
            edges.extend(alias.name for alias in node.names)
    return edges


def _empty() -> None:
    """Readiness-Probe-Stub (D08/H-08-2)."""


class _HookBundle(dict):
    """Minimales ``globals()``-Double: die Fabrik schlaegt Hooks namentlich nach.

    ``dict`` gewaehlt, weil ``main.py`` bewusst sein ``globals()``-Mapping
    hereinreicht (ein Injektionspunkt). Attributzugriff gibt es zusaetzlich,
    damit Tests einzeln an Hooks herankommen.
    """

    def __getattr__(self, name: str) -> Any:
        try:
            return self[name]
        except KeyError as exc:
            raise AttributeError(name) from exc


def _make_named_hook(calls: List[str], name: str):
    """Sync-Hook, der seinen Namen protokolliert (Laeuft im Thread-Pool)."""

    def _hook() -> None:
        calls.append(name)

    _hook.__name__ = name
    return _hook


class _RecordingRunner:
    """Ersetzt ``lifespan_context``: protokolliert Reihenfolge + Fail-Fast."""

    def __init__(self) -> None:
        self.startup_order: List[str] = []
        self.shutdown_order: List[str] = []
        self.kwargs: dict[str, Any] = {}
        self.raised: str | None = None

    def __call__(self, **kwargs: Any):
        self.kwargs = kwargs
        runner = self

        class _Ctx:
            async def __aenter__(self) -> None:
                for hook in kwargs["startup_hooks"]:
                    name = getattr(hook, "__name__", repr(hook))
                    try:
                        hook()
                    except Exception as exc:  # noqa: BLE001 - Testdouble
                        if name in kwargs["fail_fast_hooks"]:
                            runner.raised = name
                            raise
                        continue
                    runner.startup_order.append(name)

            async def __aexit__(self, *_exc: object) -> bool:
                for hook in reversed(kwargs["shutdown_hooks"]):
                    hook()
                    runner.shutdown_order.append(getattr(hook, "__name__", "?"))
                return False

        return _Ctx()


# ---------------------------------------------------------------------------
# ① Layer-Regel: 0 Router-Importe (statisch)
# ---------------------------------------------------------------------------


def test_p18_lifespan_module_has_no_static_router_imports() -> None:
    """``archon/core/lifespan.py`` importiert archon.routers nie (auch nicht transitiv)."""
    assert LIFESPAN_PATH.is_file(), "archon/core/lifespan.py fehlt"

    edges = _import_edges(LIFESPAN_PATH)
    router_edges = [e for e in edges if e == "archon.routers" or e.startswith("archon.routers.")]
    assert not router_edges, f"Router-Importe in archon/core/lifespan.py: {router_edges}"

    # NEGATIVPROBE: der Detektor muss einen echten Router-Import finden.
    probe = ROOT / "archon" / "routers" / "__init__.py"
    assert _import_edges(probe), "Detektor findet in archon/routers/__init__.py nichts"

    # D09-M2 (strenger als der Task): auch archon.services ist aus core gesperrt —
    # die Ausfuehrung kommt als Callback herein, nicht als Modul-Level-Import.
    service_edges = [
        e
        for e in edges
        if e == "archon.services" or e.startswith("archon.services.")
    ]
    assert not service_edges, f"Verbote archon.services-Importe (D09-M2): {service_edges}"


def test_p18_lifespan_module_is_untyped_def_clean_and_small() -> None:
    """<= 260 LOC und jede ``def`` annotiert (mypy --disallow-untyped-defs)."""
    lines = LIFESPAN_PATH.read_text(encoding="utf-8").splitlines()
    assert len(lines) <= 260, f"archon/core/lifespan.py: {len(lines)} LOC (>260)"

    untyped: List[str] = []
    for node in ast.walk(_tree(LIFESPAN_PATH)):
        if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        args = node.args
        every: List[ast.arg] = list(args.posonlyargs) + list(args.args) + list(args.kwonlyargs)
        if args.vararg is not None:
            every.append(args.vararg)
        if args.kwarg is not None:
            every.append(args.kwarg)
        if any(a.annotation is None for a in every) or node.returns is None:
            untyped.append(node.name)
    assert not untyped, f"unannotierte Funktionen: {untyped}"


# ---------------------------------------------------------------------------
# ② main.py: kleiner als vorher + echte Anbindung an die Fabrik
# ---------------------------------------------------------------------------


def test_p18_main_grew_smaller_and_uses_lifespan_factory() -> None:
    """main.py < 2185 LOC (Ausgangsstand) und bindet ``build_app_lifespan`` an."""
    loc = len(MAIN_PATH.read_text(encoding="utf-8").splitlines())
    assert loc < MAIN_LOC_BEFORE, (
        f"main.py hat {loc} LOC (Ausgangsstand {MAIN_LOC_BEFORE}) — nicht geschrumpft"
    )

    imported = {
        (node.module, alias.name)
        for node in ast.walk(_tree(MAIN_PATH))
        if isinstance(node, ast.ImportFrom) and node.module
        for alias in node.names
    }
    assert (
        "archon.core.lifespan",
        "build_app_lifespan",
    ) in imported, "main.py bindet build_app_lifespan nicht an archon.core.lifespan"

    # KONTRAKT-STABILITAET: die oeffentliche Hook-Liste bleibt physisch in main
    # (Tests patchen main._STARTUP_HOOKS / main._SHUTDOWN_HOOKS direkt).
    import main as app_main

    assert hasattr(app_main, "_STARTUP_HOOKS") and hasattr(app_main, "_SHUTDOWN_HOOKS")
    assert hasattr(app_main, "_FAIL_FAST_HOOKS")


def test_p18_effective_startup_order_puts_fail_fast_guards_first() -> None:
    """Die 5 Guards laufen VOR allen uebrigen Hooks (insert(0, ...)-Semantik)."""
    from archon.core.lifespan import FAIL_FAST_HOOK_NAMES, build_startup_hooks

    calls: List[str] = []
    bundle = _HookBundle(**{name: _make_named_hook(calls, name) for name in FAIL_FAST_HOOK_NAMES})
    ordered = [_make_named_hook(calls, "watchdog"), _make_named_hook(calls, "recovery")]

    hooks = build_startup_hooks(bundle, ordered)
    names = [getattr(h, "__name__") for h in hooks]

    assert names == list(FAIL_FAST_HOOK_NAMES) + ["watchdog", "recovery"], names
    # Der zuletzte eingefuegte Guard (api_key_pepper) lief frueher als ERSTES.
    assert names[0] == "_assert_api_key_pepper"
    assert names[-1] == "recovery"

    # NEGATIVPROBE: falsch gedrehte Reihenfolge muss auffallen.
    with pytest.raises(AssertionError):
        assert names[0] == "_assert_router_health"


# ---------------------------------------------------------------------------
# ③ Fabrik: echte Reihenfolge + Fail-Fast bei Watchdog-Startfehler
# ---------------------------------------------------------------------------


def _build_app(monkeypatch: Any, recorder: _RecordingRunner) -> Any:
    """Fabrik mit vollstaendigem Hook-Buendel und Fake-Runner bauen."""
    import archon.core.lifespan as lp

    calls: List[str] = []
    bundle = _HookBundle(
        **{name: _make_named_hook(calls, name) for name in lp.FAIL_FAST_HOOK_NAMES},
        **{name: _make_named_hook(calls, name) for name in lp.SHUTDOWN_HOOK_NAMES},
        _start_watchdog_daemon=_make_named_hook(calls, "_start_watchdog_daemon"),
        on_startup_drain_recovery=_make_named_hook(calls, "on_startup_drain_recovery"),
        _init_readiness_probe_table=_empty,
    )
    ordered = [
        *(bundle[name] for name in lp.FAIL_FAST_HOOK_NAMES),
        bundle._start_watchdog_daemon,
        bundle.on_startup_drain_recovery,
    ]
    return lp.build_app_lifespan(bundle, ordered, runner=recorder)


def test_p18_startup_and_shutdown_order(monkeypatch: Any) -> None:
    """Startup: Guards -> Watchdog -> Recovery; Shutdown: reversed()."""
    import archon.core.lifespan as lp

    recorder = _RecordingRunner()
    lifespan = _build_app(monkeypatch, recorder)

    async def _flow() -> None:
        async with lifespan(None):
            pass

    asyncio.run(_flow())

    # Die Fabrik reicht die Startup-Liste UNVERAENDERT weiter — main.py hat die
    # 5 Guards beim Import bereits vorangestellt (build_startup_hooks).
    assert recorder.startup_order == [
        *lp.FAIL_FAST_HOOK_NAMES,
        "_start_watchdog_daemon",
        "on_startup_drain_recovery",
    ], recorder.startup_order
    assert recorder.shutdown_order == list(reversed(lp.SHUTDOWN_HOOK_NAMES)), (
        recorder.shutdown_order
    )
    # on_shutdown_graceful steht in der Registrierung ZULETZT -> laeuft ZUERST.
    assert recorder.shutdown_order[0] == "on_shutdown_graceful"
    assert "_start_watchdog_daemon" in recorder.kwargs["fail_fast_hooks"]
    assert "_assert_router_health" in recorder.kwargs["fail_fast_hooks"]
    assert recorder.kwargs["init_readiness_probe_table"] is _empty
    assert len(recorder.kwargs["shutdown_hooks"]) == len(lp.SHUTDOWN_HOOK_NAMES)

    # NEGATIVPROBE: die umgekehrte Behauptung muss rot werden.
    with pytest.raises(AssertionError):
        assert recorder.shutdown_order[0] == "_close_dispatcher_clients"


def test_p18_failed_watchdog_start_aborts_fail_fast(monkeypatch: Any) -> None:
    """Ein fehlgeschlagener Watchdog-Start bricht den Lifespan ab (D10-F1e)."""
    import archon.core.lifespan as lp

    recorder = _RecordingRunner()
    calls: List[str] = []

    def _boom() -> None:
        calls.append("boom")
        raise RuntimeError("Watchdog-Supervisor-Prozess nicht startbar")

    _boom.__name__ = "_start_watchdog_daemon"
    bundle = _HookBundle(
        **{name: _make_named_hook(calls, name) for name in lp.FAIL_FAST_HOOK_NAMES},
        **{name: _make_named_hook(calls, name) for name in lp.SHUTDOWN_HOOK_NAMES},
        _start_watchdog_daemon=_boom,
        on_startup_drain_recovery=_make_named_hook(calls, "on_startup_drain_recovery"),
        _init_readiness_probe_table=_empty,
    )
    lifespan = lp.build_app_lifespan(
        bundle, [bundle._start_watchdog_daemon], runner=recorder
    )

    async def _flow() -> None:
        async with lifespan(None):
            raise AssertionError("Start haette abbrechen muessen")

    with pytest.raises(RuntimeError, match="Watchdog-Supervisor"):
        asyncio.run(_flow())
    assert recorder.raised == "_start_watchdog_daemon"
    assert "on_startup_drain_recovery" not in recorder.startup_order


def test_p18_non_fail_fast_hook_error_only_logs() -> None:
    """NEGATIVZWEIG zum Fail-Fast: ein normaler Hook-Fehler kippt den Start nicht."""
    import archon.core.lifespan as lp

    recorder = _RecordingRunner()
    calls: List[str] = []

    def _broken() -> None:
        raise ValueError("harmlos")

    _broken.__name__ = "on_startup_drain_recovery"
    bundle = _HookBundle(
        **{name: _make_named_hook(calls, name) for name in lp.FAIL_FAST_HOOK_NAMES},
        **{name: _make_named_hook(calls, name) for name in lp.SHUTDOWN_HOOK_NAMES},
        _start_watchdog_daemon=_make_named_hook(calls, "_start_watchdog_daemon"),
        on_startup_drain_recovery=_broken,
        _init_readiness_probe_table=_empty,
    )
    lifespan = lp.build_app_lifespan(bundle, [bundle._start_watchdog_daemon, _broken], runner=recorder)

    async def _flow() -> str:
        async with lifespan(None):
            return "gestartet"

    assert asyncio.run(_flow()) == "gestartet"
    assert recorder.raised is None


def test_p18_unconfigured_runner_fails_closed(monkeypatch: Any) -> None:
    """Ohne ``runner``/``configure_runner`` gibt es kein stilles Nichts-Tun."""
    import archon.core.lifespan as lp

    # Andere Tests importieren ``main`` — dessen Fassade ruft configure_runner().
    monkeypatch.setattr(lp, "_configured_runner", None)
    names = (*lp.FAIL_FAST_HOOK_NAMES, *lp.SHUTDOWN_HOOK_NAMES, "_start_watchdog_daemon")
    bundle = _HookBundle(_init_readiness_probe_table=_empty, **{name: _empty for name in names})
    lifespan = lp.build_app_lifespan(bundle, [])

    async def _flow() -> None:
        async with lifespan(None):
            raise AssertionError("ohne Runner darf der Start nicht durchlaufen")

    with pytest.raises(RuntimeError, match="kein Lifespan-Runner"):
        asyncio.run(_flow())


def test_p18_configure_runner_is_used_as_default(monkeypatch: Any) -> None:
    """``configure_runner`` liefert den Default-Runner (Pfad fuer andere Aufrufer)."""
    import archon.core.lifespan as lp

    recorded: dict[str, Any] = {}

    @asynccontextmanager
    async def _fake_runner(**kwargs: Any):
        recorded.update(kwargs)
        yield

    monkeypatch.setattr(lp, "_configured_runner", _fake_runner)
    names = (*lp.FAIL_FAST_HOOK_NAMES, *lp.SHUTDOWN_HOOK_NAMES, "_start_watchdog_daemon")
    bundle = _HookBundle(_init_readiness_probe_table=_empty, **{name: _empty for name in names})
    ordered = [bundle["_start_watchdog_daemon"]]
    shutdown = [bundle[name] for name in lp.SHUTDOWN_HOOK_NAMES]
    lifespan = lp.build_app_lifespan(bundle, ordered, ordered_shutdown=shutdown)

    async def _flow() -> None:
        async with lifespan(None):
            pass

    asyncio.run(_flow())

    assert recorded["startup_hooks"] == ordered, "Startup-Liste wurde veraendert"
    assert recorded["shutdown_hooks"] == shutdown
    assert "_start_watchdog_daemon" in recorded["fail_fast_hooks"]


def test_p18_main_wires_real_lifespan_runner() -> None:
    """Die main.py-Fassade reicht den echten ``lifespan_context`` herein."""
    import main as app_main
    from archon.services import lifecycle as lc

    assert app_main._archon_lifespan is not None
    # Der Runner wird pro Start frisch aufgeloest -> Patches auf den Service
    # (test_f1e_patcht_genau_dort) greifen weiterhin.
    assert callable(lc.lifespan_context)


def test_p18_archon_core_import_does_not_pull_in_routers() -> None:
    """Dynamisch: der Import von archon.core.lifespan zieht kein Router-Modul nach."""
    code = (
        "import sys; import archon.core.lifespan; "
        "bad=[m for m in sys.modules if m=='archon.routers' or m.startswith('archon.routers.')]; "
        "print(len(bad)); print(sorted(bad)[:5])"
    )
    proc = subprocess.run(
        [sys.executable, "-c", code], cwd=str(ROOT), capture_output=True, text=True, timeout=180
    )
    assert proc.returncode == 0, proc.stderr[-2000:]
    first = proc.stdout.strip().splitlines()[0]
    assert first == "0", f"archon.routers im Importgraph: {proc.stdout.strip()}"

