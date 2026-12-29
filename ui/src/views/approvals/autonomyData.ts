/**
 * Die 36 Autonomie-Module: Felder, Standardwerte und Speicherform.
 *
 * Verträge:
 *   GET|POST /api/settings/autonomy-modules    → {settings:{<gruppe>:{...}}} / {status}
 *   GET|POST /api/settings/memory-consolidation → {config:{...}}
 *   POST     /api/system/consolidate-memory {force:true} → {summary}
 */

export type Rec = Record<string, unknown>;

export const asRec = (v: unknown): Rec => (v !== null && typeof v === "object" ? (v as Rec) : {});

export type FieldType = "bool" | "int" | "float" | "text" | "domains";
export interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  def: string | number | boolean;
  /** bool: true = Default an (Classic `!== false`), false = Default aus (`!!`). */
  boolDefault?: boolean;
}
interface GroupDef {
  key: string;
  title: string;
  fields: FieldDef[];
}
interface AreaDef {
  title: string;
  groups: GroupDef[];
}

const B = (key: string, label: string, def = true): FieldDef => ({ key, label, type: "bool", def, boolDefault: def });
const I = (key: string, label: string, def: number): FieldDef => ({ key, label, type: "int", def });
const F = (key: string, label: string, def: number): FieldDef => ({ key, label, type: "float", def });
const T = (key: string, label: string, def: string): FieldDef => ({ key, label, type: "text", def });
const D = (key: string, label: string, def: string): FieldDef => ({ key, label, type: "domains", def });

