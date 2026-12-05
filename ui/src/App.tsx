import { Suspense, memo, useCallback, useEffect, useMemo, useState } from "react";
import { DASHBOARD, NAV_ITEMS } from "@/nav/navigation";
import { Sidebar } from "@/shell/Sidebar";
import { GENERATED_VIEWS } from "@/views/generated";
import { SubStateSwitch } from "@/views/SubStateSwitch";
import { AgentProfilesData } from "@/views/AgentProfilesData";
import { DataLists } from "@/views/DataLists";
import { AuditLogTable } from "@/views/AuditLogTable";
import { installLegacyActions } from "@/lib/legacyActions";
import { DialogHost } from "@/shell/DialogHost";
import { KanbanBoard } from "@/views/KanbanBoard";
import { ApprovalPoliciesData } from "@/views/ApprovalPoliciesData";
import { CrmData } from "@/views/CrmData";
import { BoardroomData } from "@/views/BoardroomData";
import { MasterChatData } from "@/views/MasterChatData";
import { MasterChatCore } from "@/views/MasterChatCore";
import { AgentChatCore } from "@/views/AgentChatCore";
import { OperationsData } from "@/views/OperationsData";
import { InboxData } from "@/views/InboxData";
import { LogStreamData } from "@/views/LogStreamData";
import { AgentProfilesSubData } from "@/views/AgentProfilesSubData";
import { FinanceData } from "@/views/FinanceData";
import { GuardianData } from "@/views/GuardianData";
import { LibraryData } from "@/views/LibraryData";
import { ResearchData } from "@/views/ResearchData";
import { ShowroomData } from "@/views/ShowroomData";
import { WatchdogData } from "@/views/WatchdogData";
import { PluginsData } from "@/views/PluginsData";
import { useDomEpoch } from "@/lib/domEpoch";
import { I18nProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/lib/theme";

const BASE_PATH = "/app";

function currentPath(): string {
  const raw = window.location.pathname;
  if (!raw.startsWith(BASE_PATH)) return DASHBOARD.path;
  const stripped = raw.slice(BASE_PATH.length);
  return stripped === "" || stripped === "/" ? DASHBOARD.path : stripped.replace(/\/+$/, "");
}

/**
 * Datenschicht: alle Datenkomponenten gemeinsam — EIN Mount-Ort.
 *
 * key={domEpoch}: SubStateSwitch tauscht beim Tab-Klick die gesamte View-Wurzel
 * gegen den erfassten Substate-Snapshot. Die Komponenten hier lösen ihre
 * Portal-Ziele nur beim Mount auf — deshalb werden sie bei jedem Wurzel-Tausch
 * frisch gemountet und docken an die Container des NEUEN Baums an
 * („Mechanismus bleibt, Snapshots werden gefüllt“). DialogHost bewusst NICHT
 * hier: offene Dialoge dürfen einen Tab-Wechsel überleben.
 *
 * Komponenten OHNE eigenes viewId-Gate (rendern aktiv los) werden hier per
 * Bedingung nur in ihrer Ansicht gemountet; die mit Gate (Boardroom/Inbox/
 * LogStream) entscheidet die Komponente selbst.
 */
function DataLayer({ viewId }: { viewId: string }) {
  return (
    <>
      <AgentProfilesData />
      <DataLists viewId={viewId} />
      <AuditLogTable viewId={viewId} />
      <KanbanBoard viewId={viewId} />
      <ApprovalPoliciesData viewId={viewId} />
      <CrmData viewId={viewId} />
      <MasterChatData viewId={viewId} />
      <MasterChatCore viewId={viewId} />
      <OperationsData viewId={viewId} />
      <BoardroomData viewId={viewId} />
      <InboxData viewId={viewId} />
      <LogStreamData viewId={viewId} />
      {viewId === "agent-profiles" && <AgentProfilesSubData />}
      <AgentChatCore />
      {viewId === "finance" && <FinanceData />}
      {viewId === "guardian" && <GuardianData />}
      {viewId === "library" && <LibraryData />}
      {viewId === "research" && <ResearchData />}
      {viewId === "showroom" && <ShowroomData />}
      {viewId === "watchdog" && <WatchdogData />}
      {viewId === "plugins" && <PluginsData viewId={viewId} />}
    </>
  );
}

function AppShell() {
  const [path, setPath] = useState<string>(currentPath);
  const domEpoch = useDomEpoch();

  // Master Chat ist kein eigener Menüpunkt mehr, sondern ein Tab in Operations.
  // Alte Links (/app/master-chat) werden dorthin umgeleitet.
  useEffect(() => {
    // Master Chat und Workflow-Engine sind Tabs von Operations, keine eigenen
    // Menüpunkte. Alte Links werden dorthin umgeleitet.
    if (path === "/master-chat" || path === "/workflow-engine") {
      window.history.replaceState(null, "", `${BASE_PATH}/operations`);
      setPath("/operations");
    }
  }, [path]);

  useEffect(() => {
    const onPop = () => setPath(currentPath());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    installLegacyActions();
  }, []);

  const navigate = useCallback((next: string) => {
    const normalized = next.startsWith("/") ? next : `/${next}`;
    window.history.pushState(null, "", `${BASE_PATH}${normalized}`);
    setPath(normalized);
  }, []);

  const isDashboard = path === DASHBOARD.path || path === "/";
  const navItem = NAV_ITEMS.find((i) => i.path === path);
  const key = isDashboard ? "dashboard" : navItem?.id ?? "";
  const View = GENERATED_VIEWS[key];
  // Die statischen Views dürfen nicht neu rendern: ein Re-Render würde den
  // Portal-Inhalt der Datenlisten und das ausgeblendete Capture-Gerüst
  // zurücksetzen. memoisiert hält beides stabil.
  const FrozenView = useMemo(
    () => (View ? memo(View) : null),
    [View],
  );

  return (
    <div
      style={{
        display: "flex",
        height: "100vh",
        overflow: "hidden",
        background: "var(--page-bg, #f8fafc)",
        fontFamily: "'Outfit', sans-serif",
      }}
    >
      <Sidebar activePath={isDashboard ? DASHBOARD.path : path} onNavigate={navigate} />

      <main style={{ flex: 1, minWidth: 0, height: "100vh", overflow: "hidden", display: "flex", flexDirection: "column" }}>
        {View ? (
          <Suspense fallback={<div style={{ padding: 24, fontSize: 13, color: "#94a3b8" }}>Ansicht wird geladen …</div>}>
            <SubStateSwitch viewId={key} base={FrozenView ? <FrozenView /> : null} />
            {/* Datengetriebene Nachzügler: bei View-Wurzel-Tausch frisch mounten */}
            <DataLayer key={domEpoch} viewId={key} />
            <DialogHost />
          </Suspense>
        ) : (
          <div style={{ padding: 24, fontSize: 13, color: "#94a3b8" }}>
            Für <code>{path}</code> liegt noch keine Ansicht vor.
          </div>
        )}
      </main>
    </div>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <AppShell />
      </I18nProvider>
    </ThemeProvider>
  );
}
