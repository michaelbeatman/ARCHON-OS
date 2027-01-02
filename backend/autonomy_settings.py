"""
backend/autonomy_settings.py
Zentrale Konfigurations- & Schwellenwert-Verwaltung für alle autonomen Archon OS Module (Batch 1–10).
Stellt sicher, dass sämtliche Schutz-, Resilienz-, Sandbox-, Governance- und Wartungs-Mechaniken
über settings.json und das System Control Center (UI) ein-/ausgeschaltet und feinjustiert werden können.
"""

import logging
import os
from typing import Any, Callable, Dict, Optional

logger = logging.getLogger("archon.autonomy_settings")

# --- P19: Callback-Slots statt Rueck-Importe (Layer 0) ----------------------
# privacy_router/audit_log/context_compactor registrieren ihre Funktionen beim
# eigenen Import (Muster: warrant_registry.set_warrant_verifier). None = No-Op,
# damit dieses Modul ohne die hoeheren Schichten importierbar bleibt.
_HOOKS: Dict[str, Optional[Callable[..., Any]]] = {}

# Schluessel, die privacy_router als Single Source of Truth fuehrt (P19: hier
# als Konstante, damit kein Import der hoeheren Schicht noetig ist).
_PRIVACY_SHARED_KEYS = (
    "zero_egress_strict", "sensitive_local_routing", "hard_block_on_local_offline",
    "block_crm_erp_prefetch_on_cloud", "local_llm_url", "local_llm_model",
    "worker_isolation_network", "sensitive_categories",
)
# Spiegel von backend.privacy_router.OPERATOR_OVERRIDE_KEY (kein Import,
# damit der Layer-0-Hook-Zyklus nicht wieder eingefuehrt wird).
OPERATOR_OVERRIDE_KEY = "allow_operator_disable"

def _call_hook(slot: str, *args: Any, **kw: Any) -> Any:
    hook = _HOOKS.get(slot)
    return hook(*args, **kw) if hook is not None else None
def register_autonomy_hooks(**hooks: Optional[Callable[..., Any]]) -> None:
    """Registriert die Layer-0-Nachbarn: privacy_get, privacy_save,
    audit_enforced, compactor_validate (jeweils None = Slot loeschen)."""
    _HOOKS.update(hooks)
WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SETTINGS_FILE = os.path.join(WORKSPACE_DIR, "settings.json")

