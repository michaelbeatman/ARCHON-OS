"""
backend/fleet_self_healing.py
Autonome Flotten-Selbstheilung für Docker-Core-Dienste (Pillar 1 & 3).
Überwacht Core-Dienste (omniroute, anything-llm, n8n, CRM).
Stellt ein Container-Ausfall fest, führt das Modul einen gezielten Neustart aus
und alarmiert das System über den Notification Hub und das Audit-Log.
"""

import datetime
import json
import logging
import os
import time
import urllib.request
from typing import Any, Dict, List, Optional

from archon.core.cache import ttl_cache  # noqa: E402
from utils.docker_client import DockerClient, DockerError, validate_container_name

logger = logging.getLogger("archon.fleet_self_healing")


def _audit_strict() -> bool:
    """D05/M: GoBD-Nachweisfehler sind default fail-closed."""
    return str(os.environ.get("ARCHON_AUDIT_STRICT", "1") or "1").strip().lower() not in {
        "0", "false", "no", "off",
    }


# Re-Audit D05/M: verschluckte GoBD-Audit-Fehler sind messbar zu machen
# (Vorbild backend/egress_firewall.py:_AUDIT_ERROR_COUNTS).
_AUDIT_ERROR_COUNTS: Dict[str, int] = {}


def _record_audit_error(action: str, exc: BaseException) -> None:
    _AUDIT_ERROR_COUNTS[action] = _AUDIT_ERROR_COUNTS.get(action, 0) + 1
    logger.error(
        "[GoBD-Audit] '%s' fehlgeschlagen (count=%d): %s",
        action, _AUDIT_ERROR_COUNTS[action], exc,
    )


def get_audit_error_counts() -> Dict[str, int]:
    """Lesender Zugriff auf die Zaehler (Status-/Testzwecke)."""
    return dict(_AUDIT_ERROR_COUNTS)


WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

KNOWN_SERVICES = {
    "omniroute": "omniroute",
    "anything-llm": "anything-llm",
    "n8n": "n8n",
    "crm": "ef47f1b25a78_CRM",
    "freellmapi": "freellmapi",
    # R3-10-06: Infrastruktur, von der die Selbstheilung selbst abhängt.
    # Ohne diese Container bleibt die Watchdog-/Killswitch-Kette blind.
    "docker-socket-proxy": "docker-socket-proxy",
    "archon-autoheal": "archon-autoheal",
    "litestream": "litestream",
    "chroma": "chroma",
    "promtail": "promtail",
    "hermes": "hermes",
}

# R3-10-06: der Socket-Proxy erlaubt stop?t=<grace>, aber kein restart.
FLEET_STOP_GRACE_S = max(20, int(os.environ.get("ARCHON_FLEET_STOP_GRACE_S", "20") or 20))
_FLEET_GRACEFUL_RESTART = os.environ.get(
    "ARCHON_FLEET_GRACEFUL_RESTART", ""
).strip().lower() not in ("", "0", "false", "no", "off")

# F26/R-05: Der Container-Name kam ungefiltert aus dem URL-Pfad in einen
# Shell-String. Erlaubt sind jetzt nur noch die Aliasse/Targets aus
# KNOWN_SERVICES plus explizit per Env freigegebene Namen (jeder einzeln
# gegen die Docker-Namensregel validiert).
_EXTRA_ALLOWLIST_ENV = "ARCHON_FLEET_EXTRA_CONTAINERS"

# --- E/F: Dead-Man-Switch + Selbst-Check des Hauptprozesses ---------------
_HEARTBEAT_WEBHOOK_LAST_TS = 0.0
_HEARTBEAT_WEBHOOK_MIN_INTERVAL = 120.0
# N10-F03: ein fehlgeschlagener POST darf den Dead-Man-Status nicht klebrig
# machen. Zähler + Timestamp werden bei Fehlern zurückgesetzt.
_HEARTBEAT_WEBHOOK_FAILURES = 0


