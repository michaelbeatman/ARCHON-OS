import { useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { InboxChannel, InboxItem } from "@/lib/api";
import { NoticeBanner } from "./Feedback";
import { FilePreviewPanel } from "./FilePreviewPanel";
import {
  ChannelTabs,
  ItemColumn,
  ItemsEmpty,
  ItemsSkeleton,
  QuickFilterBar,
} from "./InboxItemsList";
import type { InboxController } from "./useInbox";
import type { useInboxAnnotations } from "./useInboxAnnotations";
import {
  CHANNELS,
  type AnnotationMap,
  type MarkerColor,
  type QuickFilter,
  type TFn,
  filterItems,
  hasInlineBody,
  isPreviewablePath,
  itemKey,
} from "./shared";

export function InboxItemsPanel({
  controller,
  store,
  t,
}: {
  controller: InboxController;
  store: ReturnType<typeof useInboxAnnotations>;
  t: TFn;
}) {
  const [channel, setChannel] = useState<InboxChannel | "all">("all");
  const [quick, setQuick] = useState<QuickFilter>("all");
  const [marker, setMarker] = useState<MarkerColor | null>(null);
  const [query, setQuery] = useState("");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const { buckets, counts, total, itemsLoading, itemsError, syncing, syncNotice, syncError } =
    controller;

  const filtered = useMemo(() => {
    const options = { query, quick, marker, annotations: store.annotations };
    const result: Record<InboxChannel, InboxItem[]> = {
      webhook: filterItems(buckets.webhook, "webhook", options),
      internal: filterItems(buckets.internal, "internal", options),
      email: filterItems(buckets.email, "email", options),
      messenger: filterItems(buckets.messenger, "messenger", options),
    };
    return result;
  }, [buckets, query, quick, marker, store.annotations]);

  const visibleTotal = useMemo(
    () =>
      filtered.webhook.length +
      filtered.internal.length +
      filtered.email.length +
      filtered.messenger.length,
    [filtered],
  );

  const selected = useMemo(() => {
    if (!selectedKey) return { item: null as InboxItem | null, channel: null as InboxChannel | null };
    for (const entry of CHANNELS) {
      const match = buckets[entry.id].find((row) => itemKey(row, entry.id) === selectedKey);
      if (match) return { item: match, channel: entry.id };
    }
    return { item: null, channel: null };
  }, [buckets, selectedKey]);

  const handleSelect = (key: string, item: InboxItem) => {
    setSelectedKey(key);
    // Only rows whose `path` is a real absolute path can be read through
    // `/api/views/inbox/file`. Pseudo-schemes (`watchdog://`, `paperclip://`,
    // `webhook://`) and the telegram session label must never be fetched —
    // their `content`/`preview` is already the body.
    const needsFile = !hasInlineBody(item) && isPreviewablePath(item.path);
    if (needsFile && item.path) {
      void controller.openPreview(item.path);
    } else {
      controller.closePreview();
    }
  };

  const activeColumns: InboxChannel[] =
    channel === "all" ? CHANNELS.map((entry) => entry.id) : [channel];

  const emptyHint =
    quick === "marked" || marker || query
      ? "Kein Treffer für den aktuellen Filter."
      : t("view.inbox.empty_all", "Keine Einträge");

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ChannelTabs active={channel} counts={counts} total={total} onChange={setChannel} />
        <div className="flex items-center gap-2 text-[10px] text-[var(--text-muted)]">
          <span className="font-mono">
            {visibleTotal}/{total} sichtbar
          </span>
          {controller.lastLoaded && <span>zuletzt: {controller.lastLoaded}</span>}
          <Button
            variant="ghost"
            size="xs"
            onClick={() => void controller.reloadItems()}
            title="Neu laden"
          >
            <RefreshCw className={cn("h-3 w-3", itemsLoading && "animate-spin")} />
          </Button>
        </div>
      </div>

      <QuickFilterBar
        quick={quick}
        marker={marker}
        markedCount={store.markedCount}
        query={query}
        onQuick={setQuick}
        onMarker={setMarker}
        onQuery={setQuery}
        onRefresh={() => void controller.reloadItems()}
        onSync={() => void controller.syncEmails()}
        refreshing={itemsLoading}
        syncing={syncing}
        t={t}
      />

      {syncNotice && (
        <NoticeBanner tone="success" onDismiss={controller.clearSyncNotice}>
          {syncNotice}
        </NoticeBanner>
      )}
      {syncError && (
        <NoticeBanner tone="danger" title="E-Mail-Sync" onDismiss={controller.clearSyncNotice}>
          {syncError}
        </NoticeBanner>
      )}
      {itemsError && (
        <NoticeBanner tone="danger" title="Posteingang konnte nicht geladen werden">
          {itemsError}
        </NoticeBanner>
      )}

      {itemsLoading && total === 0 ? (
        <ItemsSkeleton />
      ) : total === 0 ? (
        <ItemsEmpty t={t} />
      ) : (
        <div
          className={cn(
            "grid gap-3",
            controller.previewPath || selectedKey
              ? "xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
              : "md:grid-cols-2 xl:grid-cols-4",
          )}
        >
          <div
            className={cn(
              "grid min-h-0 gap-3",
              selectedKey
                ? "sm:grid-cols-2"
                : activeColumns.length === 1
                  ? "grid-cols-1"
                  : "sm:grid-cols-2",
            )}
          >
            {activeColumns.map((channelId) => (
              <ItemColumn
                key={channelId}
                channel={channelId}
                items={filtered[channelId]}
                annotations={store.annotations as AnnotationMap}
                selectedKey={selectedKey}
                onSelect={(key) => {
                  const item = buckets[channelId].find(
                    (row) => itemKey(row, channelId) === key,
                  );
                  if (item) handleSelect(key, item);
                  else setSelectedKey(key);
                }}
                onToggleColor={store.toggleColor}
                onTogglePin={store.togglePin}
                emptyHint={emptyHint}
                t={t}
              />
            ))}
          </div>

          {selectedKey && (
            <div className="min-h-0 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-card)] p-3">
              <FilePreviewPanel
                item={selected.item}
                channel={selected.channel}
                annotation={
                  selected.item && selected.channel
                    ? store.annotationFor(selected.item, selected.channel)
                    : undefined
                }
                fileBody={controller.previewBody}
                fileLoading={controller.previewLoading}
                fileError={controller.previewError}
                fileGate={controller.previewGate}
                onClose={() => {
                  setSelectedKey(null);
                  controller.closePreview();
                }}
                onToggleColor={(color) =>
                  selected.item &&
                  store.toggleColor(itemKey(selected.item, selected.channel ?? "internal"), color)
                }
                onTogglePin={() =>
                  selected.item &&
                  store.togglePin(itemKey(selected.item, selected.channel ?? "internal"))
                }
                onRemoveMarker={() => {
                  if (!selected.item) return;
                  const key = itemKey(selected.item, selected.channel ?? "internal");
                  const current = store.annotations[key]?.color;
                  if (current) store.toggleColor(key, current);
                }}
                t={t}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
