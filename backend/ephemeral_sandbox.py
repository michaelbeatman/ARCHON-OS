"""
backend/ephemeral_sandbox.py
Flüchtige Code-Sandboxen (Ephemeral Micro-Containers / Runner).
Führt Agenten-Code in isolierten, flüchtigen Umgebungen mit harten Limits
(RAM, CPU, Timeout, optional Netzwerk-Sperre) aus und zerstört den Container sofort danach (Pillar 2 & 6).
"""

import json
import logging
import os
import shlex
import shutil
import socket
import subprocess
import sys
import time
import uuid
from typing import Any, Dict, Optional

from backend.sandbox_seccomp import SECCOMP_PROFILE_PATH, load_and_validate_seccomp_profile
from utils.docker_client import DockerError, docker_cli_host_args, docker_client

logger = logging.getLogger("archon.ephemeral_sandbox")

def _cli_host_args_or_none() -> Optional[list[str]]:
    """Docker-CLI-Host nur ueber Proxy / expliziten Socket (kein roher Fallback)."""
    try:
        return docker_cli_host_args()
    except DockerError as exc:
        logger.info("[Sandbox] Docker-CLI nicht konfiguriert: %s", exc)
        return None

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SANDBOX_TEMP_DIR = "/opt/data/archon_sandbox_runs"

# F5 (Cluster 3): Das Image war ungepinnt (`python:3.11-alpine`) — ein
# nachgeschobener Tag haette beliebigen Code in die Sandbox gebracht.
# Digest am 2026-11-08 per `docker image inspect python:3.11-alpine` ermittelt.
# Override bleibt moeglich, wird aber gegen validate_image_ref geprueft und
# muss einen @sha256:-Digest tragen.
SANDBOX_IMAGE_DEFAULT = (
    "python:3.11-alpine@sha256:bb1d70c1df30d8ee1e05214dbe82d6cdfd29833c1f47ce917f20991aca93acaa"
)
# Netz fuer den Opt-in-Fall: intern (kein Egress), eigener Name, kein Default-Bridge.
SANDBOX_NETWORK = os.environ.get("ARCHON_SANDBOX_NETWORK", "archon-sandbox_net")
ZERO_EGRESS_WORKER_NETWORK = os.environ.get("ARCHON_WORKER_ZERO_EGRESS_NETWORK", "archon-worker-zero-egress_net")
# Nicht root in der Sandbox.
SANDBOX_USER = os.environ.get("ARCHON_SANDBOX_USER", "1000:1000")
SANDBOX_PIDS_LIMIT = 50

class ZeroEgressNetworkIsolationError(RuntimeError):
    """Wird geworfen, wenn ein Worker-/Sandbox-Docker-Netzwerk NICHT als Internal=true (ohne Internet-Route) isoliert ist."""


def _sandbox_image() -> str:
    """Gepinntes Sandbox-Image (Env-Override nur mit Digest)."""
    ref = (os.environ.get("ARCHON_SANDBOX_IMAGE") or "").strip()
    if not ref:
        return SANDBOX_IMAGE_DEFAULT
    if "@sha256:" not in ref or ".." in ref or " " in ref:
        # Fail-safe: ungueltiger Override wird ignoriert, nicht "best effort" benutzt.
        return SANDBOX_IMAGE_DEFAULT
    return ref