DEFAULT_AUTONOMY_SETTINGS: Dict[str, Dict[str, Any]] = {
    # Gruppe 1: Concurrency & Deadlock-Supervisor
    "concurrency": {
        "max_concurrent_agents": 4,
        "queue_timeout_seconds": 60,
        "auto_deadlock_recovery": True,
        "stagnation_threshold_seconds": 45
    },
    # Gruppe 2: Circuit Breaker, Loop-Killer & Token-Clipper
    "circuit_breaker": {
        "loop_detection_enabled": True,
        "max_identical_turns": 3,
        "jaccard_similarity_threshold": 0.90,
        "max_steps_per_task": 15,
        "budget_downgrade_threshold_pct": 80,
        "token_clipper_enabled": True
    },
    # Gruppe 3: Autonome Task-Selbstheilung & Git-Rollback
    "task_self_healer": {
        "enabled": True,
        # F2/N-12: Rollback ist opt-in (Default aus). Ein automatisches
        # `git checkout` im Multi-Agenten-Repo verwirft fremde Arbeit.
        "auto_git_rollback": False,
        "max_attempts": 3,
        "escalation_model": "deepseek/deepseek-chat"
    },
    # Gruppe 4: Ephemeral Docker Sandbox
    "ephemeral_sandbox": {
        "enabled": True,
        "memory_limit_mb": 512,
        "cpu_limit": 1.0,
        "timeout_seconds": 30,
        "network_enabled": False,
        "zero_egress_worker_net": False,
        "worker_network_name": "archon-worker-zero-egress_net"
    },
    # Gruppe 5: Replay, Time-Travel Debugger & Pre-Write Snapshots
    "time_travel_snapshots": {
        "tracing_enabled": True,
        "auto_pre_write_snapshots": True,
        "max_snapshots": 50,
        "max_trace_steps": 100
    },
    # Gruppe 6: Konsens-Gate & Tri-Agent Schiedsgericht
    "consensus_gate": {
        "enabled": True,
        "min_priority": 3,
        "mode": "tri_agent_council",
        "majority_rule": "two_thirds",
        "default_model": "deepseek/deepseek-chat"
    },
    # Gruppe 7: Virtueller War-Room & Pre-Mortem Simulation
    "war_room": {
        "enabled": True,
        "auto_pre_mortem": False,
        "block_threshold": "HIGH",
        "default_model": "deepseek/deepseek-chat"
    },
    # Gruppe 8: SLA-Verträge & Handoff-Desk
    "sla_contracts": {
        "enabled": True,
        "min_content_length": 100,
        "max_turnaround_minutes": 60,
        "auto_reject_incomplete": True
    },
    # Gruppe 9: Inbox-Watcher, Event-Mesh & Proaktives Morgen-Standup
    "inbox_watcher": {
        "enabled": True,
        "watch_folder": os.path.join(WORKSPACE_DIR, "agent_workspace", "test_inbox_watch"),
        "processed_folder": os.path.join(WORKSPACE_DIR, "agent_workspace", "test_inbox_watch", "processed"),
        "interval_seconds": 5,
        "standup_enabled": True,
        "standup_time": "08:00"
    },
    # Gruppe 10: Fleet Self-Healing, DB-Backups, Secret-Masking & Visueller Browser
    "fleet_and_hygiene": {
        "auto_container_restart": True,
        "secret_masking_enabled": True,
        "visual_browser_audit": True,
        "db_backup_keep_days": 7,
        # Mindestabstand zwischen zwei vollen Sicherungen. Ein Neustart kurz
        # nach einer Sicherung loest dadurch keine weitere aus.
        # 24 = einmal taeglich. Fuer den Dauerbetrieb auf dem Server in
        # settings.json unter fleet_and_hygiene kleiner stellen, z. B. 6.
        "db_backup_min_interval_hours": 24,
        # Technische Ablaufprotokolle, siehe backend/trace_retention.py
        "trace_retention_enabled": True,
        "trace_probe_keep_days": 1,
        "trace_keep_days": 7,
        "trace_error_keep_days": 30
    },
    # Bereits vorhandene Gruppe: Nächtliche Gedächtnis-Konsolidierung
    "memory_consolidation": {
        "enabled": True,
        "schedule_time": "03:00",
        "retention_days": 14,
        "archive_threshold_similarity": 0.92,
        "auto_prune_temporary_logs": True,
        "last_run": None,
        "last_pruned_records_count": 0
    },
    # Paket 1 (Feature 1): Semantisches Prompt- & Response-Caching
    "semantic_cache": {
        "enabled": True,
        "similarity_threshold": 0.95,
        "ttl_hours": 24,
        "max_entries": 500
    },
    # Paket 1 (Feature 2): Paralleles Map-Reduce Sub-Tasking (Fan-Out / Fan-In)
    "map_reduce": {
        "enabled": True,
        "max_parallel_workers": 4,
        "chunk_timeout_seconds": 30,
        "auto_fan_out_min_items": 3
    },
    # Paket 1 (Feature 3): Speculative Fast-Routing & Latenz-Hedging
    "speculative_hedger": {
        "enabled": True,
        "hedge_delay_seconds": 2.5,
        "fallback_model": "deepseek/deepseek-chat",
        "max_hedged_calls_per_minute": 20
    },
    # Paket 1 (Feature 4) + M99: Dynamisches Context-Compaction & Hierarchisches Summarizing
    "context_compactor": {
        "enabled": True,
        "trigger_token_threshold": 6000,
        "auto_compact_pct": 85,
        "keep_recent_turns": 20,
        "target_compression_ratio": 0.30
    },
    # Paket 1 (Feature 5): SQLite Connection-Pool & Async Write-Batching
    "write_batcher": {
        "enabled": True,
        "batch_size": 25,
        "flush_interval_seconds": 2.0,
        "max_queue_size": 1000
    },
    # Paket 2 (Feature 6): Hybrid-Search (BM25 FTS5 + Vektor-RAG + Reciprocal Rank Fusion)
    "hybrid_search": {
        "enabled": True,
        "rrf_k": 60,
        "bm25_weight": 0.5,
        "vector_weight": 0.5,
        "top_k": 5
    },
    # Paket 2 (Feature 7): Lokaler Knowledge-Graph (Entitäten- & Beziehungs-Tripel)
    "knowledge_graph": {
        "enabled": True,
        "auto_extract_triples": True,
        "max_traversal_hops": 2,
        "min_confidence": 0.70
    },
    # Paket 2 (Feature 8): Agentic Corrective RAG (CRAG / Selbstkorrigierende Wissensabfrage)
    "corrective_rag": {
        "enabled": True,
        "relevance_threshold": 0.45,
        "auto_query_rewrite": True,
        "max_rewrite_attempts": 2
    },
    # Paket 2 (Feature 9): 2-Stufen Core-Memory nach MemGPT/Letta-Vorbild (Pinned Working Memory)
    "core_memory_tier": {
        "enabled": True,
        "max_pinned_blocks": 10,
        "max_chars_per_block": 800,
        "auto_inject_into_system_prompt": True
    },
    # Paket 2 (Feature 10): Automatisches Citation- & Quellen-Pinning
    "citation_pinning": {
        "enabled": True,
        "require_inline_citations": True,
        "min_citation_coverage_pct": 60,
        "auto_append_sources_footer": True
    },
    # Paket 3 (Feature 11): Structured Outputs & JSON-Schema-Garantie
    "structured_outputs": {
        "enabled": True,
        "auto_repair_json": True,
        "strict_schema_validation": True,
        "max_repair_attempts": 2
    },
    # Paket 3 (Feature 12): Durable Execution Checkpointing (Pause / Resume)
    "durable_checkpointing": {
        "enabled": True,
        "checkpoint_every_n_steps": 1,
        "auto_resume_on_boot": True,
        "retention_days": 14
    },
    # Paket 3 (Feature 13): Idempotency-Keys & Tool-Call-Deduplizierung
    "idempotency_guard": {
        "enabled": True,
        "ttl_hours": 24,
        "block_duplicate_side_effects": True
    },
    # Paket 3 (Feature 14): Dry-Run / Shadow-Mode für Agenten-Aufträge
    "dry_run_shadow": {
        "enabled": False,
        "intercept_write_tools": True,
        "intercept_external_apis": True,
        "log_simulated_diffs": True
    },
    # Paket 3 (Feature 15): Dead-Letter-Queue (DLQ) mit Auto-Replay-Manager
    "dead_letter_queue": {
        "enabled": True,
        "max_replay_retries": 3,
        "backoff_base_seconds": 10,
        "auto_replay_enabled": True
    },
    # Paket 4 (Feature 16): Bidirektionaler PII-Scrubber & Re-Hydration (DSGVO)
    "pii_scrubber": {
        "enabled": True,
        "scrub_emails": True,
        "scrub_phones": True,
        "scrub_ibans": True,
        "auto_rehydrate_response": True
    },
    # Paket 4 (Feature 17): Egress-Firewall & Domain-Allowlisting für Agenten
    "egress_firewall": {
        "enabled": True,
        "default_policy": "allowlist_only",
        "allowed_domains": [
            "openrouter.ai", "api.openai.com", "generativelanguage.googleapis.com",
            "api.anthropic.com", "api.groq.com", "github.com", "localhost", "127.0.0.1"
        ],
        "block_raw_ip_egress": True
    },
    # Paket 4 (Feature 18): Granulare Agenten-RBAC & Datei-Scope-Jails
    "agent_rbac_jail": {
        "enabled": True,
        "enforce_path_jail": True,
        "block_dotenv_access": True,
        "block_system_dirs": True
    },
    # Paket 4 (Feature 19): Deterministischer Output-Linter & Policy-Checker
    "output_policy_linter": {
        "enabled": True,
        "strip_ai_slop_phrases": True,
        "block_destructive_commands": True,
        "auto_clean_output": True
    },
    # Paket 4 (Feature 20): Manipulationssichere Kosten- & Entscheidungs-Quittungen (Execution Receipts)
    "execution_receipts": {
        "enabled": True,
        "hash_algorithm": "sha256",
        "chain_receipts": True,
        "include_cost_breakdown": True
    },
    # Paket 5 (Feature 21): Automatischer Prompt-Optimizer (DSPy / TextGrad-Prinzip)
    "prompt_optimizer": {
        "enabled": True,
        "min_failures_to_trigger": 3,
        "auto_apply_patches": False,
        "max_rules_appended": 5
    },
    # Paket 5 (Feature 22): Gold-Standard Regression-Test-Suite (Eval-Dataset Runner)
    "eval_regression_suite": {
        "enabled": True,
        "min_pass_rate_pct": 90,
        "block_deploy_on_regression": True
    },
    # Paket 5 (Feature 23): Dynamisches Modell-Routing nach Echtzeit-Telemetrie (Bandit-Router)
    "bandit_router": {
        "enabled": True,
        "exploration_epsilon": 0.15,
        "latency_weight": 0.40,
        "success_weight": 0.60
    },
    # Paket 5 (Feature 24): Dynamisches Ephemeral-Team-Spawning (Ad-hoc Task-Force)
    "ephemeral_teams": {
        "enabled": True,
        "max_team_size": 4,
        "auto_dissolve_on_complete": True
    },
    # Paket 5 (Feature 25): Live-Ressourcen-Protector (Host CPU/RAM/Disk-Backpressure)
    "resource_backpressure": {
        "enabled": True,
        "max_cpu_pct": 85,
        "max_ram_pct": 85,
        "min_free_disk_gb": 2.0,
        "throttle_action": "pause_low_priority"
    },
    # Benachrichtigungs-Einstellungen und Ruhezeiten (Quiet Hours / Digest)
    "notification_policy": {
        "quiet_hours_enabled": True,
        "quiet_hours_start": "22:00",
        "quiet_hours_end": "07:00",
        "timezone": "Europe/Berlin",
        "allow_emergency_during_quiet": True,
        "digest_enabled": True,
        "digest_delivery_time": "08:00",
        "min_severity": "low"
    },
    # Selbst-Evolution & Voyager-Paradigma (Feature 6)
    "self_evolving_tooling": {
        "enabled": True,
        "max_repair_iterations": 3,
        "auto_sandbox_verification": True,
        "auto_register_skills": True
    },
    # MCTS Action Trajectories & Deep Reasoning Gate (Feature 8)
    "mcts_reasoning": {
        "enabled": False,
        "default_depth": 3,
        "rollout_budget": 4,
        "exploration_weight": 1.414,
        "min_task_complexity_score": 75
    },
    # Speculative Action & Resource Pre-fetching (Feature 10)
    "speculative_prefetcher": {
        "enabled": True,
        "ttl_seconds": 180,
        "prefetch_crm": True,
        "prefetch_erp": True,
        "prefetch_learnings": True
    },
    # Just-in-Time Ephemeral Persona Induction (Feature 13)
    "jit_persona_induction": {
        "enabled": True,
        "ephemeral_lifespan_minutes": 15,
        "auto_purge_on_completion": True,
        "allow_graduation_to_cadre": True
    },
    # Paket 4 (Modul 32): Zero-Egress Gate, Privacy-Router Hard-Block & SHA-256 Dispatch-Audit
    "zero_egress_governance": {
        "zero_egress_strict": False,
        "sensitive_local_routing": True,
        "hard_block_on_local_offline": True,
        "block_crm_erp_prefetch_on_cloud": True,
        "local_llm_url": "http://127.0.0.1:11434/v1",
        "local_llm_model": "llama3.2",
        "worker_isolation_network": "archon-worker-zero-egress_net",
        "sensitive_categories": [
            "finance", "finanzen", "receipts", "buchhaltung", "erp", "invoices",
            "contracts", "verträge", "vertraege", "legal",
            "crm", "kunden", "contacts",
            "gdpr", "dsgvo", "personalakte", "hr"
        ],
        # GoBD-Revisionspflicht: SHA-256-Hashkette für LLM-Dispatches ist unveränderbar erzwungen
        "sha256_dispatch_audit_enforced": True
    },
    # Mobil-App Paket 5: Jarvis Sprachassistent (OpenRouter STT + LLM + TTS, Tagesbudget 0,50 EUR)
    "jarvis": {
        "enabled": True,
        "stt_model": "openai/whisper-large-v3-turbo",
        "chat_model": "google/gemini-3.5-flash-lite",
        "tts_model": "google/gemini-3.8-flash-lite-tts",
        "tts_voice": "Kore",
        "tts_enabled": True,
        "daily_budget_eur": 0.50,
        "zdr_enabled": True,
    },
}

