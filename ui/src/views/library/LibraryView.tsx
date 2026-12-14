import { useEffect, useMemo, useState } from "react";
import { Database, RefreshCw } from "lucide-react";
import { Badge, Button, CadreTileTabs, type CadreTileItem } from "@/components/ui";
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

  const tabs = useMemo<CadreTileItem<LibraryTab>[]>(
    () =>
      SUB_TABS.map((entry) => ({
        id: entry.id,
        label: tf(entry.labelKey, entry.labelFallback),
        iconSrc:
          entry.id === "vault"
            ? "/static/img/cadre_icons/library_vault.png"
            : entry.id === "books"
              ? "/static/img/cadre_icons/library_erfasser.png"
              : "/static/img/cadre_icons/library_rag.png",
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
    <div data-archon-datalist="1" className="flex h-full min-h-0 w-full flex-col gap-3 overflow-y-auto p-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-lg font-semibold text-[var(--text-primary)]">
              {tf("view.library.title", "Zentralbibliothek")}
            </h1>
            <Badge tone="success" className="font-mono text-[10px]">
              {tf("view.library.badge_vault_active", "Vault Aktiv")}
            </Badge>
            <Badge tone="neutral" className="font-mono text-[9px]">
              {fileCount} Dateien
            </Badge>
          </div>
          <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
            {tf(
              "view.library.subtitle",
              "Obsidian-Vault, Dokumenten-Katalog und adaptives Memory an einem Ort.",
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <CadreTileTabs items={tabs} value={tab} onChange={setTab} />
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
        </div>
      </header>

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
  );
}
