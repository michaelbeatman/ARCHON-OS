/* Trading Desk mounted inside the LIVE React boardroom (`AiMastermindView`).
 *
 * The desk feature was built for `BoardroomView`, but that component is not
 * rendered by the app (the live route `ai-mastermind` renders
 * `views/generated/AiMastermindView`). This wrapper therefore owns the two
 * data hooks the tested `TradingDeskPanel` expects — `useBoardroomDebate`
 * (transport, `start` with a `desk` payload) and `useBoardroomHistory` — and
 * passes a local attachment input so the panel is self-contained.
 *
 * `TradingDeskPanel`, `TradingDeskSetup`, `TradingDeskFeed`, `TradeTicketCard`,
 * `TradingDeskHistory` and `useTradingDesk` are reused unchanged. The input
 * `attachment`/`parseFile` come from `useBoardroomInputs`, which also fetches
 * the participant roster (not used by a desk run — the backend picks the
 * seats), so only the attachment part is handed to the panel.
 */

import { useMemo } from "react";
import { LineChart } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { Badge } from "@/components/ui";
import { TradingDeskPanel } from "./TradingDeskPanel";
import { useBoardroomDebate } from "./useBoardroomDebate";
import { useBoardroomHistory } from "./useBoardroomHistory";
import { useBoardroomInputs } from "./useBoardroomInputs";

/** The four boardroom tabs (classic `setBoardroomTab` vocabulary). */
export type BoardroomSubTab = "overview" | "debate" | "live" | "desk";

export function TradingDeskMount() {
  const { t, lang } = useI18n();
  const debate = useBoardroomDebate();
  const history = useBoardroomHistory();
  const inputs = useBoardroomInputs();

  // Only the attachment is relevant for a desk run; the participant roster
  // would be ignored server-side anyway (the desk picks its own seats).
  const attachmentInputs = useMemo(
    () => ({
      attachment: inputs.attachment,
      isParsing: inputs.isParsing,
      attachmentError: inputs.attachmentError,
      parseFile: inputs.parseFile,
      clearAttachment: inputs.clearAttachment,
      participants: [],
      participantsError: null,
      isParticipantsLoading: false,
      reloadParticipants: inputs.reloadParticipants,
    }),
    [
      inputs.attachment,
      inputs.isParsing,
      inputs.attachmentError,
      inputs.parseFile,
      inputs.clearAttachment,
      inputs.reloadParticipants,
    ],
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider font-mono font-sans! text-[var(--foreground)]">
          <LineChart className="w-4 h-4 text-[var(--accent-primary)]" />
          {t("ui.boardroom.tab_desk", "Trading Desk")}
        </h3>
        <Badge tone="warning">{t("ui.boardroom.desk_paper_only", "NUR PAPER")}</Badge>
        {debate.state.phase === "running" && (
          <Badge tone="info">
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-[var(--status-info)] animate-pulse" />
            {t("ui.boardroom.live_streaming", "LIVE STREAMING")}
          </Badge>
        )}
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        <TradingDeskPanel t={t} lang={lang} debate={debate} inputs={attachmentInputs} history={history} />
      </div>
    </div>
  );
}

export default TradingDeskMount;
