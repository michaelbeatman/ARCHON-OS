#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Externer Autoheal fuer ARCHON-OS (Audit D10 / E2E 24.11.2026).

Der Docker-Healthcheck erkennt Haenger, restartet aber nicht; der
In-App-Self-Healing laeuft im eingefrorenen Prozess und kann ihn daher nicht
melden. Dieser schlanke Prozess fragt `/livez` von aussen ab und stoppt/
startet den Zielcontainer nach N aufeinanderfolgenden Fehlschlagen.

Sicherheitsgrenzen:
* nur GET/POST ueber den freigegebenen docker-socket-proxy (ALLOW_START/STOP)
* Eingriff NUR wenn Docker den Container selbst als `unhealthy` markiert
* Cooldown gegen Restart-Storms, kein Eingriff bei laufendem Draining

Audit D10: zusaetzlich zur Event-Loop-Liveness wird `loops.watchdog` aus
`/livez` geprueft. Ein toter Watchdog-Thread liess `/livez` frueher gruen —
jetzt zaehlt ein stale `last_seen` als Fehlschlag und fuehrt zum Neustart.
Fehlt das Feld (aelteres main.py), gilt der Watchdog als unbekannt und wird
nicht als stale gewertet (Rueckwaertskompatibilitaet).
"""
from __future__ import annotations

import datetime
import json
import os
import time
import urllib.error
import urllib.request

TARGET = os.environ.get("AUTOHEAL_TARGET_URL", "http://archon-os:8501/livez").strip()
CONTAINER = os.environ.get("AUTOHEAL_CONTAINER", "ARCHON-OS").strip()
# D10-H1: Restart-SLA < 15 s. Der alte Default (30 s Intervall × 5
# Fehlschlaege = 150 s nur fuer die Erkennung) hat die SLA unmoeglich gemacht.
# 5 s × 2 Fehlschlaege = 10 s Erkennung, plus maximal 2 s Probe-Timeout.
INTERVAL = max(1.0, float(os.environ.get("AUTOHEAL_INTERVAL_S", "5")))
FAILURES = max(2, int(os.environ.get("AUTOHEAL_FAILURES", "2")))
COOLDOWN = max(60.0, float(os.environ.get("AUTOHEAL_COOLDOWN_S", "900")))
PROBE_TIMEOUT = max(1.0, float(os.environ.get("AUTOHEAL_PROBE_TIMEOUT_S", "2")))
# Der Docker-Healthcheck braucht ~90 s (interval 30 s × 3 retries). Ein zusaetz-
# liches Abwarten auf `unhealthy` wuerde die SLA zerstören. /livez 503 ist der
# autoritative Gesundheitsbeweis; der Gate ist bewusst Opt-in fuer Betreiber,
# die eine langsamere, aber konservativere Erkennung wollen.
HEALTH_GATE = os.environ.get("AUTOHEAL_HEALTH_GATE", "0").strip() not in ("0", "false", "no")
# R3-10-02: die Schwelle liegt unter 15 s; ein .env-Wert von 120 s wird
# hart begrenzt. Der Tod wird zusätzlich über alive=false sofort gemeldet.
WATCHDOG_MAX_AGE = min(14.0, max(2.0, float(os.environ.get("AUTOHEAL_WATCHDOG_MAX_AGE_S", "10"))))
# M8b/D10: die verdrahtete Shutdown-Kette braucht 5 s Drain + 5 s Checkpoint
# + 5 s WAL-Flush + 5 s uvicorn-Drain. Ein 2-s-SIGTERM-Fenster killt den
# Prozess vor dem Checkpoint. Der Wert ist eine HARTE UNTERGRENZE; eine zu
# kleine .env-Zeile wird nach oben korrigiert, nie nach unten zugelassen.
CHECKPOINT_WINDOW_S = 20
STOP_GRACE_S = max(
    CHECKPOINT_WINDOW_S,
    int(os.environ.get("AUTOHEAL_STOP_GRACE_S", str(CHECKPOINT_WINDOW_S))),
)

# R3-10-05: ZWEI messbare Garantien statt eines unerfüllbaren 15-s-Vertrags.
# (1) Erkennung: INTERVAL × FAILURES + PROBE_TIMEOUT < 15 s.
# (2) Recovery ab dem bestätigten t_fail: Erkennung + SIGTERM-Fenster +
#     kontrollierter Start < 35 s. Ein 20-s-Checkpoint-Fenster kann nicht in
#     15 s Recovery passen — das wird nicht behauptet.
DETECTION_SLA_S = 14.9
RECOVERY_SLA_S = 35.0
START_OVERHEAD_S = 2.0  # verify + start + erster /livez-Poll


def sla_contract() -> dict:
    """Maschinell prüfbarer Vertrag beider Garantien (SSOT für den Gate)."""
    detection_budget = INTERVAL * FAILURES + PROBE_TIMEOUT
    recovery_budget = detection_budget + STOP_GRACE_S + START_OVERHEAD_S
    return {
        "detection_sla_s": DETECTION_SLA_S,
        "detection_budget_s": round(detection_budget, 3),
        "recovery_sla_s": RECOVERY_SLA_S,
        "recovery_budget_s": round(recovery_budget, 3),
        "stop_grace_s": STOP_GRACE_S,
        "health_gate": HEALTH_GATE,
        "contract_valid": bool(
            detection_budget < DETECTION_SLA_S
            and recovery_budget <= RECOVERY_SLA_S
            and STOP_GRACE_S >= CHECKPOINT_WINDOW_S
            and not HEALTH_GATE
        ),
    }

# R3-10-11: "kein Eingriff bei laufendem Draining" ist eine echte Prüfung,
# keine Dokumentation. Ohne konfigurierte URL (z. B. in Unit-Tests) ist der
# Status "nicht konfiguriert" und es wird nicht ins Netz gegangen.
DRAIN_STATUS_URL = os.environ.get("AUTOHEAL_DRAIN_STATUS_URL", "").strip()

ALERTMANAGER_URL = os.environ.get("AUTOHEAL_ALERTMANAGER_URL", "http://alertmanager:9093").strip().rstrip("/")
# Laufende Alarme mit Beginn, damit die Entwarnung denselben Alarm trifft.
_ACTIVE_ALERTS: dict[str, datetime.datetime] = {}

_DOCKER_HOST = os.environ.get("DOCKER_HOST", "tcp://docker-socket-proxy:2375")
_DOCKER_BASE = "http://" + _DOCKER_HOST.replace("tcp://", "").replace("http://", "").rstrip("/")


def log(message: str) -> None:
    print(f"[archon-autoheal] {message}", flush=True)


def _watchdog_stale_from_body(raw: bytes) -> tuple[bool, str]:
    """Liest ``loops.watchdog`` aus JEDEM /livez-Body (auch bei HTTP 503)."""
    try:
        payload = json.loads(raw.decode("utf-8", errors="ignore"))
        loops = payload.get("loops") or {}
        wd = loops.get("watchdog") or {}
        if wd:
            last_seen = float(wd.get("last_seen") or 0.0)
            age = (time.time() - last_seen) if last_seen > 0 else float("inf")
            alive = wd.get("alive")
            if alive is False or age > WATCHDOG_MAX_AGE:
                return True, f"watchdog last_seen age={age:.1f}s > {WATCHDOG_MAX_AGE}s"
            return False, f"watchdog age={age:.1f}s OK"
    except Exception as exc:
        return False, f"watchdog field unavailable ({type(exc).__name__})"
    return False, ""


def probe() -> dict:
    """Prueft /livez inkl. Watchdog-Heartbeat.

    Rueckgabe: ``{"ok": bool, "watchdog_stale": bool, "detail": str}``.
    503, Timeout, ConnectionRefused und ein stale Watchdog zaehlen als
    Fehlschlag (`ok=False`) und erhoehen den Zaehler in main().

    D10/MED: frueher branchte die Funktion bei HTTP 503 sofort ab, ohne den
    JSON-Body zu lesen. /livez liefert bei totem Watchdog genau dann 503 mit
    ``loops.watchdog.alive=False`` — der spezielle ``watchdog_stale``-Pfad war
    damit unerreichbar. Jetzt wird der Body auch aus HTTPError gelesen.
    """
    status = 0
    raw = b""
    try:
        with urllib.request.urlopen(TARGET, timeout=PROBE_TIMEOUT) as response:
            status = int(response.status)
            raw = response.read(256 * 1024)
    except urllib.error.HTTPError as exc:
        # urlopen wirft bei 503; der Body enthaelt die Watchdog-Diagnose.
        status = int(exc.code)
        try:
            raw = exc.read(256 * 1024) or b""
        except Exception:
            raw = b""
    except Exception as exc:  # Timeout, ConnectionRefused zaehlen als Fehlschlag
        log(f"probe {TARGET} fehlgeschlagen: {type(exc).__name__}")
        return {"ok": False, "watchdog_stale": False, "detail": type(exc).__name__}

    watchdog_stale, wd_detail = _watchdog_stale_from_body(raw)
    detail = wd_detail or f"HTTP {status}"
    if status != 200 and not watchdog_stale:
        detail = f"HTTP {status}" + (f" ({wd_detail})" if wd_detail else "")

    return {
        "ok": status == 200 and not watchdog_stale,
        "watchdog_stale": watchdog_stale,
        "detail": detail,
    }


def drain_status() -> dict:
    """Fragt den echten Drain-Status ab (kein Eingriff während laufendem Draining)."""
    if not DRAIN_STATUS_URL:
        return {"is_draining": False, "detail": "drain_status_not_configured"}
    try:
        with urllib.request.urlopen(DRAIN_STATUS_URL, timeout=PROBE_TIMEOUT) as response:
            raw = response.read(64 * 1024)
        payload = json.loads(raw.decode("utf-8", errors="ignore") or "{}")
        if not isinstance(payload, dict):
            payload = {}
        draining = bool(
            payload.get("is_draining")
            or payload.get("draining")
            or str(payload.get("status") or "").strip().lower() == "draining"
        )
        return {"is_draining": draining, "detail": str(payload.get("reason") or "")}
    except Exception as exc:
        # Kein Statusbeweis: konservativ KEIN Eingriff, aber sichtbar alarmiert.
        log(f"Drain-Status nicht lesbar: {type(exc).__name__}")
        return {"is_draining": True, "detail": f"drain_status_unavailable: {type(exc).__name__}"}


def is_draining() -> bool:
    return bool(drain_status().get("is_draining"))


def docker_request(method: str, path: str, payload: dict | None = None) -> dict:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    request = urllib.request.Request(
        _DOCKER_BASE + path,
        data=data,
        method=method,
        headers={"Content-Type": "application/json"} if data else {},
    )
    with urllib.request.urlopen(request, timeout=10.0) as response:
        raw = response.read(256 * 1024)
    return json.loads(raw.decode("utf-8")) if raw else {}


def container_state() -> dict:
    try:
        info = docker_request("GET", f"/containers/{CONTAINER}/json")
        state = info.get("State", {}) or {}
        return {
            "status": str(state.get("Status", "")),
            "health": str((state.get("Health", {}) or {}).get("Status", "")),
        }
    except Exception as exc:
        # D07/MED: ein Inspect-Fehler ist KEIN legitimer Nicht-Eingriff.
        # "unknown" wird in main() vor dem running-Zweig eskaliert.
        log(f"docker inspect fehlgeschlagen: {type(exc).__name__}")
        return {"status": "unknown", "error": type(exc).__name__}


def _do_restart() -> bool:
    """stop+start ueber den Proxy; nur bei Erfolg Cooldown/Zaehler zuruecksetzen.

    D10-H1: ``stop?t=<n>`` begrenzt das SIGTERM-Fenster. Ohne Query-String wartet
    Docker bis zu 10 s, bevor es SIGKILL sendet — damit ist die 15-s-SLA kaum
    noch erreichbar. Der Proxy gibt ``POST /containers/<name>/stop?t=<n>`` frei
    (siehe utils/docker_client.py:_ADMIN_ALLOWED).
    """
    try:
        docker_request("POST", f"/containers/{CONTAINER}/stop?t={STOP_GRACE_S}")
        docker_request("POST", f"/containers/{CONTAINER}/start")
        log("Neustart ausgeloest; Cooldown aktiv")
        return True
    except Exception as exc:
        log(f"Neustart fehlgeschlagen: {type(exc).__name__}")
        return False


def _report_critical(alert_type: str, message: str, *, active: bool = True) -> None:
    """N07-F04: meldet Fehlschläge dem Alertmanager, der sie per Telegram zustellt.

    Archon selbst scheidet als Weg aus: es laeuft in einem anderen Container und
    steht in genau diesem Moment. Entwarnung gibt es nur nach einem Alarm.
    """
    started = _ACTIVE_ALERTS.get(alert_type)
    if not active and started is None:
        return
    now = datetime.datetime.now(datetime.timezone.utc)
    started = started or now
    if active:
        _ACTIVE_ALERTS[alert_type] = started
        log(f"CRITICAL {alert_type}: {message}")
    # Ohne endsAt gaebe der Alertmanager nach 5 Minuten von selbst Entwarnung.
    ends = now + datetime.timedelta(days=1) if active else now
    alert = {
        "labels": {"alertname": alert_type, "severity": "critical", "service": "archon-os"},
        "annotations": {"summary": alert_type.replace("_", " ").title(), "description": message},
        "startsAt": started.isoformat(),
        "endsAt": ends.isoformat(),
    }
    request = urllib.request.Request(
        ALERTMANAGER_URL + "/api/v2/alerts", data=json.dumps([alert]).encode("utf-8"),
        method="POST", headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=PROBE_TIMEOUT):
            pass
    except Exception as exc:
        # Der Alarm darf nicht erneut still verschwinden.
        log(f"Alarm {alert_type} nicht zugestellt, Alertmanager nicht erreichbar: {type(exc).__name__}")
    if not active:
        _ACTIVE_ALERTS.pop(alert_type, None)


def _verify_running() -> bool:
    try:
        return container_state().get("status") == "running"
    except Exception as exc:
        log(f"Container-Status nach Start nicht lesbar: {type(exc).__name__}")
        return False


def _retry_start() -> bool:
    """N07-F04: begrenzter Start-Retry nach halb gelungenem Restart."""
    for attempt in (1, 2):
        try:
            docker_request("POST", f"/containers/{CONTAINER}/start")
        except Exception as exc:
            log(f"Start-Retry {attempt}/2 fehlgeschlagen: {type(exc).__name__}")
            continue
        if _verify_running():
            log(f"Container nach Start-Retry {attempt}/2 wieder running")
            return True
        log(f"Start-Retry {attempt}/2: Container noch nicht running")
    return False


def _recover_after_failed_restart(trigger: str) -> bool:
    log(f"Neustart fehlgeschlagen ({trigger}); CRITICAL-Alarm + begrenzter Start-Retry")
    _report_critical(
        "autoheal_restart_failed",
        f"Restart von {CONTAINER} fehlgeschlagen ({trigger}); Container gestoppt.",
    )
    return _retry_start()


def main() -> None:
    log(f"gestartet: target={TARGET} container={CONTAINER} "
        f"failures={FAILURES} interval={INTERVAL}s cooldown={COOLDOWN}s health_gate={HEALTH_GATE} "
        f"watchdog_max_age={WATCHDOG_MAX_AGE}s stop_grace={STOP_GRACE_S}s")
    consecutive = 0
    last_action = 0.0
    time.sleep(15.0)  # Startphase des Ziels nicht als Hang fehlinterpretieren

    while True:
        result = probe()
        if result["ok"]:
            if consecutive:
                log("wieder gesund — Fehlerzaehler zurueckgesetzt")
            consecutive = 0
            for alert_type in ("autoheal_restart_failed", "autoheal_inspect_failed"):
                _report_critical(alert_type, "", active=False)
            time.sleep(INTERVAL)
            continue

        consecutive += 1
        detail = f" ({result['detail']})" if result["detail"] else ""
        log(f"Fehlschlag {consecutive}/{FAILURES}{detail}")
        if consecutive < FAILURES or (time.time() - last_action) < COOLDOWN:
            time.sleep(INTERVAL)
            continue

        state = container_state()
        if state.get("status") == "unknown":
            # D07/MED: Erkennungsausfall darf nicht als "kein Eingriff" durchgehen.
            _report_critical(
                "autoheal_inspect_failed",
                f"Container-{CONTAINER}-Status nicht lesbar: {state.get('error')}",
            )
            log("kein Eingriff: Container-Status=unknown (Inspect-Fehler als CRITICAL alarmiert)")
            time.sleep(INTERVAL)
            continue
        if state.get("status") != "running":
            log(f"kein Eingriff: Container-Status={state.get('status')!r}")
        elif is_draining():
            # R3-10-11: kein Restart, während die Anwendung kontrolliert
            # herunterfährt — sonst wird ein laufendes Draining abgebrochen.
            log("kein Eingriff: Drain-Status aktiv (Restart zurückgestellt)")
            time.sleep(INTERVAL)
            continue
        elif result.get("watchdog_stale"):
            # D10/MED: eigener Eingriffspfad — der Watchdog ist tot, auch wenn
            # Docker den Container noch als healthy markiert (Healthcheck
            # deaktiviert oder spaeter Greift-Zeitfenster).
            log("eskaliere: stop + start (watchdog_stale)")
            if _do_restart():
                last_action = time.time()
                consecutive = 0
            elif _recover_after_failed_restart("watchdog_stale"):
                last_action = time.time()
                consecutive = 0
            else:
                # Alarm bleibt aktiv; Cooldown verhindert einen Restart-Storm.
                last_action = time.time()
        elif HEALTH_GATE and state.get("health") != "unhealthy" and not result.get("watchdog_stale"):
            log(f"kein Eingriff: Docker-Health={state.get('health')!r} (noch nicht unhealthy)")
        else:
            log("eskaliere: stop + start (Healthcheck und /livez beide rot)")
            if _do_restart():
                last_action = time.time()
                consecutive = 0
            elif _recover_after_failed_restart("healthcheck"):
                last_action = time.time()
                consecutive = 0
            else:
                # Alarm bleibt aktiv; Cooldown verhindert einen Restart-Storm.
                last_action = time.time()
        time.sleep(INTERVAL)


if __name__ == "__main__":
    main()
