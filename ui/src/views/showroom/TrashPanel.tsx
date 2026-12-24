import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { Badge, Button, EmptyState } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { ShowroomFileEntry, ShowroomProject } from "@/lib/api";
import type { ShowroomController } from "./useShowroom";
import {
  type TFn,
  extBadge,
  formatBytes,
  isFolderEntry,
  isTrashProject,
} from "./shared";

/**
 * Papierkorb panel. Delete lives in the inspector; restore and purge are
 * collected here so the destructive path is always one deliberate click away.
 */
export function TrashPanel({
  controller,
  t,
  onRequestRestore,
  onRequestPurge,
}: {
  controller: ShowroomController;
  t: TFn;
  onRequestRestore: (entry: ShowroomFileEntry) => void;
  onRequestPurge: (entry: ShowroomFileEntry) => void;
}) {
  const trashProjects = useMemo(
    () => controller.projects.filter((project) => isTrashProject(project)),
    [controller.projects],
  );

  const items = useMemo(
    () =>
      trashProjects.flatMap((project: ShowroomProject) =>
        (project.root_files ?? []).map((entry) => ({ entry, project })),
      ),
    [trashProjects],
  );

  const [open, setOpen] = useState(true);

  return (
    <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-card)]">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-1.5 text-left"
      >
        <span className="flex min-w-0 items-center gap-1.5">
          {open ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
          )}
          <Trash2 className="h-3.5 w-3.5 shrink-0 text-[var(--status-danger)]" />
          <span className="font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
            Papierkorb
          </span>
        </span>
        <Badge tone={items.length > 0 ? "danger" : "neutral"} className="font-mono font-sans! text-xs">
          {items.length}
        </Badge>
      </button>

      {open && (
        <div className="space-y-1 border-t border-[var(--border-subtle)] p-2">
          {items.length === 0 ? (
            <EmptyState
              icon={<Trash2 className="h-6 w-6" />}
              title="Papierkorb ist leer"
              description="Gelöschte Dateien und Projektordner landen hier und können wiederhergestellt werden."
            />
          ) : (
            items.map(({ entry }) => {
              const badge = extBadge(entry);
              return (
                <div
                  key={entry.path}
                  className="flex flex-wrap items-center justify-between gap-1.5 rounded-[var(--radius-xs)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2 py-1"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    {isFolderEntry(entry) && (
                      <AlertTriangle className="h-3 w-3 shrink-0 text-[var(--status-warning)]" />
                    )}
                    <span
                      className="truncate font-mono font-sans! text-xs text-[var(--text-primary)]"
                      title={entry.path}
                    >
                      {entry.name}
                    </span>
                    <Badge tone={badge.tone} className="shrink-0 font-mono font-sans! text-xs">
                      {badge.label}
                    </Badge>
                    <span className="shrink-0 font-mono font-sans! text-xs text-[var(--text-muted)]">
                      {formatBytes(entry.size)}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    <Button
                      variant="success"
                      size="xs"
                      onClick={() => onRequestRestore(entry)}
                      disabled={controller.busy !== null}
                      title={t("view.showroom.title_restore", "Aus Papierkorb wiederherstellen")}
                    >
                      <RotateCcw className="mr-1 h-3 w-3" />
                      Wiederherstellen
                    </Button>
                    <Button
                      variant="danger"
                      size="xs"
                      onClick={() => onRequestPurge(entry)}
                      disabled={controller.busy !== null}
                      title={t("view.showroom.title_purge", "Endgültig vernichten")}
                      className={cn("font-bold")}
                    >
                      <ShieldAlert className="mr-1 h-3 w-3" />
                      Endgültig löschen
                    </Button>
                  </span>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
