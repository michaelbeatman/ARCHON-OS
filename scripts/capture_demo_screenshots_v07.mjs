/**
 * Archon OS v0.7.0 — Demo-Screenshot-Generator (Zero-Mutation)
 *
 * Erfasst Haupt- und Unteransichten der React-19-UI unter http://127.0.0.1:8501/app/*
 * mit konsistenten deutschen Demo-Daten („Mittelstand Muster GmbH“) via Playwright Route-Interception.
 * - Kein gelber „Anmeldung erforderlich“-Banner (authentifizierte Demo-Admin-Session im Browser-RAM).
 * - Keine HTTP-401- oder HTTP-0-Fehler.
 * - Live-Daten in data/ werden zu 0 % berührt.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT_DIR = path.join(ROOT, "docs", "system", "screenshots_v07");
const BASE_URL = process.env.ARCHON_BASE_URL || "http://127.0.0.1:8501";

fs.mkdirSync(OUT_DIR, { recursive: true });

/* -------------------------------------------------------------------------- */
/* Lokale Kataloge (echte 72 Profile & Avatare für Organigramm & Kader)       */
/* -------------------------------------------------------------------------- */

function loadJsonSafe(relPath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, relPath), "utf-8"));
  } catch {
    return fallback;
  }
}

const RAW_PROFILES = loadJsonSafe("agent_profiles.json", []);
const PROFILES_LIST = Array.isArray(RAW_PROFILES)
  ? RAW_PROFILES
  : Object.values(RAW_PROFILES || {});

function buildDemoOrgChart() {
  const teamMap = new Map();
  let chairman = null;
  let orchestrator = null;
  for (const p of PROFILES_LIST) {
    const id = p.id || p.agent_id || "";
    if (!id) continue;
    const cat = p.category || "7. Tech, Software & Data";
    const entry = {
      id,
      name: p.name || p.role_name || id,
      person_name: p.person_name || p.name || id,
      role: p.role_name || p.name || id,
      category: cat,
      avatar: p.avatar_url || null,
      status: "active",
      active_tasks: id === "default" ? 2 : id.includes("chief") ? 3 : 0,
      model: p.model || "ollama/qwen2.5:32b",
      provider: "ollama",
      token_utilization_pct: 18,
    };
    if (!chairman && (id.includes("ceo") || id.includes("executive_decision"))) chairman = entry;
    if (!orchestrator && id === "default") orchestrator = entry;
    if (!teamMap.has(cat)) teamMap.set(cat, []);
    teamMap.get(cat).push(entry);
  }
  const allEntries = Array.from(teamMap.values()).flat();
  if (!chairman) chairman = allEntries[0] || { id: "ceo", name: "CEO", role: "CEO", status: "active" };
  if (!orchestrator) orchestrator = allEntries[1] || chairman;
  const teams = Array.from(teamMap.entries()).slice(0, 6).map(([cat, members], i) => ({
    id: `team_${i + 1}`,
    name: cat,
    lead: members[0] || chairman,
    member_count: members.length,
    members,
  }));
  return {
    status: "ok",
    total_agents: PROFILES_LIST.length || 72,
    tier1_executive: {
      title: "Tier 1: Executive Board & Architektur-Apex",
      chairman,
      orchestrator,
    },
    teams,
  };
}

const DEMO_ORG_CHART = buildDemoOrgChart();

const DEMO_ORG_HIERARCHY = {
  nodes: [
    { id: "executive_decision_architect", x: 180, y: 40, tier: 1, team_id: "exec", name: "Jonson", person_name: "Jonson", role: "CEO — Chief Executive Officer", category: "1. Strategie, Führung", active_tasks: 2, status: "active" },
    { id: "default", x: 420, y: 40, tier: 1, team_id: "exec", name: "Default", person_name: "Default", role: "Hermes Orchestrator (Root)", category: "1. Strategie, Führung", active_tasks: 3, status: "active" },
    { id: "telegram_bot", x: 660, y: 40, tier: 1, team_id: "exec", name: "TELEGRAM BOT", person_name: "TELEGRAM BOT", role: "Executive Mobile & Telegram", category: "1. Strategie, Führung", active_tasks: 1, status: "active" },
    { id: "chief_distributed_systems", x: 60, y: 260, tier: 2, team_id: "tech", name: "Dr. Robert Neumann", person_name: "Dr. Robert Neumann", role: "Chief Distributed Systems", category: "7. Tech, Software & Data", active_tasks: 3, status: "active" },
    { id: "commercial_jurist_contracts", x: 270, y: 260, tier: 2, team_id: "legal", name: "Dr. Maximilian von Walden", person_name: "Dr. Maximilian von Walden", role: "Commercial Contracts & Legal", category: "3. Legal, Tax & Compliance", active_tasks: 2, status: "active" },
    { id: "gtm_marketing_lead", x: 480, y: 260, tier: 2, team_id: "sales", name: "Katharina Völker", person_name: "Katharina Völker", role: "Go-to-Market & Product", category: "6. Sales, CRM & Growth", active_tasks: 2, status: "active" },
    { id: "finance_lead", x: 690, y: 260, tier: 2, team_id: "finance", name: "VP Finance", person_name: "VP Finance", role: "Accounting, Treasury & FinOps", category: "3. Legal, Tax & Compliance", active_tasks: 1, status: "active" },
    { id: "competitive_intelligence", x: 900, y: 260, tier: 2, team_id: "research", name: "Rüdiger Cheng", person_name: "Rüdiger Cheng", role: "Competitive Intelligence", category: "6. Sales, CRM & Growth", active_tasks: 1, status: "active" },
    { id: "senior_fullstack_engineer", x: 60, y: 480, tier: 3, team_id: "tech", name: "Niklas Dorn", person_name: "Niklas Dorn", role: "Staff Fullstack Engineer", category: "7. Tech, Software & Data", active_tasks: 2, status: "active" },
    { id: "red_team_challenger", x: 270, y: 480, tier: 3, team_id: "legal", name: "Marcus Vance", person_name: "Marcus Vance", role: "Red Team & Adversarial Audit", category: "1. Strategie, Führung", active_tasks: 1, status: "active" },
  ],
  links: [
    { from: "executive_decision_architect", to: "chief_distributed_systems" },
    { from: "executive_decision_architect", to: "commercial_jurist_contracts" },
    { from: "executive_decision_architect", to: "gtm_marketing_lead" },
    { from: "executive_decision_architect", to: "finance_lead" },
    { from: "executive_decision_architect", to: "competitive_intelligence" },
    { from: "chief_distributed_systems", to: "senior_fullstack_engineer" },
    { from: "commercial_jurist_contracts", to: "red_team_challenger" },
  ],
  canvas_width: 1180,
  canvas_height: 700,
  updated_at: "2026-12-08T09:30:00Z",
};

