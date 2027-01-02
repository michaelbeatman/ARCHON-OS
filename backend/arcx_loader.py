"""backend/arcx_loader.py — Archon Extension Standard (AEX v1.1) Loader, Credentials Vault & Inspector.

Einheitlicher, rein technischer Extension-Standard für Archon OS:
- Deklarative Manifeste (`plugins/arcx/<id>/aex.json`) + `README.md`
- 9 reale Adapter-Typen: `cli`, `http` (REST/JSON-RPC/GraphQL/OpenAPI/Webhook),
  `mcp`, `python_module`, `wasm` (M115 wasmtime), `core_hook` (nur builtin + host_verified),
  `a2a` (M120 Agent-to-Agent), `mqtt` (IoT/PubSub) und `ros2` (Robotik/rosbridge)
- Einheitliches `safety`-Profil (`read_only` | `write_reversible` | `write_irreversible` | `physical_actuation`)
- Sichere Secret-Trennung: API-Keys/Zugangsdaten werden über `credentials` deklariert,
  ausschließlich in `.env` (0600) gespeichert und niemals als Klartext an die UI ausgeliefert
- Zweistufiger GitHub-Import („Inspect → Approve“) ohne blinde Code-Ausführung
- Live-Bridge für `core_hook`-Extensions auf `backend.plugin_manager`
"""
from __future__ import annotations

import copy
import hashlib
import json
import os
import re
import threading
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional, Tuple
from urllib.parse import urlparse

from pydantic import BaseModel, Field, field_validator, model_validator

WORKSPACE_DIR = Path(__file__).resolve().parents[1]
AEX_ROOT_DIR = WORKSPACE_DIR / "plugins" / "arcx"
NEXUS_LOCAL_DIR = WORKSPACE_DIR / "archon-nexus"
NEXUS_DEFAULT_REGISTRY_URL = "https://raw.githubusercontent.com/michaelbeatman/archon-nexus/main/registry.json"
# Eigene Schluesseldatei im Datenordner. Die .env von Hermes gehoert einem anderen Benutzer und ist im Container nicht beschreibbar.
KEY_FILE_PATH = WORKSPACE_DIR / "data" / "arcx_keys.env"
ENV_FILE_PATH = Path("/opt/data/.env") if Path("/opt/data").is_dir() else (WORKSPACE_DIR / ".env")

_ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{1,47}$")
_ENV_KEY_RE = re.compile(r"^[A-Z][A-Z0-9_]{2,63}$")
_FORBIDDEN_CLI_FLAGS = frozenset({"-y", "--yes", "--assume-yes", "--force", "--no-confirm", "--noconfirm"})
_FORBIDDEN_SHELL_CHARS = ("|", "&&", "||", ";", "$(", "`", "\n", "\r")
_GITHUB_REPO_RE = re.compile(r"^https://github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\.git)?/?$")

AdapterType = Literal[
    "cli",
    "mcp",
    "http",
    "python_module",
    "wasm",
    "core_hook",
    "a2a",
    "mqtt",
    "ros2",
]

AdapterProtocol = Literal[
    "",
    "rest",
    "jsonrpc",
    "graphql",
    "openapi",
    "webhook",
    "wasi",
    "a2a_v1",
    "mqtt311",
    "rosbridge",
    "hook",
    "claude_print",  # cli: Agenten-Programm mit Treiber in backend/arcx_harness.py
    "codex_exec",
    "opencode_run",  # cli: Agenten-Programm mit Treiber in backend/arcx_harness.py
]

AuthType = Literal["none", "api_key", "bearer", "basic", "oauth2", "mtls"]
SideEffectLevel = Literal["read_only", "write_reversible", "write_irreversible", "physical_actuation"]
ExposeTarget = Literal["workflow_node", "agent_tool", "kernel_hook", "ui_surface"]
SurfaceSlot = Literal["none", "sidebar", "operations_tab"]
SurfaceEmbedMode = Literal["native_route", "iframe_sandbox"]
SurfaceSection = Literal["operative", "kognition", "wirtschaft", "infrastruktur", "extensions"]


class AexPortSpec(BaseModel):
    type: Literal["text", "json", "file_path", "media_audio", "media_video", "directory"]
    required: bool = False
    description: str = ""
    filename: str = ""
    default: Optional[Any] = None


class AexCredentialSpec(BaseModel):
    """Deklariert ein Secret (API-Key/Token/Passwort), das sicher in `.env` gespeichert wird."""

    env_key: str
    label: str = ""
    required: bool = False
    description: str = ""
    auth_header: str = ""

    @field_validator("env_key")
    @classmethod
    def _validate_env_key(cls, value: str) -> str:
        v = (value or "").strip().upper()
        if not _ENV_KEY_RE.match(v):
            raise ValueError(f"Ungültiger Credential-Env-Key: {value!r} (erwartet GROSSBUCHSTABEN_MIT_UNTERSTRICH)")
        return v


class AexSafetySpec(BaseModel):
    """Einheitliches Sicherheits- & Robotik-Profil (AEX v1.1)."""

    side_effects: SideEffectLevel = "read_only"
    require_hitl: bool = False
    require_passkey: bool = False
    dry_run_supported: bool = False
    simulate_first: bool = False
    # Werte der Eingabe ``action``, die nur lesen und trotz ``require_hitl`` ohne Freigabe laufen.
    read_actions: List[str] = Field(default_factory=list)

    @model_validator(mode="after")
    def _enforce_safety_floors(self) -> "AexSafetySpec":
        # Harte Sicherheits-Untergrenzen fuer irreversible Schreibzugriffe und Robotik
        if self.side_effects == "write_irreversible":
            self.require_hitl = True
        elif self.side_effects == "physical_actuation":
            self.require_hitl = True
            self.require_passkey = True
            self.simulate_first = True
            self.dry_run_supported = True
        return self


