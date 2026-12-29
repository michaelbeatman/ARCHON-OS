/**
 * Datenmodell, Payload-Builder und Preset-/Playbook-Logik für das
 * „Neue autonome Aufgabe“-Modal (1:1 Parität mit Legacy `#ops-new-task-modal`
 * und Backend `TaskCreateRequest`).
 */

export type SoulMode = "compact" | "pro" | "full";
export type ToolPreset = "standard" | "research" | "code" | "erp" | "readonly";

export interface NewTaskDraft {
  title: string;
  body: string;
  column: string;
  priority: string;
  team_id: string;
  assignee: string;
  provider_override: string;
  model_override: string;
  reasoning_effort: string;
  soul_mode: SoulMode;
  tool_preset: ToolPreset;
  token_budget: string;
  cost_limit_usd: string;
  due_date: string;
  cron_schedule: string;
  depends_on: string;
  require_hitl: boolean;
  allow_autonomous_hiring: boolean;
  trusted_input: boolean;
  decompose: boolean;
}

export const EMPTY_NEW_TASK_DRAFT: NewTaskDraft = {
  title: "",
  body: "",
  column: "todo",
  priority: "0",
  team_id: "",
  assignee: "",
  provider_override: "omniroute",
  model_override: "",
  reasoning_effort: "",
  soul_mode: "compact",
  tool_preset: "standard",
  token_budget: "",
  cost_limit_usd: "",
  due_date: "",
  cron_schedule: "",
  depends_on: "",
  require_hitl: false,
  allow_autonomous_hiring: false,
  trusted_input: false,
  decompose: false,
};

export const TASK_TEAMS = [
  { id: "team_strategy", label: "1. Geschäftsführung, Strategie & M&A", keywords: ["strateg", "ceo", "m&a", "board", "exec"] },
  { id: "team_tech", label: "2. Software, Cloud & System-Architektur", keywords: ["tech", "dev", "software", "cloud", "code", "archit", "devops", "sec"] },
  { id: "team_legal", label: "3. Recht, Verträge & Governance", keywords: ["legal", "recht", "compliance", "dsgvo", "audit", "govern"] },
  { id: "team_realestate", label: "4. Immobilien, Finanzierung & Projektentwicklung", keywords: ["immobil", "real", "finanz", "cfo", "treasury", "steuer"] },
  { id: "team_growth", label: "5. Sales, Marketing & Growth", keywords: ["sales", "market", "growth", "content", "seo", "social", "cmo"] },
  { id: "team_operations", label: "6. Operations, Personal & Backoffice", keywords: ["operat", "hr", "personal", "backoffice", "ops", "admin", "support"] },
] as const;

export const TASK_PROVIDERS = [
  { id: "omniroute", label: "OmniRoute" },
  { id: "openrouter", label: "OpenRouter" },
  { id: "google", label: "Google AI (Gemini)" },
  { id: "groq", label: "Groq" },
  { id: "openai", label: "OpenAI" },
  { id: "nvidia", label: "NVIDIA NIM" },
] as const;

export const TASK_REASONING_OPTIONS = [
  { id: "", label: "Auto (Agenten-Standard)" },
  { id: "off", label: "Aus (0 Tok)" },
  { id: "minimal", label: "Minimal (~1k Tok)" },
  { id: "low", label: "Niedrig (~2k Tok)" },
  { id: "medium", label: "Mittel (~4k Tok)" },
  { id: "high", label: "Hoch (~8k Tok)" },
  { id: "max", label: "Maximal (~16k Tok)" },
] as const;

export const TASK_TOOL_PRESETS: ReadonlyArray<{ id: ToolPreset; label: string }> = [
  { id: "standard", label: "Standard (Profil)" },
  { id: "research", label: "Nur Recherche & Web" },
  { id: "code", label: "Code & Terminal" },
  { id: "erp", label: "ERP & Finanzen" },
  { id: "readonly", label: "Nur Lesen (Read-Only)" },
];

export const TASK_CRON_OPTIONS = [
  { id: "", label: "Einmalig" },
  { id: "0 * * * *", label: "Stündlich" },
  { id: "0 9 * * *", label: "Täglich (09:00)" },
  { id: "0 9 * * 1", label: "Wöchentlich (Mo)" },
] as const;

export const TASK_PRIORITIES = [
  { id: "0", label: "P3 - Normal (0)" },
  { id: "1", label: "P2 - Hoch (1)" },
  { id: "2", label: "P1 - Dringend (2)" },
  { id: "3", label: "P0 - Kritisch (3)" },
] as const;

export const TASK_PRESETS_STORAGE_KEY = "archon_task_presets_v1";

export interface SavedTaskPreset {
  name: string;
  title?: string;
  body?: string;
  column?: string;
  priority?: string;
  team_id?: string;
  assignee?: string;
  provider?: string;
  model?: string;
  reasoning?: string;
  soul_mode?: SoulMode;
  tool_preset?: ToolPreset;
  token_budget?: string;
  cost_limit_usd?: string;
  cron_schedule?: string;
  require_hitl?: boolean;
  allow_autonomous_hiring?: boolean;
  decompose?: boolean;
}

export interface SystemPlaybookPreset {
  id: string;
  title: string;
  category?: string;
  description?: string;
  variables?: string[];
  steps?: Array<{ order?: number; title?: string; agent_id?: string; prompt_template?: string }>;
}