/* -------------------------------------------------------------------------- */
/* Konsistente deutsche Demo-Daten: „Mittelstand Muster GmbH“                 */
/* -------------------------------------------------------------------------- */

const DEMO_PROJECTS_ALL = [
  {
    id: "20261208-benelux-expansion",
    task_number: "20261208091500",
    seq_number: 104,
    name: "Benelux Markteintritt & Fördermittel-Audit",
    title: "Benelux Markteintritt & Fördermittel-Audit",
    description: "Go-to-Market-Analyse für Benelux inkl. EU-Förderquote (35 %), lokaler Vertriebspartner und Amortisationsrechnung (14 Monate).",
    status: "in_progress",
    progress: 78,
    archived: false,
    lead_agent: "executive_decision_architect",
    lead_agent_display: "Jonson (CEO)",
    assignees: ["executive_decision_architect", "finance_lead", "commercial_jurist_contracts"],
    assignee_objects: [
      { id: "executive_decision_architect", person_name: "Jonson" },
      { id: "finance_lead", person_name: "VP Finance" },
    ],
    created_at: "2026-12-01T08:15:00Z",
    updated_at: "2026-12-08T09:15:00Z",
    tasks_total: 12,
    tasks_completed: 9,
    files_summary: { zwischenberichte: 4, medien: 2, endprodukte: 2 },
    primary_document: "01_PROJEKTE/20261208-benelux/03_Endprodukte/Executive_Summary_Benelux_2026.md",
    has_html_report: true,
  },
  {
    id: "20261206-eu-ai-act-readiness",
    task_number: "20261206174000",
    seq_number: 103,
    name: "EU AI Act & ISO 27001 Konformitätsprüfung",
    title: "EU AI Act & ISO 27001 Konformitätsprüfung",
    description: "Vollständige Risikoklassifizierung aller 72 Agenten, GoBD-Hash-Chain-Verifikation und Zero-Egress-Nachweis abgeschlossen.",
    status: "completed",
    progress: 100,
    archived: false,
    lead_agent: "chief_distributed_systems",
    lead_agent_display: "Dr. Robert Neumann",
    assignees: ["chief_distributed_systems", "ciso_security_architect"],
    assignee_objects: [{ id: "chief_distributed_systems", person_name: "Dr. Robert Neumann" }],
    created_at: "2026-11-24T10:00:00Z",
    updated_at: "2026-12-06T17:40:00Z",
    tasks_total: 8,
    tasks_completed: 8,
    files_summary: { zwischenberichte: 3, medien: 1, endprodukte: 3 },
    primary_document: "01_PROJEKTE/20261206-eu-ai-act/03_Endprodukte/EU_AI_Act_Audit_Bericht_2026.md",
    has_html_report: true,
  },
  {
    id: "20261205-erp-angebotspipeline",
    task_number: "20261205162000",
    seq_number: 102,
    name: "Q4 Großkunden-Ausschreibung Präzisionsfertigung",
    title: "Q4 Großkunden-Ausschreibung Präzisionsfertigung",
    description: "Kalkulation von 3 Rahmenvertrags-Varianten (480.000 EUR Volumen) mit automatischer Margenprüfung und SLA-Absicherung.",
    status: "in_progress",
    progress: 62,
    archived: false,
    lead_agent: "gtm_marketing_lead",
    lead_agent_display: "Katharina Völker",
    assignees: ["gtm_marketing_lead", "commercial_jurist_contracts"],
    assignee_objects: [{ id: "gtm_marketing_lead", person_name: "Katharina Völker" }],
    created_at: "2026-11-29T09:10:00Z",
    updated_at: "2026-12-07T16:20:00Z",
    tasks_total: 6,
    tasks_completed: 4,
    files_summary: { zwischenberichte: 2, medien: 1, endprodukte: 1 },
    primary_document: "01_PROJEKTE/20261205-cnc/03_Endprodukte/Leistungsverzeichnis_CNC_Serie_2027.md",
    has_html_report: false,
  },
  {
    id: "20261203-zero-egress-ollama",
    task_number: "20261203180500",
    seq_number: 101,
    name: "On-Premise LLM-Cluster (Zero-Egress Rollout)",
    title: "On-Premise LLM-Cluster (Zero-Egress Rollout)",
    description: "Fail-Closed Privacy-Routing auf 2× RTX 5090 aktiviert. 88,4 % aller Standard-Prompts laufen mit 0,00 EUR API-Kosten lokal.",
    status: "completed",
    progress: 100,
    archived: false,
    lead_agent: "chief_distributed_systems",
    lead_agent_display: "Dr. Robert Neumann",
    assignees: ["chief_distributed_systems"],
    assignee_objects: [{ id: "chief_distributed_systems", person_name: "Dr. Robert Neumann" }],
    created_at: "2026-11-18T11:30:00Z",
    updated_at: "2026-12-03T18:05:00Z",
    tasks_total: 9,
    tasks_completed: 9,
    files_summary: { zwischenberichte: 2, medien: 2, endprodukte: 2 },
    primary_document: "01_PROJEKTE/20261203-ollama/03_Endprodukte/Benchmark_Qwen25_Llama33_Local.md",
    has_html_report: true,
  },
];

const DEMO_PROJECTS_OVERVIEW = {
  status: "ok",
  total: DEMO_PROJECTS_ALL.length,
  all: DEMO_PROJECTS_ALL,
  in_progress: DEMO_PROJECTS_ALL.filter((p) => p.status === "in_progress"),
  completed: DEMO_PROJECTS_ALL.filter((p) => p.status === "completed"),
  planned: [],
  archived: [],
};

