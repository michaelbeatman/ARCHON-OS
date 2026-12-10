/* SSE decoding for `POST /api/boardroom/stream` — pure functions, no React.
 *
 * The producer is the same helper pattern as the chat stream:
 *
 *     "data: " + json.dumps(ev, ensure_ascii=False) + "\n\n"
 *
 * so the wire format is line-delimited and the shared `createLineBuffer` /
 * `parseDataLine` from `@/views/chat/streamParser` apply unchanged. Only the
 * *frame vocabulary* differs, which lives here.
 */

import { createLineBuffer, parseDataLine, type StreamFrame } from "@/views/chat/streamParser";
import { ZERO_EGRESS_MARKER, type BoardroomResult, type BoardroomTurn } from "./contracts";
import { parseDeskStart, parseDeskTicket, type DeskStartBlock } from "./tradingDeskContracts";

/** Extra fields the boardroom frames carry on top of the shared shape. */
export interface BoardroomFrame extends StreamFrame {
  round?: number;
  max_rounds?: number;
  agent_id?: string;
  agent_name?: string;
  role?: string;
  tier?: string;

  // start (desk runs only) / done (desk runs only) — read via tradingDeskContracts
  desk?: unknown;
  desk_ticket?: unknown;

  // consensus_reached / no_consensus
  yes_votes?: number;
  total_votes?: number;
  required_votes?: number;
  verdict?: string;
  evidence?: unknown;
  veto_by?: string;

  // done
  transcript?: string;
  synthesis?: string;
  consensus_status?: string;
  consensus_verdict?: string;
  consensus_reached?: boolean;
  critique?: string;
  critique_error?: unknown;
  is_final_decision?: boolean;

  // cancelled
  cancel_reason?: string;
  decision_status?: string;

  // start
  chairman?: string;
  framework?: string;
}

/** What the caller observes while consuming the stream. */
export type BoardroomSignal =
  | { kind: "start"; task?: string; framework?: string; chairman?: string; maxRounds?: number; desk: DeskStartBlock | null }
  | { kind: "round_start"; round: number; maxRounds?: number }
  | { kind: "turn"; turn: BoardroomTurn }
  | { kind: "done"; result: BoardroomResult }
  | { kind: "cancelled"; content: string; reason?: string }
  | { kind: "error"; content: string; zeroEgress: boolean }
  | { kind: "noise" };

let turnSeq = 0;

function nextTurnId(prefix: string): string {
  turnSeq += 1;
  return `${prefix}-${turnSeq}`;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function num(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** Maps one decoded frame to a signal. Unknown types become `noise`. */
export function frameToSignal(frame: BoardroomFrame): BoardroomSignal {
  switch (frame.type) {
    case "start":
      return {
        kind: "start",
        task: text(frame.task) || undefined,
        framework: text(frame.framework) || undefined,
        chairman: text(frame.chairman) || undefined,
        maxRounds: num(frame.max_rounds),
        desk: parseDeskStart(frame.desk),
      };

    case "round_start":
      return {
        kind: "round_start",
        round: num(frame.round) ?? 1,
        maxRounds: num(frame.max_rounds),
      };

    case "agent_response":
      return {
        kind: "turn",
        turn: {
          id: nextTurnId("agent"),
          kind: "agent",
          round: num(frame.round),
          agentId: text(frame.agent_id) || undefined,
          agentName: text(frame.agent_name) || text(frame.agent_id) || undefined,
          role: text(frame.role) || undefined,
          model: text(frame.model) || undefined,
          tier: text(frame.tier) || undefined,
          content: text(frame.content),
        },
      };

    case "critique":
      return {
        kind: "turn",
        turn: {
          id: nextTurnId("critic"),
          kind: "critique",
          round: num(frame.round),
          agentId: text(frame.agent_id) || "boardroom-critic",
          agentName: text(frame.agent_name) || "Adversarial Reviewer",
          role: text(frame.role) || undefined,
          tier: text(frame.tier) || undefined,
          content: text(frame.content),
        },
      };

    case "critique_error":
      return {
        kind: "turn",
        turn: {
          id: nextTurnId("critic-err"),
          kind: "system",
          agentName: "Adversarial Reviewer",
          content: text(frame.content) || "Kritik konnte nicht erzeugt werden.",
        },
      };

    case "consensus_reached":
      return {
        kind: "turn",
        turn: {
          id: nextTurnId("consensus"),
          kind: "consensus",
          round: num(frame.round),
          content: text(frame.content),
          yesVotes: num(frame.yes_votes),
          totalVotes: num(frame.total_votes),
          requiredVotes: num(frame.required_votes),
          verdict: text(frame.verdict) || "CONSENSUS",
        },
      };

    case "no_consensus":
      return {
        kind: "turn",
        turn: {
          id: nextTurnId("no-consensus"),
          kind: "no_consensus",
          round: num(frame.round),
          content: text(frame.content),
          verdict: text(frame.verdict) || "NO_CONSENSUS",
          vetoBy: text(frame.veto_by) || undefined,
        },
      };

    case "done":
      return {
        kind: "done",
        result: {
          transcript: text(frame.transcript) || undefined,
          synthesis: text(frame.synthesis) || undefined,
          consensusStatus: text(frame.consensus_status) || undefined,
          consensusVerdict: text(frame.consensus_verdict) || undefined,
          consensusReached:
            typeof frame.consensus_reached === "boolean" ? frame.consensus_reached : undefined,
          vetoBy: text(frame.veto_by) || undefined,
          critique: text(frame.critique) || undefined,
          isFinalDecision:
            typeof frame.is_final_decision === "boolean" ? frame.is_final_decision : undefined,
          deskTicket: parseDeskTicket(frame.desk_ticket) ?? undefined,
        },
      };

    case "cancelled":
      return {
        kind: "cancelled",
        content: text(frame.content) || "Debatte abgebrochen.",
        reason: text(frame.cancel_reason) || undefined,
      };

    case "error": {
      const content = text(frame.content) || text(frame.error) || "Unbekannter Fehler.";
      return {
        kind: "error",
        content,
        zeroEgress: content.trim().startsWith(ZERO_EGRESS_MARKER),
      };
    }

    // `moa_start` / `moa_ref_done` carry progress metadata only; the
    // participant turns arrive as `agent_response` regardless of MoA.
    default:
      return { kind: "noise" };
  }
}

/** Decoded lines → signals. Non-`data:` lines and bad JSON are dropped. */
export function linesToSignals(lines: ReadonlyArray<string>): BoardroomSignal[] {
  const out: BoardroomSignal[] = [];
  for (const line of lines) {
    const frame = parseDataLine(line) as BoardroomFrame | null;
    if (!frame) continue;
    const signal = frameToSignal(frame);
    if (signal.kind === "noise") continue;
    // Arrival time for every turn kind, stamped once here.
    if (signal.kind === "turn") signal.turn.receivedAt = new Date().toISOString();
    out.push(signal);
  }
  return out;
}

/** Re-exported so the transport hook depends on one module. */
export { createLineBuffer };