def load_all_settings() -> Dict[str, Any]:
    """Gesamte settings.json inklusive geprueftem Audit-Status."""
    return _load_settings(with_audit_probe=True)


def _load_settings(*, with_audit_probe: bool) -> Dict[str, Any]:
    """Lädt die gesamte settings.json und ergänzt fehlende Standardblöcke verlustfrei.
    KRITISCH: frueher wurden Parse-Fehler hier verschluckt und Defaults
    zurueckgegeben. atomic_update_settings schrieb diese Defaults dann ueber
    die beschaedigte Datei — alle nicht-Default-Sektionen waren dauerhaft
    weg. Jetzt: strikter Loader mit .bak-Recovery aus settings_json.
    """
    data: Dict[str, Any] = {}
    if os.path.exists(SETTINGS_FILE):
        try:
            from backend.settings_json import _load_raw
            data = _load_raw(SETTINGS_FILE, strict=True)
        except Exception as exc:
            # Fail-closed: kein stillen Default-Override einer beschaedigten Datei.
            raise RuntimeError(
                f"settings.json beschaeidigt und kein gueltiges Backup vorhanden: {exc}"
            ) from exc
    for section, defaults in DEFAULT_AUTONOMY_SETTINGS.items():
        if section not in data or not isinstance(data.get(section), dict):
            data[section] = dict(defaults)
        else:
            merged = dict(defaults)
            merged.update(data[section])
            data[section] = merged
    # Konsolidiere Zero-Egress-Governance live mit privacy_router (Single Source of Truth)
    try:
        pcfg = _call_hook("privacy_get")
        if pcfg is None:
            raise LookupError("privacy_get nicht registriert")
        ze_sec = dict(data.get("zero_egress_governance", {}))
        for k in _PRIVACY_SHARED_KEYS:
            if k in pcfg:
                ze_sec[k] = pcfg[k]
        # D01-M8: kein blindes `True` mehr — der Wert kommt aus der
        # verifizierten Krypto-Kette (verify_integrity()) und nicht aus
        # settings.json. Ein Abschalter wird nicht wieder eingefuehrt.
        if with_audit_probe:
            ze_sec["sha256_dispatch_audit_enforced"] = is_sha256_dispatch_audit_enforced()
        data["zero_egress_governance"] = ze_sec
    except Exception:
        if with_audit_probe:
            data["zero_egress_governance"]["sha256_dispatch_audit_enforced"] = is_sha256_dispatch_audit_enforced()
    return data