const DEMO_KANBAN = [
  { id: "task-demo-101", title: "Benelux-Vertriebsbudget Q1 freigeben", description: "CFO-Prüfung der 185.000 EUR Anlaufkosten inkl. Cashflow-Sensitivität.", status: "review", priority: "high", assigned_to: "finance_lead", agent_name: "VP Finance", created_at: "2026-12-06T09:00:00Z", tags: ["Finanzen", "Benelux", "HITL"] },
  { id: "task-demo-102", title: "Vertragsentwurf Rahmenliefervertrag NordWerk AG", description: "Haftungsobergrenze & SLA-Pönalen juristisch prüfen.", status: "in_progress", priority: "high", assigned_to: "commercial_jurist_contracts", agent_name: "Dr. Maximilian von Walden", created_at: "2026-12-07T08:30:00Z", tags: ["Recht", "Vertrag"] },
  { id: "task-demo-103", title: "Wettbewerbs-Dossier: 5 DACH-Automatisierer", description: "Preisstrukturen, Lieferzeiten und Patentanmeldungen 2026 aggregieren.", status: "in_progress", priority: "medium", assigned_to: "competitive_intelligence", agent_name: "Rüdiger Cheng", created_at: "2026-12-07T11:15:00Z", tags: ["Research", "Strategie"] },
  { id: "task-demo-104", title: "FIDO2 Hardware-Key Policy (M66) aktivieren", description: "YubiKey-Pflicht für destructive Tool-Calls im Produktionsbetrieb.", status: "done", priority: "high", assigned_to: "chief_distributed_systems", agent_name: "Dr. Robert Neumann", created_at: "2026-12-04T14:00:00Z", tags: ["Security", "M66"] },
  { id: "task-demo-105", title: "Q4 Kunden-Newsletter & Release-Notes erstellen", description: "Anti-AI-Slop-Prüfung und mehrsprachige Kurzfassung (DE/EN).", status: "todo", priority: "low", assigned_to: "gtm_marketing_lead", agent_name: "Katharina Völker", created_at: "2026-12-08T07:45:00Z", tags: ["Marketing"] },
  { id: "task-demo-106", title: "Monatlicher Token-Guard & Modell-Effizienz-Audit", description: "Auswertung lokaler vs. Cloud-Quoten über alle 72 Profile.", status: "done", priority: "medium", assigned_to: "chief_distributed_systems", agent_name: "Dr. Robert Neumann", created_at: "2026-12-02T10:00:00Z", tags: ["FinOps", "Token Guard"] },
];

const DEMO_GUARDIAN_STATS = {
  status: "ok",
  timeframe: "30d",
  grand_total_tokens: 18420650,
  grand_cache_read_tokens: 6372000,
  grand_total_cost: 14.82,
  grand_total_calls: 2216,
  window_note: "Letzte 30 Tage · 88,4 % lokal (Zero-Egress)",
  max_last_seen: Math.floor(Date.now() / 1000) - 42,
  last_activity_str: "vor 42 Sek.",
  idle_seconds: 42,
  idle_str: "42s",
  checked_at: "2026-12-08 09:30:00",
  profiles: [
    { profile: "Dr. Robert Neumann (Tech)", profile_id: "chief_distributed_systems", name: "Dr. Robert Neumann", total_tokens: 4210500, cache_read_tokens: 1620000, cost: 3.92, estimated_cost: 3.92, calls: 318, call_count: 318, last_seen_str: "vor 42 Sek." },
    { profile: "Jonson (CEO)", profile_id: "executive_decision_architect", name: "Jonson (CEO)", total_tokens: 3180200, cache_read_tokens: 1140000, cost: 3.40, estimated_cost: 3.40, calls: 214, call_count: 214, last_seen_str: "vor 3 Min." },
    { profile: "Rüdiger Cheng (Research)", profile_id: "competitive_intelligence", name: "Rüdiger Cheng", total_tokens: 2890100, cache_read_tokens: 980000, cost: 2.15, estimated_cost: 2.15, calls: 265, call_count: 265, last_seen_str: "vor 8 Min." },
    { profile: "Dr. Maximilian von Walden", profile_id: "commercial_jurist_contracts", name: "Dr. Maximilian von Walden", total_tokens: 2140000, cache_read_tokens: 810000, cost: 1.98, estimated_cost: 1.98, calls: 152, call_count: 152, last_seen_str: "vor 14 Min." },
    { profile: "VP Finance & Treasury", profile_id: "finance_lead", name: "VP Finance & Treasury", total_tokens: 1760400, cache_read_tokens: 640000, cost: 1.44, estimated_cost: 1.44, calls: 138, call_count: 138, last_seen_str: "vor 21 Min." },
  ],
  models: [
    { model: "ollama/qwen2.5:32b (Lokal)", total_tokens: 11840000, cost: 0.00, calls: 1420 },
    { model: "ollama/llama3.3:70b (Lokal)", total_tokens: 4450000, cost: 0.00, calls: 412 },
    { model: "anthropic/claude-sonnet-4", total_tokens: 1290650, cost: 9.85, calls: 148 },
    { model: "google/gemini-2.5-flash", total_tokens: 840000, cost: 4.97, calls: 236 },
  ],
  sessions: [
    { session_id: "sess-benelux-01", profile_id: "executive_decision_architect", total_tokens: 1420500, cost: 1.85, calls: 64, last_seen_str: "vor 3 Min." },
    { session_id: "sess-audit-iso27001", profile_id: "chief_distributed_systems", total_tokens: 1180000, cost: 1.12, calls: 51, last_seen_str: "vor 42 Sek." },
  ],
  trend: [
    { label: "02.12", tokens: 1920000, cost: 1.42 },
    { label: "03.12", tokens: 2340000, cost: 1.88 },
    { label: "04.12", tokens: 2110000, cost: 1.65 },
    { label: "05.12", tokens: 2890000, cost: 2.34 },
    { label: "06.12", tokens: 1640000, cost: 1.19 },
    { label: "07.12", tokens: 3120000, cost: 2.71 },
    { label: "08.12", tokens: 1480000, cost: 0.64 },
  ],
};

