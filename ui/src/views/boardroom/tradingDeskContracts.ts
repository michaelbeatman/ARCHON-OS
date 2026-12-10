/* Trading Desk wire contract — request block, `start` frame block, `done` ticket.
 *
 * Every shape below was read out of the Trading Desk SPEC (§1, §4a, §4b, §5,
 * §7); nothing is guessed. The desk has NO HTTP route of its own: it rides on
 * `/api/boardroom/stream` and `/api/boardroom/history`.
 *
 * No React, no fetching. The roster labels are NOT duplicated here — they
 * arrive in the `start` frame's `desk.roster` and are rendered verbatim.
 */

import { BUDGET_PRESETS, type BudgetPreset, type BudgetStage, type TranslateFn } from "./contracts";

/* -------------------------------------------------------------------------- *
 * Request — `TradingDeskContext` (nested model, `extra="forbid"`)
 * -------------------------------------------------------------------------- */

export const DESK_PRESET = "trading_desk";

export type DeskTimeframe = "5m" | "15m" | "1h" | "4h" | "1d";
export type DeskMode = "paper_analysis" | "scenario_stress_test";

export const DESK_TIMEFRAMES: ReadonlyArray<DeskTimeframe> = ["5m", "15m", "1h", "4h", "1d"];

export const DESK_MODES = [
  {
    value: "paper_analysis",
    labelKey: "ui.boardroom.desk_mode_paper",
    fallback: "Paper-Analyse",
  },
  {
    value: "scenario_stress_test",
    labelKey: "ui.boardroom.desk_mode_scenario",
    fallback: "Szenario-Stresstest",
  },
] as const;

/** Identical to the server rule: 1–24 chars of letters, digits and `. / : _ -`. */
export const DESK_TICKER_PATTERN = "^[A-Za-z0-9./:_-]+$";
export const DESK_TICKER_MIN = 1;
export const DESK_TICKER_MAX = 24;
export const DESK_NOTE_MAX = 2000;
/** Server cap: `len(agents) * rounds <= 12` with 6 seats. */
export const DESK_ROUNDS_MAX = 2;

/** `desk` block of `BoardroomRequest`. The schema cannot express an order. */
export interface TradingDeskContext {
  ticker: string;
  timeframe: DeskTimeframe;
  mode: DeskMode;
  note?: string;
}

/* -------------------------------------------------------------------------- *
 * Budget presets — SPEC §7 (shared presets with rounds clamped to 2)
 * -------------------------------------------------------------------------- */

export interface DeskBudgetPreset extends BudgetPreset {
  id: BudgetStage;
}

/** Presets without `id` — the id is the map key, added by `deskBudgetPreset`. */
type DeskBudgetSeed = Omit<DeskBudgetPreset, "id">;

/** Only the desk hint text differs from the shared preset; the rest is derived. */
const DESK_BUDGET_HINTS: Record<BudgetStage, Pick<DeskBudgetSeed, "hintKey" | "hintFallback">> = {
  free: {
    hintKey: "ui.boardroom.desk_budget_free_hint",
    hintFallback: "Eine Runde, kein zusätzliches Reasoning.",
  },
  cheap: {
    hintKey: "ui.boardroom.desk_budget_cheap_hint",
    hintFallback: "Eine Runde, minimales Reasoning.",
  },
  balanced: {
    hintKey: "ui.boardroom.desk_budget_balanced_hint",
    hintFallback: "Zwei Runden, Reasoning aus dem Profil.",
  },
  premium: {
    hintKey: "ui.boardroom.desk_budget_premium_hint",
    hintFallback: "Zwei Runden mit hohem Reasoning — beim Desk auf zwei Runden begrenzt.",
  },
};

/**
 * The shared presets with the desk clamp applied — no second copy of
 * `labelKey`/`reasoning`/`rounds` (SPEC §7: rounds ≤ 2, `premium` 3 → 2).
 */
