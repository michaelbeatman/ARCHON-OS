import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Copy, Cpu, EyeOff, Gift, Plug, RefreshCw, Search, ShieldAlert, SlidersHorizontal } from "lucide-react";
import { apiFetch, ApiError, type FreeTierConfig, type FreeTierModel, type FreeTierSnapshot } from "@/lib/api";
import { Button, ConfirmDialog, EmptyState, Input, Skeleton, Switch, Tabs } from "@/components/ui";
import { Chip, Dot, Fold, Hint, IconTile, ListRow, Pane, PillFilter, TextLink } from "@/components/ui/Flat";
import { TaskSelect } from "@/views/operations/NewTaskParts";
import { FREE_TIER_INTERVALS, SOURCE_DEFS, copyText, formatClock, type TierFilter } from "@/views/watchdog/shared";
import { by, useSorted, type SortOption } from "@/views/watchdog/sorting";

const MODEL_SORTS: ReadonlyArray<SortOption<FreeTierModel>> = [
  { id: "recommended", label: "Empfohlen" },
  { id: "date", label: "Neueste zuerst", compare: by((m) => m.days_since_release) },
  { id: "found", label: "Zuletzt entdeckt", compare: by((m) => m.first_seen_at, "ab") },
  { id: "expires", label: "Läuft bald ab", compare: by((m) => m.expires_at) },
  { id: "context", label: "Größter Kontext", compare: by((m) => m.context_length || null, "ab") },
  { id: "provider", label: "Anbieter A–Z", compare: by((m) => m.provider_label ?? m.provider) },
  { id: "name", label: "Name A–Z", compare: by((m) => m.name ?? m.model_id) },
];

const TIERS: ReadonlyArray<{ id: TierFilter; label: string; chip: string }> = [
  { id: "all", label: "Alle", chip: "" },
  { id: "fresh_drop", label: "Frisch", chip: "frisch" },
  { id: "curated_promo", label: "Aktionen", chip: "Aktion" },
  { id: "codename_test", label: "Codename", chip: "Codename" },
  { id: "gateway_exclusive", label: "Nur dort", chip: "nur dort" },
  { id: "shared_pool", label: "Geteilt", chip: "geteilt" },
];

/** „5 Mio.“ oder „200.000“; leer, wenn unbekannt. */
function contextText(length: number | undefined): string {
  const value = Number(length ?? 0);
  if (!value) return "";
  if (value >= 1_000_000) return `${(value / 1_000_000).toLocaleString("de-DE", { maximumFractionDigits: 1 })} Mio.`;
  return value.toLocaleString("de-DE");
}

const days = (n: number) => (n === 1 ? "1 Tag" : `${n} Tagen`);

function since(model: FreeTierModel): string {
  const age = model.days_since_release;
  if (age === null || age === undefined) return "";
  return age === 0 ? "seit heute" : `seit ${days(age)}`;
}

const germanDate = (value: string | null | undefined) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : (value ?? "");
};

export interface FreeTierTabProps {
  freeTier: FreeTierSnapshot | null;
  loading: boolean;
  error: string | null;
  scanning: boolean;
  onPatchConfig: (patch: Partial<FreeTierConfig>) => Promise<void>;
  onDismissModel: (key: string) => Promise<void>;
  onRestoreDismissed: () => Promise<void>;
  onRunScan: () => Promise<void>;
  onReload: () => Promise<void>;
}

