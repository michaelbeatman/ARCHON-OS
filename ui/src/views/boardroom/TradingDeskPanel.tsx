/* Trading Desk panel — the fifth boardroom tab.
 *
 * Composes the setup form, the seat feed, the trade ticket and the desk
 * history. The run itself is owned by `useBoardroomDebate` in
 * `BoardroomView` (passed in as `debate`), so switching tabs never aborts a
 * stream and never loses the transcript.
 *
 * Roster labels come from the `start` frame (`debate.state.desk.roster`) and
 * are rendered verbatim — the seat list is not duplicated in TypeScript.
 */

import { useEffect, useMemo } from "react";
import { Gavel, MessageSquare } from "lucide-react";
import { Badge, Card } from "@/components/ui";
import { cn } from "@/lib/cn";
import { ErrorBanner, NoticeBanner, PanelHeading } from "./BoardroomKit";
import { TradeTicketCard } from "./TradeTicketCard";
import { TradingDeskFeed } from "./TradingDeskFeed";
import { TradingDeskHistory } from "./TradingDeskHistory";
import { TradingDeskSetup } from "./TradingDeskSetup";
import type { DeskTranslate } from "./TradingDeskNotice";
import { DESK_MODES, isDeskHistoryItem } from "./tradingDeskContracts";
import type { UseBoardroomDebate } from "./useBoardroomDebate";
import type { UseBoardroomHistory } from "./useBoardroomHistory";
import type { UseBoardroomInputs } from "./useBoardroomInputs";
import { useTradingDesk } from "./useTradingDesk";

export interface TradingDeskPanelProps {
  t: DeskTranslate;
  lang: string;
  debate: UseBoardroomDebate;
  inputs: UseBoardroomInputs;
  history: UseBoardroomHistory;
}

export function TradingDeskPanel({ t, lang, debate, inputs, history }: TradingDeskPanelProps) {
  const form = useTradingDesk();
  const desk = debate.state.desk;
  const result = debate.state.result;

  const deskItems = useMemo(() => history.items.filter(isDeskHistoryItem), [history.items]);
  // `history.selected` is shared with the Historie tab: only a desk entry may
  // render inside the desk history.
  const selectedDesk = history.selected && isDeskHistoryItem(history.selected) ? history.selected : null;

  // A finished desk run is appended server-side; re-read the archive then.
  const phase = debate.state.phase;
  useEffect(() => {
    if (phase === "done" || phase === "cancelled") void history.reload();
  }, [phase, history.reload]);

  const modeLabel = (value: string): string => {
    const entry = DESK_MODES.find((mode) => mode.value === value);
    return entry ? t(entry.labelKey, entry.fallback) : value;
  };

  const onStart = (payload: Parameters<typeof debate.start>[0]) => {
    history.select(null);
    void debate.start(payload);
  };

  return (
    <div className="grid min-h-0 flex-1 gap-2.5 lg:grid-cols-[minmax(300px,26rem)_1fr]">
      <div className="min-h-0 space-y-2.5 overflow-y-auto pr-0.5">
        <TradingDeskSetup
          t={t}
          form={form}
          attachment={inputs.attachment}
          isParsing={inputs.isParsing}
          attachmentError={inputs.attachmentError}
          isRunning={debate.isRunning}
          disclaimer={desk?.disclaimer}
          dataSource={desk?.data_source}
          onParseFile={(file) => void inputs.parseFile(file)}
          onClearAttachment={inputs.clearAttachment}
          onStart={onStart}
          onStop={debate.stop}
        />
        <Card className="p-2.5">
          <TradingDeskHistory
            t={t}
            lang={lang}
            items={deskItems}
            isLoading={history.isLoading}
            error={history.error}
            isDetailLoading={history.isDetailLoading}
            selected={selectedDesk}
            onOpen={(id) => void history.openItem(id)}
            onBack={() => history.select(null)}
            onReload={() => void history.reload()}
          />
        </Card>
      </div>

      <div className="flex min-h-0 flex-col gap-2">
        {debate.state.warning && (
          <NoticeBanner
            text={debate.state.warning}
            tone={debate.state.phase === "error" ? "warning" : "info"}
          />
        )}
        <ErrorBanner error={debate.state.error} />

        <div className="flex min-h-0 flex-1 flex-col rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3">
          <PanelHeading
            title={t("ui.boardroom.desk_arena_title", "DESK-ARENA / SEAT-BEITRÄGE")}
            badge={
              debate.state.turns.length > 0 ? (
                <Badge tone="neutral">
                  <MessageSquare className="w-3 h-3" />
                  {debate.state.turns.length}
                </Badge>
              ) : undefined
            }
          />

          {desk && (
            <div className="mb-2 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="accent">{desk.ticker}</Badge>
                <Badge tone="neutral">{desk.timeframe}</Badge>
                <Badge tone="neutral">{modeLabel(desk.mode)}</Badge>
                {desk.paper_only && <Badge tone="warning">{t("ui.boardroom.desk_paper_only", "NUR PAPER")}</Badge>}
              </div>
              {desk.roster.length > 0 && (
                <ul className="flex flex-wrap items-center gap-1" aria-label={t("ui.boardroom.desk_roster_title", "Besetzung")}>
                  {desk.roster.map((seat) => (
                    <li key={seat.seat}>
                      <Badge tone={seat.has_veto ? "danger" : "neutral"}>
                        {seat.has_veto && <Gavel className="w-3 h-3" />}
                        {seat.label || seat.agent_name || seat.seat}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <TradingDeskFeed
            turns={debate.state.turns}
            roster={desk?.roster ?? []}
            isRunning={debate.isRunning}
            lang={lang}
            t={t}
          />
        </div>

        {result && (
          <div className={cn("min-h-0", result.deskTicket ? "max-h-[55%] overflow-y-auto" : "")}>
            <TradeTicketCard ticket={result.deskTicket ?? null} synthesis={result.synthesis} t={t} lang={lang} />
          </div>
        )}
      </div>
    </div>
  );
}
