# -*- coding: utf-8 -*-
"""backend/update_health_gate.py — Audit 10-01, Health-Gated Auto-Rollback.

Das fruehere Update-Ergebnis war blind erfolgreich: ``apply_update`` meldete
``restart_required``, der Neustart lief optional und NIEMAND pruefte danach, ob
der Prozess noch lebt — ein kaputtes Update blieb unsichtbar.

* ``verify_post_update_health`` — HTTP-GET gegen den LOKALEN ``/livez`` (stdlib
  ``urllib.request``, Loopback-Host UND -Port fest geprueft, damit ein fremder
  ``health_url`` nie ein Remote-Ziel oder ein anderer Dienst wird).
* ``restart_and_verify_or_rollback`` — Neustart, dann bis zu N Liveness-Proben;
  nur HTTP 200 MIT ``alive: true`` ist Erfolg. Nach erschoepften Versuchen wird
  ``rollback_fn(snapshot_id)`` GENAU EINMAL ausgeloest — nie „success".
"""
from __future__ import annotations

import json
import logging
import socket
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Callable, Mapping

logger = logging.getLogger(__name__)

LOOPBACK_HOSTS = frozenset({"127.0.0.1", "localhost", "::1"})
DEFAULT_PORT = 8501
# Vertrags-Default; ``allowed_ports`` ist NUR fuer den Test-Port eines isolierten
# Loopback-Servers da. Produktiv bleibt es bei ``None`` = 8501.
DEFAULT_HEALTH_URL = f"http://127.0.0.1:{DEFAULT_PORT}/livez"


def verify_post_update_health(
    health_url: str = DEFAULT_HEALTH_URL,
    *,
    attempts: int = 3,
    delay_s: float = 2.0,
    timeout_s: float = 3.0,
    allowed_ports: frozenset[int] | None = None,
) -> tuple[bool, str]:
    """Prueft ``/livez`` bis zu ``attempts`` mal. Rueckgabe: ``(ok, detail)``.

    Erfolg verlangt BEIDES: HTTP 200 und ``alive: true`` im JSON-Body. Eine
    200-Antwort ohne ``alive`` (z. B. HTML eines Proxys) ist kein Liveness-
    Beweis. ``delay_s`` wird nur ZWISCHEN den Versuchen gewartet.
    """
    if attempts < 1:
        raise ValueError(f"attempts muss >= 1 sein, nicht {attempts}")
    host, last_detail = _validate_loopback_url(health_url, allowed_ports=allowed_ports), "kein Versuch ausgefuehrt"
    for attempt in range(1, attempts + 1):
        if attempt > 1 and delay_s > 0:
            time.sleep(delay_s)
        ok, detail = _probe_once(health_url, host, timeout_s)
        if ok:
            return True, f"attempt {attempt}/{attempts}: {detail}"
        last_detail = f"attempt {attempt}/{attempts}: {detail}"
        logger.warning("[UpdateHealthGate] %s", last_detail)
    return False, last_detail


