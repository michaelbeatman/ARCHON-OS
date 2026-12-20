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
 * Chat (4b): native Engine (`views/chat/`) mit voller Parität zum
 * früheren Live-Kern. Die Inbox→MasterChat-Brücke bleibt erhalten:
 *  - sessionStorage-Intent `archon:inbox-analyze-pending` → Shell startet
 *    auf dem Chat-Tab; die native Engine konsumiert ihn beim Mount.
 *  - Event `archon:inbox-to-chat` → Shell schaltet auf Chat um
 *    (die Engine sendet die Nachricht selbst).
 */
import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { PageHeader, PageShell, SyncHeaderButton, Tabs, type TabItem } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import { ProjectsPanel } from "./ProjectsPanel";

const MasterChatView = lazy(() => import("@/views/chat/MasterChatView").then((m) => ({ default: m.MasterChatView })));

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

  const tabs = useMemo<ReadonlyArray<TabItem<OpsShellTab>>>(
    () => [
      { id: "projects", label: t("ui.ops.tab_operations", "Operations"), icon: <img src="/static/img/cadre_icons/overview.png" alt="" className="h-10 w-10 object-contain" /> },
      { id: "chat", label: t("ui.ops.tab_chat", "Master Chat"), icon: <img src="/static/img/cadre_icons/chat.png" alt="" className="h-10 w-10 object-contain" /> },
      { id: "kanban", label: t("ui.ops.tab_kanban", "KANBAN"), icon: <img src="/static/img/cadre_icons/kanban.png?v=2026111113" alt="" className="h-10 w-10 object-contain" /> },
      { id: "org", label: t("ui.ops.tab_organisation", "Organisation"), icon: <img src="/static/img/cadre_icons/organisation.png?v=2026111113" alt="" className="h-10 w-10 object-contain" /> },
      { id: "workflows", label: t("ui.ops.tab_workflows", "Workflows"), icon: <img src="/static/img/cadre_icons/workflows.png?v=2026112045" alt="" className="h-10 w-10 object-contain" /> },
      { id: "automation", label: t("ui.ops.tab_n8n", "n8n-Automation"), icon: <img src="/static/img/cadre_icons/n8n.png?v=2026111113" alt="" className="h-10 w-10 object-contain" /> },
      { id: "calendar", label: t("ui.ops.tab_calendar", "Kalender"), icon: <img src="/static/img/cadre_icons/calendar.png?v=2026112045" alt="" className="h-10 w-10 object-contain" /> },
      { id: "usecase", label: t("ui.ops.tab_usecase", "Usecases"), icon: <img src="/static/img/cadre_icons/skills.png" alt="" className="h-10 w-10 object-contain" /> },
    ],
    [t],
  );

  const headerMeta = useMemo(() => {
    const map: Record<OpsShellTab, { title: string; subtitle: string }> = {
      projects: { title: t("nav.operations", "Operations"), subtitle: t("view.operations.shell_subtitle", "Projekte, Aufgaben & operative Steuerung") },
      chat: { title: t("ui.ops.tab_chat", "Master Chat"), subtitle: "Direktkommunikation mit Orchestrator & Spezialisten" },
      kanban: { title: t("ui.ops.tab_kanban", "Kanban"), subtitle: "Aufgaben-Board, Delegation & Qualitäts-Gates" },
      org: { title: t("ui.ops.tab_organisation", "Organisation"), subtitle: "Ablaufdiagramm, Hierarchien & Kader-Struktur" },
      workflows: { title: t("ui.ops.tab_workflows", "Workflows"), subtitle: "Visueller Multi-Agent Prozessablaufplan & DAG-Vorlagen" },
      automation: { title: t("ui.ops.tab_n8n", "n8n-Automation"), subtitle: "Webhook-Brücke & lokale Automations-Flows" },
      calendar: { title: t("ui.ops.tab_calendar", "Kalender"), subtitle: "Redaktions-, Projekt- & Operations-Termine" },
      usecase: { title: t("ui.ops.tab_usecase", "Usecases"), subtitle: "Erprobte Agenten-Anwendungsfälle & Blueprints" },
    };
    return map[tab];
  }, [tab, t]);

  const paneClass = (id: OpsShellTab) => (tab === id ? "absolute inset-0 overflow-y-auto" : "hidden");

  return (
    <PageShell
      noScroll
      padded={false}
      header={
        <PageHeader
          title={headerMeta.title}
          subtitle={headerMeta.subtitle}
          actions={
            <SyncHeaderButton
              onClick={() => window.dispatchEvent(new CustomEvent("archon:sync"))}
              title={t("view.operations.sync_title", "Operations aktualisieren (Sync)")}
            />
          }
          tabs={
            <Tabs
              variant="tiles"
              items={tabs}
              value={tab}
              onChange={setTab}
              aria-label={t("nav.operations", "Operations")}
              className="pb-2.5"
            />
          }
        />
      }
    >

      <div className="relative mt-3 min-h-0 flex-1">
        <section className={paneClass("projects")} aria-label={t("ui.ops.tab_operations", "Projekte")}>
          <ProjectsPanel onOpenChat={() => setTab("chat")} />
        </section>

        <section className={tab === "chat" ? "absolute inset-0 flex flex-col min-h-0" : "hidden"} aria-label={t("ui.ops.tab_chat", "Master-Chat")}>
          <Suspense fallback={<PanelFallback />}>
            <MasterChatView />
          </Suspense>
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
    </PageShell>
  );
}