load_autonomy_settings = load_all_settings

def is_sha256_dispatch_audit_enforced() -> bool:
    """GoBD-Invariante: HMAC-Audit ist unveraenderbar aktiv (d05 F-01, D01-M8).
    Der fruehere Abschalter in settings.json wurde entfernt: ein direkter
    Datei-Editorwert `false` durfte nie zu ungeschuetzten SHA-256-Bloecken
    fuehren. Statt einer blinden Konstante liefert jetzt der verifizierte
    Kryptopfad in ``backend.audit_log`` den Wert (echter Dispatch-Block +
    ``verify_integrity()``). Es wird kein Schalter wieder eingefuehrt.
    """
    enforced = _call_hook("audit_enforced")
    # Ohne registrierten Kryptopfad gilt die Invariante (fail-closed), nicht "aus".
    return True if enforced is None else bool(enforced)

def get_module_config(section: str) -> Dict[str, Any]:
    """Gibt den Konfigurationsblock für ein spezifisches Modul zurück."""
    # Der Audit-Status legt zur Pruefung jedes Mal eine eigene Probe-Datenbank an
    # (rund 10 ms). Nur der Bereich, der ihn enthaelt, braucht ihn.
    all_cfg = _load_settings(with_audit_probe=section == "zero_egress_governance")
    return all_cfg.get(section, dict(DEFAULT_AUTONOMY_SETTINGS.get(section, {})))

