import { Pin, PinOff } from "lucide-react";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { InboxItem } from "@/lib/api";
import {
  MARKER_BORDER,
  MARKER_COLORS,
  MARKER_DOT,
  type InboxAnnotation,
  type MarkerColor,
  formatWhen,
  itemBody,
  itemTitle,
  truncate,
} from "./shared";

export function MarkerDots({
  active,
  onToggle,
  compact = false,
}: {
  active?: MarkerColor;
  onToggle: (color: MarkerColor) => void;
  compact?: boolean;
}) {
  return (
    <div className={cn("flex items-center", compact ? "gap-1" : "gap-1.5")}>
      {MARKER_COLORS.map((marker) => {
        const isActive = active === marker.id;
        return (
          <button
            key={marker.id}
            type="button"
            title={marker.fallback}
            aria-label={marker.fallback}
            aria-pressed={isActive}
            onClick={(event) => {
              event.stopPropagation();
              onToggle(marker.id);
            }}
            className={cn(
              "rounded-full border-2 transition-transform cursor-pointer",
              compact ? "h-2.5 w-2.5" : "h-3 w-3",
              marker.dot,
              isActive
                ? "scale-125 border-[var(--text-primary)] ring-2 ring-[var(--ring-color)]"
                : "border-transparent opacity-60 hover:opacity-100 hover:scale-110",
            )}
          />
        );
      })}
    </div>
  );
}

export function PinButton({
  pinned,
  onToggle,
}: {
  pinned?: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      title={pinned ? "Vom Brett entfernen" : "Anheften"}
      aria-label={pinned ? "Vom Brett entfernen" : "Anheften"}
      aria-pressed={Boolean(pinned)}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      className={cn(
        "shrink-0 rounded-[var(--radius-xs)] p-1 transition-colors cursor-pointer",
        pinned
          ? "text-[var(--accent-primary)]"
          : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
      )}
    >
      {pinned ? <Pin className="h-3 w-3" /> : <PinOff className="h-3 w-3" />}
    </button>
  );
}

export function InboxItemRow({
  item,
  annotation,
  selected,
  onSelect,
  onToggleColor,
  onTogglePin,
}: {
  item: InboxItem;
  annotation?: InboxAnnotation;
  selected: boolean;
  onSelect: () => void;
  onToggleColor: (color: MarkerColor) => void;
  onTogglePin: () => void;
}) {
  const marker = annotation?.color;
  return (
    <div
      role="button"
      tabIndex={0}
      aria-current={selected}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
      className={cn(
        "group w-full text-left rounded-[var(--radius-sm)] border border-[var(--border-subtle)] px-2.5 py-2 transition-colors cursor-pointer",
        marker ? `border-l-2 ${MARKER_BORDER[marker]}` : "border-l-2 border-l-transparent",
        selected
          ? "bg-[var(--accent-soft)] border-[var(--accent-primary)]"
          : "bg-[var(--surface-card)] hover:bg-[var(--surface-muted)]",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          {marker && (
            <span
              className={cn("h-2 w-2 shrink-0 rounded-full", MARKER_DOT[marker])}
              aria-hidden="true"
            />
          )}
          {item.badge && (
            <Badge tone="neutral" className="shrink-0 font-mono font-sans! text-xs">
              {truncate(item.badge, 10)}
            </Badge>
          )}
          <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
            {truncate(itemTitle(item), 70)}
          </span>
        </div>
        <PinButton pinned={annotation?.pinned} onToggle={onTogglePin} />
      </div>

      {item.sender && (
        <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">Von: {item.sender}</p>
      )}

      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
        {truncate(itemBody(item).replace(/\s+/g, " "), 160)}
      </p>

      <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-1.5">
        <span className="font-mono font-sans! text-xs text-[var(--text-muted)]">{formatWhen(item)}</span>
        <MarkerDots active={marker} onToggle={onToggleColor} compact />
      </div>
    </div>
  );
}
