r"""Test-DB-Isolation (W6) — standardmäßig AN (fail-closed).

Problem: pytest (Windows-Host) und der laufende ARCHON-OS-Container (Linux)
schreiben bei Bind-Mounts gleichzeitig WAL auf dieselben Dateien unter
``./data/*.db``. Am 23.11.2026 führte das zu einer korrumpierten
``data/memory.db``.

Lösung: ``backend.db_paths.APP_DATA_DIR`` (und damit der gesamte DB-Resolver
inkl. Tenant-Isolation) zeigt auf ein frisches temporäres Verzeichnis. Der
Container greift weiterhin auf das echte ``./data`` zu — es gibt keinen
Konflikt mehr.

Die Isolation ist ABSICHTLICH fail-closed: ein einfaches ``pytest tests/``
darf niemals still auf der Produktiv-DB landen. Nur Tests, die nachweislich
Produktivdaten brauchen, dürfen mit ``ARCHON_TEST_DB_ISOLATION=0`` explizit
opt-outen (siehe Warnung unten).

Das muss VOR dem Import von App-Modulen passieren; conftest wird von pytest
vor der Test-Kollektion geladen.

Aufruf:  python -m pytest tests/ -q          # isoliert (Default)
         $env:ARCHON_TEST_DB_ISOLATION=0     # nur mit explizitem Opt-out
"""

import atexit
import json
import os
import shutil
import sys
import tempfile
from pathlib import Path
from typing import Any, Dict

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from utils.runtime_files import seed_runtime_files  # noqa: E402

# Frischer Checkout (CI): Organigramm & Co. liegen nur als Vorlage im Repo.
seed_runtime_files(str(ROOT))

# main._assert_audit_hmac() ist jetzt fail-closed, sobald HMAC-Bloecke in der
# (dev-)DB existieren. Tests brauchen einen deterministischen, nicht-echten
# Key — sonst bricht der App-Lifespan beim ersten Test-Client ab.
os.environ.setdefault("ARCHON_AUDIT_HMAC_KEY", "test-only-" + "a" * 64)

# Der ERP-Bereich ruht ab Werk (M150). Sein Code bleibt erhalten und getestet;
# den Ruhezustand prueft tests/test_erp_ruht.py.
os.environ.setdefault("ARCHON_ENABLED_MODULES", "erp_alpha")

# /mcp nimmt nur lokale Hostnamen an; der TestClient meldet sich als "testserver".
os.environ.setdefault("ARCHON_MCP_ALLOWED_HOSTS", "testserver")

# Ein aeusserer Trace-Kontext (CI-Runner, Agenten-Shell) wuerde sonst in jeden
# Test hineinlaufen und die erwarteten IDs ueberschreiben.
for _trace_var in ("TRACEPARENT", "TRACESTATE"):
    os.environ.pop(_trace_var, None)


@pytest.fixture(autouse=True)
def _reset_trace_context():
    """Jeder Test beginnt ohne Trace: ``start_trace()`` wirkt sonst im naechsten nach."""
    from backend import trace_context as tc

    tc._current_trace.set("")
    tc._current_span.set("")
    tc._current_tracestate.set("")
    tc._current_sampled.set(None)
    tc._outbound_hop_parents.set({})
    yield


@pytest.fixture(autouse=True)
def _reset_provider_breaker():
    """Fehlversuche anderer Tests duerfen einen Anbieter nicht fuer den naechsten sperren."""
    from backend.provider_circuit_breaker import provider_breaker

    provider_breaker._state.clear()
    yield


@pytest.fixture(scope="session", autouse=True)
def _ensure_eu_ai_act_inventory():
    """Das Inventar ist eine erzeugte, nicht versionierte Datei.

    Mehrere Tests lesen sie direkt. In einer frischen Kopie gab es sie nur,
    wenn zufaellig vorher ein anderer Test die App gestartet hatte.
    """
    from backend.eu_ai_act_inventory import INVENTORY_FILE, EUAIActInventoryManager

    if not os.path.exists(INVENTORY_FILE):
        os.makedirs(os.path.dirname(INVENTORY_FILE), exist_ok=True)
        EUAIActInventoryManager().generate_inventory(save=True)
    yield


