import { useMemo, useState } from "react";
import { Bot, Container, Radio, ShieldCheck } from "lucide-react";
import { Badge, Card, Tabs, type TabItem } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import { AuditLogTab } from "./AuditLogTab";
import { CommFeedTab } from "./CommFeedTab";
import { LogConsolePanel } from "./LogConsolePanel";
import { StreamSourceSidebar } from "./StreamSourceSidebar";
import { AVAILABLE_CONTAINERS, type LogStreamSubTab } from "./shared";
import { useLogStream } from "./useLogStream";

export function LogStreamView() {
  const { t } = useI18n();
  const [subTab, setSubTab] = useState<LogStreamSubTab>("containers");
  const [commCount, setCommCount] = useState<number>(0);

  const stream = useLogStream(subTab);

  const subTabItems = useMemo<ReadonlyArray<TabItem<LogStreamSubTab>>>(
    () => [
      {
        id: "containers",
        label: t("view.log_stream.tab_containers", "Container"),
        title: t("view.log_stream.title_tab_containers", "Docker Container Logs"),
        icon: <Container className="w-3.5 h-3.5" />,
        badge: AVAILABLE_CONTAINERS.length,
      },
      {
        id: "profiles",
        label: t("view.log_stream.tab_agents", "Agenten"),
        title: t("view.log_stream.title_tab_agents", "Hermes Agenten Logs"),
        icon: <Bot className="w-3.5 h-3.5" />,
        badge: stream.profiles.length || undefined,
      },
      {
        id: "audit",
        label: t("view.log_stream.tab_audit", "Audit"),
        title: t("view.log_stream.title_tab_audit", "GoBD / ISO 27001 Audit-Log"),
        icon: <ShieldCheck className="w-3.5 h-3.5" />,
      },
      {
        id: "comm",
        label: t("view.log_stream.tab_comm", "Kommunikation"),
        title: t("view.log_stream.title_tab_comm", "Agenten-Kommunikation & Funkverkehr"),
        icon: <Radio className="w-3.5 h-3.5" />,
        badge: commCount || undefined,
      },
    ],
    [t, stream.profiles.length, commCount],
  );

  const activeStreamTitle =
    subTab === "containers"
      ? stream.selectedContainer === "all"
        ? "Alle Container (Multi-Stream)"
        : `Container: ${stream.selectedContainer}`
      : `Hermes Profil: ${stream.activeProfile?.person_name || stream.activeProfile?.name || stream.selectedProfileId || "default"}`;

  return (
    <div className="flex flex-col h-full min-h-0 gap-3">
      <Card className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-base font-bold tracking-tight text-[var(--text-primary)]">
              Telemetrie &amp; Logs
            </h1>
            <Badge tone="success">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-success)] animate-pulse" />
              Live
            </Badge>
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
            Docker-Streams, Hermes Agentenprotokolle, GoBD/ISO-27001 Hash-Chain und Funkverkehr
          </p>
        </div>

        <Tabs items={subTabItems} value={subTab} onChange={setSubTab} />
      </Card>

      {(subTab === "containers" || subTab === "profiles") && (
        <div className="flex-1 min-h-0 flex gap-3 overflow-hidden">
          <StreamSourceSidebar mode={subTab} stream={stream} />
          <LogConsolePanel title={activeStreamTitle} stream={stream} />
        </div>
      )}

      {subTab === "audit" && <AuditLogTab />}

      {subTab === "comm" && <CommFeedTab onCountChange={setCommCount} />}
    </div>
  );
}

export default LogStreamView;
