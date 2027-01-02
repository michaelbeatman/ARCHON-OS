/** Einstellungen als ruhige Seite: neun Bereiche links, rechts der Inhalt, oben die Suche. */
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search, Wand2 } from "lucide-react";
import { Button, Input, PageHeader, PageShell, Pane, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { openDialog } from "@/lib/navigate";
import { AREAS, OLD_TABS, type AreaId } from "./areas";
import { searchSettings } from "./settingsSearchIndex";

interface Target {
  area: AreaId;
  part: string;
}

const isArea = (value: string | null): value is AreaId => AREAS.some((a) => a.id === value);

/** Aus Adresse (?area=, ?tab=) oder dem Sprung-Wunsch einer anderen Ansicht. */
function initialTarget(): Target {
  const params = new URLSearchParams(window.location.search);
  let wanted = params.get("tab") || "";
  try {
    wanted = window.sessionStorage.getItem("archon:settings-intent-tab") || wanted;
    window.sessionStorage.removeItem("archon:settings-intent-tab");
  } catch {
    /* ohne sessionStorage zählt die Adresse */
  }
  const old = OLD_TABS[wanted];
  const area = params.get("area");
  return old ? { area: old.area, part: old.part ?? "" } : { area: isArea(area) ? area : "models", part: "" };
}

export function SettingsView() {
  const [target, setTarget] = useState<Target>(initialTarget);
  const [query, setQuery] = useState("");
  const scroller = useRef<HTMLDivElement | null>(null);

  const show = useCallback((tab: string) => {
    const old = OLD_TABS[tab];
    if (old) setTarget({ area: old.area, part: old.part ?? "" });
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete("tab");
    url.searchParams.set("area", target.area);
    window.history.replaceState(window.history.state, "", url);
  }, [target.area]);

  useEffect(() => {
    const onPop = () => {
      if (window.location.pathname.endsWith("/settings")) setTarget(initialTarget());
    };
    const onGoto = (event: Event) => show((event as CustomEvent<{ tab?: string }>).detail?.tab ?? "");
    const onNavigate = (event: Event) => {
      const path = (event as CustomEvent<{ path?: string }>).detail?.path;
      if (!path) return;
      window.history.pushState(null, "", path);
      window.dispatchEvent(new PopStateEvent("popstate"));
    };
    const onKey = (event: KeyboardEvent) => {
      const active = document.activeElement;
      if (event.key !== "/" || (active && ["INPUT", "SELECT", "TEXTAREA"].includes(active.tagName))) return;
      const input = document.getElementById("settings-global-search-input");
      if (input) {
        event.preventDefault();
        input.focus();
      }
    };
    window.addEventListener("popstate", onPop);
    window.addEventListener("archon:settings-goto", onGoto);
    window.addEventListener("archon:settings-navigate", onNavigate);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("archon:settings-goto", onGoto);
      window.removeEventListener("archon:settings-navigate", onNavigate);
      document.removeEventListener("keydown", onKey);
    };
  }, [show]);

  const matches = useMemo(() => (query.trim().length >= 2 ? searchSettings(query).filter((m) => OLD_TABS[m.entry.tab]) : []), [query]);

  const jump = (tab: string, elementId: string) => {
    setQuery("");
    show(tab);
    let tries = 0;
    const attempt = () => {
      const part = OLD_TABS[tab]?.part;
      const element = document.getElementById(elementId) ?? (tries > 6 && part ? document.getElementById(`settings-part-${part}`) : null);
      if (element) {
        element.scrollIntoView({ behavior: "smooth", block: "center" });
        element.focus?.();
        return;
      }
      if (++tries < 14) window.setTimeout(attempt, 150);
    };
    window.setTimeout(attempt, 120);
  };

  const area = AREAS.find((a) => a.id === target.area)!;

  return (
    <PageShell
      noScroll
      padded={false}
      header={
        <PageHeader
          title="Einstellungen"
          subtitle="Gilt für ganz Archon"
          actions={
            <div className="flex items-center gap-2">
              <span className="w-[300px]">
                <Input
                  id="settings-global-search-input"
                  type="search"
                  name="settings-search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setQuery("");
                    if (e.key === "Enter" && matches[0]) jump(matches[0].entry.tab, matches[0].entry.elementId);
                  }}
                  placeholder="Einstellung suchen ( / )"
                  aria-label="Einstellung suchen"
                  leadingIcon={<Search className="h-3.5 w-3.5" />}
                />
              </span>
              <Button variant="secondary" onClick={() => openDialog("openArchonSetupWizard")}>
                <Wand2 className="h-4 w-4" />
                Einrichtung
              </Button>
            </div>
          }
        />
      }
    >
      <div className="grid h-full min-h-0 flex-1 gap-4 overflow-y-auto px-5 pt-1 pb-3 lg:grid-cols-[260px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
        <nav aria-label="Bereiche" className="min-h-0 space-y-1 lg:overflow-y-auto">
          {AREAS.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => {
                setQuery("");
                setTarget({ area: a.id, part: "" });
                scroller.current?.scrollTo({ top: 0 });
              }}
              aria-current={target.area === a.id}
              className={cn(
                "flex w-full cursor-pointer items-center gap-3 rounded-[12px] border bg-[var(--ds-bg-surface)] px-3 py-2 text-left",
                target.area === a.id ? "border-[var(--ds-text-primary)]" : "border-transparent hover:bg-[var(--ds-bg-subtle)]",
              )}
            >
              {a.icon}
              <span>
                <span className="block text-[13px] font-semibold">{a.title}</span>
                <span className="block text-xs text-[var(--ds-text-muted)]">{a.hint}</span>
              </span>
            </button>
          ))}
        </nav>
        <Pane className="min-h-0 overflow-hidden">
          <div ref={scroller} className="h-full overflow-y-auto p-5">
            {query.trim().length >= 2 ? (
              <div className="space-y-1">
                <h2 className="pb-2 text-[18px] font-semibold">{matches.length ? "Treffer" : "Nichts gefunden"}</h2>
                {matches.slice(0, 30).map((m) => (
                  <button
                    key={`${m.entry.tab}-${m.entry.elementId}-${m.entry.title}`}
                    type="button"
                    onClick={() => jump(m.entry.tab, m.entry.elementId)}
                    className="block w-full cursor-pointer rounded-[10px] border border-[var(--ds-border)] px-4 py-2 text-left"
                  >
                    <span className="block text-[13px] font-semibold">{m.entry.title}</span>
                    <span className="block text-xs text-[var(--ds-text-muted)]">
                      {AREAS.find((a) => a.id === OLD_TABS[m.entry.tab]!.area)!.title}: {m.entry.description}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <>
                <h2 className="text-[18px] font-semibold">{area.title}</h2>
                <p className="mb-4 text-[13px] text-[var(--ds-text-muted)]">{area.lead}</p>
                <div key={`${target.area}-${target.part}`} className="space-y-4">
                  <Suspense fallback={<Skeleton className="h-40 rounded-[12px]" />}>{area.body(target.part)}</Suspense>
                </div>
              </>
            )}
          </div>
        </Pane>
      </div>
    </PageShell>
  );
}

export default SettingsView;
