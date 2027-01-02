"""Hermes Config & Live-Editor Router fuer Archon OS.
Verwaltet /api/hermes/settings und /api/hermes/raw_config (792 Zeilen).
Extrahiert aus main.py zur Modularisierung.
"""

import os
import shutil
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple

import yaml
from fastapi import APIRouter, Body, HTTPException, Request
from fastapi import Depends as _ArchonDepends
from pydantic import Field

from archon.core.paths import (
    HERMES_CONFIG_YAML,
    HERMES_PROFILES_BASE,
    OPT_DATA_DIR,
)
from archon.core.profile_files import write_text_atomic, write_yaml_atomic
from archon.core.profiles import invalidate_hermes_profiles_cache
from archon.core.runtime import APP_ROOT, add_ticker, logger
from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes
from archon.routers._rbac import require_admin_or_503
from archon.routers._validated_body import TypedBody, as_payload
from backend.platform_paths import HERMES_HOME
from utils.path_jail import PathJailError, safe_path

_DEPS: Dict[str, Any] = {}

def configure(**deps: Any) -> None:
    """Registriert Dependencies (z.B. _sync_org_hierarchy_node)."""
    _DEPS.update(deps)

router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes)], tags=["hermes-config"])


class HermesFormSettings(TypedBody):
    """Flache Formularwerte aus dem Hermes-Config-Tab (nur gesendete Felder wirken)."""

    command_allowlist: Optional[List[str]] = Field(default=None, max_length=500)
    model_default: Optional[str] = Field(default=None, max_length=4000)
    model_provider: Optional[str] = Field(default=None, max_length=4000)
    base_url: Optional[str] = Field(default=None, max_length=4000)
    reasoning_effort: Optional[str] = Field(default=None, max_length=4000)
    language: Optional[str] = Field(default=None, max_length=4000)
    busy_input_mode: Optional[str] = Field(default=None, max_length=4000)
    background_process_notifications: Optional[str] = Field(default=None, max_length=4000)
    tool_progress: Optional[str] = Field(default=None, max_length=4000)
    timestamp_format: Optional[str] = Field(default=None, max_length=4000)
    skin: Optional[str] = Field(default=None, max_length=4000)
    dashboard_theme: Optional[str] = Field(default=None, max_length=4000)
    terminal_backend: Optional[str] = Field(default=None, max_length=4000)
    terminal_cwd: Optional[str] = Field(default=None, max_length=4000)
    terminal_home_mode: Optional[str] = Field(default=None, max_length=4000)
    prompt_cache_ttl: Optional[str] = Field(default=None, max_length=4000)
    session_reset_mode: Optional[str] = Field(default=None, max_length=4000)
    moa_fanout: Optional[str] = Field(default=None, max_length=4000)
    moa_degraded_policy: Optional[str] = Field(default=None, max_length=4000)
    moa_aggregator_provider: Optional[str] = Field(default=None, max_length=4000)
    moa_aggregator_model: Optional[str] = Field(default=None, max_length=4000)
    aux_vision_provider: Optional[str] = Field(default=None, max_length=4000)
    aux_vision_model: Optional[str] = Field(default=None, max_length=4000)
    aux_web_provider: Optional[str] = Field(default=None, max_length=4000)
    aux_web_model: Optional[str] = Field(default=None, max_length=4000)
    browser_cloud_provider: Optional[str] = Field(default=None, max_length=4000)
    tool_search_enabled: Optional[str] = Field(default=None, max_length=4000)
    tool_search_listing: Optional[str] = Field(default=None, max_length=4000)
    stt_provider: Optional[str] = Field(default=None, max_length=4000)
    stt_language: Optional[str] = Field(default=None, max_length=4000)
    stt_groq_model: Optional[str] = Field(default=None, max_length=4000)
    stt_openai_model: Optional[str] = Field(default=None, max_length=4000)
    stt_local_model: Optional[str] = Field(default=None, max_length=4000)
    updates_local_changes: Optional[str] = Field(default=None, max_length=4000)
    max_context_tokens: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    max_history_messages: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    task_timeout_seconds: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    max_turns: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    code_max_tool_calls: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    code_timeout: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    terminal_timeout: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    terminal_container_memory: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    terminal_container_disk: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    terminal_lifetime_seconds: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    warn_exact_failure: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    warn_same_tool_failure: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    warn_idempotent_no_progress: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    stop_exact_failure: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    stop_same_tool_failure: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    stop_idempotent_no_progress: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    compression_protect_last_n: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    compression_protect_first_n: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    memory_char_limit: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    user_char_limit: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    memory_flush_min_turns: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    memory_nudge_interval: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    session_reset_at_hour: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    session_reset_idle_minutes: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    skills_creation_nudge_interval: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    delegation_max_iterations: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    delegation_max_concurrent_children: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    moa_max_tokens: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    browser_inactivity_timeout: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    tool_search_limit: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    tool_search_threshold_pct: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    updates_backup_keep: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    terminal_container_cpu: Optional[float] = Field(default=None, ge=0.0, le=1000.0)
    compression_threshold: Optional[float] = Field(default=None, ge=0.0, le=1000.0)
    compression_target_ratio: Optional[float] = Field(default=None, ge=0.0, le=1000.0)
    verify_on_stop: Optional[bool] = None
    verbose: Optional[bool] = None
    reasoning_full: Optional[bool] = None
    show_cost: Optional[bool] = None
    timestamps: Optional[bool] = None
    bell_on_complete: Optional[bool] = None
    compact: Optional[bool] = None
    interim_assistant_messages: Optional[bool] = None
    long_running_notifications: Optional[bool] = None
    cleanup_progress: Optional[bool] = None
    streaming_enabled: Optional[bool] = None
    multiplex_profiles: Optional[bool] = None
    a2a_enabled: Optional[bool] = None
    telegram_enabled: Optional[bool] = None
    webhook_enabled: Optional[bool] = None
    api_server_enabled: Optional[bool] = None
    group_sessions_per_user: Optional[bool] = None
    terminal_container_persistent: Optional[bool] = None
    terminal_docker_mount_cwd: Optional[bool] = None
    loop_warnings_enabled: Optional[bool] = None
    loop_hard_stop_enabled: Optional[bool] = None
    compression_enabled: Optional[bool] = None
    compression_codex_autoraise: Optional[bool] = None
    memory_enabled: Optional[bool] = None
    user_profile_enabled: Optional[bool] = None
    moa_enabled: Optional[bool] = None
    browser_use_gateway: Optional[bool] = None
    stt_enabled: Optional[bool] = None
    voice_auto_tts: Optional[bool] = None
    updates_pre_backup: Optional[bool] = None


class HermesFormConfigBody(TypedBody):
    config_path: Optional[str] = Field(default=None, max_length=512)
    settings: HermesFormSettings = Field(default_factory=HermesFormSettings)