class AexUiSurfaceSpec(BaseModel):
    """Optionale UI-Ansicht (Menüpunkt / Tab) einer ARCX-Extension (strenges Opt-In)."""

    enabled: bool = False
    slot: SurfaceSlot = "none"
    sidebar_section: SurfaceSection = "extensions"
    embed_mode: SurfaceEmbedMode = "iframe_sandbox"
    label: str = ""
    subtitle: str = ""
    route: str = ""
    iframe_url: str = ""

    @field_validator("iframe_url")
    @classmethod
    def _validate_iframe_url(cls, value: str) -> str:
        v = (value or "").strip()
        if not v:
            return ""
        parsed = urlparse(v)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            raise ValueError("ui.surface.iframe_url muss eine gültige http(s):// URL sein.")
        return v


class AexUiSpec(BaseModel):
    """Darstellungs-Metadaten fuer das 3-Spalten-Plugin-Studio (Banner, Icon, Links & UI-Surface)."""

    icon: str = ""
    banner_color: str = ""
    logo_url: str = ""
    docs_url: str = ""
    tags: List[str] = Field(default_factory=list)
    surface: Optional[AexUiSurfaceSpec] = None


class AexAdapterSpec(BaseModel):
    type: AdapterType
    protocol: AdapterProtocol = ""
    auth_type: AuthType = "none"
    command: List[str] = Field(default_factory=list)
    endpoint: str = ""
    openapi_url: str = ""
    module_path: str = ""
    wasm_path: str = ""
    topic: str = ""
    ros_action: str = ""
    core_plugin_id: str = ""
    timeout_sec: int = Field(default=120, ge=5, le=3600)
    network: Literal["none", "local", "allowlist"] = "none"
    omniroute_proxy: bool = False

    @field_validator("command")
    @classmethod
    def _validate_command_hygiene(cls, cmd: List[str]) -> List[str]:
        for arg in cmd:
            low = str(arg).strip().lower()
            if low in _FORBIDDEN_CLI_FLAGS:
                raise ValueError(f"Verbotenes Auto-Confirm-/Force-Flag in AEX-Command: {arg}")
            if any(ch in str(arg) for ch in _FORBIDDEN_SHELL_CHARS):
                raise ValueError(f"Verbotene Shell-Metazeichen in AEX-Command: {arg}")
        return cmd


class AexSourceSpec(BaseModel):
    repo_url: str = ""
    commit_sha: str = ""
    homepage: str = ""
    author: str = ""


class AexVerificationSpec(BaseModel):
    """Wie weit der Baustein geprüft ist. ``broken`` lässt sich weder einschalten noch starten."""

    # real: echt gelaufen, simulated: nur gegen nachgestellte Antworten, broken: funktioniert nicht
    state: Literal["", "real", "simulated", "broken"] = ""
    needs: str = ""  # Konto, Schluessel oder Programm, das noch fehlt
    note: str = ""


def _default_expose_as() -> List[ExposeTarget]:
    return ["workflow_node", "agent_tool"]


class AexManifest(BaseModel):
    aex_version: Literal["1.0", "1.1"] = "1.1"
    arcx_version: Literal["1.1"] = "1.1"
    id: str
    name: str
    version: str = "1.0.0"
    description: str = ""
    category: str = "general"
    license: str = "MIT"
    enabled: bool = True
    builtin: bool = False
    workflow_node_id: Optional[str] = None
    trust_tier: Literal["sandboxed", "host_verified"] = "sandboxed"
    expose_as: List[ExposeTarget] = Field(default_factory=_default_expose_as)
    adapter: AexAdapterSpec
    safety: AexSafetySpec = Field(default_factory=AexSafetySpec)
    credentials: List[AexCredentialSpec] = Field(default_factory=list)
    ui: AexUiSpec = Field(default_factory=AexUiSpec)
    settings: Dict[str, Any] = Field(default_factory=dict)
    inputs: Dict[str, AexPortSpec] = Field(default_factory=dict)
    outputs: Dict[str, AexPortSpec] = Field(default_factory=dict)
    source: AexSourceSpec = Field(default_factory=AexSourceSpec)
    verification: AexVerificationSpec = Field(default_factory=AexVerificationSpec)

    @field_validator("id")
    @classmethod
    def _validate_id(cls, value: str) -> str:
        v = (value or "").strip().lower()
        if not _ID_RE.match(v):
            raise ValueError("AEX id muss 2-48 Zeichen (a-z, 0-9, -, _) haben.")
        return v

    @model_validator(mode="after")
    def _broken_stays_off(self) -> "AexManifest":
        if self.verification.state == "broken":
            self.enabled = False
        return self

    @model_validator(mode="after")
    def _enforce_core_hook_policy(self) -> "AexManifest":
        if self.adapter.type == "core_hook":
            if not self.builtin or self.trust_tier != "host_verified":
                raise ValueError("Adapter-Typ 'core_hook' ist ausschließlich für builtin + host_verified Kernel-Extensions erlaubt.")
        return self


