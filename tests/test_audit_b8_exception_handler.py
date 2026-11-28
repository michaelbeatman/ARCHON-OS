"""Audit B8: globaler 500-Catch-All ohne Stacktrace-Leak."""

from __future__ import annotations

import ast
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


def test_generic_exception_handler_registered():
    """Der 500-Catch-All wird zentral in archon.core.exceptions registriert.

    Beweis gegen die ECHTE App (nicht gegen einen Quelltext-String): main.py
    ruft register_exception_handlers_strict(app); dieses haengt den Handler
    aus dem zentralen _EXCEPTION_HANDLERS-Paar an FastAPI.
    """
    from archon.core import exceptions as exc_mod

    assert (Exception, exc_mod.generic_exception_handler) in exc_mod._EXCEPTION_HANDLERS

    import main as app_main

    assert app_main.app.exception_handlers.get(Exception) is exc_mod.generic_exception_handler

    from fastapi import FastAPI

    fresh = FastAPI()
    exc_mod.register_exception_handlers_strict(fresh)
    assert fresh.exception_handlers.get(Exception) is exc_mod.generic_exception_handler

    class _BrokenApp(FastAPI):
        def add_exception_handler(self, exc_class_or_status_code, handler):
            if exc_class_or_status_code is Exception:
                raise RuntimeError("NEGATIVPROBE: catch-all nicht registrierbar")
            return super().add_exception_handler(exc_class_or_status_code, handler)

    with pytest.raises(RuntimeError, match="NEGATIVPROBE"):
        exc_mod.register_exception_handlers_strict(_BrokenApp())

    text = (ROOT / "archon" / "core" / "exceptions.py").read_text(encoding="utf-8")
    tree = ast.parse(text)
    fn = next(n for n in ast.walk(tree)
              if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))
              and n.name == "generic_exception_handler")
    assert fn is not None
    assert "logger.exception" in text
    assert "trace_id" in text
