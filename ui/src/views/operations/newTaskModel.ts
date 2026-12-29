/**
 * Datenmodell, Payload-Builder und Vorlagen-Logik für den Dialog „Neue Aufgabe“
 * (Backend: `TaskCreateRequest` in `backend/operations_kanban_crud.py`).
 */

export type ToolPreset = "standard" | "research" | "code" | "erp" | "readonly";

export interface NewTaskDraft {
  title: string;
  body: string;
  priority: string;
  team_id: string;
  assignee: string;
  provider_override: string;
  model_override: string;
  reasoning_effort: string;
  tool_preset: ToolPreset;
  /** Betrag in Euro, Komma oder Punkt erlaubt. */
  cost_limit_eur: string;
  due_date: string;
  cron_schedule: string;
  depends_on: string;
  require_hitl: boolean;
  allow_autonomous_hiring: boolean;
  decompose: boolean;
}

export const EMPTY_NEW_TASK_DRAFT: NewTaskDraft = {
  title: "",
  body: "",
  priority: "0",
  team_id: "",
  assignee: "",
  provider_override: "",
  model_override: "",
  reasoning_effort: "",
  tool_preset: "standard",
  cost_limit_eur: "",
  due_date: "",
  cron_schedule: "",
  depends_on: "",
  require_hitl: false,
  allow_autonomous_hiring: false,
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

export const TASK_REASONING_OPTIONS = [
  { id: "", label: "Standard des Agenten" },
  { id: "low", label: "Niedrig" },
  { id: "medium", label: "Mittel" },
  { id: "high", label: "Hoch" },
] as const;

export const TASK_TOOL_PRESETS: ReadonlyArray<{ id: ToolPreset; label: string }> = [
  { id: "standard", label: "Wie im Profil" },
  { id: "research", label: "Nur Recherche und Web" },
  { id: "code", label: "Code und Terminal" },
  { id: "erp", label: "ERP und Finanzen" },
  { id: "readonly", label: "Nur lesen" },
];

export const TASK_CRON_OPTIONS = [
  { id: "", label: "Einmalig" },
  { id: "0 * * * *", label: "Stündlich" },
  { id: "0 9 * * *", label: "Täglich um 9 Uhr" },
  { id: "0 9 * * 1", label: "Montags um 9 Uhr" },
] as const;

export const TASK_PRIORITIES = [
  { id: "0", label: "Normal" },
  { id: "1", label: "Hoch" },
  { id: "2", label: "Dringend" },
] as const;

/**
 * Felder, die das Backend beim Ausführen wirklich beachtet. Solange ein Feld nur
 * gespeichert wird, bleibt es im Dialog ausgeblendet und wird nicht gesendet.
 */
export interface TaskFieldReadiness {
  require_hitl: boolean;
  tool_preset: boolean;
  depends_on: boolean;
  cron_schedule: boolean;
  reasoning_effort: boolean;
  cost_limit_eur: boolean;
  attachment: boolean;
  allow_autonomous_hiring: boolean;
}

export const TASK_FIELDS_READY: Readonly<TaskFieldReadiness> = {
  require_hitl: true,
  // Kanban-Aufgaben laufen bisher ganz ohne Werkzeuge, es gibt nichts einzuschränken.
  tool_preset: false,
  depends_on: true,
  cron_schedule: true,
  reasoning_effort: true,
  cost_limit_eur: true,
  attachment: true,
  // Das Backend lehnt Helfer auf Zeit ab (HIRING_NOT_CONFIGURED).
  allow_autonomous_hiring: false,
};

/** Den Denkaufwand reicht Archon nur an OpenRouter weiter. */
export function supportsReasoning(draft: Pick<NewTaskDraft, "provider_override" | "model_override">): boolean {
  return draft.provider_override === "openrouter" && draft.model_override.trim() !== "";
}

export const TASK_PRESETS_STORAGE_KEY = "archon_task_presets_v1";

export interface SavedTaskPreset {
  name: string;
  title?: string;
  body?: string;
  priority?: string;
  team_id?: string;
  assignee?: string;
  provider?: string;
  model?: string;
  reasoning?: string;
  tool_preset?: ToolPreset;
  cost_limit_eur?: string;
  /** Alte Vorlagen: Betrag in Dollar. */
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

/** Liest einen Euro-Betrag („1,50“ oder „1.50“); `null`, wenn leer oder nicht positiv. */
export function parseEuro(value: string): number | null {
  const clean = value.trim().replace(",", ".");
  const amount = /^\d+(\.\d+)?$/.test(clean) ? Number(clean) : Number.NaN;
  return amount > 0 ? amount : null;
}

/** Vorlagen kannten früher eine vierte Stufe; sie zählt jetzt als „Dringend“. */
function normalizePriority(value: string): string {
  const level = Number.parseInt(value, 10);
  return Number.isFinite(level) ? String(Math.min(Math.max(level, 0), 2)) : "0";
}

/**
 * Baut den Body für `POST /api/operations/kanban/tasks`.
 *
 * Neue Aufgaben beginnen immer in „To-Do“. Ohne gewähltes Modell bleiben Modell
 * und Anbieter leer, damit Archon beides selbst bestimmt.
 */
export function buildTaskCreatePayload(
  draft: NewTaskDraft,
  uploadedAttachmentPath: string | null = null,
  ready: TaskFieldReadiness = TASK_FIELDS_READY,
): Record<string, unknown> {
  const attachment = ready.attachment && uploadedAttachmentPath ? `[Datei angehängt: ${uploadedAttachmentPath}]` : "";
  const model = draft.model_override.trim();

  return {
    title: draft.title.trim(),
    body: [draft.body.trim(), attachment].filter(Boolean).join("\n\n"),
    column: "todo",
    priority: Number(normalizePriority(draft.priority)),
    team_id: draft.team_id.trim() || null,
    assignee: draft.assignee.trim() || null,
    provider_override: model ? draft.provider_override.trim() || null : null,
    model_override: model || null,
    due_date: draft.due_date.trim() || null,
    decompose: draft.decompose,
    ...(ready.allow_autonomous_hiring && { allow_autonomous_hiring: draft.allow_autonomous_hiring }),
    ...(ready.reasoning_effort && {
      reasoning_effort: supportsReasoning(draft) ? draft.reasoning_effort || null : null,
    }),
    ...(ready.tool_preset && { tool_preset: draft.tool_preset }),
    ...(ready.cost_limit_eur && { cost_limit_eur: parseEuro(draft.cost_limit_eur) }),
    ...(ready.cron_schedule && { cron_schedule: draft.cron_schedule || null }),
    ...(ready.depends_on && { depends_on: draft.depends_on || null }),
    ...(ready.require_hitl && { require_hitl: draft.require_hitl }),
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
    priority: draft.priority,
    team_id: draft.team_id,
    assignee: draft.assignee,
    provider: draft.provider_override,
    model: draft.model_override,
    reasoning: draft.reasoning_effort,
    tool_preset: draft.tool_preset,
    cost_limit_eur: draft.cost_limit_eur,
    cron_schedule: draft.cron_schedule,
    require_hitl: draft.require_hitl,
    allow_autonomous_hiring: draft.allow_autonomous_hiring,
    decompose: draft.decompose,
  };
}

/** Gleicher Umrechnungsfaktor wie im Backend (`cost_limit_usd` zu `cost_limit_eur`). */
function euroFromLegacyDollar(value: string | undefined): string {
  const dollar = parseEuro(value ?? "");
  return dollar === null ? "" : (dollar * 0.92).toFixed(2).replace(".", ",");
}

export function applyPresetToDraft(current: NewTaskDraft, preset: SavedTaskPreset): NewTaskDraft {
  return {
    ...current,
    title: preset.title ?? current.title,
    body: preset.body ?? current.body,
    priority: normalizePriority(preset.priority ?? current.priority),
    team_id: preset.team_id ?? "",
    assignee: preset.assignee ?? "",
    provider_override: preset.provider ?? "",
    model_override: preset.model ?? "",
    reasoning_effort: preset.reasoning ?? "",
    tool_preset: preset.tool_preset ?? "standard",
    cost_limit_eur: preset.cost_limit_eur ?? euroFromLegacyDollar(preset.cost_limit_usd),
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