class HermesRawConfigBody(TypedBody):
    config_path: Optional[str] = Field(default=None, max_length=512)
    yaml_content: str = Field(default="", max_length=2_000_000)


def _get_hermes_config_paths():
    base_dirs = [
        OPT_DATA_DIR,
        os.path.expanduser("~/.hermes"),
        HERMES_HOME
    ]
    found_configs = []
    active_path = None
    
    for b in base_dirs:
        if not os.path.exists(b):
            continue
            
        # 1. Global config is primary default
        glob_yaml = os.path.join(b, "config.yaml")
        if os.path.exists(glob_yaml):
            if glob_yaml not in found_configs:
                found_configs.append(glob_yaml)
            if not active_path:
                active_path = glob_yaml

        # 2. Profiles (default first, then others)
        prof_dir = os.path.join(b, "profiles")
        if os.path.exists(prof_dir):
            try:
                def_prof = os.path.join(prof_dir, "default", "config.yaml")
                if os.path.exists(def_prof) and def_prof not in found_configs:
                    found_configs.append(def_prof)
                for entry in sorted(os.listdir(prof_dir)):
                    pyaml = os.path.join(prof_dir, entry, "config.yaml")
                    if os.path.exists(pyaml) and pyaml not in found_configs:
                        found_configs.append(pyaml)
            except OSError as exc:
                logger.debug(f"[HermesConfig] Profilverzeichnis {prof_dir} nicht lesbar: {exc}")

    if not active_path and found_configs:
        active_path = found_configs[0]
    return active_path, found_configs


def _safe_config_target(path: Optional[str]) -> Optional[str]:
    """Validiert einen Hermes-Config-Pfad gegen das Konfig-Jail.

    Hermes-Konfigurationen duerfen ausschliesslich unter /opt/data, /app oder
    ~/.hermes liegen - nie irgendwo sonst im Dateisystem.
    """
    if not path:
        return None
    try:
        return safe_path(
            path,
            allow_write=True,
            allow_dirs=False,
            extra_roots=[OPT_DATA_DIR, "/app", os.path.expanduser("~/.hermes"), "/root/.hermes"],
        )
    except PathJailError as e:
        raise HTTPException(status_code=403, detail={"code": "hermes_config_path_not_allowed", "params": {"error": str(e)}})

@dataclass(frozen=True)
class _FieldSpec:
    """Deklarative Zuordnung eines Formularfelds auf einen YAML-Pfad."""

    path: Tuple[str, ...]
    kind: str
    mirrors: Tuple[Tuple[str, ...], ...] = ()
    deferred_mirrors: bool = False


