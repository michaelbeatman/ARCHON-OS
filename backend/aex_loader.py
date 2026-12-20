"""backend/aex_loader.py — Archon Extension Standard (AEX v1) Loader & GitHub Inspector.

Einheitlicher, rein technischer Extension-Standard für Archon OS:
- Deklarative Manifeste (`plugins/aex/<id>/aex.json`)
- Einheitliche Brücke zu Workflow-Nodes (`workflow_node_plugins`) und Agent-Tools (`tool_runtime`)
- Zwei Trust-Tiers (`sandboxed` im generischen Runner-Container, `host_verified` per Admin/Lockfile)
- Zweistufiger GitHub-Import („Inspect → Approve“) ohne blinde Code-Ausführung
- OmniRoute-Proxy-Umleitung für externe CLI-Agenten (`OpenCode`, `Codex`, etc.)
"""
from __future__ import annotations

import hashlib
import json
import os
import re
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional
from urllib.parse import urlparse

from pydantic import BaseModel, Field, field_validator

WORKSPACE_DIR = Path(__file__).resolve().parents[1]
AEX_ROOT_DIR = WORKSPACE_DIR / "plugins" / "aex"

_ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{1,47}$")
_FORBIDDEN_CLI_FLAGS = frozenset({"-y", "--yes", "--assume-yes", "--force", "--no-confirm", "--noconfirm"})
_FORBIDDEN_SHELL_CHARS = ("|", "&&", "||", ";", "$(", "`", "\n", "\r")
_GITHUB_REPO_RE = re.compile(r"^https://github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\.git)?/?$")


class AexPortSpec(BaseModel):
    type: Literal["text", "json", "file_path", "media_audio", "media_video", "directory"]
    required: bool = False
    description: str = ""
    filename: str = ""
    default: Optional[Any] = None


class AexAdapterSpec(BaseModel):
    type: Literal["cli", "mcp", "http", "python_module"]
    command: List[str] = Field(default_factory=list)
    endpoint: str = ""
    module_path: str = ""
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


class AexManifest(BaseModel):
    aex_version: Literal["1.0"] = "1.0"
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
    expose_as: List[Literal["workflow_node", "agent_tool"]] = Field(
        default_factory=lambda: ["workflow_node", "agent_tool"]
    )
    adapter: AexAdapterSpec
    settings: Dict[str, Any] = Field(default_factory=dict)
    inputs: Dict[str, AexPortSpec] = Field(default_factory=dict)
    outputs: Dict[str, AexPortSpec] = Field(default_factory=dict)
    source: AexSourceSpec = Field(default_factory=AexSourceSpec)

    @field_validator("id")
    @classmethod
    def _validate_id(cls, value: str) -> str:
        v = (value or "").strip().lower()
        if not _ID_RE.match(v):
            raise ValueError("AEX id muss 2-48 Zeichen (a-z, 0-9, -, _) haben.")
        return v


