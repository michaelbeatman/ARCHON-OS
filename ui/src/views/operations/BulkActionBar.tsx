import { useState } from "react";
import { Archive, ArrowRightLeft, Tag, Undo2, UserPlus, X } from "lucide-react";
import { Button, Input, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { AgentProfile } from "@/lib/api";
import {
  COLUMNS,
  type TFn,
} from "@/views/operations/shared";
import {
  truncate,
} from "@/views/operations/format";

export interface BulkActionBarProps {
  count: number;
  profiles: readonly AgentProfile[];
  t: TFn;
  busy: boolean;
  onClear: () => void;
  onMove: (status: string, label: string) => void;
  onAssign: (assignee: string) => void;
  onTag: (tag: string) => void;
  onArchive: () => void;
}

type Panel = "none" | "move" | "assign" | "tag";

/** Schwebende Mehrfachaktions-Leiste; oeffnet je Aktion ein Inline-Panel. */
export function BulkActionBar({
  count,
  profiles,
  t,
  busy,
  onClear,
  onMove,
  onAssign,
  onTag,
  onArchive,
}: BulkActionBarProps) {
  const [panel, setPanel] = useState<Panel>("none");
  const [tag, setTag] = useState("");

  if (count === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-30 flex justify-center px-4">
      <div className="pointer-events-auto flex flex-col gap-2 rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-2 shadow-[var(--shadow-lg)]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-[var(--radius-xs)] bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10.5px] font-bold text-[var(--accent-primary)]">
            {count} {t("ui.operations_kanban.tasks", "Aufgaben")}
          </span>

          <Button
            variant="secondary"
            size="xs"
            disabled={busy}
            aria-pressed={panel === "move"}
            onClick={() => setPanel(panel === "move" ? "none" : "move")}
            title={t("view.operations.action_move", "Verschieben")}
          >
            <ArrowRightLeft className="w-3 h-3" />
            {t("view.operations.action_move", "Verschieben")}
          </Button>

          <Button
            variant="secondary"
            size="xs"
            disabled={busy}
            aria-pressed={panel === "assign"}
            onClick={() => setPanel(panel === "assign" ? "none" : "assign")}
            title={t("view.operations.action_assign", "Zuweisen")}
          >
            <UserPlus className="w-3 h-3" />
            {t("view.operations.action_assign", "Zuweisen")}
          </Button>

          <Button
            variant="secondary"
            size="xs"
            disabled={busy}
            aria-pressed={panel === "tag"}
            onClick={() => setPanel(panel === "tag" ? "none" : "tag")}
            title={t("view.operations.action_tag", "Taggen")}
          >
            <Tag className="w-3 h-3" />
            {t("view.operations.action_tag", "Taggen")}
          </Button>

          <Button
            variant="danger"
            size="xs"
            disabled={busy}
            onClick={onArchive}
            title={t("view.operations.title_archive_selected", "Ausgewählte Aufgaben archivieren")}
          >
            <Archive className="w-3 h-3" />
            {t("view.operations.action_archive_selected", "Archivieren")}
          </Button>

          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              setPanel("none");
              onClear();
            }}
            title={t("view.operations.title_clear_selection", "Auswahl aufheben (Esc)")}
          >
            <X className="w-3 h-3" />
            {t("view.operations.action_deselect", "Aufheben")}
          </Button>
        </div>

        {panel === "move" && (
          <div className="flex items-center gap-1.5 border-t border-[var(--border-subtle)] pt-1.5">
            <span className="text-[10px] text-[var(--text-muted)]">
              {t("view.operations.menu_target_column", "Ziel-Spalte")}
            </span>
            {COLUMNS.map((column) => (
              <Button
                key={column.id}
                variant="ghost"
                size="xs"
                disabled={busy}
                onClick={() => {
                  onMove(column.writeStatus, `${count} → ${t(column.labelKey, column.labelFallback)}`);
                  setPanel("none");
                }}
              >
                {t(column.labelKey, column.labelFallback)}
              </Button>
            ))}
          </div>
        )}

        {panel === "assign" && (
          <div className="flex items-center gap-1.5 border-t border-[var(--border-subtle)] pt-1.5">
            <Select
              disabled={busy}
              defaultValue=""
              onChange={(event) => {
                const value = event.target.value;
                if (!value) return;
                onAssign(value);
                setPanel("none");
              }}
              aria-label={t("ui.operations_kanban.assign_agent", "Agent zuweisen")}
              className="h-7 w-[14rem] text-[11px]"
            >
              <option value="">{t("ui.operations_kanban.assign_agent", "Agent zuweisen")}</option>
              {profiles.map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {truncate(profile.name || profile.id, 34)}
                </option>
              ))}
            </Select>
          </div>
        )}

        {panel === "tag" && (
          <form
            className="flex items-center gap-1.5 border-t border-[var(--border-subtle)] pt-1.5"
            onSubmit={(event) => {
              event.preventDefault();
              const value = tag.trim();
              if (!value) return;
              onTag(value);
              setTag("");
              setPanel("none");
            }}
          >
            <Input
              autoFocus
              value={tag}
              onChange={(event) => setTag(event.target.value)}
              placeholder={t("view.operations.ph_tag", "z.B. Sprint-1, P1")}
              className="h-7 w-[14rem] text-[11px]"
              aria-label={t("view.operations.menu_add_tag", "Tag hinzufügen")}
            />
            <Button type="submit" variant="primary" size="xs" disabled={busy || !tag.trim()}>
              {t("view.operations.menu_add_tag", "Tag hinzufügen")}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}

export interface UndoBannerProps {
  label: string;
  count: number;
  t: TFn;
  busy: boolean;
  onUndo: () => void;
  onDismiss: () => void;
}

/**
 * Undo-Hinweis nach einer Bulk-Aktion. Das Fenster ist serverseitig auf
 * 10 Minuten begrenzt (`operations_bulk.py`) — der Banner bietet nur an,
 * was der Token wirklich noch hergibt.
 */
export function UndoBanner({ label, count, t, busy, onUndo, onDismiss }: UndoBannerProps) {
  return (
    <div
      role="status"
      className={cn(
        "fixed bottom-5 right-5 z-50 flex max-w-lg items-center gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-[11.5px] shadow-xl",
        "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success)]",
      )}
    >
      <span className="min-w-0 flex-1 truncate">
        <span className="font-semibold">{t("view.operations.undo_hint", "Rückgängig möglich:")}</span>{" "}
        {label} ({count})
      </span>
      <Button variant="secondary" size="xs" disabled={busy} onClick={onUndo}>
        <Undo2 className="w-3 h-3" />
        {t("view.operations.action_undo", "Rückgängig")}
      </Button>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={t("view.operations.action_close", "Schließen ✕")}
        className="shrink-0 rounded-[var(--radius-xs)] p-0.5 opacity-60 hover:opacity-100 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]"
      >
        <X className="w-3 h-3" />
      </button>
    </div>
  );
}