# form_key -> yaml_path + typ/normalizer. Die Reihenfolge entspricht der
# historischen Abschnittsfolge der YAML-Datei.
_FIELD_SPECS: Dict[str, _FieldSpec] = {
    # Sektion 1: Modell
    "model_default": _FieldSpec(("model", "default"), "str"),
    "model_provider": _FieldSpec(("model", "provider"), "str"),
    "base_url": _FieldSpec(("model", "base_url"), "str_or_delete"),
    # Sektion 2: Agent
    "reasoning_effort": _FieldSpec(("agent", "reasoning_effort"), "str"),
    "max_context_tokens": _FieldSpec(("agent", "max_context_tokens"), "int"),
    "max_history_messages": _FieldSpec(("agent", "max_history_messages"), "int"),
    "task_timeout_seconds": _FieldSpec(("agent", "task_timeout_seconds"), "int"),
    "max_turns": _FieldSpec(("agent", "max_turns"), "int"),
    "verify_on_stop": _FieldSpec(("agent", "verify_on_stop"), "bool"),
    "verbose": _FieldSpec(("agent", "verbose"), "bool"),
    # Sektion 3: Display, Streaming & Dashboard
    "language": _FieldSpec(("display", "language"), "str"),
    "busy_input_mode": _FieldSpec(("display", "busy_input_mode"), "str"),
    "background_process_notifications": _FieldSpec(
        ("display", "background_process_notifications"), "str"
    ),
    "tool_progress": _FieldSpec(("display", "tool_progress"), "str"),
    "timestamp_format": _FieldSpec(("display", "timestamp_format"), "str"),
    "skin": _FieldSpec(("display", "skin"), "str"),
    "reasoning_full": _FieldSpec(
        ("display", "reasoning_full"), "bool", (("display", "show_reasoning"),),
        deferred_mirrors=True,
    ),
    "show_cost": _FieldSpec(("display", "show_cost"), "bool"),
    "timestamps": _FieldSpec(("display", "timestamps"), "bool"),
    "bell_on_complete": _FieldSpec(("display", "bell_on_complete"), "bool"),
    "compact": _FieldSpec(("display", "compact"), "bool"),
    "interim_assistant_messages": _FieldSpec(
        ("display", "interim_assistant_messages"), "bool"
    ),
    "long_running_notifications": _FieldSpec(
        ("display", "long_running_notifications"), "bool"
    ),
    "cleanup_progress": _FieldSpec(("display", "cleanup_progress"), "bool"),
    "streaming_enabled": _FieldSpec(
        ("display", "streaming"), "bool", (("streaming", "enabled"),)
    ),
    "dashboard_theme": _FieldSpec(
        ("display", "dashboard_theme"), "str", (("dashboard", "theme"),)
    ),
    # Sektion 4: Gateway & Plattformen
    "multiplex_profiles": _FieldSpec(("gateway", "multiplex_profiles"), "bool"),
    "a2a_enabled": _FieldSpec(("platforms", "a2a", "enabled"), "bool"),
    "telegram_enabled": _FieldSpec(("platforms", "telegram", "enabled"), "bool"),
    "webhook_enabled": _FieldSpec(("platforms", "webhook", "enabled"), "bool"),
    "api_server_enabled": _FieldSpec(("platforms", "api_server", "enabled"), "bool"),
    "group_sessions_per_user": _FieldSpec(("group_sessions_per_user",), "bool"),
    "command_allowlist": _FieldSpec(("command_allowlist",), "list"),
    # Sektion 5: Allowlist & Code-Execution
    "code_max_tool_calls": _FieldSpec(("code_execution", "max_tool_calls"), "int"),
    "code_timeout": _FieldSpec(("code_execution", "timeout"), "int"),
    # Sektion 6: Terminal & Container
    "terminal_backend": _FieldSpec(("terminal", "backend"), "str"),
    "terminal_cwd": _FieldSpec(("terminal", "cwd"), "str"),
    "terminal_home_mode": _FieldSpec(("terminal", "home_mode"), "str"),
    "terminal_timeout": _FieldSpec(("terminal", "timeout"), "int"),
    "terminal_container_memory": _FieldSpec(("terminal", "container_memory"), "int"),
    "terminal_container_disk": _FieldSpec(("terminal", "container_disk"), "int"),
    "terminal_lifetime_seconds": _FieldSpec(("terminal", "lifetime_seconds"), "int"),
    "terminal_container_cpu": _FieldSpec(("terminal", "container_cpu"), "float"),
    "terminal_container_persistent": _FieldSpec(
        ("terminal", "container_persistent"), "bool"
    ),
    "terminal_docker_mount_cwd": _FieldSpec(
        ("terminal", "docker_mount_cwd_to_workspace"), "bool"
    ),
    # Sektion 7: Tool-Loop-Guardrails
    "loop_warnings_enabled": _FieldSpec(
        ("tool_loop_guardrails", "warnings_enabled"), "bool"
    ),
    "loop_hard_stop_enabled": _FieldSpec(
        ("tool_loop_guardrails", "hard_stop_enabled"), "bool"
    ),
    "warn_exact_failure": _FieldSpec(
        ("tool_loop_guardrails", "warn_after", "exact_failure"), "int"
    ),
    "warn_same_tool_failure": _FieldSpec(
        ("tool_loop_guardrails", "warn_after", "same_tool_failure"), "int"
    ),
    "warn_idempotent_no_progress": _FieldSpec(
        ("tool_loop_guardrails", "warn_after", "idempotent_no_progress"), "int"
    ),
    "stop_exact_failure": _FieldSpec(
        ("tool_loop_guardrails", "hard_stop_after", "exact_failure"), "int"
    ),
    "stop_same_tool_failure": _FieldSpec(
        ("tool_loop_guardrails", "hard_stop_after", "same_tool_failure"), "int"
    ),
    "stop_idempotent_no_progress": _FieldSpec(
        ("tool_loop_guardrails", "hard_stop_after", "idempotent_no_progress"), "int"
    ),
    # Sektion 8: Kontext-Kompression & Prompt-Caching
    "compression_enabled": _FieldSpec(("compression", "enabled"), "bool"),
    "compression_threshold": _FieldSpec(("compression", "threshold"), "float"),
    "compression_target_ratio": _FieldSpec(("compression", "target_ratio"), "float"),
    "compression_protect_last_n": _FieldSpec(("compression", "protect_last_n"), "int"),
    "compression_protect_first_n": _FieldSpec(("compression", "protect_first_n"), "int"),
    "compression_codex_autoraise": _FieldSpec(
        ("compression", "codex_gpt55_autoraise"), "bool"
    ),
    "prompt_cache_ttl": _FieldSpec(("prompt_caching", "cache_ttl"), "str"),
    # Sektion 9: Memory, Session-Reset & Skills
    "memory_enabled": _FieldSpec(("memory", "memory_enabled"), "bool"),
    "user_profile_enabled": _FieldSpec(("memory", "user_profile_enabled"), "bool"),
    "memory_char_limit": _FieldSpec(("memory", "memory_char_limit"), "int"),
    "user_char_limit": _FieldSpec(("memory", "user_char_limit"), "int"),
    "memory_flush_min_turns": _FieldSpec(("memory", "flush_min_turns"), "int"),
    "memory_nudge_interval": _FieldSpec(("memory", "nudge_interval"), "int"),
    "session_reset_mode": _FieldSpec(("session_reset", "mode"), "str"),
    "session_reset_at_hour": _FieldSpec(("session_reset", "at_hour"), "int"),
    "session_reset_idle_minutes": _FieldSpec(("session_reset", "idle_minutes"), "int"),
    "skills_creation_nudge_interval": _FieldSpec(
        ("skills", "creation_nudge_interval"), "int"
    ),
    # Sektion 10: Delegation & MoA
    "delegation_max_iterations": _FieldSpec(("delegation", "max_iterations"), "int"),
    "delegation_max_concurrent_children": _FieldSpec(
        ("delegation", "max_concurrent_children"), "int"
    ),
    "moa_enabled": _FieldSpec(("moa", "enabled"), "bool"),
    "moa_fanout": _FieldSpec(("moa", "fanout"), "str"),
    "moa_max_tokens": _FieldSpec(("moa", "max_tokens"), "int"),
    "moa_degraded_policy": _FieldSpec(("moa", "degraded_reference_policy"), "str"),
    "moa_aggregator_provider": _FieldSpec(("moa", "aggregator", "provider"), "str"),
    "moa_aggregator_model": _FieldSpec(("moa", "aggregator", "model"), "str"),
    # Sektion 11: Auxiliary (Vision & Web)
    "aux_vision_provider": _FieldSpec(("auxiliary", "vision", "provider"), "str"),
    "aux_vision_model": _FieldSpec(("auxiliary", "vision", "model"), "str"),
    "aux_web_provider": _FieldSpec(("auxiliary", "web_extract", "provider"), "str"),
    "aux_web_model": _FieldSpec(("auxiliary", "web_extract", "model"), "str"),
    # Sektion 12: Browser & Tool-Search
    "browser_inactivity_timeout": _FieldSpec(("browser", "inactivity_timeout"), "int"),
    "browser_cloud_provider": _FieldSpec(("browser", "cloud_provider"), "str"),
    "browser_use_gateway": _FieldSpec(("browser", "use_gateway"), "bool"),
    "tool_search_enabled": _FieldSpec(("tools", "tool_search", "enabled"), "str"),
    "tool_search_threshold_pct": _FieldSpec(
        ("tools", "tool_search", "threshold_pct"), "int"
    ),
    "tool_search_limit": _FieldSpec(
        ("tools", "tool_search", "search_default_limit"), "int"
    ),
    "tool_search_listing": _FieldSpec(("tools", "tool_search", "listing"), "str"),
    # Sektion 13: STT & Voice
    "stt_enabled": _FieldSpec(("stt", "enabled"), "bool"),
    "stt_provider": _FieldSpec(("stt", "provider"), "str"),
    "stt_language": _FieldSpec(
        ("stt", "language"), "str", (("stt", "groq", "language"),)
    ),
    "stt_groq_model": _FieldSpec(("stt", "groq", "model"), "str"),
    "stt_openai_model": _FieldSpec(("stt", "openai", "model"), "str"),
    "stt_local_model": _FieldSpec(("stt", "local", "model"), "str"),
    "voice_auto_tts": _FieldSpec(("voice", "auto_tts"), "bool"),
    # Sektion 14: Updates
    "updates_pre_backup": _FieldSpec(("updates", "pre_update_backup"), "bool"),
    "updates_backup_keep": _FieldSpec(("updates", "backup_keep"), "int"),
    "updates_local_changes": _FieldSpec(
        ("updates", "non_interactive_local_changes"), "str"
    ),
}