def compute_manifest_sha256(manifest: AexManifest) -> str:
    canonical = json.dumps(manifest.model_dump(mode="json"), sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(canonical).hexdigest()


def discover_aex_manifests(root_dir: Optional[Path] = None) -> List[Dict[str, Any]]:
    """Lädt und validiert alle `plugins/aex/*/aex.json`-Manifeste fehlertolerant."""
    base = Path(root_dir) if root_dir else AEX_ROOT_DIR
    if not base.exists():
        return []
    loaded: List[Dict[str, Any]] = []
    for entry in sorted(base.iterdir()):
        mf = entry / "aex.json"
        if not entry.is_dir() or not mf.is_file():
            continue
        try:
            raw = json.loads(mf.read_text(encoding="utf-8"))
            parsed = AexManifest.model_validate(raw)
            loaded.append({
                "manifest": parsed.model_dump(mode="json"),
                "sha256": compute_manifest_sha256(parsed),
                "path": str(mf),
                "valid": True,
            })
        except Exception as exc:
            loaded.append({
                "manifest": {"id": entry.name},
                "sha256": "",
                "path": str(mf),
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
    }
    return {
        "plugin_id": manifest.workflow_node_id or f"aex:{manifest.id}",
        "label": manifest.name,
        "category": manifest.category,
        "icon": icon_map.get(manifest.category, "🧩"),
        "description": manifest.description,
        "adapter": manifest.adapter.type,
        "trust_tier": manifest.trust_tier,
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
        "description": f"[AEX:{manifest.trust_tier}] {manifest.name} — {manifest.description}".strip(),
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
    return env


def inspect_github_repo_for_aex(
    repo_url: str,
    *,
    metadata_override: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Stufe 1 („Inspect“): Rein lesende Analyse eines GitHub-Repos (0 Code-Ausführung).

    Erstellt eine Risiko-Ampel (`green` | `yellow` | `red`) und einen fertigen
    `aex.json`-Entwurf im `sandboxed`-Tier zur anschließenden HITL-Freigabe.
    """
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
        req = urllib.request.Request(api_url, headers={"User-Agent": "ArchonOS-AEX-Inspector/1.0", "Accept": "application/vnd.github+json"})
        with urllib.request.urlopen(req, timeout=8) as resp:
            meta = json.loads(resp.read(256_000).decode("utf-8", errors="replace"))

    license_spdx = str(((meta.get("license") or {}) if isinstance(meta.get("license"), dict) else {}).get("spdx_id") or meta.get("license_spdx") or "UNKNOWN")
    desc = str(meta.get("description") or "").strip()
    topics = [str(t).lower() for t in (meta.get("topics") or [])]
    language = str(meta.get("language") or "").strip().lower()
    default_branch = str(meta.get("default_branch") or "main")
    commit_sha = str(meta.get("commit_sha") or "")

    # Risiko-Ampel bestimmen
    risk_notes: List[str] = []
    risk_level: Literal["green", "yellow", "red"] = "green"
    if license_spdx.upper() in ("UNKNOWN", "NOASSERTION", ""):
        risk_level = "yellow"
        risk_notes.append("Lizenz unklar — vor kommerzieller Nutzung prüfen.")
    elif "AGPL" in license_spdx.upper() or "NC" in license_spdx.upper():
        risk_level = "yellow"
        risk_notes.append(f"Lizenzhinweis ({license_spdx}) — Copyleft/Non-Commercial-Pflichten beachten.")

    is_mcp = "mcp" in topics or "mcp" in repo.lower() or "model-context-protocol" in desc.lower()
    adapter_type: Literal["cli", "mcp", "http", "python_module"] = "mcp" if is_mcp else "cli"
    suggested_cmd = ["uvx", repo.lower()] if language == "python" else (["npx", repo.lower()] if language in ("typescript", "javascript") else [repo.lower()])

    slug = re.sub(r"[^a-z0-9_-]+", "-", repo.lower()).strip("-")[:48] or "aex-plugin"
    draft = AexManifest(
        id=slug,
        name=repo,
        version="0.1.0",
        description=desc or f"GitHub AEX Draft ({owner}/{repo})",
        category="mcp" if is_mcp else "community",
        license=license_spdx,
        trust_tier="sandboxed",
        expose_as=["workflow_node", "agent_tool"],
        adapter=AexAdapterSpec(
            type=adapter_type,
            command=suggested_cmd,
            timeout_sec=180,
            network="none",
            omniroute_proxy=False,
        ),
        inputs={"input": AexPortSpec(type="text", required=True, description="Eingabe für den Baustein")},
        outputs={"result": AexPortSpec(type="json", description="Strukturierte Ausgabe")},
        source=AexSourceSpec(repo_url=f"https://github.com/{owner}/{repo}", commit_sha=commit_sha),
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
    """Stufe 2 („Approve“): Validiert und speichert ein freigegebenes `aex.json` sicher unter `plugins/aex/<id>/`."""
    parsed = AexManifest.model_validate(manifest_data)
    base = Path(root_dir) if root_dir else AEX_ROOT_DIR
    target_dir = (base / parsed.id).resolve()
    if not str(target_dir).startswith(str(base.resolve())):
        raise ValueError("Path-Traversal in AEX-Zielverzeichnis blockiert.")
    target_dir.mkdir(parents=True, exist_ok=True)
    mf_path = target_dir / "aex.json"
    mf_path.write_text(json.dumps(parsed.model_dump(mode="json"), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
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
    """Aktiviert oder deaktiviert ein installiertes AEX-Plugin persistent in `aex.json`."""
    target_dir = _resolve_aex_dir(aex_id, root_dir)
    mf_path = target_dir / "aex.json"
    if not mf_path.is_file():
        raise FileNotFoundError(f"AEX-Plugin nicht gefunden: {aex_id}")
    raw = json.loads(mf_path.read_text(encoding="utf-8"))
    raw["enabled"] = bool(enabled)
    parsed = AexManifest.model_validate(raw)
    mf_path.write_text(json.dumps(parsed.model_dump(mode="json"), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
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
    """Aktualisiert Einstellungen, Übergabeparameter, Adapter oder Metadaten eines AEX-Plugins."""
    target_dir = _resolve_aex_dir(aex_id, root_dir)
    mf_path = target_dir / "aex.json"
    if not mf_path.is_file():
        raise FileNotFoundError(f"AEX-Plugin nicht gefunden: {aex_id}")
    raw = json.loads(mf_path.read_text(encoding="utf-8"))
    allowed_fields = {
        "name",
        "description",
        "category",
        "enabled",
        "trust_tier",
        "expose_as",
        "adapter",
        "settings",
        "inputs",
        "outputs",
    }
    for key, val in (updates or {}).items():
        if key in allowed_fields and val is not None:
            raw[key] = val
    parsed = AexManifest.model_validate(raw)
    mf_path.write_text(json.dumps(parsed.model_dump(mode="json"), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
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
    """Entfernt ein AEX-Plugin-Verzeichnis (`plugins/aex/<id>/`) sicher."""
    import shutil

    target_dir = _resolve_aex_dir(aex_id, root_dir)
    if not target_dir.is_dir():
        raise FileNotFoundError(f"AEX-Plugin nicht gefunden: {aex_id}")
    shutil.rmtree(target_dir)
    return {"status": "deleted", "id": target_dir.name}
