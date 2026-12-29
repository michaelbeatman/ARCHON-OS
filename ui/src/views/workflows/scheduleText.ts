/** Zeitpläne: aus der gespeicherten Zeile ein Formular und ein Satz, und zurück. */

import type { ScheduleSavePayload, WorkflowEvent, WorkflowSchedule } from "./contracts-schedule";
import { cronSentence } from "./cronText.ts";

export type StartKind = "cron" | "watchdog" | "event" | "manual";

export const EVENT_KINDS = [
  { id: "inbox", label: "Neue Nachricht im Eingang", name: "Eingang" },
  { id: "research", label: "Neues Ergebnis im Research Lab", name: "Research Lab" },
  { id: "boardroom", label: "Neuer Beschluss im Boardroom", name: "Boardroom" },
  { id: "calendar", label: "Fälliger Termin im Kalender", name: "Kalender" },
  { id: "approval", label: "Entscheidung über eine Freigabe", name: "Freigabe" },
  { id: "any_event", label: "Jedes Ereignis, auch aus n8n", name: "n8n" },
] as const;

export const SOURCE_NAMES: Record<string, string> = {
  watchdog: "Watchdog",
  inbox: "Eingang",
  research: "Research Lab",
  boardroom: "Boardroom",
  calendar: "Kalender",
  approval: "Freigabe",
  manual: "Von Hand",
  n8n: "n8n",
};

export const sourceName = (source?: string) => SOURCE_NAMES[source ?? ""] ?? (source || "Von Hand");

export interface ScheduleDraft {
  id: string;
  templateId: string;
  title: string;
  kind: StartKind;
  event: string;
  cron: string;
  alsoCron: boolean;
  keyword: string;
  from: string;
  until: string;
  maxRuns: string;
  stopOnError: boolean;
  onlyWhenIdle: boolean;
  webhook: string;
  inputs: string;
  enabled: boolean;
}

export const newDraft = (templateId = "", cron = "0 8 * * 1", inputs: Record<string, string> = {}): ScheduleDraft => ({
  id: "",
  templateId,
  title: "",
  kind: "cron",
  event: "inbox",
  cron,
  alsoCron: false,
  keyword: "",
  from: "",
  until: "",
  maxRuns: "",
  stopOnError: false,
  onlyWhenIdle: false,
  webhook: "",
  inputs: JSON.stringify(inputs, null, 2),
  enabled: true,
});

/** Von Hand heißt: weder Uhrzeit noch Ereignis hinterlegt. */
export function kindOf(schedule: Pick<WorkflowSchedule, "trigger_type" | "cron_expr">): StartKind {
  const type = schedule.trigger_type || "cron";
  if (type === "cron") return schedule.cron_expr?.trim() ? "cron" : "manual";
  return type.includes("watchdog") ? "watchdog" : "event";
}

