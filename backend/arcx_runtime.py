"""backend/arcx_runtime.py — Laufzeit-Executor für den Archon Extension Standard (AEX v1.1).

Unterstützt alle 9 produktiven AEX-Adapter ohne Fremd-Bloat (100 % Stdlib/Core):
  1. `cli`           — Lokale Prozesse/CLIs/Coding-Agenten (`shell=False`, OmniRoute-Proxy)
  2. `http`          — REST, JSON-RPC, GraphQL, OpenAPI, Webhooks (`.env`-Auth + Zero-Egress)
  3. `mcp`           — MCP-Server via `tool_runtime`
  4. `python_module` — Verifizierte Python-Adapter (`backend.*` / `plugins.*`)
  5. `wasm`          — Echte M115 `wasmtime`-Sandbox (Fuel-/Memory-Caps, 0 WASI-FS/Netz)
  6. `core_hook`     — In-Process Kernel-Hook-Bridge (`backend.plugin_manager`)
  7. `a2a`           — Agent-to-Agent Discovery + Task-Submission (`on_behalf_of`)
  8. `mqtt`          — Reines Stdlib-MQTT-v3.1.1-PUBLISH über Asyncio-TCP (IoT/Industrie 4.0)
  9. `ros2`          — ROS-2-`rosbridge`-JSON-over-WebSocket/HTTP mit hartem `physical_actuation`-Gate
"""
from __future__ import annotations

import asyncio
import base64
import importlib
import inspect
import json
import logging
import os
import re
import shutil
import struct
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

from backend.arcx_harness import HarnessDriver, foreign_process_env, run_harness
from backend.arcx_harness_claude import ClaudeCodeDriver
from backend.arcx_harness_codex import CodexDriver
from backend.arcx_harness_opencode import OpenCodeDriver
from backend.arcx_loader import (
    AEX_ROOT_DIR,
    WORKSPACE_DIR,
    AexManifest,
    approval_required,
    build_external_agent_env,
    compute_manifest_sha256,
    resolve_aex_credential_values,
)

logger = logging.getLogger("archon_os")

# adapter.protocol -> Treiber. Weitere Programme brauchen nur einen Treiber und ein Manifest.
_HARNESS_DRIVERS: Dict[str, HarnessDriver] = {
    "claude_print": ClaudeCodeDriver(),
    "codex_exec": CodexDriver(),
    "opencode_run": OpenCodeDriver(),
}


def check_harness_login(protocol: str) -> None:
    """Vor der Freigabe pruefen, ob das Programm angemeldet ist. Sonst ``HarnessError``."""
    driver = _HARNESS_DRIVERS.get(protocol)
    binary = shutil.which(driver.program) if driver else None
    if driver and binary:
        driver.prepaid(binary)


_PLACEHOLDER_RE = re.compile(r"\{\{\s*(inputs|outputs|settings)\.([a-zA-Z0-9_-]+)\s*\}\}")
_SAFE_SLUG_RE = re.compile(r"[^a-zA-Z0-9._-]+")
_ALLOWED_PY_PREFIXES = ("backend.", "plugins.")
_LOCAL_HOSTS = ("127.0.0.1", "localhost", "::1", "n8n", "omniroute", "host.docker.internal")


def _safe_segment(raw: str, fallback: str) -> str:
    cleaned = _SAFE_SLUG_RE.sub("_", str(raw or "").strip()).strip("._")
    return cleaned[:64] or fallback


def _is_local_endpoint(endpoint: str) -> bool:
    try:
        host = (urlparse(endpoint).hostname or "").lower()
        return host in _LOCAL_HOSTS or host.endswith(".local")
    except Exception:
        return False


def _zero_egress_blocked(endpoint: str) -> bool:
    try:
        from backend.privacy_router import get_privacy_config
        if bool(get_privacy_config().get("zero_egress_strict")) and not _is_local_endpoint(endpoint):
            return True
    except Exception:
        pass
    return False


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


def _dry_run_text(detail: str) -> str:
    """Ein Probelauf startet, sendet und prueft nichts am Ziel. Der Text darf nichts anderes vermuten lassen."""
    return f"[DRY-RUN] Es wurde nichts ausgeführt, nichts gesendet und nicht geprüft, ob das Ziel vorhanden ist. {detail}"


