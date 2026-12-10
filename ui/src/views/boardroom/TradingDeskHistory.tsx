/* Desk history inside the Trading Desk tab.
 *
 * `GET /api/boardroom/history` is unchanged (bare array, newest first); the
 * caller filters client-side on `desk_preset === "trading_desk"` (SPEC §5).
 * Opening a row goes through the shared `useBoardroomHistory.openItem`, so the
 * full entry (ticket + synthesis + transcript) is re-rendered exactly as it
 * was archived.
 *
 * Redacted entries (DELETE tombstone) lose `desk`, `desk_ticket`, `task` and
 * `transcript` — they render as a redacted label and never as a half ticket.
 */

import { ChevronLeft, FileText, RefreshCw } from "lucide-react";
import { Badge, Button, Card, EmptyState, Skeleton } from "@/components/ui";
import { isRedacted, type BoardroomError, type BoardroomHistoryItem } from "./contracts";
import { MarkdownBody, PanelHeading } from "./BoardroomKit";
import { TradeTicketCard } from "./TradeTicketCard";
import {
  deskDecisionLabel,
  deskDecisionTone,
  parseDeskHistoryContext,
  parseDeskTicket,
} from "./tradingDeskContracts";
import type { DeskTranslate } from "./TradingDeskNotice";

export interface TradingDeskHistoryProps {
  t: DeskTranslate;
  lang: string;
  items: ReadonlyArray<BoardroomHistoryItem>;
  isLoading: boolean;
  error: BoardroomError | null;
  isDetailLoading: boolean;
  selected: BoardroomHistoryItem | null;
  onOpen: (itemId: string) => void;
  onBack: () => void;
  onReload: () => void;
}

function DeskHistoryRow({
  item,
  onOpen,
  t,
}: {
  item: BoardroomHistoryItem;
  onOpen: () => void;
  t: DeskTranslate;
}) {
  const redacted = isRedacted(item);
  const context = parseDeskHistoryContext(item.desk);
  const ticket = parseDeskTicket(item.desk_ticket);
  const decision = deskDecisionLabel(ticket?.decision ?? null, t);
  const title = redacted
    ? t("ui.boardroom.desk_history_redacted", "Redigierter Eintrag (Tombstone)")
    : [context?.ticker, context?.timeframe].filter(Boolean).join(" · ") || item.id;

  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={redacted}
      className="w-full cursor-pointer rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-2 text-left transition hover:border-[var(--border-strong)] disabled:cursor-default disabled:opacity-60"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 truncate text-[11.5px] font-semibold text-[var(--text-primary)]">
          {title}
        </span>
        {decision && ticket ? (
          <Badge tone={deskDecisionTone(ticket.decision)}>{decision}</Badge>
        ) : (
          <Badge tone="neutral">{t("ui.boardroom.desk_history_no_ticket", "ohne Ticket")}</Badge>
        )}
      </div>
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[10px] font-mono text-[var(--text-muted)]">
        {item.date_display && <span>{item.date_display}</span>}
        {context?.mode && <span>· {context.mode}</span>}
        {typeof item.rounds === "number" && <span>· {item.rounds} R</span>}
        {item.decision_status && <span>· {item.decision_status}</span>}
      </div>
    </button>
  );
}

function DeskHistoryDetail({
  item,
  onBack,
  t,
  lang,
}: {
  item: BoardroomHistoryItem;
  onBack: () => void;
  t: DeskTranslate;
  lang: string;
}) {
  const synthesis = typeof item.synthesis === "string" ? item.synthesis : "";
  const transcript = typeof item.transcript === "string" ? item.transcript : "";

  return (
    <div className="space-y-2">
      <Button size="xs" variant="ghost" onClick={onBack}>
        <ChevronLeft className="w-3 h-3" />
        <span>{t("ui.boardroom.desk_history_back", "Zurück zur Liste")}</span>
      </Button>

      {isRedacted(item) ? (
        <Card className="space-y-1 p-3">
          <p className="text-[11.5px] font-semibold text-[var(--text-primary)]">
            {t("ui.boardroom.desk_history_redacted", "Redigierter Eintrag (Tombstone)")}
          </p>
          <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
            {t(
              "ui.boardroom.desk_history_redacted_hint",
              "Ticket, Aufgabe und Transkript wurden entfernt; der Eintrag bleibt im Audit-Trail.",
            )}
          </p>
        </Card>
      ) : (
        <>
          <TradeTicketCard ticket={parseDeskTicket(item.desk_ticket)} synthesis={synthesis} t={t} lang={lang} />
          {transcript.trim() && (
            <Card className="space-y-1.5 p-3">
              <PanelHeading title={t("ui.boardroom.desk_transcript_title", "TRANSKRIPT")} />
              <div className="max-h-72 overflow-y-auto pr-1">
                <MarkdownBody text={transcript} />
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

export function TradingDeskHistory(props: TradingDeskHistoryProps) {
  const { t, lang, items, isLoading, error, isDetailLoading, selected, onOpen, onBack, onReload } = props;

  if (selected) {
    return (
      <div className="space-y-2">
        {isDetailLoading && <Skeleton className="h-3 w-24" />}
        <DeskHistoryDetail item={selected} onBack={onBack} t={t} lang={lang} />
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <PanelHeading
        title={t("ui.boardroom.desk_history_title", "VERGANGENE DESK-SESSIONS")}
        badge={<Badge tone="accent">{items.length}</Badge>}
        actions={
          <Button size="xs" variant="ghost" onClick={onReload}>
            <RefreshCw className="w-3 h-3" />
          </Button>
        }
      />
      {error && (
        <p className="text-[10.5px] text-[var(--status-danger)]">{error.message}</p>
      )}
      {isLoading && items.length === 0 ? (
        <Skeleton className="h-12 w-full" />
      ) : items.length === 0 ? (
        <EmptyState
          title={t("ui.boardroom.desk_history_empty", "Noch keine archivierte Desk-Session")}
          description={t(
            "ui.boardroom.desk_history_empty_hint",
            "Abgeschlossene Desk-Läufe erscheinen hier und lassen sich erneut öffnen.",
          )}
        />
      ) : (
        <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
          {items.map((item) => (
            <DeskHistoryRow key={item.id} item={item} onOpen={() => onOpen(item.id)} t={t} />
          ))}
        </div>
      )}
      <p className="flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
        <FileText className="w-3 h-3" />
        {t("ui.boardroom.desk_history_open_hint", "Eintrag öffnen, um Ticket und Transkript zu lesen.")}
      </p>
    </div>
  );
}
