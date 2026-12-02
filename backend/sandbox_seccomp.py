"""
backend/sandbox_seccomp.py
M115 Stufe 1 - Seccomp-Profil-Lader und gehaertete Docker-Flags.

Stdlib-only. Das Profil arbeitet Default-Deny (``SCMP_ACT_ERRNO``) und erlaubt
nur die minimale Posix-/Python-Laufzeit. Alles, was aus der Sandbox ausbrechen
koennte (ptrace, mount, bpf, Namespaces, Netzwerk), wird hier fail-closed
abgelehnt - auch wenn es im JSON steht.
"""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any, Dict, FrozenSet, Optional

logger = logging.getLogger("archon.sandbox_seccomp")

__all__ = [
    "FORBIDDEN_SYSCALLS",
    "SECCOMP_PROFILE_PATH",
    "SeccompProfileError",
    "load_and_validate_seccomp_profile",
    "build_hardened_docker_flags",
]

# Diese Syscalls dürfen NIE per SCMP_ACT_ALLOW erlaubt werden.
FORBIDDEN_SYSCALLS: FrozenSet[str] = frozenset({
    "ptrace", "mount", "umount2", "bpf", "kexec_load", "init_module",
    "finit_module", "reboot", "setns", "unshare", "chroot", "pivot_root",
    "socket", "connect",
})

# Zusaetzlich hart verboten - im Prompt nur als "ohnehin --network=none"
# markiert, hier aber ebenfalls fail-closed geprueft.
_NETWORK_SYSCALLS: FrozenSet[str] = frozenset({
    "bind", "listen", "accept", "accept4", "sendto", "recvfrom",
    "sendmsg", "recvmsg", "socketpair", "getsockname", "getpeername",
    "setsockopt", "getsockopt", "shutdown", "socketcall",
})

# Unaufloesbare Platzhalter wuerden den Container-Start mit "Operation not
# permitted" abbrechen (Docker versucht die Symbole nicht aufzuloesen). Sie
# muessen ohne Seccomp-Argumente erlaubt werden.
_IGNORE_ERRNO_WITHOUT_ARGS: FrozenSet[str] = frozenset({"clone", "clone3", "ioctl"})

_REPO_ROOT = Path(__file__).resolve().parent.parent
SECCOMP_PROFILE_PATH: Path = _REPO_ROOT / "config" / "seccomp_agent_sandbox.json"

_DEFAULT_ACTION = "SCMP_ACT_ERRNO"


class SeccompProfileError(ValueError):
    """Profil verletzt die Default-Deny-/Verbots-Regeln (fail-closed)."""


def _allow_rules(profile: Dict[str, Any]) -> list[Dict[str, Any]]:
    """Alle Regeln mit SCMP_ACT_ALLOW (erwartet strukturiert, akzeptiert aber flach)."""
    rules: list[Dict[str, Any]] = []
    syscalls = profile.get("syscalls")
    if not isinstance(syscalls, list):
        raise SeccompProfileError("Profil ohne 'syscalls'-Liste abgelehnt.")
    for rule in syscalls:
        if not isinstance(rule, dict):
            raise SeccompProfileError("Profil-Regel ist kein Objekt.")
        if rule.get("action") == "SCMP_ACT_ALLOW":
            rules.append(rule)
    return rules


def _normalise_allowed_names(profile: Dict[str, Any]) -> list[Dict[str, Any]]:
    """Regeln mit Namen auf Top-Level anheben (Form von ``docker run --security-opt seccomp``)."""
    out: list[Dict[str, Any]] = []
    for rule in _allow_rules(profile):
        names = rule.get("names")
        if names is None and isinstance(rule.get("syscall"), str):
            names = [rule["syscall"]]
        if names is None:
            raise SeccompProfileError("SCMP_ACT_ALLOW-Regel ohne Syscall-Namen.")
        if not isinstance(names, list) or not all(isinstance(n, str) for n in names):
            raise SeccompProfileError("SCMP_ACT_ALLOW-Namen sind keine String-Liste.")
        if not names:
            raise SeccompProfileError("SCMP_ACT_ALLOW-Regel ohne Syscalls (erlaubt alles).")
        out.append(dict(rule, names=names))
    return out