def get_heartbeat_webhook_failure_count() -> int:
    """Lesender Zugriff auf die Webhook-Fehlerzahl (Status/Testzwecke)."""
    return _HEARTBEAT_WEBHOOK_FAILURES


def _report_webhook_alert(active: bool, failures: int) -> None:
    try:
        from backend.metrics_collector import report_external_alert
        report_external_alert(
            "heartbeat_webhook_unreachable", "CRITICAL", "archon-os",
            f"Dead-Man-Webhook nach {failures} Versuch(en) nicht erreichbar." if active else "",
            active=active, title="Dead-Man-Heartbeat-Webhook nicht erreichbar",
        )
    except Exception as exc:
        logger.error("[DeadManSwitch] CRITICAL-Webhook-Alarm fehlgeschlagen: %s", exc)

_LOCAL_ALERT_LAST_TS = 0.0
_LOCAL_ALERT_MIN_INTERVAL = 1800.0  # 30 min: der Loop laeuft im 120-s-Takt


def _notify_local_alert(title: str, message: str, *, severity: str = "CRITICAL") -> bool:
    """WELLE-23: Alarm ueber Archons eigene Kette zustellen (Hub -> Bot/Kanal).

    Der dokumentierte Dead-Man-Switch ist die Prometheus-Regel
    (archon_heartbeat_timestamp_seconds > 300) — ohne laufendes Prometheus
    bewertet sie niemand — und der gesetzte externe Webhook ist hier nicht
    erreichbar. Ergebnis vorher: Alarmierung fand NIRGENDS statt, waehrend die
    Recovery-Schleife dauerhaft 'degraded' meldete (92 Audit-Events in 2 h).
    Der Notification-Hub ist der Kanal, der den Nutzer real erreicht.
    """
    global _LOCAL_ALERT_LAST_TS
    now = time.time()
    if _LOCAL_ALERT_LAST_TS and (now - _LOCAL_ALERT_LAST_TS) < _LOCAL_ALERT_MIN_INTERVAL:
        return False
    try:
        from backend.notification_hub import notification_hub

        notification_hub.dispatch_notification(
            title=title,
            message=message,
            severity=severity,
            category="recovery",
            metadata={"source": "fleet_self_healing", "channel": "local_hub"},
        )
    except Exception as exc:
        logger.error("[DeadManSwitch] Lokale Alarmzustellung fehlgeschlagen: %s", exc)
        return False
    _LOCAL_ALERT_LAST_TS = now
    return True


def _recovery_status(webhook_failures: int, lokal_zugestellt: bool) -> str:
    """WELLE-23: Alarmweg melden, ohne die N10-F03-Regel zu brechen.

    N10-F03 (bestehender Schutzkontrakt, test_fix_h5_recovery) verlangt: ein
    ausgefallener EXTERNER Alarmkanal ist im Status sichtbar und wird nicht mit
    einem klebrigen configured-Flag auf "ok" geglaettet. Diese Regel bleibt
    gueltig — der Fix stellt nur sicher, dass der Alarm trotzdem zugestellt wird
    (_notify_local_alert) und dass die lokale Zustellung im Status steht.
    """
    if not webhook_failures:
        return "ok"
    return "degraded"


_SELF_HEARTBEAT_MAX_AGE = 300.0


def _status_config_paths() -> List[str]:
    paths: List[str] = []
    try:
        from archon.core.runtime import MEMORY_DIR
        paths.append(os.path.join(MEMORY_DIR, "plugins_config", "evey-status.json"))
    except Exception as exc:
        logger.debug("[DeadManSwitch] MEMORY_DIR nicht verfuegbar: %s", exc)
    try:
        from archon.core.paths import OPT_DATA_DIR
        paths.append(os.path.join(OPT_DATA_DIR, "plugins_config", "evey-status.json"))
    except Exception as exc:
        logger.debug("[DeadManSwitch] OPT_DATA_DIR nicht verfuegbar: %s", exc)
    return paths