# Abschnittsweise Reihenfolge: ("ensure", pfad) legt das YAML-Dict an,
# ("field", form_key) schreibt den Wert (inkl. nicht-deferred Spiegel),
# ("deferred", form_key) schreibt bewusst nachgelagerte Spiegel-Pfade.
_FORM_STEPS: Tuple[Tuple[str, Any], ...] = (
    ("ensure", ("model",)),
    ("field", "model_default"), ("field", "model_provider"), ("field", "base_url"),
    ("ensure", ("agent",)),
    ("field", "reasoning_effort"), ("field", "max_context_tokens"),
    ("field", "max_history_messages"), ("field", "task_timeout_seconds"),
    ("field", "max_turns"), ("field", "verify_on_stop"), ("field", "verbose"),
    ("ensure", ("display",)),
    ("field", "language"), ("field", "busy_input_mode"),
    ("field", "background_process_notifications"), ("field", "tool_progress"),
    ("field", "timestamp_format"), ("field", "skin"), ("field", "reasoning_full"),
    ("field", "show_cost"), ("field", "timestamps"), ("field", "bell_on_complete"),
    ("field", "compact"), ("field", "interim_assistant_messages"),
    ("field", "long_running_notifications"), ("field", "cleanup_progress"),
    ("deferred", "reasoning_full"),
    ("field", "streaming_enabled"), ("field", "dashboard_theme"),
    ("ensure", ("gateway",)),
    ("field", "multiplex_profiles"),
    ("ensure", ("platforms",)),
    ("field", "a2a_enabled"), ("field", "telegram_enabled"),
    ("field", "webhook_enabled"), ("field", "api_server_enabled"),
    ("field", "group_sessions_per_user"), ("field", "command_allowlist"),
    ("ensure", ("code_execution",)),
    ("field", "code_max_tool_calls"), ("field", "code_timeout"),
    ("ensure", ("terminal",)),
    ("field", "terminal_backend"), ("field", "terminal_cwd"),
    ("field", "terminal_home_mode"), ("field", "terminal_timeout"),
    ("field", "terminal_container_memory"), ("field", "terminal_container_disk"),
    ("field", "terminal_lifetime_seconds"), ("field", "terminal_container_cpu"),
    ("field", "terminal_container_persistent"), ("field", "terminal_docker_mount_cwd"),
    ("ensure", ("tool_loop_guardrails",)),
    ("field", "loop_warnings_enabled"), ("field", "loop_hard_stop_enabled"),
    ("ensure", ("tool_loop_guardrails", "warn_after")),
    ("field", "warn_exact_failure"), ("field", "warn_same_tool_failure"),
    ("field", "warn_idempotent_no_progress"),
    ("ensure", ("tool_loop_guardrails", "hard_stop_after")),
    ("field", "stop_exact_failure"), ("field", "stop_same_tool_failure"),
    ("field", "stop_idempotent_no_progress"),
    ("ensure", ("compression",)),
    ("field", "compression_enabled"), ("field", "compression_threshold"),
    ("field", "compression_target_ratio"), ("field", "compression_protect_last_n"),
    ("field", "compression_protect_first_n"), ("field", "compression_codex_autoraise"),
    ("field", "prompt_cache_ttl"),
    ("ensure", ("memory",)),
    ("field", "memory_enabled"), ("field", "user_profile_enabled"),
    ("field", "memory_char_limit"), ("field", "user_char_limit"),
    ("field", "memory_flush_min_turns"), ("field", "memory_nudge_interval"),
    ("ensure", ("session_reset",)),
    ("field", "session_reset_mode"), ("field", "session_reset_at_hour"),
    ("field", "session_reset_idle_minutes"), ("field", "skills_creation_nudge_interval"),
    ("ensure", ("delegation",)),
    ("field", "delegation_max_iterations"), ("field", "delegation_max_concurrent_children"),
    ("ensure", ("moa",)),
    ("field", "moa_enabled"), ("field", "moa_fanout"), ("field", "moa_max_tokens"),
    ("field", "moa_degraded_policy"),
    ("ensure", ("moa", "aggregator")),
    ("field", "moa_aggregator_provider"), ("field", "moa_aggregator_model"),
    ("ensure", ("auxiliary",)), ("ensure", ("auxiliary", "vision")),
    ("field", "aux_vision_provider"), ("field", "aux_vision_model"),
    ("ensure", ("auxiliary", "web_extract")),
    ("field", "aux_web_provider"), ("field", "aux_web_model"),
    ("ensure", ("browser",)),
    ("field", "browser_inactivity_timeout"), ("field", "browser_cloud_provider"),
    ("field", "browser_use_gateway"),
    ("ensure", ("tools",)), ("ensure", ("tools", "tool_search")),
    ("field", "tool_search_enabled"), ("field", "tool_search_threshold_pct"),
    ("field", "tool_search_limit"), ("field", "tool_search_listing"),
    ("ensure", ("stt",)),
    ("field", "stt_enabled"), ("field", "stt_provider"), ("field", "stt_language"),
    ("field", "stt_groq_model"), ("field", "stt_openai_model"),
    ("field", "stt_local_model"), ("field", "voice_auto_tts"),
    ("ensure", ("updates",)),
    ("field", "updates_pre_backup"), ("field", "updates_backup_keep"),
    ("field", "updates_local_changes"),
)


def _ensure_dict(parent: Dict[str, Any], key: str) -> Dict[str, Any]:
    if not isinstance(parent.get(key), dict):
        parent[key] = {}
    return parent[key]


def _ensure_path(root: Dict[str, Any], path: Tuple[str, ...]) -> Dict[str, Any]:
    node = root
    for part in path:
        node = _ensure_dict(node, part)
    return node


def _set_path_value(root: Dict[str, Any], path: Tuple[str, ...], value: Any) -> None:
    parent = _ensure_path(root, path[:-1])
    parent[path[-1]] = value


def _normalize_field_value(
    key: str, spec: _FieldSpec, raw: Any
) -> Tuple[bool, Any]:
    if spec.kind == "bool":
        return True, bool(raw)
    if spec.kind == "int":
        try:
            return True, int(raw)
        except (ValueError, TypeError) as exc:
            logger.debug(f"[HermesConfig] Ungueltiger Integer-Wert fuer '{key}': {exc}")
            return False, None
    if spec.kind == "float":
        try:
            return True, float(raw)
        except (ValueError, TypeError) as exc:
            logger.debug(f"[HermesConfig] Ungueltiger Float-Wert fuer '{key}': {exc}")
            return False, None
    if spec.kind == "list":
        if isinstance(raw, list):
            return True, raw
        return False, None
    return True, str(raw).strip()


def _apply_field(
    root: Dict[str, Any], key: str, spec: _FieldSpec, raw: Any
) -> None:
    parent = _ensure_path(root, spec.path[:-1])
    if spec.kind == "str_or_delete":
        value = str(raw).strip()
        if value:
            parent[spec.path[-1]] = value
        elif spec.path[-1] in parent:
            del parent[spec.path[-1]]
        return
    ok, value = _normalize_field_value(key, spec, raw)
    if not ok:
        return
    parent[spec.path[-1]] = value
    if spec.deferred_mirrors:
        return
    for mirror in spec.mirrors:
        _set_path_value(root, mirror, value)


