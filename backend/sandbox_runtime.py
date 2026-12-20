"""
backend/sandbox_runtime.py
M115 Stufe 2 - Runtime-Adapter fuer MicroVM-isolierte Agenten-Sandboxen.

Drei Betriebsmodi:

``strict_microvm``   Fail-Closed. Es MUSS ``runsc`` (gVisor) oder
                     ``kata-runtime`` (Kata Containers) geben; sonst fliegt
                     :class:`SandboxRuntimeUnavailableError`. Geeignet fuer
                     Mandanten mit erhoehtem Isolationsbedarf.
``prefer_microvm``   Default. Nimmt eine MicroVM-Runtime, wenn der Host sie
                     anbietet - und faellt sonst *ehrlich* auf ``runc`` zurueck
                     (``is_microvm=False``), statt Schutz vorzutaeuschen.
``hardened_runc``    Immer ``runc``. Auf diesem Host greift dann M115 Stufe 1
                     (Seccomp-Profil aus ``backend/sandbox_seccomp.py``).

Stdlib-only und ohne jeden Import aus ``backend.*``/``archon.*`` - die Schicht
ist ein Blatt und darf selbst nie Teil eines Import-Zyklus werden. Docker wird
ausschliesslich ueber einen injizierbaren Runner befragt, damit die Tests ohne
Daemon und ohne Linux-Host laufen.
"""

from __future__ import annotations

import json
import logging
import os
from dataclasses import dataclass
from typing import Any, Callable, Dict, List, Literal, Optional, Sequence, Tuple, cast

logger = logging.getLogger("archon.sandbox_runtime")

__all__ = [
    "MICROVM_RUNTIMES",
    "RuntimePolicy",
    "RuntimeProbeResult",
    "SandboxRuntimeUnavailableError",
    "build_runtime_docker_flags",
    "detect_available_runtimes",
    "detect_wasmtime_available",
    "select_code_sandbox_backend",
    "select_sandbox_runtime",
]

RuntimePolicy = Literal["strict_microvm", "prefer_microvm", "hardened_runc"]

#: Reihenfolge zaehlt: ``runsc`` gewinnt gegen ``kata-runtime`` (leichter,
#: kein eigener Kernel-Boot, kleinere Angriffsflaeche im Regelfall).
MICROVM_RUNTIMES: Tuple[str, ...] = ("runsc", "kata-runtime")

DEFAULT_POLICY: RuntimePolicy = "prefer_microvm"
_POLICY_ENV = "ARCHON_SANDBOX_RUNTIME_POLICY"
_VALID_POLICIES: Tuple[str, ...] = ("strict_microvm", "prefer_microvm", "hardened_runc")

#: Docker-Runtime, die als gehaertete Basis dient (Seccomp kommt aus Stufe 1).
_FALLBACK_RUNTIME = "runc"

_DOCKER_INFO_CMD: Tuple[str, ...] = (
    "docker", "info", "--format", "{{json .Runtimes}}",
)
_DOCKER_INFO_TIMEOUT = 10.0


class SandboxRuntimeUnavailableError(RuntimeError):
    """``strict_microvm`` verlangt eine MicroVM-Runtime, keine ist installiert.

    Bewusst ein ``RuntimeError``: das ist die Klasse, die Aufrufer im Sandbox-
    Pfad ohnehin schon behandeln, und sie darf nicht stillschweigend zu einem
    ``runc``-Fallback verkommen.
    """


@dataclass(frozen=True)
class RuntimeProbeResult:
    """Ergebnis einer Runtime-Auswahl - vollstaendig nachvollziehbar."""

    selected_runtime: str
    available_runtimes: Tuple[str, ...]
    is_microvm: bool
    policy: str
    reason: str

    def as_dict(self) -> Dict[str, Any]:
        """Serialisierbar fuer Audit-/Health-Endpunkte."""
        return {
            "selected_runtime": self.selected_runtime,
            "available_runtimes": list(self.available_runtimes),
            "is_microvm": self.is_microvm,
            "policy": self.policy,
            "reason": self.reason,
        }


def _resolve_policy(policy: Optional[str]) -> RuntimePolicy:
    """Prueft die Policy; Default kommt aus der Umgebung."""
    raw = policy if policy is not None else os.environ.get(_POLICY_ENV, DEFAULT_POLICY)
    value = str(raw or "").strip()
    if value not in _VALID_POLICIES:
        raise ValueError(
            f"Ungueltige Sandbox-Runtime-Policy {value!r}; erlaubt: "
            + ", ".join(_VALID_POLICIES)
        )
    return cast(RuntimePolicy, value)


def _parse_runtimes(raw: Any) -> Tuple[str, ...]:
    """Docker liefert ``{"runc": {...}, "runsc": {...}}`` - nur die Keys zaehlen."""
    if isinstance(raw, dict):
        keys: List[Any] = list(raw.keys())
    elif isinstance(raw, (list, tuple)):
        keys = list(raw)
    else:
        return ()
    return tuple(sorted({str(k).strip() for k in keys if str(k).strip()}))