def _is_dead_man_switch_enabled() -> bool:
    """Dead-Man-Switch ist aktiv, wenn explizit eingeschaltet oder ARCHON_HEARTBEAT_WEBHOOK_URL gesetzt ist."""
    raw = os.environ.get("ARCHON_DEAD_MAN_SWITCH_ENABLED", "").strip().lower()
    if raw in ("1", "true", "yes", "on"):
        return True
    if raw in ("0", "false", "no", "off"):
        return False
    if os.environ.get("ARCHON_HEARTBEAT_WEBHOOK_URL", "").strip():
        return True
    try:
        from backend.settings_json import load_settings
        cfg = load_settings("settings.json")
        if isinstance(cfg, dict) and "dead_man_switch_enabled" in cfg:
            return bool(cfg.get("dead_man_switch_enabled"))
    except Exception:
        pass
    return False


def _get_heartbeat_webhook_url() -> str:
    """Liest Env-Override oder die bestehende evey-status-Plugin-Config.

    Audit D10: ohne externen Dead-Man-Switch ist der Selbstheilungsloop
    blind — ein haengender Watchdog wird nicht gemeldet. Die URL kann
    deshalb explizit ueber ARCHON_HEARTBEAT_WEBHOOK_URL gesetzt werden.
    """
    if not _is_dead_man_switch_enabled():
        return ""
    env_url = os.environ.get("ARCHON_HEARTBEAT_WEBHOOK_URL", "").strip()
    if env_url:
        return env_url
    for path in _status_config_paths():
        try:
            with open(path, "r", encoding="utf-8") as fh:
                cfg = json.load(fh)
            if isinstance(cfg, dict):
                url = str(cfg.get("heartbeat_webhook_url") or "").strip()
                if url:
                    return url
        except (OSError, ValueError) as exc:
            logger.debug("[DeadManSwitch] Config nicht lesbar (%s): %s", path, exc)
    return ""


def _post_heartbeat_webhook(status: str, *, force: bool = False, **extra: Any) -> bool:
    """POST an den konfigurierten Dead-Man-Switch (timeout=5). Keine URL = no-op."""
    url = _get_heartbeat_webhook_url()
    if not url:
        return False
    global _HEARTBEAT_WEBHOOK_LAST_TS, _HEARTBEAT_WEBHOOK_FAILURES
    now = time.time()
    if not force and (now - _HEARTBEAT_WEBHOOK_LAST_TS) < _HEARTBEAT_WEBHOOK_MIN_INTERVAL:
        return False
    payload = {
        "service": "archon-os",
        "status": status,
        "timestamp": datetime.datetime.now().isoformat(),
        **extra,
    }
    # F-036: exakt dieselbe kompakte Serialisierung wie alle anderen HMAC-Sender,
    # damit ein n8n-Empfaenger mit JSON.stringify() dieselben Bytes signiert.
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), default=str).encode("utf-8")
    headers = {"Content-Type": "application/json"}
    try:
        ack_body = b""
        try:
            from utils.safe_http import safe_http_request, webhook_signature_headers
            headers.update(webhook_signature_headers(body))
            status_code, _resp_headers, ack_body = safe_http_request(
                url, method="POST", headers=headers, data=body, timeout=5.0
            )
            if int(status_code) < 200 or int(status_code) >= 300:
                raise RuntimeError(f"HTTP {status_code}")
        except ImportError:
            req = urllib.request.Request(url, data=body, headers=headers, method="POST")
            with urllib.request.urlopen(req, timeout=5.0) as resp:
                ack_body = resp.read(1024)
                if int(getattr(resp, "status", 200)) >= 300:
                    raise RuntimeError(f"HTTP {resp.status}")
        # D12/HIGH + D06/MED: HTTP 200 OHNE Nutzlast ist kein Dead-Man-Ack.
        ack_text = (ack_body or b"").decode("utf-8", errors="ignore").strip()
        if not ack_text:
            raise ValueError("EMPTY_WEBHOOK_ACK")
        try:
            ack = json.loads(ack_text)
        except (ValueError, TypeError):
            ack = None
        if isinstance(ack, dict):
            ack_status = str(ack.get("status") or "").strip().lower()
            if ack_status in ("error", "failed", "blocked", "rejected", "denied", "invalid_signature"):
                raise ValueError(f"WEBHOOK_ACK_REJECTED: {ack_status}")
        logger.debug("[DeadManSwitch] Heartbeat-Ack: %s", ack_text[:120])
    except Exception as exc:
        # URL/key nie loggen — nur den Fehlertyp. N10-F03: der letzte
        # Erfolg darf nach einem Fehlschlag nicht als Beweis weiter gelten.
        logger.warning("[DeadManSwitch] Heartbeat-Webhook nicht erreichbar: %s", type(exc).__name__)
        _HEARTBEAT_WEBHOOK_LAST_TS = 0.0
        _HEARTBEAT_WEBHOOK_FAILURES += 1
        return False

    _HEARTBEAT_WEBHOOK_LAST_TS = now
    _HEARTBEAT_WEBHOOK_FAILURES = 0
    return True


