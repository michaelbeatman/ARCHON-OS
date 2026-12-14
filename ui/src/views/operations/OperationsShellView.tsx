/**
 * OperationsShellView — native Operations-Shell mit 8 Tabs (Paket 4a).
 *
 * Ersetzt die drei Capture-Shells (Operations/Automation/MasterChat) und
 * ihre 24 Substates. Alle Panels sind gemountet und werden nur ein-/
 * ausgeblendet (Chat-Stream und Kanban-Zustand überleben Tab-Wechsel —
 * Muster wie Boardroom-Desk). Das alte `opsTabs.ts` (6 Tabs, Platzhalter)
 * wird hier nicht mehr verwendet.
 *
 * Tab-Slugs wie die Capture-Panes: projects, chat, kanban, org,
 * workflows, automation, calendar, usecase. Deep-Link per `?tab=` in der
 * URL (Redirects: /master-chat→chat, /workflow-engine→workflows,
 * /automation→automation — siehe App.tsx).
 *
 * Chat (4a-Übergang): Der funktionierende Kern (`MasterChatCore` +
 * `MasterChatData`) wird im Chat-Pane gemountet statt per Portal in die
 * Capture-Hülle. Die Inbox→MasterChat-Brücke bleibt erhalten:
 *  - sessionStorage-Intent `archon:inbox-analyze-pending` (MasterChatCore
 *    konsumiert ihn) → Shell startet auf dem Chat-Tab.
 *  - Event `archon:inbox-to-chat` → Shell schaltet auf Chat um
 *    (MasterChatCore sendet die Nachricht selbst).
 * Die volle Chat-Engine-Konsolidierung auf `views/chat/` folgt in 4b.
 */
import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import {
  Calendar as CalendarIcon,
  KanbanSquare,
  LayoutGrid,
  Lightbulb,
  MessageSquare,
  Network,
  PlugZap,
  Workflow,
} from "lucide-react";
import { Card, Tabs, type TabItem } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import { MasterChatCore } from "@/views/MasterChatCore";
import { MasterChatData } from "@/views/MasterChatData";
import { ProjectsPanel } from "./ProjectsPanel";

const OperationsKanbanView = lazy(() => import("@/views/operations/OperationsKanbanView"));
const OrgOperationsView = lazy(() => import("@/views/org/OrgOperationsView"));
const WorkflowsView = lazy(() => import("@/views/workflows/WorkflowsView").then((m) => ({ default: m.WorkflowsView })));
const N8nAutomationView = lazy(() => import("@/views/automation/N8nAutomationView").then((m) => ({ default: m.N8nAutomationView })));
const CalendarView = lazy(() => import("@/views/calendar/CalendarView"));
const UsecaseCatalogView = lazy(() => import("@/views/usecases/UsecaseCatalogView").then((m) => ({ default: m.UsecaseCatalogView })));

export type OpsShellTab = "projects" | "chat" | "kanban" | "org" | "workflows" | "automation" | "calendar" | "usecase";

const TAB_IDS: OpsShellTab[] = ["projects", "chat", "kanban", "org", "workflows", "automation", "calendar", "usecase"];

function tabFromUrl(): OpsShellTab | null {
  try {
    const raw = new URLSearchParams(window.location.search).get("tab");
    return raw && (TAB_IDS as string[]).includes(raw) ? (raw as OpsShellTab) : null;
  } catch {
    return null;
  }
}

function hasInboxPending(): boolean {
  try {
    return Boolean(window.sessionStorage.getItem("archon:inbox-analyze-pending"));
  } catch {
    return false;
  }
}

function PanelFallback() {
  return <div className="p-6 font-mono text-xs text-[var(--text-muted)]">Lade Bereich …</div>;
}