export function FreeTierTab(props: FreeTierTabProps) {
  const { freeTier } = props;
  const [tier, setTier] = useState<TierFilter>("all");
  const [search, setSearch] = useState("");
  const [hideShared, setHideShared] = useState(true);
  const [only200k, setOnly200k] = useState(false);
  const [onlyTools, setOnlyTools] = useState(false);
  const [view, setView] = useState("active");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const counts = freeTier?.counts ?? {};
  const expired = freeTier?.removed_recently ?? [];
  const needle = search.trim().toLowerCase();

  const matching = (freeTier?.models ?? []).filter((m) => {
    if (tier !== "all" && m.tier !== tier) return false;
    if (tier === "all" && hideShared && m.tier === "shared_pool") return false;
    if (only200k && Number(m.context_length ?? 0) < 200_000) return false;
    if (onlyTools && !m.tools_supported) return false;
    return !needle || `${m.name} ${m.model_id} ${m.provider_label} ${m.description} ${m.opencode_ref}`.toLowerCase().includes(needle);
  });
  const { sorted: models, control } = useSorted("freetier", matching, MODEL_SORTS);
  const selected = models.find((m) => m.key === selectedKey) ?? models[0] ?? null;
  const activeFilters = Number(!hideShared) + Number(only200k) + Number(onlyTools);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 px-5 pt-1 pb-3">
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <div className="w-full max-w-xs">
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Modell oder Anbieter suchen" aria-label="Modell oder Anbieter suchen" leadingIcon={<Search className="h-4 w-4" />} />
        </div>
        <PillFilter items={TIERS.map((t) => ({ id: t.id, label: t.label, count: t.id === "all" ? undefined : (counts[t.id as keyof typeof counts] ?? 0) }))} value={tier} onChange={setTier} />
        <div className="ml-auto flex items-center gap-3">
          <FilterMenu label={`Filter und Anbieter${activeFilters ? ` ${activeFilters}` : ""}`}>
            <Settings {...props} />
            <div className="space-y-2 border-t border-[var(--ds-border)] pt-3">
              <p className="text-xs font-semibold text-[var(--ds-text-muted)]">Filter</p>
              <Switch checked={hideShared} onCheckedChange={setHideShared} label="Geteilte Kontingente ausblenden" aria-label="Geteilte Kontingente ausblenden" />
              <Switch checked={only200k} onCheckedChange={setOnly200k} label="Nur ab 200.000 Kontext" aria-label="Nur ab 200.000 Kontext" />
              <Switch checked={onlyTools} onCheckedChange={setOnlyTools} label="Nur mit Werkzeug-Aufrufen" aria-label="Nur mit Werkzeug-Aufrufen" />
            </div>
          </FilterMenu>
          <Button variant="primary" disabled={props.scanning} onClick={() => void props.onRunScan()}>
            <RefreshCw className={props.scanning ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
            {props.scanning ? "Wird geprüft" : "Jetzt prüfen"}
          </Button>
        </div>
      </div>

      {props.error ? (
        <Hint tone="bad">
          {props.error} <TextLink onClick={() => void props.onReload()}>Erneut laden</TextLink>
        </Hint>
      ) : null}

      <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
        <div className="min-h-0 space-y-2 lg:overflow-y-auto">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-sm font-semibold text-[var(--ds-text-muted)]">{view === "active" ? `${models.length} passende Angebote` : `${expired.length} ausgelaufene Angebote`}</h2>
            <span className="ml-auto flex items-center gap-3">
              {view === "active" ? control : null}
              <Tabs variant="segmented" items={[{ id: "active", label: "Aktiv" }, { id: "expired", label: `Ausgelaufen ${expired.length}` }]} value={view} onChange={setView} aria-label="Angebote" />
            </span>
          </div>
          {props.loading && !freeTier ? <Skeleton className="h-16 w-full" /> : null}
          {view === "expired" ? (
            expired.length ? (
              expired.map((item) => (
                <ListRow key={item.key ?? item.model_id} disabled lead={<IconTile><Gift /></IconTile>} title={item.name ?? item.model_id} sub={item.provider_label ?? item.provider} trail={<Chip tone="warn">beendet</Chip>} />
              ))
            ) : (
              <EmptyState title="Noch keine ausgelaufenen Angebote" />
            )
          ) : (
            <>
              {models.map((model) => (
                <ModelRow key={model.key} model={model} selected={model === selected} onSelect={() => setSelectedKey(model.key)} />
              ))}
              {!props.loading && models.length === 0 ? (
                freeTier?.never_scanned ? (
                  <EmptyState title="Noch nie geprüft" description="„Jetzt prüfen“ fragt die eingeschalteten Anbieter ab." />
                ) : (
                  <EmptyState title="Kein Angebot passt zu diesen Filtern" description="Unter „Filter und Anbieter“ lassen sie sich lockern." />
                )
              ) : null}
            </>
          )}
        </div>
        {selected ? (
          <ModelDetail key={selected.key} model={selected} onDismiss={() => void props.onDismissModel(selected.key)} />
        ) : (
          <Pane>
            <p className="p-4 text-sm text-[var(--ds-text-muted)]">Wähle links ein Angebot aus.</p>
          </Pane>
        )}
      </div>
    </div>
  );
}

function ModelRow({ model, selected, onSelect }: { model: FreeTierModel; selected: boolean; onSelect: () => void }) {
  const chip = TIERS.find((t) => t.id === model.tier)?.chip;
  const context = contextText(model.context_length);
  return (
    <ListRow
      bordered
      selected={selected}
      onClick={onSelect}
      lead={<IconTile>{model.tier === "curated_promo" ? <Gift /> : <Cpu />}</IconTile>}
      title={model.name ?? model.model_id}
      sub={[model.provider_label ?? model.provider, since(model)].filter(Boolean).join(", ")}
      trail={
        <span className="flex items-center gap-2">
          {context ? <Chip>{context} Kontext</Chip> : null}
          {model.is_new ? <Chip tone="ok">neu</Chip> : null}
          {model.expires_at ? <Chip tone="warn">bis {germanDate(model.expires_at)}</Chip> : null}
          {chip ? <Chip tone={model.tier === "fresh_drop" ? "ok" : "neutral"}>{chip}</Chip> : null}
        </span>
      }
    />
  );
}