@pytest.fixture(autouse=True)
def _restore_profile_ssot_from_test_artifact():
    """Haelt die Profil-SSOT waehrend der Suite bei 72 kanonischen Profilen.

    Der R3-F1-Negativtest ruft ``profiles_service.save_profile()`` mit einem
    synthetischen ``r3f1-profile`` auf; der Produktivschreiber landet dabei im
    repo-lokalen ``agent_profiles.json`` statt im Test-Tempdir. Ohne Aufraeumen
    sieht der spaeter laufende F6-Drift-Gate 73 Profile und wird rot. Wir
    restaurieren NUR dann den exakten Originalbytesstand, wenn der einzige
    Unterschied das Synthetic-Profile ist — echte fremde Aenderungen bleiben
    unangetastet (kein Gate-Relax, kein Revert anderer Tests).
    """
    watched = (ROOT / "agent_profiles.json", ROOT / "roles.json")
    before: Dict[Path, bytes] = {}
    for path in watched:
        if path.is_file():
            before[path] = path.read_bytes()
    yield
    for path, original in before.items():
        try:
            current = path.read_bytes()
            if current == original or b"r3f1-profile" not in current:
                continue
            original_data = json.loads(original.decode("utf-8"))
            current_data = json.loads(current.decode("utf-8"))

            def strip(rows):
                return [
                    row for row in rows
                    if not (isinstance(row, dict) and row.get("id") == "r3f1-profile")
                ]

            if strip(original_data) != strip(current_data):
                continue  # fremde Aenderung — nicht revertieren
            path.write_bytes(original)
        except Exception:
            continue
    cache = ROOT / ".hermes" / "profiles" / "r3f1-profile"
    if cache.is_dir():
        shutil.rmtree(cache, ignore_errors=True)


_MISSING = object()


@pytest.fixture(autouse=True)
def _restore_audit_and_db_path_globals():
    """Pro-Test-Isolation fuer den audit_log-Singleton und den DB-Resolver.

    A/B-Beleg (F11): ``tests/test_m69_policy_as_code.py`` legt mit
    ``monkeypatch.setattr(chained_audit_log, "db_path", tmp_db)`` eine Test-DB
    um und ruft ``_init_db()``. Dabei wird ``chained_audit_log.cols`` aus dem
    *neuen* Schema gecacht. monkeypatch stellt danach nur ``db_path`` wieder
    her, nicht ``cols``: der naechste ``record_event()`` schreibt in die
    alte DB, deren Spalte ``payload`` NOT NULL ist, laesst sie aber aus dem
    INSERT weg -> ``sqlite3.IntegrityError: NOT NULL constraint failed:
    audit_log.payload``. Das war die Ursache der meisten Baseline-Roten
    (isoliert gruen, in der vollen Suite rot). Wir snapshotten die relevanten
    Modul-/Singleton-Globals vor und stellen sie nach JEDEM Test wieder her —
    ohne Skip, ohne Gate-Lockerung, ohne fremde Aenderungen zu reverieren.
    """
    from backend import audit_log as al
    from backend import db_paths

    singleton = al.chained_audit_log
    singleton_state = {
        key: getattr(singleton, key, _MISSING) for key in ("db_path", "cols")
    }
    module_state = {
        al: {"DB_PATH": al.DB_PATH, "chained_audit_log": singleton},
        db_paths: {
            "APP_DATA_DIR": db_paths.APP_DATA_DIR,
            "_RESOLVED_DB_CACHE": dict(db_paths._RESOLVED_DB_CACHE),
        },
    }
    yield
    for module, values in module_state.items():
        for key, value in values.items():
            setattr(module, key, value)
    for key, value in singleton_state.items():
        if value is _MISSING:
            if hasattr(singleton, key):
                delattr(singleton, key)
        else:
            setattr(singleton, key, value)
    for key, cache in module_state[db_paths].items():
        if key == "_RESOLVED_DB_CACHE":
            db_paths._RESOLVED_DB_CACHE.clear()
            db_paths._RESOLVED_DB_CACHE.update(cache)


@pytest.fixture(autouse=True)
def _reset_graceful_shutdown_gate():
    """Test-Isolation fuer den zentralen Draining-Gate (P0, 23.11.2026).

    Einige Tests fahren die App ueber den Lifespan-Shutdown herunter; dabei
    ruft ``on_shutdown_graceful()`` den Singleton-Coordinator auf und laesst
    ihn im Draining-Zustand. Seit ``main._spawn_background()`` das Gate
    ``can_start_task()`` wirklich auswertet, wuerde dieser Zustand in den
    naechsten Test hineinwirken und dort Background-Tasks blockieren.
    """
    try:
        from backend.graceful_shutdown_coordinator import graceful_shutdown_coordinator as _coord

        if _coord.is_draining:
            _coord.cancel_draining()
    except Exception:
        pass
    yield
    try:
        from backend.graceful_shutdown_coordinator import graceful_shutdown_coordinator as _coord

        if _coord.is_draining:
            _coord.cancel_draining()
    except Exception:
        pass