def _load_manifest_by_id(aex_id: str, root_dir: Optional[Path] = None) -> AexManifest:
    base = (Path(root_dir) if root_dir else AEX_ROOT_DIR).resolve()
    clean_id = str(aex_id or "").strip().lower()
    if clean_id.startswith("aex:"):
        clean_id = clean_id[4:]
    if clean_id.startswith("arcx:"):
        clean_id = clean_id[5:]
    target_dir = (base / clean_id).resolve()
    if not str(target_dir).startswith(str(base)):
        raise FileNotFoundError(f"ARCX-Manifest nicht gefunden: {clean_id}")
    mf_path = next((target_dir / n for n in ("arcx.json", "aex.json") if (target_dir / n).is_file()), None)
    if mf_path is None:
        raise FileNotFoundError(f"ARCX-Manifest nicht gefunden: {clean_id}")
    raw = json.loads(mf_path.read_text(encoding="utf-8"))
    return AexManifest.model_validate(raw)


def _record_aex_audit(aex_id: str, status: str, meta: Dict[str, Any]) -> None:
    try:
        from backend.audit_log import chained_audit_log
        chained_audit_log.record_event("aex_runtime", f"aex_{status}", aex_id, meta)
    except Exception as exc:
        logger.debug("[AEXRuntime] Audit-Log übersprungen: %s", exc)


def _build_http_auth_headers(manifest: AexManifest, cred_values: Dict[str, str]) -> Dict[str, str]:
    """Baut Auth-Header ausschließlich aus deklarierten `.env`-Credentials."""
    headers: Dict[str, str] = {"Content-Type": "application/json", "User-Agent": "Archon-OS-AEX/1.1"}
    auth_type = manifest.adapter.auth_type
    if auth_type == "none" or not manifest.credentials:
        return headers
    first = manifest.credentials[0]
    secret = cred_values.get(first.env_key, "")
    if not secret:
        return headers
    if auth_type == "bearer":
        headers["Authorization"] = f"Bearer {secret}"
    elif auth_type == "api_key":
        hdr = first.auth_header.strip() or "X-API-Key"
        headers[hdr] = secret
    elif auth_type == "basic":
        user_val = cred_values.get(manifest.credentials[1].env_key, "") if len(manifest.credentials) > 1 else ""
        token = base64.b64encode(f"{user_val}:{secret}".encode("utf-8")).decode("ascii")
        headers["Authorization"] = f"Basic {token}"
    return headers


# ---------------------------------------------------------------------------
# Pure-Python MQTT v3.1.1 PUBLISH (Zero External Dependencies)
# ---------------------------------------------------------------------------


def _mqtt_encode_remaining_length(length: int) -> bytes:
    out = bytearray()
    while True:
        digit = length % 128
        length //= 128
        if length > 0:
            digit |= 0x80
        out.append(digit)
        if length <= 0:
            break
    return bytes(out)


def _mqtt_encode_str(text: str) -> bytes:
    raw = text.encode("utf-8")
    return struct.pack("!H", len(raw)) + raw


def build_mqtt_publish_packets(
    *,
    client_id: str,
    topic: str,
    payload: bytes,
    username: str = "",
    password: str = "",
) -> tuple[bytes, bytes, bytes]:
    """Erzeugt standardkonforme MQTT-3.1.1-Pakete (CONNECT, PUBLISH QoS 0, DISCONNECT)."""
    connect_flags = 0x02  # Clean Session
    var_payload = _mqtt_encode_str(client_id)
    if username:
        connect_flags |= 0x80
        var_payload += _mqtt_encode_str(username)
    if password:
        connect_flags |= 0x40
        var_payload += _mqtt_encode_str(password)
    var_header = _mqtt_encode_str("MQTT") + bytes([0x04, connect_flags]) + struct.pack("!H", 30)
    connect_body = var_header + var_payload
    pkt_connect = bytes([0x10]) + _mqtt_encode_remaining_length(len(connect_body)) + connect_body

    pub_body = _mqtt_encode_str(topic) + payload
    pkt_publish = bytes([0x30]) + _mqtt_encode_remaining_length(len(pub_body)) + pub_body
    pkt_disconnect = bytes([0xE0, 0x00])
    return pkt_connect, pkt_publish, pkt_disconnect