function FilterMenu({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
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
        <SlidersHorizontal className="h-4 w-4" />
        {label}
        <ChevronDown className="h-3.5 w-3.5" />
      </Button>
      {open ? (
        <div className="absolute right-0 z-30 mt-1 max-h-[70vh] w-[320px] space-y-3 overflow-y-auto rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-3 shadow-lg">{children}</div>
      ) : null}
    </div>
  );
}

/** Anbieter, automatische Suche, Meldungen, externe Listen. */
function Settings({ freeTier, onPatchConfig, onRestoreDismissed }: FreeTierTabProps) {
  const config: FreeTierConfig = freeTier?.config ?? {};
  const dismissed = freeTier?.counts?.dismissed ?? 0;
  const auto = config.enabled !== false && config.auto_scan_with_watchdog !== false;
  return (
    <>
      <div className="space-y-2">
        <p className="text-xs font-semibold text-[var(--ds-text-muted)]">Anbieter{freeTier?.last_scan ? `, geprüft um ${formatClock(freeTier.last_scan, "de-DE")} Uhr` : ""}</p>
        {SOURCE_DEFS.map((source) => {
          const status = freeTier?.source_status?.[source.key];
          const enabled = config.sources?.[source.key] !== false;
          return (
            <div key={source.key} className="flex items-center gap-2" title={status?.message ?? ""}>
              <Dot tone={!enabled || !status ? "neutral" : status.ok ? "ok" : "bad"} />
              <span className="min-w-0 flex-1 text-sm">
                {source.label}
                <span className="ml-1.5 text-xs text-[var(--ds-text-muted)]">{!enabled ? "aus" : !status ? "" : status.ok ? `${status.count ?? 0} Angebote` : "Fehler"}</span>
              </span>
              <Switch checked={enabled} onCheckedChange={(next) => void onPatchConfig({ sources: { [source.key]: next } })} aria-label={`${source.label} abfragen`} />
            </div>
          );
        })}
      </div>
      <div className="space-y-2 border-t border-[var(--ds-border)] pt-3">
        <Switch checked={auto} disabled={!freeTier} onCheckedChange={(next) => void onPatchConfig({ enabled: next, auto_scan_with_watchdog: next })} label="Automatisch suchen" aria-label="Automatisch suchen" />
        <TaskSelect id="ft-interval" label="Takt" value={String(config.interval_minutes ?? 60)} options={FREE_TIER_INTERVALS.map((o) => ({ id: String(o.value), label: o.fallback }))} onChange={(v) => void onPatchConfig({ interval_minutes: Number(v) })} />
        <Switch checked={config.notify_on_new !== false} onCheckedChange={(next) => void onPatchConfig({ notify_on_new: next })} label="Alarm bei neuen Angeboten" aria-label="Alarm bei neuen Angeboten" />
        <Switch checked={config.notify_exclude_shared_pool !== false} onCheckedChange={(next) => void onPatchConfig({ notify_exclude_shared_pool: next })} label="Geteilte Kontingente nicht melden" aria-label="Geteilte Kontingente nicht melden" />
        {dismissed > 0 ? <TextLink onClick={() => void onRestoreDismissed()}>Ausgeblendete ({dismissed}) wiederherstellen</TextLink> : null}
      </div>
      {freeTier?.tracker_links?.length ? (
        <div className="space-y-1 border-t border-[var(--ds-border)] pt-3">
          <p className="text-xs font-semibold text-[var(--ds-text-muted)]">Externe Aktionslisten</p>
          {freeTier.tracker_links.map((link) => (
            <a key={link.id ?? link.url} href={link.url} target="_blank" rel="noopener noreferrer" title={link.note ?? ""} className="block truncate text-sm hover:underline">
              {link.name} ↗
            </a>
          ))}
        </div>
      ) : null}
    </>
  );
}

interface RoutingConfig {
  routes?: { task: string; label?: string; provider: string; model: string }[];
  [key: string]: unknown;
}