const BUDGET_BY_ID = Object.fromEntries(
  BUDGET_PRESETS.map(({ id, ...preset }) => [
    id,
    { ...preset, rounds: Math.min(preset.rounds, DESK_ROUNDS_MAX), ...DESK_BUDGET_HINTS[id] },
  ]),
) as Record<BudgetStage, DeskBudgetSeed>;

export const DESK_BUDGET_PRESETS: ReadonlyArray<DeskBudgetPreset> = [
  deskBudgetPreset("free"),
  deskBudgetPreset("cheap"),
  deskBudgetPreset("balanced"),
  deskBudgetPreset("premium"),
];

export function deskBudgetPreset(id: BudgetStage): DeskBudgetPreset {
  return { ...BUDGET_BY_ID[id], id };
}

/* -------------------------------------------------------------------------- *
 * `start` frame — extra key `desk` (SPEC §4a)
 * -------------------------------------------------------------------------- */

export const DESK_SEATS = ["lead", "orderflow", "news", "execution", "risk", "skeptic"] as const;
export type DeskSeat = (typeof DESK_SEATS)[number];

export interface DeskRosterEntry {
  seat: string;
  label: string;
  agent_id: string;
  agent_name: string;
  profile_id: string;
  has_veto: boolean;
}

export interface DeskStartBlock {
  preset: string;
  paper_only: boolean;
  /** Server-authored honesty statement (SPEC §4a) — authoritative over UI copy. */
  disclaimer: string;
  ticker: string;
  timeframe: string;
  mode: string;
  data_source: string;
  roster: DeskRosterEntry[];
}

/* -------------------------------------------------------------------------- *
 * `done` frame — extra key `desk_ticket` (SPEC §4b)
 * -------------------------------------------------------------------------- */

export type DeskTicketStatus = "ok" | "unparsed";
export type DeskDecision = "GO_PAPER" | "WATCHLIST" | "NO_TRADE";
export type DeskBias = "long" | "short" | "no_trade";

/** Badge tone for `desk_ticket.decision` — the single source for both cards. */
export function deskDecisionTone(decision: string | null | undefined): "success" | "warning" | "neutral" {
  if (decision === "GO_PAPER") return "success";
  if (decision === "WATCHLIST") return "warning";
  return "neutral";
}

/** Localised label for `desk_ticket.decision`, or `null` when there is none. */
export function deskDecisionLabel(decision: string | null | undefined, t: TranslateFn): string | null {
  if (decision === "GO_PAPER") return t("ui.boardroom.desk_decision_go", "GO (Paper)");
  if (decision === "WATCHLIST") return t("ui.boardroom.desk_decision_watchlist", "Watchlist");
  if (decision === "NO_TRADE") return t("ui.boardroom.desk_decision_no_trade", "No Trade");
  return null;
}

export interface DeskTicket {
  status: DeskTicketStatus;
  decision: DeskDecision;
  bias: DeskBias | null;
  entry_zone: [number, number] | null;
  invalidation: number | null;
  targets: number[];
  rr_model: number | null;
  rr_computed: number | null;
  rr_consistent: boolean | null;
  confidence: number | null;
  risk_score: number | null;
  skeptic_objections: string[];
  skeptic_veto: boolean;
  consensus_status: string;
  execution: string;
  provenance: string;
}

/* -------------------------------------------------------------------------- *
 * Defensive readers — history entries and frames are untrusted JSON
 * -------------------------------------------------------------------------- */

function rec(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** A finite number or `null` — never a coerced or default value. */
function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function bool(value: unknown, fallback = false): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
}

function oneOf<T extends string>(value: unknown, allowed: ReadonlyArray<T>): T | null {
  return typeof value === "string" && (allowed as ReadonlyArray<string>).includes(value) ? (value as T) : null;
}

const DECISIONS: ReadonlyArray<DeskDecision> = ["GO_PAPER", "WATCHLIST", "NO_TRADE"];
const BIASES: ReadonlyArray<DeskBias> = ["long", "short", "no_trade"];

