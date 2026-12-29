/* AI Boardroom — live debate, decision history, framework manager and the
 * Trading Desk.
 *
 * Five tabs, one shared state layer:
 *   Debatte   → SetupForm on the left, live feed + verdict on the right
 *   Historie  → searchable archive, protocol reader
 *   Frameworks→ catalogue editor
 *   War-Room  → adversarial stress test
 *   Desk      → paper-only trading desk (setup, seat feed, ticket, history)
 *
 * The desk run lives here (`desk`) and not inside the panel, so switching tabs
 * never aborts a stream. The panel itself is always mounted and only hidden —
 * its form state survives a tab change.
 */

import { LineIcon } from "@/components/ui/LineIcon";
import { useEffect, useMemo, useState } from "react";
import { AlertOctagon } from "lucide-react";
import { Badge, Button, PageHeader, PageShell, SyncHeaderButton, Tabs } from "@/components/ui";
import { tabPanelProps } from "@/components/ui/Tabs";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import { BUDGET_PRESETS } from "./contracts";
import { ErrorBanner, NoticeBanner, PanelHeading } from "./BoardroomKit";
import { FrameworkManager } from "./FrameworkManager";
import { HistoryPanel } from "./HistoryPanel";
import { LiveFeed } from "./LiveFeed";
import { SetupForm } from "./SetupForm";
import { TradingDeskPanel } from "./TradingDeskPanel";
import { VerdictCard, downloadTranscript } from "./VerdictCard";
import { VcSimulationTab } from "./VcSimulationTab";
import { WarRoomTab } from "./WarRoomTab";
import { useBoardroomDebate } from "./useBoardroomDebate";
import { useBoardroomFrameworks } from "./useBoardroomFrameworks";
import { useBoardroomHistory } from "./useBoardroomHistory";
import { useBoardroomInputs } from "./useBoardroomInputs";

type BoardroomTab = "debate" | "history" | "frameworks" | "warroom" | "desk" | "vc";

/** Prefix for the tab/panel DOM ids (`<prefix>-tab-<id>`, `<prefix>-panel-<id>`). */
const TAB_BASE_ID = "boardroom-tabs";

