import { FileText, Inbox as InboxIcon, RefreshCw } from "lucide-react";
import { Badge, Button, EmptyState, Input, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { InboxChannel } from "@/lib/api";
import { InboxItemRow } from "./InboxItemRow";
import {
  CHANNELS,
  CHANNEL_TONES,
  type AnnotationMap,
  type InboxAnnotation,
  type MarkerColor,
  type QuickFilter,
  type TFn,
  filterItems,
  itemKey,
} from "./shared";

export function ChannelTabs({
  active,
  counts,
  total,
  onChange,
}: {
  active: InboxChannel | "all";
  counts: Record<string, number>;
  total: number;
  onChange: (channel: InboxChannel | "all") => void;
}) {
  const entries: Array<{ id: InboxChannel | "all"; label: string; count: number }> = [
    { id: "all", label: "Alle", count: total },
    ...CHANNELS.map((channel) => ({
      id: channel.id as InboxChannel | "all",
      label: channel.fallback,
      count: counts[channel.id] ?? 0,
    })),
  ];

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {entries.map((entry) => {
        const isActive = active === entry.id;
        return (
          <button
            key={entry.id}
            type="button"
            onClick={() => onChange(entry.id)}
            aria-pressed={isActive}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-2.5 py-1 text-xs transition-colors cursor-pointer",
              isActive
                ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] font-semibold text-[var(--accent-primary)]"
                : "border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--text-muted)] hover:text-[var(--text-primary)]",
            )}
          >
            <span>{entry.label}</span>
            <span className="rounded-[var(--radius-full)] bg-[var(--surface-muted)] px-1.5 font-mono text-[10px] text-[var(--text-secondary)]">
              {entry.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function QuickFilterBar({
  quick,
  marker,
  markedCount,
  query,
  onQuick,
  onMarker,
  onQuery,
  onRefresh,
  onSync,
  refreshing,
  syncing,
  t,
}: {
  quick: QuickFilter;
  marker: MarkerColor | null;
  markedCount: number;
  query: string;
  onQuick: (value: QuickFilter) => void;
  onMarker: (value: MarkerColor | null) => void;
  onQuery: (value: string) => void;
  onRefresh: () => void;
  onSync: () => void;
  refreshing: boolean;
  syncing: boolean;
  t: TFn;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2 py-1.5">
      <div className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--surface-card)] p-0.5">
        <button
          type="button"
          onClick={() => onQuick("all")}
          aria-pressed={quick === "all"}
          className={cn(
            "rounded-[var(--radius-xs)] px-2 py-0.5 text-[11px] transition-colors cursor-pointer",
            quick === "all"
              ? "bg-[var(--accent-soft)] font-bold text-[var(--accent-primary)]"
              : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
          )}
        >
          {t("view.inbox.quick_filter_all", "Alle")}
        </button>
        <button
          type="button"
          onClick={() => onQuick("marked")}
          aria-pressed={quick === "marked"}
          className={cn(
            "rounded-[var(--radius-xs)] px-2 py-0.5 text-[11px] transition-colors cursor-pointer",
            quick === "marked"
              ? "bg-[var(--accent-soft)] font-bold text-[var(--accent-primary)]"
              : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
          )}
        >
          {t("view.inbox.quick_filter_pinned", "Markiert")} ({markedCount})
        </button>
      </div>

      <MarkerFilterRow active={marker} onChange={onMarker} t={t} />

      <div className="ml-auto flex min-w-[180px] flex-1 items-center gap-1.5 sm:max-w-[280px]">
        <Input
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder={t("view.inbox.ph_filter", "Suchen…")}
          aria-label={t("view.inbox.ph_filter", "Suchen…")}
          className="h-7 text-[11px]"
        />
        {query && (
          <Button variant="ghost" size="xs" onClick={() => onQuery("")} title="Suche leeren">
            ×
          </Button>
        )}
      </div>

      <div className="flex items-center gap-1">
        <Button variant="secondary" size="xs" onClick={onRefresh} disabled={refreshing}>
          <RefreshCw className={cn("mr-1 h-3 w-3", refreshing && "animate-spin")} />
          Neu laden
        </Button>
        <Button variant="primary" size="xs" onClick={onSync} disabled={syncing}>
          {t("view.inbox.sync", "E-Mails synchronisieren")}
        </Button>
      </div>
    </div>
  );
}

export function MarkerFilterRow({
  active,
  onChange,
  t,
}: {
  active: MarkerColor | null;
  onChange: (value: MarkerColor | null) => void;
  t: TFn;
}) {
  return (
    <div className="flex items-center gap-1 pl-1">
      {(["red", "orange", "yellow", "green", "blue"] as MarkerColor[]).map((color) => {
        const isActive = active === color;
        const dotClass: Record<MarkerColor, string> = {
          red: "bg-[var(--status-danger)]",
          orange: "bg-[var(--status-warning)]",
          yellow: "bg-[var(--status-info)]",
          green: "bg-[var(--status-success)]",
          blue: "bg-[var(--accent-primary)]",
        };
        return (
          <button
            key={color}
            type="button"
            aria-pressed={isActive}
            title={`Filter: ${color}`}
            onClick={() => onChange(isActive ? null : color)}
            className={cn(
              "h-3.5 w-3.5 rounded-full border-2 transition-transform cursor-pointer",
              dotClass[color],
              isActive
                ? "scale-125 border-[var(--text-primary)]"
                : "border-transparent opacity-70 hover:opacity-100",
            )}
          />
        );
      })}
      {active && (
        <Button variant="ghost" size="xs" onClick={() => onChange(null)}>
          {t("view.inbox.color_reset", "zurücksetzen")}
        </Button>
      )}
    </div>
  );
}

export function ItemColumn({
  channel,
  items,
  annotations,
  selectedKey,
  onSelect,
  onToggleColor,
  onTogglePin,
  emptyHint,
  t,
}: {
  channel: InboxChannel;
  items: ReturnType<typeof filterItems>;
  annotations: AnnotationMap;
  selectedKey: string | null;
  onSelect: (key: string) => void;
  onToggleColor: (key: string, color: MarkerColor) => void;
  onTogglePin: (key: string) => void;
  emptyHint: string;
  t: TFn;
}) {
  const meta = CHANNELS.find((entry) => entry.id === channel);
  const label = meta?.fallback ?? channel;
  const tone = CHANNEL_TONES[channel];

  return (
    <div className="flex min-h-0 min-w-0 flex-col gap-1.5">
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-1.5">
          <FileText className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          <span className="text-[11px] font-semibold text-[var(--text-primary)]">
            {t(`view.inbox.col_${channel}`, label)}
          </span>
        </div>
        <Badge tone={tone}>{items.length}</Badge>
      </div>

      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
        {items.length === 0 ? (
          <div className="rounded-[var(--radius-sm)] border border-dashed border-[var(--border-subtle)] px-2 py-4 text-center text-[10px] leading-relaxed text-[var(--text-muted)]">
            {emptyHint}
          </div>
        ) : (
          items.map((item) => {
            const key = itemKey(item, channel);
            const annotation: InboxAnnotation | undefined = annotations[key];
            return (
              <InboxItemRow
                key={key}
                item={item}
                annotation={annotation}
                selected={selectedKey === key}
                onSelect={() => onSelect(key)}
                onToggleColor={(color) => onToggleColor(key, color)}
                onTogglePin={() => onTogglePin(key)}
              />
            );
          })
        )}
      </div>
    </div>
  );
}

export function ItemsSkeleton() {
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      {[0, 1, 2, 3].map((column) => (
        <div key={column} className="space-y-1.5">
          <Skeleton className="h-4 w-24" />
          {[0, 1, 2].map((row) => (
            <Skeleton key={row} className="h-16 w-full" />
          ))}
        </div>
      ))}
    </div>
  );
}

export function ItemsEmpty({ t }: { t: TFn }) {
  return (
    <EmptyState
      icon={<InboxIcon className="h-8 w-8" />}
      title={t("view.inbox.empty_all", "Posteingang ist leer")}
      description={t(
        "view.inbox.empty_all_hint",
        "Sobald Webhooks, interne Ereignisse, E-Mails oder Messenger-Nachrichten eingehen, erscheinen sie hier.",
      )}
    />
  );
}
