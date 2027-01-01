import { useMemo, useState } from "react";
import { Archive, ArchiveRestore, Check, MoreHorizontal, Pencil, Plus, Search, SlidersHorizontal, Trash2, X } from "lucide-react";

import { formatDay } from "@/components/chat";
import { ActionMenu, Avatar, Button, ConfirmDialog, EmptyState, Input, Skeleton, Tabs } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";

import { sessionAgent } from "./agentChats";
import { CHAT_TYPE_LABELS, isAutomaticRun, sessionTitle, toEpochMs, type ChatSessionItem } from "./shared";

/** Chatliste: Gespräche und Läufe getrennt, nach Datum gruppiert, mit Suche und Filter. */

export interface SessionSidebarProps {
  sessions: ReadonlyArray<ChatSessionItem>;
  loading: boolean;
  activeSessionId: string | null;
  resolvePerson: (id: string) => { name: string; avatarUrl?: string | null } | null;
  onSelect: (id: string) => void;
  onNewSession: () => void;
  onRename: (id: string, title: string) => Promise<boolean>;
  onArchive: (id: string, archived: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  className?: string;
}

type Section = "talks" | "runs";
type Filter = "all" | "agent" | "group" | "telegram" | "archive";

const FILTERS: ReadonlyArray<{ id: Filter; label: string }> = [
  { id: "all", label: "Alle" },
  { id: "agent", label: "Nur Agenten" },
  { id: "group", label: "Nur Gruppen" },
  { id: "telegram", label: "Nur Telegram" },
  { id: "archive", label: "Archiv" },
];

const DAY_MS = 86_400_000;

function lastActivity(session: ChatSessionItem): number {
  return toEpochMs(session.last_activity_at ?? session.started_at) ?? 0;
}

function matchesFilter(session: ChatSessionItem, filter: Filter): boolean {
  if (filter === "archive") return Boolean(session.archived);
  if (session.archived) return false;
  if (filter === "all") return true;
  const type = (session.chat_type ?? "agent").toLowerCase();
  if (filter === "agent") return type !== "group" && type !== "telegram";
  return type === filter;
}

function matchesQuery(session: ChatSessionItem, needle: string, person: string): boolean {
  if (!needle) return true;
  return [sessionTitle(session, ""), session.id, sessionAgent(session), session.model, person].some((value) =>
    (value ?? "").toLowerCase().includes(needle),
  );
}

/** „Heute“, „Diese Woche“, „Älter“; leere Gruppen fallen weg. */
function groupByDate(sessions: ReadonlyArray<ChatSessionItem>): Array<{ label: string; items: ChatSessionItem[] }> {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const groups = [
    { label: "Heute", from: today.getTime(), items: [] as ChatSessionItem[] },
    { label: "Diese Woche", from: today.getTime() - 6 * DAY_MS, items: [] as ChatSessionItem[] },
    { label: "Älter", from: -Infinity, items: [] as ChatSessionItem[] },
  ];
  for (const session of sessions) groups.find((group) => lastActivity(session) >= group.from)?.items.push(session);
  return groups.filter((group) => group.items.length > 0);
}

function RenameField({ initial, onSave, onCancel }: { initial: string; onSave: (title: string) => Promise<boolean>; onCancel: () => void }) {
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!draft.trim()) return onCancel();
    setSaving(true);
    // Bei einer Ablehnung bleibt das Feld offen, damit der Text nicht verloren geht.
    if (await onSave(draft.trim())) onCancel();
    setSaving(false);
  };
  return (
    <div className="flex items-center gap-1 py-1">
      <Input
        autoFocus
        value={draft}
        disabled={saving}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") void save();
          if (event.key === "Escape") onCancel();
        }}
        aria-label="Neuer Name"
      />
      <Button size="icon" variant="ghost" disabled={saving} onClick={() => void save()} aria-label="Speichern">
        <Check className="h-4 w-4" />
      </Button>
      <Button size="icon" variant="ghost" onClick={onCancel} aria-label="Abbrechen">
        <X className="h-4 w-4" />
      </Button>
    </div>
  );
}

