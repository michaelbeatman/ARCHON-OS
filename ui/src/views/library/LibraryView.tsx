import { useEffect, useMemo, useState } from "react";
import { BookUp, CircleHelp, Database, LibraryBig } from "lucide-react";
import { menuTitle } from "@/nav/navigation";
import { PageHeader, PageShell, SyncHeaderButton, Tabs, type TabItem } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import { AskTab, type Turn } from "./AskTab";
import { MemoryTab } from "./MemoryTab";
import { NotesTab } from "./NotesTab";
import { WorksTab } from "./WorksTab";
import { useLibraryBooks } from "./useLibraryBooks";
import { useLibraryMemory } from "./useLibraryMemory";
import { useLibraryVault } from "./useLibraryVault";
import { countFiles, isDirectory, type LibraryTab } from "./shared";
import { areaLabel, groupWorks, workScope } from "./works";

const ICONS = { vault: LibraryBig, ask: CircleHelp, books: BookUp, memory: Database } as const;

export default function LibraryView() {
  const { t } = useI18n();
  const vault = useLibraryVault();
  const books = useLibraryBooks();
  const memory = useLibraryMemory();
  const [tab, setTab] = useState<LibraryTab>("vault");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [scope, setScope] = useState("");

  const fileCount = useMemo(() => countFiles(vault.tree), [vault.tree]);
  const workCount = useMemo(() => groupWorks(books.books).length, [books.books]);
  const areas = useMemo(() => {
    const top = vault.tree.filter(isDirectory);
    const subjects = top.find((node) => node.path === "02_Wissensbibliothek")?.children?.filter(isDirectory) ?? [];
    return [
      { id: "", label: "Alle Bereiche" },
      ...top.map((node) => ({ id: node.path, label: areaLabel(node.name) })),
      ...subjects.map((node) => ({ id: node.path, label: `Werke: ${areaLabel(node.name)}` })),
    ];
  }, [vault.tree]);

  useEffect(() => {
    if (tab === "memory" && !memory.stats && !memory.statsLoading) void memory.reloadStats();
  }, [tab, memory]);

  const tabs: TabItem<LibraryTab>[] = (
    [
      ["vault", "Notizen"],
      ["ask", "Fragen"],
      ["books", "Werke"],
      ["memory", "Gedächtnis"],
    ] as const
  ).map(([id, label]) => {
    const Icon = ICONS[id];
    return { id, label, icon: <Icon className="h-6 w-6" /> };
  });

  const subtitle = {
    vault: `${fileCount.toLocaleString("de-DE")} Dateien im Obsidian-Vault`,
    ask: "Antworten aus deinen eigenen Notizen und Werken",
    books: `${workCount.toLocaleString("de-DE")} erfasste Bücher und Dokumente`,
    memory: "Was Archon sich aus euren Gesprächen merkt",
  }[tab];

  const refresh = () => {
    if (tab === "books") void books.loadBooks();
    else if (tab === "memory") void memory.reloadStats();
    else void vault.reloadTree(true);
  };
  const refreshing = tab === "books" ? books.booksLoading : tab === "memory" ? memory.statsLoading : vault.treeLoading;

  return (
    <PageShell
      noScroll
      padded={false}
      header={
        <PageHeader
          title={menuTitle("/zentralbibliothek")}
          subtitle={subtitle}
          actions={<SyncHeaderButton onClick={refresh} disabled={refreshing} spinning={refreshing} title="Aktuellen Bereich neu laden" />}
          tabs={<Tabs variant="tiles" items={tabs} value={tab} onChange={setTab} aria-label={t("view.library.title", "Zentralbibliothek")} className="pb-2.5" />}
        />
      }
    >
      <div className="flex h-full min-h-0 flex-col gap-3 px-5 pt-1 pb-3">
        {tab === "vault" ? (
          <NotesTab vault={vault} />
        ) : tab === "ask" ? (
          <AskTab
            turns={turns}
            setTurns={setTurns}
            scope={scope}
            setScope={setScope}
            areas={areas}
            onOpen={(path) => {
              setTab("vault");
              void vault.openFile({ path, name: path.split("/").pop() ?? path, type: "file" } as Parameters<typeof vault.openFile>[0]);
            }}
          />
        ) : tab === "books" ? (
          <WorksTab
            books={books}
            onAsk={(work) => {
              setScope(workScope(work));
              setTab("ask");
            }}
          />
        ) : (
          <MemoryTab controller={memory} />
        )}
      </div>
    </PageShell>
  );
}