_TEST_ADMIN_USER: Dict[str, Any] = {
    "id": "usr_test_admin",
    "username": "test-actor",
    "display_name": "Test Admin",
    "role": "admin",
    "permissions": ["*"],
    "is_service": False,
    "auth_enabled": False,
}


@pytest.fixture
def admin_rbac_bypass(monkeypatch: pytest.MonkeyPatch) -> Dict[str, Any]:
    """Explizite (nicht-autouse) Fixture fuer Tests, die Fachlogik hinter
    fail-closed Auth-/RBAC-Guards pruefen.

    Patched sauber via ``monkeypatch`` (automatisches Teardown nach dem Test):
    - ``archon.routers._rbac`` (``_checker``, ``require_admin_or_503``,
      ``forbid_viewer_writes``, ``require_session_actor``)
    - ``archon.routers.auth`` (``get_current_user_from_request``, ``require_admin``)
    - ``backend.rbac_guards`` (``_GUARDS``-Registry und Modul-Wrapper)
    - ``backend.auth_service.auth_service.is_auth_enabled`` (fuer ``auth_gate``-Middleware)
    - bereits importiertes ``main``-Modul (inkl. ``app.dependency_overrides``)
    """
    from archon.routers import _rbac
    from archon.routers import auth as auth_router
    from backend import rbac_guards
    from backend.auth_service import auth_service

    def _allow_admin(_request: Any = None) -> None:
        return None

    def _allow_write(_request: Any = None) -> None:
        return None

    def _admin_user(_request: Any = None) -> Dict[str, Any]:
        return dict(_TEST_ADMIN_USER)

    def _session_actor(_request: Any = None) -> str:
        return "test-actor"

    orig_forbid_viewer_writes = _rbac.forbid_viewer_writes

    monkeypatch.setattr(_rbac, "_checker", _allow_admin)
    monkeypatch.setattr(_rbac, "require_admin_or_503", _allow_admin)
    monkeypatch.setattr(_rbac, "forbid_viewer_writes", _allow_write)
    monkeypatch.setattr(_rbac, "require_session_actor", _session_actor)

    monkeypatch.setattr(auth_router, "get_current_user_from_request", _admin_user)
    monkeypatch.setattr(auth_router, "require_admin", _admin_user)

    monkeypatch.setitem(rbac_guards._GUARDS, "require_admin_or_503", _allow_admin)
    monkeypatch.setitem(rbac_guards._GUARDS, "forbid_viewer_writes", _allow_write)
    monkeypatch.setitem(rbac_guards._GUARDS, "require_session_actor", _session_actor)
    monkeypatch.setitem(rbac_guards._GUARDS, "get_current_user_from_request", _admin_user)
    monkeypatch.setattr(rbac_guards, "require_admin_or_503", _allow_admin)
    monkeypatch.setattr(rbac_guards, "forbid_viewer_writes", _allow_write)
    monkeypatch.setattr(rbac_guards, "require_session_actor", _session_actor)
    monkeypatch.setattr(rbac_guards, "get_current_user_from_request", _admin_user)

    monkeypatch.setattr(auth_service, "is_auth_enabled", lambda: False)

    main_mod = sys.modules.get("main")
    if main_mod is not None:
        if hasattr(main_mod, "require_admin"):
            monkeypatch.setattr(main_mod, "require_admin", _admin_user)
        if hasattr(main_mod, "require_admin_or_503"):
            monkeypatch.setattr(main_mod, "require_admin_or_503", _allow_admin)
        if hasattr(main_mod, "get_current_user_from_request"):
            monkeypatch.setattr(main_mod, "get_current_user_from_request", _admin_user)
        app_obj = getattr(main_mod, "app", None)
        dep_overrides = getattr(app_obj, "dependency_overrides", None)
        if isinstance(dep_overrides, dict):
            monkeypatch.setitem(dep_overrides, orig_forbid_viewer_writes, _allow_write)

    return dict(_TEST_ADMIN_USER)