function ModelDetail({ model, onDismiss }: { model: FreeTierModel; onDismiss: () => void }) {
  const [copied, setCopied] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [note, setNote] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  // Nur OpenRouter kennt Archon als Anbieter; die übrigen Gateways sind reine Adressen.
  const usable = model.provider === "openrouter" && Boolean(model.model_id);

  const copy = async (field: string, text: string) => {
    if (await copyText(text)) setCopied(field);
  };
  const setUp = async () => {
    setConfirm(false);
    setNote(null);
    try {
      const current = await apiFetch<{ config?: RoutingConfig }>("/api/settings/model-routing");
      const config = current?.config ?? {};
      const others = (config.routes ?? []).filter((r) => r.task !== "background");
      const route = { task: "background", label: "Hintergrund / Bulk", provider: "openrouter", model: model.model_id ?? "" };
      await apiFetch("/api/settings/model-routing", { method: "POST", body: { ...config, routes: [...others, route] } });
      setNote({ tone: "ok", text: "Eingerichtet für „Hintergrund / Bulk“, auch für die Kurzfassungen im Radar." });
    } catch (err) {
      setNote({ tone: "bad", text: err instanceof ApiError ? err.message : "Einrichten fehlgeschlagen." });
    }
  };

  const copyIcon = (field: string, value: string, label: string) => (
    <Button variant="secondary" aria-label={label} title={label} onClick={() => void copy(field, value)}>
      {copied === field ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
    </Button>
  );

  const facts: [string, string][] = [
    ["Kontext", model.context_length ? `${contextText(model.context_length)} Tokens` : ""],
    ["Höchste Antwort", model.max_output ? `${contextText(model.max_output)} Tokens` : ""],
    ["Verfügbar seit", germanDate(model.release_date)],
    ["Läuft ab", germanDate(model.expires_at)],
    ["Im Radar seit", model.days_tracked ? days(model.days_tracked) : ""],
    ["Kann", [model.tools_supported && "Werkzeuge", model.reasoning_supported && "Nachdenken", model.vision_supported && "Bilder", model.open_weights && "offene Gewichte"].filter(Boolean).join(", ")],
  ];
  const snippet = JSON.stringify({ provider: model.provider_label, base_url: model.base_url, model: model.model_id, opencode_ref: model.opencode_ref }, null, 2);

  return (
    <Pane className="flex min-h-0 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <div>
          <h2 className="break-words text-lg font-semibold">{model.name ?? model.model_id}</h2>
          <p className="break-all text-xs text-[var(--ds-text-muted)]">{[model.model_id, model.provider_label].filter(Boolean).join(" · ")}</p>
        </div>
        {model.description ? <p className="text-sm leading-relaxed">{model.description}</p> : null}
        <dl className="grid grid-cols-[140px_1fr] gap-y-1.5 text-sm">
          {facts.filter(([, value]) => value).map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-[var(--ds-text-muted)]">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <Hint tone="warn" icon={<ShieldAlert />}>
          Datenschutz: {model.privacy_note || "Bedingungen des Anbieters vor dem ersten Einsatz lesen."}
          {model.rate_limit_hint ? <span className="block">{model.rate_limit_hint}</span> : null}
        </Hint>
        {model.opencode_ref ? (
          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold">Kennung für OpenCode</h3>
            <div className="flex items-start gap-2">
              <code className="min-w-0 flex-1 break-all rounded-[10px] border border-[var(--ds-border)] px-3 py-2 text-[13px]">{model.opencode_ref}</code>
              {copyIcon("ref", model.opencode_ref, "Kennung kopieren")}
            </div>
          </div>
        ) : null}
        {model.base_url ? (
          <Fold label="Weitere Angaben zum Kopieren">
            <div className="flex items-start gap-2">
              <code className="min-w-0 flex-1 break-all text-[13px]">{model.base_url}</code>
              {copyIcon("base", model.base_url, "Basis-Adresse kopieren")}
            </div>
            <div className="mt-2 flex items-start gap-2">
              <pre className="min-w-0 flex-1 overflow-x-auto text-xs">{snippet}</pre>
              {copyIcon("json", snippet, "JSON kopieren")}
            </div>
          </Fold>
        ) : null}
        {model.source_url ? (
          <a href={model.source_url} target="_blank" rel="noopener noreferrer" className="block text-sm hover:underline">
            Angebot öffnen ↗
          </a>
        ) : null}
        {note ? <Hint tone={note.tone}>{note.text}</Hint> : null}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-[var(--ds-border)] px-4 py-3">
        <Button variant="secondary" onClick={onDismiss}>
          <EyeOff className="h-4 w-4" /> Ausblenden
        </Button>
        <span className="ml-auto">
          <Button variant="primary" disabled={!usable} title={usable ? undefined : "Archon kann diesen Anbieter nicht direkt ansprechen."} onClick={() => setConfirm(true)}>
            <Plug className="h-4 w-4" /> In Archon einrichten
          </Button>
        </span>
      </div>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Modell für Hintergrundarbeit verwenden?"
        description={`„${model.name ?? model.model_id}“ ersetzt das bisherige Modell unter „Hintergrund / Bulk“.`}
        confirmLabel="Einrichten"
        onConfirm={setUp}
      />
    </Pane>
  );
}
