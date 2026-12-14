import { useEffect, useMemo, useState } from "react";
import { Database, RefreshCw } from "lucide-react";
import { Badge, Button, PageHeader, PageShell, Tabs, type TabItem } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { BooksCatalogPanel } from "./BooksCatalogPanel";
import { LibraryBanner } from "./Feedback";
import { MemoryPanel } from "./MemoryPanel";
import { VaultExplorerPanel } from "./VaultExplorerPanel";
import { useLibraryBooks } from "./useLibraryBooks";
import { useLibraryMemory } from "./useLibraryMemory";
import { useLibraryVault } from "./useLibraryVault";
import { SUB_TABS, countFiles, type LibraryTab, type TFn } from "./shared";

export default function LibraryView() {
  const { t } = useI18n();
  const tf: TFn = (key, fallback, params) => t(key, fallback, params);

  const vault = useLibraryVault();
  const books = useLibraryBooks();
  const memory = useLibraryMemory();

  const [tab, setTab] = useState<LibraryTab>("vault");

  /* The memory stats endpoint only matters once the tab is opened. */
  useEffect(() => {
    if (tab === "memory" && !memory.stats && !memory.statsLoading) void memory.reloadStats();
  }, [tab, memory]);

  const fileCount = useMemo(() => countFiles(vault.tree), [vault.tree]);

  const tabs = useMemo<TabItem<LibraryTab>[]>(
    () =>
      SUB_TABS.map((entry) => ({
        id: entry.id,
        label: tf(entry.labelKey, entry.labelFallback),
        icon: (
          <img
            src={
              entry.id === "vault"
                ? "/static/img/cadre_icons/library_vault.png"
                : entry.id === "books"
                  ? "/static/img/cadre_icons/library_erfasser.png"
                  : "/static/img/cadre_icons/library_rag.png"
            }
            alt=""
            className="h-8 w-8 object-contain"
          />
        ),
        badge:
          entry.id === "vault"
            ? fileCount || undefined
            : entry.id === "books"
              ? books.books.length || undefined
              : memory.stats?.learnings_count || undefined,
      })),
    [tf, fileCount, books.books.length, memory.stats?.learnings_count],
  );

  const refreshActive = () => {
    if (tab === "vault") void vault.reloadTree(true);
    else if (tab === "books") void books.loadBooks();
    else void memory.reloadStats();
  };

  const refreshing =
    tab === "vault" ? vault.treeLoading : tab === "books" ? books.booksLoading : memory.statsLoading;

  return (
    <PageShell
      noScroll
      padded={false}
      header={
        <PageHeader
          title={tf("view.library.title", "Zentralbibliothek")}
          subtitle={tf(
            "view.library.subtitle",
            "Obsidian-Vault, Dokumenten-Katalog und adaptives Memory an einem Ort.",
          )}
          badge={
            <span className="flex items-center gap-1.5">
              <Badge tone="success" className="font-mono text-[10px]">
                {tf("view.library.badge_vault_active", "Vault Aktiv")}
              </Badge>
              <Badge tone="neutral" className="font-mono text-[9px]">
                {fileCount} Dateien
              </Badge>
            </span>
          }
          actions={
            <Button
              variant="secondary"
              size="sm"
              onClick={refreshActive}
              disabled={refreshing}
              title="Aktuellen Bereich neu laden"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
              {tf("view.library.action_sync", "Sync")}
            </Button>
          }
          tabs={
            <Tabs
              variant="tiles"
              items={tabs}
              value={tab}
              onChange={setTab}
              aria-label={tf("view.library.title", "Zentralbibliothek")}
              className="pb-2.5"
            />
          }
        />
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">

      {vault.vaultPath && (
        <div className="flex items-center gap-1.5 font-mono text-[9.5px] text-[var(--text-muted)]">
          <Database className="h-3 w-3 shrink-0" />
          <span className="truncate">{vault.vaultPath}</span>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {tab === "vault" ? (
          <VaultExplorerPanel controller={vault} t={tf} />
        ) : tab === "books" ? (
          <BooksCatalogPanel controller={books} t={tf} />
        ) : (
          <MemoryPanel controller={memory} />
        )}
      </div>

      {/* The vault-file endpoint is admin-gated (503) — surface that once. */}
      {vault.treeError && vault.treeError.status === 503 && (
        <LibraryBanner tone="warning">
          Der Vault-Baum ist lesbar, aber Dateiinhalte benötigen eine Admin-Session.
        </LibraryBanner>
      )}
      </div>
    </PageShell>
  );
}