async def _mqtt_publish_async(
    host: str,
    port: int,
    *,
    topic: str,
    payload: bytes,
    client_id: str,
    username: str = "",
    password: str = "",
    timeout: float = 10.0,
) -> Dict[str, Any]:
    pkt_conn, pkt_pub, pkt_disc = build_mqtt_publish_packets(
        client_id=client_id,
        topic=topic,
        payload=payload,
        username=username,
        password=password,
    )
    reader, writer = await asyncio.wait_for(asyncio.open_connection(host, port), timeout=timeout)
    try:
        writer.write(pkt_conn)
        await writer.drain()
        connack = await asyncio.wait_for(reader.readexactly(4), timeout=timeout)
        if len(connack) < 4 or connack[0] != 0x20 or connack[3] != 0x00:
            raise RuntimeError(f"MQTT CONNACK abgelehnt (rc={connack[3] if len(connack) >= 4 else '?'})")
        writer.write(pkt_pub)
        writer.write(pkt_disc)
        await writer.drain()
    finally:
        writer.close()
        try:
            await writer.wait_closed()
        except Exception:
            pass
    return {"broker": f"{host}:{port}", "topic": topic, "bytes_sent": len(payload)}


# ---------------------------------------------------------------------------
# Pure-Python RFC-6455 WebSocket Text Send (for ROS 2 rosbridge_suite)
# ---------------------------------------------------------------------------


def _ws_build_client_text_frame(message: str) -> bytes:
    payload = message.encode("utf-8")
    mask = os.urandom(4)
    length = len(payload)
    header = bytearray([0x81])  # FIN + text frame
    if length < 126:
        header.append(0x80 | length)
    elif length < 65536:
        header.append(0x80 | 126)
        header.extend(struct.pack("!H", length))
    else:
        header.append(0x80 | 127)
        header.extend(struct.pack("!Q", length))
    header.extend(mask)
    masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
    return bytes(header) + masked


def _validate_egress_endpoint(endpoint: str, *, allowed_schemes: tuple[str, ...]) -> tuple[str, int, str]:
    """WP-3 H-02: Prueft Schema, Steuerzeichen (CR/LF-Smuggling) und Egress-Guard."""
    from utils.egress_guard import check_target_url

    raw = str(endpoint or "").strip()
    if not raw or any(ch in raw for ch in ("\r", "\n", "\x00", " ", "\t")):
        raise ValueError("Ungueltige Zieladresse (Steuer- oder Leerzeichen).")
    parsed = urlparse(raw)
    scheme = (parsed.scheme or "").lower()
    if scheme not in allowed_schemes:
        raise ValueError(f"Nicht erlaubtes Schema '{scheme}' (erlaubt: {', '.join(allowed_schemes)}).")
    host = (parsed.hostname or "").strip()
    if not host or any(ch in host for ch in ("\r", "\n", "\x00", " ", "\t", "@")):
        raise ValueError("Ungueltiger Zielhost.")
    default_port = 1883 if scheme.startswith("mqtt") else (443 if scheme == "wss" else 9090)
    port = int(parsed.port or default_port)
    path = parsed.path or "/"
    if any(ch in path for ch in ("\r", "\n", "\x00", " ", "\t")):
        raise ValueError("Ungueltiger Pfad im Endpunkt.")
    # Lokale Dienste (localhost/127.0.0.1/::1) bleiben fuer lokale MQTT/ROS2-Broker
    # nutzbar; alle anderen Ziele muessen den Egress-Guard passieren (blockt IMDS/LAN-SSRF).
    if host.lower() not in ("127.0.0.1", "localhost", "::1"):
        check_target_url(f"http://{host}:{port}{path}")
    return host, port, path


async def _rosbridge_ws_send(ws_url: str, message_obj: Dict[str, Any], *, timeout: float = 10.0) -> Dict[str, Any]:
    host, port, path = _validate_egress_endpoint(ws_url, allowed_schemes=("ws", "wss"))
    ws_key = base64.b64encode(os.urandom(16)).decode("ascii")
    handshake = (
        f"GET {path} HTTP/1.1\r\n"
        f"Host: {host}:{port}\r\n"
        f"Upgrade: websocket\r\n"
        f"Connection: Upgrade\r\n"
        f"Sec-WebSocket-Key: {ws_key}\r\n"
        f"Sec-WebSocket-Version: 13\r\n\r\n"
    ).encode("ascii")
    ssl_ctx = True if urlparse(ws_url).scheme.lower() == "wss" else None
    reader, writer = await asyncio.wait_for(asyncio.open_connection(host, port, ssl=ssl_ctx), timeout=timeout)
    try:
        writer.write(handshake)
        await writer.drain()
        resp_hdr = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), timeout=timeout)
        if b"101 " not in resp_hdr.split(b"\r\n", 1)[0]:
            raise RuntimeError("ROS2 rosbridge WebSocket-Upgrade fehlgeschlagen")
        wire = json.dumps(message_obj, ensure_ascii=False)
        writer.write(_ws_build_client_text_frame(wire))
        await writer.drain()
        return {"endpoint": ws_url, "op": message_obj.get("op"), "sent_bytes": len(wire)}
    finally:
        writer.close()
        try:
            await writer.wait_closed()
        except Exception:
            pass


