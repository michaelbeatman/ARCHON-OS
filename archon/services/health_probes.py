"""Liveness-, Readiness- und Dependency-Probes (M3 aus main.py).

Reine Extraktion nach dem S3-Muster (Call-Time-Dependency-Injection):
* Kein Rueckimport auf ``main``.
* ``_DEPENDENCY_PROBE_CACHE``, ``_DEPENDENCY_PROBE_TTL`` und
  ``_READINESS_PROBE_READY`` werden in ``main.py`` als identische Objekte
  re-exportiert.
* Die ``@app.get("/livez")`` / ``"/readyz"`` / ``"/health"`` / ``"/metrics"``-
  Routen bleiben an exakt ihrer alten Position in ``main.py``.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import time
import urllib.request
from urllib.parse import urlsplit
from typing import Any, Callable, Dict, List, NamedTuple, Optional, Tuple

from fastapi.responses import JSONResponse

logger = logging.getLogger("archon_os")

_DEPENDENCY_PROBE_CACHE: Dict[str, Any] = {"ts": 0.0, "problems": []}
_DEPENDENCY_PROBE_TTL: float = 10.0
_READINESS_PROBE_READY: Dict[str, bool] = {"ok": False}
# R3-10-12: die gebündelten blockierenden Checks dürfen /readyz selbst nicht
# hängen lassen. 5 s ist die harte Obergrenze (Soll-Spezifikation D10/MED).
READINESS_SYNC_TIMEOUT_S = 5.0
# Die Modell-Liste von OmniRoute ist groesser als 1 MiB; ein zu kleines Limit
# meldete einen gesunden Dienst als Ausfall.
PROBE_MAX_BYTES = 8 * 1024 * 1024


def alertmanager_noop_status(
    bot_token: Optional[str] = None,
    chat_id: Optional[str] = None,
    *,
    require_delivery: Optional[bool] = None,
) -> Dict[str, Any]:
    """Macht den stillen no-op-Alertmanager sichtbar statt grün zu melden.

    Der Entrypoint in docker-compose.yml erzeugt bei fehlenden Telegram-
    Secrets bewusst eine no-op-Config (kein Crashloop). Solange
    ``ARCHON_ALERTMANAGER_REQUIRE_DELIVERY=1`` gilt, ist dieser Zustand
    ``degraded`` und erscheint in /readyz — ohne Secret-Werte zu verraten.
    """
    if require_delivery is None:
        require_delivery = os.getenv(
            "ARCHON_ALERTMANAGER_REQUIRE_DELIVERY", ""
        ).strip().lower() not in ("", "0", "false", "no", "off")
    token = os.getenv("TELEGRAM_BOT_TOKEN", "") if bot_token is None else bot_token
    chat = os.getenv("TELEGRAM_CHAT_ID", "") if chat_id is None else chat_id
    noop = not bool(str(token or "").strip()) or not bool(str(chat or "").strip())
    return {
        "noop": noop,
        "degraded": bool(noop and require_delivery),
        "delivery_required": bool(require_delivery),
        "detail": (
            "alertmanager_noop_receiver: Telegram-Secrets fehlen — Alarme werden nicht zugestellt"
            if noop else "alertmanager_delivery_configured"
        ),
    }


class HealthProbeDeps(NamedTuple):
    """Zur Aufrufzeit injizierte Readiness-Abhaengigkeiten aus main.py."""

    get_state_db: Callable[[], Any]
    router_load_errors: List[str]
    audit_compromised: Dict[str, Any]
    failed_cancels: List[Dict[str, Any]]
    watchdog_stop_failed: List[Dict[str, Any]]
    startup_recovery_failed: List[Dict[str, Any]]
    n8n_startup_status: Dict[str, Any]
    db_maintenance_status: Dict[str, Any]
    probe_external_dependency: Callable[[str, str], str]
    readiness_sync_checks: Callable[[], List[str]]


def _readiness_probe_targets() -> List[Tuple[str, str]]:
    """Konfigurierbare externe Probes (H-10-1/F043)."""
    raw = os.getenv("ARCHON_READINESS_PROBE_URLS")
    if raw is None:
        omniroute = os.getenv("OMNIROUTE_URL", "http://omniroute:20128/v1").rstrip("/")
        raw = f"omniroute={omniroute}/models"
    targets: List[Tuple[str, str]] = []
    for entry in raw.split(","):
        entry = entry.strip()
        if not entry:
            continue
        if "=" in entry:
            name, url = entry.split("=", 1)
        else:
            name, url = entry, entry
        name, url = name.strip() or url.strip(), url.strip()
        if url:
            targets.append((name, url))
    return targets


def _validate_probe_target_url(url: str) -> None:
    """D06/MED: nur http(s) ohne Credentials/Steuerzeichen und SSOT-zugelassene Ziele."""
    parts = urlsplit(url)
    if any(ord(ch) < 32 for ch in url):
        raise ValueError("Steuerzeichen in Probe-URL")
    if parts.username or parts.password:
        raise ValueError("Zugangsdaten in Probe-URL")
    from utils.egress_guard import check_target_url

    check_target_url(url)


def _probe_external_dependency(name: str, url: str) -> str:
    """Synchrone URL-Probe — ausschliesslich aus asyncio.to_thread gerufen.

    M8a/D12: HTTP 200 ohne Nutzlast, unparsebares JSON und eine leere
    ``data``-Liste auf ``/models`` sind KEIN Live-Nachweis. Die Probe liefert
    dann einen sichtbaren Problem-String, den ``run_readiness_check()`` zu
    HTTP 503 macht. D06/MED: die URL wird vor jedem Call gegen den
    Egress-Guard geprueft; der Transport folgt KEENEN Redirects.
    """
    try:
        _validate_probe_target_url(url)
    except Exception as exc:
        return f"{name}: probe_blocked: {type(exc).__name__}: {exc}"
    try:
        from utils.safe_http import safe_http_request

        status, _, raw = safe_http_request(url, timeout=1.5, max_bytes=PROBE_MAX_BYTES)
        if status < 200 or status >= 300:
            return f"{name}: HTTP {status}"
        if not raw or not raw.strip():
            return f"{name}: HTTP {status} ohne Nutzlast"
        try:
            payload = json.loads(raw.decode("utf-8"))
        except Exception as exc:
            return f"{name}: HTTP {status} ungueltiges JSON ({exc.__class__.__name__})"
        if isinstance(payload, dict):
            if str(payload.get("status") or "").lower() in ("error", "degraded", "failed"):
                return f"{name}: HTTP {status} status={payload.get('status')}"
            if payload.get("error"):
                return f"{name}: HTTP {status} error payload"
            if url.rstrip("/").endswith(("/models", "/v1/models")):
                data = payload.get("data")
                if not isinstance(data, list) or not data:
                    return f"{name}: HTTP {status} ohne Modelle"
    except Exception as exc:
        return f"{name}: {exc}"
    return ""


def init_readiness_probe_table(get_state_db: Callable[[], Any]) -> None:
    """DDL einmalig (Lifespan) — nicht mehr pro Healthcheck-Scrape."""
    with get_state_db() as conn:
        conn.execute("CREATE TABLE IF NOT EXISTS _readiness_probe (id INTEGER)")
    _READINESS_PROBE_READY["ok"] = True


def run_readiness_sync_checks(get_state_db: Callable[[], Any]) -> List[str]:
    """Alle blockierenden Readiness-Checks gebuendelt im Worker-Thread."""
    problems: List[str] = []
    if not _READINESS_PROBE_READY["ok"]:
        try:
            init_readiness_probe_table(get_state_db)
        except Exception as exc:
            problems.append(f"state_db: {exc}")
    if _READINESS_PROBE_READY["ok"]:
        try:
            with get_state_db() as conn:
                conn.execute("INSERT OR IGNORE INTO _readiness_probe (id) VALUES (1)")
        except Exception as exc:
            problems.append(f"state_db: {exc}")
    try:
        from backend.config_validator import validator

        res = validator.validate_all(strict=False)
        if not res.get("valid", True):
            problems.append(f"config: {res.get('error_count', '?')} Fehler")
    except Exception as exc:
        problems.append(f"config_check: {exc}")
    try:
        from backend.process_lock import get_loop_lock_failures

        _lock_failures = get_loop_lock_failures()
        if _lock_failures:
            problems.append(f"loop_lock_unavailable: {len(_lock_failures)}")
    except Exception as exc:
        problems.append(f"loop_lock_check: {exc}")
    try:
        # D10-M8: NETWORKS=0 oder Internal=false darf nicht still als Erfolg
        # durchgehen — der Startup-Hook meldet den Fehler hier an /readyz.
        from archon.services.shutdown_clients import _ZERO_EGRESS_NETWORK_STATUS

        if _ZERO_EGRESS_NETWORK_STATUS.get("status") == "failed":
            problems.append(
                f"zero_egress_worker_net: {_ZERO_EGRESS_NETWORK_STATUS.get('detail')}"
            )
    except Exception as exc:
        problems.append(f"zero_egress_net_check: {exc}")
    try:
        # I3: H5 meldet einen ausgefallenen Heartbeat-Webhook als
        # fleet_self_healing=degraded. Das darf nicht still als ready durchgehen.
        from backend.fleet_self_healing import get_heartbeat_webhook_failure_count, heartbeat_settings

        _webhook_failures = int(get_heartbeat_webhook_failure_count() or 0)
        if _webhook_failures > 0:
            problems.append(
                f"fleet_self_healing: degraded (webhook_failures={_webhook_failures})"
            )
        if heartbeat_settings()["state"] == "missing_url":
            problems.append("dead_man_switch: eingeschaltet, aber ohne Empfaenger-Adresse")
    except Exception as exc:
        problems.append(f"fleet_self_healing_check: {exc}")
    try:
        # H21: der 120-s-Flottenloop schreibt seinen echten Zustand in
        # `_FLEET_STATUS`. `status=error` (z. B. docker_inventory_unavailable)
        # war bisher nur logger.debug — /readyz blieb gruen. Spiegelung
        # analog zu `_DB_MAINTENANCE_STATUS`.
        from archon.services.background_loops import _FLEET_STATUS

        fleet = dict(_FLEET_STATUS or {})
        fleet_status = str(fleet.get("status") or "").strip().lower()
        fleet_error = str(fleet.get("error") or "").strip()
        if fleet_status in ("error", "degraded", "failed") or fleet_error:
            problems.append(f"fleet_healing: {fleet_error or fleet_status or 'unknown'}")
    except Exception as exc:
        problems.append(f"fleet_healing_check: {exc}")
    try:
        # R3-10-04: ein gestorbener Dauer-Loop darf /readyz nicht grün lassen.
        from archon.services.background_loops import failed_loops_snapshot

        for loop_name, entry in failed_loops_snapshot().items():
            problems.append(
                f"failed_loop: {loop_name}: {entry.get('error') or 'unknown'}"
            )
    except Exception as exc:
        problems.append(f"failed_loops_check: {exc}")
    try:
        # R3-10-08: der no-op-Alertmanager ist nur mit explizitem Opt-out
        # zulässig; otherwise degraded statt still grün.
        noop = alertmanager_noop_status()
        if noop["degraded"]:
            problems.append(f"alertmanager: {noop['detail']}")
    except Exception as exc:
        problems.append(f"alertmanager_check: {exc}")
    return problems


async def run_liveness_check() -> Any:
    """Liveness: Event-Loop-Heartbeat, Loop-Lag + Watchdog-Thread (503 bei blockiertem Loop)."""
    from backend.loop_liveness import check_loop_liveness

    info = await check_loop_liveness()
    try:
        from watchdog_daemon import watchdog_liveness

        wd = await asyncio.to_thread(watchdog_liveness)
    except Exception as exc:
        logger.error("[Livez] Watchdog-Liveness nicht lesbar (fail-closed): %s", exc)
        wd = {"alive": False, "last_seen": 0.0, "age_s": None}
    info["loops"] = {
        "watchdog": {
            "alive": bool(wd.get("alive")),
            "last_seen": wd.get("last_seen", 0.0),
            "age_s": wd.get("age_s"),
        }
    }
    if not info.get("alive", True) or not info["loops"]["watchdog"]["alive"]:
        return JSONResponse(status_code=503, content=info)
    return info


async def run_readiness_check(
    deps: HealthProbeDeps,
    probe_targets: List[Tuple[str, str]],
) -> Any:
    """Readiness: echte Dependency-Pruefung. Liefert 503, solange nicht bereit."""
    async def _sync_checks() -> List[str]:
        return await asyncio.to_thread(deps.readiness_sync_checks)

    problems: List[str] = []
    try:
        problems.extend(await asyncio.wait_for(
            _sync_checks(), timeout=READINESS_SYNC_TIMEOUT_S
        ))
    except asyncio.TimeoutError:
        problems.append(
            f"readiness_checks_timeout: blockierende Checks > {READINESS_SYNC_TIMEOUT_S:g}s"
        )
        logger.error("[ReadyZ] Readiness-Sync-Checks nach %.1fs abgebrochen",
                     READINESS_SYNC_TIMEOUT_S)
    if deps.router_load_errors:
        problems.append(f"router_imports: {len(deps.router_load_errors)}")
    if deps.audit_compromised.get("compromised"):
        problems.append(f"audit_compromised: {deps.audit_compromised.get('reason')}")
    _probe_enabled = (
        os.getenv("ARCHON_READINESS_PROBES", "").strip().lower() in ("1", "true", "yes")
        or os.getenv("ENVIRONMENT", "").strip().lower() in ("production", "prod", "live")
    )
    probes = probe_targets if _probe_enabled else []
    if probes:
        now = time.time()
        if now - float(_DEPENDENCY_PROBE_CACHE["ts"]) > _DEPENDENCY_PROBE_TTL:
            dep_problems = await asyncio.gather(
                *(
                    asyncio.to_thread(deps.probe_external_dependency, name, url)
                    for name, url in probes
                )
            )
            cleaned_problems = [p for p in dep_problems if p]
            _DEPENDENCY_PROBE_CACHE.update(ts=now, problems=cleaned_problems)
        problems.extend(_DEPENDENCY_PROBE_CACHE["problems"])
    if deps.failed_cancels:
        problems.append(f"failed_cancels: {len(deps.failed_cancels)}")
    if deps.watchdog_stop_failed:
        problems.append(f"watchdog_stop: {len(deps.watchdog_stop_failed)}")
    if deps.startup_recovery_failed:
        problems.append(f"startup_recovery: {len(deps.startup_recovery_failed)}")
    if deps.n8n_startup_status.get("status") == "error":
        problems.append(f"n8n_startup_import: {deps.n8n_startup_status.get('detail')}")
    if deps.db_maintenance_status.get("status") == "error":
        problems.append(f"db_maintenance: {deps.db_maintenance_status.get('error')}")
    if problems:
        return JSONResponse(
            status_code=503,
            content={"status": "not_ready", "timestamp": time.time(), "problems": problems},
        )
    return {"status": "ready", "timestamp": time.time()}
