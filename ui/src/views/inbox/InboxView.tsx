import React, { useEffect, useMemo, useState } from "react";
import { Inbox as InboxIcon, Mail, Radar } from "lucide-react";
import { Badge, Button, Tabs } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import { CeoInboxPanel } from "./CeoInboxPanel";
import { InboxItemsPanel } from "./InboxItemsPanel";
import { WatcherConfigPanel } from "./WatcherConfigPanel";
import { SUB_TABS, type InboxTab, type TFn } from "./shared";
import { useInbox } from "./useInbox";
import { useInboxAnnotations } from "./useInboxAnnotations";

const TAB_ICONS: Record<InboxTab, React.ReactNode> = {
  items: <InboxIcon className="h-3.5 w-3.5" />,
  ceo: <Mail className="h-3.5 w-3.5" />,
  watcher: <Radar className="h-3.5 w-3.5" />,
};

export function InboxView() {
  const { t } = useI18n();
  const tFn: TFn = (key, fallback, params) => t(key, fallback, params);

  const [tab, setTab] = useState<InboxTab>("items");
  const controller = useInbox();
  const store = useInboxAnnotations();

  // CEO-Inbox and watcher config are loaded lazily on first visit.
  useEffect(() => {
    if (tab === "ceo" && !controller.loadedCeoOnce && !controller.ceoLoading) {
      void controller.loadCeoMessages();
    }
    if (tab === "watcher" && !controller.loadedWatcherOnce && !controller.watcherLoading) {
      void controller.loadWatcherConfig();
    }
  }, [
    tab,
    controller.loadedCeoOnce,
    controller.loadedWatcherOnce,
    controller.ceoLoading,
    controller.watcherLoading,
    controller.loadCeoMessages,
    controller.loadWatcherConfig,
  ]);

  const tabs = useMemo(
    () =>
      SUB_TABS.map((entry) => ({
        id: entry.id,
        label: tFn(`view.inbox.tab_${entry.id}`, entry.fallback),
        icon: TAB_ICONS[entry.id],
        badge:
          entry.id === "items"
            ? controller.total
            : entry.id === "ceo"
              ? (controller.ceoCounts?.total ?? undefined)
              : undefined,
      })),
    [tFn, controller.total, controller.ceoCounts],
  );

  return (
    <div className="space-y-3 p-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <h1 className="flex items-center gap-2 text-lg font-semibold text-[var(--text-primary)]">
            <InboxIcon className="h-4 w-4 text-[var(--accent-primary)]" />
            {tFn("view.inbox.title", "Posteingang & Triage")}
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            {tFn(
              "view.inbox.subtitle",
              "Dateieingang, E-Mail-Sync, CEO-Inbox und Inbox-Watcher an einer Stelle.",
            )}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <Badge tone="neutral">{controller.total} Items</Badge>
          {store.markedCount > 0 && (
            <Badge tone="accent">{store.markedCount} markiert</Badge>
          )}
          {store.markedCount > 0 && (
            <Button variant="ghost" size="xs" onClick={store.clearAll}>
              Markierungen löschen
            </Button>
          )}
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
        <Tabs items={tabs} value={tab} onChange={(value) => setTab(value as InboxTab)} />
        <span className={cn("font-mono text-[10px] text-[var(--text-muted)]")}>
          {tab === "items" ? "/api/views/inbox/items" : tab === "ceo" ? "/api/ceo-inbox/messages" : "/api/inbox-watcher/config"}
        </span>
      </div>

      {tab === "items" && <InboxItemsPanel controller={controller} store={store} t={tFn} />}
      {tab === "ceo" && <CeoInboxPanel controller={controller} t={tFn} />}
      {tab === "watcher" && <WatcherConfigPanel controller={controller} t={tFn} />}
    </div>
  );
}

export default InboxView;
