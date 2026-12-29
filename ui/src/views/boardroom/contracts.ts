/* AI Boardroom contract surface — endpoints, payloads, wire shapes.
 *
 * Every type below was read out of `archon/routers/boardroom.py`; nothing is
 * guessed. Where the backend has no counterpart for something the UI wants to
 * offer, that is called out explicitly instead of inventing a field.
 *
 * No React, no fetching — see `useBoardroomDebate.ts` for the transport.
 */

import type { AgentProfile } from "@/lib/api";
import type { DeskTicket, TradingDeskContext } from "./tradingDeskContracts";

/* -------------------------------------------------------------------------- *
 * Endpoints (consume only — never modify the backend)
 * -------------------------------------------------------------------------- */

export const FRAMEWORKS_API = "/api/boardroom/frameworks";
export const FRAMEWORKS_RESET_API = "/api/boardroom/frameworks/reset";
export const PARSE_ATTACHMENT_API = "/api/boardroom/parse-attachment";
export const STREAM_API = "/api/boardroom/stream";
export const CANCEL_API = "/api/boardroom/cancel";
export const HISTORY_API = "/api/boardroom/history";

export function historyItemApi(itemId: string): string {
  return `${HISTORY_API}/${encodeURIComponent(itemId)}`;
}

/* -------------------------------------------------------------------------- *
 * Request payload — exactly `BoardroomRequest` from `boardroom.py`
 * -------------------------------------------------------------------------- */

/** `BoardroomSlotItem` — one participant seat. */
export interface BoardroomSlotItem {
  role_name: string;
  profile_id: string;
  /** Optional per-slot override of the profile's model. */
  model_id?: string;
  provider?: string;
}

/**
 * `BoardroomRequest`.
 *
 * Note what is deliberately absent: there is no `budget`, `tier` or `cost`
 * field. The backend resolves the model tier server-side (`_verified_tier()`
 * is the SSOT) and truncates prompts by its own budget rule. A "budget stage"
 * therefore cannot be sent. See `BudgetStage` below for how the UI handles it.
 */
export interface BoardroomRequestPayload {
  task: string;
  rounds: number;
  chairman_id?: string;
  /** Only `reasoning_level` is honoured; `chairman_provider`/`_model` are deprecated. */
  reasoning_level?: string;
  framework?: string;
  slots?: BoardroomSlotItem[];
  use_moa?: boolean;
  /** MoA layer config (Paket 3): mirrors `List[dict]`/`dict` in `boardroom.py`;
   *  absent ⇒ backend defaults in `dispatch_boardroom_rounds`. */
  moa_reference_models?: Array<{ model: string; provider?: string; name?: string }>;
  moa_aggregator?: { model: string; provider?: string; name?: string };
  task_id?: string;
  /** Trading Desk only (SPEC §1). Absent ⇒ byte-identical to a normal debate. */
  desk?: TradingDeskContext;
}

/** Mirrors the backend bounds: `rounds: int = Field(2, ge=1, le=6)`. */
export const ROUNDS_MIN = 1;
export const ROUNDS_MAX = 6;
export const ROUNDS_DEFAULT = 2;

/** `reasoning_level` values accepted by the legacy UI and the dispatcher. */
export const REASONING_LEVELS = [
  { value: "profile", labelKey: "ui.boardroom.reasoning_profile", fallback: "Profil" },
  { value: "off", labelKey: "ui.boardroom.reasoning_off", fallback: "Aus (Off)" },
  { value: "minimal", labelKey: "ui.boardroom.reasoning_minimal", fallback: "Minimal" },
  { value: "low", labelKey: "ui.boardroom.reasoning_low", fallback: "Niedrig" },
  { value: "medium", labelKey: "ui.boardroom.reasoning_medium", fallback: "Mittel" },
  { value: "high", labelKey: "ui.boardroom.reasoning_high", fallback: "Hoch" },
  { value: "max", labelKey: "ui.boardroom.reasoning_max", fallback: "Maximum" },
] as const;

/**
 * Budget stage shown in the setup form.
 *
 * CONTRACT GAP: `BoardroomRequest` has no budget/tier field — the model tier
 * is verified server-side and the prompt budget is applied by the backend.
 * Rather than inventing a payload field the router would drop, the stage is a
 * *UI preset* that only presets `reasoning_level` and `rounds`. `balanced`
 * changes nothing and is the default, so an untouched form sends exactly the
 * backend defaults.
 */
export type BudgetStage = "free" | "cheap" | "balanced" | "premium";

export interface BudgetPreset {
  id: BudgetStage;
  labelKey: string;
  fallback: string;
  hintKey: string;
  hintFallback: string;
  reasoning: string;
  rounds: number;
}