export const AREAS: AreaDef[] = [
  {
    title: "Bereich 2: Kernel-, Resilienz-, Sandbox- & Debugger-Steuerung (Paket A — Module 2 bis 6)",
    groups: [
      {
        key: "concurrency",
        title: "Concurrency & Deadlock-Supervisor",
        fields: [
          B("auto_deadlock_recovery", "Auto-Recovery"),
          I("queue_timeout_seconds", "Queue-Limit (s)", 60),
          I("stagnation_threshold_seconds", "Stagnation (s)", 45),
        ],
      },
      {
        key: "circuit_breaker",
        title: "Circuit Breaker, Loop-Killer & Token-Clipper",
        fields: [
          B("loop_detection_enabled", "Loop-Guard"),
          B("token_clipper_enabled", "Clipper"),
          I("max_identical_turns", "Max Identisch", 5),
          F("jaccard_similarity_threshold", "Jaccard-Limit", 0.9),
        ],
      },
      {
        key: "task_self_healer",
        title: "Task-Selbstheilung & Git-Rollback",
        fields: [
          B("enabled", "Aktiv"),
          B("auto_git_rollback", "Git-Rollback"),
          I("max_attempts", "Max Reparaturversuche", 3),
          T("escalation_model", "Reparatur-Modell", "deepseek/deepseek-chat"),
        ],
      },
      {
        key: "ephemeral_sandbox",
        title: "Ephemeral Docker Sandbox",
        fields: [
          B("enabled", "Aktiv"),
          B("network_enabled", "Netzwerk", false),
          B("zero_egress_worker_net", "Worker Zero-Egress", false),
          I("memory_limit_mb", "RAM (MB)", 512),
          F("cpu_limit", "CPU-Kerne", 1.0),
          I("timeout_seconds", "Timeout (s)", 30),
        ],
      },
      {
        key: "time_travel_snapshots",
        title: "Time-Travel Debugger & Pre-Write Snapshots",
        fields: [
          B("tracing_enabled", "Step-Tracing aktiv"),
          B("auto_pre_write_snapshots", "Auto Gzip-Snapshots vor Schreibzugriffen"),
          I("max_snapshots", "Max. gespeicherte Datei-Snapshots (Ringpuffer)", 50),
          I("max_trace_steps", "Max. aufgezeichnete Trace-Schritte pro Task", 100),
        ],
      },
    ],
  },
  {
    title: "Bereich 3: Governance, Schiedsgericht, War-Room, SLAs & Flotten-Hygiene (Paket B — Module 7 bis 11)",
    groups: [
      {
        key: "consensus_gate",
        title: "Konsens-Gate & Tri-Agent Schiedsgericht",
        fields: [
          B("enabled", "Gate aktiv"),
          I("min_priority", "Ab Priorität", 3),
          T("mode", "Modus", "tri_agent_council"),
          T("majority_rule", "Mehrheit", "two_thirds"),
        ],
      },
      {
        key: "war_room",
        title: "War-Room & Pre-Mortem Simulation",
        fields: [
          B("enabled", "Aktiv"),
          B("auto_pre_mortem", "Auto vor P3", false),
          T("block_threshold", "Blockade ab Risiko", "HIGH"),
          T("default_model", "Simulations-Modell", "deepseek/deepseek-chat"),
        ],
      },
      {
        key: "sla_contracts",
        title: "SLA-Verträge & Handoff-Desk",
        fields: [
          B("enabled", "Aktiv"),
          B("auto_reject_incomplete", "Auto-Reject"),
          I("min_content_length", "Min. Lieferlänge (Zeichen)", 100),
          I("max_turnaround_minutes", "Max. Turnaround (Min.)", 60),
        ],
      },
      {
        key: "inbox_watcher",
        title: "Inbox-Watcher & Morgen-Standup",
        fields: [
          B("enabled", "Watcher"),
          B("standup_enabled", "Standup"),
          I("interval_seconds", "Scan-Intervall (Sek.)", 5),
          T("standup_time", "Standup-Uhrzeit", "08:00"),
        ],
      },
      {
        key: "fleet_and_hygiene",
        title: "Fleet Self-Healing & Hygiene",
        fields: [
          B("auto_container_restart", "Auto-Container-Restart"),
          B("secret_masking_enabled", "Secret-Schwärzung"),
          B("visual_browser_audit", "Browser Screenshot-Audit"),
          I("db_backup_keep_days", "SQLite-Backup Aufbewahrung (Tage):", 7),
        ],
      },
    ],
  },
  {
    title: "Bereich 4: Performance-Core, Durchsatz-Skalierung & Token-Effizienz (Paket 1 — Module 12 bis 16)",
    groups: [
      {
        key: "semantic_cache",
        title: "Semantic Cache",
        fields: [
          B("enabled", "Cache aktiv"),
          F("similarity_threshold", "Cosine-Schwelle", 0.95),
          I("ttl_hours", "TTL (Stunden)", 24),
          I("max_entries", "Max. Einträge", 500),
        ],
      },
      {
        key: "map_reduce",
        title: "Map-Reduce Fan-Out",
        fields: [
          B("enabled", "Fan-Out aktiv"),
          I("max_parallel_workers", "Max. Worker", 4),
          I("chunk_timeout_seconds", "Chunk-Timeout (s)", 30),
          I("auto_fan_out_min_items", "Ab Elementen", 3),
        ],
      },
      {
        key: "speculative_hedger",
        title: "Speculative Hedger",
        fields: [
          B("enabled", "Hedging aktiv"),
          F("hedge_delay_seconds", "Hedge-Verzögerung (Sek.)", 2.5),
          T("fallback_model", "Schnelles Fallback-Modell", "deepseek/deepseek-chat"),
        ],
      },
      {
        key: "context_compactor",
        title: "Context Compactor",
        fields: [
          B("enabled", "Compactor aktiv"),
          I("trigger_token_threshold", "Trigger ab Tokens", 6000),
          F("auto_compact_pct", "Auto-Compact-Schwelle (%)", 85),
          I("keep_recent_turns", "Original behaltene Turns", 4),
        ],
      },
      {
        key: "write_batcher",
        title: "Write Batcher",
        fields: [
          B("enabled", "RAM Write-Batching aktiv"),
          I("batch_size", "Batch-Größe (Events pro Commit)", 25),
          F("flush_interval_seconds", "Max. Flush-Intervall (Sek.)", 2.0),
        ],
      },
    ],
  },
  {
    title: "Bereich 5: Moderne Gedächtnis- & RAG-Architektur (Paket 2 — Module 17 bis 21)",
    groups: [
      {
        key: "hybrid_search",
        title: "Hybrid Search (RRF)",
        fields: [
          B("enabled", "RRF-Fusion aktiv"),
          I("rrf_k", "RRF-Konstante (k)", 60),
          F("bm25_weight", "BM25-Gewicht", 0.5),
          I("top_k", "Top-K Treffer", 5),
        ],
      },
      {
        key: "knowledge_graph",
        title: "Knowledge Graph",
        fields: [
          B("enabled", "Aktiv"),
          B("auto_extract_triples", "Auto-Tripel"),
          I("max_traversal_hops", "Max. Graph-Hops", 2),
          F("min_confidence", "Min. Konfidenz", 0.7),
        ],
      },
      {
        key: "corrective_rag",
        title: "Corrective RAG",
        fields: [
          B("enabled", "Aktiv"),
          B("auto_query_rewrite", "Auto-Rewrite"),
          F("relevance_threshold", "Min. Relevanz-Score", 0.45),
          I("max_rewrite_attempts", "Max. Rewrite-Versuche", 2),
        ],
      },
      {
        key: "core_memory_tier",
        title: "Core Memory Tier",
        fields: [
          B("enabled", "Aktiv"),
          B("auto_inject_into_system_prompt", "Prompt-Inject"),
          I("max_pinned_blocks", "Max. Pinned-Blöcke", 10),
          I("max_chars_per_block", "Zeichen pro Block", 800),
        ],
      },
      {
        key: "citation_pinning",
        title: "Citation Pinning",
        fields: [
          B("enabled", "Pinning aktiv"),
          B("require_inline_citations", "Inline [Quelle: ID]"),
          B("auto_append_sources_footer", "Quellen-Footer anhängen"),
          I("min_citation_coverage_pct", "Min. Beleg-Abdeckungsquote (%):", 60),
        ],
      },
    ],
  },
  {
    title: "Bereich 6: Zuverlässige Ausführung & Determinismus (Paket 3 — Module 22 bis 26)",
    groups: [
      {
        key: "structured_outputs",
        title: "Structured Outputs",
        fields: [
          B("enabled", "Aktiv"),
          B("auto_repair_json", "Auto-Repair"),
          B("strict_schema_validation", "Strikte Schema-Prüfung"),
          I("max_repair_attempts", "Max. Repair-Versuche", 2),
        ],
      },
      {
        key: "durable_checkpointing",
        title: "Durable Checkpointing",
        fields: [
          B("enabled", "Aktiv"),
          B("auto_resume_on_boot", "Auto-Resume"),
          I("checkpoint_every_n_steps", "Checkpoint alle N Schritte", 1),
          I("retention_days", "Aufbewahrung (Tage)", 14),
        ],
      },
      {
        key: "idempotency_guard",
        title: "Idempotency Guard",
        fields: [
          B("enabled", "Aktiv"),
          B("block_duplicate_side_effects", "Duplikate blockieren"),
          I("ttl_hours", "Sperrfrist für identische Tool-Calls (Stunden)", 24),
        ],
      },
      {
        key: "dry_run_shadow",
        title: "Dry-Run Shadow",
        fields: [
          B("enabled", "Globaler Shadow-Mode", false),
          B("intercept_write_tools", "Schreib-Tools abfangen"),
          B("intercept_external_apis", "Externe APIs abfangen"),
        ],
      },
      {
        key: "dead_letter_queue",
        title: "Dead Letter Queue",
        fields: [
          B("enabled", "DLQ aktiv"),
          B("auto_replay_enabled", "Auto-Replay mit Backoff"),
          I("max_replay_retries", "Max. Replay-Versuche", 3),
          I("backoff_base_seconds", "Basis-Backoff (Sek.)", 10),
        ],
      },
    ],
  },
  {
    title: "Bereich 7: Sicherheit, Datenschutz & Enterprise-Governance (Paket 4 — Module 27 bis 31)",
    groups: [
      {
        key: "pii_scrubber",
        title: "PII Scrubber",
        fields: [
          B("enabled", "Aktiv"),
          B("auto_rehydrate_response", "Re-Hydrate"),
          B("scrub_emails", "E-Mails"),
          B("scrub_phones", "Telefon"),
          B("scrub_ibans", "IBANs"),
        ],
      },
      {
        key: "egress_firewall",
        title: "Egress Firewall",
        fields: [
          B("enabled", "Aktiv"),
          B("block_raw_ip_egress", "Raw-IPs sperren"),
          D("allowed_domains", "Erlaubte Ziel-Domains (kommagetrennt)", ""),
        ],
      },
      {
        key: "agent_rbac_jail",
        title: "Agent RBAC Jail",
        fields: [
          B("enabled", "RBAC aktiv"),
          B("enforce_path_jail", "Path-Jail"),
          B("block_dotenv_access", ".env Sperre"),
          B("block_system_dirs", "System-Dirs"),
        ],
      },
      {
        key: "output_policy_linter",
        title: "Output Policy Linter",
        fields: [
          B("enabled", "Linter aktiv"),
          B("strip_ai_slop_phrases", "Anti-AI-Slop"),
          B("block_destructive_commands", "Shell-Blocker"),
          B("auto_clean_output", "Auto-Clean"),
        ],
      },
      {
        key: "execution_receipts",
        title: "Execution Receipts",
        fields: [
          B("enabled", "Quittungen aktiv"),
          B("chain_receipts", "SHA-256 Hash-Verkettung"),
          B("include_cost_breakdown", "USD-Kostenaufschlüsselung"),
        ],
      },
      {
        key: "zero_egress_governance",
        title: "Zero-Egress Governance",
        fields: [
          B("sensitive_local_routing", "Sensibles Lokal-Routing"),
          B("hard_block_on_local_offline", "Hard-Block (Lokal offline)"),
          B("zero_egress_strict", "Strict Zero-Egress (Alle)", false),
          B("block_crm_erp_prefetch_on_cloud", "Cloud-Prefetch-Sperre"),
          T("local_llm_url", "Lokaler On-Premise Endpunkt (`LOCAL_ON_PREM`)", "http://127.0.0.1:11434/v1"),
          T("local_llm_model", "Lokales On-Premise Modell", "llama3.2"),
          T("worker_isolation_network", "Isoliertes Worker-Docker-Netz (`Internal=true`)", "archon-worker-zero-egress_net"),
          D("sensitive_categories", "Geschützte Kategorien für Hard-Block (kommagetrennt)", "finance, contracts, crm, hr, gdpr"),
        ],
      },
    ],
  },
  {
    title: "Bereich 8: Selbst-Optimierung, Evaluation & Schwarm-Intelligenz (Paket 5 — Module 32 bis 36)",
    groups: [
      {
        key: "prompt_optimizer",
        title: "Prompt Optimizer",
        fields: [
          B("enabled", "Aktiv"),
          B("auto_apply_patches", "Auto-Apply", false),
          I("min_failures_to_trigger", "Ab Fehleranzahl", 3),
          I("max_rules_appended", "Max. neue Regeln", 5),
        ],
      },
      {
        key: "eval_regression_suite",
        title: "Eval Regression Suite",
        fields: [
          B("enabled", "Aktiv"),
          B("block_deploy_on_regression", "Block bei Regression"),
          I("min_pass_rate_pct", "Mindest-Bestehensquote für Release (%)", 90),
        ],
      },
      {
        key: "bandit_router",
        title: "Bandit Router",
        fields: [
          B("enabled", "Bandit aktiv"),
          F("exploration_epsilon", "Exploration (ε)", 0.15),
          F("success_weight", "Erfolgs-Gewicht", 0.6),
          F("latency_weight", "Latenz-Gewicht", 0.4),
        ],
      },
      {
        key: "ephemeral_teams",
        title: "Ephemeral Teams",
        fields: [
          B("enabled", "Aktiv"),
          B("auto_dissolve_on_complete", "Auto-Dissolve"),
          I("max_team_size", "Max. Spezialisten pro Ad-hoc Task-Force", 4),
        ],
      },
      {
        key: "resource_backpressure",
        title: "Resource Backpressure",
        fields: [
          B("enabled", "Backpressure-Wächter aktiv"),
          I("max_cpu_pct", "Max. CPU-Last (%)", 85),
          I("max_ram_pct", "Max. RAM-Belegung (%)", 85),
          F("min_free_disk_gb", "Min. freier Disk-Speicher (GB)", 2.0),
        ],
      },
    ],
  },
];

