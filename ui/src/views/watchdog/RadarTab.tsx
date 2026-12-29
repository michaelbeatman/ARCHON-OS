import { useMemo, useState } from "react";
import { BarChart3, Building2, Cpu, ExternalLink, EyeOff, Globe, Lightbulb, ListPlus, RefreshCw, Search, Share2, ShoppingBasket, Users } from "lucide-react";
import { apiFetch, ApiError, type WatchdogDispatchResponse, type WatchdogFinding } from "@/lib/api";
import { Button, EmptyState, Input, Skeleton, Switch } from "@/components/ui";
import { Chip, Hint, IconTile, ListRow, Pane, PillFilter, TextLink } from "@/components/ui/Flat";
import { openDialog } from "@/lib/navigate";
import { longWhen } from "@/lib/messageTime";
import { FINDING_SORTS, useSorted } from "@/views/watchdog/sorting";
import { dayLabel, detectedMillis, groupFindings, isAlarm, type FindingGroup } from "@/views/watchdog/radarData";
import { useDigest, type Digest } from "@/views/watchdog/useDigest";

const CATEGORY_LABELS: Record<string, string> = { "KI & Tech": "KI & Technik" };
const BASE_CATEGORIES = ["Markt & Bau", "KI & Tech", "Wettbewerb"];

export interface RadarTabProps {
  findings: WatchdogFinding[];
  keywords: string[];
  loading: boolean;
  error: string | null;
  basketIds: Set<string | undefined>;
  interval: number;
  autoScan: boolean;
  scanning: boolean;
  dispatched: WatchdogDispatchResponse | null;
  onToggleAutoScan: (enabled: boolean) => void;
  onRunNow: () => void;
  onReload: () => void;
  onToggleBasket: (finding: WatchdogFinding) => void;
  onDismiss: (ids: string[]) => void;
  onDispatch: (actionType: string, findings: WatchdogFinding[]) => Promise<void>;
  onClearDispatched: () => void;
}

function sourceIcon(category: string | undefined) {
  if (category === "Markt & Bau") return <Building2 className="h-4 w-4" />;
  if (category === "Wettbewerb") return <Users className="h-4 w-4" />;
  if (category === "KI & Tech") return <Cpu className="h-4 w-4" />;
  return <Globe className="h-4 w-4" />;
}

const titleOf = (f: WatchdogFinding, digests: Record<string, Digest>) => digests[f.id ?? ""]?.title_de || f.title || "Fund";

const clock = (millis: number) =>
  dayLabel(millis) === "Älter"
    ? new Date(millis).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })
    : new Date(millis).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });

export function RadarTab(props: RadarTabProps) {
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { sorted, control } = useSorted("findings", props.findings, FINDING_SORTS);

  const categories = useMemo(() => {
    const extra = props.findings.map((f) => f.category ?? "").filter((c) => c && !BASE_CATEGORIES.includes(c));
    return [...BASE_CATEGORIES, ...new Set(extra)];
  }, [props.findings]);
  const inCategory = category === "all" ? sorted : sorted.filter((f) => f.category === category);
  const needle = search.trim().toLowerCase();

  // Erst die Auswahl, dann die deutschen Titel: die Suche trifft beides.
  const preselected = props.findings.find((f) => f.id === selectedId) ?? inCategory[0] ?? null;
  const { digests, summary, retry } = useDigest(props.findings, preselected);
  const visible = needle
    ? inCategory.filter((f) => `${f.title} ${titleOf(f, digests)} ${f.target_name}`.toLowerCase().includes(needle))
    : inCategory;
  const groups = groupFindings(visible);
  const selected = groups.find((g) => g.all.some((f) => f.id === preselected?.id)) ?? null;

  const sections = new Map<string, FindingGroup<WatchdogFinding>[]>();
  for (const group of groups) {
    const label = dayLabel(detectedMillis(group.lead.detected_at));
    sections.set(label, [...(sections.get(label) ?? []), group]);
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 px-5 pt-1 pb-3">
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <div className="w-full max-w-xs">
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Funde durchsuchen" aria-label="Funde durchsuchen" leadingIcon={<Search className="h-4 w-4" />} />
        </div>
        <PillFilter
          items={[{ id: "all", label: `Alle ${props.findings.length}` }, ...categories.map((c) => ({ id: c, label: CATEGORY_LABELS[c] ?? c }))]}
          value={category}
          onChange={setCategory}
        />
        <div className="ml-auto flex flex-wrap items-center gap-3">
          {control}
          <Switch checked={props.autoScan} onCheckedChange={props.onToggleAutoScan} label={`Prüft alle ${props.interval} Min`} aria-label="Automatisch suchen" title="Fragt alle aktiven Quellen im eingestellten Takt ab." />
          <Button variant="primary" disabled={props.scanning} onClick={props.onRunNow}>
            <RefreshCw className={props.scanning ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
            {props.scanning ? "Wird geprüft" : "Jetzt prüfen"}
          </Button>
        </div>
      </div>

      {props.error ? (
        <Hint tone="bad">
          {props.error} <TextLink onClick={props.onReload}>Erneut laden</TextLink>
        </Hint>
      ) : null}

      <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
        <div className="min-h-0 space-y-2 lg:overflow-y-auto">
          {props.loading && props.findings.length === 0 ? <Skeleton className="h-16 w-full" /> : null}
          {!props.loading && groups.length === 0 ? <EmptyState title={props.findings.length ? "Nichts passt zu dieser Auswahl" : "Noch keine Funde"} description={props.findings.length ? undefined : "„Jetzt prüfen“ fragt alle aktiven Quellen ab."} /> : null}
          {[...sections].map(([label, rows]) => (
            <section key={label} className="space-y-2">
              <h2 className="px-0.5 pt-1 text-xs font-semibold text-[var(--ds-text-muted)]">{label}</h2>
              {rows.map((group) => (
                <FindingRow key={group.lead.id} group={group} digests={digests} keywords={props.keywords} selected={group === selected} onSelect={() => setSelectedId(group.lead.id ?? null)} />
              ))}
            </section>
          ))}
        </div>
        {selected ? (
          <Detail key={selected.lead.id} {...props} group={selected} digests={digests} summary={summary} onRetry={retry} />
        ) : (
          <Pane>
            <p className="p-4 text-sm text-[var(--ds-text-muted)]">Wähle links einen Fund aus.</p>
          </Pane>
        )}
      </div>
    </div>
  );
}

function FindingRow({ group, digests, keywords, selected, onSelect }: { group: FindingGroup<WatchdogFinding>; digests: Record<string, Digest>; keywords: string[]; selected: boolean; onSelect: () => void }) {
  const { lead, all } = group;
  const millis = detectedMillis(lead.detected_at);
  const alarm = all.some((f) => isAlarm(f, keywords));
  return (
    <ListRow
      bordered
      selected={selected}
      onClick={onSelect}
      lead={<IconTile>{sourceIcon(lead.category)}</IconTile>}
      title={titleOf(lead, digests)}
      sub={all.length > 1 ? `${lead.target_name ?? "Quelle"}, zusammengefasst` : (lead.target_name ?? "Quelle")}
      trail={
        <span className="flex items-center gap-2 text-xs text-[var(--ds-text-muted)]">
          {alarm ? <Chip tone="warn">Stichwort</Chip> : null}
          {all.length > 1 ? <Chip>{all.length}-mal</Chip> : null}
          {millis ? clock(millis) : ""}
        </span>
      }
    />
  );
}

interface DetailProps extends RadarTabProps {
  group: FindingGroup<WatchdogFinding>;
  digests: Record<string, Digest>;
  summary: { loading: boolean; error: string | null };
  onRetry: () => void;
}

function Detail(props: DetailProps) {
  const { group, digests, summary } = props;
  const finding = group.lead;
  const [note, setNote] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const digest = digests[finding.id ?? ""];
  const title = titleOf(finding, digests);
  const link = /^https?:\/\//i.test(finding.link ?? "") ? finding.link : undefined;
  const inBasket = props.basketIds.has(finding.id);

  const asUsecase = async () => {
    setNote(null);
    try {
      await apiFetch("/api/usecases/url", { method: "POST", body: { url: link, name: title } });
      setNote({ tone: "ok", text: "Liegt jetzt auf der Merkliste der Usecases." });
    } catch (err) {
      setNote({ tone: "bad", text: err instanceof ApiError ? err.message : "Usecase ließ sich nicht anlegen." });
    }
  };
  const asTask = () => openDialog("openNewTaskModal", { args: [title, [digest?.summary, finding.link].filter(Boolean).join("\n\n")] });

  return (
    <Pane className="flex min-h-0 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <div>
          <h2 className="text-lg font-semibold leading-snug">{title}</h2>
          <p className="mt-1 text-xs text-[var(--ds-text-muted)]">
            {[finding.target_name, longWhen(detectedMillis(finding.detected_at))].filter(Boolean).join(" · ")}
            {link ? (
              <>
                {" · "}
                <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">
                  Original öffnen <ExternalLink className="h-3 w-3" />
                </a>
              </>
            ) : null}
          </p>
          {digest?.title_de && digest.title_de !== finding.title ? <p className="mt-1 text-xs text-[var(--ds-text-muted)]">Original: {finding.title}</p> : null}
        </div>
        <div className="space-y-1.5">
          <h3 className="text-sm font-semibold">Kurz auf Deutsch</h3>
          {digest?.summary ? (
            <p className="text-sm leading-relaxed">{digest.summary}</p>
          ) : summary.loading ? (
            <Skeleton className="h-16 w-full" />
          ) : (
            <p className="text-sm text-[var(--ds-text-muted)]">
              {summary.error} <TextLink onClick={props.onRetry}>Noch einmal versuchen</TextLink>
            </p>
          )}
        </div>
        {group.all.length > 1 ? (
          <div className="space-y-1">
            <h3 className="text-sm font-semibold">Auch gemeldet</h3>
            {group.all.slice(1).map((other) => (
              <a key={other.id} href={other.link} target="_blank" rel="noreferrer" className="block text-xs text-[var(--ds-text-muted)] hover:underline">
                {other.target_name}: {titleOf(other, digests)}
              </a>
            ))}
          </div>
        ) : null}
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Was soll daraus werden?</h3>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => void props.onDispatch("linkedin_post", [finding])}>
              <Share2 className="h-4 w-4" /> LinkedIn-Post
            </Button>
            <Button variant="secondary" onClick={() => void props.onDispatch("robert_dossier", [finding])}>
              <BarChart3 className="h-4 w-4" /> Analyse
            </Button>
            <Button variant="secondary" onClick={asTask}>
              <ListPlus className="h-4 w-4" /> Aufgabe
            </Button>
            <Button variant="secondary" disabled={!link} onClick={() => void asUsecase()}>
              <Lightbulb className="h-4 w-4" /> Usecase
            </Button>
            <Button variant="secondary" aria-pressed={inBasket} onClick={() => props.onToggleBasket(finding)}>
              <ShoppingBasket className="h-4 w-4" /> {inBasket ? "Aus dem Korb" : "In den Korb"}
            </Button>
            <Button variant="secondary" onClick={() => props.onDismiss(group.all.map((f) => f.id ?? "").filter(Boolean))}>
              <EyeOff className="h-4 w-4" /> Kein Interesse
            </Button>
          </div>
        </div>
        {note ? <Hint tone={note.tone}>{note.text}</Hint> : null}
        {props.dispatched ? (
          <Hint tone={props.dispatched.ok ? "ok" : "bad"}>
            {props.dispatched.ok ? `Aufgabe angelegt: ${props.dispatched.title ?? ""}` : (props.dispatched.error ?? "Übergabe fehlgeschlagen.")} <TextLink onClick={props.onClearDispatched}>OK</TextLink>
          </Hint>
        ) : null}
      </div>
    </Pane>
  );
}