def _ensure_sandbox_network(net_name: Optional[str] = None) -> None:
    """Legt `archon-sandbox_net` bzw. `archon-worker-zero-egress_net` als internes Docker-Netz an
    und verifiziert zwingend `Internal == true` (keine Internet-Route, kein NAT-Gateway).
    """
    target_net = (net_name or SANDBOX_NETWORK).strip()
    if target_net in ("host", "bridge", "default"):
        raise ZeroEgressNetworkIsolationError(
            f"Zero-Egress Verletzung: Docker-Netzwerk '{target_net}' besitzt eine Internet-Route und ist für Worker verboten."
        )
    host_args = _cli_host_args_or_none()
    if host_args is None:
        raise ZeroEgressNetworkIsolationError(
            "Zero-Egress-Verifikation nicht moeglich: Docker-CLI-Host not_configured "
            "(kein Proxy und kein expliziter lokaler Socket)."
        )
    try:
        subprocess.run(
            ["docker", *host_args, "network", "create",
             "--internal", target_net],
            capture_output=True, text=True, timeout=10,
        )
    except Exception as exc:
        logger.debug("Docker-Netzwerk '%s' konnte nicht erstellt werden (evtl. bereits vorhanden): %s", target_net, exc)

    # Fail-Closed Verifikation: Existierendes Netzwerk MUSS Internal=true sein (keine Internet-Route!)
    try:
        insp = subprocess.run(
            ["docker", *host_args, "network", "inspect", target_net],
            capture_output=True, text=True, timeout=5,
        )
        if insp.returncode == 0 and insp.stdout.strip():
            data = json.loads(insp.stdout)
            if isinstance(data, list) and data:
                if not bool(data[0].get("Internal", False)):
                    raise ZeroEgressNetworkIsolationError(
                        f"Zero-Egress Verletzung: Docker-Netzwerk '{target_net}' ist NICHT internal (Internal=false, Internet-Route vorhanden) — Ausführung verweigert!"
                    )
    except ZeroEgressNetworkIsolationError:
        raise
    except Exception as exc:
        # FRUEHER: nur geloggt und trotzdem ausgefuehrt. Im Compose-Stack ist
        # NETWORKS=0 fuer den Socket-Proxy, also schlug inspect regelmaessig
        # fehl und die Isolation wurde NIE verifiziert. Jetzt hart fail-closed.
        raise ZeroEgressNetworkIsolationError(
            f"Zero-Egress-Verifikation des Docker-Netzwerks '{target_net}' fehlgeschlagen "
            f"(Isolation nicht verifiziert): {exc}"
        ) from exc
    else:
        if insp.returncode != 0 or not insp.stdout.strip():
            raise ZeroEgressNetworkIsolationError(
                f"Zero-Egress-Verifikation des Docker-Netzwerks '{target_net}' fehlgeschlagen "
                f"(returncode={insp.returncode}) — Ausführung verweigert!"
            )


def _ensure_sandbox_temp_dir():
    """Lazy directory creation - only when actually needed."""
    try:
        os.makedirs(SANDBOX_TEMP_DIR, exist_ok=True)
    except PermissionError:
        # Fallback for test environments without /opt/data access
        import tempfile
        fallback = os.path.join(tempfile.gettempdir(), "archon_sandbox_runs")
        os.makedirs(fallback, exist_ok=True)
        return fallback
    return SANDBOX_TEMP_DIR