/** Anzeige-Wert aus geladenen Settings (Loader-Semantik: bool !== false bzw. !!). */
export function displayValue(group: Rec, field: FieldDef): string | boolean {
  const raw = group[field.key];
  if (field.type === "bool") {
    return field.boolDefault ? raw !== false : raw === true;
  }
  if (field.type === "domains") {
    return Array.isArray(raw) ? raw.join(", ") : "";
  }
  if (raw === undefined || raw === null || raw === "") return String(field.def);
  return String(raw);
}

/** Save-Payload exakt wie saveAutonomyModulesSettings (Parse-Defaults + Fix-Konstanten). */
export function buildPayload(settings: Rec, form: Rec): Rec {
  const payload: Rec = {};
  for (const area of AREAS) {
    for (const group of area.groups) {
      const loaded = asRec(settings[group.key]);
      const current = asRec(form[group.key]);
      const out: Rec = { ...loaded };
      for (const field of group.fields) {
        const cur = current[field.key];
        if (field.type === "bool") {
          out[field.key] = cur === true;
        } else if (field.type === "int") {
          out[field.key] = parseInt(String(cur ?? ""), 10) || (field.def as number);
        } else if (field.type === "float") {
          const n = parseFloat(String(cur ?? ""));
          out[field.key] = Number.isFinite(n) && String(cur ?? "") !== "" ? n : (field.def as number);
        } else if (field.type === "domains") {
          const list = String(cur ?? "")
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean);
          out[field.key] = group.key === "zero_egress_governance" ? list.map((x) => x.toLowerCase()) : list;
        } else {
          out[field.key] = String(cur ?? "").trim() || (field.def as string);
        }
      }
      // Fix-Konstanten wie im Classic-Saver
      if (group.key === "dry_run_shadow") out.log_simulated_diffs = true;
      if (group.key === "egress_firewall") out.default_policy = "allowlist_only";
      if (group.key === "execution_receipts") out.hash_algorithm = "sha256";
      if (group.key === "zero_egress_governance") out.sha256_dispatch_audit_enforced = true;
      if (group.key === "resource_backpressure") out.throttle_action = "pause_low_priority";
      if (group.key === "ephemeral_sandbox") {
        const ze = asRec(form.zero_egress_governance);
        out.worker_network_name = String(ze.worker_isolation_network ?? "").trim() || "archon-worker-zero-egress_net";
      }
      if (group.key === "hybrid_search") {
        const bm25 = typeof out.bm25_weight === "number" ? out.bm25_weight : 0.5;
        out.vector_weight = parseFloat((1.0 - bm25).toFixed(2));
      }
      payload[group.key] = out;
    }
  }
  return payload;
}

