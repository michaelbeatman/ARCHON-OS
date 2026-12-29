import { useMemo, useState } from "react";
import { BookOpen, FileText, FlaskConical, Search } from "lucide-react";
import { menuTitle } from "@/nav/navigation";
import { EmptyState, Input, PageHeader, PageShell, SyncHeaderButton, Tabs } from "@/components/ui";
import { Hint, IconTile, ListRow, Pane } from "@/components/ui/Flat";
import type { ResearchRunRequest } from "@/lib/api";
import { longWhen, toMillis } from "@/lib/messageTime";
import { shortTitle } from "@/views/research/dossier";
import { DossierView } from "@/views/research/DossierView";
import type { ResearchError } from "@/views/research/errors";
import { clampDepth, matchesDossierQuery } from "@/views/research/format";
import { LabForm, type ResearchDraft } from "@/views/research/LabForm";
import { RunPanel } from "@/views/research/RunPanel";
import { DEFAULT_DEPTH, DEFAULT_MODEL, DEFAULT_PROFILE, DEFAULT_ROLE, FALLBACK_ENGINE_IDS, type ResearchSubTab } from "@/views/research/shared";
import { SourcesPanel } from "@/views/research/SourcesPanel";
import { useResearchLab } from "@/views/research/useResearchLab";

const INITIAL_DRAFT: ResearchDraft = {
  query: "",
  profile: DEFAULT_PROFILE,
  depth: DEFAULT_DEPTH,
  agentRole: DEFAULT_ROLE,
  model: DEFAULT_MODEL,
  engines: [...FALLBACK_ENGINE_IDS],
  reflect: false,
  adversarial: true,
  exportObsidian: true,
};

const TABS: { id: ResearchSubTab; label: string; icon: React.ReactNode }[] = [
  { id: "labor", label: "Labor", icon: <FlaskConical className="h-6 w-6" /> },
  { id: "dossiers", label: "Dossiers", icon: <FileText className="h-6 w-6" /> },
  { id: "quellen", label: "Quellen", icon: <BookOpen className="h-6 w-6" /> },
];

const COLUMNS = "grid h-full min-h-0 gap-4 overflow-y-auto px-5 pt-1 pb-3 lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden";

function Problem({ error, title }: { error: ResearchError | null; title: string }) {
  return error ? (
    <Hint tone="bad">
      {title}: {error.message}
    </Hint>
  ) : null;
}

