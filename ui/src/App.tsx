import { Suspense, memo, useCallback, useEffect, useMemo, useState } from "react";
import { DASHBOARD, NAV_ITEMS } from "@/nav/navigation";
import { Sidebar } from "@/shell/Sidebar";
import { ErrorBoundary } from "@/shell/ErrorBoundary";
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
      <DataLists viewId={viewId} />
      {viewId === "agent-profiles" && <AgentProfilesData />}
      {viewId === "agent-profiles" && <AgentProfilesSubData />}
      {viewId === "agent-profiles" && <AgentChatCore />}
      {viewId === "log-stream" && <AuditLogTable viewId={viewId} />}
      {viewId === "log-stream" && <LogStreamData viewId={viewId} />}
      {(viewId === "operations" || viewId === "dashboard") && <KanbanBoard viewId={viewId} />}
      {viewId === "operations" && <MasterChatData viewId={viewId} />}
      {viewId === "operations" && <MasterChatCore viewId={viewId} />}
      {viewId === "operations" && <OperationsData viewId={viewId} />}
      {viewId === "approval-policies" && <ApprovalPoliciesData viewId={viewId} />}
      {viewId === "addresses" && <CrmData viewId={viewId} />}
      {viewId === "ai-mastermind" && <BoardroomData viewId={viewId} />}
      {viewId === "inbox" && <InboxData viewId={viewId} />}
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

type AuthState = "checking" | "authenticated" | "unauthenticated";

function AppShell() {
  const [path, setPath] = useState<string>(currentPath);
  const [authState, setAuthState] = useState<AuthState>("checking");
  const domEpoch = useDomEpoch();

  // Zentrale Auth-Prüfung vor dem Mounten der Datenschicht:
  // Verhindert 401/429-Request-Stürme bei abgelaufener oder fehlender Session.
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    fetch("/api/auth/me", { credentials: "include", signal: controller.signal })
      .then((res) => {
        if (!active) return;
        if (res.status === 401 || res.status === 403) {
          setAuthState("unauthenticated");
        } else {
          setAuthState("authenticated");
        }
      })
      .catch(() => {
        if (active) setAuthState("authenticated");
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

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
        {authState === "unauthenticated" && (
          <div
            role="alert"
            style={{
              padding: "10px 18px",
              background: "rgba(245, 158, 11, 0.14)",
              borderBottom: "1px solid rgba(245, 158, 11, 0.35)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              fontSize: 13,
              color: "var(--foreground, #0f172a)",
            }}
          >
            <span>
              <strong>Anmeldung erforderlich:</strong> Keine aktive Session — Live-Daten sind pausiert.
            </span>
            <a
              href={`/login?next=${encodeURIComponent(`${BASE_PATH}${path}`)}`}
              style={{
                padding: "5px 12px",
                borderRadius: 8,
                background: "#ef233c",
                color: "#ffffff",
                fontWeight: 600,
                fontSize: 12,
                textDecoration: "none",
                whiteSpace: "nowrap",
              }}
            >
              Jetzt anmelden
            </a>
          </div>
        )}
        {View ? (
          <ErrorBoundary resetKey={`${key}:${domEpoch}`}>
            <Suspense fallback={<div style={{ padding: 24, fontSize: 13, color: "#94a3b8" }}>Ansicht wird geladen …</div>}>
              <SubStateSwitch viewId={key} base={FrozenView ? <FrozenView /> : null} />
              {/* Datengetriebene Nachzügler: nur bei aktiver Session mounten */}
              {authState === "authenticated" && <DataLayer key={domEpoch} viewId={key} />}
              <DialogHost />
            </Suspense>
          </ErrorBoundary>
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