/** Klartext je Modul: Name, was es tut, Hauptschalter. */
export const MODULES: Record<string, [name: string, hint: string, toggle: string]> = {
  concurrency: ["Hänger lösen", "Startet festgefahrene Aufgaben neu", "auto_deadlock_recovery"],
  circuit_breaker: ["Endlosschleifen stoppen", "Bricht gleiche Schritte hintereinander ab", "loop_detection_enabled"],
  task_self_healer: ["Fehler selbst reparieren", "Mehrere Versuche, mit Rücknahme im Code", "enabled"],
  ephemeral_sandbox: ["Code abgeschottet ausführen", "In einem eigenen Behälter ohne Zugriff auf den Rest", "enabled"],
  time_travel_snapshots: ["Schritte aufzeichnen", "Mit Sicherung vor jeder Änderung", "tracing_enabled"],
  consensus_gate: ["Wichtiges von drei prüfen lassen", "Ab der eingestellten Priorität entscheidet ein Gremium mit", "enabled"],
  war_room: ["Vorher durchspielen", "Sucht, was schiefgehen kann", "enabled"],
  sla_contracts: ["Übergaben prüfen", "Unvollständiges geht zurück", "enabled"],
  inbox_watcher: ["Eingang beobachten", "Mit Tagesstart am Morgen", "enabled"],
  fleet_and_hygiene: ["Dienste pflegen", "Neustart bei Ausfall, Schlüssel schwärzen, Sicherungen", "auto_container_restart"],
  semantic_cache: ["Antworten merken", "Ähnliche Fragen kosten nichts doppelt", "enabled"],
  map_reduce: ["Große Aufgaben aufteilen", "Teile laufen gleichzeitig", "enabled"],
  speculative_hedger: ["Langsame Antworten absichern", "Fragt nach kurzer Zeit ein zweites Modell", "enabled"],
  context_compactor: ["Lange Gespräche kürzen", "Fasst Älteres zusammen", "enabled"],
  write_batcher: ["Schreibzugriffe bündeln", "Schont die Datenbank", "enabled"],
  hybrid_search: ["Wörter und Sinn zusammen suchen", "Findet mehr als eine Suche allein", "enabled"],
  knowledge_graph: ["Wissensnetz aufbauen", "Merkt sich, was zusammengehört", "enabled"],
  corrective_rag: ["Schlechte Treffer nachsuchen", "Formuliert die Suche neu", "enabled"],
  core_memory_tier: ["Wichtiges immer dabei", "Feste Merksätze in jeder Anweisung", "enabled"],
  citation_pinning: ["Quellen nennen", "Jede Aussage mit Beleg", "enabled"],
  structured_outputs: ["Antworten in fester Form", "Repariert fehlerhafte Formate", "enabled"],
  durable_checkpointing: ["Nach Abbruch weitermachen", "Speichert Zwischenstände", "enabled"],
  idempotency_guard: ["Nichts doppelt ausführen", "Sperrt gleiche Aktionen für eine Weile", "enabled"],
  dry_run_shadow: ["Probelauf für alles", "Aktionen werden nur vorgespielt, nichts geschieht wirklich", "enabled"],
  dead_letter_queue: ["Gescheitertes aufheben", "Versucht es später erneut", "enabled"],
  pii_scrubber: ["Persönliches schwärzen", "Bevor etwas an ein Modell geht", "enabled"],
  egress_firewall: ["Netz begrenzen", "Nur erlaubte Adressen", "enabled"],
  agent_rbac_jail: ["Agenten einsperren", "Kein Zugriff auf Schlüssel und System", "enabled"],
  output_policy_linter: ["Antworten prüfen", "Hält gefährliche Befehle zurück", "enabled"],
  execution_receipts: ["Quittungen führen", "Fälschungssicher verkettet", "enabled"],
  zero_egress_governance: ["Heikles bleibt im Haus", "Vertrauliches nur an das lokale Modell", "sensitive_local_routing"],
  prompt_optimizer: ["Anweisungen verbessern", "Lernt aus Fehlern", "enabled"],
  eval_regression_suite: ["Vor Änderungen testen", "Hält Verschlechterungen auf", "enabled"],
  bandit_router: ["Passendes Modell wählen", "Lernt, welches sich bewährt", "enabled"],
  ephemeral_teams: ["Teams auf Zeit", "Bildet für eine Aufgabe ein Team", "enabled"],
  resource_backpressure: ["Rechner schonen", "Bremst bei hoher Last", "enabled"],
};

