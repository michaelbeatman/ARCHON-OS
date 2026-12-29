import { useState } from "react";
import { Building2, Cpu, Globe, Play, Plus, Save, Search, Users } from "lucide-react";
import { apiFetch, ApiError, type WatchdogTarget } from "@/lib/api";
import { Button, ConfirmDialog, EmptyState, Input, Switch, Tabs } from "@/components/ui";
import { Hint, IconTile, Pane } from "@/components/ui/Flat";
import { FIELD_CLASS, TaskField, TaskSelect } from "@/views/operations/NewTaskParts";
import { CATEGORY_FILTERS, WATCHDOG_BASE } from "@/views/watchdog/shared";
import { by, useSorted, type SortOption } from "@/views/watchdog/sorting";

const SOURCE_SORTS: ReadonlyArray<SortOption<WatchdogTarget>> = [
  { id: "own", label: "Eigene Reihenfolge" },
  { id: "active", label: "Aktive zuerst", compare: by((s) => (s.active ? 0 : 1)) },
  { id: "checked", label: "Zuletzt geprüft", compare: by((s) => s.last_check, "ab") },
  { id: "name", label: "Name A–Z", compare: by((s) => s.name) },
  { id: "category", label: "Kategorie A–Z", compare: by((s) => s.category) },
  { id: "type", label: "Art der Quelle", compare: by((s) => s.type) },
];

const TYPES = [
  { id: "search_feed", label: "Nachrichtensuche" },
  { id: "rss", label: "Feed" },
  { id: "web_diff", label: "Webseite" },
];

const NEW_ID = "__neu";

function host(address: string): string {
  try {
    return new URL(address).hostname.replace(/^www\./, "");
  } catch {
    return address;
  }
}

function describe(source: WatchdogTarget): string {
  if (source.type === "rss") return `Feed von ${host(source.query_or_url ?? "")}`;
  if (source.type === "web_diff") return `Beobachtet ${host(source.query_or_url ?? "")}`;
  return `Sucht Nachrichten: ${source.query_or_url ?? ""}`;
}

function sourceIcon(category: string | undefined) {
  if (category === "Markt & Bau") return <Building2 className="h-4 w-4" />;
  if (category === "Wettbewerb") return <Users className="h-4 w-4" />;
  if (category === "KI & Tech") return <Cpu className="h-4 w-4" />;
  return <Globe className="h-4 w-4" />;
}

export interface SourcesTabProps {
  targets: WatchdogTarget[];
  saving: boolean;
  onSaveTargets: (targets: WatchdogTarget[]) => void;
}