export const BUDGET_PRESETS: ReadonlyArray<BudgetPreset> = [
  {
    id: "free",
    labelKey: "view.boardroom.budget_free",
    fallback: "Sparsam",
    hintKey: "view.boardroom.budget_free_hint",
    hintFallback: "Kurze Debatte, kein zusätzliches Reasoning. Kein Kosteneffekt am Backend — nur Presets.",
    reasoning: "off",
    rounds: 1,
  },
  {
    id: "cheap",
    labelKey: "view.boardroom.budget_cheap",
    fallback: "Günstig",
    hintKey: "view.boardroom.budget_cheap_hint",
    hintFallback: "Eine Runde, minimales Reasoning.",
    reasoning: "minimal",
    rounds: 1,
  },
  {
    id: "balanced",
    labelKey: "view.boardroom.budget_balanced",
    fallback: "Ausgewogen",
    hintKey: "view.boardroom.budget_balanced_hint",
    hintFallback: "Backend-Standard: zwei Runden, Reasoning aus dem Profil.",
    reasoning: "profile",
    rounds: ROUNDS_DEFAULT,
  },
  {
    id: "premium",
    labelKey: "view.boardroom.budget_premium",
    fallback: "Gründlich",
    hintKey: "view.boardroom.budget_premium_hint",
    hintFallback: "Drei Runden mit hohem Reasoning — längste und teuerste Variante.",
    reasoning: "high",
    rounds: 3,
  },
];

/* -------------------------------------------------------------------------- *
 * Frameworks — `Dict[category, Dict[frameworkName, promptText]]`
 * -------------------------------------------------------------------------- */

export type FrameworkMap = Record<string, Record<string, string>>;

export interface FrameworkOption {
  /** `category\u0000name` — keys the native `<option>` without relying on index. */
  key: string;
  category: string;
  name: string;
  prompt: string;
}

/** Flattens the nested map into the picker's flat option list. */
export function toFrameworkOptions(map: FrameworkMap): FrameworkOption[] {
  const out: FrameworkOption[] = [];
  for (const category of Object.keys(map)) {
    const group = map[category];
    if (!group || typeof group !== "object") continue;
    for (const name of Object.keys(group)) {
      const prompt = group[name];
      if (typeof prompt !== "string") continue;
      out.push({ key: `${category}\u0000${name}`, category, name, prompt });
    }
  }
  return out;
}

/* -------------------------------------------------------------------------- *
 * Attachment — `POST /api/boardroom/parse-attachment`
 * -------------------------------------------------------------------------- */

export interface ParsedAttachment {
  filename: string;
  size?: number;
  text: string;
  is_truncated?: boolean;
}

/** Server cap in `parse_attachment`; checked client-side for early feedback. */
export const ATTACHMENT_MAX_BYTES = 25 * 1024 * 1024;
/** Server truncates the prompt text at 30000 characters. */
export const ATTACHMENT_MAX_CHARS = 30_000;

/* -------------------------------------------------------------------------- *
 * Live debate — SSE frames from `/api/boardroom/stream`
 * -------------------------------------------------------------------------- *
 *
 * Wire format (identical producer helper to the chat stream):
 *
 *     "data: " + json.dumps(ev, ensure_ascii=False) + "\n\n"
 *
 * one frame per line, so the shared line buffer applies unchanged. Frame types
 * were read from `archon/core/dispatcher_frameworks.py` + `core_dispatcher.py`:
 *
 * | type             | payload                                                     |
 * |------------------|-------------------------------------------------------------|
 * | `start`          | task, framework, chairman, max_rounds                        |
 * | `round_start`    | round, max_rounds                                            |
 * | `agent_response` | round, agent_id, agent_name, role, model, tier, content      |
 * | `critique`       | agent_id, agent_name, role, tier, content                    |
 * | `critique_error` | content                                                      |
 * | `consensus_reached` | round, content, yes_votes, total_votes, required_votes, verdict, evidence |
 * | `no_consensus`   | round, verdict, veto_by, content                             |
 * | `moa_start` / `moa_ref_done` | partial metadata                              |
 * | `done`           | transcript, synthesis, consensus_status, consensus_verdict,  |
 * |                  | consensus_reached, veto_by, critique, is_final_decision, evidence |
 * |                  | + `desk_ticket` (desk runs only)                               |
 * | `error`          | content — e.g. "Keine aktiven Agenten …"                     |
 * | `cancelled`      | content, cancel_reason, decision_status, round               |
 *
 * Desk runs add `desk` to the `start` frame — see `tradingDeskContracts.ts`.
 */

/** One rendered turn in the live feed. */
export interface BoardroomTurn {
  id: string;
  kind: "agent" | "critique" | "consensus" | "no_consensus" | "system" | "error";
  round?: number;
  /** ISO time at which the frame reached the client (set in `stream.ts`). */
  receivedAt?: string;
  agentId?: string;
  agentName?: string;
  role?: string;
  model?: string;
  tier?: string;
  content: string;
  /** `consensus_reached` only. */
  yesVotes?: number;
  totalVotes?: number;
  requiredVotes?: number;
  verdict?: string;
  vetoBy?: string;
}

