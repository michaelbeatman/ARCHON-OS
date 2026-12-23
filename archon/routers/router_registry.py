"""P16/10-01 — Deklarative Registry der Standard-Router (aus ``main.py``).

Vorher standen 44 ``_register_router(app, _x_router, '_x_router')``-Aufrufe
ueber ~700 Zeilen ``main.py`` verstreut, jeweils zwischen ``configure()``-
Bloecken und direkten ``@app.get``-Endpunkten. Diese Registry macht daraus
eine EINZELNE, statisch pruefbare Liste.

Warum hier und nicht ``archon/core``?
    Der Contract ``core-no-router-imports`` (``.importlinter``, streng
    transitiv: ``allow_indirect_imports = false``) verbietet ``archon.core``
    jeden Import von ``archon.routers``. ``backend`` ist ebenfalls gesperrt
    (``backend-no-router-imports``). ``archon.routers`` ist die einzige
    Schicht, die beide Contracts unberuehrt laesst.

Warum ``importlib`` und keine Modul-Liste-Konstanten?
    Die Router-Module ziehen ``archon.services``/DB-Zugriffe nach; ein
    Modul-Ebenen-Import wuerde den fail-soft-Pfad zerstoeren (die 44 Aufrufe
    liegen in ``main.py`` in try/except-Bloecken, ``_ROUTER_LOAD_ERRORS``).
    ``importlib.import_module`` passiert ausschliesslich zur Aufrufzeit
    INNERHALB der Funktion — exakt wie vorher.

Warum keine ``pkgutil``-Wildcard?
    Ein ``iter_modules`` wuerde neue Router-Module still mitregistrieren und
    die Pfad-Praezedenz (INVARIANTS #7) unbemerkt kippen. Die Liste ist
    bewusst explizit und wird von ``tests/test_p16_router_registry.py``
    gegen die Datei-Landschaft gepinnt: jede Abweichung ist rot.

Reihenfolge = Vertrag:
    ``STANDARD_ROUTERS`` ist die exakte Quelltext-Reihenfolge der frueheren
    Aufrufe in ``main.py``. ``naked_router_order()`` (archon.routers) wird in
    dieser Reihenfolge gefuellt und ist in
    ``tests/test_d2_router_special_blocks.py::test_v10`` gepinnt.
"""

from __future__ import annotations

import importlib
from typing import Any, Callable, Dict, List, NamedTuple, Optional, Sequence, Tuple

__all__ = [
    "STANDARD_ROUTERS",
    "RouteSpec",
    "register_standard_routers",
    "registered_order",
]


class RouteSpec(NamedTuple):
    """Ein Standard-Router: Import-Modul, Alias und Protokoll-Name.

    ``alias`` ist der historische ``_x_router``-Name aus ``main.py``. Er
    bleibt der Protokoll-Name, weil ``naked_router_order()`` ihn pinnt.
    """

    module: str
    alias: str


#: Die 44 Standard-Router in ihrer urspruenglichen Registrierungsreihenfolge.
#: Quelle: ``main.py`` (Zeilen 1314, 1514-1553, 1640-2027 vor P16/10-01).
STANDARD_ROUTERS: Tuple[RouteSpec, ...] = (
    RouteSpec("archon.routers.telemetry", "_telemetry_router"),
    RouteSpec("archon.routers.core_settings", "_core_settings_router"),
    RouteSpec("archon.routers.oracle_seo", "_oracle_seo_router"),
    RouteSpec("archon.routers.theme", "_theme_router"),
    RouteSpec("archon.routers.docker_services", "_docker_services_router"),
    RouteSpec("archon.routers.agent_chat", "_agent_chat_router"),
    RouteSpec("archon.routers.gateway", "_gateway_router"),
    RouteSpec("archon.routers.watchdog", "_watchdog_router"),
    RouteSpec("archon.routers.quickchat", "_quickchat_router"),
    RouteSpec("archon.routers.ui", "_ui_router"),
    RouteSpec("archon.routers.context_meter", "_context_meter_router"),
    RouteSpec("archon.routers.brain", "_brain_router"),
    RouteSpec("archon.routers.notebooks", "_notebooks_router"),
    RouteSpec("archon.routers.telegram", "_telegram_router"),
    RouteSpec("archon.routers.decisions", "_decisions_router"),
    RouteSpec("archon.routers.hermes_ops", "_hermes_ops_router"),
    RouteSpec("archon.routers.chat", "_chat_router"),
    RouteSpec("archon.routers.guardian", "_guardian_router"),
    RouteSpec("archon.routers.hermes_config", "_hermes_config_router"),
    RouteSpec("archon.routers.context_help", "_context_help_router"),
    RouteSpec("archon.routers.usecase_catalog", "_usecase_catalog_router"),
    RouteSpec("archon.routers.auth", "_auth_router"),
    RouteSpec("archon.routers.marketplace", "_marketplace_router"),
    RouteSpec("archon.routers.memory_ops", "_memory_ops_router"),
    RouteSpec("archon.routers.email_settings", "_email_settings_router"),
    RouteSpec("archon.routers.security_scanner", "_security_scanner_router"),
    RouteSpec("archon.routers.research", "_research_router"),
    RouteSpec("archon.routers.updater", "_updater_router"),
    RouteSpec("archon.routers.documents", "_documents_router"),
    RouteSpec("archon.routers.deals", "_deals_router"),
    RouteSpec("archon.routers.vault", "_vault_router"),
    RouteSpec("archon.routers.kanban", "_kanban_router"),
    RouteSpec("archon.routers.v2_capabilities", "_v2_capabilities_router"),
    RouteSpec("archon.routers.content_machine", "_content_machine_router"),
    RouteSpec("archon.routers.containers", "_containers_router"),
    RouteSpec("archon.routers.container_ops", "_container_ops_router"),
    RouteSpec("archon.routers.hermes_proxy", "_hermes_proxy_router"),
    RouteSpec("archon.routers.hr", "_hr_router"),
    RouteSpec("archon.routers.prompts", "_prompts_router"),
    RouteSpec("archon.routers.proxies", "_proxies_router"),
    RouteSpec("archon.routers.inbox_tools", "_inbox_tools_router"),
    RouteSpec("archon.routers.resilience", "_resilience_router"),
    RouteSpec("archon.routers.mesh", "_mesh_router"),
    RouteSpec("archon.routers.autonomy_settings", "_autonomy_settings_router"),
)