function localDay(iso?: string): string {
  const date = new Date(iso ?? "");
  if (!iso || Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

const dayStart = (day: string, clock: string) => (day ? new Date(`${day}T${clock}`).toISOString() : "");

export function toDraft(s: WorkflowSchedule): ScheduleDraft {
  const kind = kindOf(s);
  return {
    id: s.id,
    templateId: s.template_id,
    title: s.title === s.template_id ? "" : (s.title ?? ""),
    kind,
    event: kind === "event" ? s.trigger_type! : "inbox",
    cron: s.cron_expr?.trim() || "0 8 * * 1",
    alsoCron: s.trigger_type === "cron_and_watchdog",
    keyword: s.watchdog_keyword ?? "",
    from: localDay(s.start_at),
    until: localDay(s.end_at),
    maxRuns: s.end_condition !== "none" && s.max_runs ? String(s.max_runs) : "",
    stopOnError: s.end_condition === "on_error_stop",
    onlyWhenIdle: s.start_condition === "no_active_run",
    webhook: s.n8n_webhook_url ?? "",
    inputs: JSON.stringify(s.inputs ?? {}, null, 2),
    enabled: s.enabled === true,
  };
}

export function parseObject(raw: string): Record<string, unknown> | null {
  if (!raw.trim()) return {};
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function toPayload(d: ScheduleDraft): ScheduleSavePayload {
  const max = Math.max(0, Math.floor(Number(d.maxRuns) || 0));
  const timed = d.kind === "cron" || (d.kind === "watchdog" && d.alsoCron);
  const type = d.kind === "watchdog" ? (d.alsoCron ? "cron_and_watchdog" : "watchdog") : d.kind === "event" ? d.event : "cron";
  return {
    ...(d.id ? { id: d.id } : {}),
    ...(d.title.trim() ? { title: d.title.trim() } : {}),
    template_id: d.templateId,
    enabled: d.kind !== "manual" && d.enabled,
    trigger_type: type,
    cron_expr: timed ? d.cron.trim() : "",
    start_at: dayStart(d.from, "00:00:00"),
    end_at: dayStart(d.until, "23:59:59"),
    start_condition: d.onlyWhenIdle ? "no_active_run" : "always",
    end_condition: d.stopOnError ? "on_error_stop" : max ? "max_runs" : "none",
    max_runs: max || null,
    watchdog_keyword: d.kind === "cron" || d.kind === "manual" ? "" : d.keyword.trim(),
    n8n_webhook_url: d.webhook.trim(),
    inputs: parseObject(d.inputs) ?? {},
  };
}

export function draftProblem(d: ScheduleDraft): string {
  if (!d.templateId) return "Wähle zuerst einen Ablauf.";
  if (parseObject(d.inputs) === null) return "Die Eingaben sind kein gültiges JSON-Objekt.";
  if (d.maxRuns && !/^\d+$/.test(d.maxRuns.trim())) return "„Höchstens“ braucht eine ganze Zahl.";
  if (d.from && d.until && d.until < d.from) return "Das Ende liegt vor dem Beginn.";
  if (d.webhook.trim() && !/^https?:\/\//.test(d.webhook.trim())) return "Die n8n-Adresse beginnt mit http:// oder https://.";
  return "";
}

export function scheduleSentence(s: WorkflowSchedule): string {
  const kind = kindOf(s);
  if (kind === "manual") return "Startet nur von Hand";
  if (kind === "cron") return cronSentence(s.cron_expr ?? "");
  const words = (s.watchdog_keyword ?? "").split(",").map((w) => w.trim()).filter(Boolean).map((w) => `„${w}“`);
  const about = words.length ? words.join(" oder ") : "";
  if (kind === "watchdog") {
    const text = about ? `Wenn der Watchdog ${about} findet` : "Bei jedem Fund des Watchdogs";
    return s.trigger_type === "cron_and_watchdog" && s.cron_expr ? `${text}, außerdem ${cronSentence(s.cron_expr).replace(/^J/, "j")}` : text;
  }
  const label = EVENT_KINDS.find((e) => e.id === s.trigger_type)?.label ?? "Bei einem Ereignis";
  return about ? `${label} mit ${about}` : label;
}

/** Warum der letzte Versuch nichts gestartet hat; leer, wenn alles in Ordnung ist. */
export function lastProblem(status?: string): string {
  if (!status) return "";
  if (status.startsWith("error")) return "letzter Start fehlgeschlagen";
  return { expired: "Zeitraum abgelaufen", completed_max_runs: "alle Läufe erledigt", skipped_active_run: "zuletzt übersprungen, ein Lauf war noch offen" }[status] ?? "";
}

export const EVENT_STATUS: Record<string, string> = {
  triggered: "Lauf gestartet",
  no_match: "Kein Ablauf passt",
  matched_skipped: "Übersprungen",
  blocked_policy: "Regel blockiert",
  awaiting_hitl: "Wartet auf Freigabe",
  hitl_decision_failed: "Ohne Freigabe blockiert",
  trigger_failed: "Start fehlgeschlagen",
  skipped_loop: "Schon verarbeitet",
  rate_limited: "Zu viele auf einmal",
  circuit_open: "Vorübergehend unterbrochen",
};

export const eventTitle = (e: WorkflowEvent) => {
  const text = e.title || e.summary || e.event_type || "ohne Titel";
  const name = sourceName(e.source);
  return text.toLowerCase().startsWith(name.toLowerCase()) ? text : `${name}: ${text}`;
};
