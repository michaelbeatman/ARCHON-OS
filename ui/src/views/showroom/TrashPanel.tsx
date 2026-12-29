import { useState } from "react";
import { ChevronDown, Trash2 } from "lucide-react";
import { TextLink } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { ShowroomFileEntry } from "@/lib/api";
import { readableName } from "@/lib/readableName";
import type { ShowroomController } from "./useShowroom";
import { formatBytes, isTrashProject } from "./shared";

/** Papierkorb als Zeile unter dem Dateibaum; klappt nur auf, wenn etwas darin liegt. */
export function TrashPanel({
  controller,
  onRequestRestore,
  onRequestPurge,
}: {
  controller: ShowroomController;
  onRequestRestore: (entry: ShowroomFileEntry) => void;
  onRequestPurge: (entry: ShowroomFileEntry) => void;
}) {
  const [open, setOpen] = useState(false);
  const items = controller.projects.filter(isTrashProject).flatMap((project) => project.root_files ?? []);
  return (
    <div className="shrink-0 border-t border-[var(--ds-border)]">
      {open && items.length ? (
        <ul className="max-h-56 overflow-y-auto pt-2">
          {items.map((entry) => (
            <li key={entry.path} className="space-y-0.5 border-b border-[var(--ds-border)] px-1.5 py-2 last:border-b-0">
              <p className="truncate text-[13px]" title={`${entry.name} · ${formatBytes(entry.size)}`}>
                {readableName(entry.name)}
              </p>
              <p className="flex gap-4">
                <TextLink disabled={controller.busy !== null} onClick={() => onRequestRestore(entry)}>
                  Wiederherstellen
                </TextLink>
                <TextLink disabled={controller.busy !== null} className="text-[var(--ds-danger)]!" onClick={() => onRequestPurge(entry)}>
                  Endgültig vernichten
                </TextLink>
              </p>
            </li>
          ))}
        </ul>
      ) : null}
      <button
        type="button"
        disabled={!items.length}
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open && items.length > 0}
        className="flex w-full items-center gap-2 px-1.5 py-3 text-left text-[13.5px] enabled:cursor-pointer"
      >
        <Trash2 className="h-4 w-4 text-[var(--ds-text-muted)]" />
        <span className="flex-1">Papierkorb</span>
        <span className="text-xs text-[var(--ds-text-muted)]">{items.length || "leer"}</span>
        {items.length ? <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} /> : null}
      </button>
    </div>
  );
}