# Aufruf-Zaehler: erlaubt Tests zu beweisen, dass die Funktion NICHT doppelt
# laeuft (doppelte ``include_router`` wuerden Pfade verdoppeln).
# Core-Hardening P2-6: Optionale Router werden ueber module_registry.is_module_enabled() gegatet.
# Der ERP-Bereich (``erp_alpha``) fehlt hier: seine Router sperren sich selbst ueber
# ``_module_gate.require_module``. ``hr`` gehoert nicht dazu, dort liegen Personalakte
# und SOUL der Agenten.
OPTIONAL_ROUTER_MODULE_MAP: Dict[str, str] = {
    "archon.routers.content_machine": "content_media_studio",
    "archon.routers.oracle_seo": "content_media_studio",
    "archon.routers.prompts": "prompt_studio",
    "archon.routers.marketplace": "squad_packs",
}

_REGISTERED_ORDER: List[str] = []


def registered_order() -> List[str]:
    """Kopie der in diesem Prozess registrierten Aliase (Diagnose/Tests)."""
    return list(_REGISTERED_ORDER)


def register_standard_routers(
    app: Any,
    *,
    on_load_error: Optional[Callable[[str], Any]] = None,
    record: Optional[Callable[[Any, Any, str], None]] = None,
) -> Dict[str, Any]:
    """Registriert alle 44 Standard-Router in ``STANDARD_ROUTERS``-Reihenfolge.

    Args:
        app: Die FastAPI-App.
        on_load_error: Callback fuer Ladefehler (main.py: ``_ROUTER_LOAD_ERRORS.append``).
            fail-soft: ein defekter Router wird uebersprungen, der Rest laeuft.
        record: Callback ``(app, router, alias)``, der die Registrierung
            protokolliert. main.py uebergibt ``archon.routers.register_router``,
            damit ``naked_router_order()`` gefuellt wird wie zuvor.

    Returns:
        ``{"registered": [...], "errors": [...]}`` — die tatsaechlich
        registrierten Aliase und die Fehlertexte (Praefix ``<alias>: ``).
    """
    registered: List[str] = []
    skipped: List[str] = []
    errors: List[str] = []
    try:
        from backend.module_registry import is_module_enabled
    except Exception:
        is_module_enabled = None  # type: ignore[assignment]

    for spec in STANDARD_ROUTERS:
        opt_mod = OPTIONAL_ROUTER_MODULE_MAP.get(spec.module)
        if opt_mod and is_module_enabled is not None and not is_module_enabled(opt_mod):
            skipped.append(spec.alias)
            continue
        try:
            module = importlib.import_module(spec.module)
            router = getattr(module, "router")
        except Exception as exc:  # fail-soft wie die frueheren try-Bloecke
            errors.append(f"{spec.alias}: {exc}")
            if on_load_error is not None:
                on_load_error(f"{spec.alias}: {exc}")
            continue
        if record is not None:
            record(app, router, spec.alias)
        else:
            app.include_router(router)
        registered.append(spec.alias)
    _REGISTERED_ORDER[:] = registered
    return {"registered": registered, "skipped": skipped, "errors": errors}
