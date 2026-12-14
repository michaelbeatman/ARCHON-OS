import { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import { Button, Input, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { AgentProfile } from "@/lib/api";
import {
  COLUMNS,
  PRIORITY_OPTIONS,
  type ColumnId,
  type TFn,
} from "@/views/operations/shared";
import {
  truncate,
} from "@/views/operations/format";

export interface NewTaskModalProps {
  open: boolean;
  initialColumn: ColumnId;
  /** Vorbelegung aus externen Aufrufen (Inbox „Task erstellen", Paket 4a-Brücke). */
  initialTitle?: string;
  initialBody?: string;
  /** Assignee-Vorbelegung (Agent-Operations-Tab, Paket 5c). */
  initialAssignee?: string;
  profiles: readonly AgentProfile[];
  busy: boolean;
  t: TFn;
  onClose: () => void;
  onCreate: (payload: Record<string, unknown>) => void;
}

interface Draft {
  title: string;
  body: string;
  assignee: string;
  column: string;
  priority: string;
  due_date: string;
}

const EMPTY: Draft = { title: "", body: "", assignee: "", column: "todo", priority: "2", due_date: "" };

/**
 * Task anlegen. Der Body spiegelt `TaskCreateRequest`
 * (`operations_kanban_crud.py:67`); den Ersteller setzt der Server aus der
 * Session — er darf nicht mitgeschickt werden.
 */
export function NewTaskModal({ open, initialColumn, initialTitle, initialBody, initialAssignee, profiles, busy, t, onClose, onCreate }: NewTaskModalProps) {
  const [draft, setDraft] = useState<Draft>(EMPTY);

  // Beim Oeffnen auf die angeklickte Spalte vorbelegen.
  useEffect(() => {
    if (!open) return;
    const column = COLUMNS.find((entry) => entry.id === initialColumn);
    setDraft({
      ...EMPTY,
      column: column?.writeStatus ?? "todo",
      title: initialTitle ?? "",
      body: initialBody ?? "",
      assignee: initialAssignee ?? "",
    });
  }, [open, initialColumn, initialTitle, initialBody, initialAssignee]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const submit = () => {
    const title = draft.title.trim();
    if (!title) return;
    const payload: Record<string, unknown> = { title, column: draft.column, priority: Number(draft.priority) };
    if (draft.body.trim()) payload.body = draft.body.trim();
    if (draft.assignee) payload.assignee = draft.assignee;
    if (draft.due_date) payload.due_date = draft.due_date;
    onCreate(payload);
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-[var(--surface-canvas)]/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={t("ui.operations_kanban.create_task", "Aufgabe erstellen")}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="mt-10 w-full max-w-lg rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-card)] shadow-[var(--shadow-lg)]">
        <header className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-2">
          <h2 className="text-[12.5px] font-bold text-[var(--text-primary)]">
            {t("ui.operations_kanban.create_task", "Aufgabe erstellen")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("view.operations.action_close", "Schließen ✕")}
            className="rounded-[var(--radius-xs)] p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </header>

        <div className="flex flex-col gap-2.5 px-3 py-3">
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              {t("view.operations.field_title", "Titel")}
            </span>
            <Input
              autoFocus
              value={draft.title}
              onChange={(event) => setDraft((prev) => ({ ...prev, title: event.target.value }))}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) submit();
              }}
              placeholder={t("view.operations.ph_title", "Was ist zu tun?")}
              className="h-8 text-[12px]"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              {t("view.operations.field_body", "Beschreibung")}
            </span>
            <textarea
              value={draft.body}
              onChange={(event) => setDraft((prev) => ({ ...prev, body: event.target.value }))}
              rows={5}
              placeholder={t("view.operations.ph_body", "Kontext, Akzeptanzkriterien, Links…")}
              className={cn(
                "w-full resize-y rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--surface-card)] px-2 py-1.5",
                "text-[12px] leading-snug text-[var(--text-primary)] select-text",
                "placeholder:text-[var(--text-muted)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]",
              )}
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                {t("ui.operations_kanban.assign_agent", "Agent zuweisen")}
              </span>
              <Select
                value={draft.assignee}
                onChange={(event) => setDraft((prev) => ({ ...prev, assignee: event.target.value }))}
                className="h-8 text-[11.5px]"
              >
                <option value="">{t("ui.operations_kanban.auto_dispatch_lead", "(Nicht zugewiesen / Auto-Dispatch an Lead)")}</option>
                {profiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {truncate(profile.name || profile.id, 40)}
                  </option>
                ))}
              </Select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                {t("view.operations.field_column", "Spalte")}
              </span>
              <Select
                value={draft.column}
                onChange={(event) => setDraft((prev) => ({ ...prev, column: event.target.value }))}
                className="h-8 text-[11.5px]"
              >
                {COLUMNS.map((column) => (
                  <option key={column.id} value={column.writeStatus}>
                    {t(column.labelKey, column.labelFallback)}
                  </option>
                ))}
              </Select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                {t("view.operations.title_filter_prio", "Priorität filtern")}
              </span>
              <Select
                value={draft.priority}
                onChange={(event) => setDraft((prev) => ({ ...prev, priority: event.target.value }))}
                className="h-8 text-[11.5px]"
              >
                {PRIORITY_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {t(option.labelKey, option.fallback)}
                  </option>
                ))}
              </Select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                {t("ui.operations_kanban.due_label", "Fällig")}
              </span>
              <Input
                type="date"
                value={draft.due_date}
                onChange={(event) => setDraft((prev) => ({ ...prev, due_date: event.target.value }))}
                className="h-8 text-[11.5px]"
              />
            </label>
          </div>
        </div>

        <footer className="flex items-center justify-end gap-1.5 border-t border-[var(--border-subtle)] px-3 py-2">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={busy}>
            {t("view.operations.action_cancel", "Abbrechen")}
          </Button>
          <Button variant="primary" size="sm" onClick={submit} disabled={busy || !draft.title.trim()}>
            <Plus className="w-3.5 h-3.5" />
            {t("ui.operations_kanban.create_task", "Aufgabe erstellen")}
          </Button>
        </footer>
      </div>
    </div>
  );
}
