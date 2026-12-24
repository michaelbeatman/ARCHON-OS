/* Autonomie-Module + Gedächtnis-Konsolidierung nativ (P5c, 14.12.2026).
 *
 * Ersetzt die Classic-Funktionen loadAutonomyModulesSettings /
 * saveAutonomyModulesSettings (system_settings.js) inkl. der
 * enrichAutonomyCardsAndThresholds-Ebene (Erklärtexte entfallen).
 *
 * Verträge:
 *   GET|POST /api/settings/autonomy-modules   → {settings:{<gruppe>:{...}}} / {status}
 *   GET|POST /api/settings/memory-consolidation → {config:{...}}
 *   POST     /api/system/consolidate-memory {force:true} → {summary}
 *
 * Die Felddefinitionen unten spiegeln Loader- und Saver-Semantik des
 * Classic (Typen, Defaults, bool-Default-an vs. -aus, Fix-Konstanten wie
 * log_simulated_diffs/default_policy/hash_algorithm/throttle_action).
 */

import { useEffect, useState } from "react";
import { Button } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Banner, Busy, CheckRow, Field, LoadingBlock, Panel } from "../settings/SettingsKit";

type Rec = Record<string, unknown>;

const asRec = (v: unknown): Rec => (v !== null && typeof v === "object" ? (v as Rec) : {});

