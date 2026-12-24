import { CircleCheckBig, Clapperboard, Mic, PackageCheck, Signpost, type LucideIcon } from "lucide-react";
import type { ForYouAction } from "@/lib/api/forYou";
import { cn } from "@/lib/cn";

interface ActionKind {
  label: string;
  /** Beschriftung des Knopfs, der das passende Werkzeug öffnet. */
  button: string;
  icon: LucideIcon;
  badge: string;
  tile: string;
}

/** Feste Zuordnung: jede Aufgabenart hat überall dasselbe Symbol, dieselbe Farbe und dasselbe Wort. */
export const ACTION_KINDS: Record<ForYouAction, ActionKind> = {
  entscheiden: {
    label: "Entscheiden",
    button: "Jetzt entscheiden",
    icon: Signpost,
    badge: "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-text-secondary)] dark:text-[var(--ds-text-secondary)]",
    tile: "bg-violet-600",
  },
  freigeben: {
    label: "Freigeben",
    button: "Ansehen und freigeben",
    icon: CircleCheckBig,
    badge: "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-warning)] dark:text-[var(--ds-warning)]",
    tile: "bg-amber-600",
  },
  aufnehmen: {
    label: "Aufnehmen",
    button: "Aufnahme öffnen",
    icon: Mic,
    badge: "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-danger)] dark:text-[var(--ds-danger)]",
    tile: "bg-rose-600",
  },
  clips: {
    label: "Clips hochladen",
    button: "Clips ablegen",
    icon: Clapperboard,
    badge: "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-text-secondary)] dark:text-[var(--ds-text-secondary)]",
    tile: "bg-sky-600",
  },
  abnehmen: {
    label: "Abnehmen",
    button: "Ansehen und abnehmen",
    icon: PackageCheck,
    badge: "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-success)] dark:text-[var(--ds-success)]",
    tile: "bg-emerald-600",
  },
};

export function buttonLabel(actions: ForYouAction[]): string {
  return actions.length > 1 ? "Clips ablegen und aufnehmen" : ACTION_KINDS[actions[0] ?? "freigeben"].button;
}

export function ActionBadge({ action }: { action: ForYouAction }) {
  const kind = ACTION_KINDS[action];
  const Icon = kind.icon;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold",
        kind.badge,
      )}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {kind.label}
    </span>
  );
}

/** Großes Symbol links auf der Karte; bei zwei Aufgaben stehen beide übereinander. */
export function ActionTiles({ actions }: { actions: ForYouAction[] }) {
  return (
    <div className="hidden shrink-0 flex-col gap-1.5 @sm:flex" aria-hidden>
      {actions.map((action) => {
        const Icon = ACTION_KINDS[action].icon;
        return (
          <span
            key={action}
            className={cn("flex h-11 w-11 items-center justify-center rounded-xl text-white", ACTION_KINDS[action].tile)}
          >
            <Icon className="h-6 w-6" />
          </span>
        );
      })}
    </div>
  );
}
