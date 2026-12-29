import { useEffect, useState } from "react";
import { Link2, MessagesSquare, ScrollText, Zap } from "lucide-react";
import { PageHeader, PageShell, SyncHeaderButton, Tabs, type TabItem } from "@/components/ui";
import { useTabInUrl } from "@/lib/tabUrl";
import { AuditLogTab } from "./AuditLogTab";
import { CommFeedTab } from "./CommFeedTab";
import { EventsTab } from "./EventsTab";
import { ProtocolsTab } from "./ProtocolsTab";
import { useLogStream } from "./useLogStream";

type Tab = "logs" | "audit" | "events" | "comm";

const TABS: ReadonlyArray<TabItem<Tab>> = [
  { id: "logs", label: "Protokolle", icon: <ScrollText className="h-5 w-5" /> },
  { id: "audit", label: "Audit", icon: <Link2 className="h-5 w-5" /> },
  { id: "events", label: "Ereignisse", icon: <Zap className="h-5 w-5" /> },
  { id: "comm", label: "Nachrichten", icon: <MessagesSquare className="h-5 w-5" /> },
];

const SUBTITLES: Record<Tab, string> = {
  logs: "Was Dienste und Agenten gerade tun",
  audit: "Lückenloses Protokoll aller wichtigen Schritte",
  events: "Was etwas ausgelöst hat, und was daraus wurde",
  comm: "Was die Agenten untereinander schreiben",
};

const tabFromUrl = (): Tab | null => {
  const value = new URLSearchParams(window.location.search).get("tab");
  return TABS.some((t) => t.id === value) ? (value as Tab) : null;
};

export function LogStreamView() {
  const [tab, setTab] = useState<Tab>(() => tabFromUrl() ?? "logs");
  const [source, setSource] = useState<"containers" | "profiles">("containers");
  const [refreshToken, setRefreshToken] = useState(0);
  useEffect(() => {
    const onPop = () => {
      const next = tabFromUrl();
      if (next) setTab(next);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useTabInUrl(tab);
  // Außerhalb der Protokolle ruht das Abholen der Container-Zeilen.
  const stream = useLogStream(tab === "logs" ? source : tab === "audit" ? "audit" : tab);

  const sync = () => {
    setRefreshToken((v) => v + 1);
    if (tab === "logs") {
      void stream.fetchLogsOnce();
      void stream.fetchProfiles();
    }
    window.dispatchEvent(new CustomEvent("archon:sync"));
  };

  return (
    <PageShell
      noScroll
      padded={false}
      header={
        <PageHeader
          title="Telemetrie & Logs"
          subtitle={SUBTITLES[tab]}
          actions={<SyncHeaderButton onClick={sync} title="Neu laden" />}
          tabs={<Tabs variant="tiles" items={TABS} value={tab} onChange={setTab} aria-label="Telemetrie & Logs" />}
        />
      }
    >
      <div className="flex h-full min-h-0 flex-1 flex-col px-5 pt-1 pb-3">
        {tab === "logs" && <ProtocolsTab stream={stream} source={source} onSource={setSource} />}
        {tab === "audit" && <AuditLogTab profiles={stream.profiles} refreshToken={refreshToken} />}
        {tab === "events" && <EventsTab refreshToken={refreshToken} />}
        {tab === "comm" && <CommFeedTab refreshToken={refreshToken} />}
      </div>
    </PageShell>
  );
}

export default LogStreamView;
