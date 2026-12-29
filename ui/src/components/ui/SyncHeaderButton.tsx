import { LineIcon } from "@/components/ui/LineIcon";
import { cn } from "@/lib/cn";

export interface SyncHeaderButtonProps {
  onClick: () => void;
  disabled?: boolean;
  spinning?: boolean;
  title?: string;
  className?: string;
}

/**
 * Einheitlicher Header-Sync-Button (sync_icon.png + graue Beschriftung, Rot bleibt Auswahl und Gefahr),
 * konsistent über alle PageHeader-Views.
 */
export function SyncHeaderButton({
  onClick,
  disabled = false,
  spinning = false,
  title = "Inhalte aktualisieren (Sync)",
  className,
}: SyncHeaderButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label="Sync"
      className={cn(
        "os-sync-btn flex shrink-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[var(--ds-radius-lg)] border-0 bg-transparent px-1.5 py-1 transition hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
    >
      <LineIcon
        src="/static/img/sync_icon.png"
        alt="Sync"
        className={cn("pointer-events-none h-10 w-10 object-contain", spinning && "animate-spin")}
      />
      <span className="pointer-events-none text-xs font-medium leading-none text-[var(--ds-text-muted)]">
        Sync
      </span>
    </button>
  );
}