def _check_main_process_heartbeat() -> Dict[str, Any]:
    """F: die 5 Aliasse healden die archon-os selbst nie — jetzt mit Selbst-Check."""
    try:
        from backend.metrics_collector import get_last_heartbeat_ts, report_external_alert
    except Exception as exc:
        logger.debug("[SelfHealing] Heartbeat-Modul nicht verfuegbar: %s", exc)
        return {"status": "unknown"}
    ts = float(get_last_heartbeat_ts() or 0.0)
    if ts <= 0:
        return {"status": "unknown", "reason": "no_heartbeat_yet"}
    age = round(time.time() - ts, 1)
    stale = age > _SELF_HEARTBEAT_MAX_AGE
    if stale:
        logger.error("[SelfHealing] ARCHON-Hauptprozess stale: letzter Alert-Heartbeat vor %.1f s", age)
        report_external_alert(
            "main_process_stale", "CRITICAL", "archon-os",
            f"Kein Alert-Heartbeat seit {age} s.",
            active=True, title="Archon-Hauptprozess stale",
        )
        sent = _post_heartbeat_webhook("stale", force=True, heartbeat_age_seconds=age)
    else:
        report_external_alert("main_process_stale", "CRITICAL", "archon-os", "", active=False)
        sent = False
    return {
        "status": "stale" if stale else "ok",
        "age_seconds": age,
        "webhook_sent": sent,
    }


def _allowed_container_names() -> set:
    names = {str(v) for v in KNOWN_SERVICES.values()}
    for entry in (os.environ.get(_EXTRA_ALLOWLIST_ENV) or "").split(","):
        entry = entry.strip()
        if not entry:
            continue
        try:
            names.add(validate_container_name(entry))
        except DockerError:
            continue
    return names


def resolve_container_target(service_name: str) -> str:
    """Loest Alias/Namen auf einen Container-Namen auf der Allowlist auf.

    Raises:
        DockerError: bei ungueltigem Namen oder nicht freigegebenem Container.
    """
    raw = str(service_name or "").strip()
    if not raw:
        raise DockerError("service_name ist leer")
    svc_key = raw.lower()
    if svc_key in KNOWN_SERVICES:
        return KNOWN_SERVICES[svc_key]
    target = validate_container_name(raw)
    if target not in _allowed_container_names():
        raise DockerError(
            f"Container {raw!r} steht nicht auf der Fleet-Allowlist "
            f"(siehe {_EXTRA_ALLOWLIST_ENV})"
        )
    return target