def _apply_deferred_mirrors(
    root: Dict[str, Any], key: str, spec: _FieldSpec, raw: Any
) -> None:
    ok, value = _normalize_field_value(key, spec, raw)
    if not ok:
        return
    for mirror in spec.mirrors:
        _set_path_value(root, mirror, value)


def _apply_form_settings(
    existing_data: Dict[str, Any], settings: Dict[str, Any]
) -> None:
    for action, payload in _FORM_STEPS:
        if action == "ensure":
            _ensure_path(existing_data, payload)
        elif action == "field":
            if payload in settings:
                _apply_field(existing_data, payload, _FIELD_SPECS[payload], settings[payload])
        elif action == "deferred":
            if payload in settings:
                _apply_deferred_mirrors(
                    existing_data, payload, _FIELD_SPECS[payload], settings[payload]
                )


_AUTONOMY_SYNC_SPECS: Tuple[
    Tuple[str, Tuple[Tuple[str, str, Any], ...]], ...
] = (
    ("concurrency", (
        ("delegation_max_concurrent_children", "max_concurrent_agents", int),
        ("task_timeout_seconds", "queue_timeout_seconds", int),
    )),
    ("circuit_breaker", (
        ("loop_warnings_enabled", "loop_detection_enabled", bool),
        ("stop_exact_failure", "max_identical_turns", int),
        ("max_turns", "max_steps_per_task", int),
    )),
    ("ephemeral_sandbox", (
        ("terminal_container_cpu", "cpu_limit", float),
        ("terminal_timeout", "timeout_seconds", int),
    )),
    ("context_compactor", (
        ("compression_enabled", "enabled", bool),
        ("compression_protect_last_n", "keep_recent_turns", int),
    )),
)


def _sync_autonomy_settings(settings: Dict[str, Any]) -> None:
    # BIDIREKTIONALE SYNCHRONISATION: Hermes (config.yaml) -> Archon Autonomie-Module (settings.json)
    try:
        from backend.autonomy_settings import save_autonomy_settings
        aut_sync: Dict[str, Any] = {}
        for section, fields in _AUTONOMY_SYNC_SPECS:
            present = [
                (src, dst, conv) for src, dst, conv in fields if src in settings
            ]
            if not present:
                continue
            aut_sync[section] = {
                dst: conv(settings[src]) for src, dst, conv in present
            }
        if "moa_enabled" in settings:
            aut_sync["consensus_gate"] = {"enabled": bool(settings["moa_enabled"])}
        if aut_sync:
            save_autonomy_settings(aut_sync)
    except Exception as e_sync:
        logger.warning(f"[Hermes -> Archon Sync] {e_sync}")


def _load_existing_yaml(target_path: str) -> Dict[str, Any]:
    existing_data: Dict[str, Any] = {}
    if os.path.exists(target_path):
        try:
            with open(target_path, "r", encoding="utf-8") as f:
                existing_data = yaml.safe_load(f.read()) or {}
                if not isinstance(existing_data, dict):
                    existing_data = {}
        except Exception:
            existing_data = {}
    return existing_data


def _sync_default_profile_config(settings: Dict[str, Any]) -> None:
    def_prof_cfg = os.path.join(HERMES_PROFILES_BASE, "default", "config.yaml")
    if not os.path.exists(def_prof_cfg):
        return
    try:
        with open(def_prof_cfg, "r", encoding="utf-8") as f_dp:
            dp_data = yaml.safe_load(f_dp.read()) or {}
        if isinstance(dp_data, dict):
            dp_m = _ensure_dict(dp_data, "model")
            if "model_default" in settings and str(settings["model_default"]).strip():
                dp_m["default"] = str(settings["model_default"]).strip()
            if "model_provider" in settings and str(settings["model_provider"]).strip():
                dp_m["provider"] = str(settings["model_provider"]).strip()
            if "base_url" in settings:
                b_u = str(settings["base_url"]).strip()
                if b_u:
                    dp_m["base_url"] = b_u
                elif "base_url" in dp_m:
                    del dp_m["base_url"]
            write_yaml_atomic(def_prof_cfg, dp_data)
    except Exception as dp_err:
        logger.warning(f"[Hermes Settings] Default profile sync warning: {dp_err}")


def _save_form_config(
    target_path: str, existing_data: Dict[str, Any], settings: Dict[str, Any]
) -> None:
    try:
        if os.path.exists(target_path):
            shutil.copy2(target_path, target_path + ".bak")
        os.makedirs(os.path.dirname(target_path), exist_ok=True)
        write_yaml_atomic(target_path, existing_data)

        # Wenn die globale Basis-Konfiguration (HERMES_CONFIG_YAML) gespeichert wird,
        # synchronisiere model.default & model.provider auch nach default/config.yaml
        if os.path.abspath(target_path) == os.path.abspath(HERMES_CONFIG_YAML):
            _sync_default_profile_config(settings)
    except Exception as e:
        raise HTTPException(status_code=500, detail={"code": "hermes_config_save_failed", "params": {"error": str(e)}})


def _update_profile_yaml(
    prof_yaml: str, m_def: str, m_prov: str, r_eff: str
) -> None:
    with open(prof_yaml, "r", encoding="utf-8") as fy:
        pdata = yaml.safe_load(fy) or {}
    if m_def:
        pdata["model"] = m_def
    if m_prov:
        pdata["provider"] = m_prov
    if r_eff:
        pdata["reasoning_level"] = r_eff
    if not isinstance(pdata.get("llm"), dict):
        pdata["llm"] = {}
    if m_def:
        pdata["llm"]["model"] = m_def
    if m_prov:
        pdata["llm"]["provider"] = m_prov
    if r_eff:
        pdata["llm"]["reasoning_level"] = r_eff
    write_yaml_atomic(prof_yaml, pdata)


def _build_profile_ssot_sync_fields(
    prof_id: str, m_def: str, m_prov: str, r_eff: str
) -> Any:
    def _sync_profile_ssot_fields(ap_list: list[dict[str, Any]]) -> bool:
        for item in ap_list:
            if isinstance(item, dict) and item.get("id") == prof_id:
                if m_def:
                    item["model"] = m_def
                if m_prov:
                    item["provider"] = m_prov
                if r_eff:
                    item["reasoning_level"] = r_eff
                return True
        return False

    return _sync_profile_ssot_fields