def save_autonomy_settings(updates: Dict[str, Any]) -> Dict[str, Any]:
    """Aktualisiert einen oder mehrere Modul-Blöcke in settings.json und gibt den neuen Gesamtstand zurück.

    F-07: atomar + gelockt via backend.settings_json (vorher direkter Write
    ohne os.replace/Lock — Parallel-Schreiber setzten fremde Sektionen zurueck).
    """
    from backend.settings_json import atomic_update_settings

    normalized_updates = dict(updates)
    if "context_compactor" in normalized_updates:
        if _HOOKS.get("compactor_validate") is not None:
            normalized_updates["context_compactor"] = _call_hook(
                "compactor_validate", normalized_updates["context_compactor"]
            )

    def _apply(current: Dict[str, Any]):
        for key, val in normalized_updates.items():
            if isinstance(val, dict) and isinstance(current.get(key), dict):
                current[key].update(val)
            else:
                current[key] = val
        if isinstance(current.get("zero_egress_governance"), dict):
            gov_updates = normalized_updates.get("zero_egress_governance")
            if isinstance(gov_updates, dict) and any(
                key in gov_updates and not bool(gov_updates[key])
                for key in _PRIVACY_SHARED_KEYS[:4]
            ):
                # RBAC-geschuetzter Admin-Save mit explizitem false: Freigabe
                # an privacy_router mitgeben, sonst greift Fail-Closed erneut.
                current["zero_egress_governance"][OPERATOR_OVERRIDE_KEY] = True
            # Unveränderbare GoBD-Invariante erzwingen
            current["zero_egress_governance"]["sha256_dispatch_audit_enforced"] = is_sha256_dispatch_audit_enforced()
            if current["zero_egress_governance"].get("zero_egress_strict"):
                current["zero_egress_governance"]["sensitive_local_routing"] = True
                current["zero_egress_governance"]["hard_block_on_local_offline"] = True
        return current  # Rueckgabe: voller Settings-Stand (wie vorher)

    saved = atomic_update_settings(SETTINGS_FILE, _apply, loader=load_all_settings)

    # Bidirektionale Synchronisation mit dem Privacy-Router
    if isinstance(updates.get("zero_egress_governance"), dict):
        try:
            ze = dict(saved.get("zero_egress_governance") or {})
            ze.pop("sha256_dispatch_audit_enforced", None)
            _call_hook("privacy_save", ze, operator="system_settings")
        except Exception as exc:
            logger.error("Zero-Egress-Governance-Konfiguration konnte nicht synchronisiert werden: %s", exc)

    return saved
