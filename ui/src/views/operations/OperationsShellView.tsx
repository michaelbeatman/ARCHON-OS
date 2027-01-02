/**
 * OperationsShellView — native Operations-Shell mit 9 Tabs (Paket 4a).
 *
 * Ersetzt die drei Capture-Shells (Operations/Automation/MasterChat) und
 * ihre 24 Substates. Tabs werden erst beim ersten Besuch gemountet und
 * danach nur ein-/ausgeblendet (Chat-Stream und Kanban-Zustand überleben
 * Tab-Wechsel — Muster wie Boardroom-Desk), damit beim Öffnen nicht alle
 * Poller gleichzeitig starten. Das alte `opsTabs.ts` (6 Tabs, Platzhalter)
 * wird hier nicht mehr verwendet.
 *
 * Erster Tab ist „Freigaben“ (foryou): alles, was gerade auf den Menschen wartet.
 * Tab-Slugs wie die Capture-Panes: projects, chat, kanban, org,
 * workflows, automation, calendar. Deep-Link per `?tab=` in der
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
import { LineIcon } from "@/components/ui/LineIcon";
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { UserRound } from "lucide-react";
import { PageHeader, PageShell, SyncHeaderButton, Tabs, type TabItem } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import { useTabInUrl } from "@/lib/tabUrl";
import type { ArcxSurfaceItem } from "@/views/plugins/arcxTypes";
import { ForYouProvider, useForYou } from "@/views/foryou/ForYouContext";
import { ForYouView } from "@/views/foryou/ForYouView";
import { initialMountedTabs, isTabMounted, withMountedTab } from "./operationsTabs";
import { ProjectsPanel } from "./ProjectsPanel";

const MasterChatView = lazy(() => import("@/views/chat/MasterChatView").then((m) => ({ default: m.MasterChatView })));

const OperationsKanbanView = lazy(() => import("@/views/operations/OperationsKanbanView"));
const OrgOperationsView = lazy(() => import("@/views/org/OrgOperationsView"));
const WorkflowsView = lazy(() => import("@/views/workflows/WorkflowsView").then((m) => ({ default: m.WorkflowsView })));
const N8nAutomationView = lazy(() => import("@/views/automation/N8nAutomationView").then((m) => ({ default: m.N8nAutomationView })));
const CalendarView = lazy(() => import("@/views/calendar/CalendarView"));
const ExtensionSurfaceView = lazy(() =>
  import("@/views/plugins/ExtensionSurfaceView").then((m) => ({ default: m.ExtensionSurfaceView })),
);

export type OpsShellTab = "foryou" | "projects" | "chat" | "kanban" | "org" | "workflows" | "automation" | "calendar" | `ext:${string}`;

const TAB_IDS: OpsShellTab[] = ["foryou", "projects", "chat", "kanban", "org", "workflows", "automation", "calendar"];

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
  return <div className="p-6 font-mono font-sans! text-xs text-[var(--text-muted)]">Lade Bereich …</div>;
}

export function OperationsShellView() {
  const [tab, setTab] = useState<OpsShellTab>(() => tabFromUrl() ?? (hasInboxPending() ? "chat" : "projects"));
  useTabInUrl(tab.startsWith("ext:") ? null : tab);
  const showForYou = useCallback(() => setTab("foryou"), []);
  const showCard = useCallback((taskId: string) => {
    setTab("kanban");
    window.dispatchEvent(new CustomEvent("archon:ops-open-task", { detail: { taskId } }));
  }, []);
  return (
    <ForYouProvider onShowForYou={showForYou} onShowCard={showCard}>
      <OperationsShell tab={tab} setTab={setTab} />
    </ForYouProvider>
  );
}

function OperationsShell({ tab, setTab }: { tab: OpsShellTab; setTab: (tab: OpsShellTab) => void }) {
  const { t } = useI18n();
  const { items: forYouItems, close: closeForYou } = useForYou();
  // Lazy-Mount: nur der Starttab ist sofort da, weitere Tabs erst beim ersten Besuch.
  const [mountedTabs, setMountedTabs] = useState<ReadonlySet<OpsShellTab>>(() => initialMountedTabs(tab));
  const selectTab = useCallback(
    (next: OpsShellTab) => {
      setMountedTabs((prev) => withMountedTab(prev, next));
      setTab(next);
    },
    [setTab],
  );
  useEffect(() => {
    setMountedTabs((prev) => withMountedTab(prev, tab));
  }, [tab]);

  // Wartet beim Öffnen etwas auf den Menschen, startet die Seite direkt dort (einmalig).
  const startDecided = useRef(tabFromUrl() !== null || hasInboxPending());
  useEffect(() => {
    if (startDecided.current || forYouItems === null) return;
    startDecided.current = true;
    if (forYouItems.length > 0) selectTab("foryou");
  }, [forYouItems, selectTab]);

  const [projectSummary, setProjectSummary] = useState("Lade …");
  const [orgSummary, setOrgSummary] = useState("Lade …");
  const [flowSummary, setFlowSummary] = useState("Lade …");
  const [calendarSummary, setCalendarSummary] = useState("Lade …");
  const openChat = useCallback(() => selectTab("chat"), [selectTab]);

  const [arcxSurfaces, setArcxSurfaces] = useState<ArcxSurfaceItem[]>([]);

  useEffect(() => {
    const loadSurfaces = () => {
      fetch("/api/arcx/surfaces", { headers: { Accept: "application/json" } })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d && Array.isArray(d.surfaces)) setArcxSurfaces(d.surfaces as ArcxSurfaceItem[]);
        })
        .catch(() => {
          /* optional */
        });
    };
    loadSurfaces();
    window.addEventListener("archon:aex-updated", loadSurfaces);
    return () => window.removeEventListener("archon:aex-updated", loadSurfaces);
  }, []);

  const n8nSurface = useMemo(() => arcxSurfaces.find((s) => s.id === "n8n-webhook") ?? null, [arcxSurfaces]);
  const n8nVisible = n8nSurface ? n8nSurface.active : true;
  const customOpsSurfaces = useMemo(
    () => arcxSurfaces.filter((s) => s.active && s.slot === "operations_tab" && s.embed_mode === "iframe_sandbox"),
    [arcxSurfaces],
  );

  useEffect(() => {
    if (!n8nVisible && tab === "automation") {
      selectTab("projects");
    }
  }, [n8nVisible, tab, selectTab]);

  // Deep-Link per ?tab= auch nachträglich übernehmen (popstate nach Redirects).
  useEffect(() => {
    const onPop = () => {
      const next = tabFromUrl();
      if (next) selectTab(next);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [selectTab]);

  // Inbox→Chat-Brücke (P5b/4a): Event schaltet sichtbar auf den Chat-Tab.
  useEffect(() => {
    const onInbox = () => selectTab("chat");
    window.addEventListener("archon:inbox-to-chat", onInbox as EventListener);
    return () => window.removeEventListener("archon:inbox-to-chat", onInbox as EventListener);
  }, [selectTab]);

  const tabs = useMemo<ReadonlyArray<TabItem<OpsShellTab>>>(() => {
    const base: Array<TabItem<OpsShellTab>> = [
      { id: "foryou", label: t("ui.ops.tab_human", "Freigaben"), icon: <UserRound aria-hidden /> },
      { id: "projects", label: t("ui.ops.tab_operations", "Projekte"), icon: <LineIcon src="/static/img/cadre_icons/overview.png" alt="" className="h-10 w-10 object-contain" /> },
      { id: "chat", label: t("ui.ops.tab_chat", "Master Chat"), icon: <LineIcon src="/static/img/cadre_icons/chat.png" alt="" className="h-10 w-10 object-contain" /> },
      { id: "kanban", label: t("ui.ops.tab_kanban", "KANBAN"), icon: <LineIcon src="/static/img/cadre_icons/kanban.png?v=2026111113" alt="" className="h-10 w-10 object-contain" /> },
      { id: "org", label: t("ui.ops.tab_organisation", "Organisation"), icon: <LineIcon src="/static/img/cadre_icons/organisation.png?v=2026111113" alt="" className="h-10 w-10 object-contain" /> },
      { id: "workflows", label: t("ui.ops.tab_workflows", "Workflows"), icon: <LineIcon src="/static/img/cadre_icons/workflows.png?v=2026112045" alt="" className="h-10 w-10 object-contain" /> },
      ...(n8nVisible
        ? [{ id: "automation" as const, label: n8nSurface?.label || t("ui.ops.tab_n8n", "n8n-Automation"), icon: <LineIcon src="/static/img/cadre_icons/n8n.png?v=2026111113" alt="" className="h-10 w-10 object-contain" /> }]
        : []),
      { id: "calendar", label: t("ui.ops.tab_calendar", "Kalender"), icon: <LineIcon src="/static/img/cadre_icons/calendar.png?v=2026112045" alt="" className="h-10 w-10 object-contain" /> },
    ];
    for (const s of customOpsSurfaces) {
      base.push({
        id: `ext:${s.id}`,
        label: s.label || s.name,
        icon: <span className="flex h-10 w-10 items-center justify-center text-2xl">{s.icon || "🧩"}</span>,
      });
    }
    return base;
  }, [t, n8nVisible, n8nSurface?.label, customOpsSurfaces]);

  const headerMeta = useMemo(() => {
    if (tab.startsWith("ext:")) {
      const extId = tab.slice(4);
      const found = customOpsSurfaces.find((s) => s.id === extId);
      return {
        title: found?.label || found?.name || extId,
        subtitle: found?.subtitle || "ARCX v1.1 Sandboxed UI-Surface",
      };
    }
    const map: Record<string, { title: string; subtitle: string }> = {
      foryou: { title: t("ui.ops.tab_human", "Freigaben"), subtitle: "Alles, was auf dich wartet" },
      projects: { title: t("ui.ops.tab_operations", "Projekte"), subtitle: projectSummary },
      chat: { title: t("ui.ops.tab_chat", "Master Chat"), subtitle: "Direktkommunikation mit Orchestrator & Spezialisten" },
      kanban: { title: t("ui.ops.tab_kanban", "Kanban"), subtitle: "Aufgaben-Board, Delegation & Qualitäts-Gates" },
      org: { title: t("ui.ops.tab_organisation", "Organisation"), subtitle: orgSummary },
      workflows: { title: t("ui.ops.tab_workflows", "Workflows"), subtitle: flowSummary },
      automation: { title: t("ui.ops.tab_n8n", "n8n-Automation"), subtitle: "Webhook-Brücke & lokale Automations-Flows" },
      calendar: { title: t("ui.ops.tab_calendar", "Kalender"), subtitle: calendarSummary },
    };
    return map[tab] ?? map.projects!;
  }, [tab, t, customOpsSurfaces, projectSummary, orgSummary, flowSummary, calendarSummary]);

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
              onChange={(next) => {
                startDecided.current = true;
                if (next === "foryou") closeForYou();
                selectTab(next);
              }}
              aria-label={t("nav.operations", "Operations")}
              className="pb-2.5"
            />
          }
        />
      }
    >

      <div className="relative mt-3 min-h-0 flex-1">
        {isTabMounted(mountedTabs, tab, "foryou") && (
          <section className={paneClass("foryou")} aria-label={t("ui.ops.tab_human", "Freigaben")}>
            <ForYouView active={tab === "foryou"} />
          </section>
        )}

        {isTabMounted(mountedTabs, tab, "projects") && (
          <section className={paneClass("projects")} aria-label={t("ui.ops.tab_operations", "Projekte")}>
            <ProjectsPanel onOpenChat={openChat} onSummary={setProjectSummary} />
          </section>
        )}

        {isTabMounted(mountedTabs, tab, "chat") && (
          <section className={tab === "chat" ? "absolute inset-0 flex flex-col min-h-0" : "hidden"} aria-label={t("ui.ops.tab_chat", "Master-Chat")}>
            <Suspense fallback={<PanelFallback />}>
              <MasterChatView />
            </Suspense>
          </section>
        )}

        {isTabMounted(mountedTabs, tab, "kanban") && (
          <section className={paneClass("kanban")} aria-label={t("ui.ops.tab_kanban", "Kanban")}>
            <Suspense fallback={<PanelFallback />}>
              <OperationsKanbanView />
            </Suspense>
          </section>
        )}

        {isTabMounted(mountedTabs, tab, "org") && (
          <section className={paneClass("org")} aria-label={t("ui.ops.tab_organisation", "Organisation")}>
            <Suspense fallback={<PanelFallback />}>
              <OrgOperationsView onSummary={setOrgSummary} />
            </Suspense>
          </section>
        )}

        {isTabMounted(mountedTabs, tab, "workflows") && (
          <section className={paneClass("workflows")} aria-label={t("ui.ops.tab_workflows", "Workflows")}>
            <Suspense fallback={<PanelFallback />}>
              <WorkflowsView onSummary={setFlowSummary} visible={tab === "workflows"} />
            </Suspense>
          </section>
        )}

        {isTabMounted(mountedTabs, tab, "automation") && (
          <section className={paneClass("automation")} aria-label={t("ui.ops.tab_n8n", "n8n-Automation")}>
            <Suspense fallback={<PanelFallback />}>
              <N8nAutomationView />
            </Suspense>
          </section>
        )}

        {isTabMounted(mountedTabs, tab, "calendar") && (
          <section className={paneClass("calendar")} aria-label={t("ui.ops.tab_calendar", "Kalender")}>
            <Suspense fallback={<PanelFallback />}>
              <CalendarView onSummary={setCalendarSummary} />
            </Suspense>
          </section>
        )}

        {customOpsSurfaces.map((s) => {
          const extTab = `ext:${s.id}` as OpsShellTab;
          if (!isTabMounted(mountedTabs, tab, extTab)) return null;
          return (
            <section
              key={s.id}
              className={tab === extTab ? "absolute inset-0 flex flex-col min-h-0" : "hidden"}
              aria-label={s.label || s.name}
            >
              <Suspense fallback={<PanelFallback />}>
                <ExtensionSurfaceView extensionId={s.id} />
              </Suspense>
            </section>
          );
        })}
      </div>
    </PageShell>
  );
}