export function BoardroomView() {
  const { t, lang } = useI18n();
  const [tab, setTab] = useState<BoardroomTab>("debate");
  const [killNotice, setKillNotice] = useState<string | null>(null);

  const debate = useBoardroomDebate();
  const desk = useBoardroomDebate();
  const frameworks = useBoardroomFrameworks();
  const history = useBoardroomHistory();
  const inputs = useBoardroomInputs();

  /** Tabpanel wrapper: mounted always, hidden while inactive (no display clash). */
  const panel = (id: BoardroomTab) => ({
    ...tabPanelProps(TAB_BASE_ID, id, tab === id),
    className: tab === id ? "flex min-h-0 flex-1 flex-col" : "hidden",
  });

  // The catalogue is locale-specific on the server; keep it in sync.
  useEffect(() => {
    void frameworks.reload(lang === "en" ? "en" : "de");
  }, [frameworks.reload, lang]);

  // Re-read the archive whenever a run finishes: the backend appends the
  // entry server-side, so the client cannot know the new id itself.
  const finished = debate.state.phase;
  useEffect(() => {
    if (finished === "done" || finished === "cancelled") void history.reload();
  }, [finished, history.reload]);

  const tabs = useMemo(
    () => [
      { id: "debate" as const, label: t("ui.boardroom.tab_debate", "Debatte"), icon: <LineIcon src="/static/img/cadre_icons/debate.png" alt="" className="h-10 w-10 object-contain" /> },
      {
        id: "history" as const,
        label: t("ui.boardroom.tab_overview", "Übersicht"),
        icon: <LineIcon src="/static/img/cadre_icons/overview.png" alt="" className="h-10 w-10 object-contain" />,
        badge: history.items.length || undefined,
      },
      {
        id: "frameworks" as const,
        label: t("ui.boardroom.frameworks", "Decision Frameworks"),
        icon: <LineIcon src="/static/img/cadre_icons/workflows.png" alt="" className="h-10 w-10 object-contain" />,
      },
      {
        id: "warroom" as const,
        label: t("ui.boardroom.tab_warroom", "War-Room"),
        icon: <LineIcon src="/static/img/cadre_icons/watchdog_radar.png" alt="" className="h-10 w-10 object-contain" />,
      },
      {
        id: "desk" as const,
        label: t("ui.boardroom.tab_desk", "Trading Desk"),
        icon: <LineIcon src="/static/img/cadre_icons/finance_analytics.png" alt="" className="h-10 w-10 object-contain" />,
      },
      {
        id: "vc" as const,
        label: t("ui.boardroom.tab_vc", "VC-Simulation"),
        icon: <LineIcon src="/static/img/cadre_icons/berichte.png" alt="" className="h-10 w-10 object-contain" />,
      },
    ],
    [t, history.items.length],
  );

  const onStart = (payload: Parameters<typeof debate.start>[0]) => {
    setTab("debate");
    void debate.start(payload);
  };

  const onKillSwitch = async () => {
    const result = await debate.killSwitch();
    setKillNotice(result.message);
  };

  const budgetHint = BUDGET_PRESETS.find((preset) => preset.id === "balanced");

  const tabLabel = tabs.find((x) => x.id === tab)?.label ?? "Übersicht";

  return (
    <PageShell
      noScroll
      padded={false}
      header={
        <PageHeader
          title={`AI-Boardroom · ${tabLabel}`}
          subtitle={t("ui.boardroom.subtitle", "C-Level Debatten, Konsens-Beschlüsse & strategische Analysen")}
          actions={
            <>
              {debate.state.phase === "running" && (
                <Badge tone="info">
                  <span className="inline-block w-1.5 h-1.5 rounded-full bg-[var(--status-info)] animate-pulse" />
                  {t("ui.boardroom.live_streaming", "LIVE STREAMING")}
                </Badge>
              )}
              {debate.state.maxRounds !== null && debate.state.phase === "running" && (
                <Badge tone="neutral">
                  Runde {debate.state.round}/{debate.state.maxRounds}
                </Badge>
              )}
              <SyncHeaderButton
                onClick={() => void history.reload()}
                spinning={history.isLoading}
                title={t("ui.boardroom.sync_title", "Boardroom-Historie aktualisieren (Sync)")}
                className="-mt-4"
              />
            </>
          }
          tabs={
            <Tabs
              variant="tiles"
              id={TAB_BASE_ID}
              aria-label={t("ui.boardroom.title", "AI-Boardroom")}
              items={tabs}
              value={tab}
              onChange={setTab}
              className="pb-2.5"
            />
          }
        />
      }
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto gap-2 p-2 light:bg-white">

      {/* Global kill-switch — separate from the normal stop button on purpose. */}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="xs"
          variant="ghost"
          onClick={() => void onKillSwitch()}
          title={t(
            "view.boardroom.kill_switch_hint",
            "Globaler Admin-Kill-Switch: stoppt alle laufenden Debatten sofort.",
          )}
        >
          <AlertOctagon className="w-3 h-3 text-[var(--status-warning)]" />
          <span>{t("view.boardroom.kill_switch", "Globaler Kill-Switch")}</span>
        </Button>
        {budgetHint && tab === "debate" && (
          <span className="text-xs font-mono font-sans! text-[var(--text-muted)]">
            {t(budgetHint.hintKey, budgetHint.hintFallback)}
          </span>
        )}
      </div>

      <NoticeBanner text={killNotice} tone="info" onDismiss={() => setKillNotice(null)} />

      {/* Body — each tab has a real `tabpanel` with a stable id, so the tab's
          `aria-controls` always resolves. Only the desk panel keeps its
          content mounted while hidden: its stream and form state must survive
          a tab change. */}
      <div {...panel("debate")}>
        {tab === "debate" && (
          <div className="grid min-h-0 flex-1 gap-2.5 lg:grid-cols-[minmax(300px,26rem)_1fr]">
            <div className="min-h-0 overflow-y-auto pr-0.5">
              <SetupForm
                t={t}
                frameworks={frameworks.options}
                participants={inputs.participants}
                attachment={inputs.attachment}
                isParsing={inputs.isParsing}
                attachmentError={inputs.attachmentError}
                isRunning={debate.isRunning}
                onParseFile={(file) => void inputs.parseFile(file)}
                onClearAttachment={inputs.clearAttachment}
                onStart={onStart}
                onStop={debate.stop}
              />
              {inputs.participantsError && (
                <div className="mt-1.5">
                  <ErrorBanner error={inputs.participantsError} />
                </div>
              )}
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
                  title={t("ui.boardroom.arena_title", "LIVE-DEBATTEN-ARENA / TRANSKRIPT")}
                  badge={
                    debate.state.turns.length > 0 ? (
                      <Badge tone="neutral">{debate.state.turns.length} Beiträge</Badge>
                    ) : undefined
                  }
                  actions={
                    debate.state.result?.transcript && debate.state.task ? (
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() =>
                          downloadTranscript(debate.state.task ?? "boardroom", debate.state.result?.transcript ?? "")
                        }
                        title={t("ui.boardroom.export_debate_title", "Debatte als Markdown herunterladen")}
                      >
                        {t("ui.boardroom.export", "Exportieren")}
                      </Button>
                    ) : undefined
                  }
                />
                {debate.state.framework && (
                  <div className="mb-2 flex flex-wrap items-center gap-1.5">
                    <Badge tone="accent">{debate.state.framework}</Badge>
                    {debate.state.chairman && <Badge tone="neutral">Chair: {debate.state.chairman}</Badge>}
                  </div>
                )}
                <LiveFeed
                  turns={debate.state.turns}
                  isRunning={debate.isRunning}
                  placeholder={t("view.boardroom.waiting", "Warte auf den nächsten Beitrag…")}
                  emptyTitle={t("ui.boardroom.empty_title", "Noch keine Boardroom-Debatte aktiv")}
                  emptyHint={t("ui.boardroom.empty_hint", "Wähle links Methodik & Agenten, formuliere die Aufgabe und klicke auf „Starten“.")}
                />
              </div>

              {debate.state.result && (
                <div className={cn("min-h-0", debate.state.result.synthesis ? "overflow-y-auto max-h-[45%]" : "")}>
                  <VerdictCard result={debate.state.result} t={t} />
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <div {...panel("history")}>
        {tab === "history" && (
          <div className="min-h-0 flex-1 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3">
            <HistoryPanel
              t={t}
              items={history.items}
              filtered={history.filtered}
              query={history.query}
              onQueryChange={history.setQuery}
              isLoading={history.isLoading}
              error={history.error}
              notice={history.notice}
              onDismissNotice={history.dismissNotice}
              onReload={() => void history.reload()}
              onOpen={(id) => void history.openItem(id)}
              onDelete={(id) => void history.removeItem(id)}
              selected={history.selected}
              onBack={() => history.select(null)}
              isDetailLoading={history.isDetailLoading}
            />
          </div>
        )}
      </div>

      <div {...panel("frameworks")}>
        {tab === "frameworks" && (
          <div className="min-h-0 flex-1 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3">
            <FrameworkManager
              t={t}
              map={frameworks.map}
              isLoading={frameworks.isLoading}
              isSaving={frameworks.isSaving}
              error={frameworks.error}
              notice={frameworks.notice}
              onDismissNotice={frameworks.dismissNotice}
              onSave={(next) => void frameworks.save(next)}
              onReset={() => void frameworks.reset()}
              editable={lang !== "en"}
            />
          </div>
        )}
      </div>

      <div {...panel("warroom")}>{tab === "warroom" && <WarRoomTab />}</div>

      <div {...panel("desk")}>
        <TradingDeskPanel t={t} lang={lang} debate={desk} inputs={inputs} history={history} />
      </div>

      <div {...panel("vc")}>
        {tab === "vc" && (
          <VcSimulationTab
            onLaunchDebate={(taskPrompt) => {
              onStart({
                task: taskPrompt,
                rounds: 2,
                framework: "six_thinking_hats",
              });
            }}
          />
        )}
      </div>
      </div>
    </PageShell>
  );
}

export default BoardroomView;