def _resolve_host_path(container_path: str) -> Optional[str]:
    """
    Löst einen Container-Pfad auf den entsprechenden Host-Pfad über die gemounteten Volumes auf.

    Priorität:
    1. ARCHON_SANDBOX_HOST_DIR Environment Variable (Override, hat Vorrang)
    2. Automatisch über Docker API: eigenen Container inspizieren, Mounts prüfen,
       längsten Destination-Präfix-Match finden

    Returns:
        Host-Pfad als String, oder None wenn nicht auflösbar.
    """
    # Docker-Mount-Pfade sind IMMER POSIX — auch wenn der Host Windows ist.
    # os.path.* wuerde '/custom/path' auf Windows zu 'C:\\custom\\path' machen.
    import posixpath

    # 1. Override per Environment Variable
    override = os.environ.get("ARCHON_SANDBOX_HOST_DIR")
    if override:
        return posixpath.normpath(override) if override.startswith("/") else os.path.abspath(override)

    # 1b. Expliziter Bare-Metal/CI-Modus: der Pfad IST bereits ein Host-Pfad.
    # Nur per Env-Flag aktivieren — die Resolve-Tests simulieren bewusst einen
    # Container und dürfen hier nicht beeinflusst werden.
    if os.environ.get("ARCHON_SANDBOX_BARE_METAL", "").strip().lower() in ("1", "true", "yes"):
        return container_path if os.path.exists(container_path) else None

    # 2. Eigene Container-ID ermitteln
    container_id = os.environ.get("HOSTNAME") or socket.gethostname()
    if not container_id:
        return None

    # Container-Info via docker_client holen (Allowlist: GET /containers/{id}/json)
    try:
        raw = docker_client.request("GET", f"/containers/{container_id}/json", timeout=5.0)
        info = json.loads(raw.decode("utf-8"))
    except (DockerError, json.JSONDecodeError, UnicodeDecodeError, OSError, AttributeError):
        # AttributeError: socket.AF_UNIX existiert auf Windows nicht — Docker
        # ist dort nicht ueber den Unix-Socket erreichbar.
        return None

    mounts = info.get("Mounts", [])
    if not mounts:
        return None

    # Pfad normalisieren (POSIX — Container-Pfade sind unabhaengig vom Host-OS)
    container_path = posixpath.normpath(container_path)

    # Mount mit längstem Destination-Präfix finden, der container_path abdeckt
    best_match = None
    best_len = -1

    for mount in mounts:
        dest = mount.get("Destination", "")
        src = mount.get("Source", "")
        if not dest or not src:
            continue
        dest = posixpath.normpath(dest)
        src = posixpath.normpath(src)

        # Prüfen ob container_path unter dest liegt (oder genau dest ist)
        try:
            rel = posixpath.relpath(container_path, dest)
            if not rel.startswith(".."):
                # container_path ist unter dest
                if len(dest) > best_len:
                    best_len = len(dest)
                    best_match = (src, dest, rel)
        except ValueError:
            # Kreuz-Device, nicht relativierbar
            continue

    if best_match is None:
        return None

    src, dest, rel = best_match
    if rel == ".":
        return src
    return posixpath.join(src, rel)


def _container_present(name: str) -> Optional[bool]:
    """True/False, falls Docker erreichbar ist, sonst None.

    Ein fehlgeschlagener CLI-Aufruf darf nicht als „Container weg" interpretiert
    werden — sonst würde ein Down-Docker-Daemon ein falsches `destroyed: True`
    erzeugen (Audit C12).
    """
    host_args = _cli_host_args_or_none()
    if host_args is None:
        return None
    try:
        res = subprocess.run(
            ["docker", *host_args, "ps", "-a",
             "--filter", f"name={name}", "--format", "{{.Names}}"],
            capture_output=True, text=True, timeout=10,
        )
    except Exception:
        return None
    if res.returncode != 0:
        return None
    return name in [line.strip() for line in res.stdout.splitlines() if line.strip()]


def _terminate_container(name: str) -> Dict[str, Any]:
    """Killt und entfernt einen Sandbox-Container und verifiziert das Ergebnis.

    `destroyed` wird nur gemeldet, wenn der Container nachweislich nicht mehr
    existiert. Ist Docker nicht mehr erreichbar, bleibt `destroyed: None` und
    `cleanup_unverified: True` (D07/C12) — ein successful `rm -f`-Returncode
    allein ist kein verifizierter Beleg. Bisher wurde `destroyed: True`
    unbedingt zurückgegeben, auch wenn kill und rm scheitern — der Container
    lief dann als Zombie weiter.
    """
    host_args = _cli_host_args_or_none()
    if host_args is None:
        # C12/D07: Docker nicht erreichbar → kein verifizierbarer Beleg.
        # 'destroyed: False' wuerde behaupten, der Container lebe noch;
        # 'destroyed: True' waere ein Fake-Erfolg. Beides ist unzulaessig.
        return {
            "killed": False, "removed": False, "destroyed": None,
            "cleanup_verified": False, "cleanup_unverified": True,
            "not_configured": True, "error_code": "CLEANUP_UNVERIFIED",
        }
    killed = False
    removed = False
    for action in (["kill", name], ["rm", "-f", name]):
        try:
            res = subprocess.run(
                ["docker", *host_args, *action],
                capture_output=True, text=True, timeout=10,
            )
            if action[0] == "kill" and res.returncode == 0:
                killed = True
            elif action[0] == "rm" and res.returncode == 0:
                removed = True
        except Exception:
            continue
    present = _container_present(name)
    if present is None:
        # D07: rm -f mag Erfolg gemeldet haben, ohne Docker ist das Ergebnis
        # nicht verifizierbar — kein 'destroyed: True' aus einem Erfolgs-Returncode.
        destroyed = None
        cleanup_verified = False
    else:
        destroyed = not present
        cleanup_verified = True
    return {
        "killed": killed,
        "removed": removed,
        "destroyed": destroyed,
        "cleanup_verified": cleanup_verified,
        "cleanup_unverified": present is None,
        "error_code": "CLEANUP_UNVERIFIED" if present is None else None,
    }


