"""backend/aex_runtime.py — Laufzeit-Executor für den Archon Extension Standard (AEX v1).

Führt validierte AEX-Manifeste (`plugins/aex/<id>/aex.json`) sicher im
Workflow-Runner aus:
- Gemeinsames Projekt-Artefakt-Verzeichnis (`01_PROJEKTE/<project>/02_Arbeitsdaten/<run>/<aex_id>/`)
- OmniRoute-Proxy-Umleitung für externe CLI-Agenten (`OPENAI_BASE_URL` / `ANTHROPIC_BASE_URL`)
- Keine Shell-Interpolation (`shell=False`, strikte Argv-Auflösung + Timeout-Guard)
- Zero-Egress-Prüfung für `http`-Adapter
- Hash-Chained Audit-Receipt pro Ausführung
"""
from __future__ import annotations

import asyncio
import importlib
import inspect
import json
import logging
import os
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

from backend.aex_loader import (
    AEX_ROOT_DIR,
    AexManifest,
    WORKSPACE_DIR,
    build_external_agent_env,
    compute_manifest_sha256,
)

logger = logging.getLogger("archon_os")

_PLACEHOLDER_RE = re.compile(r"\{\{\s*(inputs|outputs|settings)\.([a-zA-Z0-9_-]+)\s*\}\}")
_SAFE_SLUG_RE = re.compile(r"[^a-zA-Z0-9._-]+")
_ALLOWED_PY_PREFIXES = ("backend.", "plugins.")


def _safe_segment(raw: str, fallback: str) -> str:
    cleaned = _SAFE_SLUG_RE.sub("_", str(raw or "").strip()).strip("._")
    return cleaned[:64] or fallback


def prepare_aex_artifact_dir(
    aex_id: str,
    *,
    project_id: str = "default",
    run_id: str = "manual",
    base_dir: Optional[Path] = None,
) -> Path:
    """Erstellt ein isoliertes Artefakt-Verzeichnis für einen AEX-Lauf."""
    root = (Path(base_dir) if base_dir else (WORKSPACE_DIR / "agent_workspace" / "01_PROJEKTE")).resolve()
    proj = _safe_segment(project_id, "default")
    run = _safe_segment(run_id, "manual")
    aid = _safe_segment(aex_id, "aex")
    target = (root / proj / "02_Arbeitsdaten" / run / aid).resolve()
    if not str(target).startswith(str(root)):
        raise ValueError("Path-Traversal im AEX-Artefaktverzeichnis blockiert.")
    target.mkdir(parents=True, exist_ok=True)
    return target


def _resolve_command_args(
    command: List[str],
    *,
    inputs: Dict[str, Any],
    outputs: Dict[str, str],
    settings: Dict[str, Any],
) -> List[str]:
    """Löst `{{inputs.*}}`, `{{outputs.*}}` und `{{settings.*}}` sicher pro Argv-Element auf."""
    resolved: List[str] = []
    for token in command:
        def _sub(match: re.Match[str]) -> str:
            scope, key = match.group(1), match.group(2)
            if scope == "inputs":
                val = inputs.get(key, "")
            elif scope == "outputs":
                val = outputs.get(key, "")
            else:
                val = settings.get(key, "")
            return "" if val is None else str(val)

        out = _PLACEHOLDER_RE.sub(_sub, str(token))
        resolved.append(out)
    return resolved


def _load_manifest_by_id(aex_id: str, root_dir: Optional[Path] = None) -> AexManifest:
    base = (Path(root_dir) if root_dir else AEX_ROOT_DIR).resolve()
    clean_id = str(aex_id or "").strip().lower()
    if clean_id.startswith("aex:"):
        clean_id = clean_id[4:]
    mf_path = (base / clean_id / "aex.json").resolve()
    if not str(mf_path).startswith(str(base)) or not mf_path.is_file():
        raise FileNotFoundError(f"AEX-Manifest nicht gefunden: {clean_id}")
    raw = json.loads(mf_path.read_text(encoding="utf-8"))
    return AexManifest.model_validate(raw)


