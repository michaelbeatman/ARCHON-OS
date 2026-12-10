/* Trading Desk setup state and payload assembly.
 *
 * The hook owns no transport: `submit()` returns the exact
 * `BoardroomRequestPayload` for `/api/boardroom/stream` (SPEC §1) or `null`
 * when the form is invalid. Validation mirrors the server rules so the user
 * gets feedback before a 422.
 */

import { useCallback, useMemo, useState } from "react";
import type { BoardroomRequestPayload, ParsedAttachment } from "./contracts";
import {
  deskBudgetPreset,
  DESK_NOTE_MAX,
  validateDeskTicker,
  type DeskBudgetPreset,
  type DeskMode,
  type DeskTickerError,
  type DeskTimeframe,
} from "./tradingDeskContracts";

/** Same floor as the debate setup (`view.boardroom.task_too_short`). */
export const DESK_TASK_MIN_CHARS = 10;

export interface DeskFormErrors {
  ticker: DeskTickerError;
  question: "too_short" | null;
  note: "too_long" | null;
}

const NO_ERRORS: DeskFormErrors = { ticker: null, question: null, note: null };

function hasErrors(errors: DeskFormErrors): boolean {
  return errors.ticker !== null || errors.question !== null || errors.note !== null;
}

export interface UseTradingDesk {
  ticker: string;
  timeframe: DeskTimeframe;
  mode: DeskMode;
  question: string;
  note: string;
  budget: DeskBudgetPreset["id"];
  setTicker: (value: string) => void;
  setTimeframe: (value: DeskTimeframe) => void;
  setMode: (value: DeskMode) => void;
  setQuestion: (value: string) => void;
  setNote: (value: string) => void;
  setBudget: (value: DeskBudgetPreset["id"]) => void;
  /** Empty until the first submit attempt, then recomputed on every render. */
  errors: DeskFormErrors;
  /** Builds the request, or `null` (and records the attempt) when invalid. */
  submit: (
    attachment: ParsedAttachment | null,
    attachmentHeader: (filename: string) => string,
  ) => BoardroomRequestPayload | null;
}

export function useTradingDesk(): UseTradingDesk {
  const [ticker, setTicker] = useState("");
  const [timeframe, setTimeframe] = useState<DeskTimeframe>("1h");
  const [mode, setMode] = useState<DeskMode>("paper_analysis");
  const [question, setQuestion] = useState("");
  const [note, setNote] = useState("");
  const [budget, setBudget] = useState<DeskBudgetPreset["id"]>("balanced");
  const [touched, setTouched] = useState(false);

  const computeErrors = useCallback((): DeskFormErrors => {
    const trimmedQuestion = question.trim();
    return {
      ticker: validateDeskTicker(ticker.trim()),
      question: trimmedQuestion.length < DESK_TASK_MIN_CHARS ? "too_short" : null,
      note: note.length > DESK_NOTE_MAX ? "too_long" : null,
    };
  }, [ticker, question, note]);

  const errors = useMemo(() => (touched ? computeErrors() : NO_ERRORS), [touched, computeErrors]);

  const submit = useCallback(
    (attachment: ParsedAttachment | null, attachmentHeader: (filename: string) => string) => {
      const current = computeErrors();
      setTouched(true);
      if (hasErrors(current)) return null;

      const active = deskBudgetPreset(budget);
      let task = question.trim();
      // Same convention as the boardroom: the parsed text is appended to the task.
      if (attachment?.text) {
        task += `\n\n--- ${attachmentHeader(attachment.filename)} ---\n${attachment.text}`;
      }
      const trimmedNote = note.trim();

      return {
        task,
        rounds: active.rounds,
        reasoning_level: active.reasoning,
        desk: {
          ticker: ticker.trim(),
          timeframe,
          mode,
          ...(trimmedNote ? { note: trimmedNote } : {}),
        },
      };
    },
    [budget, computeErrors, mode, note, question, timeframe, ticker],
  );

  return {
    ticker,
    timeframe,
    mode,
    question,
    note,
    budget,
    setTicker,
    setTimeframe,
    setMode,
    setQuestion,
    setNote,
    setBudget,
    errors,
    submit,
  };
}