/** Baut den vollständigen `TaskCreateRequest`-Body für `POST /api/operations/kanban/tasks`. */
export function buildTaskCreatePayload(
  draft: NewTaskDraft,
  uploadedAttachmentPath?: string | null,
): Record<string, unknown> {
  const title = draft.title.trim();
  let body = draft.body.trim();
  if (uploadedAttachmentPath) {
    body = `${body ? `${body}\n\n` : ""}[Datei angehängt: ${uploadedAttachmentPath}]`;
  }
  const parsedTokens = draft.token_budget.trim() ? Number.parseInt(draft.token_budget, 10) : NaN;
  const parsedCost = draft.cost_limit_usd.trim() ? Number.parseFloat(draft.cost_limit_usd) : NaN;
  const parsedPriority = Number.parseInt(draft.priority, 10);

  return {
    title,
    body,
    column: draft.column || "todo",
    priority: Number.isFinite(parsedPriority) ? parsedPriority : 0,
    team_id: draft.team_id.trim() || null,
    assignee: draft.assignee.trim() || null,
    provider_override: draft.provider_override.trim() || null,
    model_override: draft.model_override.trim() || null,
    reasoning_effort: draft.reasoning_effort.trim() || null,
    soul_mode: draft.soul_mode || "compact",
    tool_preset: draft.tool_preset || "standard",
    token_budget: Number.isFinite(parsedTokens) && parsedTokens > 0 ? parsedTokens : null,
    cost_limit_usd: Number.isFinite(parsedCost) && parsedCost > 0 ? parsedCost : null,
    due_date: draft.due_date.trim() || null,
    cron_schedule: draft.cron_schedule.trim() || null,
    depends_on: draft.depends_on.trim() || null,
    require_hitl: Boolean(draft.require_hitl),
    allow_autonomous_hiring: Boolean(draft.allow_autonomous_hiring),
    trusted_input: Boolean(draft.trusted_input),
    decompose: Boolean(draft.decompose),
  };
}

export function loadSavedTaskPresets(): SavedTaskPreset[] {
  try {
    const raw = window.localStorage.getItem(TASK_PRESETS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as SavedTaskPreset[]) : [];
  } catch {
    return [];
  }
}

export function persistSavedTaskPresets(presets: SavedTaskPreset[]): void {
  try {
    window.localStorage.setItem(TASK_PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch {
    /* localStorage nicht verfügbar */
  }
}

export function draftToPreset(name: string, draft: NewTaskDraft): SavedTaskPreset {
  return {
    name,
    title: draft.title.trim(),
    body: draft.body,
    column: draft.column,
    priority: draft.priority,
    team_id: draft.team_id,
    assignee: draft.assignee,
    provider: draft.provider_override,
    model: draft.model_override,
    reasoning: draft.reasoning_effort,
    soul_mode: draft.soul_mode,
    tool_preset: draft.tool_preset,
    token_budget: draft.token_budget,
    cost_limit_usd: draft.cost_limit_usd,
    cron_schedule: draft.cron_schedule,
    require_hitl: draft.require_hitl,
    allow_autonomous_hiring: draft.allow_autonomous_hiring,
    decompose: draft.decompose,
  };
}

export function applyPresetToDraft(current: NewTaskDraft, preset: SavedTaskPreset): NewTaskDraft {
  return {
    ...current,
    title: preset.title ?? current.title,
    body: preset.body ?? current.body,
    column: preset.column ?? current.column,
    priority: preset.priority ?? current.priority,
    team_id: preset.team_id ?? "",
    assignee: preset.assignee ?? "",
    provider_override: preset.provider ?? "omniroute",
    model_override: preset.model ?? "",
    reasoning_effort: preset.reasoning ?? "",
    soul_mode: preset.soul_mode ?? "compact",
    tool_preset: preset.tool_preset ?? "standard",
    token_budget: preset.token_budget ?? "",
    cost_limit_usd: preset.cost_limit_usd ?? "",
    cron_schedule: preset.cron_schedule ?? "",
    require_hitl: Boolean(preset.require_hitl),
    allow_autonomous_hiring: Boolean(preset.allow_autonomous_hiring),
    decompose: Boolean(preset.decompose),
  };
}

export function applyPlaybookToDraft(current: NewTaskDraft, pb: SystemPlaybookPreset): NewTaskDraft {
  const varsHint =
    Array.isArray(pb.variables) && pb.variables.length > 0
      ? `Variablen: ${pb.variables.map((v) => `{{${v}}}`).join(", ")}\n\n`
      : "";
  const stepsText =
    Array.isArray(pb.steps) && pb.steps.length > 0
      ? pb.steps
          .map(
            (st, idx) =>
              `### Schritt ${st.order ?? idx + 1}: ${st.title || ""} (Agent: ${st.agent_id || "auto"})\n${st.prompt_template || ""}`,
          )
          .join("\n\n")
      : pb.description || "";
  return {
    ...current,
    title: pb.title || current.title,
    body: `${varsHint}${stepsText}`.trim(),
  };
}

/** Filtert Profile nach Team-ID oder passenden Domänen-Schlagworten; Fallback: alle Profile. */
export function filterProfilesByTeam<T extends { id: string; team_id?: string; category?: string; role?: string; name?: string }>(
  profiles: ReadonlyArray<T>,
  teamId: string,
): T[] {
  const cleanTeam = teamId.trim();
  if (!cleanTeam) return [...profiles];
  const exact = profiles.filter((p) => (p.team_id || "").trim() === cleanTeam);
  if (exact.length > 0) return exact;
  const meta = TASK_TEAMS.find((t) => t.id === cleanTeam);
  if (!meta) return [...profiles];
  const matched = profiles.filter((p) => {
    const hay = `${p.category || ""} ${p.role || ""} ${p.name || ""} ${p.id}`.toLowerCase();
    return meta.keywords.some((kw) => hay.includes(kw));
  });
  return matched.length > 0 ? matched : [...profiles];
}