/** `desk.roster` entry as sent; entries without a seat or agent id are dropped. */
function parseRosterEntry(value: unknown): DeskRosterEntry | null {
  const row = rec(value);
  if (!row) return null;
  const seat = str(row.seat);
  const agentId = str(row.agent_id);
  if (!seat || !agentId) return null;
  return {
    seat,
    label: str(row.label),
    agent_id: agentId,
    agent_name: str(row.agent_name),
    profile_id: str(row.profile_id),
    has_veto: bool(row.has_veto),
  };
}

/** `desk` block of the `start` frame, or `null` when it is not a desk block. */
export function parseDeskStart(value: unknown): DeskStartBlock | null {
  const block = rec(value);
  if (!block || !Array.isArray(block.roster)) return null;
  return {
    preset: str(block.preset),
    paper_only: bool(block.paper_only, true),
    disclaimer: str(block.disclaimer),
    ticker: str(block.ticker),
    timeframe: str(block.timeframe),
    mode: str(block.mode),
    data_source: str(block.data_source),
    roster: block.roster.map(parseRosterEntry).filter((entry): entry is DeskRosterEntry => entry !== null),
  };
}

/**
 * `desk_ticket` as sent. Returns `null` when the value is not a ticket (e.g. a
 * redacted history entry) or carries an unknown status/decision — the caller
 * then shows "no ticket" instead of a half-filled card.
 */
export function parseDeskTicket(value: unknown): DeskTicket | null {
  const row = rec(value);
  if (!row) return null;
  const status = oneOf(row.status, ["ok", "unparsed"] as const);
  if (!status) return null;
  const decision = oneOf(row.decision, DECISIONS);
  if (!decision) return null;
  const rawZone = Array.isArray(row.entry_zone) && row.entry_zone.length === 2
    ? row.entry_zone.map(num)
    : null;
  const zoneLow = rawZone ? rawZone[0] : null;
  const zoneHigh = rawZone ? rawZone[1] : null;
  return {
    status,
    decision,
    bias: oneOf(row.bias, BIASES),
    entry_zone:
      typeof zoneLow === "number" && typeof zoneHigh === "number" ? [zoneLow, zoneHigh] : null,
    invalidation: num(row.invalidation),
    targets: Array.isArray(row.targets)
      ? row.targets.map(num).filter((entry): entry is number => entry !== null)
      : [],
    rr_model: num(row.rr_model),
    rr_computed: num(row.rr_computed),
    rr_consistent: typeof row.rr_consistent === "boolean" ? row.rr_consistent : null,
    confidence: num(row.confidence),
    risk_score: num(row.risk_score),
    skeptic_objections: stringList(row.skeptic_objections),
    skeptic_veto: bool(row.skeptic_veto),
    consensus_status: str(row.consensus_status),
    execution: str(row.execution),
    provenance: str(row.provenance),
  };
}

/** `desk` block of a history entry (SPEC §5: ticker, timeframe, mode). */
export function parseDeskHistoryContext(value: unknown): { ticker: string; timeframe: string; mode: string } | null {
  const block = rec(value);
  if (!block) return null;
  const context = { ticker: str(block.ticker), timeframe: str(block.timeframe), mode: str(block.mode) };
  return context.ticker || context.timeframe || context.mode ? context : null;
}

/** History entries of the desk, including redacted tombstones. */
export function isDeskHistoryItem(item: { [key: string]: unknown }): boolean {
  return item.desk_preset === DESK_PRESET;
}

/* -------------------------------------------------------------------------- *
 * Client-side validation (mirrors the server rules for early feedback)
 * -------------------------------------------------------------------------- */

export type DeskTickerError = "required" | "invalid" | "too_long" | null;

export function validateDeskTicker(ticker: string): DeskTickerError {
  if (ticker.length < DESK_TICKER_MIN) return "required";
  if (ticker.length > DESK_TICKER_MAX) return "too_long";
  if (!new RegExp(DESK_TICKER_PATTERN).test(ticker)) return "invalid";
  return null;
}
