/* Trading Desk setup: ticker, timeframe, mode, question, note, attachment,
 * budget preset and the permanent data-source notice.
 *
 * The form owns no transport — `onStart` receives the `BoardroomRequestPayload`
 * built by `useTradingDesk`. It sends `task`, `rounds`, `reasoning_level` and
 * `desk` and nothing else: no slots, no MoA (the server rejects both for desk
 * runs), so the desk roster is always chosen by the backend.
 */

import { Paperclip, Play, Square, Trash2 } from "lucide-react";
import { Button, Input, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { BoardroomRequestPayload, ParsedAttachment } from "./contracts";
import {
  DESK_BUDGET_PRESETS,
  DESK_MODES,
  DESK_NOTE_MAX,
  DESK_ROUNDS_MAX,
  DESK_TICKER_MAX,
  DESK_TIMEFRAMES,
} from "./tradingDeskContracts";
import { FieldLabel, PanelHeading } from "./BoardroomKit";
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
  onStop: () => void;
}

const TEXTAREA =
  "w-full resize-y rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] px-2.5 py-2 text-[11.5px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none";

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
  onStop,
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
    <div className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3">
      <PanelHeading title={t("ui.boardroom.desk_title", "TRADING DESK · PAPER-ANALYSE")} />

      <div>
        <FieldLabel htmlFor="desk-ticker">{t("ui.boardroom.desk_ticker_label", "Ticker / Asset")}</FieldLabel>
        <Input
          id="desk-ticker"
          className="w-full"
          value={form.ticker}
          maxLength={DESK_TICKER_MAX}
          autoComplete="off"
          spellCheck={false}
          disabled={isRunning}
          placeholder={t("ui.boardroom.desk_ticker_placeholder", "z. B. BTC/USD, ETH/USDT, AAPL")}
          aria-invalid={tickerError !== null}
          aria-describedby={tickerError ? "desk-ticker-error" : undefined}
          onChange={(event) => form.setTicker(event.target.value)}
        />
        {tickerError && (
          <p id="desk-ticker-error" className="mt-1 text-[10.5px] text-[var(--status-danger)]">
            {tickerError}
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <FieldLabel htmlFor="desk-timeframe">{t("ui.boardroom.desk_timeframe_label", "Zeitrahmen")}</FieldLabel>
          <Select
            id="desk-timeframe"
            className="w-full"
            value={form.timeframe}
            disabled={isRunning}
            onChange={(event) => form.setTimeframe(event.target.value as typeof form.timeframe)}
          >
            {DESK_TIMEFRAMES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <FieldLabel htmlFor="desk-mode">{t("ui.boardroom.desk_mode_label", "Modus")}</FieldLabel>
          <Select
            id="desk-mode"
            className="w-full"
            value={form.mode}
            disabled={isRunning}
            onChange={(event) => form.setMode(event.target.value as typeof form.mode)}
          >
            {DESK_MODES.map((mode) => (
              <option key={mode.value} value={mode.value}>
                {t(mode.labelKey, mode.fallback)}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div>
        <FieldLabel htmlFor="desk-question">{t("ui.boardroom.desk_question_label", "Frage / Kontext")}</FieldLabel>
        <textarea
          id="desk-question"
          rows={4}
          value={form.question}
          disabled={isRunning}
          placeholder={t(
            "ui.boardroom.desk_question_placeholder",
            "Beschreibe die Situation und deine Frage — z. B. welchen Setup du im Kopf hast und welche Daten du bereits kennst.",
          )}
          aria-invalid={errors.question !== null}
          className={TEXTAREA}
          onChange={(event) => form.setQuestion(event.target.value)}
        />
        {errors.question && (
          <p className="mt-1 text-[10.5px] text-[var(--status-danger)]">
            {t("view.boardroom.task_too_short", "Bitte formuliere die Fragestellung (mindestens 10 Zeichen).")}
          </p>
        )}
      </div>

      <div>
        <FieldLabel htmlFor="desk-note">
          {t("ui.boardroom.desk_note_label", "Notiz für das Desk (optional)")}
        </FieldLabel>
        <textarea
          id="desk-note"
          rows={2}
          value={form.note}
          maxLength={DESK_NOTE_MAX}
          disabled={isRunning}
          className={TEXTAREA}
          aria-invalid={errors.note !== null}
          onChange={(event) => form.setNote(event.target.value)}
        />
      </div>

      {/* Attachment — same parse flow as the debate setup */}
      <div>
        <FieldLabel>{t("ui.boardroom.attach_title", "Datei anhängen (Code, TXT, Docs)")}</FieldLabel>
        {attachment ? (
          <div className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2 py-1.5">
            <Paperclip className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[11px] font-medium text-[var(--text-primary)]">{attachment.filename}</div>
              <div className="text-[10px] text-[var(--text-muted)]">
                {t("ui.boardroom.desk_attachment_chars", "{n} Zeichen", {
                  n: attachment.text.length.toLocaleString(),
                })}
                {attachment.is_truncated ? ` · ${t("ui.boardroom.desk_attachment_truncated", "serverseitig gekürzt")}` : ""}
              </div>
            </div>
            <Button
              size="icon"
              variant="ghost"
              onClick={onClearAttachment}
              aria-label={t("ui.boardroom.desk_attachment_remove", "Anhang entfernen")}
            >
              <Trash2 className="w-3 h-3" />
            </Button>
          </div>
        ) : (
          <label
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-[var(--radius-md)] border border-dashed px-2 py-2 text-[11px] cursor-pointer transition",
              "border-[var(--border-default)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]",
              (isParsing || isRunning) && "opacity-60 pointer-events-none",
            )}
          >
            <Paperclip className="w-3 h-3" />
            <span>
              {isParsing
                ? t("view.boardroom.parsing", "Anhang wird gelesen…")
                : t("view.boardroom.attach_cta", "Datei wählen (max. 25 MB)")}
            </span>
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
        )}
        {attachmentError && <p className="mt-1 text-[10.5px] text-[var(--status-danger)]">{attachmentError}</p>}
      </div>

      {/* Budget — desk presets: rounds are capped at DESK_ROUNDS_MAX */}
      <div>
        <FieldLabel>{t("view.boardroom.budget_label", "Budget-Stufe")}</FieldLabel>
        <div className="grid grid-cols-2 gap-1.5" role="group" aria-label={t("view.boardroom.budget_label", "Budget-Stufe")}>
          {DESK_BUDGET_PRESETS.map((preset) => {
            const active = preset.id === form.budget;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => form.setBudget(preset.id)}
                disabled={isRunning}
                aria-pressed={active}
                className={cn(
                  "rounded-[var(--radius-md)] border px-2 py-1.5 text-left transition cursor-pointer disabled:opacity-50",
                  active
                    ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
                    : "border-[var(--border-subtle)] bg-[var(--surface-muted)] hover:border-[var(--border-strong)]",
                )}
              >
                <span
                  className={cn(
                    "block text-[11px] font-semibold",
                    active ? "text-[var(--accent-primary)]" : "text-[var(--text-primary)]",
                  )}
                >
                  {t(preset.labelKey, preset.fallback)}
                </span>
                <span className="block text-[10px] leading-snug text-[var(--text-muted)]">
                  {t(preset.hintKey, preset.hintFallback)}
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-1 text-[10px] leading-snug text-[var(--text-muted)]">
          {t("ui.boardroom.desk_budget_note", "Das Desk führt höchstens {max} Runden aus — mehr würde der Server ablehnen.", {
            max: DESK_ROUNDS_MAX,
          })}
        </p>
      </div>

      <TradingDeskNotice t={t} disclaimer={disclaimer} dataSource={dataSource} />

      <div className="flex items-center gap-2">
        <Button variant="primary" size="sm" onClick={submit} disabled={isRunning}>
          <Play className="w-3.5 h-3.5" />
          <span>{t("ui.boardroom.start", "Starten")}</span>
        </Button>
        <Button variant="secondary" size="sm" onClick={onStop} disabled={!isRunning}>
          <Square className="w-3.5 h-3.5" />
          <span>{t("ui.boardroom.stop", "Stopp")}</span>
        </Button>
      </div>
    </div>
  );
}
