"""P19: Import-Zyklen Teil 1 — trace_context & autonomy_settings als Layer-0-Blaetter.

Die beiden Basis-Module importieren ihre hoeheren Nachbarn nicht mehr; statt
Rueck-Importen registrieren die Aufrufer-Module kleine Callbacks beim eigenen
Import (Muster: ``warrant_registry.set_warrant_verifier``). Diese Datei haelt
drei Dinge fest:

1. AST-Gate: null ``Import``/``ImportFrom``-Knoten fuer die sechs Kanten —
   auch fuer Imports *innerhalb* von Funktionen (der Arch-Gate zaehlt beide).
2. Verhalten: registrierte Hooks werden wirklich aufgerufen.
3. Robustheit: ohne registrierten Hook darf nichts abstuerzen (No-Op).
"""

from __future__ import annotations

import ast
import sys
import types
from pathlib import Path
from typing import Any, Dict, List

import pytest

ROOT = Path(__file__).resolve().parents[1]

TRACE_CONTEXT = ROOT / "backend" / "trace_context.py"
AUTONOMY_SETTINGS = ROOT / "backend" / "autonomy_settings.py"

# Die sechs in P19 entfernten ausgehenden Kanten.
FORBIDDEN_EDGES: Dict[Path, frozenset[str]] = {
    TRACE_CONTEXT: frozenset(
        {"backend.metrics_collector", "backend.otel_tracer", "backend.trace_bridge"}
    ),
    AUTONOMY_SETTINGS: frozenset(
        {"backend.audit_log", "backend.context_compactor", "backend.privacy_router"}
    ),
}


def _matches(module: str, banned: frozenset[str]) -> bool:
    return any(module == b or module.startswith(b + ".") for b in banned)


def _forbidden_imports(path: Path) -> List[tuple[int, str]]:
    """Alle Import-Knoten (auch funktionslokale), die eine verbotene Kante bilden."""
    banned = FORBIDDEN_EDGES[path]
    tree = ast.parse(path.read_text(encoding="utf-8"))
    hits: List[tuple[int, str]] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.ImportFrom) and node.module and _matches(node.module, banned):
            hits.append((node.lineno, node.module))
        elif isinstance(node, ast.Import):
            hits.extend(
                (node.lineno, alias.name) for alias in node.names if _matches(alias.name, banned)
            )
    return hits


@pytest.mark.parametrize("path", sorted(FORBIDDEN_EDGES, key=str))
def test_layer0_modules_have_no_back_imports(path: Path) -> None:
    """AST-Beweis: die Layer-0-Blaetter importieren ihre Nachbarn nicht (auch nicht lazy)."""
    hits = _forbidden_imports(path)
    assert hits == [], f"{path.name} hat Rueck-Importe: {hits}"


@pytest.mark.parametrize("path", sorted(FORBIDDEN_EDGES, key=str))
def test_layer0_modules_import_without_higher_layers(path: Path) -> None:
    """Das Blatt bleibt importierbar, auch wenn die Nachbarn nie geladen werden."""
    import subprocess

    banned = sorted(FORBIDDEN_EDGES[path])
    module = f"backend.{path.stem}"
    # Nachbarn vorab in sys.modules blockieren: ein Import dort wuerde knallen.
    code = (
        "import sys\n"
        f"BLOCK = {banned!r}\n"
        "class _Block:\n"
        "    def find_module(self, name, path=None):\n"
        "        return self if name in BLOCK else None\n"
        "    def load_module(self, name):\n"
        "        raise AssertionError('Layer-0 importierte ' + name)\n"
        "sys.meta_path.insert(0, _Block())\n"
        f"import {module}\n"
        "print('ok')\n"
    )
    proc = subprocess.run(
        [sys.executable, "-c", code], cwd=str(ROOT), capture_output=True, text=True
    )
    assert "ok" in proc.stdout, proc.stderr


# --------------------------------------------------------------- Verhalten: Trace


@pytest.fixture
def fresh_trace_context(monkeypatch: pytest.MonkeyPatch):
    """Isoliert ``backend.trace_context``: alle Hook-Slots starten leer.

    Das Modul selbst wird NICHT neu geladen — ein Reload wuerde die bereits
    registrierten Referenzen in otel_tracer/metrics_collector/trace_bridge auf
    ein veraltetes Modul zeigen lassen und spaetere Testdateien vergiften.
    Die urspruengliche Verdrahtung wird nach dem Test wiederhergestellt.
    """
    import backend.trace_context as tc

    saved = dict(tc._HOOKS)
    tc._HOOKS.update({name: None for name in saved})
    yield tc
    tc._HOOKS.clear()
    tc._HOOKS.update(saved)