export function SourcesTab({ targets, saving, onSaveTargets }: SourcesTabProps) {
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { sorted, control } = useSorted("sources", targets, SOURCE_SORTS);
  const needle = search.trim().toLowerCase();
  const visible = sorted.filter((t) => `${t.name} ${t.query_or_url} ${t.category}`.toLowerCase().includes(needle));
  const selected = selectedId === NEW_ID ? null : (targets.find((t) => t.id === selectedId) ?? visible[0] ?? null);

  const save = (next: WatchdogTarget) => {
    const exists = targets.some((t) => t.id === next.id);
    onSaveTargets(exists ? targets.map((t) => (t.id === next.id ? next : t)) : [...targets, next]);
    setSelectedId(next.id ?? null);
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 px-5 pt-1 pb-3">
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <div className="w-full max-w-xs">
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Quelle suchen" aria-label="Quelle suchen" leadingIcon={<Search className="h-4 w-4" />} />
        </div>
        <div className="ml-auto flex items-center gap-3">
          {control}
          <Button variant="primary" onClick={() => setSelectedId(NEW_ID)}>
            <Plus className="h-4 w-4" /> Neue Quelle
          </Button>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
        <div className="min-h-0 space-y-2 lg:overflow-y-auto">
          {targets.length === 0 ? <EmptyState title="Noch keine Quellen" description="Lege mit „Neue Quelle“ die erste an." /> : null}
          {visible.map((source) => (
            <div
              key={source.id ?? source.name}
              className={`flex items-center gap-3 rounded-[10px] border-[1.5px] px-2.5 py-2 ${source === selected ? "border-[var(--ds-text-primary)]" : "border-[var(--ds-border)]"}`}
            >
              <button type="button" onClick={() => setSelectedId(source.id ?? null)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left">
                <IconTile>{sourceIcon(source.category)}</IconTile>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold">{source.name}</span>
                  <span className="block truncate text-[11.5px] text-[var(--ds-text-muted)]">{describe(source)}</span>
                </span>
              </button>
              <span className="hidden max-w-[220px] truncate text-xs text-[var(--ds-text-muted)] sm:block">{source.last_status}</span>
              <Switch
                checked={Boolean(source.active)}
                onCheckedChange={(active) => onSaveTargets(targets.map((t) => (t.id === source.id ? { ...t, active } : t)))}
                aria-label={`${source.name} abfragen`}
              />
            </div>
          ))}
        </div>
        <SourceForm
          key={selected?.id ?? NEW_ID}
          source={selected}
          saving={saving}
          onSave={save}
          onDelete={(id) => {
            onSaveTargets(targets.filter((t) => t.id !== id));
            setSelectedId(null);
          }}
        />
      </div>
    </div>
  );
}

interface ProbeResult {
  ok?: boolean;
  error?: string;
  items?: { title: string; link: string }[];
}

function SourceForm({ source, saving, onSave, onDelete }: { source: WatchdogTarget | null; saving: boolean; onSave: (next: WatchdogTarget) => void; onDelete: (id: string) => void }) {
  const [name, setName] = useState(source?.name ?? "");
  const [type, setType] = useState(source?.type ?? "search_feed");
  const [query, setQuery] = useState(source?.query_or_url ?? "");
  const [category, setCategory] = useState(source?.category ?? "Markt & Bau");
  const [keywords, setKeywords] = useState((source?.keywords ?? []).join(", "));
  const [probe, setProbe] = useState<ProbeResult | "running" | null>(null);
  const [confirm, setConfirm] = useState(false);
  const complete = Boolean(name.trim() && query.trim());

  const categories = [...new Set([...CATEGORY_FILTERS.slice(1).map((c) => c.id), category])];

  const test = async () => {
    setProbe("running");
    try {
      setProbe(await apiFetch<ProbeResult>(`${WATCHDOG_BASE}/probe`, { method: "POST", body: { type, query } }));
    } catch (err) {
      setProbe({ ok: false, error: err instanceof ApiError ? err.message : "Probe fehlgeschlagen." });
    }
  };

  const submit = () =>
    onSave({
      ...(source ?? { id: `target-${Date.now().toString(36)}`, active: true, last_check: null, last_status: "Neu angelegt" }),
      name: name.trim(),
      type,
      query_or_url: query.trim(),
      category,
      keywords: keywords.split(",").map((k) => k.trim()).filter(Boolean),
    });

  return (
    <Pane className="flex min-h-0 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <h2 className="text-lg font-semibold">{source ? source.name : "Neue Quelle"}</h2>
        <TaskField label="Name" htmlFor="source-name">
          <input id="source-name" className={FIELD_CLASS} value={name} onChange={(e) => setName(e.target.value)} placeholder="KfW & Baurecht" />
        </TaskField>
        <div className="space-y-1.5">
          <span className="block text-sm font-semibold">Art</span>
          <Tabs variant="segmented" items={TYPES} value={type} onChange={setType} aria-label="Art der Quelle" />
        </div>
        <TaskField label={type === "search_feed" ? "Suchwörter" : "Adresse"} htmlFor="source-query">
          <textarea id="source-query" className={FIELD_CLASS} rows={2} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={type === "search_feed" ? "BauGB OR GEG OR KfW Neubau" : "https://…"} />
        </TaskField>
        <TaskSelect id="source-category" label="Kategorie" value={category} options={categories.map((c) => ({ id: c, label: c === "KI & Tech" ? "KI & Technik" : c }))} onChange={setCategory} />
        <TaskField label="Sofort-Alarm bei diesen Wörtern" htmlFor="source-words">
          <input id="source-words" className={FIELD_CLASS} value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="Förderstopp, KfW 458" />
        </TaskField>
        {probe === "running" ? <p className="text-sm text-[var(--ds-text-muted)]">Wird abgerufen …</p> : null}
        {probe && probe !== "running" ? (
          <Hint tone={probe.ok && probe.items?.length ? "ok" : "bad"}>
            {!probe.ok ? probe.error : probe.items?.length ? `${probe.items.length} Einträge, zum Beispiel:` : "Die Quelle liefert keine Einträge."}
            {probe.items?.map((item) => (
              <span key={item.link} className="block truncate">
                • {item.title}
              </span>
            ))}
          </Hint>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-[var(--ds-border)] px-4 py-3">
        {source ? (
          <Button variant="ghost" onClick={() => setConfirm(true)}>
            Löschen
          </Button>
        ) : null}
        <span className="ml-auto flex gap-2">
          <Button variant="secondary" disabled={!query.trim() || probe === "running"} onClick={() => void test()}>
            <Play className="h-4 w-4" /> Probe abrufen
          </Button>
          <Button variant="primary" disabled={!complete || saving} onClick={submit}>
            <Save className="h-4 w-4" /> Speichern
          </Button>
        </span>
      </div>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Quelle löschen?"
        description={`„${source?.name ?? ""}“ wird nicht mehr abgefragt.`}
        confirmLabel="Löschen"
        tone="danger"
        onConfirm={() => {
          setConfirm(false);
          if (source?.id) onDelete(source.id);
        }}
      />
    </Pane>
  );
}