/** Terminal outcome of the debate, from the `done` frame. */
export interface BoardroomResult {
  transcript?: string;
  synthesis?: string;
  consensusStatus?: string;
  consensusVerdict?: string;
  consensusReached?: boolean;
  vetoBy?: string;
  critique?: string;
  isFinalDecision?: boolean;
  /** `desk_ticket` of the `done` frame — present for desk runs only. */
  deskTicket?: DeskTicket;
}

/* -------------------------------------------------------------------------- *
 * History — `GET /api/boardroom/history` returns a *bare array*, newest first
 * -------------------------------------------------------------------------- */

export type DecisionStatus = "approved" | "no_consensus" | "cancelled" | "incomplete" | string;

/** One `boardroom_history.json` entry (`save_boardroom_history_item`). */
export interface BoardroomHistoryItem {
  id: string;
  timestamp?: string;
  date_display?: string;
  task?: string;
  framework?: string;
  chairman?: string;
  use_moa?: boolean;
  rounds?: number;
  status?: string;
  consensus_status?: string;
  consensus_verdict?: string;
  decision_status?: DecisionStatus;
  requires_human_gate?: boolean;
  slots_count?: number;
  slots?: Array<{ name?: string; role?: string; model?: string }>;
  transcript?: string;
  synthesis?: string;
  cancel_reason?: string;
  /** Set by `DELETE` — the entry is tombstoned, not physically removed. */
  redacted?: boolean;
  redacted_at?: string;
  [key: string]: unknown;
}

/** Badge tone per decision status. */
export function decisionTone(
  status: DecisionStatus | undefined,
): "success" | "danger" | "warning" | "neutral" {
  switch ((status ?? "").toLowerCase()) {
    case "approved":
      return "success";
    case "no_consensus":
      return "danger";
    case "cancelled":
      return "warning";
    default:
      return "neutral";
  }
}

/** A redacted entry has had task/transcript/synthesis/slots removed. */
export function isRedacted(item: BoardroomHistoryItem): boolean {
  return item.redacted === true;
}

/** Minimal shape of the i18n `t` function; keeps contract modules React-free. */
export type TranslateFn = (key: string, fallback?: string, params?: Record<string, string | number>) => string;

/* -------------------------------------------------------------------------- *
 * Participant selection
 * -------------------------------------------------------------------------- */

export interface ParticipantOption {
  id: string;
  name: string;
  role: string;
  category?: string;
  provider?: string;
  model?: string;
  avatar?: string;
}

/** Maps `GET /api/hermes/profiles` to the slot picker's options. */
export function toParticipantOptions(profiles: ReadonlyArray<AgentProfile>): ParticipantOption[] {
  const out: ParticipantOption[] = [];
  for (const profile of profiles) {
    const id = typeof profile.id === "string" ? profile.id.trim() : "";
    if (!id) continue;
    out.push({
      id,
      name: profile.person_name || profile.name || id,
      role: profile.callsign || profile.category || id,
      category: profile.category,
      provider: profile.provider,
      model: profile.model,
      avatar: typeof profile.avatar === "string" ? profile.avatar : undefined,
    });
  }
  return out;
}

export const PROFILES_API = "/api/hermes/profiles";

/* -------------------------------------------------------------------------- *
 * Timeouts / error mapping
 * -------------------------------------------------------------------------- */

export const FRAMEWORKS_TIMEOUT_MS = 20_000;
export const HISTORY_TIMEOUT_MS = 30_000;
export const PROFILES_TIMEOUT_MS = 20_000;
export const PARSE_TIMEOUT_MS = 120_000;

/**
 * Human-readable reason for an HTTP failure on a boardroom endpoint.
 *
 * - 401: session expired
 * - 403: viewer role — the router rejects viewer writes
 * - 503: `require_admin_or_503` — the admin role is missing. This is a normal,
 *   user-facing state on the whole live-debate path, not an edge case.
 * - 404: history item gone
 * - 413: attachment over the 25 MB cap
 */
export type BoardroomErrorKind = "auth" | "forbidden" | "admin" | "notfound" | "toolarge" | "network" | "unknown";

export interface BoardroomError {
  kind: BoardroomErrorKind;
  status: number;
  message: string;
}

export function classifyStatus(status: number): BoardroomErrorKind {
  if (status === 401) return "auth";
  if (status === 403) return "forbidden";
  if (status === 404) return "notfound";
  if (status === 413) return "toolarge";
  if (status === 503) return "admin";
  return "unknown";
}

/** Frames whose `content` starts like this are Zero-Egress blocks. */
export const ZERO_EGRESS_MARKER = "[Zero-Egress";
