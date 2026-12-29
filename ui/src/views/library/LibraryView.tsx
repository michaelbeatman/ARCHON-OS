import { menuTitle } from "@/nav/navigation";
import { LineIcon } from "@/components/ui/LineIcon";
import { useEffect, useMemo, useState } from "react";
import { Badge, PageHeader, PageShell, SyncHeaderButton, Tabs, type TabItem } from "@/components/ui";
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
          <LineIcon
            src={
              entry.id === "vault"
                ? "/static/img/cadre_icons/library_vault.png"
                : entry.id === "books"
                  ? "/static/img/cadre_icons/library_erfasser.png"
                  : "/static/img/cadre_icons/library_rag.png"
            }
            alt=""
            className="h-10 w-10 object-contain"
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
          title={menuTitle("/zentralbibliothek")}
          subtitle={tf(
            "view.library.subtitle",
            "Obsidian-Vault, Dokumenten-Katalog und adaptives Memory an einem Ort.",
          )}
          badge={
            <span className="flex items-center gap-1.5">
              <Badge tone="success" className="font-mono font-sans! text-xs">
                {tf("view.library.badge_vault_active", "Vault Aktiv")}
              </Badge>
              <Badge tone="neutral" className="font-mono font-sans! text-xs">
                {fileCount} Dateien
              </Badge>
            </span>
          }
          actions={
            <SyncHeaderButton
              onClick={refreshActive}
              disabled={refreshing}
              spinning={refreshing}
              title={tf("view.library.action_sync_title", "Aktuellen Bereich neu laden (Sync)")}
            />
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
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto gap-2 p-2 light:bg-white">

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
