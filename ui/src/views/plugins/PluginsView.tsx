/**
 * Plugins: links die Liste, in der Mitte alles Wissenswerte, rechts Zugang und Einstellungen.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowUpCircle, LayoutGrid, Plus, Puzzle, Search } from "lucide-react";
import { menuTitle } from "@/nav/navigation";
import { apiFetch } from "@/lib/api";
import { openContextHelp } from "@/shell/ContextHelpDialog";
import { Button, EmptyState, Hint, IconTile, Input, PageHeader, PageShell, Skeleton, Switch, SyncHeaderButton, Tabs, type TabItem } from "@/components/ui";
import { cn } from "@/lib/cn";
import { FIELD_CLASS } from "@/views/operations/NewTaskParts";
import { AddPanel } from "./AddPanel";
import { PluginInfo } from "./PluginInfo";
import { PluginSettings } from "./PluginSettings";
import { ToolUpdatesDialog } from "./ToolUpdatesDialog";
import { PLUGIN_THEME_BUCKETS, themeForCategory, type AexItem } from "./arcxTypes";
import { iconFor } from "./pluginIcons";
import { missingAccess, sortPlugins } from "./pluginText";
import { useToolUpdates } from "./toolUpdates";

type ViewTab = "on" | "all" | "add";

const TABS: ReadonlyArray<TabItem<ViewTab>> = [
  { id: "on", label: "Eingeschaltet", icon: <Puzzle className="h-5 w-5" /> },
  { id: "all", label: "Alle", icon: <LayoutGrid className="h-5 w-5" /> },
  { id: "add", label: "Hinzufügen", icon: <Plus className="h-5 w-5" /> },
];

export function PluginsView() {
  const [items, setItems] = useState<AexItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [tab, setTab] = useState<ViewTab>("on");
  const [query, setQuery] = useState("");
  const [searchUnlocked, setSearchUnlocked] = useState(false);
  const [themeId, setThemeId] = useState("all");
  const [selectedId, setSelectedId] = useState("");
  const [busy, setBusy] = useState(false);
  const [catalogCount, setCatalogCount] = useState<number | null>(null);

  const updates = useToolUpdates();
  const [updatesOpen, setUpdatesOpen] = useState(false);
  const updateCount = updates.view.items.filter((t) => t.update).length;

  const loadCatalog = useCallback(async (preferredId?: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{ items?: AexItem[] }>("/api/aex");
      const list = (Array.isArray(data?.items) ? data.items : []).filter((i) => i.valid);
      setItems(list);
      setSelectedId((prev) => {
        const target = preferredId || prev;
        if (target && list.some((i) => i.manifest.id === target)) return target;
        return list[0]?.manifest.id ?? "";
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "ARCX-Katalog konnte nicht geladen werden.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const bucket = PLUGIN_THEME_BUCKETS.find((b) => b.id === themeId);
    return sortPlugins(items).filter((item) => {
      const mf = item.manifest;
      if (tab === "on" && mf.enabled === false) return false;
      if (bucket && bucket.id !== "all" && !bucket.categories.includes((mf.category || "general").toLowerCase())) return false;
      if (!q) return true;
      return [mf.id, mf.name, mf.description, mf.category, mf.adapter.type, mf.adapter.protocol, ...(mf.ui?.tags ?? [])]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [items, query, themeId, tab]);

  const selected = filtered.find((i) => i.manifest.id === selectedId) ?? filtered[0] ?? null;

  const handleToggle = async (item: AexItem, nextEnabled: boolean) => {
    setBusy(true);
    setMessage(null);
    try {
      await apiFetch(`/api/aex/${encodeURIComponent(item.manifest.id)}/toggle`, {
        method: "POST",
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      setMessage({ tone: "ok", text: `${item.manifest.name}: ${nextEnabled ? "aktiviert" : "deaktiviert"}.` });
      window.dispatchEvent(new CustomEvent("archon:aex-updated"));
      await loadCatalog(item.manifest.id);
    } catch (e) {
      setMessage({ tone: "bad", text: e instanceof Error ? e.message : "Umschalten fehlgeschlagen." });
    } finally {
      setBusy(false);
    }
  };

  const activeCount = items.filter((i) => i.manifest.enabled !== false).length;
  const subtitle = tab === "add" ? (catalogCount === null ? "Neues Plugin holen oder anlegen" : `${catalogCount} Plugins im Katalog`) : `${activeCount} von ${items.length} eingeschaltet`;

  return (
    <PageShell
      noScroll
      padded={false}
      header={
        <PageHeader
          title={menuTitle("/plugins")}
          subtitle={subtitle}
          onHelp={() => openContextHelp("plugins")}
          actions={
            <>
              <Button onClick={() => setUpdatesOpen(true)}>
                <ArrowUpCircle className="h-4 w-4" />
                {updateCount ? `Updates (${updateCount})` : "Updates"}
              </Button>
              <SyncHeaderButton onClick={() => void loadCatalog(selectedId)} disabled={loading} spinning={loading} title="Plugins neu laden" />
            </>
          }
          tabs={<Tabs variant="tiles" items={TABS} value={tab} onChange={setTab} aria-label="Plugins" />}
        />
      }
    >
      <div className="flex h-full min-h-0 flex-1 flex-col gap-3 px-5 pt-1 pb-3">
        {error ? <Hint tone="bad">{error}</Hint> : null}
        {message ? (
          <button type="button" onClick={() => setMessage(null)} title="Ausblenden" className="cursor-pointer text-left">
            <Hint tone={message.tone}>{message.text}</Hint>
          </button>
        ) : null}

        {tab === "add" ? (
          <AddPanel
            onCreated={(id) => {
              setMessage({ tone: "ok", text: "Plugin hinzugefügt. Es ist noch ausgeschaltet." });
              setSelectedId(id);
              void loadCatalog(id);
              setTab("all");
            }}
            onCount={setCatalogCount}
          />
        ) : (
          <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[280px_minmax(0,1fr)_340px] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
            <aside className="flex min-h-0 flex-col gap-2">
              <Input
                type="search"
                name="arcx_extension_filter_search"
                autoComplete="off"
                data-lpignore="true"
                data-1p-ignore="true"
                readOnly={!searchUnlocked}
                onFocus={() => setSearchUnlocked(true)}
                onMouseDown={() => setSearchUnlocked(true)}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Plugin suchen"
                aria-label="Plugin suchen"
                leadingIcon={<Search className="h-3.5 w-3.5" />}
              />
              <select value={themeId} onChange={(e) => setThemeId(e.target.value)} aria-label="Bereich" className={FIELD_CLASS}>
                {PLUGIN_THEME_BUCKETS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.id === "all" ? "Alle Bereiche" : b.label}
                  </option>
                ))}
              </select>
              <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
                {loading && !items.length ? <Skeleton className="h-14 rounded-[12px]" /> : null}
                {filtered.map((item) => {
                  const mf = item.manifest;
                  const Icon = iconFor(mf.category);
                  const active = selected?.manifest.id === mf.id;
                  const broken = mf.verification?.state === "broken";
                  const missing = missingAccess(item);
                  const newer = updates.view.items.some((t) => t.id === mf.id && t.update);
                  return (
                    <div key={mf.id} className={cn("flex items-center gap-3 rounded-[12px] border px-3 py-2", active ? "border-[var(--ds-text-primary)]" : "border-transparent hover:border-[var(--ds-border)]")}>
                      <button type="button" onClick={() => setSelectedId(mf.id)} aria-pressed={active} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left">
                        <IconTile>
                          <Icon className="h-4 w-4" />
                        </IconTile>
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-semibold">{mf.name}</span>
                          <span className={cn("block truncate text-xs", broken ? "text-red-600" : missing ? "text-amber-700 dark:text-amber-400" : "text-[var(--ds-text-muted)]")}>
                            {broken ? "Funktioniert noch nicht" : missing ? "Zugang fehlt" : newer ? "Update da" : themeForCategory(mf.category).label}
                          </span>
                        </span>
                      </button>
                      <Switch
                        checked={mf.enabled !== false}
                        onCheckedChange={(v) => void handleToggle(item, v)}
                        disabled={busy}
                        aria-label={`${mf.name} ein- oder ausschalten`}
                        className="shrink-0 [&_button[aria-checked=true]]:bg-[var(--ds-text-primary)]"
                      />
                    </div>
                  );
                })}
                {!loading && !filtered.length ? <EmptyState icon={<Puzzle className="h-4 w-4" />} title="Nichts gefunden" description="Ändere Suche, Bereich oder Reiter." /> : null}
              </div>
            </aside>
            {selected ? (
              <>
                <PluginInfo key={`info-${selected.manifest.id}`} item={selected} updates={updates} />
                <PluginSettings
                  key={`${selected.manifest.id}-${selected.sha256}`}
                  item={selected}
                  busy={busy}
                  setBusy={setBusy}
                  onToggle={(v) => void handleToggle(selected, v)}
                  onChanged={loadCatalog}
                  onMessage={(tone, text) => setMessage({ tone, text })}
                />
              </>
            ) : null}
          </div>
        )}
      </div>
      <ToolUpdatesDialog
        open={updatesOpen}
        onClose={() => setUpdatesOpen(false)}
        updates={updates}
        nameOf={(id) => items.find((i) => i.manifest.id === id)?.manifest.name ?? id}
      />
    </PageShell>
  );
}
