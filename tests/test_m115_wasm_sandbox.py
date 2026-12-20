"""Unit-Tests fuer M115 (backend/wasm_sandbox.py + code_mode_sandbox.execute_wasm)."""

from __future__ import annotations

from typing import Any, Callable, Dict, List
import pytest

from backend.code_mode_sandbox import execute_wasm
from backend.sandbox_runtime import SandboxRuntimeUnavailableError
from backend.wasm_sandbox import (
    WASM_MAGIC,
    WasmSandboxConfig,
    execute_wasm_module,
    get_wasm_sandbox_status,
)


class _FakeMemory:
    def __init__(self, buf: bytes) -> None:
        self._buf = buf

    def read(self, _caller: Any, start: int, stop: int) -> bytes:
        return self._buf[start:stop]


class _FakeCaller:
    def __init__(self, mem: _FakeMemory) -> None:
        self._mem = mem

    def get(self, name: str) -> Any:
        return self._mem if name == "memory" else None


def _build_fake_wasmtime(*, trap_message: str = "", return_value: int = 42, guest_mem: bytes = b"") -> Any:
    recorded: Dict[str, Any] = {"funcs": {}, "limits": None, "fuel": None}

    class Config:
        consume_fuel: bool = False

    class Engine:
        def __init__(self, cfg: Config) -> None:
            recorded["consume_fuel"] = cfg.consume_fuel

    class Store:
        def __init__(self, _engine: Engine) -> None:
            self._fuel = 0

        def set_fuel(self, fuel: int) -> None:
            self._fuel = fuel
            recorded["fuel"] = fuel

        def get_fuel(self) -> int:
            return max(0, self._fuel - 1234)

        def set_limits(self, **kwargs: Any) -> None:
            recorded["limits"] = kwargs

    class ValType:
        @staticmethod
        def i32() -> str:
            return "i32"

    class FuncType:
        def __init__(self, params: List[str], results: List[str]) -> None:
            self.params = params
            self.results = results

    class Module:
        def __init__(self, _engine: Engine, wasm_bytes: bytes) -> None:
            recorded["wasm_bytes"] = wasm_bytes

    class Instance:
        def exports(self, _store: Store) -> Dict[str, Callable[..., Any]]:
            def _run(_store: Store, *_args: Any) -> Any:
                if trap_message:
                    raise RuntimeError(trap_message)
                caller = _FakeCaller(_FakeMemory(guest_mem))
                log_fn = recorded["funcs"].get(("archon", "log_utf8"))
                cap_fn = recorded["funcs"].get(("archon", "call_capability"))
                if log_fn and guest_mem.startswith(b"hello"):
                    log_fn(caller, 0, 5)
                if cap_fn and b"search_docs" in guest_mem:
                    idx = guest_mem.index(b"search_docs")
                    args_idx = guest_mem.index(b"{")
                    args_len = len(guest_mem) - args_idx
                    recorded["cap_ok_rc"] = cap_fn(caller, idx, len(b"search_docs"), args_idx, args_len)
                    # Also try a forbidden capability
                    if b"drop_db" in guest_mem:
                        d_idx = guest_mem.index(b"drop_db")
                        recorded["cap_denied_rc"] = cap_fn(caller, d_idx, len(b"drop_db"), args_idx, args_len)
                return return_value

            return {"run": _run}

    class Linker:
        def __init__(self, _engine: Engine) -> None:
            pass

        def define_func(
            self,
            mod: str,
            name: str,
            _ft: FuncType,
            fn: Callable[..., Any],
            access_caller: bool = False,
        ) -> None:
            assert access_caller is True
            recorded["funcs"][(mod, name)] = fn

        def instantiate(self, _store: Store, _module: Module) -> Instance:
            return Instance()

    class _FakeModule:
        pass

    mod = _FakeModule()
    mod.Config = Config  # type: ignore[attr-defined]
    mod.Engine = Engine  # type: ignore[attr-defined]
    mod.Store = Store  # type: ignore[attr-defined]
    mod.ValType = ValType  # type: ignore[attr-defined]
    mod.FuncType = FuncType  # type: ignore[attr-defined]
    mod.Module = Module  # type: ignore[attr-defined]
    mod.Linker = Linker  # type: ignore[attr-defined]
    mod.wat2wasm = lambda _text: WASM_MAGIC + b"\x01\x00\x00\x00"  # type: ignore[attr-defined]
    mod.recorded = recorded  # type: ignore[attr-defined]
    return mod