/** Die sieben Bereiche in einfachen Worten, in der Reihenfolge von AREAS. */
export const AREA_INFO: ReadonlyArray<{ title: string; hint: string }> = [
  { title: "Stabil laufen", hint: "Hänger erkennen, reparieren, Sicherungen" },
  { title: "Teamarbeit", hint: "Prüfer, Streitfälle, Tagesstart" },
  { title: "Tempo und Kosten", hint: "Zwischenspeicher, parallele Arbeit" },
  { title: "Gedächtnis", hint: "Suche, Wissensnetz, Quellen, Aufräumen nachts" },
  { title: "Zuverlässigkeit", hint: "Wiederaufnahme, keine doppelten Aktionen" },
  { title: "Datenschutz", hint: "Persönliches schwärzen, Netz begrenzen" },
  { title: "Dazulernen", hint: "Bessere Anweisungen, Modellwahl" },
];

export type PresetId = "careful" | "balanced" | "free";

/**
 * Drei Stufen. Sie ändern nur, wie oft nachgefragt und doppelt geprüft wird,
 * nie Datenschutz oder Abschottung. „Ausgewogen“ entspricht den Standardwerten.
 */
export const PRESETS: Record<PresetId, { title: string; hint: string; summary: string; values: Record<string, Record<string, string | boolean>> }> = {
  careful: {
    title: "Vorsichtig",
    hint: "fragt öfter, prüft doppelt",
    summary: "Gremium schon ab Priorität 2, Durchspielen vor wichtigen Aufgaben, Unvollständiges geht zurück, höchstens 2 Reparaturversuche.",
    values: preset("2", true, true, "2", "3"),
  },
  balanced: {
    title: "Ausgewogen",
    hint: "empfohlen",
    summary: "Gremium ab Priorität 3, Unvollständiges geht zurück, höchstens 3 Reparaturversuche.",
    values: preset("3", false, true, "3", "5"),
  },
  free: {
    title: "Selbstständig",
    hint: "fragt nur bei Wichtigem",
    summary: "Gremium ab Priorität 3, Unvollständiges wird durchgelassen, bis zu 5 Reparaturversuche.",
    values: preset("3", false, false, "5", "7"),
  },
};

function preset(priority: string, preMortem: boolean, reject: boolean, attempts: string, identical: string) {
  return {
    consensus_gate: { enabled: true, min_priority: priority },
    war_room: { auto_pre_mortem: preMortem },
    sla_contracts: { auto_reject_incomplete: reject },
    task_self_healer: { max_attempts: attempts },
    circuit_breaker: { max_identical_turns: identical },
    prompt_optimizer: { auto_apply_patches: false },
  };
}
