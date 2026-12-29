import { useCallback, useMemo, useRef, useState } from "react";
import { Check, Pencil, Plus, Search, User, Users, X } from "lucide-react";

import { Badge, Button, EmptyState, Input, Skeleton } from "@/components/ui";
import { formatDay } from "@/components/chat";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";

import { sessionTitle, sessionTypeTone, type ChatSessionItem } from "./shared";

/**
 * Session list with search, type filter and inline rename.
 *
 * Rename is optimistic-free on purpose: the input stays open until the PATCH
 * resolves, so a rejected title (400 `chat_title_empty`, 503 admin-gate) leaves
 * the user where they were instead of silently discarding their edit.
 */

export interface SessionSidebarProps {
  sessions: ReadonlyArray<ChatSessionItem>;
  loading: boolean;
  activeSessionId: string | null;
  onSelect: (id: string) => void;
  onNewSession: () => void;
  onRename: (id: string, title: string) => Promise<boolean>;
  onReload: () => void;
  className?: string;
}

export function SessionSidebar({
  sessions,
  loading,
  activeSessionId,
  onSelect,
  onNewSession,
  onRename,
  className,
}: SessionSidebarProps) {
  const { t, lang } = useI18n();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "group">("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const untitled = t("ui.chat_engine.untitled", "Unbenannte Sitzung");

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return sessions.filter((session) => {
      if (filter !== "all" && (session.chat_type ?? "agent").toLowerCase() !== filter) return false;
      if (!needle) return true;
      const title = sessionTitle(session, "").toLowerCase();
      const profile = (session.profile_name ?? "").toLowerCase();
      const model = (session.model ?? "").toLowerCase();
      return (
        title.includes(needle) ||
        session.id.toLowerCase().includes(needle) ||
        profile.includes(needle) ||
        model.includes(needle)
      );
    });
  }, [filter, query, sessions]);

  const beginRename = useCallback((session: ChatSessionItem) => {
    setEditingId(session.id);
    setDraft(sessionTitle(session, ""));
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }, []);

  const cancelRename = useCallback(() => {
    setEditingId(null);
    setDraft("");
  }, []);

  const commitRename = useCallback(
    async (sessionId: string) => {
      const title = draft.trim();
      if (!title) {
        cancelRename();
        return;
      }
      setSaving(true);
      const ok = await onRename(sessionId, title);
      setSaving(false);
      if (ok) cancelRename();
    },
    [cancelRename, draft, onRename],
  );

  return (
    <aside
      className={cn(
        "flex flex-col min-h-0 border-l border-[var(--border-subtle)] bg-[var(--surface-card)]",
        className,
      )}
    >
      {/* Legacy-Stil 2-Tab-Header: Agenten | Gruppe */}
      <div className="grid grid-cols-2 border-b border-[var(--border-subtle)] p-1.5 gap-1">
        <button
          type="button"
          onClick={() => setFilter("all")}
          className={cn(
            "flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer",
            filter !== "group"
              ? "bg-[var(--surface-muted)] text-[var(--text-primary)]"
              : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
          )}
        >
          <User className="w-3.5 h-3.5" />
          <span>Agenten</span>
          <span className="rounded bg-[var(--surface-card)] px-1.5 py-0.5 font-mono font-sans! text-xs">
            {sessions.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setFilter("group")}
          className={cn(
            "flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer",
            filter === "group"
              ? "bg-[var(--surface-muted)] text-[var(--text-primary)]"
              : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
          )}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Gruppe</span>
          <span className="rounded bg-[var(--surface-card)] px-1.5 py-0.5 font-mono font-sans! text-xs">
            {sessions.filter((s) => (s.chat_type ?? "").toLowerCase() === "group").length}
          </span>
        </button>
      </div>

      <div className="px-2.5 py-2 border-b border-[var(--border-subtle)]">
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("view.master_chat.ph_session_search", "Sessions durchsuchen...")}
          leadingIcon={<Search className="w-3 h-3" />}
          aria-label={t("view.master_chat.ph_session_search", "Sessions durchsuchen...")}
        />
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-1.5 py-1.5">
        {loading && sessions.length === 0 ? (
          <div className="space-y-1.5 p-1.5">
            {[0, 1, 2, 3, 4].map((key) => (
              <Skeleton key={key} className="h-12 w-full" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <EmptyState
            icon={<Search className="w-4 h-4" />}
            title={t("ui.chat_engine.empty_direct", "Keine Agenten-Dialoge gefunden.")}
            description={query ? t("ui.chat.no_match", "Kein Treffer für die Suche.") : undefined}
          />
        ) : (
          visible.map((session) => {
            const isActive = session.id === activeSessionId;
            const isEditing = editingId === session.id;
            const edited = session.last_activity_at ?? session.started_at;
            return (
              <div
                key={session.id}
                className={cn(
                  "group rounded-[var(--radius-md)] px-2 py-1.5 mb-0.5 transition-colors h-[7%] shadow-[var(--ds-shadow-raised)]",
                  isActive
                    ? "bg-[var(--accent-soft)] border border-[var(--accent-primary)]/25"
                    : "border border-transparent hover:bg-[var(--surface-muted)]",
                )}
              >
                {isEditing ? (
                  <div className="flex items-center gap-1">
                    <Input
                      ref={inputRef}
                      value={draft}
                      onChange={(event) => setDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          void commitRename(session.id);
                        }
                        if (event.key === "Escape") cancelRename();
                      }}
                      disabled={saving}
                      className="h-6 text-xs"
                      aria-label={t("ui.chat_engine.rename_session", "Session umbenennen")}
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6"
                      onClick={() => void commitRename(session.id)}
                      disabled={saving}
                      aria-label={t("ui.chat_engine.rename_session", "Session umbenennen")}
                    >
                      <Check className="w-3 h-3" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6"
                      onClick={cancelRename}
                      aria-label={t("ui.chat_engine.remove", "Entfernen")}
                    >
                      <X className="w-3 h-3" />
                    </Button>
                  </div>
                ) : (
                  <div className="flex items-start gap-1">
                    <button
                      type="button"
                      onClick={() => onSelect(session.id)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <p
                        className={cn(
                          "truncate text-xs font-medium",
                          isActive ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]",
                        )}
                        title={sessionTitle(session, untitled)}
                      >
                        {sessionTitle(session, untitled)}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 font-mono font-sans! text-xs text-[var(--text-muted)]">
                        <span className="shrink-0">{formatDay(edited ?? undefined, lang)}</span>
                        {typeof session.message_count === "number" && session.message_count > 0 && (
                          <span className="shrink-0">
                            · {t("ui.chat_engine.msg_count", "{count} Nachr.", { count: session.message_count })}
                          </span>
                        )}
                      </p>
                    </button>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      {session.chat_type && (
                        <Badge tone={sessionTypeTone(session.chat_type)}>{session.chat_type}</Badge>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-5 w-5 opacity-0 group-hover:opacity-100 focus:opacity-100"
                        onClick={() => beginRename(session)}
                        title={t("ui.chat_engine.rename_session", "Session umbenennen")}
                        aria-label={t("ui.chat_engine.rename_session", "Session umbenennen")}
                      >
                        <Pencil className="w-2.5 h-2.5" />
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Legacy-Stil: Voller + Neuer Chat Button ganz unten */}
      <div className="border-t border-[var(--border-subtle)] p-2.5">
        <button
          type="button"
          onClick={onNewSession}
          className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[var(--ds-text-primary)] px-3 py-2 text-xs font-semibold text-[var(--ds-bg-page)] transition hover:opacity-90"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{t("view.master_chat.action_new_chat", "Neuer Chat")}</span>
        </button>
      </div>
    </aside>
  );
}