def detect_available_runtimes(
    docker_info_runner: Optional[Callable[[List[str]], Any]] = None,
    *,
    timeout: float = _DOCKER_INFO_TIMEOUT,
) -> Tuple[str, ...]:
    """Fragt die auf dem Host registrierten Docker-Runtimes ab.

    Der Runner bekommt die Argumentliste und darf alles zurueckgeben, was wie
    ``subprocess.run`` aussieht (``.stdout`` als ``str``/``bytes``);
    ``CompletedProcess`` wird genauso akzeptiert wie ein nackter String. Jeder
    Fehler (Docker fehlt, Daemon down, Timeout, kaputtes JSON) fuehrt zu einer
    leeren Tupel - nie zu einem Absturz des Sandbox-Pfads: "keine MicroVM
    erkannt" ist ein legitimes Ergebnis, das fail-closed behandelt wird.
    """
    runner = docker_info_runner
    if runner is None:
        import subprocess

        def runner(argv: List[str]) -> Any:
            return subprocess.run(argv, capture_output=True, text=True, timeout=timeout)

    try:
        proc = runner(list(_DOCKER_INFO_CMD))
    except Exception as exc:
        logger.debug("[SandboxRuntime] docker info fehlgeschlagen: %s", exc)
        return ()

    payload = getattr(proc, "stdout", proc)
    if isinstance(payload, bytes):
        payload = payload.decode("utf-8", errors="replace")
    if not isinstance(payload, str):
        return ()
    text = payload.strip()
    if not text:
        return ()
    try:
        parsed = json.loads(text)
    except (ValueError, TypeError) as exc:
        logger.warning("[SandboxRuntime] docker .Runtimes ist kein JSON: %s", exc)
        return ()
    return _parse_runtimes(parsed)


def select_sandbox_runtime(
    policy: Optional[str] = None,
    available_runtimes: Optional[Sequence[str]] = None,
    preferred: Sequence[str] = MICROVM_RUNTIMES,
) -> RuntimeProbeResult:
    """Waehlt die Runtime gemaess Policy und meldet ehrlich, was sie ist."""
    resolved = _resolve_policy(policy)
    available: Tuple[str, ...] = tuple(
        dict.fromkeys(str(r).strip() for r in (available_runtimes or ()) if str(r).strip())
    )
    order: Tuple[str, ...] = tuple(str(p).strip() for p in preferred if str(p).strip())
    microvm_hit = next((name for name in order if name in available), None)

    if resolved == "hardened_runc":
        return RuntimeProbeResult(
            selected_runtime=_FALLBACK_RUNTIME,
            available_runtimes=available,
            is_microvm=False,
            policy=resolved,
            # Auch wenn runsc da ist: die Policy hat Vorrang, kein stilles Upgrade.
            reason="policy hardened_runc: Seccomp-Hardening (M115 Stufe 1) statt MicroVM",
        )

    if resolved == "strict_microvm":
        if microvm_hit is None:
            raise SandboxRuntimeUnavailableError(
                "strict_microvm verlangt eine MicroVM-Runtime ("
                + " oder ".join(order)
                + "), verfuegbar: "
                + (", ".join(available) or "keine")
            )
        return RuntimeProbeResult(
            selected_runtime=microvm_hit,
            available_runtimes=available,
            is_microvm=True,
            policy=resolved,
            reason=f"strict_microvm: {microvm_hit} erzwungen",
        )

    # prefer_microvm
    if microvm_hit is not None:
        return RuntimeProbeResult(
            selected_runtime=microvm_hit,
            available_runtimes=available,
            is_microvm=True,
            policy=resolved,
            reason=f"prefer_microvm: {microvm_hit} vorhanden",
        )
    return RuntimeProbeResult(
        selected_runtime=_FALLBACK_RUNTIME,
        available_runtimes=available,
        is_microvm=False,
        policy=resolved,
        reason="prefer_microvm: keine MicroVM installiert, Fallback auf gehaertetes runc",
    )


def build_runtime_docker_flags(selection: RuntimeProbeResult) -> List[str]:
    """``--runtime=<name>`` nur fuer echte MicroVMs; ``runc`` bleibt Docker-Default."""
    runtime = selection.selected_runtime
    if runtime in MICROVM_RUNTIMES:
        return [f"--runtime={runtime}"]
    return []


def detect_wasmtime_available() -> bool:
    """M115: Prueft ehrlich, ob ``wasmtime`` im aktuellen Python-Environment importierbar ist."""
    import importlib.util

    return importlib.util.find_spec("wasmtime") is not None


def select_code_sandbox_backend(*, require_wasm: bool = False) -> Dict[str, Any]:
    """M115: Waehlt ``wasmtime`` wenn vorhanden, sonst ehrlich ``process_jail`` (oder fail-closed)."""
    has_wasm = detect_wasmtime_available()
    if has_wasm:
        return {"backend": "wasmtime", "wasm_available": True, "reason": "wasmtime_detected"}
    if require_wasm:
        raise SandboxRuntimeUnavailableError(
            "M115 strict wasm policy aktiv, aber 'wasmtime' ist nicht installiert."
        )
    return {
        "backend": "process_jail",
        "wasm_available": False,
        "reason": "wasmtime_not_installed_fallback_process_jail",
    }