const DEMO_GUARDIAN_CONFIG = {
  status: "ok",
  budget: {
    daily_limit_usd: 5.0,
    monthly_limit_usd: 120.0,
  },
  limits: {
    max_context_tokens: 128000,
    max_output_tokens: 8192,
    max_loop_iterations: 8,
    max_requests_per_minute: 60,
    auto_compact_threshold_pct: 80,
    enable_loop_guard: true,
    enable_prompt_cache: true,
  },
  plugins: [
    { id: "loop_detector", name: "Schleifen- & Endlos-Wächter", description: "Bricht wiederholte Tool-Call-Zyklen automatisch ab.", enabled: true, category: "Schutz" },
    { id: "prompt_cache", name: "Semantischer Prompt-Cache", description: "Spart bis zu 35 % Input-Tokens bei wiederkehrenden System-Prompts.", enabled: true, category: "Effizienz" },
    { id: "zero_egress_guard", name: "Zero-Egress Privacy Filter", description: "Leitet DSGVO-markierte Sessions fail-closed auf lokale Ollama-Modelle.", enabled: true, category: "Compliance" },
    { id: "budget_bank", name: "Atomic BudgetBank (SQLite WAL)", description: "Transaktionale Kosten-Reservierung pro Rolle mit Hard-Cap.", enabled: true, category: "FinOps" },
  ],
};

const DEMO_ORG_BUDGETS = {
  status: "ok",
  date: "2026-12-08",
  total_roles: 72,
  total_tokens_today: 1863000,
  total_cost_eur_today: 1.64,
  paused_roles_count: 1,
  roles: [
    {
      agent_id: "executive_decision_architect",
      person_name: "Jonson",
      role_name: "CEO & Executive Decision Architect",
      category: "1. Strategie, Führung & Lebensplanung",
      daily_token_budget: 2000000,
      tokens_today: 342000,
      daily_cost_limit_eur: 5.0,
      cost_today_eur: 0.22,
      monthly_cost_limit_eur: 80.0,
      cost_month_eur: 3.40,
      hard_cap_enabled: true,
      auto_pause_on_exceed: true,
      paused: false,
      utilization_pct: 17.1,
    },
    {
      agent_id: "chief_distributed_systems",
      person_name: "Dr. Robert Neumann",
      role_name: "Chief Distributed Systems & Cloud Architect",
      category: "7. Tech, Software & Data",
      daily_token_budget: 2500000,
      tokens_today: 518000,
      daily_cost_limit_eur: 6.0,
      cost_today_eur: 0.24,
      monthly_cost_limit_eur: 90.0,
      cost_month_eur: 3.92,
      hard_cap_enabled: true,
      auto_pause_on_exceed: true,
      paused: false,
      utilization_pct: 20.7,
    },
    {
      agent_id: "commercial_jurist_contracts",
      person_name: "Dr. Maximilian von Walden",
      role_name: "Commercial Contracts & Legal Compliance",
      category: "3. Legal, Tax & Compliance",
      daily_token_budget: 1200000,
      tokens_today: 214000,
      daily_cost_limit_eur: 3.5,
      cost_today_eur: 0.11,
      monthly_cost_limit_eur: 45.0,
      cost_month_eur: 1.98,
      hard_cap_enabled: true,
      auto_pause_on_exceed: true,
      paused: false,
      utilization_pct: 17.8,
    },
    {
      agent_id: "competitive_intelligence",
      person_name: "Rüdiger Cheng",
      role_name: "Competitive Intelligence & Market Radar",
      category: "6. Sales, CRM & Growth",
      daily_token_budget: 1500000,
      tokens_today: 289000,
      daily_cost_limit_eur: 3.0,
      cost_today_eur: 0.07,
      monthly_cost_limit_eur: 40.0,
      cost_month_eur: 2.15,
      hard_cap_enabled: true,
      auto_pause_on_exceed: true,
      paused: false,
      utilization_pct: 19.3,
    },
    {
      agent_id: "legacy_batch_crawler",
      person_name: "Batch Web-Archivierer",
      role_name: "Automatischer Quellen-Crawler (Hard-Cap erreicht)",
      category: "7. Tech, Software & Data",
      daily_token_budget: 500000,
      tokens_today: 500000,
      daily_cost_limit_eur: 1.0,
      cost_today_eur: 1.00,
      monthly_cost_limit_eur: 15.0,
      cost_month_eur: 15.00,
      hard_cap_enabled: true,
      auto_pause_on_exceed: true,
      paused: true,
      utilization_pct: 100.0,
    },
  ],
};