class EphemeralSandbox:
    def __init__(self, temp_dir: Optional[str] = None):
        self.temp_dir = temp_dir or _ensure_sandbox_temp_dir()

    def execute_in_sandbox(
        self,
        code: str,
        language: str = "python",
        memory_limit_mb: Optional[int] = None,
        cpu_limit: Optional[float] = None,
        timeout_seconds: Optional[int] = None,
        network_enabled: Optional[bool] = None,
        zero_egress_worker_net: Optional[bool] = None,
    ) -> Dict[str, Any]:
        """
        Führt den Code in einem flüchtigen, temporären Docker-Container aus.
        Gibt Ausgaben, Laufzeit, Speicherverbrauch und Exit-Code zurück.
        """
        worker_net_name = ZERO_EGRESS_WORKER_NETWORK
        try:
            from backend.autonomy_settings import get_module_config
            cfg = get_module_config("ephemeral_sandbox")
            if not cfg.get("enabled", True):
                # D07: Modul deaktiviert → es wurde KEIN Container erzeugt.
                # 'destroyed: True' war ein Fake-Erfolg ohne jeden Beleg.
                return {
                    "status": "disabled",
                    "error": "Ephemeral Sandbox ist in den Einstellungen deaktiviert.",
                    "destroyed": None,
                    "cleanup_verified": False,
                    "cleanup_unverified": False,
                    "container_created": False,
                }
            if memory_limit_mb is None:
                memory_limit_mb = int(cfg.get("memory_limit_mb", 512))
            if cpu_limit is None:
                cpu_limit = float(cfg.get("cpu_limit", 1.0))
            if timeout_seconds is None:
                timeout_seconds = int(cfg.get("timeout_seconds", 30))
            if network_enabled is None:
                network_enabled = bool(cfg.get("network_enabled", False))
            if zero_egress_worker_net is None:
                zero_egress_worker_net = bool(cfg.get("zero_egress_worker_net", False))
            if cfg.get("worker_network_name"):
                worker_net_name = str(cfg.get("worker_network_name")).strip()
        except Exception:
            memory_limit_mb = memory_limit_mb or 512
            cpu_limit = cpu_limit or 1.0
            timeout_seconds = timeout_seconds or 30
            network_enabled = bool(network_enabled)
            zero_egress_worker_net = bool(zero_egress_worker_net)

        # Audit D04/MED: kein Docker-Host (Proxy) -> ehrlich not_configured,
        # kein Fallback auf den rohen Unix-Socket und kein Fake-"destroyed".
        host_args = _cli_host_args_or_none()
        if host_args is None:
            return {
                "status": "error",
                "error": "not_configured: DOCKER_HOST-Proxy oder expliziter lokaler Socket erforderlich.",
                "engine": "unavailable",
                "exit_code": -1,
                "stdout": "", "stderr": "",
                "duration_seconds": 0,
                "memory_limit_mb": memory_limit_mb,
                "network_enabled": network_enabled,
                "limits_enforced": False,
                "destroyed": None,
                "cleanup_verified": False,
                "cleanup_unverified": True,
                "error_code": "CLEANUP_UNVERIFIED",
                "container_created": False,
            }

        run_id = f"sandbox-{uuid.uuid4().hex[:8]}"
        run_dir = os.path.join(self.temp_dir, run_id)
        os.makedirs(run_dir, exist_ok=True)
        run_file = os.path.join(run_dir, f"{run_id}.py" if language == "python" else f"{run_id}.sh")
        interpreter = "python" if language == "python" else "sh"

        try:
            with open(run_file, "w", encoding="utf-8") as f:
                f.write(code)

            t0 = time.time()
            # Netz-Isolation: Default `none`; Opt-in/Worker nur ueber verifiziertes `--internal`-Netz.
            if zero_egress_worker_net:
                _ensure_sandbox_network(worker_net_name)
                net_flag = ["--network", worker_net_name]
            elif network_enabled:
                _ensure_sandbox_network()
                net_flag = ["--network", SANDBOX_NETWORK]
            else:
                net_flag = ["--network", "none"]
            # Host-Pfad für isoliertes Per-Run-Verzeichnis auflösen
            host_run_dir = _resolve_host_path(run_dir)
            if not host_run_dir:
                return {
                    "status": "error",
                    "run_id": run_id,
                    "error": "Sandbox-Host-Pfad nicht auflösbar — Ausführung verweigert (Docker-outside-of-Docker Mount fehlgeschlagen).",
                    "engine": "unavailable",
                    "exit_code": -1,
                    "stdout": "",
                    "stderr": "Cannot resolve container path to host path for volume mount.",
                    "duration_seconds": 0,
                    "memory_limit_mb": memory_limit_mb,
                    "network_enabled": network_enabled,
                    "limits_enforced": False,
                    # D07: kein Container erzeugt → kein Fake-"destroyed: True".
                    "destroyed": None,
                    "cleanup_verified": False,
                    "cleanup_unverified": True,
                    "error_code": "CLEANUP_UNVERIFIED",
                    "container_created": False,
                }

            # Docker-Kommando als Liste bauen (kein shell=True, daher sicheres Quoting);
            # shlex.quote ist bei Liste nicht nötig, aber Host-Pfad kann Leerzeichen enthalten.
            # `-H <Host>` ist Pflicht: die CLI folgt sonst global DOCKER_HOST.
            docker_cmd = [
                "docker", *host_args, "run", "--rm",
                "--name", run_id,
            ]
            docker_cmd.extend(net_flag)
            # M115: Syscall-Filter nur mit validiertem Default-Deny-Profil (sonst keins).
            try:
                load_and_validate_seccomp_profile(SECCOMP_PROFILE_PATH)
                sec_flag = [f"--security-opt=seccomp={SECCOMP_PROFILE_PATH}"]
            except ValueError:
                sec_flag = []
            docker_cmd.extend([
                # F5: Haertung — sonst lief Agenten-Code als root mit vollen Caps.
                "--cap-drop=ALL",
                *sec_flag,
                "--security-opt=no-new-privileges:true",
                "--read-only",
                "--tmpfs", "/tmp:rw,nosuid,noexec,size=64m",
                f"--pids-limit={SANDBOX_PIDS_LIMIT}",
                f"--user={SANDBOX_USER}",
                "-m", f"{memory_limit_mb}m",
                "--cpus", str(cpu_limit),
                # Nur lesend & pro Run isoliert: kein paralleler Run sieht fremden Code.
                "-v", f"{host_run_dir}:/sandbox:ro",
                "-w", "/sandbox",
                _sandbox_image(),
                interpreter, f"/sandbox/{os.path.basename(run_file)}"
            ])

            # Prüfe, ob Docker verfügbar ist; andernfalls fail-closed
            use_docker = True
            try:
                chk = subprocess.run(["docker", *host_args, "info"],
                                     capture_output=True, text=True, timeout=3)
                use_docker = chk.returncode == 0
            except Exception:
                use_docker = False

            if use_docker:
                proc = subprocess.run(docker_cmd, capture_output=True, text=True, timeout=timeout_seconds)
                stdout = proc.stdout
                stderr = proc.stderr
                exit_code = proc.returncode
                limits_enforced = True
            else:
                # FAIL-CLOSED: Ohne Docker-Isolation KEINE Ausführung.
                return {
                    "status": "error",
                    "run_id": run_id,
                    "error": "Sandbox-Ausführung ohne Docker-Isolation verweigert (S6-Hardening). Docker CLI oder Daemon nicht verfügbar.",
                    "engine": "unavailable",
                    "exit_code": -1,
                    "stdout": "",
                    "stderr": "Docker not available; host execution prohibited by S6 policy.",
                    "duration_seconds": 0,
                    "memory_limit_mb": memory_limit_mb,
                    "network_enabled": network_enabled,
                    "limits_enforced": False,
                    # F-052: kein Container existierte — 'destroyed: True' wäre
                    # ein Fake-Erfolg. Ehrlich 'nicht anwendbar' melden.
                    "destroyed": None,
                    "cleanup_verified": False,
                    "cleanup_unverified": True,
                    "error_code": "CLEANUP_UNVERIFIED",
                    "container_created": False,
                }

            duration = round(time.time() - t0, 3)

            # D: `--rm` entfernt den Container beim normalen Exit. Bisher wurde
            # `destroyed: True` jedoch ohne jeden Beleg zurueckgegeben. Jetzt
            # verifizieren und bei Bedarf nachtraeumlich aufraeumen.
            present = _container_present(run_id)
            execution_status = "success" if exit_code == 0 else "failed"
            error_code: Optional[str] = None
            if present is None:
                # D07/C12: Docker nicht mehr erreichbar. `--rm` ist die einzige
                # Garantie, aber NICHT verifizierbar — kein Fake-"destroyed: True".
                destroyed = None
                cleanup_verified = False
                error_code = "CLEANUP_UNVERIFIED"
                status = "orphan_suspected"
            elif present:
                # --rm hat nicht gegriffen: explizit killen und entfernen.
                cleanup = _terminate_container(run_id)
                destroyed = cleanup["destroyed"]
                cleanup_verified = cleanup["cleanup_verified"]
                error_code = cleanup.get("error_code")
                status = execution_status
            else:
                destroyed = True
                cleanup_verified = True
                status = execution_status

            return {
                "status": status,
                "execution_status": execution_status,
                "run_id": run_id,
                "engine": "docker_micro_container",
                "language": language,
                "exit_code": exit_code,
                "stdout": stdout[:4000],
                "stderr": stderr[:4000],
                "duration_seconds": duration,
                "memory_limit_mb": memory_limit_mb,
                "network_enabled": network_enabled,
                "limits_enforced": limits_enforced,
                "destroyed": destroyed,
                # Nur behaupten, wenn die Abwesenheit verifiziert wurde.
                "destroyed_via_rm": present is False,
                "cleanup_verified": cleanup_verified,
                "cleanup_unverified": present is None,
                "error_code": error_code,
            }

        except subprocess.TimeoutExpired:
            # `--rm` greift erst, wenn der Container endet. Der CLI-Timeout toetet
            # nur den Client — der Container lief weiter. Deshalb hier explizit
            # killen (und als Sicherheitsnetz entfernen).
            cleanup = _terminate_container(run_id)
            return {
                "status": "timeout",
                "run_id": run_id,
                "container": run_id,
                "error": f"Ausführung überschritt das Timeout-Limit von {timeout_seconds}s.",
                "killed": cleanup["killed"],
                "destroyed": cleanup["destroyed"],
                "cleanup_verified": cleanup["cleanup_verified"],
                "cleanup_unverified": cleanup.get("cleanup_unverified", True),
                "error_code": cleanup.get("error_code"),
            }
        except Exception as e:
            # Auch im generischen Fehlerpfad muss aufgeräumt werden; bisher
            # wurde hier ohne jeden Cleanup-Versuch `destroyed: True` gemeldet.
            cleanup = _terminate_container(run_id)
            return {
                "status": "error",
                "run_id": run_id,
                "error": str(e),
                "killed": cleanup["killed"],
                "destroyed": cleanup["destroyed"],
                "cleanup_verified": cleanup["cleanup_verified"],
                "cleanup_unverified": cleanup.get("cleanup_unverified", True),
                "error_code": cleanup.get("error_code"),
            }
        finally:
            if os.path.exists(run_dir):
                try:
                    shutil.rmtree(run_dir, ignore_errors=True)
                except Exception as exc:
                    logger.debug("Run-Verzeichnis '%s' konnte nicht entfernt werden: %s", run_dir, exc)


ephemeral_sandbox = EphemeralSandbox()