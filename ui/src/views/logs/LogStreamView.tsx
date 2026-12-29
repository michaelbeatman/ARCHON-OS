import { LineIcon } from "@/components/ui/LineIcon";
import { useMemo, useState } from "react";
import { Badge, PageHeader, PageShell, SyncHeaderButton, Tabs, type TabItem } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import { AuditLogTab } from "./AuditLogTab";
import { CommFeedTab } from "./CommFeedTab";
import { EventsTab } from "./EventsTab";
import { LogConsolePanel } from "./LogConsolePanel";
import { StreamSourceSidebar } from "./StreamSourceSidebar";
import { AVAILABLE_CONTAINERS, type LogStreamSubTab } from "./shared";
import { useLogStream } from "./useLogStream";

export function LogStreamView() {
  const { t } = useI18n();
  const [subTab, setSubTab] = useState<LogStreamSubTab>("containers");
  const [commCount, setCommCount] = useState<number>(0);
  const [eventsCount, setEventsCount] = useState<number>(0);

  const stream = useLogStream(subTab);

  const subTabItems = useMemo<ReadonlyArray<TabItem<LogStreamSubTab>>>(
    () => [
      {
        id: "containers",
        label: t("view.log_stream.tab_containers", "Container"),
        title: t("view.log_stream.title_tab_containers", "Docker Container Logs"),
        icon: <LineIcon src="/static/img/cadre_icons/telemetry_containers.png" alt="" className="h-10 w-10 object-contain" />,
        badge: AVAILABLE_CONTAINERS.length,
      },
      {
        id: "profiles",
        label: t("view.log_stream.tab_agents", "Agenten"),
        title: t("view.log_stream.title_tab_agents", "Hermes Agenten Logs"),
        icon: <LineIcon src="/static/img/cadre_icons/telemetry_agents.png" alt="" className="h-10 w-10 object-contain" />,
        badge: stream.profiles.length || undefined,
      },
      {
        id: "audit",
        label: t("view.log_stream.tab_audit", "Audit"),
        title: t("view.log_stream.title_tab_audit", "GoBD / ISO 27001 Audit-Log"),
        icon: <LineIcon src="/static/img/cadre_icons/telemetry_audit.png" alt="" className="h-10 w-10 object-contain" />,
      },
      {
        id: "events",
        label: t("view.log_stream.tab_events", "Events"),
        title: t("view.log_stream.title_tab_events", "Event-Bus & Workflow-Events"),
        icon: <LineIcon src="/static/img/cadre_icons/telemetry_eventbus.png" alt="" className="h-10 w-10 object-contain" />,
        badge: eventsCount || undefined,
      },
      {
        id: "comm",
        label: t("view.log_stream.tab_comm", "Kommunikation"),
        title: t("view.log_stream.title_tab_comm", "Agenten-Kommunikation & Funkverkehr"),
        icon: <LineIcon src="/static/img/cadre_icons/telemetry_comm.png" alt="" className="h-10 w-10 object-contain" />,
        badge: commCount || undefined,
      },
    ],
    [t, stream.profiles.length, commCount, eventsCount],
  );

  const activeStreamTitle =
    subTab === "containers"
      ? stream.selectedContainer === "all"
        ? "Alle Container (Multi-Stream)"
        : `Container: ${stream.selectedContainer}`
      : `Hermes Profil: ${stream.activeProfile?.person_name || stream.activeProfile?.name || stream.selectedProfileId || "default"}`;

  const activeTabLabel = subTabItems.find((x) => x.id === subTab)?.label ?? "Container";

  return (
    <PageShell
      noScroll
      padded={false}
      header={
        <PageHeader
          title={`Telemetrie & Logs — ${activeTabLabel}`}
          subtitle="Docker-Streams, Hermes Agentenprotokolle, GoBD/ISO-27001 Hash-Chain und Funkverkehr"
          badge={
            <Badge
              tone={stream.liveMode === "live" ? "success" : stream.liveMode === "probing" ? "neutral" : "warning"}
              title={stream.liveReason || undefined}
            >
              {stream.liveMode === "live" && (
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--ds-success)] animate-pulse" />
              )}
              {stream.liveMode === "live"
                ? "Live"
                : stream.liveMode === "probing"
                  ? "…"
                  : "Polling"}
            </Badge>
          }
          actions={
            <SyncHeaderButton
              onClick={() => window.dispatchEvent(new CustomEvent("archon:sync"))}
              title="Telemetrie & Logs aktualisieren (Sync)"
            />
          }
          tabs={
            <Tabs
              variant="tiles"
              items={subTabItems}
              value={subTab}
              onChange={setSubTab}
              aria-label="Telemetrie & Logs"
              className="pb-2.5"
            />
          }
        />
      }
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto gap-2 p-2 light:bg-white">

      {(subTab === "containers" || subTab === "profiles") && (
        <div className="flex-1 min-h-0 flex gap-3 overflow-hidden">
          <StreamSourceSidebar mode={subTab} stream={stream} />
          <LogConsolePanel title={activeStreamTitle} stream={stream} />
        </div>
      )}

      {subTab === "audit" && <AuditLogTab />}

      {subTab === "events" && <EventsTab onCountChange={setEventsCount} />}

      {subTab === "comm" && <CommFeedTab onCountChange={setCommCount} />}
      </div>
    </PageShell>
  );
}

export default LogStreamView;