def test_m115_rejects_fs_and_network_policy():
    res = execute_wasm_module(
        WASM_MAGIC + b"\x01\x00\x00\x00",
        config=WasmSandboxConfig(allow_wasi_fs=True),
        require_wasm=False,
    )
    assert res.ok is False
    assert res.error_code == "WASM_POLICY_FORBIDDEN"


def test_m115_fail_closed_when_wasmtime_missing(monkeypatch):
    monkeypatch.setattr("backend.wasm_sandbox.detect_wasmtime_available", lambda: False)
    with pytest.raises(SandboxRuntimeUnavailableError):
        execute_wasm_module(WASM_MAGIC + b"\x01\x00\x00\x00", require_wasm=True)

    res = execute_wasm_module(WASM_MAGIC + b"\x01\x00\x00\x00", require_wasm=False)
    assert res.ok is False
    assert res.error_code == "WASMTIME_UNAVAILABLE"


def test_m115_invalid_magic_rejected():
    fake_wt = _build_fake_wasmtime()
    res = execute_wasm_module(b"not-a-wasm-binary", wasmtime_mod=fake_wt)
    assert res.ok is False
    assert res.error_code == "WASM_INVALID_MAGIC"


def test_m115_executes_with_fuel_memory_limits_and_capability_abi():
    mem = b"hello|search_docs|drop_db|{\"q\":\"archon\"}"
    fake_wt = _build_fake_wasmtime(guest_mem=mem, return_value=7)

    calls: List[tuple[str, Dict[str, Any]]] = []

    class _Broker:
        def call(self, name: str, arguments: Dict[str, Any]) -> Dict[str, Any]:
            calls.append((name, arguments))
            return {"status": "ok", "result": {"hits": 3}}

    res = execute_wasm_module(
        "(module (func (export \"run\") (result i32) i32.const 7))",
        config=WasmSandboxConfig(fuel_limit=100_000, max_memory_bytes=8 * 1024 * 1024),
        broker=_Broker(),
        allowed_capabilities=["search_docs"],
        wasmtime_mod=fake_wt,
    )
    assert res.ok is True
    assert res.return_value == 7
    assert res.stdout == "hello"
    assert res.fuel_consumed == 1234
    assert fake_wt.recorded["consume_fuel"] is True
    assert fake_wt.recorded["fuel"] == 100_000
    assert fake_wt.recorded["limits"]["memory_size"] == 8 * 1024 * 1024
    assert fake_wt.recorded["cap_ok_rc"] == 0
    assert fake_wt.recorded["cap_denied_rc"] == -1
    assert calls == [("search_docs", {"q": "archon"})]
    assert len(res.capability_calls) == 2
    assert res.capability_calls[0]["status"] == "ok"
    assert res.capability_calls[1]["error_code"] == "CAPABILITY_DENIED"


def test_m115_fuel_exhaustion_maps_to_timeout_in_code_mode():
    fake_wt = _build_fake_wasmtime(trap_message="wasm trap: all fuel consumed")
    res = execute_wasm(
        WASM_MAGIC + b"\x01\x00\x00\x00",
        fuel_limit=500,
        wasmtime_mod=fake_wt,
    )
    assert res.ok is False
    assert res.timed_out is True
    assert res.error_class == "WASM_FUEL_EXHAUSTED"


def test_m115_status_reports_defaults():
    st = get_wasm_sandbox_status()
    assert st["wasi_fs_default"] is False
    assert st["network_default"] is False
    assert "archon.call_capability" in st["abi"]