def compute_manifest_sha256(manifest: AexManifest) -> str:
    canonical = json.dumps(manifest.model_dump(mode="json"), sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(canonical).hexdigest()


def _read_env_map(env_path: Optional[Path] = None) -> Dict[str, str]:
    if env_path is None:
        return {**_read_env_map(ENV_FILE_PATH), **_read_env_map(KEY_FILE_PATH)}
    target = Path(env_path)
    out: Dict[str, str] = {}
    try:
        if not target.is_file():
            return out
        for line in target.read_text(encoding="utf-8", errors="replace").splitlines():
            s = line.strip()
            if not s or s.startswith("#") or "=" not in s:
                continue
            k, v = s.split("=", 1)
            key = k.strip()
            val = v.strip().strip('"').strip("'")
            if key:
                out[key] = val
    except Exception:
        return out
    return out


def get_aex_credential_status(
    manifest: AexManifest,
    *,
    env_path: Optional[Path] = None,
    env_map: Optional[Dict[str, str]] = None,
) -> List[Dict[str, Any]]:
    """Liefert NUR den Boolean-Status (konfiguriert ja/nein) fuer deklarierte Secrets — NIE Werte."""
    if env_map is None:
        env_map = _read_env_map(env_path)
    items: List[Dict[str, Any]] = []
    for cred in manifest.credentials:
        raw_val = os.environ.get(cred.env_key) or env_map.get(cred.env_key) or ""
        items.append({
            "env_key": cred.env_key,
            "label": cred.label or cred.env_key,
            "required": cred.required,
            "description": cred.description,
            "auth_header": cred.auth_header,
            "configured": bool(str(raw_val).strip()),
        })
    return items


def resolve_aex_credential_values(
    manifest: AexManifest,
    *,
    env_path: Optional[Path] = None,
) -> Dict[str, str]:
    """Interne Laufzeit-Hilfsfunktion: laedt NUR die im Manifest deklarierten Keys."""
    env_map = _read_env_map(env_path)
    resolved: Dict[str, str] = {}
    for cred in manifest.credentials:
        val = os.environ.get(cred.env_key) or env_map.get(cred.env_key) or ""
        if str(val).strip():
            resolved[cred.env_key] = str(val).strip()
    return resolved


def _write_private(target: Path, text: str) -> None:
    """Schreibt erst daneben und tauscht dann, damit bei einem Abbruch keine Schluessel verloren gehen."""
    target.parent.mkdir(parents=True, exist_ok=True)
    draft = target.with_name(f".{target.name}.{os.getpid()}.{threading.get_ident()}")
    try:
        with os.fdopen(os.open(draft, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as out:
            out.write(text)
        os.replace(draft, target)
    finally:
        draft.unlink(missing_ok=True)


def save_aex_credentials(
    aex_id: str,
    secrets: Dict[str, str],
    *,
    root_dir: Optional[Path] = None,
    env_path: Optional[Path] = None,
) -> Dict[str, Any]:
    """Speichert ausschliesslich im Manifest deklarierte Secret-Keys in `data/arcx_keys.env` (0600).

    Erst wenn die Datei geschrieben ist, gelten die Schluessel. `OSError` geht an den Aufrufer.
    """
    target_dir = _resolve_aex_dir(aex_id, root_dir)
    mf_path = _find_manifest_file(target_dir)
    if mf_path is None:
        raise FileNotFoundError(f"ARCX-Plugin nicht gefunden: {aex_id}")
    manifest = AexManifest.model_validate(json.loads(mf_path.read_text(encoding="utf-8")))
    declared_keys = {c.env_key for c in manifest.credentials}
    if not declared_keys:
        raise ValueError(f"AEX '{manifest.id}' deklariert keine Zugangsdaten.")

    updates: Dict[str, str] = {}
    for k, v in (secrets or {}).items():
        clean_k = str(k or "").strip().upper()
        if clean_k not in declared_keys:
            raise ValueError(f"Key '{clean_k}' ist im Manifest '{manifest.id}' nicht deklariert.")
        clean_v = str(v or "").replace("\r", "").replace("\n", "").strip()
        updates[clean_k] = clean_v

    target_env = Path(env_path) if env_path else KEY_FILE_PATH
    lines: List[str] = []
    if target_env.is_file():
        lines = target_env.read_text(encoding="utf-8", errors="replace").splitlines()

    seen: set[str] = set()
    new_lines: List[str] = []
    for line in lines:
        s = line.strip()
        if s and not s.startswith("#") and "=" in s:
            key = s.split("=", 1)[0].strip()
            if key in updates:
                seen.add(key)
                if updates[key]:
                    new_lines.append(f"{key}={updates[key]}")
                continue
        new_lines.append(line)

    for key, val in updates.items():
        if key not in seen and val:
            new_lines.append(f"{key}={val}")

    _write_private(target_env, "\n".join(new_lines) + ("\n" if new_lines else ""))
    for key, val in updates.items():
        if val:
            os.environ[key] = val
        else:
            os.environ.pop(key, None)

    return {
        "status": "ok",
        "id": manifest.id,
        "credential_status": get_aex_credential_status(manifest, env_path=env_path),
    }


def load_aex_readme(
    aex_id: str,
    *,
    fetch_remote: bool = False,
    root_dir: Optional[Path] = None,
) -> Dict[str, Any]:
    """Liest `plugins/arcx/<id>/README.md` oder laedt optional die GitHub-README (read-only)."""
    target_dir = _resolve_aex_dir(aex_id, root_dir)
    mf_path = _find_manifest_file(target_dir)
    if mf_path is None:
        raise FileNotFoundError(f"ARCX-Plugin nicht gefunden: {aex_id}")
    manifest = AexManifest.model_validate(json.loads(mf_path.read_text(encoding="utf-8")))

    readme_path = target_dir / "README.md"
    local_md = readme_path.read_text(encoding="utf-8", errors="replace") if readme_path.is_file() else ""

    if fetch_remote and manifest.source.repo_url:
        m = _GITHUB_REPO_RE.match(manifest.source.repo_url.strip())
        if m:
            from backend.privacy_router import get_privacy_config
            if bool(get_privacy_config().get("zero_egress_strict")):
                raise RuntimeError("ZERO_EGRESS_BLOCKED: GitHub-README-Abruf im Zero-Egress-Modus gesperrt.")
            owner, repo = m.group(1), m.group(2)
            import urllib.request
            for branch in ("main", "master"):
                raw_url = f"https://raw.githubusercontent.com/{owner}/{repo}/{branch}/README.md"
                try:
                    req = urllib.request.Request(raw_url, headers={"User-Agent": "ArchonOS-AEX-Docs/1.1"})
                    with urllib.request.urlopen(req, timeout=8) as resp:
                        remote_md = resp.read(256_000).decode("utf-8", errors="replace")
                        if remote_md.strip():
                            return {
                                "status": "ok",
                                "id": manifest.id,
                                "source": raw_url,
                                "remote": True,
                                "markdown": remote_md,
                            }
                except Exception:
                    continue

    return {
        "status": "ok",
        "id": manifest.id,
        "source": str(readme_path) if local_md else "",
        "remote": False,
        "markdown": local_md or f"# {manifest.name}\n\n{manifest.description or 'Keine README hinterlegt.'}\n",
    }


def _sync_core_hook_to_plugin_manager(manifest: AexManifest, *, enabled: Optional[bool] = None, settings: Optional[Dict[str, Any]] = None) -> None:
    """Delegiert Status & Config fuer `core_hook`-Extensions live an `backend.plugin_manager`."""
    if manifest.adapter.type != "core_hook" or not manifest.adapter.core_plugin_id:
        return
    try:
        from backend.plugin_manager import get_plugin_manager

        pm = get_plugin_manager()
        pid = manifest.adapter.core_plugin_id
        if pid not in pm.plugins:
            pm.load_all_plugins()
        if pid not in pm.plugins:
            return
        if enabled is not None:
            if enabled:
                pm.enable_plugin(pid)
            else:
                pm.disable_plugin(pid)
        if settings is not None:
            pm.plugins[pid].save_config(settings)
    except Exception:
        pass


def _read_core_hook_runtime_info(manifest: AexManifest) -> Dict[str, Any]:
    if manifest.adapter.type != "core_hook" or not manifest.adapter.core_plugin_id:
        return {}
    try:
        from backend.plugin_manager import WIRED_HOOKS, get_plugin_manager

        pm = get_plugin_manager()
        pid = manifest.adapter.core_plugin_id
        if pid not in pm.plugins:
            pm.load_all_plugins()
        plug = pm.plugins.get(pid)
        if plug is None:
            return {}
        wired = [h for h in plug.declared_hooks if h in WIRED_HOOKS]
        return {
            "core_plugin_id": pid,
            "runtime_enabled": bool(plug.enabled),
            "wired_hooks": wired,
            "runtime_config": dict(plug.config),
        }
    except Exception:
        return {}


def _find_manifest_file(entry_dir: Path) -> Optional[Path]:
    """Unterstuetzt primär `arcx.json` (ARCX v1.1) sowie `aex.json` (Abwaertskompatibilitaet)."""
    for name in ("arcx.json", "aex.json"):
        cand = entry_dir / name
        if cand.is_file():
            return cand
    return None


_ParsedManifest = Tuple[AexManifest, Dict[str, Any], str]
_PARSED_LOCK = threading.Lock()
_PARSED: Dict[str, Tuple[Tuple[int, ...], _ParsedManifest]] = {}


def _load_manifest_file(mf: Path) -> _ParsedManifest:
    """Geprueftes Manifest; eine unveraenderte Datei wird nicht erneut gelesen und validiert.

    Jede Aenderung an der Datei (Zeit, Groesse oder Inode, auch ctime) fuehrt zu neuer Pruefung.
    """
    st = mf.stat()
    stamp = (st.st_mtime_ns, st.st_ctime_ns, st.st_size, st.st_ino)
    key = str(mf)
    with _PARSED_LOCK:
        known = _PARSED.get(key)
    if known and known[0] == stamp:
        return known[1]
    parsed = AexManifest.model_validate(json.loads(mf.read_text(encoding="utf-8")))
    loaded = (parsed, parsed.model_dump(mode="json"), compute_manifest_sha256(parsed))
    with _PARSED_LOCK:
        _PARSED[key] = (stamp, loaded)
    return loaded


def discover_aex_manifests(root_dir: Optional[Path] = None) -> List[Dict[str, Any]]:
    """Lädt und validiert alle `plugins/arcx/*/{arcx,aex}.json`-Manifeste fehlertolerant."""
    base = Path(root_dir) if root_dir else AEX_ROOT_DIR
    if not base.exists():
        return []
    loaded: List[Dict[str, Any]] = []
    env_map = _read_env_map()
    for entry in sorted(base.iterdir()):
        if not entry.is_dir():
            continue
        mf = _find_manifest_file(entry)
        if mf is None:
            continue
        try:
            parsed, dumped, digest = _load_manifest_file(mf)
            mf_dict = copy.deepcopy(dumped)
            core_info = _read_core_hook_runtime_info(parsed) if root_dir is None else {}
            if core_info:
                mf_dict["enabled"] = bool(core_info.get("runtime_enabled", mf_dict["enabled"]))
                if core_info.get("runtime_config"):
                    mf_dict["settings"] = {**mf_dict.get("settings", {}), **core_info["runtime_config"]}
            loaded.append({
                "manifest": mf_dict,
                "sha256": digest,
                "path": str(mf),
                "readme_available": (entry / "README.md").is_file(),
                "credential_status": get_aex_credential_status(parsed, env_map=env_map),
                "core_hook_info": core_info or None,
                "valid": True,
            })
        except Exception as exc:
            loaded.append({
                "manifest": {"id": entry.name},
                "sha256": "",
                "path": str(mf),
                "readme_available": (entry / "README.md").is_file(),
                "credential_status": [],
                "core_hook_info": None,
                "valid": False,
                "error": str(exc),
            })
    return loaded


def to_workflow_node_spec(manifest: AexManifest) -> Dict[str, Any]:
    """Projiziert ein AEX-Manifest in das Workflow-Studio-Node-Format."""
    icon_map = {
        "media": "🎬",
        "coding": "💻",
        "research": "🔎",
        "security": "🛡️",
        "automation": "⚙️",
        "erp": "🏢",
        "knowledge": "📚",
        "finance": "📈",
        "robotics": "🤖",
        "iot": "📡",
    }
    return {
        "plugin_id": manifest.workflow_node_id or f"aex:{manifest.id}",
        "label": manifest.name,
        "category": manifest.category,
        "icon": manifest.ui.icon or icon_map.get(manifest.category, "🧩"),
        "description": manifest.description,
        "adapter": manifest.adapter.type,
        "protocol": manifest.adapter.protocol,
        "timeout_sec": manifest.adapter.timeout_sec,
        "trust_tier": manifest.trust_tier,
        "safety": manifest.safety.model_dump(mode="json"),
        "enabled": manifest.enabled,
        "builtin": manifest.builtin,
        "third_party": not manifest.builtin,
        "aex": True,
        "aex_id": manifest.id,
        "aex_version": manifest.version,
        "settings": dict(manifest.settings),
        "params_schema": [
            {
                "key": k,
                "name": k,
                "label": k.replace("_", " ").title(),
                "type": "text" if v.type in ("string", "file_path", "json") else v.type,
                "port_type": v.type,
                "required": v.required,
                "description": v.description,
                "default": "" if v.default is None else v.default,
            }
            for k, v in manifest.inputs.items()
        ],
        "outputs_schema": [k for k in manifest.outputs.keys()] or ["content"],
        "aex_outputs": [
            {"name": k, "type": v.type, "filename": v.filename}
            for k, v in manifest.outputs.items()
        ],
    }


def approval_required(safety: Dict[str, Any], action: Any) -> bool:
    """Braucht dieser Lauf eine Freigabe? Unbekannte oder noch nicht aufgeloeste Aktionen brauchen sie."""
    reads = safety.get("read_actions") or []
    return bool(safety.get("require_hitl")) and (
        safety.get("side_effects") == "physical_actuation" or str(action or "").strip() not in reads)


def to_agent_tool_spec(manifest: AexManifest) -> Dict[str, Any]:
    """Projiziert ein AEX-Manifest in ein typisiertes Agent-Tool-Schema."""
    props: Dict[str, Any] = {}
    req: List[str] = []
    for k, v in manifest.inputs.items():
        props[k] = {"type": "object" if v.type == "json" else "string", "description": v.description or v.type}
        if v.required:
            req.append(k)
    return {
        "name": f"aex__{manifest.id.replace('-', '_')}",
        "description": f"[AEX:{manifest.adapter.type}|{manifest.trust_tier}] {manifest.name} — {manifest.description}".strip(),
        "parameters": {"type": "object", "properties": props, "required": req},
    }


def build_external_agent_env(
    manifest: AexManifest,
    *,
    omniroute_url: str = "http://127.0.0.1:20128/v1",
    artifact_dir: str = "",
) -> Dict[str, str]:
    """Erzeugt die isolierte Laufzeit-Umgebung für externe CLI-Agenten (`OpenCode`, `Codex`, etc.)."""
    env: Dict[str, str] = {"ARCHON_AEX_ID": manifest.id, "ARCHON_AEX_TIER": manifest.trust_tier}
    if artifact_dir:
        env["ARCHON_ARTIFACT_DIR"] = str(artifact_dir)
    if manifest.adapter.omniroute_proxy:
        base = omniroute_url.rstrip("/")
        env["OPENAI_BASE_URL"] = base
        env["ANTHROPIC_BASE_URL"] = base
        env["ARCHON_PROXY_ENFORCED"] = "1"
    # Deklarierte Credentials gezielt durchreichen
    env.update(resolve_aex_credential_values(manifest))
    return env


def inspect_github_repo_for_aex(
    repo_url: str,
    *,
    metadata_override: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Stufe 1 („Inspect“): Rein lesende Analyse eines GitHub-Repos (0 Code-Ausführung)."""
    clean_url = (repo_url or "").strip()
    m = _GITHUB_REPO_RE.match(clean_url)
    if not m:
        raise ValueError("Nur kanonische GitHub-Repository-URLs (https://github.com/<owner>/<repo>) sind erlaubt.")
    owner, repo = m.group(1), m.group(2)

    meta: Dict[str, Any] = dict(metadata_override or {})
    if not meta:
        from backend.privacy_router import get_privacy_config
        if bool(get_privacy_config().get("zero_egress_strict")):
            raise RuntimeError("ZERO_EGRESS_BLOCKED: GitHub-Metadaten-Abruf im Zero-Egress-Modus gesperrt.")
        import urllib.request
        api_url = f"https://api.github.com/repos/{owner}/{repo}"
        req = urllib.request.Request(api_url, headers={"User-Agent": "ArchonOS-AEX-Inspector/1.1", "Accept": "application/vnd.github+json"})
        with urllib.request.urlopen(req, timeout=8) as resp:
            meta = json.loads(resp.read(256_000).decode("utf-8", errors="replace"))

    license_spdx = str(((meta.get("license") or {}) if isinstance(meta.get("license"), dict) else {}).get("spdx_id") or meta.get("license_spdx") or "UNKNOWN")
    desc = str(meta.get("description") or "").strip()
    topics = [str(t).lower() for t in (meta.get("topics") or [])]
    language = str(meta.get("language") or "").strip().lower()
    default_branch = str(meta.get("default_branch") or "main")
    commit_sha = str(meta.get("commit_sha") or "")

    risk_notes: List[str] = []
    risk_level: Literal["green", "yellow", "red"] = "green"
    if license_spdx.upper() in ("UNKNOWN", "NOASSERTION", ""):
        risk_level = "yellow"
        risk_notes.append("Lizenz unklar — vor produktiver Nutzung prüfen.")
    elif "AGPL" in license_spdx.upper() or "NC" in license_spdx.upper():
        risk_level = "yellow"
        risk_notes.append(f"Lizenzhinweis ({license_spdx}) — Copyleft/Non-Commercial-Pflichten beachten.")

    is_mcp = "mcp" in topics or "mcp" in repo.lower() or "model-context-protocol" in desc.lower()
    is_ros = "ros2" in topics or "robotics" in topics or "ros2" in repo.lower()
    adapter_type: AdapterType = "ros2" if is_ros else ("mcp" if is_mcp else "cli")
    suggested_cmd = ["uvx", repo.lower()] if language == "python" else (["npx", repo.lower()] if language in ("typescript", "javascript") else [repo.lower()])

    slug = re.sub(r"[^a-z0-9_-]+", "-", repo.lower()).strip("-")[:48] or "aex-plugin"
    draft = AexManifest(
        aex_version="1.1",
        id=slug,
        name=repo,
        version="0.1.0",
        description=desc or f"GitHub AEX Draft ({owner}/{repo})",
        category="robotics" if is_ros else ("mcp" if is_mcp else "community"),
        license=license_spdx,
        trust_tier="sandboxed",
        expose_as=["workflow_node", "agent_tool"],
        adapter=AexAdapterSpec(
            type=adapter_type,
            protocol="rosbridge" if is_ros else "",
            command=[] if is_ros else suggested_cmd,
            endpoint="ws://127.0.0.1:9090" if is_ros else "",
            timeout_sec=180,
            network="local" if is_ros else "none",
            omniroute_proxy=False,
        ),
        safety=AexSafetySpec(side_effects="physical_actuation" if is_ros else "read_only"),
        inputs={"input": AexPortSpec(type="text", required=True, description="Eingabe für den Baustein")},
        outputs={"result": AexPortSpec(type="json", description="Strukturierte Ausgabe")},
        source=AexSourceSpec(repo_url=f"https://github.com/{owner}/{repo}", commit_sha=commit_sha, author=owner),
    )
    return {
        "status": "inspected",
        "requires_hitl": True,
        "repo": f"{owner}/{repo}",
        "default_branch": default_branch,
        "risk_level": risk_level,
        "risk_notes": risk_notes,
        "draft_manifest": draft.model_dump(mode="json"),
        "draft_sha256": compute_manifest_sha256(draft),
    }


def approve_and_save_aex_manifest(
    manifest_data: Dict[str, Any],
    *,
    root_dir: Optional[Path] = None,
) -> Dict[str, Any]:
    """Stufe 2 („Approve“): Validiert und speichert ein freigegebenes `aex.json` sicher unter `plugins/arcx/<id>/`."""
    # Fail-Closed: externe Imports duerfen niemals core_hook sein
    if isinstance(manifest_data, dict):
        ad = manifest_data.get("adapter") or {}
        if isinstance(ad, dict) and str(ad.get("type") or "") == "core_hook" and not manifest_data.get("builtin"):
            raise ValueError("core_hook darf nicht über externe/Community-Imports registriert werden.")
    parsed = AexManifest.model_validate(manifest_data)
    base = Path(root_dir) if root_dir else AEX_ROOT_DIR
    target_dir = (base / parsed.id).resolve()
    if not str(target_dir).startswith(str(base.resolve())):
        raise ValueError("Path-Traversal in AEX-Zielverzeichnis blockiert.")
    target_dir.mkdir(parents=True, exist_ok=True)
    mf_path = target_dir / "aex.json"
    mf_path.write_text(json.dumps(parsed.model_dump(mode="json"), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    readme_path = target_dir / "README.md"
    if not readme_path.is_file():
        readme_path.write_text(
            f"# {parsed.name}\n\n{parsed.description}\n\n- **Adapter:** `{parsed.adapter.type}`\n- **Trust-Tier:** `{parsed.trust_tier}`\n- **Safety:** `{parsed.safety.side_effects}`\n",
            encoding="utf-8",
        )
    return {
        "status": "approved",
        "id": parsed.id,
        "trust_tier": parsed.trust_tier,
        "sha256": compute_manifest_sha256(parsed),
        "path": str(mf_path),
    }


def _resolve_aex_dir(aex_id: str, root_dir: Optional[Path] = None) -> Path:
    clean_id = (aex_id or "").strip().lower()
    if not _ID_RE.match(clean_id):
        raise ValueError(f"Ungültige AEX-ID: {aex_id}")
    base = (Path(root_dir) if root_dir else AEX_ROOT_DIR).resolve()
    target = (base / clean_id).resolve()
    if not str(target).startswith(str(base)):
        raise ValueError("Path-Traversal in AEX-Zielverzeichnis blockiert.")
    return target


def toggle_aex_manifest(
    aex_id: str,
    enabled: bool,
    *,
    root_dir: Optional[Path] = None,
) -> Dict[str, Any]:
    """Aktiviert oder deaktiviert ein installiertes AEX-Plugin persistent in `aex.json` (+ PluginManager bei core_hook)."""
    target_dir = _resolve_aex_dir(aex_id, root_dir)
    mf_path = _find_manifest_file(target_dir)
    if mf_path is None:
        raise FileNotFoundError(f"ARCX-Plugin nicht gefunden: {aex_id}")
    raw = json.loads(mf_path.read_text(encoding="utf-8"))
    raw["enabled"] = bool(enabled)
    parsed = AexManifest.model_validate(raw)
    if enabled and not parsed.enabled:
        raise ValueError(f"Der Baustein „{parsed.name}“ funktioniert noch nicht und bleibt aus. {parsed.verification.note}".strip())
    mf_path.write_text(json.dumps(parsed.model_dump(mode="json"), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if root_dir is None:
        _sync_core_hook_to_plugin_manager(parsed, enabled=parsed.enabled)
    return {
        "status": "ok",
        "id": parsed.id,
        "enabled": parsed.enabled,
        "sha256": compute_manifest_sha256(parsed),
    }


def update_aex_manifest(
    aex_id: str,
    updates: Dict[str, Any],
    *,
    root_dir: Optional[Path] = None,
) -> Dict[str, Any]:
    """Aktualisiert Einstellungen, Übergabeparameter, Safety, Adapter oder Metadaten eines AEX-Plugins."""
    target_dir = _resolve_aex_dir(aex_id, root_dir)
    mf_path = _find_manifest_file(target_dir)
    if mf_path is None:
        raise FileNotFoundError(f"ARCX-Plugin nicht gefunden: {aex_id}")
    raw = json.loads(mf_path.read_text(encoding="utf-8"))
    allowed_fields = {
        "name",
        "description",
        "category",
        "enabled",
        "trust_tier",
        "expose_as",
        "adapter",
        "safety",
        "credentials",
        "ui",
        "settings",
        "inputs",
        "outputs",
        "source",
    }
    for key, val in (updates or {}).items():
        if key in allowed_fields and val is not None:
            raw[key] = val
    parsed = AexManifest.model_validate(raw)
    mf_path.write_text(json.dumps(parsed.model_dump(mode="json"), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if root_dir is None:
        _sync_core_hook_to_plugin_manager(parsed, enabled=parsed.enabled, settings=parsed.settings)
    return {
        "status": "ok",
        "id": parsed.id,
        "manifest": parsed.model_dump(mode="json"),
        "sha256": compute_manifest_sha256(parsed),
    }


def delete_aex_manifest(
    aex_id: str,
    *,
    root_dir: Optional[Path] = None,
) -> Dict[str, Any]:
    """Entfernt ein AEX-Plugin-Verzeichnis (`plugins/arcx/<id>/`) sicher (blockiert builtin core_hooks)."""
    import shutil

    target_dir = _resolve_aex_dir(aex_id, root_dir)
    if not target_dir.is_dir():
        raise FileNotFoundError(f"AEX-Plugin nicht gefunden: {aex_id}")
    mf_path = target_dir / "aex.json"
    if mf_path.is_file():
        raw = json.loads(mf_path.read_text(encoding="utf-8"))
        if raw.get("builtin") and (raw.get("adapter") or {}).get("type") == "core_hook":
            raise ValueError("Builtin Core-Hook-Extensions können deaktiviert, aber nicht gelöscht werden.")
    shutil.rmtree(target_dir)
    return {"status": "deleted", "id": target_dir.name}


def load_nexus_registry(
    *,
    fetch_remote: bool = False,
    registry_url: Optional[str] = None,
    local_dir: Optional[Path] = None,
    installed_root: Optional[Path] = None,
) -> Dict[str, Any]:
    """Lädt den ARCHON-NEXUS Extension-Katalog (lokal offline-fähig oder live von GitHub)."""
    nexus_dir = Path(local_dir) if local_dir else NEXUS_LOCAL_DIR
    installed_ids = {
        e["manifest"]["id"]
        for e in discover_aex_manifests(installed_root)
        if e.get("valid") and e.get("manifest", {}).get("id")
    }

    source_label = ""
    raw_data: Optional[Dict[str, Any]] = None

    if fetch_remote:
        from backend.privacy_router import get_privacy_config
        if bool(get_privacy_config().get("zero_egress_strict")):
            raise RuntimeError("ZERO_EGRESS_BLOCKED: Live-Abruf von ARCHON-NEXUS im Zero-Egress-Modus gesperrt.")
        url = (registry_url or os.environ.get("ARCHON_NEXUS_REGISTRY_URL") or NEXUS_DEFAULT_REGISTRY_URL).strip()
        parsed_u = urlparse(url)
        if parsed_u.scheme != "https" or parsed_u.hostname not in ("raw.githubusercontent.com", "github.com"):
            raise ValueError("ARCHON-NEXUS Registry-URL muss über HTTPS von GitHub stammen.")
        import urllib.request
        req = urllib.request.Request(url, headers={"User-Agent": "ArchonOS-Nexus-Client/1.1"})
        with urllib.request.urlopen(req, timeout=10) as resp:
            raw_data = json.loads(resp.read(1_000_000).decode("utf-8", errors="replace"))
        source_label = url
    else:
        reg_file = nexus_dir / "registry.json"
        if not reg_file.is_file():
            return {
                "status": "ok",
                "registry": "ARCHON-NEXUS",
                "source": "",
                "remote": False,
                "count": 0,
                "extensions": [],
            }
        raw_data = json.loads(reg_file.read_text(encoding="utf-8"))
        source_label = str(reg_file)

    extensions = []
    for entry in (raw_data.get("extensions") or []):
        if not isinstance(entry, dict) or not entry.get("id"):
            continue
        item = dict(entry)
        item["installed"] = str(entry["id"]) in installed_ids
        extensions.append(item)

    return {
        "status": "ok",
        "registry": str(raw_data.get("registry") or "ARCHON-NEXUS"),
        "spec_version": str(raw_data.get("spec_version") or "1.1"),
        "generated_at": str(raw_data.get("generated_at") or ""),
        "source": source_label,
        "remote": fetch_remote,
        "count": len(extensions),
        "extensions": extensions,
    }


def discover_ui_surfaces(root_dir: Optional[Path] = None) -> List[Dict[str, Any]]:
    """Liefert alle ARCX-Extensions, die eine UI-Ansicht (`ui_surface`) deklarieren."""
    surfaces: List[Dict[str, Any]] = []
    for entry in discover_aex_manifests(root_dir):
        if not entry.get("valid"):
            continue
        mf = AexManifest.model_validate(entry["manifest"])
        if "ui_surface" not in mf.expose_as or mf.ui.surface is None:
            continue
        surf = mf.ui.surface
        # Externe Extensions dürfen niemals native_route kapern
        embed_mode = surf.embed_mode if mf.builtin else "iframe_sandbox"
        active = bool(mf.enabled and surf.enabled and surf.slot != "none")
        surfaces.append(
            {
                "id": mf.id,
                "name": mf.name,
                "icon": mf.ui.icon or "🧩",
                "banner_color": mf.ui.banner_color or "#334155",
                "builtin": mf.builtin,
                "extension_enabled": mf.enabled,
                "surface_enabled": surf.enabled,
                "active": active,
                "slot": surf.slot,
                "sidebar_section": surf.sidebar_section,
                "embed_mode": embed_mode,
                "label": surf.label or mf.name,
                "subtitle": surf.subtitle or mf.description[:60],
                "route": surf.route if embed_mode == "native_route" else f"/ext/{mf.id}",
                "iframe_url": surf.iframe_url,
                "network": mf.adapter.network,
                "safety": mf.safety.model_dump(mode="json"),
            }
        )
    return surfaces


def install_from_nexus_registry(
    extension_id: str,
    *,
    enable_ui_surface: bool = False,
    ui_surface_slot: Optional[str] = None,
    local_dir: Optional[Path] = None,
    target_root: Optional[Path] = None,
) -> Dict[str, Any]:
    """Installiert eine ARCHON-NEXUS Extension nach strenger SHA-256- & Policy-Prüfung (fail-closed)."""
    clean_id = (extension_id or "").strip().lower()
    if not _ID_RE.match(clean_id):
        raise ValueError(f"Ungültige ARCX-ID: {extension_id}")

    nexus_dir = Path(local_dir) if local_dir else NEXUS_LOCAL_DIR
    reg_file = nexus_dir / "registry.json"
    if not reg_file.is_file():
        raise FileNotFoundError("ARCHON-NEXUS registry.json nicht gefunden.")

    reg = json.loads(reg_file.read_text(encoding="utf-8"))
    entry = next((e for e in (reg.get("extensions") or []) if str(e.get("id")) == clean_id), None)
    if entry is None:
        raise FileNotFoundError(f"Extension '{clean_id}' nicht im ARCHON-NEXUS Katalog vorhanden.")

    ext_dir = (nexus_dir / "extensions" / clean_id).resolve()
    if not str(ext_dir).startswith(str(nexus_dir.resolve())):
        raise ValueError("Path-Traversal in ARCHON-NEXUS blockiert.")
    mf_path = _find_manifest_file(ext_dir)
    if mf_path is None:
        raise FileNotFoundError(f"Manifest für '{clean_id}' in ARCHON-NEXUS fehlt.")

    raw_mf = json.loads(mf_path.read_text(encoding="utf-8"))
    parsed = AexManifest.model_validate(raw_mf)

    # Fail-closed SHA-256 Integritätsprüfung gegen registry.json
    expected_sha = str(entry.get("sha256") or "").strip().lower()
    actual_sha = compute_manifest_sha256(parsed).lower()
    if expected_sha and actual_sha != expected_sha:
        raise ValueError(f"SHA-256-Prüfsumme für '{clean_id}' stimmt nicht überein (Manipulation erkannt).")

    # Extern/Registry darf niemals core_hook installieren
    if parsed.adapter.type == "core_hook":
        raise ValueError("core_hook darf nicht über ARCHON-NEXUS installiert werden.")

    # Opt-In-Steuerung für UI-Surfaces (Externe Extensions bleiben stets iframe_sandbox)
    if "ui_surface" in parsed.expose_as and parsed.ui.surface is not None:
        if not parsed.builtin:
            parsed.ui.surface.embed_mode = "iframe_sandbox"
            parsed.ui.surface.route = ""
        parsed.ui.surface.enabled = bool(enable_ui_surface)
        if ui_surface_slot in ("none", "sidebar", "operations_tab"):
            parsed.ui.surface.slot = ui_surface_slot  # type: ignore[assignment]

    saved = approve_and_save_aex_manifest(parsed.model_dump(mode="json"), root_dir=target_root)

    # Lokale README aus Nexus mitkopieren
    src_readme = ext_dir / "README.md"
    if src_readme.is_file():
        dest_dir = _resolve_aex_dir(clean_id, target_root)
        (dest_dir / "README.md").write_text(src_readme.read_text(encoding="utf-8"), encoding="utf-8")

    return {
        "status": "installed",
        "id": parsed.id,
        "sha256": actual_sha,
        "registry": "ARCHON-NEXUS",
        "path": saved["path"],
    }