def _sync_profile_files_and_ssot(
    target_path: str, settings: Dict[str, Any]
) -> None:
    # Wenn target_path zu einem spezifischen Agenten-Profil gehört, synchronisiere profile.yaml, agent_profiles.json & Org-Chart
    try:
        prof_dir = os.path.dirname(os.path.abspath(target_path))
        prof_yaml = os.path.join(prof_dir, "profile.yaml")
        prof_id = os.path.basename(prof_dir)
        m_def = str(settings.get("model_default", "")).strip()
        m_prov = str(settings.get("model_provider", "")).strip()
        r_eff = str(settings.get("reasoning_effort", "")).strip().lower()
        if os.path.exists(prof_yaml) and (m_def or m_prov or r_eff):
            _update_profile_yaml(prof_yaml, m_def, m_prov, r_eff)
            # agent_profiles.json ueber die kanonische beschreibbare SSOT nachziehen
            from archon.core.profiles_ssot import mutate_agent_profiles_ssot

            _sync_profile_ssot_fields = _build_profile_ssot_sync_fields(
                prof_id, m_def, m_prov, r_eff
            )
            try:
                mutate_agent_profiles_ssot(_sync_profile_ssot_fields, app_root=APP_ROOT)
            except Exception as ssot_err:
                logger.warning(f"[Hermes Settings] SSOT profile sync warning: {ssot_err}")
            _sync_fn = _DEPS.get("_sync_org_hierarchy_node")
            if _sync_fn:
                _sync_fn(
                    prof_id,
                    provider=m_prov or None,
                    model=m_def or None,
                    reasoning_level=r_eff or None,
                )
            invalidate_hermes_profiles_cache()
    except Exception as sync_err:
        logger.warning(f"[Hermes Settings] Global profile sync warning: {sync_err}")


def _emit_save_ticker(target_path: str) -> None:
    try:
        add_ticker("Hermes Core", f"Einstellungen gespeichert für: {os.path.basename(target_path)}")
    except Exception as tk_exc:
        logger.debug(f"[HermesConfig] Ticker-Meldung (save settings) fehlgeschlagen: {tk_exc}")


