/* Live-debate transport for the AI Boardroom.
 *
 * Two distinct stop paths, because the backend offers only one of them:
 *
 * 1. `stop()` — aborts *this* debate via `AbortController` on the streaming
 *    fetch. This is the normal user action.
 * 2. `killSwitch()` — `POST /api/boardroom/cancel`. CONTRACT: that route takes
 *    **no body**; it is a global admin kill-switch that calls
 *    `cancel_and_reset_scope("boardroom", reason="global_kill_switch")` and
 *    stops *every* running debate process-wide. It is therefore surfaced
 *    separately and labelled as such, never wired to the normal stop button.
 *
 * `/api/boardroom/stream` itself requires the admin role (`require_admin_or_503`),
 * so a 503 here is an expected, user-facing state.
 */

import { useCallback, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { createLineBuffer } from "@/views/chat/streamParser";
import {
  CANCEL_API,
  STREAM_API,
  classifyStatus,
  type BoardroomError,
  type BoardroomRequestPayload,
  type BoardroomResult,
  type BoardroomTurn,
} from "./contracts";
import type { DeskStartBlock } from "./tradingDeskContracts";
import { linesToSignals } from "./stream";

export type DebatePhase = "idle" | "running" | "done" | "cancelled" | "error";

export interface DebateState {
  phase: DebatePhase;
  turns: BoardroomTurn[];
  result: BoardroomResult | null;
  error: BoardroomError | null;
  /** Banner-style warnings that must not masquerade as a verdict. */
  warning: string | null;
  /** History id echoed by the backend when the run was archived. */
  historyId: string | null;
  round: number;
  maxRounds: number | null;
  task: string | null;
  framework: string | null;
  chairman: string | null;
  /** `desk` block of the `start` frame — `null` for a normal debate. */
  desk: DeskStartBlock | null;
}

const INITIAL: DebateState = {
  phase: "idle",
  turns: [],
  result: null,
  error: null,
  warning: null,
  historyId: null,
  round: 0,
  maxRounds: null,
  task: null,
  framework: null,
  chairman: null,
  desk: null,
};

function toBoardroomError(err: unknown): BoardroomError {
  if (err instanceof ApiError) {
    return { kind: classifyStatus(err.status), status: err.status, message: err.message };
  }
  if (err instanceof DOMException && err.name === "AbortError") {
    return { kind: "network", status: 0, message: "Anfrage abgebrochen." };
  }
  const message = err instanceof Error ? err.message : "Unbekannter Netzwerkfehler.";
  return { kind: "network", status: 0, message };
}

export interface UseBoardroomDebate {
  state: DebateState;
  isRunning: boolean;
  start: (payload: BoardroomRequestPayload) => Promise<void>;
  stop: () => void;
  killSwitch: () => Promise<{ ok: boolean; message: string }>;
  reset: () => void;
}

export function useBoardroomDebate(): UseBoardroomDebate {
  const [state, setState] = useState<DebateState>(INITIAL);
  const abortRef = useRef<AbortController | null>(null);
  /** Guards against a second concurrent run: one debate at a time. */
  const runningRef = useRef(false);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    runningRef.current = false;
    setState(INITIAL);
  }, []);

  const start = useCallback(async (payload: BoardroomRequestPayload) => {
    if (runningRef.current) return;
    runningRef.current = true;

    const controller = new AbortController();
    abortRef.current = controller;

    setState({
      ...INITIAL,
      phase: "running",
      task: payload.task,
      framework: payload.framework ?? null,
      maxRounds: payload.rounds,
    });

    const patch = (update: Partial<DebateState>) =>
      setState((prev) => ({ ...prev, ...update }));
    const pushTurn = (turn: BoardroomTurn) =>
      setState((prev) => ({ ...prev, turns: [...prev.turns, turn] }));

    let sawDone = false;

    try {
      const res = await fetch(STREAM_API, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        // Reads the JSON error envelope into an ApiError-shaped object.
        const detail = await res.text().catch(() => "");
        const message =
          res.status === 503
            ? "Boardroom erfordert die Admin-Rolle (require_admin_or_503)."
            : detail.slice(0, 300) || `HTTP ${res.status}`;
        patch({
          phase: "error",
          error: { kind: classifyStatus(res.status), status: res.status, message },
        });
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      const buffer = createLineBuffer();

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        for (const signal of linesToSignals(buffer.push(chunk))) {
          switch (signal.kind) {
            case "start":
              patch({
                task: signal.task ?? payload.task,
                framework: signal.framework ?? payload.framework ?? null,
                chairman: signal.chairman ?? null,
                maxRounds: signal.maxRounds ?? payload.rounds,
                desk: signal.desk,
              });
              break;
            case "round_start":
              patch({
                round: signal.round,
                ...(signal.maxRounds !== undefined ? { maxRounds: signal.maxRounds } : {}),
              });
              break;
            case "turn":
              pushTurn(signal.turn);
              break;
            case "done":
              sawDone = true;
              patch({ result: signal.result, phase: "done" });
              break;
            case "cancelled":
              patch({
                phase: "cancelled",
                warning: signal.reason
                  ? `${signal.content} (${signal.reason})`
                  : signal.content,
              });
              break;
            case "error":
              // A Zero-Egress block is a policy outcome, not a crash: show it
              // as a warning and keep whatever transcript was already built.
              // `warning` and `error` are cleared mutually so the UI never
              // shows the same failure twice.
              patch(
                signal.zeroEgress
                  ? { phase: "error", warning: signal.content, error: null }
                  : {
                      phase: "error",
                      warning: null,
                      error: { kind: "unknown", status: 0, message: signal.content },
                    },
              );
              break;
            default:
              break;
          }
        }
      }

      for (const signal of linesToSignals(buffer.flush())) {
        if (signal.kind === "done") {
          sawDone = true;
          patch({ result: signal.result, phase: "done" });
        }
      }

      if (!sawDone) {
        // The stream closed without a `done` frame and without an explicit
        // error — report the truncation rather than pretending success.
        setState((prev) =>
          prev.phase === "running"
            ? {
                ...prev,
                phase: "error",
                error: {
                  kind: "network",
                  status: 0,
                  message: "Stream wurde ohne Abschluss-Frame beendet.",
                },
              }
            : prev,
        );
      }
    } catch (err) {
      const aborted = err instanceof DOMException && err.name === "AbortError";
      patch(
        aborted
          ? { phase: "cancelled", warning: "Debatte gestoppt. Der Server bricht sie beim nächsten Schritt ab." }
          : { phase: "error", error: toBoardroomError(err) },
      );
    } finally {
      runningRef.current = false;
      abortRef.current = null;
    }
  }, []);

  const killSwitch = useCallback(async () => {
    try {
      // No body: the router signature is `api_cancel_boardroom(request)`.
      const res = await fetch(CANCEL_API, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) {
        return {
          ok: false,
          message:
            res.status === 503
              ? "Globaler Kill-Switch erfordert die Admin-Rolle."
              : `Kill-Switch fehlgeschlagen (HTTP ${res.status}).`,
        };
      }
      const data = (await res.json()) as { status?: string; cancelled?: boolean };
      return {
        ok: true,
        message:
          data.cancelled === true
            ? "Alle laufenden Boardroom-Debatten serverseitig abgebrochen."
            : "Kein laufender Boardroom-Prozess auf dem Server.",
      };
    } catch (err) {
      return { ok: false, message: toBoardroomError(err).message };
    }
  }, []);

  return {
    state,
    isRunning: state.phase === "running",
    start,
    stop,
    killSwitch,
    reset,
  };
}