export function ResearchLabView() {
  const lab = useResearchLab();
  const [subTab, setSubTab] = useState<ResearchSubTab>("labor");
  const [draft, setDraft] = useState<ResearchDraft>(INITIAL_DRAFT);
  const [filter, setFilter] = useState("");
  const [active, setActive] = useState("");

  const roleNames = useMemo(() => lab.roles.map((row) => String(row?.name || row?.id || "")).filter(Boolean), [lab.roles]);
  const ready = lab.providers.filter((p) => p.is_configured !== false).length;
  const subtitle =
    subTab === "dossiers"
      ? `${lab.dossierHistory.length} ${lab.dossierHistory.length === 1 ? "Dossier" : "Dossiers"} gespeichert`
      : lab.providers.length
        ? `${ready} von ${lab.providers.length} Suchmaschinen bereit`
        : "Stand der Suchmaschinen unbekannt";

  const start = () => {
    const query = draft.query.trim();
    if (!query || draft.engines.length === 0) return;
    const payload: ResearchRunRequest = {
      query,
      profile: draft.profile,
      engines: draft.engines,
      depth: clampDepth(draft.depth),
      adversarial: draft.adversarial,
      export_obsidian: draft.exportObsidian,
      model: draft.model,
      agent_role: draft.agentRole,
      reflect: draft.reflect,
    };
    void lab.run(payload);
  };

  const select = (filename: string) => {
    setActive(filename);
    void lab.loadDossier(filename);
  };
  const entries = lab.dossierHistory.filter((entry) => matchesDossierQuery(entry, filter));
  const opened = lab.dossierHistory.find((entry) => entry.filename === lab.dossier?.filename);
  const result = lab.runResult;

  return (
    <PageShell
      noScroll
      padded={false}
      header={
        <PageHeader
          title={menuTitle("/research-lab")}
          subtitle={subtitle}
          actions={<SyncHeaderButton onClick={() => void lab.reload(true)} disabled={lab.refreshing || lab.running} spinning={lab.refreshing} title="Suchmaschinen, Quellen und Archiv neu laden" />}
          tabs={<Tabs variant="tiles" items={TABS} value={subTab} onChange={setSubTab} aria-label="Research Lab" />}
        />
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden bg-[var(--ds-bg-surface)]">
        {lab.error ? (
          <div className="px-5">
            <Problem error={lab.error} title="Das Research Lab ist nicht erreichbar" />
          </div>
        ) : null}

        {subTab === "labor" ? (
          <div className={`${COLUMNS} lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]`}>
            <LabForm draft={draft} onChange={(patch) => setDraft((prev) => ({ ...prev, ...patch }))} providers={lab.providers} roles={roleNames} running={lab.running} onStart={start} />
            {lab.running ? (
              <RunPanel progress={lab.progress} onCancel={() => void lab.cancel()} />
            ) : result?.dossier_markdown ? (
              <DossierView key={result.filename ?? result.dossier_markdown.length} markdown={result.dossier_markdown} filename={result.filename ?? ""} />
            ) : (
              <Pane className="p-4">
                <Problem error={lab.runError} title="Recherche fehlgeschlagen" />
                <Problem error={lab.providersError} title="Stand der Suchmaschinen nicht erreichbar" />
                <Problem error={lab.catalogError} title="Rollen oder Modelle nicht erreichbar" />
                <EmptyState
                  title={lab.progress?.cancelled ? "Recherche abgebrochen" : "Noch kein Ergebnis"}
                  description="Stelle links deine Frage und starte die Recherche. Du siehst dann Schritt für Schritt, was passiert."
                />
              </Pane>
            )}
          </div>
        ) : null}

        {subTab === "dossiers" ? (
          <div className={`${COLUMNS} lg:grid-cols-[minmax(0,1fr)_minmax(0,2.4fr)]`}>
            <div className="min-h-0 space-y-2 lg:overflow-y-auto">
              <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Dossier suchen" aria-label="Dossier suchen" leadingIcon={<Search className="h-4 w-4" />} />
              <Problem error={lab.historyError} title="Archiv nicht erreichbar" />
              {lab.historySkipped.length ? (
                <p title={lab.historySkipped.map((row) => `${row.file}: ${row.reason}`).join("\n")}>
                  <Hint tone="warn">{lab.historySkipped.length} Dossier(s) ließen sich nicht lesen.</Hint>
                </p>
              ) : null}
              {entries.map((entry) => (
                <ListRow key={entry.filename} bordered selected={entry.filename === active} onClick={() => select(entry.filename)} lead={<IconTile><FileText /></IconTile>} title={shortTitle(entry.title || entry.filename)} sub={longWhen(toMillis(entry.modified))} />
              ))}
              {entries.length === 0 && !lab.loading ? <EmptyState title={lab.dossierHistory.length ? "Kein Dossier passt" : "Noch keine Dossiers"} description={lab.dossierHistory.length ? undefined : "Jede erfolgreiche Recherche wird hier gespeichert."} /> : null}
            </div>
            {lab.dossier?.content && !lab.dossierLoading ? (
              <DossierView key={lab.dossier.filename} markdown={lab.dossier.content} filename={lab.dossier.filename ?? ""} modified={opened?.modified} />
            ) : (
              <Pane className="p-4">
                <Problem error={lab.dossierError} title="Dossier nicht lesbar" />
                <p className="text-sm text-[var(--ds-text-muted)]">{lab.dossierLoading ? "Wird geladen …" : "Wähle links ein Dossier."}</p>
              </Pane>
            )}
          </div>
        ) : null}

        {subTab === "quellen" ? (
          <>
            {lab.sourcesError ? (
              <div className="px-5">
                <Problem error={lab.sourcesError} title="Quellen nicht erreichbar" />
              </div>
            ) : null}
            <SourcesPanel providers={lab.providers} sources={lab.sources} trustTiers={lab.trustTiers} />
          </>
        ) : null}
      </div>
    </PageShell>
  );
}
