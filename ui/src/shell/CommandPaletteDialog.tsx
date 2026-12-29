import { useEffect, useMemo, useRef, useState } from "react";
import { FolderKanban, Search, Settings, Smartphone, Users } from "lucide-react";
import { NAV_ITEMS } from "@/nav/navigation";

interface CommandEntry {
  id: string;
  group: "Seiten" | "Agenten" | "Aufgaben";
  title: string;
  subtitle?: string;
  keywords: string;
  onSelect: () => void;
}

interface CommandPaletteDialogProps {
  onNavigate: (path: string) => void;
}

/**
 * C8 — Globale Schnellsuche (Strg+K / Cmd+K):
 * Öffnet Seiten, Agenten und offene Aufgaben direkt per Tastatur oder Klick.
 */
export function CommandPaletteDialog({ onNavigate }: CommandPaletteDialogProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const [agents, setAgents] = useState<Array<{ id: string; name: string; role?: string }>>([]);
  const [tasks, setTasks] = useState<Array<{ id: string; title: string; status?: string }>>([]);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === "Escape" && open) {
        e.preventDefault();
        setOpen(false);
      }
    };
    const onCustomOpen = () => setOpen(true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("archon:open-command-palette", onCustomOpen);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("archon:open-command-palette", onCustomOpen);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setSelected(0);
    window.setTimeout(() => inputRef.current?.focus(), 20);

    const ctl = new AbortController();
    void Promise.allSettled([
      fetch("/api/hermes/profiles", { headers: { Accept: "application/json" }, signal: ctl.signal }).then((r) =>
        r.ok ? r.json() : null,
      ),
      fetch("/api/operations/kanban/tasks", { headers: { Accept: "application/json" }, signal: ctl.signal }).then((r) =>
        r.ok ? r.json() : null,
      ),
    ]).then(([agRes, taskRes]) => {
      if (agRes.status === "fulfilled" && agRes.value) {
        const raw = Array.isArray(agRes.value?.profiles)
          ? agRes.value.profiles
          : Array.isArray(agRes.value)
            ? agRes.value
            : [];
        setAgents(
          raw
            .filter((p: { id?: unknown; name?: unknown }) => p && (p.id || p.name))
            .slice(0, 40)
            .map((p: { id?: string; name?: string; role?: string }) => ({
              id: String(p.id || p.name),
              name: String(p.name || p.id),
              role: typeof p.role === "string" ? p.role : undefined,
            })),
        );
      }
      if (taskRes.status === "fulfilled" && taskRes.value) {
        const raw = Array.isArray(taskRes.value?.tasks)
          ? taskRes.value.tasks
          : Array.isArray(taskRes.value)
            ? taskRes.value
            : [];
        setTasks(
          raw
            .filter((t: { id?: unknown; title?: unknown }) => t && (t.id || t.title))
            .slice(0, 40)
            .map((t: { id?: string; title?: string; status?: string }) => ({
              id: String(t.id || ""),
              title: String(t.title || t.id || "Aufgabe"),
              status: typeof t.status === "string" ? t.status : undefined,
            })),
        );
      }
    });
    return () => ctl.abort();
  }, [open]);

  const entries = useMemo<CommandEntry[]>(() => {
    const pages: CommandEntry[] = NAV_ITEMS.map((item) => ({
      id: `page:${item.id}`,
      group: "Seiten",
      title: item.title,
      subtitle: item.subtitle,
      keywords: `${item.title} ${item.subtitle} ${item.path}`.toLowerCase(),
      onSelect: () => {
        onNavigate(item.path);
        setOpen(false);
      },
    }));
    pages.push(
      {
        id: "page:mobil",
        group: "Seiten",
        title: "Handy-Ansicht (/app/mobil)",
        subtitle: "Mobile Oberfläche für Freigaben, Jarvis & Senden",
        keywords: "mobil handy app jarvis freigabe senden",
        onSelect: () => {
          onNavigate("/mobil");
          setOpen(false);
        },
      },
      {
        id: "page:settings",
        group: "Seiten",
        title: "Systemeinstellungen",
        subtitle: "Passkey, Tailscale, Modelle & Datenschutz",
        keywords: "einstellungen settings passkey tailscale modelle datenschutz",
        onSelect: () => {
          setOpen(false);
          window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openSystemSettingsModal" } }));
        },
      },
    );

    const agentEntries: CommandEntry[] = agents.map((a) => ({
      id: `agent:${a.id}`,
      group: "Agenten",
      title: a.name,
      subtitle: a.role || a.id,
      keywords: `${a.name} ${a.id} ${a.role || ""} agent`.toLowerCase(),
      onSelect: () => {
        onNavigate("/agenten-kader");
        setOpen(false);
      },
    }));

    const taskEntries: CommandEntry[] = tasks.map((t) => ({
      id: `task:${t.id}`,
      group: "Aufgaben",
      title: t.title,
      subtitle: t.status ? `Status: ${t.status}` : t.id,
      keywords: `${t.title} ${t.id} ${t.status || ""} aufgabe kanban`.toLowerCase(),
      onSelect: () => {
        onNavigate("/operations");
        setOpen(false);
      },
    }));

    return [...pages, ...agentEntries, ...taskEntries];
  }, [agents, tasks, onNavigate]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries.slice(0, 14);
    return entries.filter((e) => e.keywords.includes(q)).slice(0, 18);
  }, [entries, query]);

  useEffect(() => {
    setSelected(0);
  }, [query]);

  if (!open) return null;

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelected((i) => (filtered.length ? (i + 1) % filtered.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelected((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === "Enter" && filtered[selected]) {
      e.preventDefault();
      filtered[selected].onSelect();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Schnellsuche"
      onClick={() => setOpen(false)}
      className="archon-modal-layer archon-modal-shade fixed inset-0 flex items-start justify-center pt-[12vh] px-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-[var(--ds-radius-lg)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] text-[var(--ds-text-primary)] shadow-[var(--ds-shadow-lg)]"
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--ds-border)] px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-[var(--ds-text-muted)]" aria-hidden />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Seite, Agent oder Aufgabe suchen …"
            className="w-full bg-transparent text-sm text-[var(--ds-text-primary)] placeholder:text-[var(--ds-text-muted)] focus:outline-none"
          />
          <kbd className="rounded border border-[var(--ds-border)] px-1.5 py-0.5 text-xs text-[var(--ds-text-muted)]">
            Esc
          </kbd>
        </div>

        <div className="max-h-[56vh] overflow-y-auto py-2">
          {filtered.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-[var(--ds-text-muted)]">
              Kein Treffer für „{query}“.
            </p>
          ) : (
            filtered.map((entry, idx) => {
              const active = idx === selected;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onMouseEnter={() => setSelected(idx)}
                  onClick={entry.onSelect}
                  className={`flex w-full items-center gap-3 px-4 py-2 text-left text-sm transition-colors cursor-pointer ${
                    active ? "bg-[var(--ds-bg-subtle)] text-[var(--ds-text-primary)]" : "text-[var(--ds-text-secondary)]"
                  }`}
                >
                  <span className="shrink-0 text-[var(--ds-text-muted)]">
                    {entry.id === "page:settings" ? (
                      <Settings className="h-4 w-4" aria-hidden />
                    ) : entry.id === "page:mobil" ? (
                      <Smartphone className="h-4 w-4" aria-hidden />
                    ) : entry.group === "Agenten" ? (
                      <Users className="h-4 w-4" aria-hidden />
                    ) : (
                      <FolderKanban className="h-4 w-4" aria-hidden />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-[var(--ds-text-primary)]">{entry.title}</span>
                    {entry.subtitle ? (
                      <span className="block truncate text-xs text-[var(--ds-text-muted)]">{entry.subtitle}</span>
                    ) : null}
                  </span>
                  <span className="shrink-0 text-xs text-[var(--ds-text-muted)]">{entry.group}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
