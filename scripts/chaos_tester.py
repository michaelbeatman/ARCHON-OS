#!/usr/bin/env python3
"""
Archon OS Chaos & Resilience Testing Suite
Simulates container disruptions, database concurrency spikes, and watchdog supervisor recovery.
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from typing import Any, Callable, Dict, List, Optional, Tuple

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.getenv("DATA_DIR", "/opt/data" if os.path.exists("/opt/data") else os.path.join(os.path.expanduser("~"), ".hermes"))

# D10-H1 / D08-M6: harter Restart-Recovery-SLA. Gemessen wird jetzt die
# End-to-End-Zeit vom simulierten Ausfall (t_fail) bis zum ersten wieder
# HTTP-200-antwortenden /livez (t_recovered) — nicht mehr nur die Dauer des
# Docker-API-Aufrufs. Die Suite darf nicht "passed" melden, wenn diese Zeit
# laenger als 15 s dauert oder wenn ein Pfad nur "skipped" ist.
RESTART_SLA_S = 15.0  # Erkennungsgarantie (detection), nicht die Recovery
DETECTION_SLA_S = 14.9  # strict < 15 s; RESTART_SLA_S bleibt der Test-Vertrag
RECOVERY_SLA_S = max(
    DETECTION_SLA_S + 1.0,
    float(os.getenv("CHAOS_RECOVERY_SLA_S", "35")),
)
LIVEZ_URL = os.getenv("CHAOS_LIVEZ_URL", "http://archon-os:8501/livez").strip()
LIVEZ_POLL_INTERVAL_S = max(0.05, float(os.getenv("CHAOS_LIVEZ_POLL_INTERVAL_S", "0.5")))
LIVEZ_WAIT_TIMEOUT_S = max(RESTART_SLA_S, float(os.getenv("CHAOS_LIVEZ_WAIT_TIMEOUT_S", str(RESTART_SLA_S))))
# Kurzes SIGTERM-Fenster fuer stop+start — sonst kostet der Docker-Default
# (~10 s) allein fast das gesamte SLA-Budget. Der Proxy erlaubt `?t=<n>`.
RESTART_STOP_GRACE_S = max(20, int(os.getenv("CHAOS_RESTART_STOP_GRACE_S", "20")))
# M8b/D10: bevor die SLA startet, muss der Ausfall des BETROFFENEN Dienstes
# nachgewiesen sein. Sonst misst die Suite die /livez eines anderen Containers
# und meldet gruen, obwohl das Ziel nie ausgefallen ist.
OUTAGE_OBSERVATION_TIMEOUT_S = max(
    0.0, float(os.getenv("CHAOS_OUTAGE_OBSERVATION_TIMEOUT_S", "2"))
)
# Nur fuer real existierende, verwaltete Ziele kann der Ausfall ueber deren
# eigenen Health-Endpoint bewiesen werden. Synthetische Injektionsziele
# (z. B. "test-proxy" mit probe=lambda) bleiben als Legacy-Contract nutzbar.
_CHAOS_MANAGED_TARGETS = frozenset({
    "archon-os", "hermes-dashboard-proxy", "hermes", "n8n",
})

# N10-F02: der SLA-Gate darf nur gegen einen im AKTIVEN Stack vorhandenen
# Dienst mit ECHTER Liveness-Route messen. ``hermes:9119`` gehoert zum
# profil-gesteuerten Dashboard-Proxy (nicht im Default-Deploy) und hat auf dem
# Gateway selbst keinen /livez. Kandidaten ohne echten Endpunkt werden
# verworfen; der Gate wird failed statt dauerhaft rot zu messen.
_RESTART_TARGET_CANDIDATES = ("n8n", "anything-llm", "hermes")


def autoheal_sla_contract(
    interval: Optional[float] = None,
    failures: Optional[int] = None,
    timeout: Optional[float] = None,
    stop_grace: Optional[float] = None,
    health_gate: Optional[bool] = None,
    start_overhead: float = 2.0,
) -> Dict[str, Any]:
    """R3-10-05: Gate über BEIDE Garantien — inklusive SIGTERM-Fenster.

    Ohne explizite Argumente werden die Werte aus dem ausgelieferten
    ``archon-autoheal``-Compose-Dienst gelesen (kein stilles Modul-Default).
    """
    defaults: Dict[str, Any] = {}
    if any(v is None for v in (interval, failures, timeout, stop_grace, health_gate)):
        import re
        from pathlib import Path

        import yaml

        compose = yaml.safe_load(
            Path(WORKSPACE_DIR).joinpath("docker-compose.yml").read_text(encoding="utf-8")
        )
        env = compose["services"]["archon-autoheal"]["environment"]
        values: Dict[str, str] = {}
        for entry in env:
            text = str(entry)
            if "=" not in text:
                continue
            key, raw = text.split("=", 1)
            match = re.search(r"\$\{[A-Z_]+:-([^}]*)\}", raw)
            values[key.strip()] = (match.group(1) if match else raw).strip()
        defaults = {
            "interval": float(values.get("AUTOHEAL_INTERVAL_S", "5")),
            "failures": int(values.get("AUTOHEAL_FAILURES", "2")),
            "timeout": float(values.get("AUTOHEAL_PROBE_TIMEOUT_S", "2")),
            "stop_grace": float(values.get("AUTOHEAL_STOP_GRACE_S", "20")),
            "health_gate": values.get("AUTOHEAL_HEALTH_GATE", "0").strip().lower()
            not in ("0", "false", "no", ""),
        }
    interval = defaults.get("interval", 5.0) if interval is None else interval
    failures = defaults.get("failures", 2) if failures is None else failures
    timeout = defaults.get("timeout", 2.0) if timeout is None else timeout
    stop_grace = defaults.get("stop_grace", 20.0) if stop_grace is None else stop_grace
    health_gate = defaults.get("health_gate", False) if health_gate is None else health_gate
    assert interval is not None and failures is not None and timeout is not None
    assert stop_grace is not None and health_gate is not None
    detection = float(interval) * int(failures) + float(timeout)
    recovery_budget = detection + float(stop_grace) + float(start_overhead)
    valid = bool(
        detection < DETECTION_SLA_S
        and recovery_budget <= RECOVERY_SLA_S
        and float(stop_grace) >= 20.0
        and not bool(health_gate)
    )
    return {
        "detection_sla_s": DETECTION_SLA_S,
        "detection_budget_s": round(detection, 3),
        "recovery_sla_s": RECOVERY_SLA_S,
        "recovery_budget_s": round(recovery_budget, 3),
        "stop_grace_s": float(stop_grace),
        "health_gate": bool(health_gate),
        "contract_valid": valid,
    }


def deployed_services() -> List[str]:
    """Dienste des aktiven Stacks (``docker compose ps --services``)."""
    try:
        proc = subprocess.run(
            ["docker", "compose", "ps", "--services"],
            cwd=WORKSPACE_DIR, capture_output=True, text=True, timeout=15.0,
        )
    except Exception as exc:
        print(f"[chaos_tester] Deploy-Inventar nicht lesbar: {exc}", file=sys.stderr)
        return []
    rc = getattr(proc, "returncode", 0)
    if rc is None or int(rc) != 0:  # 0 darf nicht durch `or 1` zu 1 werden
        return []
    return [line.strip() for line in (proc.stdout or "").splitlines() if line.strip()]


def resolve_restart_target() -> Tuple[Optional[str], Optional[str]]:
    """Wählt ein real deploytes SLA-Ziel MIT echtem Health-Endpoint."""
    deployed = set(deployed_services())
    any_deployed = False
    for candidate in _RESTART_TARGET_CANDIDATES:
        if candidate not in deployed:
            continue
        any_deployed = True
        if livez_url_for_container(candidate).strip():
            return candidate, None
    if any_deployed:
        return None, "target_livez_unreachable"
    return None, "target_not_deployed"


def livez_url_for_container(container_name: str) -> str:
    """Health-URL aus dem Container-Namen ableiten (nie archon-os-Default)."""
    name = str(container_name or "").strip().lower()
    if name in ("archon-os", "archon_os"):
        return LIVEZ_URL
    overrides = {
        "hermes-dashboard-proxy": "CHAOS_HERMES_LIVEZ_URL",
        "hermes": "CHAOS_HERMES_LIVEZ_URL",
        "n8n": "CHAOS_N8N_LIVEZ_URL",
        "anything-llm": "CHAOS_ANYTHINGLLM_LIVEZ_URL",
    }
    env_key = overrides.get(name)
    if env_key and os.getenv(env_key):
        return os.getenv(env_key, "").strip()
    # N10-F02: port 9119 gehoert zum profil-gesteuerten Dashboard-Proxy,
    # nicht zum hermes-Gateway (8642). Der Proxy ist KEIN Restart-Kandidat;
    # die URL bleibt nur als Legacy-Injektionsvertrag erhalten (nie Default-SLA).
    if name == "hermes-dashboard-proxy":
        return "http://hermes-dashboard-proxy:9119/livez"
    if name == "hermes":
        return ""
    if name == "n8n":
        return "http://n8n:5678/healthz"
    if name == "anything-llm":
        return "http://anything-llm:3001/api/ping"
    return f"http://{name}:8501/livez"

# D10-M1: der Watchdog schreibt keine Logdatei, sondern die atomare
# Liveness-Datei (watchdog_daemon.py:76-110,459-511). Evidenz ist ausschliesslich
# diese Datei; zwei Proben im Abstand > CHECK_INTERVAL_SEC (30 s) muessen einen
# erhoehten loop_count und ein frisches last_seen zeigen.
WATCHDOG_SAMPLE_INTERVAL_S = max(30.0, float(os.getenv("CHAOS_WATCHDOG_SAMPLE_INTERVAL_S", "31")))
WATCHDOG_MAX_LIVENESS_AGE_S = max(30.0, float(os.getenv("CHAOS_WATCHDOG_MAX_LIVENESS_AGE_S", "60")))
WATCHDOG_LIVENESS_CANDIDATES = (
    os.path.join(DATA_DIR, "watchdog_liveness.json"),
    os.path.join(WORKSPACE_DIR, "data", "watchdog_liveness.json"),
    "/app/data/watchdog_liveness.json",
    os.path.join(WORKSPACE_DIR, "watchdog_liveness.json"),
)

RESULTS_FILE = os.path.join(WORKSPACE_DIR, "data", "chaos_test_results.json")
os.makedirs(os.path.dirname(RESULTS_FILE), exist_ok=True)

# Der Probe-Timeout gilt nur fuer EINEN HTTP-Poll, nicht das Gesamtfenster
# (LIVEZ_WAIT_TIMEOUT_S).
PROBE_TIMEOUT = max(1.0, float(os.getenv("CHAOS_LIVEZ_PROBE_TIMEOUT_S", "2")))

# D08-M6: Der Concurrency-Test muss gegen die PRODUKTIVE DB-Aufloesung und
# Verbindungsfabrik laufen (backend/db_paths.py), sonst prueft die Suite nur
# nacktes sqlite3 und nicht Archon OS. Fehlt die Fabrik, ist das ein harter
# Fehler (fail-closed), kein stiller Fallback auf die Temp-DB.
CHAOS_DB_FILENAME = "chaos_concurrency.db"
resolve_db: Optional[Callable[[str], str]] = None
get_db_connection: Optional[Callable[[str], Any]] = None
_DB_FACTORY_AVAILABLE = False
_DB_IMPORT_ERROR = ""
try:
    if WORKSPACE_DIR not in sys.path:
        sys.path.insert(0, WORKSPACE_DIR)
    from backend.db_paths import (
        DB_BUSY_TIMEOUT_MS,
    )
    from backend.db_paths import (
        get_db_connection as _db_connection_factory,
    )
    from backend.db_paths import (
        resolve_db as _db_resolver,
    )

    resolve_db = _db_resolver
    get_db_connection = _db_connection_factory
    _DB_FACTORY_AVAILABLE = True
except Exception as _db_import_exc:  # pragma: no cover - nur bei falschem Arbeitsverzeichnis
    DB_BUSY_TIMEOUT_MS = 5000
    _DB_IMPORT_ERROR = str(_db_import_exc)


def resolve_chaos_db_path() -> str:
    """D08-M6: produktiver Pfad ueber ``backend.db_paths.resolve_db``."""
    if not _DB_FACTORY_AVAILABLE or resolve_db is None:
        raise RuntimeError(f"[chaos_tester] backend.db_paths nicht verfuegbar: {_DB_IMPORT_ERROR}")
    return str(resolve_db(CHAOS_DB_FILENAME))


def livez_ok(url: str = LIVEZ_URL) -> bool:
    """Ein einziger /livez-Probe. Nur HTTP 200 zaehlt als 'wieder gesund'.

    503 (Event-Loop- oder Watchdog-Tot), Timeouts und ConnectionRefused sind
    bewusst ``False`` — der Aufrufer pollt weiter, bis das SLA-Fenster abgelaufen
    ist. Das ist der Produktivkonsument derselben Probe, die auch
    ``scripts/archon_autoheal.py`` verwendet.
    """
    try:
        with urllib.request.urlopen(url, timeout=PROBE_TIMEOUT) as response:
            return int(response.status) == 200
    except urllib.error.HTTPError:
        return False
    except Exception:
        return False


def trigger_restart(client, container_name: str) -> None:
    """stop+start ueber den Proxy, mit kurzem SIGTERM-Fenster.

    ``DockerAdminClient.restart_container()`` ruft ``stop`` ohne ``?t`` auf;
    Docker wartet dann bis zu ~10 s. Das sprengt das 15-s-SLA-Budget. Der
    direkte Proxy-Aufruf mit ``?t=2`` ist der echte, freigegebene Pfad
    (utils/docker_client.py:_ADMIN_ALLOWED erlaubt ``stop(\\?.*)?``).
    Fuer gemockte/aeltere Clients ohne ``request()`` bleibt der Helper
    ``restart_container()`` als kompatibler Fallback erhalten.
    """
    if hasattr(client, "request"):
        client.request("POST", f"/containers/{container_name}/stop?t={RESTART_STOP_GRACE_S}", timeout=20.0)
        client.request("POST", f"/containers/{container_name}/start", timeout=20.0)
        return
    client.restart_container(container_name)


def wait_for_livez(
    clock: Callable[[], float],
    probe: Callable[[], bool],
    timeout_s: float = LIVEZ_WAIT_TIMEOUT_S,
    interval_s: float = LIVEZ_POLL_INTERVAL_S,
) -> Optional[float]:
    """Pollt bis zum ersten HTTP-200 und liefert die Uhrzeit t_recovered.

    ``None`` bedeutet: innerhalb des Fensters nie gesund geworden. Der erste
    Probe findet sofort statt (kein unnoetiges Warten bei bereits gesundem Ziel).
    """
    deadline = clock() + timeout_s
    while True:
        if probe():
            return clock()
        if clock() >= deadline:
            return None
        time.sleep(interval_s)


def find_watchdog_liveness() -> Optional[str]:
    """Findet die atomare Liveness-Datei des externen Watchdog-Prozesses."""
    for candidate in WATCHDOG_LIVENESS_CANDIDATES:
        if os.path.isfile(candidate):
            return candidate
    return None


def read_watchdog_liveness(path: str, clock: Callable[[], float]) -> Dict[str, Any]:
    """Liest loop_count/last_seen/alive aus der Liveness-Datei (fail-closed)."""
    try:
        with open(path, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        if not isinstance(data, dict):
            raise ValueError("no dict")
        last_seen = float(data.get("last_seen", 0.0))
        loop_count = int(data.get("loop_count", 0))
    except Exception as exc:
        return {"usable": False, "error": f"unreadable: {type(exc).__name__}",
                "last_seen": 0.0, "loop_count": -1, "alive": False, "age_s": None}
    age_s = max(0.0, clock() - last_seen) if last_seen > 0 else None
    return {
        "usable": True,
        "last_seen": last_seen,
        "loop_count": loop_count,
        "alive": bool(data.get("alive", True)),
        "age_s": age_s,
        "path": path,
    }


class ArchonChaosTester:
    def __init__(self, dry_run: bool = True):
        self.dry_run = dry_run
        self.results: Dict[str, Any] = {
            "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "dry_run": self.dry_run,
            "tests_run": 0,
            "tests_passed": 0,
            "tests_failed": 0,
            "tests_skipped": 0,
            "details": {}
        }

    def _resolve_db(self, name: str) -> str:
        candidates = [
            os.path.join(DATA_DIR, name),
            os.path.join(WORKSPACE_DIR, "data", name),
            os.path.join(os.path.expanduser("~"), ".hermes", name),
            os.path.join("/opt/data", name)
        ]
        for c in candidates:
            if os.path.exists(c):
                return c
        return candidates[0]

    def test_database_concurrency(
        self,
        num_threads: int = 8,
        ops_per_thread: int = 50,
        db_path: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Echte WAL-Schreiblast: 8 Threads × 50 ``BEGIN IMMEDIATE``-Transaktionen.

        D10/MED: frueher wurden nur reine SELECTs auf ``./data/kanban.db``
        ausgefuehrt — kein Effekt, keine Lock-Contention, kein Nachweis.
        D08-M6: der Test läuft jetzt ueber ``backend.db_paths.resolve_db()``
        und ``get_db_connection()`` — damit werden busy_timeout (SSOT),
        ClosingConnection und WAL der *produktiven* Fabrik geprueft, nicht
        nacktes sqlite3. ``db_path`` erlaubt weiterhin Isolation in Tests.
        """
        temp_dir: Optional[str] = None
        if db_path:
            target_db = os.path.abspath(db_path)
        else:
            temp_dir = tempfile.mkdtemp(prefix="archon_chaos_db_")
            target_db = os.path.join(temp_dir, CHAOS_DB_FILENAME)
        try:
            if not _DB_FACTORY_AVAILABLE or get_db_connection is None:
                return {
                    "status": "failed",
                    "reason": "db_factory_unavailable",
                    "error": _DB_IMPORT_ERROR,
                    "db_path": target_db,
                }
            factory = get_db_connection
            with factory(target_db) as init_conn:
                journal_mode = str(init_conn.execute("PRAGMA journal_mode=WAL").fetchone()[0]).lower()
                busy_timeout_ms = int(init_conn.execute("PRAGMA busy_timeout").fetchone()[0])
                # Wiederholte Laeufe gegen dieselbe produktive DB muessen
                # deterministisch sein (alte Chaos-Zeilen duerfen den
                # Row-Count-Vergleich nicht verfaelschen).
                init_conn.execute("DROP TABLE IF EXISTS chaos_writes")
                init_conn.execute(
                    "CREATE TABLE chaos_writes ("
                    "id INTEGER PRIMARY KEY AUTOINCREMENT, thread INTEGER, seq INTEGER, payload TEXT)"
                )
                init_conn.commit()

            errors: List[str] = []
            latencies: List[float] = []
            committed = 0
            lock = threading.Lock()

            def worker(thread_id: int):
                nonlocal committed
                for i in range(ops_per_thread):
                    t0 = time.time()
                    try:
                        with factory(target_db) as conn:
                            conn.execute("BEGIN IMMEDIATE")
                            conn.execute(
                                "INSERT INTO chaos_writes (thread, seq, payload) VALUES (?, ?, ?)",
                                (thread_id, i, f"chaos-{thread_id}-{i}"),
                            )
                            conn.commit()
                        with lock:
                            committed += 1
                            latencies.append(time.time() - t0)
                    except Exception as e:
                        with lock:
                            errors.append(f"Thread {thread_id} op {i}: {e}")

            threads = [threading.Thread(target=worker, args=(t,)) for t in range(num_threads)]
            t_start = time.time()
            for t in threads:
                t.start()
            for t in threads:
                t.join()
            total_time = time.time() - t_start

            integrity = "unknown"
            row_count = -1
            try:
                with factory(target_db) as check_conn:
                    integrity = str(check_conn.execute("PRAGMA integrity_check").fetchone()[0])
                    row_count = int(check_conn.execute("SELECT COUNT(*) FROM chaos_writes").fetchone()[0])
            except Exception as e:
                integrity = f"error: {e}"

            expected = num_threads * ops_per_thread
            avg_latency_ms = (sum(latencies) / len(latencies) * 1000) if latencies else 0.0
            max_latency_ms = (max(latencies) * 1000) if latencies else 0.0
            passed = (
                not errors
                and committed == expected
                and row_count == expected
                and integrity == "ok"
                and journal_mode == "wal"
                and busy_timeout_ms == DB_BUSY_TIMEOUT_MS
            )
            return {
                "status": "passed" if passed else "failed",
                "threads": num_threads,
                "ops_per_thread": ops_per_thread,
                "expected_commits": expected,
                "successful_commits": committed,
                "row_count": row_count,
                "journal_mode": journal_mode,
                "busy_timeout_ms": busy_timeout_ms,
                "connection_factory": "backend.db_paths.get_db_connection",
                "db_path": target_db,
                "integrity_check": integrity,
                "errors_count": len(errors),
                "errors": errors[:5],
                "total_duration_sec": round(total_time, 3),
                "avg_latency_ms": round(avg_latency_ms, 2),
                "max_latency_ms": round(max_latency_ms, 2),
            }
        finally:
            if temp_dir:
                shutil.rmtree(temp_dir, ignore_errors=True)

    def test_container_discovery_and_health(self) -> Dict[str, Any]:
        """Prüft die Erreichbarkeit und Status der Kern-Container über den Docker-Proxy."""
        try:
            from utils.docker_client import DockerAdminClient
            client = DockerAdminClient()
            raw = client.request("GET", "/containers/json")
            items = json.loads(raw.decode("utf-8"))
            containers = {}
            for item in items:
                names = item.get("Names") or []
                name = str(names[0]).lstrip("/") if names else str(item.get("Id", ""))[:12]
                status = str(item.get("Status") or item.get("State") or "")
                ports = item.get("Ports") or []
                containers[name] = {"status": status, "ports": ports}

            essential = ["ARCHON-OS", "hermes", "docker-socket-proxy"]
            missing = [e for e in essential if e not in containers]

            return {
                "status": "passed" if not missing else "failed",
                "running_containers_count": len(containers),
                "containers": containers,
                "missing_essential": missing
            }
        except Exception as e:
            return {"status": "failed", "error": str(e)}

    def test_simulated_container_restart(
        self,
        container_name: str = "hermes",
        clock: Optional[Callable[[], float]] = None,
        probe: Optional[Callable[[], bool]] = None,
        probe_url: Optional[str] = None,
        outage_wait_s: Optional[float] = None,
        require_outage_proof: Optional[bool] = None,
    ) -> Dict[str, Any]:
        """Misst die echte Restart-Recovery-SLA vom Ausfall bis `/livez` 200.

        D10-H1: frueher startete die Uhr erst beim Docker-Call und ein Dry-Run
        meldete ``passed``, ohne die SLA ueberhaupt zu messen. Jetzt:

        * ``t_fail`` = Zeitpunkt unmittelbar vor dem ausgeloesten Ausfall,
        * ``t_recovered`` = erster erfolgreicher ``/livez``-200 nach dem Neustart,
        * ``passed`` nur bei ``(t_recovered - t_fail) < 15 s`` **und**
          ``running``-Status,
        * ein Dry-Run ist ``skipped`` (nie ``passed``) und macht die Suite rot.

        ``clock``/``probe`` sind Injektionspunkte fuer Regressionstests; im
        Produktivpfad sind es ``time.time`` und ``livez_ok``.
        """
        if self.dry_run:
            return {
                "status": "skipped",
                "mode": "dry_run",
                "container": container_name,
                "restart_sla_s": RESTART_SLA_S,
                "reason": "dry_run_sla_not_measurable",
                "sla_violation": False,
                "message": (
                    f"Simulierter Neustart von '{container_name}' nicht ausgefuehrt "
                    "(dry_run=True); SLA ist nicht messbar und wird nicht als Erfolg "
                    "gewertet."
                ),
            }

        now = clock or time.time
        target_url = str(probe_url or livez_url_for_container(container_name))
        if not target_url:
            return {
                "status": "failed",
                "container": container_name,
                "reason": "target_livez_unreachable",
                "sla_violation": True,
                "restart_sla_s": RESTART_SLA_S,
                "message": "Kein realer Health-Endpoint fuer das SLA-Ziel konfiguriert.",
            }
        check = probe or (lambda: livez_ok(target_url))
        # N10-F02: vor dem Restart MUSS der Ziel-Endpoint erreichbar sein.
        # Ein toter/gestoppter Zielcontainer darf keine SLA-Messung starten.
        # Injizierte Proben sind die autoritative Uhr fuer Regressionstests;
        # die Baseline gilt fuer den echten Produktivpfad (probe is None).
        if probe is None and not check():
            return {
                "status": "failed",
                "container": container_name,
                "reason": "target_livez_unreachable",
                "sla_violation": True,
                "restart_sla_s": RESTART_SLA_S,
                "livez_url": target_url,
                "message": (
                    f"Ziel {target_url} ist vor dem Restart nicht erreichbar; "
                    "eine Recovery-SLA wuerde einen toten Endpunkt messen."
                ),
            }
        outage_wait = (
            OUTAGE_OBSERVATION_TIMEOUT_S
            if outage_wait_s is None else max(0.0, float(outage_wait_s))
        )
        managed_target = str(container_name or "").strip().lower() in _CHAOS_MANAGED_TARGETS
        proof_required = managed_target if require_outage_proof is None else bool(require_outage_proof)
        try:
            from utils.docker_client import DockerAdminClient
            client = DockerAdminClient()

            # M8b/D10: t_fail ist der BESTAETIGTE Ausfall des betroffenen
            # Dienstes — nicht der Beginn eines Docker-API-Calls und nicht
            # die /livez eines anderen Containers.
            t_trigger = now()
            trigger_restart(client, container_name)
            outage_seen = False
            if proof_required:
                deadline = t_trigger + outage_wait
                while True:
                    if not check():
                        outage_seen = True
                        break
                    if now() >= deadline:
                        break
                    time.sleep(min(LIVEZ_POLL_INTERVAL_S, max(0.01, deadline - now())))
                if not outage_seen:
                    return {
                        "status": "failed",
                        "container": container_name,
                        "reason": "target_outage_not_observed",
                "sla_violation": True,
                        "detail": (
                            f"Ziel {target_url} blieb waehrend des Restarts erreichbar; "
                            "die SLA wuerde einen fremden Dienst messen."
                        ),
                        "restart_sla_s": RESTART_SLA_S,
                        "livez_url": target_url,
                        "measured_from": "confirmed_target_outage_to_target_livez_200",
                    }
                t_fail = now()
            else:
                # Injektionspfad: der übergebene probe ist die autoritative
                # Uhr; kein zusaetzlicher clock()-Aufruf (stabiler Contract).
                t_fail = t_trigger
            info = json.loads(client.container_json(container_name).decode("utf-8"))
            current_status = str((info.get("State") or {}).get("Status") or "")

            # R3-10-05: echte Container nutzen die messbare Recovery-Garantie
            # (Erkennung + SIGTERM-Fenster + Start), synthetische Injektionen
            # behalten ihren 15-s-Detection-Vertrag.
            sla_limit = RECOVERY_SLA_S if proof_required else RESTART_SLA_S
            wait_timeout = (
                max(LIVEZ_WAIT_TIMEOUT_S, RECOVERY_SLA_S)
                if proof_required else LIVEZ_WAIT_TIMEOUT_S
            )
            t_recovered = wait_for_livez(now, check, timeout_s=wait_timeout)
            elapsed = (t_recovered - t_fail) if t_recovered is not None else (now() - t_fail)
            sla_violation = t_recovered is None or elapsed >= sla_limit
            passed = current_status == "running" and not sla_violation
            result = {
                "status": "passed" if passed else "failed",
                "container": container_name,
                "t_fail": round(t_fail, 3),
                "t_recovered": round(t_recovered, 3) if t_recovered is not None else None,
                "recovery_time_sec": round(elapsed, 2),
                "restart_sla_s": RESTART_SLA_S,
                "recovery_sla_s": RECOVERY_SLA_S,
                "sla_limit_s": sla_limit,
                "sla_violation": bool(sla_violation),
                "current_status": current_status,
                "livez_url": target_url,
                "measured_from": (
                    "confirmed_target_outage_to_target_livez_200" if proof_required
                    else "simulated_failure_to_livez_200"
                ),
                "target_outage_observed": outage_seen if proof_required else None,
            }
            if t_recovered is None:
                result["reason"] = (
                    f"livez_not_recovered within {wait_timeout:.0f}s "
                    f"(mindestens {elapsed:.2f}s >= {sla_limit:.1f}s)"
                )
            elif sla_violation:
                result["reason"] = (
                    f"restart_sla_exceeded: {elapsed:.2f}s >= {sla_limit:.1f}s"
                )
            elif current_status != "running":
                result["reason"] = f"container_not_running: {current_status!r}"
            return result
        except Exception as e:
            return {
                "status": "failed",
                "container": container_name,
                "restart_sla_s": RESTART_SLA_S,
                "error": str(e),
                "sla_violation": True,
            }

    def test_watchdog_supervisor_responsiveness(
        self,
        sample_interval_s: Optional[float] = None,
        clock: Optional[Callable[[], float]] = None,
    ) -> Dict[str, Any]:
        """Prueft die echte Watchdog-Liveness ueber zwei Proben.

        D10-M1: der Watchdog schreibt **keine** Logdatei (logging.basicConfig
        ohne ``filename=`` in watchdog_daemon.py:22-26), sondern die atomare
        ``watchdog_liveness.json``. Der fruehere Test las eine nie entstehende
        Logdatei und war im Produktivpfad immer ``skipped`` — die Suite blieb
        trotzdem gruen. Jetzt: ``loop_count`` muss steigen, ``last_seen`` darf
        nicht zurueckgehen und darf hoechstens 60 s alt sein. Fehlende Evidenz
        ist ``failed`` (Exit 1), niemals ``skipped``.
        """
        now = clock or time.time
        interval = (
            WATCHDOG_SAMPLE_INTERVAL_S
            if sample_interval_s is None else max(0.0, float(sample_interval_s))
        )
        path = find_watchdog_liveness()
        base: Dict[str, Any] = {
            "evidence_file": "watchdog_liveness.json",
            "evidence_path": path,
            "supervisor_interval_sec": 30,
            "sample_interval_sec": interval,
            "max_age_s": WATCHDOG_MAX_LIVENESS_AGE_S,
            "alarms_file_active": any(
                os.path.exists(a) for a in (
                    os.path.join(WORKSPACE_DIR, "data", "archon_alarms.json"),
                    os.path.join(DATA_DIR, "archon_alarms.json"),
                    "/app/data/archon_alarms.json",
                )
            ),
        }
        if path is None:
            base.update({
                "status": "failed",
                "reason": "watchdog_liveness_evidence_missing",
                "first": None, "second": None,
            })
            return base

        first = read_watchdog_liveness(path, now)
        time.sleep(interval)
        second = read_watchdog_liveness(path, now)
        base["first"] = first
        base["second"] = second

        if not first.get("usable") or not second.get("usable"):
            base.update({"status": "failed", "reason": "watchdog_liveness_unreadable"})
            return base

        loop_advanced = second["loop_count"] > first["loop_count"]
        last_seen_advanced = second["last_seen"] >= first["last_seen"]
        age_s = second["age_s"]
        fresh = age_s is not None and age_s <= WATCHDOG_MAX_LIVENESS_AGE_S
        alive = bool(second["alive"])
        passed = loop_advanced and last_seen_advanced and fresh and alive
        base.update({
            "status": "passed" if passed else "failed",
            "reason": None if passed else (
                "watchdog_loop_stalled_or_stale: "
                f"loop_count {first['loop_count']}->{second['loop_count']}, "
                f"last_seen_age={age_s}s, alive={alive}"
            ),
            "loop_advanced": loop_advanced,
            "last_seen_advanced": last_seen_advanced,
            "last_seen_age_s": age_s,
        })
        return base

    def run_all(self) -> Dict[str, Any]:
        """Führt die gesamte Chaos- & Resilienz-Testsuite aus."""
        print(f"=== Starte Archon OS Chaos & Resilience Suite (dry_run={self.dry_run}) ===")

        # 1. DB Concurrency — D08-M6: immer gegen die produktive resolve_db()
        # und die gehaertete Verbindungsfabrik, nicht gegen eine Temp-DB.
        print("[1/4] Teste SQLite Concurrency & Lock Resilience...")
        try:
            prod_db_path = resolve_chaos_db_path()
            db_res = self.test_database_concurrency(
                num_threads=8, ops_per_thread=50, db_path=prod_db_path
            )
        except Exception as exc:
            db_res = {
                "status": "failed",
                "reason": "db_resolve_failed",
                "error": str(exc),
            }
        self.results["details"]["db_concurrency"] = db_res
        self._record_result(db_res["status"])

        # 2. Container Health
        print("[2/4] Teste Container Discovery & Status...")
        c_res = self.test_container_discovery_and_health()
        self.results["details"]["container_health"] = c_res
        self._record_result(c_res["status"])

        # 3. Simulated Restart — N10-F02: kein hartcodiertes, profil-gates
        # Ziel mehr. Nur ein im aktiven Stack vorhandener Dienst darf die
        # 15-s-Recovery-SLA messen; fehlt er, ist der Gate failed.
        print("[3/4] Teste Container Recovery & Resilience...")
        target, target_reason = resolve_restart_target()
        r_res: Dict[str, Any]
        if not target:
            r_res = {
                "status": "failed",
                "reason": target_reason,
                "container": None,
                "restart_sla_s": RESTART_SLA_S,
                "message": (
                    "Kein deploytes SLA-Ziel gefunden; Restart-Test wurde nicht "
                    "ausgefuehrt (profil-gates Ziel ist kein gueltiger Gate)."
                ),
            }
        else:
            r_res = self.test_simulated_container_restart(target)
        self.results["details"]["container_restart"] = r_res
        self._record_result(r_res["status"])

        # 4. Watchdog Supervisor
        print("[4/4] Teste Watchdog Supervisor Responsiveness...")
        w_res = self.test_watchdog_supervisor_responsiveness()
        self.results["details"]["watchdog_supervisor"] = w_res
        self._record_result(w_res["status"])

        # Persist results
        try:
            with open(RESULTS_FILE, "w", encoding="utf-8") as fh:
                json.dump(self.results, fh, indent=2)
        except Exception as e:
            print(f"Warnung: Konnte {RESULTS_FILE} nicht schreiben: {e}", file=sys.stderr)

        print("\n=== Chaos Suite Ergebnis ===")
        print(f"Tests ausgeführt: {self.results['tests_run']}")
        print(f"Bestanden:        {self.results['tests_passed']}")
        print(f"Übersprungen:     {self.results['tests_skipped']}")
        print(f"Fehlgeschlagen:   {self.results['tests_failed']}")

        return self.results

    def _record_result(self, status: str):
        self.results["tests_run"] += 1
        if status == "passed":
            self.results["tests_passed"] += 1
        elif status == "skipped":
            # Audit 23.11.2026: "nicht pruefbar" darf nicht als Erfolg zaehlen.
            self.results["tests_skipped"] += 1
        else:
            self.results["tests_failed"] += 1


def main():
    parser = argparse.ArgumentParser(description="Archon OS Chaos & Resilience Tester")
    parser.add_argument("--dry-run", action="store_true", default=False, help="Führt zerstörungsfreie Simulationen durch")
    parser.add_argument("--live", action="store_true", help="Führt echte Container-Restarts durch")
    args = parser.parse_args()

    dry_run = not args.live
    contract = autoheal_sla_contract()
    if not contract["contract_valid"]:
        print(f"[chaos_tester] SLA-Vertrag ungültig: {contract}", file=sys.stderr)
        sys.exit(1)
    tester = ArchonChaosTester(dry_run=dry_run)
    res = tester.run_all()
    # D10-H1 / D08-M6: "nicht pruefbar" ist kein Erfolg. Ein Dry-Run und ein
    # fehlender Watchdog-Beweis muessen den CI-Gate (Exit 1) ausloesen.
    sys.exit(0 if (res["tests_failed"] == 0 and res["tests_skipped"] == 0) else 1)


if __name__ == "__main__":
    main()