def _docker_client() -> DockerClient:
    """Proxy-faehiger Docker-Client.

    C13-BLOCKER: Der Container hat keinen Docker-Socket gemountet, sondern nur
    ``DOCKER_HOST=tcp://docker-socket-proxy:2375``. Die fruehere docker-CLI mit
    ``-H unix://...`` lief deshalb gegen einen nicht existierenden Socket, lieferte
    leere Ausgabe und der Self-Healing-Loop meldete ``status: ok`` ohne Effekt.
    ``DockerClient`` respektiert DOCKER_HOST und prueft den HTTP-Status; der Proxy
    sperrt ``restart`` (ALLOW_RESTARTS=0), deshalb ``restart_container()`` als
    stop+start ueber freigegebene Aktionen verwenden.
    """
    return DockerClient()


def _list_containers() -> Dict[str, str]:
    """Liefert ``{name: status}`` ueber den Proxy (GET /containers/json?all=1).

    D12/B6: 200 mit leerem Body, 4xx/5xx und ungültiges JSON sind ein
    Inventar-Ausfall — keine leere Flotte. `request_json_checked()` ist
    fail-closed und wirft `DockerError`.
    """
    items = _docker_client().request_json_checked("GET", "/containers/json?all=1", timeout=10.0)
    if not isinstance(items, list):
        raise DockerError("Docker-Inventar ist keine Liste")
    result: Dict[str, str] = {}
    for item in items:
        names = item.get("Names") or []
        name = str(names[0]).lstrip("/") if names else str(item.get("Id") or "")
        status = str(item.get("Status") or item.get("State") or "")
        if name:
            result[name] = status
    return result


def restart_service_container(service_name: str) -> Dict[str, Any]:
    """Startet einen ausgefallenen Docker-Container autonom neu (via Socket-Proxy)."""
    now_iso = datetime.datetime.now().isoformat()
    try:
        container_target = resolve_container_target(service_name)
    except DockerError as exc:
        return {"status": "error", "service": service_name,
                "container": None, "error": str(exc)}

    try:
        client = _docker_client()
        if _FLEET_GRACEFUL_RESTART:
            # Der Proxy sperrt `restart`; stop?t=<grace> + start sind die
            # einzigen erlaubten Lifecycle-Aktionen und lassen den
            # Checkpoint-/WAL-Flush des Zielcontainers laufen.
            client.request_json_checked(
                "POST", f"/containers/{container_target}/stop?t={FLEET_STOP_GRACE_S}",
                timeout=30.0,
            )
            client.request_json_checked(
                "POST", f"/containers/{container_target}/start", timeout=30.0
            )
            success = True
            output = f"stop?t={FLEET_STOP_GRACE_S}+start via docker-socket-proxy"
        else:
            client.restart_container(container_target)
            success = True
            output = "stop+start via docker-socket-proxy"
    except Exception as exc:
        success = False
        output = f"{type(exc).__name__}: {exc}"

    # Audit und Benachrichtigung MUESSEN auf beiden Pfaden laufen (Erfolg wie
    # Fehler), sonst verschwindet der Nachweis ueber die Selbstheilung.
    audit_write_failed = False
    try:
        from backend.audit_log import chained_audit_log
        chained_audit_log.record_event(
            category="resilience",
            action="FLEET_SELF_HEALING_RESTART",
            agent_id="Watchdog-Daemon",
            payload={"service": service_name, "container": container_target,
                     "success": success, "log": output[:200]}
        )
    except Exception as exc:
        # D05/M: frueher nur DEBUG und danach `status: success` — der
        # GoBD-Nachweis der Selbstheilung war damit unsichtbar verschwunden.
        audit_write_failed = True
        _record_audit_error("FLEET_SELF_HEALING_RESTART", exc)

    if audit_write_failed and _audit_strict():
        # D05/M: kein Erfolg ohne Ketteneintrag. Der Aufrufer (check_fleet_and_heal)
        # faellt damit auf status="error" zurueck statt eine Heilung zu quittieren.
        raise RuntimeError("audit_write_failed")

    try:
        from backend.notification_hub import notification_hub
        severity = "INFO" if success else "CRITICAL"
        msg = (f"Dienst '{service_name}' wurde autonom neugestartet." if success
               else f"Selbstheilung von '{service_name}' fehlgeschlagen: {output[:150]}")
        notification_hub.dispatch_notification(
            title=f"Flotten-Selbstheilung: {service_name}",
            message=msg,
            severity=severity,
            category="fleet_health"
        )
    except Exception as exc:
        logger.debug("Benachrichtigung über Selbstheilung von '%s' konnte nicht versendet werden: %s", service_name, exc)

    return {
        "status": "success" if success else "failed",
        "service": service_name,
        "container": container_target,
        "restarted_at": now_iso,
        "output": output,
        "audit_status": "error" if audit_write_failed else "recorded",
        "audit_write_failed": audit_write_failed,
    }