def restart_and_verify_or_rollback(
    snapshot_id: str,
    *,
    restart_fn: Callable[[], Any],
    health_fn: Callable[[], tuple[bool, str]],
    rollback_fn: Callable[[str], Any],
) -> dict[str, Any]:
    """Restart -> Health bis zu 3x -> bei Fehlschlag EIN automatischer Rollback.

    ``health_fn`` ist injiziert; der Produktivpfad in ``system_updater``
    uebergibt ``verify_post_update_health``. ``status`` ist ABSCHLIESSEND:
    ``verified_success`` (200+alive, kein Rollback), ``rolled_back`` oder
    ``rollback_failed`` (Versuche gescheitert UND Rollback fehlerhaft).
    """
    result: dict[str, Any] = {"snapshot_id": snapshot_id, "attempts": 0, "health_detail": ""}
    try:
        restart_fn()
    except Exception as exc:
        # Fehlgeschlagener Neustart = Fehlerbild; Health-Proben koennen noch
        # einen laufenden alten Prozess treffen. Nicht abbrechen.
        logger.error("[UpdateHealthGate] Restart fehlgeschlagen: %s", exc)
        result["restart_error"] = f"{type(exc).__name__}: {exc}"

    ok, detail = False, ""
    for attempt in range(1, 4):
        result["attempts"] = attempt
        try:
            ok, detail = health_fn()
        except Exception as exc:
            ok, detail = False, f"health_fn raised {type(exc).__name__}: {exc}"
        result["health_detail"] = detail
        if ok:
            break
        logger.warning("[UpdateHealthGate] Health-Probe %s/3 negativ: %s", attempt, detail)

    if ok:
        result.update(status="verified_success", rolled_back=False, message=f"Update verifiziert: {detail}")
        return result
    try:
        rollback_result = rollback_fn(snapshot_id)
    except Exception as exc:
        logger.error("[UpdateHealthGate] Rollback %s warf: %s", snapshot_id, exc)
        result.update(status="rollback_failed", rolled_back=False,
                      error=f"Rollback-Exception: {type(exc).__name__}: {exc}",
                      message=f"Health nach Neustart gescheitert ({detail}) UND Rollback warf.")
        return result

    rb = rollback_result if isinstance(rollback_result, Mapping) else {}
    rb_status = str(rb.get("status") or "unknown")
    rolled_back = rb_status == "success"
    result.update(
        status="rolled_back" if rolled_back else "rollback_failed",
        rolled_back=rolled_back, rollback_status=rb_status,
        message=(f"Health nach Neustart gescheitert ({detail}) -> Snapshot {snapshot_id} "
                 f"{'wiederhergestellt' if rolled_back else 'NICHT wiederhergestellt'}."),
    )
    if not rolled_back:
        _errors = rb.get("errors")
        result["error"] = ("; ".join(str(e) for e in list(_errors)[:5]) if _errors
                           else str(rb.get("message") or f"Rollback lieferte {type(rollback_result).__name__}"))
    return result


def _validate_loopback_url(url: str, *, allowed_ports: frozenset[int] | None = None) -> str:
    """Fail-closed: nur http auf einem Loopback-Host und dem festen Port."""
    parsed = urllib.parse.urlsplit(url or "")
    if parsed.scheme != "http":
        raise ValueError(f"Health-URL muss http sein (kein TLS-Terminator auf Loopback): {url!r}")
    host = (parsed.hostname or "").strip().lower()
    if host not in LOOPBACK_HOSTS:
        raise ValueError(f"Health-URL muss auf Loopback zeigen, nicht {host!r}")
    ports, port = allowed_ports or frozenset({DEFAULT_PORT}), parsed.port or 80
    if port not in ports:
        raise ValueError(f"Health-URL muss Port {sorted(ports)} nutzen, nicht {port}")
    return host


def _probe_once(url: str, host: str, timeout_s: float) -> tuple[bool, str]:
    """EIN GET gegen ``url``. Jeder Netzwerk-/Parse-Fehler ist ``False``, nie raise."""
    try:
        with urllib.request.urlopen(url, timeout=timeout_s) as resp:  # noqa: S310 - Loopback, geprueft
            status = int(getattr(resp, "status", 0) or 0)
            body = resp.read(4096)
    except urllib.error.HTTPError as exc:
        return False, f"HTTP {exc.code} von {host}"
    except (urllib.error.URLError, socket.timeout, OSError) as exc:
        return False, f"nicht erreichbar ({type(exc).__name__}: {exc})"
    except Exception as exc:  # pragma: no cover - defensiv, nie den Updater werfen lassen
        return False, f"unerwarteter Fehler ({type(exc).__name__}: {exc})"
    if status != 200:
        return False, f"HTTP {status} von {host}"
    try:
        payload = json.loads(body.decode("utf-8", errors="replace") or "{}")
    except (ValueError, UnicodeDecodeError) as exc:
        return False, f"HTTP 200, aber kein JSON ({type(exc).__name__})"
    if not isinstance(payload, Mapping) or payload.get("alive") is not True:
        return False, "HTTP 200, aber alive != true"
    return True, "HTTP 200 + alive=true"
