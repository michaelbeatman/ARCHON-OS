import type { ProjectOverviewItem, ProjectsOverviewResponse } from "@/lib/api";

export type ProjectStatus = "in_progress" | "planned" | "completed";
export type ProjectFilter = "all" | ProjectStatus | "archived";

export const STATUS_LABEL: Record<ProjectStatus, string> = { in_progress: "In Arbeit", planned: "Geplant", completed: "Fertig" };

export const PROJECT_FILTERS: ReadonlyArray<{ id: ProjectFilter; label: string }> = [
  { id: "all", label: "Alle" },
  { id: "in_progress", label: STATUS_LABEL.in_progress },
  { id: "planned", label: STATUS_LABEL.planned },
  { id: "completed", label: STATUS_LABEL.completed },
  { id: "archived", label: "Archiv" },
];

export function projectsIn(data: ProjectsOverviewResponse | null, filter: ProjectFilter): ProjectOverviewItem[] {
  if (!data) return [];
  if (filter === "all") return (data.all ?? []).filter((p) => !p.archived);
  return data[filter] ?? [];
}

/** „5 Projekte, 1 im Archiv“ für die Kopfzeile. */
export function projectSummary(data: ProjectsOverviewResponse | null): string {
  if (!data) return "Lade …";
  const active = projectsIn(data, "all").length;
  const archived = projectsIn(data, "archived").length;
  return `${active} ${active === 1 ? "Projekt" : "Projekte"}${archived ? `, ${archived} im Archiv` : ""}`;
}

/** `null` = kein Limit, `undefined` = ungültige Eingabe. */
export function parseLimit(input: string): number | null | undefined {
  const text = input.trim();
  if (!text) return null;
  if (!/^\d+([.,]\d{1,2})?$/.test(text)) return undefined;
  const value = Number(text.replace(",", "."));
  return value > 0 ? value : undefined;
}