@ttl_cache(seconds=30)
def check_fleet_and_heal(services: Optional[List[str]] = None) -> Dict[str, Any]:
    """Prüft den Zustand der Core-Dienste und heilt ausgefallene Dienste automatisch.

    C13: Es werden nur Container betrachtet, die überhaupt existieren. Ein
    nicht deployter Dienst (z. B. CRM in einer Minimal-Installation) wird
    übersprungen statt alle 2 Minuten einen erfolglosen Neustart zu versuchen.
    Als ausgefallen gilt auch ein laufender Container mit `unhealthy`-Status —
    `restart: unless-stopped` greift in diesem Fall nicht.
    """
    auto_restart = True
    try:
        from backend.autonomy_settings import get_module_config
        cfg = get_module_config("fleet_and_hygiene")
        auto_restart = bool(cfg.get("auto_container_restart", True))
    except Exception as exc:
        logger.debug("Fleet-Konfiguration 'fleet_and_hygiene' nicht lesbar, nutze Default auto_container_restart=True: %s", exc)

    try:
        containers = _list_containers()
        aliases = [a for a in KNOWN_SERVICES if services is None or a in services]
        if not containers:
            # D12/B6: eine leere Inventar-Map ist KEIN gesunder Nullbefund.
            # Vor dem Alias-Loop abbrechen — sonst würde jede Core-Dienst als
            # "skipped_not_deployed" und das ok-Heartbeat als Erfolg gemeldet.
            return {
                "status": "error",
                "error": "docker_inventory_unavailable",
                "auto_restart_enabled": auto_restart,
                "checked_services_count": 0,
                "skipped_not_deployed": [],
                "missing_services": [],
                "healed_count": 0,
                "healed_services": [],
                "heartbeat_webhook_sent": False,
            }
        healed = []
        missing = []
        skipped_not_deployed = []
        for s_alias in aliases:
            c_name = KNOWN_SERVICES[s_alias]
            status = next(
                (st for name, st in containers.items() if name == c_name or c_name in name),
                None,
            )
            if status is None:
                skipped_not_deployed.append(s_alias)
                continue
            # R3-10-06: Docker-Health ist ein eigenes Eingriffskriterium —
            # "Up ... (unhealthy)" und "Up ... (starting)" sind KEIN
            # nachgewiesener Betriebszustand. Ohne Health-Angabe bleibt der
            # frühere Up-Check gelten (Container ohne Healthcheck).
            lowered = status.lower()
            considered_unhealthy = (
                "unhealthy" in lowered or "starting" in lowered or "health: starting" in lowered
            )
            is_healthy = status.startswith("Up") and not considered_unhealthy
            if not is_healthy:
                missing.append(s_alias)
                if auto_restart:
                    res = restart_service_container(s_alias)
                    healed.append(res)

        # F: Selbst-Check + E: Dead-Man-Switch. Der 120-s-Loop in main.py
        # ruft diese Funktion; der Webhook wird zusaetzlich auf 120 s gedrosselt.
        # Audit D10: der echte Dead-Man-Switch ist die Prometheus-Metrik
        # `archon_heartbeat_timestamp_seconds` (metrics_collector.py, Agent I)
        # mit der Regel time() - ... > 300 -> critical. Die alten expiring
        # Alertmanager-POSTs sind entfernt: sie erzeugten bei Ausfall ein
        # "resolved/info" statt eines "firing/critical" (semantisch invertiert).
        self_heartbeat = _check_main_process_heartbeat()
        webhook_sent = (
            bool(self_heartbeat.get("webhook_sent"))
            if self_heartbeat.get("status") == "stale"
            else _post_heartbeat_webhook("ok")
        )

        # Audit D10: "konfiguriert" NUR bei einem echten, erreichbaren
        # Empfaenger. Der externe Empfaenger ist ausschliesslich
        # `ARCHON_HEARTBEAT_WEBHOOK_URL` (alternativ `evey-status.json`);
        # der immer aktive Dead-Man-Switch ist die Prometheus-Metrik
        # `archon_heartbeat_timestamp_seconds` (Alert: > 300 s bzw. absent()).
        # Weitere historische Alertmanager-URL-Variablen gibt es nicht mehr;
        # sie zaehlen nicht als konfigurierter Empfaenger.
        webhook_failures = get_heartbeat_webhook_failure_count()
        dead_man_configured = bool(_get_heartbeat_webhook_url()) and (
            bool(webhook_sent) or _HEARTBEAT_WEBHOOK_LAST_TS > 0
        )
        # WELLE-23: faellt der externe Kanal aus, wird der Alarm ueber die
        # interne Kette zugestellt (Hub -> Bot/Kanal). Sonst war die
        # Alarmierung komplett tot, obwohl die Schleife "degraded" meldete.
        lokal_zugestellt = False
        if webhook_failures > 0:
            # N10-F03: ausgefallener externer Alarm ist CRITICAL und im
            # Status sichtbar — kein weiteres ok mit klebrigem configured-Flag.
            _report_webhook_alert(True, webhook_failures)
            lokal_zugestellt = _notify_local_alert(
                "Dead-Man-Heartbeat-Webhook nicht erreichbar",
                (
                    "Der externe Heartbeat-Empfaenger antwortet nicht "
                    f"({webhook_failures} Versuch(e)). Der Alarm wurde ueber die "
                    "interne Kette zugestellt; die Prometheus-Regel "
                    "archon_heartbeat_timestamp_seconds > 300 wird derzeit nicht "
                    "ausgewertet (kein Prometheus aktiv)."
                ),
            )
        elif dead_man_configured:
            _report_webhook_alert(False, 0)
        if not dead_man_configured:
            if _is_dead_man_switch_enabled():
                logger.warning(
                    "[DeadManSwitch] Kein erreichbarer externer Empfaenger konfiguriert "
                    "(ARCHON_HEARTBEAT_WEBHOOK_URL oder evey-status.json). Der "
                    "Prometheus-Heartbeat läuft weiter, aber ohne Alert-Route."
                )
            else:
                logger.debug("[DeadManSwitch] Deaktiviert (lokaler Modus ohne Alertmanager/Webhook).")
        return {
            "status": _recovery_status(webhook_failures, lokal_zugestellt),
            "external_webhook": "disabled" if not _is_dead_man_switch_enabled() else ("unreachable" if webhook_failures else "ok"),
            "alert_delivered_locally": lokal_zugestellt,
            "dead_man_switch_enabled": _is_dead_man_switch_enabled(),
            "dead_man_switch_configured": dead_man_configured,
            "webhook_failures": webhook_failures,
            "auto_restart_enabled": auto_restart,
            "checked_services_count": len(aliases),
            "skipped_not_deployed": skipped_not_deployed,
            "missing_services": missing,
            "healed_count": len(healed),
            "healed_services": healed,
            "self_heartbeat": self_heartbeat,
            "heartbeat_webhook_sent": webhook_sent,
        }
    except Exception as e:
        return {"status": "error", "error": str(e), "healed_count": 0}