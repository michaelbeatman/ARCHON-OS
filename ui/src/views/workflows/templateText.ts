/** Texte rund um Vorlagen: ruhige Titel, Gruppen, Schritte und Kosten. */

import type { TemplateInput, WorkflowRunSummary, WorkflowTemplate } from "./contracts";
import { cronSentence } from "./cronText.ts";

export const DEFAULT_BUDGET_EUR = 1;

/** „01. B2B Lead-Scraping -> Enrichment“ wird „B2B Lead-Scraping → Enrichment“. */
export function cleanTitle(tpl: Pick<WorkflowTemplate, "id" | "title">): string {
  return (tpl.title || tpl.id).replace(/^\d{1,2}\.\s+/, "").replace(/\s*->\s*/g, " → ").trim();
}

/** Hauptname für die Karte; der Weg dahinter steht in der Beschreibung. */
export function shortTitle(tpl: Pick<WorkflowTemplate, "id" | "title">): string {
  const title = cleanTitle(tpl);
  const head = title.split(/:\s| \(/)[0]!;
  return title.length > 44 && head.length >= 8 && !head.includes(" → ") ? head : title;
}

export const TEMPLATE_GROUPS = [
  { id: "marketing", label: "Marketing", match: /marketing|content|agentur/i },
  { id: "shop", label: "Handel & Produkte", match: /commerce|dropshipping|produkte|saas/i },
  { id: "strategy", label: "Strategie", match: /strateg|fuehrung|führung|monitoring|immobil/i },
  { id: "tech", label: "Technik", match: /engineering|technik/i },
  { id: "sales", label: "Vertrieb", match: /vertrieb|crm|akquise/i },
  { id: "office", label: "Büro", match: /.*/ },
] as const;

export function groupOfTemplate(tpl: WorkflowTemplate): string {
  if (tpl.builtin !== true && !tpl.overrides_builtin) return "own";
  return TEMPLATE_GROUPS.find((g) => g.match.test(tpl.category ?? ""))!.id;
}

export function gateCount(tpl: WorkflowTemplate): number {
  return (tpl.nodes ?? []).filter((n) => n.type === "gate" || n.require_hitl === true).length;
}

export function stepsText(tpl: WorkflowTemplate): string {
  const steps = tpl.nodes?.length ?? 0;
  const gates = gateCount(tpl);
  const start = steps === 1 ? "1 Schritt" : `${steps} Schritte`;
  if (gates === 0) return `${start}, läuft ohne Freigabe durch`;
  return `${start}, ${gates === 1 ? "einer davon wartet" : `${gates} davon warten`} auf deine Freigabe`;
}

const euro = (value: number) =>
  `${value.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: value > 0 && value < 0.01 ? 4 : 2 })} €`;

export interface CostHint {
  /** Kurz für die Karte, leer, wenn es nur die allgemeine Grenze gibt. */
  chip: string;
  text: string;
}

/** Frühere Läufe schlagen die Angabe in der Beschreibung, diese die Kostengrenze. */
export function costHint(tpl: WorkflowTemplate, runs: ReadonlyArray<WorkflowRunSummary>): CostHint {
  const limit = `Hält bei höchstens ${euro(tpl.max_budget_eur ?? DEFAULT_BUDGET_EUR)} an.`;
  const done = runs.filter((r) => r.workflow_id === tpl.id && r.status === "completed" && (r.total_cost_eur ?? 0) > 0);
  if (done.length) {
    const average = done.reduce((sum, r) => sum + (r.total_cost_eur ?? 0), 0) / done.length;
    return { chip: `zuletzt etwa ${euro(average)}`, text: `Hat bisher im Schnitt ${euro(average)} gekostet. ${limit}` };
  }
  const named = /etwa (\d+(?:,\d+)?)\s*(?:EUR|€|Euro)/i.exec(tpl.description ?? "")?.[1];
  if (named) return { chip: `etwa ${named} €`, text: `Kostet etwa ${named} €. ${limit}` };
  return { chip: "", text: `Noch nicht gelaufen, Kosten unbekannt. ${limit}` };
}

export function templateChips(tpl: WorkflowTemplate, runs: ReadonlyArray<WorkflowRunSummary>): string[] {
  const gates = gateCount(tpl);
  const cost = costHint(tpl, runs).chip;
  const schedule = tpl.schedule_hint ? cronSentence(tpl.schedule_hint) : "";
  const chips = [gates ? (gates === 1 ? "1 Freigabe" : `${gates} Freigaben`) : "", schedule, cost, tpl.overrides_builtin ? "angepasst" : ""];
  return chips.filter(Boolean);
}

/** Startfragen einer Vorlage; ohne eigene Angabe wird nur nach dem Thema gefragt. */
export function startQuestions(tpl: WorkflowTemplate): Array<TemplateInput & { key: string; label: string }> {
  const rows = (tpl.inputs ?? []).filter((row) => row && (row.key || row.label));
  if (rows.length === 0) return [{ key: "topic", label: "Thema", default: "" }];
  return rows.map((row, index) => ({
    ...row,
    key: row.key || `input_${index + 1}`,
    label: row.label === "Thema / Ziel" ? "Thema" : row.label || row.key || `Angabe ${index + 1}`,
  }));
}

export function startValues(tpl: WorkflowTemplate): Record<string, string> {
  return Object.fromEntries(startQuestions(tpl).map((row) => [row.key, row.default === undefined || row.default === null ? "" : String(row.default)]));
}
