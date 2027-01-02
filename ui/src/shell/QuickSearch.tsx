import { useEffect, useMemo, useRef, useState } from "react";
import { Search, Settings, SquareKanban } from "lucide-react";
import { Avatar } from "@/components/ui";
import { useFocusTrap } from "@/components/ui/useFocusTrap";
import { cn } from "@/lib/cn";
import { goTo } from "@/lib/navigate";
import { appHref, DASHBOARD, NAV_PILLARS } from "@/nav/navigation";
import { getChatProfiles, type ChatProfile } from "@/views/chatProfiles";

interface Hit {
  key: string;
  group: string;
  title: string;
  sub?: string;
  lead: React.ReactNode;
  run: () => void;
}

interface TaskLite {
  id: string;
  title?: string;
  assignee_name?: string;
  assignee_person?: string | null;
  status?: string;
}

const MAX_PER_GROUP = 6;

const OPS_TABS: Array<[string, string]> = [
  ["foryou", "Für dich"],
  ["projects", "Projekte"],
  ["chat", "Master Chat"],
  ["kanban", "Kanban-Board"],
  ["org", "Organisation"],
  ["workflows", "Workflows"],
  ["automation", "n8n-Automation"],
  ["calendar", "Kalender"],
];

/** Schnellsuche (Strg+K): Ansichten, Agenten und Aufgaben in einem Feld. */
export function QuickSearch({ onClose, onOpenSettings }: { onClose: () => void; onOpenSettings: () => void }) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [agents, setAgents] = useState<ChatProfile[]>([]);
  const [tasks, setTasks] = useState<TaskLite[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  // Focus-Trap im Suchpanel: Tab bleibt im Dialog, Escape schließt, Fokus kehrt zurück.
  const panelRef = useFocusTrap<HTMLDivElement>({ active: true, onEscape: onClose });

  useEffect(() => {
    let alive = true;
    void getChatProfiles().then((list) => alive && setAgents(list));
    fetch("/api/operations/kanban/tasks", { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const columns = (d?.columns ?? {}) as Record<string, TaskLite[]>;
        if (alive) setTasks(Object.values(columns).flat());
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const hits = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const match = (...parts: Array<string | undefined>) => {
      const hay = parts.join(" ").toLowerCase();
      return words.every((w) => hay.includes(w));
    };
    const views: Hit[] = [
      { ...DASHBOARD, group: "" },
      ...NAV_PILLARS.filter((p) => !p.moduleId).flatMap((p) => p.items.map((i) => ({ ...i, group: p.title }))),
    ]
      .filter((v) => match(v.title, v.subtitle))
      .map((v) => {
        const Icon = v.icon;
        return { key: `v:${v.id}`, group: "Ansichten", title: v.title, sub: v.subtitle, lead: <Icon size={16} />, run: () => goTo(appHref(v.path)) };
      });
    const tabs: Hit[] = OPS_TABS.filter(([, label]) => match(label, "Operations")).map(([id, label]) => ({
      key: `t:${id}`,
      group: "Ansichten",
      title: label,
      sub: "Operations",
      lead: <SquareKanban size={16} />,
      run: () => goTo(`${appHref("/operations")}?tab=${id}`),
    }));
    const system: Hit[] = match("Einstellungen Systemsteuerung")
      ? [{ key: "s:settings", group: "Ansichten", title: "Einstellungen", lead: <Settings size={16} />, run: onOpenSettings }]
      : [];
    if (!words.length) return [...views, ...system];
    const people: Hit[] = agents
      .filter((a) => match(a.person_name, a.name, a.id))
      .slice(0, MAX_PER_GROUP)
      .map((a) => ({
        key: `a:${a.id}`,
        group: "Agenten",
        title: a.person_name || a.name || a.id,
        sub: a.name,
        lead: <Avatar src={a.avatar} name={a.person_name || a.name || a.id} size={24} />,
        run: () => goTo(`${appHref("/agenten-kader")}?agent=${encodeURIComponent(a.id)}`),
      }));
    const work: Hit[] = tasks
      .filter((task) => match(task.title, task.id, task.assignee_person || task.assignee_name))
      .slice(0, MAX_PER_GROUP)
      .map((task) => ({
        key: `k:${task.id}`,
        group: "Aufgaben",
        title: task.title || task.id,
        sub: task.assignee_person || task.assignee_name,
        lead: <SquareKanban size={16} />,
        run: () => goTo(`${appHref("/operations")}?tab=kanban&task=${encodeURIComponent(task.id)}`),
      }));
    return [...views, ...tabs, ...system, ...people, ...work];
  }, [query, agents, tasks, onOpenSettings]);

  const current = Math.min(index, Math.max(0, hits.length - 1));

  const choose = (hit: Hit | undefined) => {
    if (!hit) return;
    onClose();
    hit.run();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      choose(hits[current]);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = Math.max(0, Math.min(hits.length - 1, current + (e.key === "ArrowDown" ? 1 : -1)));
      setIndex(next);
      listRef.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: "nearest" });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Schnellsuche"
      onClick={onClose}
      onKeyDown={onKeyDown}
      className="fixed inset-0 z-[90] flex items-start justify-center bg-black/30 px-4 pt-[12vh]"
    >
      <div
        ref={panelRef}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[64vh] w-full max-w-[560px] flex-col overflow-hidden rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] text-[var(--ds-text-primary)] shadow-xl"
      >
        <label className="flex items-center gap-2.5 border-b border-[var(--ds-border)] px-4 focus-within:ring-2 focus-within:ring-inset focus-within:ring-[var(--ds-ring)]">
          <Search size={16} className="shrink-0 text-[var(--ds-text-muted)]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIndex(0);
            }}
            placeholder="Ansicht, Agent oder Aufgabe suchen"
            aria-label="Suchen"
            className="h-12 w-full bg-transparent text-[14px] outline-none"
          />
        </label>
        <div ref={listRef} className="min-h-0 overflow-y-auto p-2">
          {hits.map((hit, i) => (
            <div key={hit.key}>
              {hit.group !== hits[i - 1]?.group ? (
                <div className="px-2.5 pb-1 pt-2 text-xs font-medium text-[var(--ds-text-muted)]">{hit.group}</div>
              ) : null}
              <button
                type="button"
                data-index={i}
                onMouseMove={() => setIndex(i)}
                onClick={() => choose(hit)}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2.5 rounded-[8px] px-2.5 py-1.5 text-left",
                  i === current && "bg-[var(--ds-bg-subtle)]",
                )}
              >
                <span className="grid w-6 shrink-0 place-items-center text-[var(--ds-text-secondary)]">{hit.lead}</span>
                <span className="min-w-0 truncate text-[13px] font-medium">{hit.title}</span>
                {hit.sub ? <span className="ml-auto min-w-0 truncate text-xs text-[var(--ds-text-muted)]">{hit.sub}</span> : null}
              </button>
            </div>
          ))}
          {!hits.length ? <p className="px-3 py-6 text-center text-[13px] text-[var(--ds-text-muted)]">Nichts gefunden.</p> : null}
        </div>
      </div>
    </div>
  );
}