type FieldType = "bool" | "int" | "float" | "text" | "domains";
interface FieldDef {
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

const AREAS: AreaDef[] = [
  {
    title: "Bereich 2: Kernel-, Resilienz-, Sandbox- & Debugger-Steuerung (Paket A — Module 2 bis 6)",
    groups: [
      {
        key: "concurrency",
        title: "Concurrency & Deadlock-Supervisor",
        fields: [
          B("auto_deadlock_recovery", "Auto-Recovery"),
          I("max_concurrent_agents", "Max Worker", 4),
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
          I("max_identical_turns", "Max Identisch", 3),
          F("jaccard_similarity_threshold", "Jaccard-Limit", 0.9),
          I("max_steps_per_task", "Max Schritte", 15),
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

const inputCls =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 font-mono font-sans! text-xs text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-sky-500";

/** Anzeige-Wert aus geladenen Settings (Loader-Semantik: bool !== false bzw. !!). */
function displayValue(group: Rec, field: FieldDef): string | boolean {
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
function buildPayload(settings: Rec, form: Rec): Rec {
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

export function AutonomyModulesPanel() {
  const { t } = useI18n();
  const [settings, setSettings] = useState<Rec>({});
  const [form, setForm] = useState<Rec>({});
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const data = await apiFetch<Rec>("/api/settings/autonomy-modules");
        if (!alive) return;
        const s = asRec(data.settings);
        setSettings(s);
        // Formular mit Anzeige-Werten vorbefüllen (Loader-Semantik)
        const initial: Rec = {};
        for (const area of AREAS) {
          for (const group of area.groups) {
            const g = asRec(s[group.key]);
            const vals: Rec = {};
            for (const field of group.fields) vals[field.key] = displayValue(g, field);
            initial[group.key] = vals;
          }
        }
        setForm(initial);
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (alive) setIsLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const setField = (groupKey: string, fieldKey: string, value: string | boolean) => {
    setForm((prev) => ({
      ...prev,
      [groupKey]: { ...(asRec(prev[groupKey]) as Rec), [fieldKey]: value },
    }));
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const payload = buildPayload(settings, form);
      const data = await apiFetch<Rec>("/api/settings/autonomy-modules", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (data.status !== "success") throw new Error(t("view.approvals.autonomy_save_unconfirmed", "Speichern nicht bestätigt"));
      setSettings(payload);
      setNotice(t("view.approvals.autonomy_saved", "Alle 36 Autonomie-, Resilienz- & Enterprise-Module gespeichert!"));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return <LoadingBlock t={t} />;

  return (
    <div className="space-y-3">
      <Panel
        title={t("view.approvals.autonomy_title", "Autonomie-, Resilienz- & Enterprise-Module (36 Subsysteme)")}
        description={t("view.approvals.autonomy_desc", "Alle Modul-Schwellenwerte werden gebündelt gespeichert (Classic-Saver-Semantik inkl. Fix-Konstanten).")}
        actions={
          <Button size="sm" variant="primary" onClick={() => void save()} disabled={saving}>
            <Busy pending={saving}>{t("view.approvals.autonomy_save", "Alle Module speichern")}</Busy>
          </Button>
        }
      >
        {error && <Banner tone="danger" title={error} onDismiss={() => setError(null)} />}
        {notice && <Banner tone="success" title={notice} onDismiss={() => setNotice(null)} />}
        <div className="space-y-5">
          {AREAS.map((area) => (
            <section key={area.title} className="space-y-2.5">
              <h3 className="font-mono font-sans! text-xs font-bold tracking-wider text-[var(--text-muted)] uppercase">{area.title}</h3>
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {area.groups.map((group) => {
                  const current = asRec(form[group.key]);
                  return (
                    <div key={group.key} className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 p-3">
                      <h4 className="text-xs font-bold">{group.title}</h4>
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        {group.fields.map((field) => {
                          const val = current[field.key];
                          if (field.type === "bool") {
                            return (
                              <CheckRow
                                key={field.key}
                                id={`aut-${group.key}-${field.key}`}
                                checked={val === true}
                                onChange={(next) => setField(group.key, field.key, next)}
                                label={field.label}
                                disabled={saving}
                              />
                            );
                          }
                          return (
                            <Field key={field.key} label={field.label} htmlFor={`aut-${group.key}-${field.key}`}>
                              <input
                                id={`aut-${group.key}-${field.key}`}
                                type={field.type === "int" || field.type === "float" ? "number" : "text"}
                                step={field.type === "float" ? "0.01" : undefined}
                                className={inputCls}
                                value={String(val ?? "")}
                                disabled={saving}
                                onChange={(e) => setField(group.key, field.key, e.target.value)}
                              />
                            </Field>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </Panel>
    </div>
  );
}

export function MemoryConsolidationPanel() {
  const { t } = useI18n();
  const [enabled, setEnabled] = useState(false);
  const [time, setTime] = useState("03:00");
  const [retention, setRetention] = useState("14");
  const [similarity, setSimilarity] = useState("0.92");
  const [pruneLogs, setPruneLogs] = useState(true);
  const [lastRun, setLastRun] = useState<{ date: string; count: number } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [triggerBusy, setTriggerBusy] = useState(false);

  const load = async () => {
    try {
      const data = await apiFetch<Rec>("/api/settings/memory-consolidation");
      const cfg = asRec(data.config);
      setEnabled(cfg.enabled === true);
      if (typeof cfg.schedule_time === "string" && cfg.schedule_time) setTime(cfg.schedule_time);
      if (cfg.retention_days !== undefined && cfg.retention_days !== null) setRetention(String(cfg.retention_days));
      if (cfg.archive_threshold_similarity !== undefined && cfg.archive_threshold_similarity !== null) {
        setSimilarity(String(cfg.archive_threshold_similarity));
      }
      setPruneLogs(cfg.auto_prune_temporary_logs !== false);
      if (typeof cfg.last_run === "string" && cfg.last_run) {
        setLastRun({ date: cfg.last_run, count: Number(cfg.last_pruned_records_count || 0) });
      }
    } catch {
      /* Karte bleibt im Leerzustand — Speichern meldet Fehler ehrlich */
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // nur beim Mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const r = await fetch("/api/settings/memory-consolidation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled,
          schedule_time: time || "03:00",
          retention_days: parseInt(retention, 10) || 14,
          archive_threshold_similarity: parseFloat(similarity) || 0.92,
          auto_prune_temporary_logs: pruneLogs,
        }),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setNotice(t("view.approvals.memory_saved", "Konsolidierungs-Einstellungen gespeichert."));
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const trigger = async () => {
    setTriggerBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/system/consolidate-memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true }),
      });
      const d = (await r.json().catch(() => ({}))) as Rec;
      if (!r.ok) throw new Error(typeof d.detail === "string" ? d.detail : `HTTP ${r.status}`);
      setNotice(typeof d.summary === "string" && d.summary ? d.summary : t("view.approvals.memory_consolidated", "Gedächtnis-Konsolidierung erfolgreich!"));
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setTriggerBusy(false);
    }
  };

  if (isLoading) return <LoadingBlock t={t} />;

  return (
    <Panel
      title={t("view.approvals.memory_title", "Nächtliche Gedächtnis-Konsolidierung (Sleep-Cycle)")}
      description={t("view.approvals.memory_desc", "Dedupliziert ähnliche Erinnerungen per Cosine-Schwelle und bereinigt abgelaufene Roh-Logs.")}
      actions={
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="secondary" onClick={() => void trigger()} disabled={triggerBusy}>
            <Busy pending={triggerBusy}>{t("view.approvals.memory_trigger", "Jetzt manuell konsolidieren")}</Busy>
          </Button>
          <Button size="sm" variant="primary" onClick={() => void save()} disabled={saving}>
            <Busy pending={saving}>{t("view.approvals.memory_save", "Speichern")}</Busy>
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        {error && <Banner tone="danger" title={error} onDismiss={() => setError(null)} />}
        {notice && <Banner tone="success" title={notice} onDismiss={() => setNotice(null)} />}
        <div className="flex flex-wrap items-center gap-3">
          <CheckRow id="cfg-memory-consolidation-enabled" checked={enabled} onChange={setEnabled} label={t("view.approvals.memory_enabled", "Konsolidierung aktiviert")} disabled={saving} />
          {lastRun && (
            <span className="rounded-full border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2 py-0.5 font-mono font-sans! text-xs font-bold text-[var(--ds-success)]">
              {t("view.approvals.memory_last_run", "Letzter Lauf: {date} ({count} bereinigt)", { date: lastRun.date, count: lastRun.count })}
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label={t("view.approvals.memory_time", "Ausführungszeit")} htmlFor="cfg-memory-consolidation-time">
            <input id="cfg-memory-consolidation-time" type="text" placeholder="03:00" className={inputCls} value={time} disabled={saving} onChange={(e) => setTime(e.target.value)} />
          </Field>
          <Field label={t("view.approvals.memory_retention", "Aufbewahrungs-Frist (Tage)")} htmlFor="cfg-memory-consolidation-retention">
            <input id="cfg-memory-consolidation-retention" type="number" min="1" className={inputCls} value={retention} disabled={saving} onChange={(e) => setRetention(e.target.value)} />
          </Field>
          <Field label={t("view.approvals.memory_similarity", "Pruning-Schwelle (Cosine-Similarity)")} htmlFor="cfg-memory-consolidation-similarity">
            <input id="cfg-memory-consolidation-similarity" type="number" step="0.01" min="0" max="1" className={inputCls} value={similarity} disabled={saving} onChange={(e) => setSimilarity(e.target.value)} />
          </Field>
        </div>
        <CheckRow
          id="cfg-memory-consolidation-prune-logs"
          checked={pruneLogs}
          onChange={setPruneLogs}
          label={t("view.approvals.memory_prune_logs", "Unkritische Heartbeat-Logs & alte Traces sofort freigeben")}
          disabled={saving}
        />
      </div>
    </Panel>
  );
}
