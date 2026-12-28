"""ARCX-Baustein "graphify-index": beantwortet Fragen zu einem Codeordner über dessen Codegraph.

Braucht das Programm ``graphify`` (Python-Paket ``graphifyy``). Es arbeitet auf einer Kopie ohne Geheimnisse und ohne KI-Aufruf.
"""
from __future__ import annotations

import asyncio
import os
import shutil
from pathlib import Path
from typing import Any, Dict, List

from backend.arcx_harness import HarnessError, copy_workspace, workspace_roots


async def _graphify(args: List[str], folder: Path) -> str:
    env = {"PATH": os.environ.get("PATH", ""), "HOME": str(folder), "LANG": "C.UTF-8"}
    proc = await asyncio.create_subprocess_exec(
        "graphify", *args, cwd=str(folder), env=env, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    try:
        out, err = await proc.communicate()
    finally:
        if proc.returncode is None:  # Zeitgrenze der Laufzeit
            proc.kill()
    if proc.returncode != 0:
        raise ValueError(f"graphify meldet einen Fehler: {(err or out).decode(errors='replace').strip()[-400:]}")
    return out.decode(errors="replace").strip()


async def run_aex(inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str) -> Dict[str, Any]:
    from utils.path_jail import PathJailError, safe_path_within

    question = str(inputs.get("question") or "").strip().lstrip("-")  # darf nie als Option gelten
    if not shutil.which("graphify"):
        return {"status": "error", "error_code": "PROGRAM_MISSING", "content": "",
                "error": "Das Programm graphify ist nicht installiert (Paket graphifyy). Es wurde nichts ausgewertet."}
    copy = Path(artifact_dir) / "quelle"
    try:
        source = safe_path_within(str(inputs.get("workspace_dir") or ""), workspace_roots(), must_exist=True, allow_dirs=True)
        if not Path(source).is_dir():
            raise ValueError("workspace_dir muss ein Ordner sein.")
        await asyncio.to_thread(copy_workspace, Path(source), copy)
        await _graphify(["update", "."], copy)
        answer = await _graphify(["query", question, "--budget", str(int(settings.get("max_tokens") or 2000))], copy)
    except PathJailError:
        return {"status": "error", "error": "Der Ordner liegt außerhalb der erlaubten Ordner.", "content": ""}
    except (HarnessError, ValueError) as exc:
        return {"status": "error", "error": str(exc), "content": ""}
    finally:
        shutil.rmtree(copy, ignore_errors=True)
    return {"status": "ok", "content": answer} if answer else {
        "status": "error", "error": "Der Codegraph enthält dazu nichts.", "content": ""}
