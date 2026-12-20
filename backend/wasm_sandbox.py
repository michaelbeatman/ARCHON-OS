# -*- coding: utf-8 -*-
"""
backend/wasm_sandbox.py
=======================
M115 - Echte WebAssembly-Tool-Sandbox auf Basis von ``wasmtime``.

Merkmale:
  - Harte Fuel- (CPU-) und Linear-Memory-Limits pro Aufruf.
  - Standardmaessig KEIN Dateisystem- und KEIN Netzwerkzugriff (keine WASI-Preopens).
  - Definiertes Capability-Broker-ABI (``archon.call_capability``, ``archon.log_utf8``):
    Guest-Code kann nur explizit freigegebene Capabilities ueber den Host-Broker
    aufrufen; Antworten werden ueber ``mask_broker_response`` bereinigt.
  - Fail-Closed bei fehlender ``wasmtime``-Runtime (``require_wasm=True`` wirft
    :class:`SandboxRuntimeUnavailableError`).
"""

from __future__ import annotations

import json
import logging
import time
from dataclasses import dataclass, field
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple, Union

from backend.code_mode_capability_broker import mask_broker_response
from backend.sandbox_runtime import (
    SandboxRuntimeUnavailableError,
    detect_wasmtime_available,
)

logger = logging.getLogger("archon.wasm_sandbox")

__all__ = [
    "WASM_MAGIC",
    "WasmSandboxConfig",
    "WasmSandboxResult",
    "execute_wasm_module",
    "get_wasm_sandbox_status",
]

WASM_MAGIC: bytes = b"\x00asm"


@dataclass(frozen=True)
class WasmSandboxConfig:
    """Ressourcen- und Isolationslimits fuer einen einzelnen WASM-Aufruf."""

    fuel_limit: int = 500_000
    max_memory_bytes: int = 16 * 1024 * 1024  # 16 MiB
    max_table_elements: int = 1024
    max_instances: int = 4
    max_output_bytes: int = 8192
    entry_export: str = "run"
    allow_wasi_fs: bool = False
    allow_network: bool = False


@dataclass(frozen=True)
class WasmSandboxResult:
    """Strukturiertes Ergebnis eines WASM-Sandbox-Aufrufs."""

    ok: bool
    backend: str = "wasmtime"
    return_value: Any = None
    stdout: str = ""
    fuel_consumed: int = 0
    fuel_limit: int = 0
    error: str = ""
    error_code: str = ""
    duration_ms: int = 0
    capability_calls: Tuple[Dict[str, Any], ...] = field(default_factory=tuple)


def get_wasm_sandbox_status() -> Dict[str, Any]:
    """Liefert den ehrlichen Laufzeitstatus der M115-WASM-Sandbox."""
    available = detect_wasmtime_available()
    version = ""
    if available:
        try:
            import wasmtime  # type: ignore

            version = str(getattr(wasmtime, "__version__", "installed"))
        except Exception:
            available = False
    return {
        "backend": "wasmtime" if available else "process_jail",
        "wasmtime_available": available,
        "wasmtime_version": version,
        "default_fuel_limit": WasmSandboxConfig.fuel_limit,
        "default_max_memory_bytes": WasmSandboxConfig.max_memory_bytes,
        "wasi_fs_default": False,
        "network_default": False,
        "abi": ["archon.call_capability", "archon.log_utf8"],
    }


def _load_wasmtime(wasmtime_mod: Optional[Any]) -> Optional[Any]:
    if wasmtime_mod is not None:
        return wasmtime_mod
    if not detect_wasmtime_available():
        return None
    try:
        import wasmtime  # type: ignore

        return wasmtime
    except Exception:
        return None


def _read_guest_bytes(caller: Any, ptr: int, length: int, *, max_len: int = 65536) -> bytes:
    """Liest sicher einen Byte-Slice aus dem Guest-Linear-Memory."""
    if ptr < 0 or length < 0 or length > max_len:
        raise ValueError("guest_memory_bounds_violation")
    mem = caller.get("memory")
    if mem is None:
        raise ValueError("guest_memory_export_missing")
    # wasmtime Memory.read(store, start, stop)
    raw = mem.read(caller, ptr, ptr + length)
    return bytes(raw)


def _invoke_broker(broker: Any, name: str, arguments: Dict[str, Any]) -> Dict[str, Any]:
    if broker is None:
        return {"status": "blocked", "error_code": "NO_BROKER", "result": None}
    fn = getattr(broker, "call", None) or getattr(broker, "invoke", None)
    if callable(fn):
        res = fn(name, arguments)
    elif callable(broker):
        res = broker(name, arguments)
    else:
        return {"status": "blocked", "error_code": "INVALID_BROKER", "result": None}
    if not isinstance(res, dict):
        res = {"status": "ok", "result": res}
    return mask_broker_response(res)