@router.get("/api/hermes/settings")
def api_get_hermes_form_config(path: Optional[str] = None):
    import yaml
    active_path, all_configs = _get_hermes_config_paths()
    if path:
        target_path = _safe_config_target(path)
    else:
        target_path = active_path
    
    parsed: Dict[str, Any] = {}
    content = ""
    if target_path and os.path.exists(target_path):
        try:
            with open(target_path, "r", encoding="utf-8") as f:
                content = f.read()
            parsed = yaml.safe_load(content) or {}
            if not isinstance(parsed, dict):
                parsed = {}
        except Exception as e:
            logger.error(f"Fehler beim Parsen von {target_path}: {e}")
            parsed = {}

    model_obj = parsed.get("model", {}) if isinstance(parsed.get("model"), dict) else {}
    agent_obj = parsed.get("agent", {}) if isinstance(parsed.get("agent"), dict) else {}
    disp_obj = parsed.get("display", {}) if isinstance(parsed.get("display"), dict) else {}
    dash_obj = parsed.get("dashboard", {}) if isinstance(parsed.get("dashboard"), dict) else {}
    stream_obj = parsed.get("streaming", {}) if isinstance(parsed.get("streaming"), dict) else {}
    gw_obj = parsed.get("gateway", {}) if isinstance(parsed.get("gateway"), dict) else {}
    plat_obj = parsed.get("platforms", {}) if isinstance(parsed.get("platforms"), dict) else {}
    a2a_obj = plat_obj.get("a2a", {}) if isinstance(plat_obj.get("a2a"), dict) else {}
    tg_obj = plat_obj.get("telegram", {}) if isinstance(plat_obj.get("telegram"), dict) else {}
    wh_obj = plat_obj.get("webhook", {}) if isinstance(plat_obj.get("webhook"), dict) else {}
    api_srv_obj = plat_obj.get("api_server", {}) if isinstance(plat_obj.get("api_server"), dict) else {}
    stt_obj = parsed.get("stt", {}) if isinstance(parsed.get("stt"), dict) else {}
    stt_groq = stt_obj.get("groq", {}) if isinstance(stt_obj.get("groq"), dict) else {}
    stt_openai = stt_obj.get("openai", {}) if isinstance(stt_obj.get("openai"), dict) else {}
    stt_local = stt_obj.get("local", {}) if isinstance(stt_obj.get("local"), dict) else {}
    voice_obj = parsed.get("voice", {}) if isinstance(parsed.get("voice"), dict) else {}
    term_obj = parsed.get("terminal", {}) if isinstance(parsed.get("terminal"), dict) else {}
    code_obj = parsed.get("code_execution", {}) if isinstance(parsed.get("code_execution"), dict) else {}
    loop_obj = parsed.get("tool_loop_guardrails", {}) if isinstance(parsed.get("tool_loop_guardrails"), dict) else {}
    warn_after = loop_obj.get("warn_after", {}) if isinstance(loop_obj.get("warn_after"), dict) else {}
    stop_after = loop_obj.get("hard_stop_after", {}) if isinstance(loop_obj.get("hard_stop_after"), dict) else {}
    comp_obj = parsed.get("compression", {}) if isinstance(parsed.get("compression"), dict) else {}
    pcache_obj = parsed.get("prompt_caching", {}) if isinstance(parsed.get("prompt_caching"), dict) else {}
    mem_obj = parsed.get("memory", {}) if isinstance(parsed.get("memory"), dict) else {}
    sreset_obj = parsed.get("session_reset", {}) if isinstance(parsed.get("session_reset"), dict) else {}
    skills_obj = parsed.get("skills", {}) if isinstance(parsed.get("skills"), dict) else {}
    deleg_obj = parsed.get("delegation", {}) if isinstance(parsed.get("delegation"), dict) else {}
    moa_obj = parsed.get("moa", {}) if isinstance(parsed.get("moa"), dict) else {}
    moa_agg = moa_obj.get("aggregator", {}) if isinstance(moa_obj.get("aggregator"), dict) else {}
    aux_obj = parsed.get("auxiliary", {}) if isinstance(parsed.get("auxiliary"), dict) else {}
    aux_vis = aux_obj.get("vision", {}) if isinstance(aux_obj.get("vision"), dict) else {}
    aux_web = aux_obj.get("web_extract", {}) if isinstance(aux_obj.get("web_extract"), dict) else {}
    brow_obj = parsed.get("browser", {}) if isinstance(parsed.get("browser"), dict) else {}
    tools_obj = parsed.get("tools", {}) if isinstance(parsed.get("tools"), dict) else {}
    tsearch_obj = tools_obj.get("tool_search", {}) if isinstance(tools_obj.get("tool_search"), dict) else {}
    upd_obj = parsed.get("updates", {}) if isinstance(parsed.get("updates"), dict) else {}

    settings = {
        # Sektion 1: Modell & Provider
        "model_default": model_obj.get("default", "z-ai/glm-5.3"),
        "model_provider": model_obj.get("provider", "openrouter"),
        "base_url": model_obj.get("base_url", ""),
        # Sektion 2: Agenten-Kognition & Limits
        "reasoning_effort": agent_obj.get("reasoning_effort", "medium"),
        "max_context_tokens": agent_obj.get("max_context_tokens", 32000),
        "max_history_messages": agent_obj.get("max_history_messages", 20),
        "task_timeout_seconds": agent_obj.get("task_timeout_seconds", 60),
        "max_turns": agent_obj.get("max_turns", 60),
        "verify_on_stop": agent_obj.get("verify_on_stop", False),
        "verbose": agent_obj.get("verbose", False),
        # Sektion 3: Anzeige, Streaming & Dashboard
        "language": disp_obj.get("language", "de"),
        "reasoning_full": disp_obj.get("reasoning_full", disp_obj.get("show_reasoning", True)),
        "show_cost": disp_obj.get("show_cost", True),
        "timestamps": disp_obj.get("timestamps", True),
        "bell_on_complete": disp_obj.get("bell_on_complete", True),
        "compact": disp_obj.get("compact", True),
        "streaming_enabled": disp_obj.get("streaming", stream_obj.get("enabled", True)),
        "busy_input_mode": disp_obj.get("busy_input_mode", "interrupt"),
        "interim_assistant_messages": disp_obj.get("interim_assistant_messages", True),
        "background_process_notifications": disp_obj.get("background_process_notifications", "all"),
        "tool_progress": disp_obj.get("tool_progress", "all"),
        "long_running_notifications": disp_obj.get("long_running_notifications", True),
        "cleanup_progress": disp_obj.get("cleanup_progress", False),
        "timestamp_format": disp_obj.get("timestamp_format", "%H:%M:%S"),
        "skin": disp_obj.get("skin", "coffee-shop"),
        "dashboard_theme": dash_obj.get("theme", disp_obj.get("dashboard_theme", "boring-light")),
        # Sektion 4: Gateway, Multiplexing & Plattformen
        "multiplex_profiles": gw_obj.get("multiplex_profiles", True),
        "a2a_enabled": a2a_obj.get("enabled", True),
        "telegram_enabled": tg_obj.get("enabled", True),
        "webhook_enabled": wh_obj.get("enabled", True),
        "api_server_enabled": api_srv_obj.get("enabled", False),
        "group_sessions_per_user": parsed.get("group_sessions_per_user", True),
        # Sektion 5: Befehls-Allowlist & Code-Execution
        "command_allowlist": parsed.get("command_allowlist", ["script execution via heredoc", "execute_code"]) if isinstance(parsed.get("command_allowlist"), list) else [],
        "code_max_tool_calls": code_obj.get("max_tool_calls", 50),
        "code_timeout": code_obj.get("timeout", 300),
        # Sektion 6: Terminal-Backend & Container-Grenzwerte
        "terminal_backend": term_obj.get("backend", "local"),
        "terminal_cwd": term_obj.get("cwd", "."),
        "terminal_timeout": term_obj.get("timeout", 180),
        "terminal_home_mode": term_obj.get("home_mode", "auto"),
        "terminal_container_cpu": term_obj.get("container_cpu", 1),
        "terminal_container_memory": term_obj.get("container_memory", 5120),
        "terminal_container_disk": term_obj.get("container_disk", 51200),
        "terminal_container_persistent": term_obj.get("container_persistent", True),
        "terminal_docker_mount_cwd": term_obj.get("docker_mount_cwd_to_workspace", False),
        "terminal_lifetime_seconds": term_obj.get("lifetime_seconds", 300),
        # Sektion 7: Native Tool-Loop-Guardrails
        "loop_warnings_enabled": loop_obj.get("warnings_enabled", True),
        "loop_hard_stop_enabled": loop_obj.get("hard_stop_enabled", False),
        "warn_exact_failure": warn_after.get("exact_failure", 2),
        "warn_same_tool_failure": warn_after.get("same_tool_failure", 3),
        "warn_idempotent_no_progress": warn_after.get("idempotent_no_progress", 2),
        "stop_exact_failure": stop_after.get("exact_failure", 5),
        "stop_same_tool_failure": stop_after.get("same_tool_failure", 8),
        "stop_idempotent_no_progress": stop_after.get("idempotent_no_progress", 5),
        # Sektion 8: Kontext-Kompression & Prompt-Caching
        "compression_enabled": comp_obj.get("enabled", True),
        "compression_threshold": comp_obj.get("threshold", 0.5),
        "compression_target_ratio": comp_obj.get("target_ratio", 0.2),
        "compression_protect_last_n": comp_obj.get("protect_last_n", 20),
        "compression_protect_first_n": comp_obj.get("protect_first_n", 3),
        "compression_codex_autoraise": comp_obj.get("codex_gpt55_autoraise", True),
        "prompt_cache_ttl": pcache_obj.get("cache_ttl", "5m"),
        # Sektion 9: Hermes Memory, Session-Reset & Skill-Synthese
        "memory_enabled": mem_obj.get("memory_enabled", True),
        "user_profile_enabled": mem_obj.get("user_profile_enabled", True),
        "memory_char_limit": mem_obj.get("memory_char_limit", 2200),
        "user_char_limit": mem_obj.get("user_char_limit", 1375),
        "memory_flush_min_turns": mem_obj.get("flush_min_turns", 6),
        "memory_nudge_interval": mem_obj.get("nudge_interval", 10),
        "session_reset_mode": sreset_obj.get("mode", "both"),
        "session_reset_at_hour": sreset_obj.get("at_hour", 4),
        "session_reset_idle_minutes": sreset_obj.get("idle_minutes", 1440),
        "skills_creation_nudge_interval": skills_obj.get("creation_nudge_interval", 15),
        # Sektion 10: Subagenten-Delegation & Mixture-of-Agents (MoA)
        "delegation_max_iterations": deleg_obj.get("max_iterations", 50),
        "delegation_max_concurrent_children": deleg_obj.get("max_concurrent_children", 5),
        "moa_enabled": moa_obj.get("enabled", True),
        "moa_fanout": moa_obj.get("fanout", "user_turn"),
        "moa_max_tokens": moa_obj.get("max_tokens", 4096),
        "moa_degraded_policy": moa_obj.get("degraded_reference_policy", "loud"),
        "moa_aggregator_provider": moa_agg.get("provider", "custom:omniroute:20128"),
        "moa_aggregator_model": moa_agg.get("model", "auto/best-free"),
        # Sektion 11: Hilfsmodelle (Vision & Web-Extract)
        "aux_vision_provider": aux_vis.get("provider", "custom:Omniroute:20128"),
        "aux_vision_model": aux_vis.get("model", ""),
        "aux_web_provider": aux_web.get("provider", "auto"),
        "aux_web_model": aux_web.get("model", ""),
        # Sektion 12: Browser-Engine & Dynamische Tool-Suche
        "browser_inactivity_timeout": brow_obj.get("inactivity_timeout", 120),
        "browser_cloud_provider": brow_obj.get("cloud_provider", "local"),
        "browser_use_gateway": brow_obj.get("use_gateway", False),
        "tool_search_enabled": str(tsearch_obj.get("enabled", "on")),
        "tool_search_threshold_pct": tsearch_obj.get("threshold_pct", 0),
        "tool_search_limit": tsearch_obj.get("search_default_limit", 5),
        "tool_search_listing": str(tsearch_obj.get("listing", "off")),
        # Sektion 13: Sprachausgabe (Voice / TTS) & Spracherkennung (STT)
        "stt_enabled": stt_obj.get("enabled", True),
        "stt_provider": stt_obj.get("provider", "groq"),
        "stt_language": stt_obj.get("language", "de"),
        "stt_groq_model": stt_groq.get("model", "whisper-large-v3"),
        "stt_openai_model": stt_openai.get("model", "whisper-1"),
        "stt_local_model": stt_local.get("model", "base"),
        "voice_auto_tts": voice_obj.get("auto_tts", False),
        # Sektion 14: Update-Sicherheit & Konfigurations-Backups
        "updates_pre_backup": upd_obj.get("pre_update_backup", False),
        "updates_backup_keep": upd_obj.get("backup_keep", 5),
        "updates_local_changes": upd_obj.get("non_interactive_local_changes", "stash")
    }

    try:
        from utils.secret_files import mask_yaml_secrets
        _masked_raw = mask_yaml_secrets(content)
    except Exception:
        _masked_raw = content
    return {
        "active_path": active_path,
        "loaded_path": target_path,
        "available_configs": all_configs,
        "settings": settings,
        "raw_yaml": _masked_raw,
        "secrets_masked": _masked_raw != content
    }

