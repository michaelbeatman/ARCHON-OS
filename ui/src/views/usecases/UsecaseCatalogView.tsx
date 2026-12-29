/** Usecases: Merkliste, alle, Archiv und Quellen; rechts der gewählte Eintrag mit Uwe. */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Archive, Bookmark, ChevronDown, Database, Library, ListFilter, Search, Sparkles, X } from "lucide-react";
import { Button, ConfirmDialog, EmptyState, Hint, Input, PageHeader, PageShell, Pane, Skeleton, SyncHeaderButton, Tabs, TextLink } from "@/components/ui";
import type { UsecaseEntry } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { getChatProfiles } from "@/views/chatProfiles";
import { TaskSelect } from "@/views/operations/NewTaskParts";
import { clampRating, localizedField, PAGE_SIZE, type CatalogTab } from "./shared";
import { Stars, UsecaseDetail } from "./UsecaseDetail";
import { UsecaseSources } from "./UsecaseSources";
import { DEFAULT_FILTERS, useUsecaseCatalog, type UsecaseCatalogState } from "./useUsecaseCatalog";

const TABS = [
  { id: "shortlist", label: "Merkliste", icon: <Bookmark className="h-7 w-7" strokeWidth={1.5} /> },
  { id: "all", label: "Alle", icon: <Library className="h-7 w-7" strokeWidth={1.5} /> },
  { id: "archive", label: "Archiv", icon: <Archive className="h-7 w-7" strokeWidth={1.5} /> },
  { id: "sources", label: "Quellen", icon: <Database className="h-7 w-7" strokeWidth={1.5} /> },
] as const;