export function OperationsShellView() {
  const { t } = useI18n();
  const [tab, setTab] = useState<OpsShellTab>(() => tabFromUrl() ?? (hasInboxPending() ? "chat" : "projects"));

  // Deep-Link per ?tab= auch nachträglich übernehmen (popstate nach Redirects).
  useEffect(() => {
    const onPop = () => {
      const next = tabFromUrl();
      if (next) setTab(next);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Inbox→Chat-Brücke (P5b/4a): Event schaltet sichtbar auf den Chat-Tab.
  useEffect(() => {
    const onInbox = () => setTab("chat");
    window.addEventListener("archon:inbox-to-chat", onInbox as EventListener);
    return () => window.removeEventListener("archon:inbox-to-chat", onInbox as EventListener);
  }, []);

  // „Neue Aufgabe"-Brücke (Paket 4a): archon:open-dialog mit newtask im Namen
  // (Inbox, Org-HierarchyTree, Bus-Handler) → Kanban-Tab + archon:ops-new-task.
  useEffect(() => {
    const onOpenDialog = (ev: Event) => {
      const detail = (ev as CustomEvent<{ name?: string; args?: unknown[] }>).detail;
      if (!detail?.name || !/newtask/i.test(detail.name)) return;
      setTab("kanban");
      window.dispatchEvent(new CustomEvent("archon:ops-new-task", { detail: { args: detail.args ?? [] } }));
    };
    window.addEventListener("archon:open-dialog", onOpenDialog as EventListener);
    return () => window.removeEventListener("archon:open-dialog", onOpenDialog as EventListener);
  }, []);

  const tabs = useMemo<ReadonlyArray<TabItem<OpsShellTab>>>(
    () => [
      { id: "projects", label: t("ui.ops.tab_operations", "Projekte"), icon: <LayoutGrid className="w-3.5 h-3.5" /> },
      { id: "chat", label: t("ui.ops.tab_chat", "Master-Chat"), icon: <MessageSquare className="w-3.5 h-3.5" /> },
      { id: "kanban", label: t("ui.ops.tab_kanban", "Kanban"), icon: <KanbanSquare className="w-3.5 h-3.5" /> },
      { id: "org", label: t("ui.ops.tab_organisation", "Organisation"), icon: <Network className="w-3.5 h-3.5" /> },
      { id: "workflows", label: t("ui.ops.tab_workflows", "Workflows"), icon: <Workflow className="w-3.5 h-3.5" /> },
      { id: "automation", label: t("ui.ops.tab_n8n", "n8n-Automation"), icon: <PlugZap className="w-3.5 h-3.5" /> },
      { id: "calendar", label: t("ui.ops.tab_calendar", "Kalender"), icon: <CalendarIcon className="w-3.5 h-3.5" /> },
      { id: "usecase", label: t("ui.ops.tab_usecase", "Usecases"), icon: <Lightbulb className="w-3.5 h-3.5" /> },
    ],
    [t],
  );

  const paneClass = (id: OpsShellTab) => (tab === id ? "absolute inset-0 overflow-y-auto" : "hidden");

  return (
    <div data-archon-datalist="1" className="flex h-full min-h-0 w-full flex-col">
      <Card className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <h1 className="text-base font-bold tracking-tight text-[var(--text-primary)]">
            {t("nav.operations", "Operations")}
          </h1>
          <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
            {t("view.operations.shell_subtitle", "Projekte, Master-Chat, Kanban, Organisation, Workflows, n8n, Kalender & Usecases")}
          </p>
        </div>
        <Tabs items={tabs} value={tab} onChange={setTab} aria-label={t("nav.operations", "Operations")} />
      </Card>

      <div className="relative mt-3 min-h-0 flex-1">
        <section className={paneClass("projects")} aria-label={t("ui.ops.tab_operations", "Projekte")}>
          <ProjectsPanel onOpenChat={() => setTab("chat")} />
        </section>

        <section className={tab === "chat" ? "absolute inset-0" : "hidden"} aria-label={t("ui.ops.tab_chat", "Master-Chat")}>
          <div id="ops-view-chat" className="h-full min-h-0" />
          <MasterChatCore viewId="operations" />
          <MasterChatData viewId="operations" />
        </section>

        <section className={paneClass("kanban")} aria-label={t("ui.ops.tab_kanban", "Kanban")}>
          <Suspense fallback={<PanelFallback />}>
            <OperationsKanbanView />
          </Suspense>
        </section>

        <section className={paneClass("org")} aria-label={t("ui.ops.tab_organisation", "Organisation")}>
          <Suspense fallback={<PanelFallback />}>
            <OrgOperationsView />
          </Suspense>
        </section>

        <section className={paneClass("workflows")} aria-label={t("ui.ops.tab_workflows", "Workflows")}>
          <Suspense fallback={<PanelFallback />}>
            <WorkflowsView />
          </Suspense>
        </section>

        <section className={paneClass("automation")} aria-label={t("ui.ops.tab_n8n", "n8n-Automation")}>
          <Suspense fallback={<PanelFallback />}>
            <N8nAutomationView />
          </Suspense>
        </section>

        <section className={paneClass("calendar")} aria-label={t("ui.ops.tab_calendar", "Kalender")}>
          <div className="p-3">
            <Suspense fallback={<PanelFallback />}>
              <CalendarView />
            </Suspense>
          </div>
        </section>

        <section className={paneClass("usecase")} aria-label={t("ui.ops.tab_usecase", "Usecases")}>
          <Suspense fallback={<PanelFallback />}>
            <UsecaseCatalogView />
          </Suspense>
        </section>
      </div>
    </div>
  );
}
