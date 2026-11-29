"""M11 [D08-Handoff]: acquire_slot()-Key muss an release_slot() zurueckfliessen."""
from __future__ import annotations

import ast
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "core_dispatcher.py"


def _dispatch_fn():
    tree = ast.parse(SRC.read_text(encoding="utf-8"))
    return next(
        n
        for n in ast.walk(tree)
        if isinstance(n, ast.AsyncFunctionDef)
        and n.name == "dispatch_to_omniroute_or_container"
    )


def test_m11_release_slot_receives_acquired_slot_key():
    fn = _dispatch_fn()
    acquired = []
    released = []
    for node in ast.walk(fn):
        if not isinstance(node, ast.Call) or not isinstance(node.func, ast.Attribute):
            continue
        if node.func.attr == "acquire_slot":
            parent_var = None
            for parent in ast.walk(fn):
                if isinstance(parent, ast.Assign) and node in ast.walk(parent.value):
                    targets = [
                        t.id for t in parent.targets if isinstance(t, ast.Name)
                    ]
                    if targets:
                        parent_var = targets[0]
                    break
            acquired.append(parent_var)
        if node.func.attr == "release_slot":
            released.append(node)
    assert acquired and acquired[0], "acquire_slot() return value is discarded"
    assert released, "release_slot() not called in dispatcher"
    kwargs = {kw.arg: kw.value for kw in released[0].keywords}
    assert "slot_key" in kwargs, "release_slot() has no explicit slot_key"
    assert isinstance(kwargs["slot_key"], ast.Name), kwargs
    assert kwargs["slot_key"].id == acquired[0], (
        kwargs["slot_key"].id,
        acquired[0],
    )
