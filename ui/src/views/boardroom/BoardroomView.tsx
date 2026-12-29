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

import { useEffect, useMemo, useState } from "react";
import { ChartCandlestick, Gavel, MessagesSquare, OctagonX, Presentation, ShieldAlert, Shapes } from "lucide-react";
import { Button, ConfirmDialog, PageHeader, PageShell, SyncHeaderButton, Tabs } from "@/components/ui";
import { tabPanelProps } from "@/components/ui/Tabs";
import { useI18n } from "@/lib/i18n";
import { NoticeBanner } from "./BoardroomKit";
import { DebateTab } from "./DebateTab";
import { DecisionsTab } from "./DecisionsTab";
import { FrameworkManager } from "./FrameworkManager";
import { TradingDeskPanel } from "./TradingDeskPanel";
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
  const [confirmStop, setConfirmStop] = useState(false);
  const [preset, setPreset] = useState(() => {
    try {
      const task = sessionStorage.getItem("archon:boardroom-prefill-task") ?? "";
      sessionStorage.removeItem("archon:boardroom-prefill-task");
      return task;
    } catch {
      return "";
    }
  });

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

  const tabs = useMemo(() => {
    const entry = (id: BoardroomTab, label: string, Icon: typeof Gavel) => ({ id, label, icon: <Icon className="h-6 w-6" /> });
    return [
      entry("debate", t("ui.boardroom.tab_debate", "Debatte"), MessagesSquare),
      entry("history", "Beschlüsse", Gavel),
      entry("frameworks", "Methoden", Shapes),
      entry("warroom", t("ui.boardroom.tab_warroom", "War-Room"), ShieldAlert),
      entry("desk", t("ui.boardroom.tab_desk", "Trading Desk"), ChartCandlestick),
      entry("vc", t("ui.boardroom.tab_vc", "VC-Simulation"), Presentation),
    ];
  }, [t]);

  const subtitle: Record<BoardroomTab, string> = {
    debate: "Mehrere Agenten beraten, am Ende steht ein Beschluss",
    history: "Alle abgeschlossenen Debatten",
    frameworks: "Nach welcher Methode der Tisch berät",
    warroom: "Drei Gegner prüfen deinen Entwurf",
    desk: "Nur Papier-Analyse, es wird nichts gehandelt",
    vc: "Wie würde ein Investor deine Idee sehen?",
  };

  const onStart = (payload: Parameters<typeof debate.start>[0]) => {
    setTab("debate");
    void debate.start(payload);
  };

  const onKillSwitch = async () => {
    const result = await debate.killSwitch();
    setKillNotice(result.message);
  };

  return (
    <PageShell
      noScroll
      padded={false}
      header={
        <PageHeader
          title="AI-Boardroom"
          subtitle={subtitle[tab]}
          actions={
            <>
              <Button variant="ghost" onClick={() => setConfirmStop(true)} title="Stoppt alle laufenden Debatten auf dem Server">
                <OctagonX className="h-4 w-4" /> Alle stoppen
              </Button>
              <SyncHeaderButton onClick={() => void history.reload()} spinning={history.isLoading} title="Beschlüsse neu laden" />
            </>
          }
          tabs={<Tabs variant="tiles" id={TAB_BASE_ID} aria-label={t("ui.boardroom.title", "AI-Boardroom")} items={tabs} value={tab} onChange={setTab} className="pb-2.5" />}
        />
      }
    >
      <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto px-5 pt-1 pb-3">
      <NoticeBanner text={killNotice} tone="info" onDismiss={() => setKillNotice(null)} />
      <ConfirmDialog
        open={confirmStop}
        onClose={() => setConfirmStop(false)}
        title="Alle Debatten stoppen?"
        description="Jede laufende Debatte auf diesem Server wird sofort abgebrochen, auch die in anderen Fenstern."
        confirmLabel="Alle stoppen"
        tone="danger"
        onConfirm={() => {
          setConfirmStop(false);
          void onKillSwitch();
        }}
      />

      {/* Body — each tab has a real `tabpanel` with a stable id, so the tab's
          `aria-controls` always resolves. Only the desk panel keeps its
          content mounted while hidden: its stream and form state must survive
          a tab change. */}
      <div {...panel("debate")}>
        {tab === "debate" && <DebateTab t={t} debate={debate} frameworks={frameworks} inputs={inputs} preset={preset} onStart={onStart} />}
      </div>

      <div {...panel("history")}>
        {tab === "history" && (
          <DecisionsTab
            history={history}
            participants={inputs.participants}
            onAgain={(task) => {
              setPreset(task);
              setTab("debate");
            }}
          />
        )}
      </div>

      <div {...panel("frameworks")}>
        {tab === "frameworks" && (
          <div className="min-h-0 flex-1 overflow-y-auto rounded-[var(--ds-radius-lg)] border border-[var(--ds-border)] p-4">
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