def execute_wasm_module(
    wasm_source: Union[bytes, bytearray, str],
    *,
    config: Optional[WasmSandboxConfig] = None,
    broker: Optional[Any] = None,
    allowed_capabilities: Optional[Iterable[str]] = None,
    args: Sequence[Any] = (),
    require_wasm: bool = True,
    wasmtime_mod: Optional[Any] = None,
) -> WasmSandboxResult:
    """Fuehrt ein WebAssembly-Modul (``.wasm``-Bytes oder WAT-Text) isoliert aus.

    Sicherheit:
      - Fuel-Limit bricht Endlosschleifen deterministisch ab (``WASM_FUEL_EXHAUSTED``).
      - ``StoreLimits`` begrenzt Linear-Memory hart auf ``config.max_memory_bytes``.
      - Keine WASI-Dateisystem- oder Netzwerk-Preopens (``allow_wasi_fs=False``,
        ``allow_network=False``).
      - Host-Zugriffe ausschliesslich ueber das Capability-Broker-ABI.
    """
    cfg = config or WasmSandboxConfig()
    started = time.monotonic()

    if cfg.allow_wasi_fs or cfg.allow_network:
        return WasmSandboxResult(
            ok=False,
            fuel_limit=cfg.fuel_limit,
            error="Filesystem- und Netzwerk-Preopens sind in der M115-Tool-Sandbox gesperrt.",
            error_code="WASM_POLICY_FORBIDDEN",
            duration_ms=int((time.monotonic() - started) * 1000),
        )

    wt = _load_wasmtime(wasmtime_mod)
    if wt is None:
        if require_wasm:
            raise SandboxRuntimeUnavailableError(
                "M115 wasmtime-Sandbox angefordert, aber 'wasmtime' ist nicht installiert."
            )
        return WasmSandboxResult(
            ok=False,
            fuel_limit=cfg.fuel_limit,
            error="wasmtime ist auf diesem Host nicht installiert.",
            error_code="WASMTIME_UNAVAILABLE",
            duration_ms=int((time.monotonic() - started) * 1000),
        )

    allowed_set = frozenset(str(c).strip() for c in (allowed_capabilities or ()) if str(c).strip())
    stdout_chunks: List[str] = []
    stdout_len = 0
    cap_audit: List[Dict[str, Any]] = []

    try:
        # 1) Quelle pruefen / WAT kompilieren
        if isinstance(wasm_source, str):
            wat2wasm = getattr(wt, "wat2wasm", None)
            if not callable(wat2wasm):
                return WasmSandboxResult(
                    ok=False,
                    fuel_limit=cfg.fuel_limit,
                    error="wasmtime.wat2wasm ist nicht verfuegbar.",
                    error_code="WASM_WAT_UNSUPPORTED",
                    duration_ms=int((time.monotonic() - started) * 1000),
                )
            wasm_bytes = bytes(wat2wasm(wasm_source))
        elif isinstance(wasm_source, (bytes, bytearray)):
            wasm_bytes = bytes(wasm_source)
        else:
            return WasmSandboxResult(
                ok=False,
                fuel_limit=cfg.fuel_limit,
                error="wasm_source muss bytes oder WAT-Text (str) sein.",
                error_code="WASM_INVALID_INPUT",
                duration_ms=int((time.monotonic() - started) * 1000),
            )

        if not wasm_bytes.startswith(WASM_MAGIC):
            return WasmSandboxResult(
                ok=False,
                fuel_limit=cfg.fuel_limit,
                error="Ungueltiger WebAssembly-Header (erwartet \\x00asm).",
                error_code="WASM_INVALID_MAGIC",
                duration_ms=int((time.monotonic() - started) * 1000),
            )

        # 2) Engine & Store mit Fuel + Memory-Limits aufsetzen
        engine_cfg = wt.Config()
        engine_cfg.consume_fuel = True
        engine = wt.Engine(engine_cfg)
        store = wt.Store(engine)

        if hasattr(store, "set_fuel"):
            store.set_fuel(cfg.fuel_limit)
        elif hasattr(store, "add_fuel"):
            store.add_fuel(cfg.fuel_limit)

        if hasattr(store, "set_limits"):
            store.set_limits(
                memory_size=cfg.max_memory_bytes,
                table_elements=cfg.max_table_elements,
                instances=cfg.max_instances,
            )

        # 3) Capability-Broker-ABI ueber Linker registrieren (keine WASI-Preopens!)
        linker = wt.Linker(engine)
        val_type = getattr(wt, "ValType", None)
        func_type_cls = getattr(wt, "FuncType", None)

        def _host_log_utf8(caller: Any, ptr: int, length: int) -> int:
            nonlocal stdout_len
            try:
                raw = _read_guest_bytes(caller, int(ptr), int(length), max_len=cfg.max_output_bytes)
                text = raw.decode("utf-8", errors="replace")
            except Exception:
                return -1
            remaining = cfg.max_output_bytes - stdout_len
            if remaining <= 0:
                return 0
            chunk = text[:remaining]
            stdout_chunks.append(chunk)
            stdout_len += len(chunk)
            return len(chunk)

        def _host_call_capability(
            caller: Any,
            name_ptr: int,
            name_len: int,
            args_ptr: int,
            args_len: int,
        ) -> int:
            try:
                cap_name = _read_guest_bytes(caller, int(name_ptr), int(name_len), max_len=256).decode("utf-8")
                args_raw = _read_guest_bytes(caller, int(args_ptr), int(args_len), max_len=32768).decode("utf-8")
                parsed_args = json.loads(args_raw) if args_raw.strip() else {}
                if not isinstance(parsed_args, dict):
                    parsed_args = {}
            except Exception:
                cap_audit.append({"capability": "<invalid>", "status": "blocked", "error_code": "ABI_DECODE_ERROR"})
                return -2

            if cap_name not in allowed_set:
                cap_audit.append({"capability": cap_name, "status": "blocked", "error_code": "CAPABILITY_DENIED"})
                return -1

            resp = _invoke_broker(broker, cap_name, parsed_args)
            status = str(resp.get("status") or "error")
            cap_audit.append(
                {
                    "capability": cap_name,
                    "status": status,
                    "error_code": str(resp.get("error_code") or ""),
                }
            )
            return 0 if status == "ok" else -1

        if val_type is not None and func_type_cls is not None and hasattr(linker, "define_func"):
            i32 = val_type.i32()
            linker.define_func(
                "archon",
                "log_utf8",
                func_type_cls([i32, i32], [i32]),
                _host_log_utf8,
                access_caller=True,
            )
            linker.define_func(
                "archon",
                "call_capability",
                func_type_cls([i32, i32, i32, i32], [i32]),
                _host_call_capability,
                access_caller=True,
            )

        # 4) Modul kompilieren, instanziieren & Export aufrufen
        module = wt.Module(engine, wasm_bytes)
        instance = linker.instantiate(store, module)
        exports = instance.exports(store)
        entry = exports.get(cfg.entry_export) if hasattr(exports, "get") else None
        if entry is None:
            return WasmSandboxResult(
                ok=False,
                stdout="".join(stdout_chunks),
                fuel_limit=cfg.fuel_limit,
                error=f"Export '{cfg.entry_export}' im WASM-Modul nicht gefunden.",
                error_code="WASM_EXPORT_NOT_FOUND",
                duration_ms=int((time.monotonic() - started) * 1000),
                capability_calls=tuple(cap_audit),
            )

        ret_val = entry(store, *args)
        remaining_fuel = 0
        if hasattr(store, "get_fuel"):
            remaining_fuel = int(store.get_fuel())
        elif hasattr(store, "fuel_consumed"):
            remaining_fuel = max(0, cfg.fuel_limit - int(store.fuel_consumed()))
        fuel_consumed = max(0, cfg.fuel_limit - remaining_fuel)

        return WasmSandboxResult(
            ok=True,
            return_value=ret_val,
            stdout="".join(stdout_chunks),
            fuel_consumed=fuel_consumed,
            fuel_limit=cfg.fuel_limit,
            duration_ms=int((time.monotonic() - started) * 1000),
            capability_calls=tuple(cap_audit),
        )
    except Exception as exc:
        msg = str(exc)
        low = msg.lower()
        if "fuel" in low or "out of fuel" in low:
            code = "WASM_FUEL_EXHAUSTED"
        elif "memory" in low or "limit" in low:
            code = "WASM_MEMORY_LIMIT_EXCEEDED"
        else:
            code = "WASM_TRAP"
        logger.warning("[WasmSandbox] Ausfuehrung abgebrochen (%s): %s", code, type(exc).__name__)
        return WasmSandboxResult(
            ok=False,
            stdout="".join(stdout_chunks),
            fuel_consumed=cfg.fuel_limit if code == "WASM_FUEL_EXHAUSTED" else 0,
            fuel_limit=cfg.fuel_limit,
            error=f"{code}: {type(exc).__name__}",
            error_code=code,
            duration_ms=int((time.monotonic() - started) * 1000),
            capability_calls=tuple(cap_audit),
        )