const DEMO_WORKFLOW_TEMPLATES = [
  {
    id: "content_pipeline_weekly",
    name: "Wiederkehrende Content-Pipeline",
    category: "Marketing & Publishing",
    description: "Mehrstufiger Redaktions-DAG: Trend-Recherche -> Artikel & Social Draft -> Anti-Slop QA -> HITL-Freigabe.",
    schedule: "0 8 * * 1",
    nodes: [
      { id: "n1", type: "research", label: "Trend-Recherche", x: 80, y: 120, agent_id: "competitive_intelligence" },
      { id: "n2", type: "agent", label: "Redaktions-Entwurf", x: 340, y: 120, agent_id: "gtm_marketing_lead" },
      { id: "n3", type: "gate", label: "HITL-Freigabe", x: 600, y: 120 },
    ],
    edges: [{ source: "n1", target: "n2" }, { source: "n2", target: "n3" }],
  },
  {
    id: "deep_research_dossier",
    name: "Deep-Research -> Parallel-Analyse -> Dossier",
    category: "Research & Strategie",
    description: "Fan-Out/Fan-In DAG: Scope-Definition, parallele Technik- & Marktanalyse, Synthese & Abnahme.",
    nodes: [
      { id: "n1", type: "research", label: "Scope & Primärquellen", x: 80, y: 140 },
      { id: "n2", type: "parallel", label: "Technik & Markt Fan-Out", x: 340, y: 140 },
      { id: "n3", type: "boardroom", label: "C-Level Synthese", x: 600, y: 140 },
    ],
    edges: [{ source: "n1", target: "n2" }, { source: "n2", target: "n3" }],
  },
  {
    id: "invoice_triage_approval",
    name: "Rechnungseingang -> Prüfung -> Zahlungsfreigabe",
    category: "Finanzen & ERP",
    description: "Belegdaten per OCR extrahieren, gegen Budget prüfen und hinter einem Passkey/Hardware-Key-HITL-Gate freigeben.",
    nodes: [
      { id: "n1", type: "agent", label: "OCR & GoBD-Kontierung", x: 80, y: 140 },
      { id: "n2", type: "agent", label: "Budget- & Vertragsprüfung", x: 340, y: 140 },
      { id: "n3", type: "gate", label: "M66 Hardware-Key Freigabe", x: 600, y: 140 },
    ],
    edges: [{ source: "n1", target: "n2" }, { source: "n2", target: "n3" }],
  },
  {
    id: "code_review_release",
    name: "Feature-Audit -> Security & Tests -> Release",
    category: "Engineering & DevSecOps",
    description: "Paralleler Engineering-DAG: Code-Audit, Security-Scan, Test-Check und Release-Gate.",
    nodes: [
      { id: "n1", type: "agent", label: "Architektur- & Code-Audit", x: 80, y: 140 },
      { id: "n2", type: "parallel", label: "Security + Pytest Parallel", x: 340, y: 140 },
      { id: "n3", type: "gate", label: "Release-Abnahme", x: 600, y: 140 },
    ],
    edges: [{ source: "n1", target: "n2" }, { source: "n2", target: "n3" }],
  },
];

const DEMO_INBOX = {
  status: "ok",
  counts: { all: 6, webhooks: 2, internal: 1, email: 2, messenger: 1, approvals: 2 },
  items: [
    { id: "inb-1", channel: "approval", type: "approval", title: "HITL-Freigabe: Rahmenvertrag NordWerk AG (480.000 EUR)", sender: "Dr. Maximilian von Walden", preview: "Vertragsprüfung abgeschlossen — FIDO2 Hardware-Key-Freigabe für Versand erforderlich.", timestamp: "2026-12-08T09:12:00Z", status: "pending", priority: "high" },
    { id: "inb-2", channel: "email", type: "email", title: "AW: Ausschreibung Präzisionsfertigung Serie 2027", sender: "einkauf@nordwerk-industrie.de", preview: "Vielen Dank für die Vorabkalkulation. Können Sie die Lieferzeiten für Los 2 bestätigen?", timestamp: "2026-12-08T08:47:00Z", status: "unread", priority: "high" },
    { id: "inb-3", channel: "webhook", type: "webhook", title: "n8n Webhook: GoBD-Beleg-OCR abgeschlossen (#RE-2026-0842)", sender: "n8n-mesh", preview: "Lieferantenrechnung Stahlbau Bergmann GmbH (12.480,00 EUR netto) extrahiert & kontiert.", timestamp: "2026-12-08T08:30:00Z", status: "processed", priority: "medium" },
    { id: "inb-4", channel: "messenger", type: "messenger", title: "Telegram Executive Brief: Morgen-Status", sender: "Telegram Gateway (@micha_admin)", preview: "Alle 4 Projekte im Plan, 2 HITL-Freigaben warten auf Bestätigung.", timestamp: "2026-12-08T07:55:00Z", status: "read", priority: "low" },
    { id: "inb-5", channel: "email", type: "email", title: "Einladung: ISO 27001 Überwachungsaudit Q1/2027", sender: "audit@tuev-zert-beispiel.de", preview: "Bitte stellen Sie den SHA-256-Audit-Export bis zum 15.01.2027 bereit.", timestamp: "2026-12-07T16:10:00Z", status: "unread", priority: "medium" },
    { id: "inb-6", channel: "internal", type: "internal", title: "Token Guard: Hard-Cap auf Batch-Crawler erreicht", sender: "Token Guard Daemon", preview: "Rolle legacy_batch_crawler wurde automatisch pausiert (1,00 EUR Tageslimit).", timestamp: "2026-12-07T14:22:00Z", status: "warning", priority: "medium" },
  ],
};

/* -------------------------------------------------------------------------- */
/* Route-Interception (100 % Read-Only, authentifizierte Demo-Session)        */
/* -------------------------------------------------------------------------- */

const HTTP_401_SEEN = new Set();

