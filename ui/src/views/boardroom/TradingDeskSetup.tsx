/* Trading Desk setup: ticker, timeframe, mode, question, note, attachment,
 * budget preset and the permanent data-source notice.
 *
 * The form owns no transport — `onStart` receives the `BoardroomRequestPayload`
 * built by `useTradingDesk`. It sends `task`, `rounds`, `reasoning_level` and
 * `desk` and nothing else: no slots, no MoA (the server rejects both for desk
 * runs), so the desk roster is always chosen by the backend.
 */

import { Paperclip, Play, X } from "lucide-react";
import { Button, Input, Tabs } from "@/components/ui";
import { Pane } from "@/components/ui/Flat";
import { FIELD_CLASS, TaskField, TaskSelect } from "@/views/operations/NewTaskParts";
import type { BoardroomRequestPayload, ParsedAttachment } from "./contracts";
import {
  DESK_BUDGET_PRESETS,
  DESK_MODES,
  DESK_NOTE_MAX,
  DESK_ROUNDS_MAX,
  DESK_TICKER_MAX,
  DESK_TIMEFRAMES,
} from "./tradingDeskContracts";
import { TradingDeskNotice, type DeskTranslate } from "./TradingDeskNotice";
import type { UseTradingDesk } from "./useTradingDesk";

export interface TradingDeskSetupProps {
  t: DeskTranslate;
  form: UseTradingDesk;
  attachment: ParsedAttachment | null;
  isParsing: boolean;
  attachmentError: string | null;
  isRunning: boolean;
  /** `start.desk.disclaimer` — authoritative notice text once the run is live. */
  disclaimer?: string;
  /** `start.desk.data_source` — authoritative notice text once the run is live. */
  dataSource?: string;
  onParseFile: (file: File) => void;
  onClearAttachment: () => void;
  onStart: (payload: BoardroomRequestPayload) => void;
}


export function TradingDeskSetup({
  t,
  form,
  attachment,
  isParsing,
  attachmentError,
  isRunning,
  disclaimer,
  dataSource,
  onParseFile,
  onClearAttachment,
  onStart,
}: TradingDeskSetupProps) {
  const { errors } = form;
  const tickerError = errors.ticker
    ? t(
        errors.ticker === "required" ? "ui.boardroom.desk_ticker_required" : "ui.boardroom.desk_ticker_invalid",
        "Erlaubt sind 1–24 Zeichen aus Buchstaben, Ziffern und . / : _ -",
      )
    : null;

  const submit = () => {
    const payload = form.submit(attachment, (name) =>
      t("ui.boardroom.desk_attachment_header", "Angehängte Datei: {name}", { name }),
    );
    if (payload) onStart(payload);
  };

  return (
    <Pane className="flex shrink-0 flex-col">
      <div className="space-y-3 p-4">
        <TaskField label={t("ui.boardroom.desk_ticker_label", "Ticker / Asset")} htmlFor="desk-ticker">
          <Input
            id="desk-ticker"
            value={form.ticker}
            maxLength={DESK_TICKER_MAX}
            autoComplete="off"
            spellCheck={false}
            disabled={isRunning}
            placeholder={t("ui.boardroom.desk_ticker_placeholder", "z. B. BTC/USD, ETH/USDT, AAPL")}
            aria-invalid={tickerError !== null}
            onChange={(event) => form.setTicker(event.target.value)}
          />
          {tickerError && <p className="mt-1 text-xs text-red-600">{tickerError}</p>}
        </TaskField>

        <div className="grid grid-cols-2 gap-3">
          <TaskSelect id="desk-timeframe" label={t("ui.boardroom.desk_timeframe_label", "Zeitrahmen")} value={form.timeframe} options={DESK_TIMEFRAMES.map((v) => ({ id: v, label: v }))} onChange={(v) => form.setTimeframe(v as typeof form.timeframe)} />
          <TaskSelect id="desk-mode" label={t("ui.boardroom.desk_mode_label", "Modus")} value={form.mode} options={DESK_MODES.map((m) => ({ id: m.value, label: t(m.labelKey, m.fallback) }))} onChange={(v) => form.setMode(v as typeof form.mode)} />
        </div>

        <TaskField label={t("ui.boardroom.desk_question_label", "Frage / Kontext")} htmlFor="desk-question">
          <textarea
            id="desk-question"
            rows={4}
            value={form.question}
            disabled={isRunning}
            placeholder={t("ui.boardroom.desk_question_placeholder", "Beschreibe die Situation und deine Frage.")}
            aria-invalid={errors.question !== null}
            className={FIELD_CLASS}
            onChange={(event) => form.setQuestion(event.target.value)}
          />
          {errors.question && <p className="mt-1 text-xs text-red-600">{t("view.boardroom.task_too_short", "Bitte formuliere die Frage mit mindestens 10 Zeichen.")}</p>}
        </TaskField>

        <TaskField label={t("ui.boardroom.desk_note_label", "Notiz für das Desk (optional)")} htmlFor="desk-note">
          <textarea id="desk-note" rows={2} value={form.note} maxLength={DESK_NOTE_MAX} disabled={isRunning} className={FIELD_CLASS} aria-invalid={errors.note !== null} onChange={(event) => form.setNote(event.target.value)} />
        </TaskField>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] px-3 py-1.5 text-[13px] font-semibold">
            <Paperclip className="h-4 w-4" /> {isParsing ? t("view.boardroom.parsing", "Wird gelesen …") : "Datei"}
            <input
              type="file"
              className="hidden"
              disabled={isParsing || isRunning}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) onParseFile(file);
                event.target.value = "";
              }}
            />
          </label>
          {attachment ? (
            <span className="inline-flex items-center gap-1 text-xs text-[var(--ds-text-muted)]">
              {attachment.filename} ({t("ui.boardroom.desk_attachment_chars", "{n} Zeichen", { n: attachment.text.length.toLocaleString() })}
              {attachment.is_truncated ? `, ${t("ui.boardroom.desk_attachment_truncated", "serverseitig gekürzt")}` : ""})
              <button type="button" onClick={onClearAttachment} aria-label={t("ui.boardroom.desk_attachment_remove", "Anhang entfernen")} className="cursor-pointer">
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ) : null}
        </div>
        {attachmentError && <p className="text-xs text-red-600">{attachmentError}</p>}

        <div className="space-y-1.5">
          <p className="text-[13px] font-semibold">Wie gründlich?</p>
          <Tabs variant="segmented" aria-label="Wie gründlich?" items={DESK_BUDGET_PRESETS.map((p) => ({ id: p.id, label: t(p.labelKey, p.fallback) }))} value={form.budget} onChange={form.setBudget} />
          <p className="text-xs text-[var(--ds-text-muted)]">{t("ui.boardroom.desk_budget_note", "Das Desk führt höchstens {max} Runden aus.", { max: DESK_ROUNDS_MAX })}</p>
        </div>

        <TradingDeskNotice t={t} disclaimer={disclaimer} dataSource={dataSource} />
      </div>

      <div className="flex justify-end border-t border-[var(--ds-border)] px-4 py-3">
        <Button variant="primary" onClick={submit} disabled={isRunning}>
          <Play className="h-4 w-4" /> Analyse starten
        </Button>
      </div>
    </Pane>
  );
}