@router.post("/api/hermes/settings")
def api_save_hermes_form_config(request: Request, payload: HermesFormConfigBody = Body(...)):
    require_admin_or_503(request)  # RBAC: Admin-Sache
    data = payload.model_dump(exclude_unset=True) if hasattr(payload, "model_dump") else dict(payload or {})
    target_path = data.get("config_path")
    settings = data.get("settings", {})

    if not target_path:
        active_path, _ = _get_hermes_config_paths()
        target_path = active_path

    if not target_path:
        raise HTTPException(status_code=400, detail={"code": "hermes_config_no_path", "params": {}})

    target_path = _safe_config_target(target_path)
    if not target_path:
        raise HTTPException(status_code=400, detail={"code": "hermes_config_invalid_path", "params": {}})

    existing_data = _load_existing_yaml(target_path)
    _apply_form_settings(existing_data, settings)
    _sync_autonomy_settings(settings)
    _save_form_config(target_path, existing_data, settings)
    _sync_profile_files_and_ssot(target_path, settings)
    _emit_save_ticker(target_path)

    return {
        "status": "success",
        "message": f"Hermes-Einstellungen für '{os.path.basename(target_path)}' erfolgreich gespeichert.",
        "path": target_path
    }

@router.get("/api/hermes/raw_config")
def api_get_hermes_raw_config(request: Request, path: Optional[str] = None):
    require_admin_or_503(request)  # RBAC: Admin-Sache (R-11)
    import yaml
    active_path, all_configs = _get_hermes_config_paths()
    if path:
        target_path = _safe_config_target(path)
    else:
        target_path = active_path
    
    content = ""
    parsed: Dict[str, Any] = {}
    if target_path and os.path.exists(target_path):
        try:
            with open(target_path, "r", encoding="utf-8") as f:
                content = f.read()
        except Exception as e:
            content = f"# Fehler beim Lesen von {target_path}:\n# {str(e)}"
            
    # Secrets nie im Klartext ausliefern: API-Keys/Tokens in der YAML maskieren
    try:
        from utils.secret_files import mask_yaml_secrets
        _masked_content = mask_yaml_secrets(content)
    except Exception:
        _masked_content = content

    try:
        parsed = yaml.safe_load(_masked_content) or {}
        if not isinstance(parsed, dict):
            parsed = {}
    except Exception:
        parsed = {}

    return {
        "active_path": active_path,
        "loaded_path": target_path,
        "available_configs": all_configs,
        "yaml_content": _masked_content,
        "parsed": parsed,
        "secrets_masked": _masked_content != content
    }

@router.post("/api/hermes/raw_config")
def api_save_hermes_raw_config(request: Request, payload: HermesRawConfigBody = Body(...)):
    require_admin_or_503(request)  # RBAC: Admin-Sache
    data = as_payload(payload)
    target_path = data.get("config_path")
    yaml_content = data.get("yaml_content", "")
    
    if not target_path:
        active_path, _ = _get_hermes_config_paths()
        target_path = active_path

    if not target_path:
        raise HTTPException(status_code=400, detail={"code": "hermes_config_no_path_2", "params": {}})

    target_path = _safe_config_target(target_path)
    if not target_path:
        raise HTTPException(status_code=400, detail={"code": "hermes_config_invalid_path_2", "params": {}})

    # 1. Syntax-Validierung
    try:
        parsed = yaml.safe_load(yaml_content)
        if not isinstance(parsed, dict):
            raise ValueError("YAML muss ein gültiges Dictionary / Mapping auf oberster Ebene sein.")
    except Exception as e:
        raise HTTPException(status_code=400, detail={"code": "hermes_config_yaml_syntax_error", "params": {"error": str(e)}})
        
    # 1b. Vom Editor zurueckgeschickte Masken durch die echten Werte ersetzen
    try:
        from utils.secret_files import restore_masked_values
        if os.path.exists(target_path):
            with open(target_path, "r", encoding="utf-8") as _f_orig:
                _orig_yaml = _f_orig.read()
            yaml_content = restore_masked_values(_orig_yaml, yaml_content)
    except Exception as _restore_err:
        logger.warning(f"[Hermes Settings] Masken-Restore fehlgeschlagen: {_restore_err}")

    # 2. Backup erstellen
    try:
        if os.path.exists(target_path):
            shutil.copy2(target_path, target_path + ".bak")
            
        # 3. Datei schreiben
        os.makedirs(os.path.dirname(target_path), exist_ok=True)
        write_text_atomic(target_path, yaml_content)
    except Exception as e:
        raise HTTPException(status_code=500, detail={"code": "hermes_config_write_failed", "params": {"error": str(e)}})
        
    # 4. Hermes Daemon Ticker
    try:
        add_ticker("Hermes Core", f"Hermes-Konfiguration aktualisiert: {os.path.basename(target_path)}")
    except Exception as tk_exc:
        logger.debug(f"[HermesConfig] Ticker-Meldung (update config) fehlgeschlagen: {tk_exc}")
        
    return {
        "status": "success",
        "message": "Konfiguration erfolgreich validiert und gespeichert.",
        "path": target_path
    }