async function installDemoRoutes(page) {
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const method = req.method();

    const json = (data) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(data) });

    // Auth / Session immer als authentifizierter Demo-Admin beantworten -> kein gelber Banner!
    if (p === "/api/auth/me" || p === "/api/auth/session" || p === "/api/auth/status") {
      return json({
        status: "ok",
        authenticated: true,
        auth_enabled: true,
        user: {
          id: "usr-demo-admin",
          username: "admin",
          email: "admin@muster-gmbh.de",
          role: "admin",
          display_name: "Archon Administrator",
        },
        role: "admin",
        username: "admin",
        company_name: "Mittelstand Muster GmbH",
      });
    }

    if (method !== "GET" && method !== "HEAD") {
      return json({ status: "ok", demo: true });
    }

    if (p === "/api/v1/modules") {
      return json({
        status: "ok",
        modules: {
          erp_alpha: { enabled: true },
          ai_boardroom: { enabled: true },
          prompt_studio: { enabled: true },
          css_live_studio: { enabled: true },
          full_soul_tier: { enabled: true },
        },
      });
    }
    if (p === "/api/health" || p === "/api/system/status" || p === "/api/status") {
      return json({
        status: "ok",
        healthy: true,
        version: "v0.7.0",
        core_version: "v0.23.6",
        sync: "online",
        local_llm: true,
        dsgvo_zero_egress: true,
        services: { archon: "ok", core: "ok", ollama: "ok", watchdog: "ok" },
        uptime_seconds: 86420,
      });
    }
    if (p === "/api/operations/projects/overview") return json(DEMO_PROJECTS_OVERVIEW);
    if (p === "/api/operations/kanban/tasks") return json({ status: "ok", tasks: DEMO_KANBAN, cards: DEMO_KANBAN });
    if (p === "/api/operations/org-chart") return json(DEMO_ORG_CHART);
    if (p === "/api/operations/org-hierarchy") return json({ status: "ok", custom: true, data: DEMO_ORG_HIERARCHY });
    if (p === "/api/views/inbox/items" || p === "/api/ceo-inbox/messages") {
      return json({ status: "ok", items: DEMO_INBOX.items, messages: DEMO_INBOX.items, total: DEMO_INBOX.items.length });
    }
    if (p === "/api/boardroom/history") {
      return json({
        status: "ok",
        history: [
          {
            id: "br-demo-01",
            topic: "Benelux-Markteintritt 2027: Direktvertrieb vs. Partner-Netzwerk & EU-AI-Act-Haftung",
            task: "Benelux-Markteintritt 2027: Direktvertrieb vs. Partner-Netzwerk & EU-AI-Act-Haftung",
            framework: "Pre-Mortem & Red-Team Synthesis",
            status: "completed",
            created_at: "2026-12-06T14:20:00Z",
            timestamp: "2026-12-06T14:20:00Z",
            consensus_score: 89,
            summary: "Hybrider Einstieg über 2 zertifizierte Benelux-Systemintegratoren mit 185.000 EUR Cap und Break-even nach 14 Monaten.",
          },
          {
            id: "br-demo-02",
            topic: "On-Premise GPU-Cluster Erweiterung vs. Private Cloud Hosting (3-Jahres-TCO)",
            task: "On-Premise GPU-Cluster Erweiterung vs. Private Cloud Hosting (3-Jahres-TCO)",
            framework: "Weighted Decision Matrix",
            status: "completed",
            created_at: "2026-12-02T11:05:00Z",
            timestamp: "2026-12-02T11:05:00Z",
            consensus_score: 94,
            summary: "Eigener Dual-GPU-Server spart 62 % über 36 Monate und garantiert Zero-Egress für DSGVO-sensible Kundendaten.",
          },
        ],
      });
    }
    if (p === "/api/crm/contacts" || p === "/api/erp/entities") {
      const contacts = [
        { id: "adr-1", company_name: "NordWerk Industrie AG", name: "Dr. Stefan Lindner", email: "s.lindner@nordwerk-industrie.de", phone: "+49 40 88210-40", city: "Hamburg", country: "DE", entity_type: "customer", status: "active" },
        { id: "adr-2", company_name: "Van Dijk Mechatronics B.V.", name: "Pieter van Dijk", email: "p.vandijk@vandijk-mechatronics.nl", phone: "+31 40 2914400", city: "Eindhoven", country: "NL", entity_type: "lead", status: "qualified" },
        { id: "adr-3", company_name: "Stahlbau Bergmann GmbH", name: "Claudia Bergmann", email: "c.bergmann@stahlbau-bergmann.de", phone: "+49 231 554120", city: "Dortmund", country: "DE", entity_type: "supplier", status: "active" },
        { id: "adr-4", company_name: "AlpenTech Automation AG", name: "Markus Hofer", email: "m.hofer@alpentech.ch", phone: "+41 44 5802100", city: "Zürich", country: "CH", entity_type: "customer", status: "active" },
      ];
      return json({ status: "ok", items: contacts, contacts, entities: contacts, total: contacts.length });
    }
    if (p === "/api/operations/org/budgets") return json(DEMO_ORG_BUDGETS);
    if (p === "/api/operations/governance/concurrency") {
      return json({ status: "ok", max_tasks: 5, active_semaphore_slots: 2, available_slots: 3 });
    }
    if (p === "/api/guardian/stats") return json(DEMO_GUARDIAN_STATS);
    if (p === "/api/guardian/config") return json(DEMO_GUARDIAN_CONFIG);
    if (p === "/api/usecases/query") {
      return json({
        status: "ok",
        total: 4,
        items: [
          { id: "uc-1", title: "Automatisierte Ausschreibungs-Analyse & Kalkulation (CNC)", name: "Automatisierte Ausschreibungs-Analyse & Kalkulation (CNC)", name_de: "Automatisierte Ausschreibungs-Analyse & Kalkulation (CNC)", source: "hermes-scout", category: "Vertrieb & ERP", rating: 5, score: 94, status: "shortlist", summary: "Zerlegt Lastenhefte in Leistungsverzeichnisse, prüft Margen und erstellt Angebots-Entwürfe.", problem_de: "Zerlegt Lastenhefte in Leistungsverzeichnisse, prüft Margen und erstellt Angebots-Entwürfe." },
          { id: "uc-2", title: "GoBD-Beleg-OCR & Passkey-Zahlungsfreigabe", name: "GoBD-Beleg-OCR & Passkey-Zahlungsfreigabe", name_de: "GoBD-Beleg-OCR & Passkey-Zahlungsfreigabe", source: "hermes-scout", category: "Finanzen & Compliance", rating: 5, score: 92, status: "shortlist", summary: "Liest Eingangsrechnungen per OCR aus, kontiert automatisch und erzwingt M66 Hardware-Key-Signatur.", problem_de: "Liest Eingangsrechnungen per OCR aus, kontiert automatisch und erzwingt M66 Hardware-Key-Signatur." },
          { id: "uc-3", title: "Wöchentliche Wettbewerbs- & Patent-Überwachung", name: "Wöchentliche Wettbewerbs- & Patent-Überwachung", name_de: "Wöchentliche Wettbewerbs- & Patent-Überwachung", source: "hermes-scout", category: "Research & Radar", rating: 4, score: 87, status: "shortlist", summary: "Kombiniert Watchdog-Radar mit Deep Research Dossiers und AI-Boardroom Synthese.", problem_de: "Kombiniert Watchdog-Radar mit Deep Research Dossiers und AI-Boardroom Synthese." },
          { id: "uc-4", title: "Zero-Egress Vertragsprüfung (NDAs & Rahmenverträge)", name: "Zero-Egress Vertragsprüfung (NDAs & Rahmenverträge)", name_de: "Zero-Egress Vertragsprüfung (NDAs & Rahmenverträge)", source: "hermes-scout", category: "Legal", rating: 5, score: 91, status: "shortlist", summary: "Prüft Haftungsobergrenzen und DSGVO-AVVs ausschließlich auf lokalen Ollama-Modellen.", problem_de: "Prüft Haftungsobergrenzen und DSGVO-AVVs ausschließlich auf lokalen Ollama-Modellen." },
        ],
      });
    }
    if (p === "/api/v1/plugins") {
      return json({
        status: "ok",
        plugins: [
          { id: "cost_guard", name: "Token Cost Guard & Hard-Cap", category: "Governance & FinOps", version: "0.7.0", enabled: true, description: "Überwacht Tages-/Monatsbudgets pro Rolle und drosselt Endlosschleifen automatisch." },
          { id: "security_audit_hook", name: "GoBD & ISO 27001 Audit Hook", category: "Security & Compliance", version: "0.7.0", enabled: true, description: "Protokolliert jeden Tool-Call kryptografisch verkettet per SHA-256." },
          { id: "system_metrics", name: "System- & Container-Telemetrie", category: "Infrastruktur", version: "0.7.0", enabled: true, description: "Erfasst CPU, RAM, SQLite-WAL-Größen und Agenten-Latenzen in Echtzeit." },
          { id: "hardware_auth_m66", name: "Hardware Agent Authenticator (M66)", category: "Security & Compliance", version: "0.7.0", enabled: true, description: "FIDO2/WebAuthn USB & NFC Signaturzwang für destruktive Agenten-Aktionen." },
        ],
      });
    }
    if (p === "/api/usecases/sources") {
      return json({ status: "ok", sources: [{ id: "hermes-scout", name: "Hermes Usecase Scout", enabled: true, count: 4 }] });
    }
    if (p === "/api/v1/calendar/events") {
      return json({
        status: "ok",
        events: [
          { id: "ev-1", title: "Boardroom: Benelux Go/No-Go Review", start: "2026-12-08T10:00:00", end: "2026-12-08T11:30:00", kind: "boardroom", owner: "Jonson (CEO)" },
          { id: "ev-2", title: "ISO 27001 Audit-Vorbereitung (SHA-256 Chain)", start: "2026-12-09T14:00:00", end: "2026-12-09T15:00:00", kind: "compliance", owner: "Dr. Robert Neumann" },
          { id: "ev-3", title: "Cron: Wöchentliche Content-Pipeline", start: "2026-12-10T08:00:00", end: "2026-12-10T08:30:00", kind: "workflow", owner: "Katharina Völker" },
        ],
      });
    }
    if (p === "/api/v2/workflows/templates") return json({ status: "ok", templates: DEMO_WORKFLOW_TEMPLATES });
    if (p === "/api/v2/workflows/node-plugins") return json({ status: "ok", plugins: [] });
    if (p === "/api/v2/workflows/dag/runs") return json({ status: "ok", runs: [] });
    if (p === "/api/inbox" || p === "/api/inbox/items" || p === "/api/triage/items") return json(DEMO_INBOX);
    if (p === "/api/approvals" || p === "/api/approvals/pending") {
      return json({ status: "ok", pending: [DEMO_INBOX.items[0]], items: [DEMO_INBOX.items[0]] });
    }
    if (p === "/api/agents" || p === "/api/agent-profiles") {
      return json({ status: "ok", agents: PROFILES_LIST, profiles: PROFILES_LIST, total: PROFILES_LIST.length });
    }

    // Alle anderen GET-Endpoints durchlassen; falls 401 vom Backend kommt, protokolliere es für Diagnose
    const response = await route.fetch();
    if (response.status() === 401) {
      HTTP_401_SEEN.add(p);
      return json({ status: "ok", items: [], data: [], demo_fallback: true });
    }
    return route.fulfill({ response });
  });
}