def _record_aex_audit(aex_id: str, status: str, meta: Dict[str, Any]) -> None:
    try:
        from backend.audit_log import chained_audit_log
        chained_audit_log.record_event("aex_runtime", f"aex_{status}", aex_id, meta)
    except Exception as exc:
        logger.debug("[AEXRuntime] Audit-Log übersprungen: %s", exc)


async def execute_aex_plugin(
    aex_id: str,
    params: Dict[str, Any],
    node: Optional[Dict[str, Any]] = None,
    *,
    root_dir: Optional[Path] = None,
    artifact_base_dir: Optional[Path] = None,
) -> Dict[str, Any]:
    """Führt ein validiertes AEX-Plugin sicher aus und gibt ein standardisiertes Node-Ergebnis zurück."""
    node = node or {}
    try:
        manifest = _load_manifest_by_id(aex_id, root_dir=root_dir)
    except Exception as exc:
        return {"status": "error", "error": str(exc), "content": ""}

    if not manifest.enabled:
        return {
            "status": "blocked",
            "error": f"AEX-Plugin '{manifest.id}' ist deaktiviert.",
            "content": "",
        }

    # Eingaben mit Manifest-Defaults zusammenführen
    merged_inputs: Dict[str, Any] = {}
    for k, port in manifest.inputs.items():
        merged_inputs[k] = "" if port.default is None else port.default
    for k, v in (params or {}).items():
        if v is not None and v != "":
            merged_inputs[k] = v

    missing = [
        k for k, port in manifest.inputs.items()
        if port.required and not str(merged_inputs.get(k, "")).strip()
    ]
    if missing:
        return {
            "status": "error",
            "error": f"Fehlende Pflicht-Parameter für AEX '{manifest.id}': {', '.join(missing)}",
            "content": "",
        }

    project_id = str(node.get("project_id") or node.get("project_folder") or "default")
    run_id = str(node.get("_dag_run_id") or node.get("kanban_task_id") or node.get("id") or "run")
    artifact_dir = prepare_aex_artifact_dir(
        manifest.id,
        project_id=project_id,
        run_id=run_id,
        base_dir=artifact_base_dir,
    )

    # Zielpfade für deklarierte Outputs vorbereiten
    output_paths: Dict[str, str] = {}
    for out_key, out_port in manifest.outputs.items():
        fname = _safe_segment(out_port.filename or f"{out_key}.json", f"{out_key}.out")
        output_paths[out_key] = str(artifact_dir / fname)

    adapter_type = manifest.adapter.type
    mf_sha = compute_manifest_sha256(manifest)
    timeout_sec = int(node.get("timeout_sec") or manifest.adapter.timeout_sec or 120)

    if adapter_type == "cli":
        if not manifest.adapter.command:
            return {"status": "error", "error": "AEX CLI-Adapter hat keinen Startbefehl.", "content": ""}
        argv = _resolve_command_args(
            manifest.adapter.command,
            inputs=merged_inputs,
            outputs=output_paths,
            settings=manifest.settings,
        )
        omni_url = os.environ.get("OMNIROUTE_URL", "http://127.0.0.1:20128/v1")
        extra_env = build_external_agent_env(
            manifest,
            omniroute_url=omni_url,
            artifact_dir=str(artifact_dir),
        )
        proc_env = {**os.environ, **extra_env}
        try:
            proc = await asyncio.create_subprocess_exec(
                *argv,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                cwd=str(artifact_dir),
                env=proc_env,
            )
            stdout_b, stderr_b = await asyncio.wait_for(proc.communicate(), timeout=timeout_sec)
            stdout_txt = stdout_b.decode("utf-8", errors="replace")[:32_000]
            stderr_txt = stderr_b.decode("utf-8", errors="replace")[:8_000]
            ok = proc.returncode == 0
            _record_aex_audit(
                manifest.id,
                "ok" if ok else "failed",
                {
                    "adapter": "cli",
                    "sha256": mf_sha[:16],
                    "returncode": proc.returncode,
                    "artifact_dir": str(artifact_dir),
                },
            )
            return {
                "status": "ok" if ok else "error",
                "returncode": proc.returncode,
                "content": stdout_txt.strip() or stderr_txt.strip(),
                "stderr": stderr_txt.strip(),
                "artifact_dir": str(artifact_dir),
                "outputs": output_paths,
                "aex_id": manifest.id,
                "aex_sha256": mf_sha,
            }
        except asyncio.TimeoutError:
            _record_aex_audit(manifest.id, "timeout", {"timeout_sec": timeout_sec})
            return {"status": "error", "error": f"AEX '{manifest.id}' Timeout nach {timeout_sec}s.", "content": ""}
        except FileNotFoundError:
            return {
                "status": "error",
                "error": f"CLI-Programm '{argv[0]}' für AEX '{manifest.id}' nicht installiert.",
                "content": "",
            }

    if adapter_type == "http":
        endpoint = str(manifest.adapter.endpoint or "").strip()
        if not endpoint:
            return {"status": "error", "error": f"AEX '{manifest.id}': HTTP-Endpoint fehlt.", "content": ""}
        from backend.privacy_router import get_privacy_config
        if bool(get_privacy_config().get("zero_egress_strict")) and not any(
            h in endpoint for h in ("127.0.0.1", "localhost", "http://n8n:", "http://omniroute:")
        ):
            return {"status": "blocked", "error": "ZERO_EGRESS_BLOCKED: Externer AEX-HTTP-Aufruf gesperrt.", "content": ""}
        from utils.safe_http import safe_http_request
        payload = {"inputs": merged_inputs, "settings": manifest.settings, "artifact_dir": str(artifact_dir)}
        resp = await asyncio.to_thread(
            safe_http_request,
            "POST",
            endpoint,
            json_body=payload,
            timeout=timeout_sec,
        )
        ok = 200 <= int(resp.get("status_code", 500)) < 300
        _record_aex_audit(manifest.id, "ok" if ok else "failed", {"adapter": "http", "status_code": resp.get("status_code")})
        return {
            "status": "ok" if ok else "error",
            "content": str(resp.get("text") or resp.get("body") or ""),
            "data": resp.get("json"),
            "artifact_dir": str(artifact_dir),
            "aex_id": manifest.id,
        }

    if adapter_type == "python_module":
        mod_path = str(manifest.adapter.module_path or "").strip()
        if not mod_path.startswith(_ALLOWED_PY_PREFIXES):
            return {"status": "blocked", "error": f"Python-Modul '{mod_path}' nicht in erlaubtem Namespace.", "content": ""}
        mod = importlib.import_module(mod_path)
        fn = getattr(mod, "run_aex", None)
        if not callable(fn):
            return {"status": "error", "error": f"Modul '{mod_path}' exportiert kein run_aex().", "content": ""}
        res = fn(merged_inputs, manifest.settings, str(artifact_dir))
        if inspect.isawaitable(res):
            res = await asyncio.wait_for(res, timeout=timeout_sec)
        _record_aex_audit(manifest.id, "ok", {"adapter": "python_module", "module": mod_path})
        if isinstance(res, dict):
            return {"status": "ok", **res, "artifact_dir": str(artifact_dir), "aex_id": manifest.id}
        return {"status": "ok", "content": str(res), "artifact_dir": str(artifact_dir), "aex_id": manifest.id}

    if adapter_type == "mcp":
        from backend.tool_runtime import execute_agent_tool
        tool_name = str(manifest.settings.get("mcp_tool") or f"aex__{manifest.id.replace('-', '_')}")
        return await execute_agent_tool(
            tool_name=tool_name,
            args=merged_inputs,
            agent_id=str(node.get("agent_id") or "default"),
            session_id=run_id,
            flightlog_run_id=run_id,
        )

    return {"status": "error", "error": f"Unbekannter AEX-Adapter: {adapter_type}", "content": ""}