async def _run_cli_adapter(
    manifest: AexManifest,
    merged_inputs: Dict[str, Any],
    node: Dict[str, Any],
    output_paths: Dict[str, str],
    artifact_dir: Path,
    timeout_sec: int,
    *,
    dry_run: bool,
) -> Dict[str, Any]:
    """Lokales Programm starten. Agenten-Programme laufen ueber ihren Harness-Treiber."""
    mf_sha = compute_manifest_sha256(manifest)
    if not manifest.adapter.command:
        return {"status": "error", "error": "AEX CLI-Adapter hat keinen Startbefehl.", "content": ""}
    argv = _resolve_command_args(
        manifest.adapter.command,
        inputs=merged_inputs,
        outputs=output_paths,
        settings=manifest.settings,
    )
    if dry_run:
        return {
            "status": "ok",
            "dry_run": True,
            "adapter": "cli",
            "argv": argv,
            "content": _dry_run_text(f"Befehl: {' '.join(argv)}"),
            "aex_id": manifest.id,
        }
    driver = _HARNESS_DRIVERS.get(manifest.adapter.protocol)
    if driver is not None:
        res = await run_harness(
            driver, inputs=merged_inputs, settings=manifest.settings, node=node,
            artifact_dir=artifact_dir, timeout_sec=timeout_sec,
        )
        _record_aex_audit(manifest.id, "ok" if res["status"] == "ok" else "failed", {
            "adapter": "cli", "harness": driver.program, "sha256": mf_sha[:16],
            "error_code": res.get("error_code", ""), "cost_usd": res.get("cost_usd"),
        })
        return {**res, "aex_id": manifest.id, "aex_sha256": mf_sha}
    omni_url = os.environ.get("OMNIROUTE_URL", "http://127.0.0.1:20128/v1")
    extra_env = build_external_agent_env(
        manifest,
        omniroute_url=omni_url,
        artifact_dir=str(artifact_dir),
    )
    proc_env = foreign_process_env(extra_env)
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
            {"adapter": "cli", "sha256": mf_sha[:16], "returncode": proc.returncode},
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
        return {"status": "error", "error": f"CLI-Programm '{argv[0]}' für AEX '{manifest.id}' nicht installiert.", "content": ""}