export function UsecaseCatalogView() {
  const { t, lang } = useI18n();
  const [tab, setTab] = useState<CatalogTab>("shortlist");
  const [scope, setScope] = useState<Exclude<CatalogTab, "sources">>("shortlist");
  const catalog = useUsecaseCatalog({ scope, t, pageSize: PAGE_SIZE });
  const [picked, setPicked] = useState("");
  const [deleting, setDeleting] = useState<UsecaseEntry | null>(null);
  const [uweAvatar, setUweAvatar] = useState<string>();
  const [categories, setCategories] = useState<string[]>([]);
  const selected = catalog.items.find((e) => e.id === picked) ?? catalog.items[0];

  // Beim Filtern schrumpft die Liste, die angebotenen Kategorien bleiben.
  useEffect(() => {
    setCategories((known) => [...new Set([...known, ...catalog.items.map((e) => (e.category ?? "").trim()).filter(Boolean)])].sort((a, b) => a.localeCompare(b)));
  }, [catalog.items]);

  useEffect(() => {
    void getChatProfiles().then((list) => {
      const uwe = list.find((p) => p.id === "usecase_workflow_architect");
      setUweAvatar(uwe?.avatar_url || uwe?.avatar);
    });
  }, []);

  const { reload } = catalog;
  useEffect(() => {
    window.addEventListener("archon:sync", reload);
    return () => window.removeEventListener("archon:sync", reload);
  }, [reload]);

  const show = (next: CatalogTab) => {
    setTab(next);
    if (next !== "sources") setScope(next);
  };
  const subtitle = catalog.counts ? `${catalog.counts.all} Ideen, ${catalog.counts.shortlist} auf der Merkliste` : "Lade …";

  return (
    <PageShell
      noScroll
      padded={false}
      header={
        <PageHeader
          title="Usecases"
          subtitle={subtitle}
          actions={<SyncHeaderButton onClick={reload} disabled={catalog.loading} spinning={catalog.loading} title="Neu laden" />}
          tabs={<Tabs variant="tiles" items={TABS} value={tab} onChange={show} aria-label="Usecases" />}
        />
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-[var(--ds-bg-surface)] px-5 pt-1 pb-3">
        {catalog.pageError ? (
          <Hint tone="bad">
            <Closable onClose={() => catalog.setPageError(null)}>{catalog.pageError}</Closable>
          </Hint>
        ) : null}
        {catalog.banner ? (
          <Hint tone={catalog.banner.tone === "success" ? "ok" : catalog.banner.tone === "danger" ? "bad" : "neutral"}>
            <Closable onClose={() => catalog.setBanner(null)}>{catalog.banner.message}</Closable>
          </Hint>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          {tab === "sources" ? null : (
            <>
              <span className="w-[320px] max-w-full">
                <Input type="search" leadingIcon={<Search className="h-4 w-4" />} value={catalog.filters.q} onChange={(e) => catalog.patchFilters({ q: e.target.value })} placeholder="Usecase suchen" aria-label="Usecase suchen" />
              </span>
              <FilterMenu catalog={catalog} categories={categories} />
            </>
          )}
          <span className="ml-auto">
            <Button variant="primary" disabled={catalog.scouting} onClick={() => void catalog.runScout()}>
              <Sparkles className={cn("h-4 w-4", catalog.scouting && "animate-pulse")} />
              {catalog.scouting ? "Sucht …" : "Neue suchen"}
            </Button>
          </span>
        </div>
        {tab === "sources" ? (
          <UsecaseSources sources={catalog.sources} lastScout={catalog.lastScout} onChanged={reload} onNotify={(message) => catalog.setBanner({ message, tone: "success" })} />
        ) : (
          <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_minmax(360px,440px)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
            <CardList catalog={catalog} lang={lang} selected={selected?.id} onPick={setPicked} />
            {selected ? (
              <UsecaseDetail
                key={selected.id}
                entry={selected}
                lang={lang}
                busy={catalog.busyEntryId === selected.id}
                uweAvatar={uweAvatar}
                onRate={catalog.handleRate}
                onDiscard={catalog.handleDiscard}
                onDelete={setDeleting}
              />
            ) : (
              <Pane className="grid place-items-center p-6">
                <EmptyState icon={<Library className="h-4 w-4" />} title="Nichts ausgewählt" description="Wähle links einen Usecase." />
              </Pane>
            )}
          </div>
        )}
        <ConfirmDialog
          open={deleting !== null}
          tone="danger"
          title="Usecase löschen?"
          description={deleting ? `„${localizedField(deleting, "name", lang) || deleting.id}“ wird endgültig gelöscht. Nur aus der Liste nehmen geht mit „Verwerfen“.` : ""}
          confirmLabel="Löschen"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            if (deleting) await catalog.handleDelete(deleting);
            setDeleting(null);
          }}
        />
      </div>
    </PageShell>
  );
}

function CardList({ catalog, lang, selected, onPick }: { catalog: UsecaseCatalogState; lang: string; selected?: string; onPick: (id: string) => void }) {
  const end = useRef<HTMLDivElement>(null);
  const more = useRef(catalog.loadMore);
  more.current = catalog.loadMore;
  // Weitere Einträge laden, sobald das Ende in Sicht kommt.
  useEffect(() => {
    const node = end.current;
    if (!node || catalog.nextOffset === null) return;
    const observer = new IntersectionObserver((hits) => hits.some((h) => h.isIntersecting) && more.current(), { rootMargin: "200px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [catalog.nextOffset, catalog.items.length]);
  const filtered = JSON.stringify(catalog.filters) !== JSON.stringify(DEFAULT_FILTERS);

  if (catalog.loading && !catalog.items.length) return <Skeleton className="h-full min-h-72 w-full" />;
  if (!catalog.items.length) {
    return (
      <Pane className="grid place-items-center p-6">
        <EmptyState
          icon={<Search className="h-4 w-4" />}
          title={filtered ? "Nichts gefunden" : "Hier ist noch nichts"}
          description={filtered ? "Kein Eintrag passt zu Suche und Filter." : "„Neue suchen“ durchsucht deine Quellen."}
          action={filtered ? <Button onClick={catalog.resetFilters}>Filter zurücksetzen</Button> : undefined}
        />
      </Pane>
    );
  }
  return (
    <div className="min-h-0 lg:overflow-y-auto lg:pr-1">
      <div className="grid content-start gap-3 2xl:grid-cols-2">
        {catalog.items.map((entry) => {
          const title = localizedField(entry, "name", lang) || entry.id;
          return (
            <button
              key={entry.id}
              type="button"
              aria-current={selected === entry.id ? "true" : undefined}
              onClick={() => onPick(entry.id)}
              className={cn(
                "flex min-w-0 cursor-pointer flex-col gap-1.5 rounded-[12px] border-[1.5px] bg-[var(--ds-bg-surface)] p-4 text-left hover:bg-[var(--ds-bg-subtle)]",
                selected === entry.id ? "border-[var(--ds-text-primary)]" : "border-[var(--ds-border)]",
              )}
            >
              <span className="flex justify-between gap-2 text-xs text-[var(--ds-text-muted)]">
                <span className="truncate">{[entry.source_type || entry.source_id, entry.category].filter(Boolean).join(" · ")}</span>
                <Stars value={clampRating(entry.rating)} />
              </span>
              <span className="line-clamp-2 text-[14px] font-semibold text-[var(--ds-text-primary)]">{title}</span>
              <span className="line-clamp-2 text-[13px] text-[var(--ds-text-muted)]">{localizedField(entry, "quote", lang)}</span>
            </button>
          );
        })}
      </div>
      <div ref={end} className="py-2 text-center">
        {catalog.nextOffset === null ? null : <TextLink onClick={catalog.loadMore}>{catalog.loadingMore ? "Lädt …" : "Mehr laden"}</TextLink>}
      </div>
    </div>
  );
}

function FilterMenu({ catalog, categories }: { catalog: UsecaseCatalogState; categories: string[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const { filters, patchFilters } = catalog;
  const active = [filters.source, filters.category, filters.minRating !== "0", filters.minEvidence !== "0"].filter(Boolean).length;
  const reset = useCallback(() => catalog.resetFilters(), [catalog]);
  const sources = useMemo(() => [{ id: "", label: "Alle Quellen" }, ...catalog.sources.map((s) => ({ id: s.id, label: s.name }))], [catalog.sources]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  return (
    <div ref={root} className="relative" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <Button aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <ListFilter className="h-4 w-4" />
        Filter{active ? ` ${active}` : ""}
        <ChevronDown className="h-3.5 w-3.5" />
      </Button>
      {open ? (
        <div className="absolute left-0 z-30 mt-1 w-[260px] space-y-3 rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-3 shadow-lg">
          <TaskSelect id="uc-f-source" label="Quelle" value={filters.source} options={sources} onChange={(source) => patchFilters({ source })} />
          <TaskSelect id="uc-f-cat" label="Kategorie" value={filters.category} options={[{ id: "", label: "Alle Kategorien" }, ...categories.map((c) => ({ id: c, label: c }))]} onChange={(category) => patchFilters({ category })} />
          <TaskSelect
            id="uc-f-rating"
            label="Bewertung"
            value={filters.minRating}
            options={[
              { id: "0", label: "Alle" },
              { id: "5", label: "nur ★★★★★" },
              { id: "4", label: "ab ★★★★" },
              { id: "3", label: "ab ★★★" },
            ]}
            onChange={(minRating) => patchFilters({ minRating })}
          />
          <TaskSelect
            id="uc-f-evidence"
            label="Beleg"
            value={filters.minEvidence}
            options={[
              { id: "0", label: "Alle" },
              { id: "1", label: "mindestens eine Quelle (B1)" },
              { id: "2", label: "mindestens glaubhaft (B2)" },
              { id: "3", label: "nur nachgewiesen (B3)" },
            ]}
            onChange={(minEvidence) => patchFilters({ minEvidence })}
          />
          <TextLink disabled={!active && !filters.q} onClick={reset}>
            Filter zurücksetzen
          </TextLink>
        </div>
      ) : null}
    </div>
  );
}

function Closable({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <span className="flex items-center gap-3">
      <span className="min-w-0 flex-1">{children}</span>
      <button type="button" aria-label="Meldung schließen" onClick={onClose} className="cursor-pointer">
        <X className="h-4 w-4" />
      </button>
    </span>
  );
}