# Datenschutzmodus der Testlaeufe: der ausgelieferte Stand, nie der des Betreibers.
_TEST_PRIVACY = {
    "zero_egress_strict": False,
    "sensitive_local_routing": True,
    "hard_block_on_local_offline": True,
    "block_crm_erp_prefetch_on_cloud": True,
    "fallback_to_eu": False,
}
_TEST_GOVERNANCE = {
    **_TEST_PRIVACY,
    "sensitive_local_routing": False,
    "hard_block_on_local_offline": False,
    "allow_operator_disable": True,
}


@pytest.fixture(scope="session", autouse=True)
def _einstellungen_nur_als_kopie(tmp_path_factory: pytest.TempPathFactory):
    """Tests lesen und schreiben Kopien der Einstellungen, nie die echten Dateien.

    Vorher schalteten Testlaeufe den Datenschutzmodus in der echten
    ``settings.json`` um, und Tests wurden je nach Einstellung des Betreibers rot.
    """
    from archon.core import permissions
    from backend import autonomy_settings, privacy_router, prompt_registry

    ordner = tmp_path_factory.mktemp("einstellungen")

    settings = json.loads((ROOT / "settings.json").read_text(encoding="utf-8"))
    settings["privacy"] = {**(settings.get("privacy") or {}), "zero_egress": False}
    settings["zero_egress_governance"] = {
        **(settings.get("zero_egress_governance") or {}), **_TEST_GOVERNANCE,
    }
    settings_kopie = ordner / "settings.json"
    settings_kopie.write_text(json.dumps(settings, ensure_ascii=False, indent=2), encoding="utf-8")

    routing_echt = ROOT / "data" / "privacy_routing.json"
    routing = json.loads(routing_echt.read_text(encoding="utf-8")) if routing_echt.is_file() else {}
    routing_kopie = ordner / "privacy_routing.json"
    routing_kopie.write_text(
        json.dumps({**routing, **_TEST_PRIVACY}, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    profile_kopie = ordner / "agent_profiles.json"
    shutil.copyfile(ROOT / "agent_profiles.json", profile_kopie)

    gates_kopie = ordner / "permission_gates.json"
    gates_kopie.write_text('{"gates": []}', encoding="utf-8")

    with pytest.MonkeyPatch.context() as mp:
        mp.setattr(permissions, "PERMISSION_GATES_FILE", str(gates_kopie))
        mp.setattr(autonomy_settings, "SETTINGS_FILE", str(settings_kopie))
        mp.setattr(privacy_router, "ROOT_SETTINGS_FILE", str(settings_kopie))
        mp.setattr(privacy_router, "PRIVACY_CFG_FILE", str(routing_kopie))
        mp.setattr(prompt_registry, "PROFILES_FILE", str(profile_kopie))
        yield


_FLAG = os.getenv("ARCHON_TEST_DB_ISOLATION", "").strip().lower()
_OPT_OUT = _FLAG in ("0", "false", "no", "off")

if _OPT_OUT:
    print(
        "[conftest] ACHTUNG: Test-DB-Isolation explizit DEAKTIVIERT — "
        "dieser Testlauf schreibt auf die echte ./data/*.db und kann bei "
        "laufendem Container WAL-Korruption verursachen.",
        file=sys.stderr,
    )
else:
    # tenant_context.py liest dieses Flag, um den ~/.hermes-Legacy-Kandidaten
    # zu ueberspringen. Ohne explizites Setzen wuerde ein isolierter Lauf
    # trotzdem Produktiv-Dateien aus ~/.hermes in das Temp-Verzeichnis kopieren.
    os.environ["ARCHON_TEST_DB_ISOLATION"] = "1"
    if not os.getenv("ARCHON_DATA_DIR"):
        _test_data_dir = tempfile.mkdtemp(prefix="archon_test_data_")
        os.environ["ARCHON_DATA_DIR"] = _test_data_dir
        atexit.register(lambda: shutil.rmtree(_test_data_dir, ignore_errors=True))
        print(f"[conftest] Test-DB-Isolation aktiv (Default): {_test_data_dir}")

    # Die Prozess-Locks liegen neben state.db, also ausserhalb von ARCHON_DATA_DIR.
    # Ohne Umlenkung warten Testlaeufe aufeinander und auf ein laufendes Archon.
    from backend import process_lock as _process_lock

    _process_lock._LOCK_DIR = os.environ["ARCHON_DATA_DIR"]