async def execute_aex_plugin(
    aex_id: str,
    params: Dict[str, Any],
    node: Optional[Dict[str, Any]] = None,
    *,
    root_dir: Optional[Path] = None,
    artifact_base_dir: Optional[Path] = None,
    dry_run: bool = False,
) -> Dict[str, Any]:
    """Führt ein validiertes AEX-Plugin sicher aus und gibt ein standardisiertes Node-Ergebnis zurück."""
    node = node or {}
    try:
        manifest = _load_manifest_by_id(aex_id, root_dir=root_dir)
    except Exception as exc:
        return {"status": "error", "error": str(exc), "content": ""}

    if not manifest.enabled and not dry_run:
        return {
            "status": "blocked",
            "error": f"AEX-Plugin '{manifest.id}' ist deaktiviert.",
            "content": "",
        }

    if manifest.verification.state == "broken":
        return {
            "status": "error",
            "error_code": "NOT_WORKING",
            "error": f"Der Baustein „{manifest.name}“ funktioniert noch nicht. {manifest.verification.note}".strip(),
            "content": "",
        }

    # Eingaben mit Manifest-Defaults zusammenführen
    merged_inputs: Dict[str, Any] = {}
    for k, port in manifest.inputs.items():
        merged_inputs[k] = "" if port.default is None else port.default
    for k, v in (params or {}).items():
        if v is not None and v != "":
            merged_inputs[k] = v

    effective_dry_run = bool(dry_run or merged_inputs.get("dry_run") is True or manifest.settings.get("dry_run_default") is True)

    # Pflicht-Parameter nur bei Nicht-Dry-Run erzwingen
    if not dry_run:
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

    # Sicherheits-Gate (AEX v1.1 Safety-Profil — greift fuer ERP-Write & Robotik!)
    if not effective_dry_run:
        # Nur der Workflow-Runner setzt diese Felder, nie ein Parameter des Bausteins.
        hitl_approved = bool(node.get("hitl_approved"))
        passkey_verified = bool(node.get("passkey_verified"))
        if manifest.safety.side_effects == "physical_actuation" and (not hitl_approved or not passkey_verified):
            _record_aex_audit(manifest.id, "blocked_physical_safety", {"side_effects": "physical_actuation"})
            return {
                "status": "blocked",
                "error_code": "PHYSICAL_ACTUATION_GATE_REQUIRED",
                "error": f"AEX '{manifest.id}' (physical_actuation) verlangt Dry-Run/Simulation oder explizite HITL- + FIDO2-Passkey-Freigabe.",
                "content": "",
            }
        if approval_required(manifest.safety.model_dump(), merged_inputs.get("action")) and not hitl_approved:
            _record_aex_audit(manifest.id, "blocked_hitl", {"side_effects": manifest.safety.side_effects})
            return {
                "status": "blocked",
                "error_code": "HITL_APPROVAL_REQUIRED",
                "error": f"AEX '{manifest.id}' erfordert eine menschliche HITL-Freigabe (oder dry_run=true).",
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

    output_paths: Dict[str, str] = {}
    for out_key, out_port in manifest.outputs.items():
        fname = _safe_segment(out_port.filename or f"{out_key}.json", f"{out_key}.out")
        output_paths[out_key] = str(artifact_dir / fname)

    adapter_type = manifest.adapter.type
    timeout_sec = int(node.get("timeout_sec") or manifest.adapter.timeout_sec or 120)
    cred_values = resolve_aex_credential_values(manifest)

    # 1) CLI-Adapter
    if adapter_type == "cli":
        return await _run_cli_adapter(
            manifest, merged_inputs, node, output_paths, artifact_dir, timeout_sec, dry_run=dry_run,
        )

    # 2) HTTP / REST / JSON-RPC / GraphQL / OpenAPI / Webhook-Adapter
    if adapter_type == "http":
        endpoint = str(manifest.adapter.endpoint or "").strip()
        if not endpoint:
            return {"status": "error", "error": f"AEX '{manifest.id}': HTTP-Endpoint fehlt.", "content": ""}
        if _zero_egress_blocked(endpoint):
            return {"status": "blocked", "error": "ZERO_EGRESS_BLOCKED: Externer AEX-HTTP-Aufruf gesperrt.", "content": ""}
        headers = _build_http_auth_headers(manifest, cred_values)
        proto = manifest.adapter.protocol or "rest"
        if proto == "jsonrpc":
            payload: Dict[str, Any] = {
                "jsonrpc": "2.0",
                "method": str(merged_inputs.get("method") or manifest.settings.get("default_method") or "call"),
                "params": merged_inputs.get("params") if isinstance(merged_inputs.get("params"), dict) else merged_inputs,
                "id": 1,
            }
        elif proto == "graphql":
            payload = {"query": str(merged_inputs.get("query") or ""), "variables": merged_inputs.get("variables") or {}}
        else:
            payload = {"inputs": merged_inputs, "settings": manifest.settings, "artifact_dir": str(artifact_dir)}

        if effective_dry_run:
            return {
                "status": "ok",
                "dry_run": True,
                "adapter": "http",
                "protocol": proto,
                "endpoint": endpoint,
                "auth_configured": bool(headers.get("Authorization") or any(k not in ("Content-Type", "User-Agent") for k in headers)),
                "content": _dry_run_text(f"Ziel: {endpoint}"),
                "aex_id": manifest.id,
            }

        from utils.safe_http import safe_http_request

        headers.setdefault("Content-Type", "application/json")
        body_bytes = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        status_code, _resp_headers, raw_bytes = await asyncio.to_thread(
            safe_http_request,
            endpoint,
            method="POST",
            headers=headers,
            data=body_bytes,
            timeout=float(timeout_sec),
        )
        body_text = raw_bytes.decode("utf-8", errors="replace")
        try:
            parsed_json: Any = json.loads(body_text) if body_text.strip() else None
        except Exception:
            parsed_json = None
        ok = 200 <= status_code < 300
        _record_aex_audit(manifest.id, "ok" if ok else "failed", {"adapter": "http", "protocol": proto, "status_code": status_code})
        return {
            "status": "ok" if ok else "error",
            "content": body_text,
            "data": parsed_json,
            "artifact_dir": str(artifact_dir),
            "aex_id": manifest.id,
        }

    # 3) Python-Module-Adapter
    if adapter_type == "python_module":
        mod_path = str(manifest.adapter.module_path or "").strip()
        if dry_run:
            return {
                "status": "ok",
                "dry_run": True,
                "adapter": "python_module",
                "module_path": mod_path,
                "content": _dry_run_text(f"Python-Modul: {mod_path}"),
                "aex_id": manifest.id,
            }
        if not mod_path.startswith(_ALLOWED_PY_PREFIXES):
            return {"status": "blocked", "error": f"Python-Modul '{mod_path}' nicht in erlaubtem Namespace.", "content": ""}
        mod = importlib.import_module(mod_path)
        fn = getattr(mod, "run_aex", None)
        if not callable(fn):
            return {"status": "error", "error": f"Modul '{mod_path}' exportiert kein run_aex().", "content": ""}
        # Bezahlte Bausteine brauchen Schritt (Budget, Aufgabe) und Zugangsdaten. Nur wer sie nennt, bekommt sie.
        context = {"node": {**node, "timeout_sec": timeout_sec}, "credentials": cred_values}
        wanted = inspect.signature(fn).parameters
        res = fn(merged_inputs, manifest.settings, str(artifact_dir), **{k: v for k, v in context.items() if k in wanted})
        if inspect.isawaitable(res):
            res = await asyncio.wait_for(res, timeout=timeout_sec)
        failed = isinstance(res, dict) and res.get("status") in ("error", "blocked")
        _record_aex_audit(manifest.id, "failed" if failed else "ok", {"adapter": "python_module", "module": mod_path})
        if isinstance(res, dict):
            return {"status": "ok", **res, "artifact_dir": str(artifact_dir), "aex_id": manifest.id}
        return {"status": "ok", "content": str(res), "artifact_dir": str(artifact_dir), "aex_id": manifest.id}

    # 4) MCP-Adapter
    if adapter_type == "mcp":
        tool_name = str(manifest.settings.get("mcp_tool") or f"aex__{manifest.id.replace('-', '_')}")
        if dry_run:
            return {"status": "ok", "dry_run": True, "adapter": "mcp", "tool_name": tool_name, "content": _dry_run_text(f"MCP-Werkzeug: {tool_name}"), "aex_id": manifest.id}
        from backend.tool_runtime import execute_agent_tool
        return await execute_agent_tool(
            tool_name=tool_name,
            args=merged_inputs,
            agent_id=str(node.get("agent_id") or "default"),
            session_id=run_id,
            flightlog_run_id=run_id,
        )

    # 5) WASM-Adapter (M115 wasmtime-Sandbox)
    if adapter_type == "wasm":
        from backend.wasm_sandbox import (
            WasmSandboxConfig,
            execute_wasm_module,
            get_wasm_sandbox_status,
        )
        wasm_file = str(manifest.adapter.wasm_path or "").strip()
        if dry_run:
            return {
                "status": "ok",
                "dry_run": True,
                "adapter": "wasm",
                "wasm_status": get_wasm_sandbox_status(),
                "content": _dry_run_text(f"WASM-Datei: {wasm_file or 'keine'}"),
                "aex_id": manifest.id,
            }
        workspace_root = WORKSPACE_DIR.resolve()
        w_path = (workspace_root / wasm_file).resolve() if wasm_file else None
        if w_path is not None and not w_path.is_relative_to(workspace_root):
            return {"status": "blocked", "error": "Path-Traversal im WASM-Modulpfad blockiert.", "content": ""}
        if not w_path or not w_path.is_file():
            return {"status": "error", "error": f"WASM-Modul nicht gefunden: {wasm_file}", "content": ""}
        cfg = WasmSandboxConfig(
            fuel_limit=int(manifest.settings.get("fuel_limit") or 500_000),
            max_memory_bytes=int(manifest.settings.get("max_memory_bytes") or 16 * 1024 * 1024),
        )
        wres = execute_wasm_module(w_path.read_bytes(), config=cfg, require_wasm=False)
        _record_aex_audit(manifest.id, "ok" if wres.ok else "failed", {"adapter": "wasm", "fuel": wres.fuel_consumed})
        return {
            "status": "ok" if wres.ok else "error",
            "content": wres.stdout or str(wres.return_value or ""),
            "error": wres.error,
            "fuel_consumed": wres.fuel_consumed,
            "aex_id": manifest.id,
        }

    # 6) Core-Hook-Adapter (In-Process Bridge auf PluginManager)
    if adapter_type == "core_hook":
        from backend.plugin_manager import WIRED_HOOKS, get_plugin_manager

        pm = get_plugin_manager()
        pid = manifest.adapter.core_plugin_id
        if not pid:
            return {"status": "error", "error": f"AEX '{manifest.id}': core_plugin_id fehlt.", "content": ""}
        if pid not in pm.plugins:
            pm.load_all_plugins()
        plug = pm.plugins.get(pid)
        if plug is None:
            return {"status": "error", "error": f"Core-Hook-Plugin '{pid}' nicht geladen.", "content": ""}
        wired = [h for h in plug.declared_hooks if h in WIRED_HOOKS]
        return {
            "status": "ok",
            "adapter": "core_hook",
            "core_plugin_id": pid,
            "enabled": bool(plug.enabled),
            "wired_hooks": wired,
            "config": dict(plug.config),
            "content": f"Core-Hook '{plug.name}' ({'aktiv' if plug.enabled else 'inaktiv'}), Hooks: {', '.join(wired) or 'keine'}",
            "aex_id": manifest.id,
        }

    # 7) A2A-Adapter (Agent-to-Agent Protocol, M120)
    if adapter_type == "a2a":
        endpoint = str(manifest.adapter.endpoint or "").strip().rstrip("/")
        if not endpoint:
            return {"status": "error", "error": f"AEX '{manifest.id}': A2A-Base-URL fehlt.", "content": ""}
        if _zero_egress_blocked(endpoint):
            return {"status": "blocked", "error": "ZERO_EGRESS_BLOCKED: Externer A2A-Aufruf gesperrt.", "content": ""}
        task_payload = {
            "sender_agent": f"archon-os:{node.get('agent_id') or 'orchestrator'}",
            "on_behalf_of": str(node.get("on_behalf_of") or "user:admin"),
            "skill_id": str(merged_inputs.get("skill_id") or manifest.settings.get("default_skill") or "general"),
            "prompt": str(merged_inputs.get("prompt") or merged_inputs.get("input") or ""),
            "payload": merged_inputs,
            "requires_hitl": manifest.safety.require_hitl,
        }
        if effective_dry_run:
            return {
                "status": "ok",
                "dry_run": True,
                "adapter": "a2a",
                "target": f"{endpoint}/api/a2a/tasks",
                "payload": task_payload,
                "content": _dry_run_text(f"Ziel: {endpoint}"),
                "aex_id": manifest.id,
            }
        from utils.safe_http import safe_http_request

        headers = _build_http_auth_headers(manifest, cred_values)
        headers.setdefault("Content-Type", "application/json")
        a2a_bytes = json.dumps(task_payload, ensure_ascii=False).encode("utf-8")
        a2a_status, _a2a_headers, a2a_raw = await asyncio.to_thread(
            safe_http_request,
            f"{endpoint}/api/a2a/tasks",
            method="POST",
            headers=headers,
            data=a2a_bytes,
            timeout=float(timeout_sec),
        )
        a2a_text = a2a_raw.decode("utf-8", errors="replace")
        try:
            a2a_json: Any = json.loads(a2a_text) if a2a_text.strip() else None
        except Exception:
            a2a_json = None
        ok = 200 <= a2a_status < 300
        _record_aex_audit(manifest.id, "ok" if ok else "failed", {"adapter": "a2a", "endpoint": endpoint})
        return {
            "status": "ok" if ok else "error",
            "content": a2a_text,
            "data": a2a_json,
            "aex_id": manifest.id,
        }

    # 8) MQTT-Adapter (IoT / Industrie 4.0 — Pure Python Stdlib MQTT 3.1.1)
    if adapter_type == "mqtt":
        endpoint = str(manifest.adapter.endpoint or "mqtt://127.0.0.1:1883").strip()
        if _zero_egress_blocked(endpoint):
            return {"status": "blocked", "error": "ZERO_EGRESS_BLOCKED: Externer MQTT-Broker gesperrt.", "content": ""}
        normalized_ep = endpoint if "://" in endpoint else f"mqtt://{endpoint}"
        try:
            host, mqtt_port, _ = _validate_egress_endpoint(normalized_ep, allowed_schemes=("mqtt", "mqtts"))
        except ValueError as exc:
            return {"status": "blocked", "error": f"MQTT-Ziel blockiert: {exc}", "content": ""}
        topic = str(merged_inputs.get("topic") or manifest.adapter.topic or manifest.settings.get("default_topic") or "archon/events")
        if any(ch in topic for ch in ("\r", "\n", "\x00")):
            return {"status": "blocked", "error": "Ungueltiges MQTT-Topic (Steuerzeichen).", "content": ""}
        msg_obj = merged_inputs.get("payload") if merged_inputs.get("payload") is not None else merged_inputs
        raw_payload = json.dumps(msg_obj, ensure_ascii=False).encode("utf-8") if not isinstance(msg_obj, str) else msg_obj.encode("utf-8")
        if effective_dry_run:
            return {
                "status": "ok",
                "dry_run": True,
                "adapter": "mqtt",
                "broker": f"{host}:{mqtt_port}",
                "topic": topic,
                "bytes": len(raw_payload),
                "content": _dry_run_text(f"Ziel: {host}:{mqtt_port}, Topic '{topic}', {len(raw_payload)} Bytes"),
                "aex_id": manifest.id,
            }
        user_val = cred_values.get("MQTT_USERNAME", "")
        pass_val = cred_values.get("MQTT_PASSWORD", "")
        res = await _mqtt_publish_async(
            host,
            mqtt_port,
            topic=topic,
            payload=raw_payload,
            client_id=f"archon-{manifest.id[:12]}",
            username=user_val,
            password=pass_val,
            timeout=min(timeout_sec, 15),
        )
        _record_aex_audit(manifest.id, "ok", {"adapter": "mqtt", "topic": topic})
        return {"status": "ok", "data": res, "content": f"MQTT veröffentlicht auf '{topic}'", "aex_id": manifest.id}

    # 9) ROS 2 / Robotik-Adapter (`rosbridge_suite` JSON-over-WebSocket + hartes Safety-Gate)
    if adapter_type == "ros2":
        endpoint = str(manifest.adapter.endpoint or "ws://127.0.0.1:9090").strip()
        if _zero_egress_blocked(endpoint):
            return {"status": "blocked", "error": "ZERO_EGRESS_BLOCKED: Externer ROS2-Bridge-Host gesperrt.", "content": ""}
        try:
            _validate_egress_endpoint(endpoint, allowed_schemes=("ws", "wss"))
        except ValueError as exc:
            return {"status": "blocked", "error": f"ROS2-Ziel blockiert: {exc}", "content": ""}
        op = str(merged_inputs.get("op") or manifest.settings.get("default_op") or "publish")
        target_name = str(merged_inputs.get("topic") or manifest.adapter.ros_action or manifest.adapter.topic or "/archon/cmd")
        ros_msg: Dict[str, Any] = {
            "op": op,
            "topic" if op == "publish" else "action": target_name,
            "msg" if op == "publish" else "args": merged_inputs.get("msg") if isinstance(merged_inputs.get("msg"), dict) else merged_inputs,
        }
        # WP-3 M-01: _simulation_passed ausschliesslich aus vertrauenswuerdigem
        # Workflow-Node lesen, niemals aus aufrufergesteuerten params.
        simulation_passed = bool(node.get("_simulation_passed"))
        if effective_dry_run or (manifest.safety.simulate_first and not simulation_passed):
            return {
                "status": "ok",
                "dry_run": True,
                "simulation_mode": True,
                "adapter": "ros2",
                "endpoint": endpoint,
                "ros_message": ros_msg,
                "content": _dry_run_text(f"Der Roboter bewegt sich nicht. Nachricht: {op} an {target_name} auf {endpoint}"),
                "aex_id": manifest.id,
            }
        res = await _rosbridge_ws_send(endpoint, ros_msg, timeout=min(timeout_sec, 15))
        _record_aex_audit(manifest.id, "ok", {"adapter": "ros2", "op": op, "target": target_name})
        return {"status": "ok", "data": res, "content": f"ROS 2 '{op}' an {target_name} gesendet.", "aex_id": manifest.id}

    return {"status": "error", "error": f"Unbekannter AEX-Adapter: {adapter_type}", "content": ""}