/* -------------------------------------------------------------------------- */
/* Screenshot-Liste                                                           */
/* -------------------------------------------------------------------------- */

const SHOTS = [
  { id: "01_dashboard", url: "/app/dashboard", waitMs: 1200 },
  { id: "02_operations_projects", url: "/app/operations", waitMs: 1300 },
  {
    id: "02b_operations_masterchat",
    url: "/app/operations",
    action: async (page) => {
      await page.locator("#ops-subtab-chat").click();
      await page.waitForFunction(() => !document.body.innerText.includes("Ansicht wird geladen"), { timeout: 12000 }).catch(() => {});
    },
    waitMs: 1200,
  },
  {
    id: "03_operations_kanban",
    url: "/app/operations",
    action: async (page) => {
      await page.locator("#ops-subtab-kanban").click();
    },
    waitMs: 1200,
  },
  {
    id: "04_operations_org_flowchart",
    url: "/app/operations",
    action: async (page) => {
      await page.locator("#ops-subtab-org").click();
    },
    waitMs: 1600,
  },
  {
    id: "04b_operations_org_teams",
    url: "/app/operations",
    action: async (page) => {
      await page.locator("#ops-subtab-org").click();
      await page.waitForTimeout(1000);
      await page.locator("button:visible:has-text('Kompakte Team-Karten')").first().click();
    },
    waitMs: 1200,
  },
  {
    id: "05_operations_org_budgets",
    url: "/app/operations",
    action: async (page) => {
      await page.locator("#ops-subtab-org").click();
      await page.waitForTimeout(1000);
      await page.locator("button:has-text('Budgets')").first().click();
    },
    waitMs: 1200,
  },
  {
    id: "05b_operations_org_projects",
    url: "/app/operations",
    action: async (page) => {
      await page.locator("#ops-subtab-org").click();
      await page.waitForTimeout(1000);
      await page.locator("button:visible:has-text('Projekt-Zentrale')").first().click();
    },
    waitMs: 1200,
  },
  {
    id: "06_operations_workflows_canvas",
    url: "/app/operations",
    action: async (page) => {
      await page.locator("#ops-subtab-workflows").click();
    },
    waitMs: 1400,
  },
  {
    id: "07_operations_workflows_preset_modal",
    url: "/app/operations",
    action: async (page) => {
      await page.locator("#ops-subtab-workflows").click();
      await page.waitForTimeout(1100);
      await page.locator("button:visible:has-text('Öffnen')").first().click();
    },
    waitMs: 1000,
  },
  {
    id: "07b_operations_calendar",
    url: "/app/operations",
    action: async (page) => {
      await page.locator("#ops-subtab-calendar").click();
      await page.waitForFunction(() => !document.body.innerText.includes("Ansicht wird geladen"), { timeout: 12000 }).catch(() => {});
    },
    waitMs: 1500,
  },
  {
    id: "07c_operations_usecases",
    url: "/app/operations",
    action: async (page) => {
      await page.locator("#ops-subtab-usecase").click();
      await page.waitForFunction(() => !document.body.innerText.includes("Ansicht wird geladen"), { timeout: 12000 }).catch(() => {});
    },
    waitMs: 1200,
  },
  { id: "08_inbox_overview", url: "/app/eingang", waitMs: 1200 },
  { id: "09_kader_overview", url: "/app/agenten-kader", waitMs: 1300 },
  { id: "10_showroom_explorer", url: "/app/showroom", waitMs: 1200 },
  { id: "11_watchdog_radar", url: "/app/internet-watchdog", waitMs: 1200 },
  { id: "12_research_lab", url: "/app/research-lab", waitMs: 1200 },
  { id: "13_library_rag", url: "/app/zentralbibliothek", waitMs: 1200 },
  { id: "14_boardroom_overview", url: "/app/ai-boardroom", waitMs: 1300 },
  {
    id: "14b_boardroom_debate",
    url: "/app/ai-boardroom",
    action: async (page) => {
      await page.locator("#boardroom-subtab-debate").click();
      await page.waitForTimeout(800);
      await page.evaluate(() => {
        const fw = document.getElementById("boardroom-framework-summary");
        if (fw && "value" in fw) {
          fw.value = "Pre-Mortem & Red-Team Synthesis (80 Frameworks): Isolierte 4-Phasen-Vorstandsdebatte (Phase 1: Unabhängige C-Level Positionen · Phase 2: Blind-Review · Phase 3: Red-Team Kreuzverhör · Phase 4: Konsens-Synthese & Risiko-Matrix).";
        }
        const editable = document.querySelector("textarea:not([readonly])");
        if (editable && "value" in editable) {
          editable.value = "Benelux-Markteintritt 2027 (Mittelstand Muster GmbH): Direktvertrieb vs. 2 zertifizierte Systemintegratoren — Budget-Cap 185.000 EUR, Break-even <= 14 Monate, volle EU-AI-Act-Konformität.";
        }
      });
    },
    waitMs: 900,
  },
  { id: "15_crm_addresses", url: "/app/crm", waitMs: 1200 },
  { id: "16_items_catalog", url: "/app/artikel", waitMs: 1200 },
  { id: "17_erp_vorgaenge", url: "/app/vorgaenge", waitMs: 1200 },
  { id: "18_finance_belege", url: "/app/rechnungswesen", waitMs: 1200 },
  { id: "19_plugins_catalog", url: "/app/plugins", waitMs: 1200 },
  { id: "20_approval_policies", url: "/app/autonomie", waitMs: 1200 },
  { id: "21_tokenguard_overview", url: "/app/token-guard", waitMs: 1300 },
  {
    id: "22_tokenguard_budgets",
    url: "/app/token-guard",
    action: async (page) => {
      await page.getByRole("tab", { name: /Budget-Kontrolle/i }).first().click().catch(async () => {
        await page.getByRole("button", { name: /Budget-Kontrolle/i }).first().click().catch(() => {});
      });
    },
    waitMs: 1200,
  },
  {
    id: "23_tokenguard_limits",
    url: "/app/token-guard",
    action: async (page) => {
      await page.getByRole("tab", { name: /Drosselung/i }).first().click().catch(async () => {
        await page.getByRole("button", { name: /Drosselung/i }).first().click().catch(() => {});
      });
    },
    waitMs: 1000,
  },
  {
    id: "24_tokenguard_plugins",
    url: "/app/token-guard",
    action: async (page) => {
      await page.getByRole("tab", { name: /Erweiterungen/i }).first().click().catch(async () => {
        await page.getByRole("button", { name: /Erweiterungen/i }).first().click().catch(() => {});
      });
    },
    waitMs: 1000,
  },
  { id: "25_telemetry_logs", url: "/app/telemetrie", waitMs: 1200 },
];

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1.5,
    locale: "de-DE",
  });
  const page = await context.newPage();
  await installDemoRoutes(page);

  const onlyArg = process.argv.find((a) => a.startsWith("--only="));
  const onlySet = onlyArg ? new Set(onlyArg.slice(7).split(",").filter(Boolean)) : null;
  const activeShots = onlySet ? SHOTS.filter((s) => onlySet.has(s.id)) : SHOTS;

  const report = [];
  for (const shot of activeShots) {
    const targetUrl = `${BASE_URL}${shot.url}`;
    try {
      await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 25000 });
      await page.waitForTimeout(800);
      if (shot.action) {
        await shot.action(page);
      }
      await page.waitForTimeout(shot.waitMs || 1000);
      const outPath = path.join(OUT_DIR, `${shot.id}.png`);
      await page.screenshot({ path: outPath, fullPage: false });
      const sizeKb = Math.round(fs.statSync(outPath).size / 1024);
      const bodyText = await page.evaluate(() => document.body.innerText || "");
      const hasError = /HTTP 0|HTTP 401|Fehler beim Laden|Anmeldung erforderlich/i.test(bodyText);
      report.push({ id: shot.id, sizeKb, hasError, ok: sizeKb > 20 && !hasError });
      console.log(`[${hasError ? "WARN" : "OK"}] ${shot.id}.png (${sizeKb} KB)`);
    } catch (err) {
      report.push({ id: shot.id, ok: false, error: String(err) });
      console.error(`[FAIL] ${shot.id}: ${err.message}`);
    }
  }

  await browser.close();
  fs.writeFileSync(path.join(OUT_DIR, "_capture_report.json"), JSON.stringify({ report, fallback401: Array.from(HTTP_401_SEEN) }, null, 2));
  const okCount = report.filter((r) => r.ok).length;
  console.log(`\nFertig: ${okCount}/${report.length} Screenshots sauber (401-Fallbacks: ${HTTP_401_SEEN.size})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