export function SessionSidebar({
  sessions,
  loading,
  activeSessionId,
  resolvePerson,
  onSelect,
  onNewSession,
  onRename,
  onArchive,
  onDelete,
  className,
}: SessionSidebarProps) {
  const { t, lang } = useI18n();
  const [query, setQuery] = useState("");
  const [section, setSection] = useState<Section>("talks");
  const [filter, setFilter] = useState<Filter>("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ChatSessionItem | null>(null);

  const untitled = t("ui.chat_engine.untitled", "Unbenannte Sitzung");
  const runCount = sessions.filter((session) => isAutomaticRun(session) && matchesFilter(session, filter)).length;

  const groups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return groupByDate(
      sessions.filter(
        (session) =>
          isAutomaticRun(session) === (section === "runs") &&
          matchesFilter(session, filter) &&
          matchesQuery(session, needle, resolvePerson(sessionAgent(session))?.name ?? ""),
      ),
    );
  }, [filter, query, resolvePerson, section, sessions]);

  const renderRow = (session: ChatSessionItem) => {
    const title = sessionTitle(session, untitled);
    if (editingId === session.id) {
      return (
        <RenameField
          key={session.id}
          initial={sessionTitle(session, "")}
          onSave={(next) => onRename(session.id, next)}
          onCancel={() => setEditingId(null)}
        />
      );
    }
    const person = resolvePerson(sessionAgent(session) || "default");
    const active = session.id === activeSessionId;
    const details = [
      title,
      person?.name ?? sessionAgent(session),
      CHAT_TYPE_LABELS[session.chat_type ?? ""],
      session.message_count ? `${session.message_count} Nachrichten` : "",
      session.model,
    ].filter(Boolean);
    return (
      <div
        key={session.id}
        className={cn(
          "group relative rounded-[10px] border-[1.5px] transition-colors",
          active ? "border-[var(--ds-text-primary)]" : "border-transparent hover:bg-[var(--ds-bg-subtle)]",
        )}
      >
        <button
          type="button"
          aria-current={active ? "true" : undefined}
          title={details.join("\n")}
          onClick={() => onSelect(session.id)}
          className="flex w-full cursor-pointer items-center gap-2.5 px-2 py-2 pr-8 text-left"
        >
          <Avatar src={person?.avatarUrl} name={person?.name ?? title} size={30} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium">{title}</span>
            <span className="block truncate text-[11.5px] text-[var(--ds-text-muted)]">
              {formatDay(lastActivity(session) / 1000 || undefined, lang)}
            </span>
          </span>
        </button>
        <ActionMenu
          className="absolute! right-1 top-1/2 -translate-y-1/2 opacity-0 focus-within:opacity-100 group-hover:opacity-100"
          trigger={
            <button
              type="button"
              aria-label={`Menü für ${title}`}
              className="grid h-7 w-7 place-items-center rounded-[8px] text-[var(--ds-text-muted)] hover:bg-[var(--ds-bg-surface)] hover:text-[var(--ds-text-primary)]"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
          }
          items={[
            { label: "Umbenennen", icon: <Pencil className="h-4 w-4" />, onClick: () => setEditingId(session.id) },
            session.archived
              ? { label: "Zurückholen", icon: <ArchiveRestore className="h-4 w-4" />, onClick: () => void onArchive(session.id, false) }
              : { label: "Archivieren", icon: <Archive className="h-4 w-4" />, onClick: () => void onArchive(session.id, true) },
            { label: "Löschen", icon: <Trash2 className="h-4 w-4" />, danger: true, onClick: () => setDeleting(session) },
          ]}
        />
      </div>
    );
  };

  return (
    <aside className={cn("flex min-h-0 flex-col gap-2.5 border-l border-[var(--ds-border)] pl-3 pr-3", className)}>
      <Button variant="primary" size="md" onClick={onNewSession} className="w-full shrink-0 justify-center">
        <Plus className="h-4 w-4" />
        {t("view.master_chat.action_new_chat", "Neuer Chat")}
      </Button>

      <div className="flex shrink-0 items-center gap-1.5">
        <div className="min-w-0 flex-1">
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Chats durchsuchen"
            leadingIcon={<Search className="h-3.5 w-3.5" />}
            aria-label="Chats durchsuchen"
          />
        </div>
        <ActionMenu
          trigger={
            <Button size="icon" variant={filter === "all" ? "secondary" : "primary"} aria-label="Chats filtern" title="Chats filtern">
              <SlidersHorizontal className="h-4 w-4 shrink-0" />
            </Button>
          }
          items={FILTERS.map((entry) => ({
            label: entry.label,
            icon: <Check className={cn("h-4 w-4", entry.id !== filter && "invisible")} />,
            onClick: () => setFilter(entry.id),
          }))}
        />
      </div>

      <Tabs<Section>
        aria-label="Art der Chats"
        className="grid shrink-0 grid-cols-2 [&>button]:justify-center"
        items={[
          { id: "talks", label: "Gespräche" },
          { id: "runs", label: runCount ? `Läufe ${runCount}` : "Läufe", title: "Aufgaben und Board-Runden, die von selbst entstanden sind" },
        ]}
        value={section}
        onChange={setSection}
      />

      <div className="min-h-0 flex-1 overflow-y-auto pb-2">
        {loading && sessions.length === 0 ? (
          <div className="space-y-2">
            {[0, 1, 2, 3, 4].map((key) => (
              <Skeleton key={key} className="h-11 w-full" />
            ))}
          </div>
        ) : groups.length === 0 ? (
          <EmptyState
            title={query ? "Kein Treffer" : filter === "archive" ? "Das Archiv ist leer" : section === "runs" ? "Noch keine Läufe" : "Noch keine Gespräche"}
          />
        ) : (
          groups.map((group) => (
            <section key={group.label} className="mb-2.5">
              <h3 className="px-2 pb-1 text-xs font-medium text-[var(--ds-text-muted)]">{group.label}</h3>
              {group.items.map(renderRow)}
            </section>
          ))
        )}
      </div>

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await onDelete(deleting.id);
          setDeleting(null);
        }}
        title="Chat löschen?"
        description={
          deleting
            ? `Alle Nachrichten in „${sessionTitle(deleting, untitled)}“ werden endgültig gelöscht. Die Kosten bleiben in der Auswertung.`
            : undefined
        }
        confirmLabel="Löschen"
        tone="danger"
      />
    </aside>
  );
}