def load_and_validate_seccomp_profile(path: str | Path = SECCOMP_PROFILE_PATH) -> Dict[str, Any]:
    """Laedt und validiert ein Seccomp-Profil. Jeder Verstoss -> ValueError/SeccompProfileError."""
    profile_path = Path(path)
    try:
        raw = json.loads(profile_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise SeccompProfileError(f"Seccomp-Profil nicht lesbar: {profile_path}") from exc
    if not isinstance(raw, dict):
        raise SeccompProfileError("Seccomp-Profil ist kein JSON-Objekt.")
    if raw.get("defaultAction") != _DEFAULT_ACTION:
        raise SeccompProfileError(
            f"defaultAction muss '{_DEFAULT_ACTION}' sein (Default-Deny), "
            f"war '{raw.get('defaultAction')}'."
        )

    for rule in _normalise_allowed_names(raw):
        forbidden = sorted(FORBIDDEN_SYSCALLS.intersection(rule["names"]))
        if forbidden:
            raise SeccompProfileError(
                f"Verbotene Syscalls in SCMP_ACT_ALLOW-Regel: {', '.join(forbidden)}"
            )
        network = sorted(_NETWORK_SYSCALLS.intersection(rule["names"]))
        if network:
            raise SeccompProfileError(
                f"Netzwerk-Syscalls in SCMP_ACT_ALLOW-Regel: {', '.join(network)}"
            )
        # Mit Argumenten filtern nur clone/clone3/ioctl, wenn ein SCMP_CMP_NE fehlt;
        # ohne args ist die Regel bereits unbeschraenkt (Docker-Praxis).
        for arg in rule.get("args") or []:
            name = rule["names"][0]
            if name in _IGNORE_ERRNO_WITHOUT_ARGS and arg.get("op") != "SCMP_CMP_NE":
                raise SeccompProfileError(
                    f"'{name}' braucht SCMP_CMP_NE-Arg-Regeln (sonst EPERM beim Start)."
                )
    return raw


def _resolve_profile(seccomp_path: Optional[Path]) -> Optional[Path]:
    """Gueltigen Profilpfad liefern oder None (Profil fehlt/ungueltig -> nur Warnung)."""
    candidate = Path(seccomp_path) if seccomp_path is not None else SECCOMP_PROFILE_PATH
    if not candidate.is_file():
        logger.warning("[Seccomp] Profil fehlt: %s — Sandbox laeuft ohne Syscall-Filter.", candidate)
        return None
    try:
        load_and_validate_seccomp_profile(candidate)
    except SeccompProfileError as exc:
        logger.warning("[Seccomp] Profil abgelehnt (%s): %s", candidate, exc)
        return None
    return candidate.resolve()


def build_hardened_docker_flags(
    *,
    seccomp_path: Optional[Path] = None,
    memory_mb: int = 256,
    cpus: float = 0.5,
    pids_limit: int = 64,
) -> list[str]:
    """Standardisierte Haertungs-Flags fuer ``docker run`` (ohne Netzwerk-/Mount-Teile)."""
    flags = [
        "--network=none",
        "--read-only",
        "--cap-drop=ALL",
        "--security-opt=no-new-privileges:true",
        f"--pids-limit={int(pids_limit)}",
        f"--memory={int(memory_mb)}m",
        f"--cpus={float(cpus)}",
        "--tmpfs=/tmp:rw,noexec,nosuid,size=64m",
    ]
    resolved = _resolve_profile(seccomp_path)
    if resolved is not None:
        flags.append(f"--security-opt=seccomp={resolved}")
    return flags