def test_error_sink_hook_receives_stage_and_exception(fresh_trace_context: Any) -> None:
    """note_local_trace_error reicht an den registrierten Sink weiter."""
    tc = fresh_trace_context
    seen: List[tuple[str, BaseException]] = []
    tc.register_trace_error_sink(lambda stage, exc: seen.append((stage, exc)))
    boom = RuntimeError("kaputt")
    tc.note_local_trace_error("stage-x", boom)
    assert seen == [("stage-x", boom)]


def test_error_sink_absent_does_not_raise(fresh_trace_context: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    """Ohne Sink bleibt der Hotpath still (kein Attribut-/Importfehler)."""
    tc = fresh_trace_context
    tc.register_trace_error_sink(None)
    monkeypatch.setitem(sys.modules, "backend.otel_tracer", None)
    tc.note_local_trace_error("stage-y", RuntimeError("egal"))  # darf nicht werfen


def test_span_hook_is_read_dynamically(fresh_trace_context: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    """Der Span-Slot liest das Modul-Global bei jedem Aufruf (kein Cache)."""
    tc = fresh_trace_context
    monkeypatch.setitem(sys.modules, "backend.otel_tracer", None)
    recorded: List[Any] = []

    class _Recorder:
        def record_span(self, trace_id, **kw):
            recorded.append(kw.get("name"))
            return kw.get("_span_id")

        def record_trace_exemplar(self, *a, **kw):
            return None

    first = _Recorder()
    tc.register_otel_span_hook(lambda: first)
    assert tc._span_sink() is first
    second = _Recorder()
    tc.register_otel_span_hook(lambda: second)
    assert tc._span_sink() is second, "Hook darf den Recorder nicht cachen"


def test_span_hook_falls_back_to_sys_modules_stub(fresh_trace_context: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    """Ohne Hook gewinnt ein gestubbtes backend.otel_tracer (Test-Isolation bleibt)."""
    tc = fresh_trace_context
    tc.register_otel_span_hook(None)
    stub = types.SimpleNamespace(tracer=object())
    monkeypatch.setitem(sys.modules, "backend.otel_tracer", stub)
    assert tc._span_sink() is stub.tracer


def test_bridge_hook_absent_yields_honest_missing(fresh_trace_context: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    """Ohne Uebersetzer bleibt die Korrelation ehrlich 'missing' statt erfunden."""
    tc = fresh_trace_context
    tc.register_trace_bridge_hook(None)
    monkeypatch.setitem(sys.modules, "backend.trace_bridge", None)
    exchange = tc._HopExchange("n8n", "a" * 32, "b" * 16, "")
    correlation = tc._read_inbound(exchange, {}, b"{}")
    assert correlation.as_dict() == {
        "verification": "missing", "source": "none", "correlation_id": "", "detail": ""
    }


def test_supported_hops_stay_in_sync_with_trace_bridge() -> None:
    """Die Kern-Konstante darf nicht von trace_bridge.SUPPORTED_HOPS abweichen."""
    import backend.trace_bridge as bridge
    import backend.trace_context as tc

    assert tc.SUPPORTED_HOPS == bridge.SUPPORTED_HOPS


# ----------------------------------------------------------- Verhalten: Autonomy


@pytest.fixture
def fresh_autonomy(monkeypatch: pytest.MonkeyPatch):
    """Isoliert ``backend.autonomy_settings``: alle Hook-Slots starten leer.

    Wie bei ``fresh_trace_context`` wird das Modul NICHT neu geladen. Die
    Aufrufer-Module (audit_log, context_compactor, privacy_router) halten
    Referenzen auf das Modulobjekt; ein Reload wuerde sie auf eine veraltete
    Instanz zeigen lassen und spaetere Testdateien vergiften.
    """
    import backend.autonomy_settings as aut

    saved = dict(aut._HOOKS)
    aut._HOOKS.clear()
    yield aut
    aut._HOOKS.clear()
    aut._HOOKS.update(saved)


def test_privacy_get_hook_feeds_zero_egress(fresh_autonomy: Any) -> None:
    """load_all_settings zieht die Governance-Werte aus dem registrierten Hook."""
    a = fresh_autonomy
    a.register_autonomy_hooks(privacy_get=lambda: {"zero_egress_strict": True})
    data = a.load_all_settings()
    assert data["zero_egress_governance"]["zero_egress_strict"] is True


def test_audit_enforced_hook_is_used(fresh_autonomy: Any) -> None:
    """Der Krypto-Wert kommt aus dem Hook, nicht aus einer Konstante."""
    a = fresh_autonomy
    a.register_autonomy_hooks(audit_enforced=lambda: False)
    assert a.is_sha256_dispatch_audit_enforced() is False
    a.register_autonomy_hooks(audit_enforced=lambda: True)
    assert a.is_sha256_dispatch_audit_enforced() is True


def test_audit_enforced_without_hook_fails_closed(fresh_autonomy: Any) -> None:
    """Ohne registrierten Kryptopfad gilt die GoBD-Invariante (True), nie 'aus'."""
    a = fresh_autonomy
    a.register_autonomy_hooks(audit_enforced=None)
    assert a.is_sha256_dispatch_audit_enforced() is True


def test_compactor_validate_hook_normalises_section(fresh_autonomy: Any) -> None:
    """save_autonomy_settings laesst den context_compactor-Block validieren."""
    a = fresh_autonomy
    a.register_autonomy_hooks(compactor_validate=lambda raw: {"validated": True, **raw})
    saved = a.save_autonomy_settings({"context_compactor": {"max_tokens": 7}})
    assert saved["context_compactor"]["validated"] is True


def test_privacy_save_hook_receives_governance(fresh_autonomy: Any) -> None:
    """Die Ruecksynchronisation laeuft ueber den Hook, nicht ueber einen Import."""
    a = fresh_autonomy
    seen: List[Dict[str, Any]] = []
    a.register_autonomy_hooks(
        privacy_save=lambda cfg, operator=None: seen.append({"cfg": cfg, "op": operator})
    )
    a.save_autonomy_settings({"zero_egress_governance": {"zero_egress_strict": True}})
    assert seen and seen[0]["op"] == "system_settings"
    assert "sha256_dispatch_audit_enforced" not in seen[0]["cfg"]


def test_no_hooks_still_loads_and_saves(fresh_autonomy: Any, tmp_path: Path) -> None:
    """Ohne jede Registrierung bleibt das Modul benutzbar (Layer-0-No-Op)."""
    a = fresh_autonomy
    a.register_autonomy_hooks(
        privacy_get=None, privacy_save=None, audit_enforced=None, compactor_validate=None
    )
    assert isinstance(a.load_all_settings(), dict)
    assert isinstance(a.save_autonomy_settings({"concurrency": {"max_concurrent_agents": 2}}), dict)


# ------------------------------------------------------- Verdrahtung: Registrierung


def test_modules_register_their_hooks_on_import(monkeypatch: pytest.MonkeyPatch) -> None:
    """Jede Gegenseite registriert beim Import — die Verdrahtung ist kein Zufall.

    Geprueft wird die *vorhandene* Verdrahtung, nicht ein Neu-Import: alle
    beteiligten Module sind beim Einsammeln dieser Datei ohnehin geladen.
    Frueher hat dieser Test die Module aus ``sys.modules`` geworfen und neu
    importiert — danach hielten andere Module (trace_log_filter, llm_kernel,
    delegation) noch Referenzen auf das *alte* Modulobjekt, waehrend neue
    Importe das neue bekamen. Kontext-Variablen wurden dann in die eine
    Instanz geschrieben und aus der anderen gelesen: spaetere Testdateien
    sahen leere trace_ids. Das Neu-Importieren entfaellt daher komplett.
    """
    import backend.audit_log  # noqa: F401  (registriert audit_enforced)
    import backend.autonomy_settings as a
    import backend.context_compactor  # noqa: F401  (registriert compactor_validate)
    import backend.metrics_collector  # noqa: F401  (ergaenzt record_trace_exemplar)
    import backend.otel_tracer  # noqa: F401  (registriert spans + error_sink)
    import backend.privacy_router  # noqa: F401  (registriert privacy_get/save)
    import backend.trace_bridge as bridge  # noqa: F401  (registriert bridge)
    import backend.trace_context as tc

    assert tc._HOOKS["spans"] is not None
    assert tc._HOOKS["error_sink"] is not None
    assert tc._HOOKS["bridge"] is bridge._kernel_bridge_hook
    assert a._HOOKS.get("audit_enforced") is not None
    assert a._HOOKS.get("privacy_get") is not None
    assert a._HOOKS.get("privacy_save") is not None
    assert a._HOOKS.get("compactor_validate") is not None
