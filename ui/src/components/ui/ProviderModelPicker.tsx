import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Cpu, Search, Sparkles } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";

export interface CatalogModelEntry {
  id: string;
  name: string;
  provider: string;
  context_length: number;
  reasoning: boolean;
  free: boolean;
  input_per_1m: number | null;
  output_per_1m: number | null;
}

export interface ModelCatalogResponse {
  status: string;
  provider: string;
  configured: boolean;
  /** Nur true, wenn der Provider auf dem eigenen Rechner läuft (Anzeige, kein Routing). */
  local_dsgvo: boolean;
  provenance?: { source?: string };
  models: CatalogModelEntry[];
}

export interface ProviderDef {
  id: string;
  label: string;
}

export const ALL_PROVIDERS: ReadonlyArray<ProviderDef> = [
  { id: "omniroute", label: "OmniRoute (Vermittler, Cloud-Modelle)" },
  { id: "ollama", label: "Ollama (lokaler Server)" },
  { id: "openrouter", label: "OpenRouter" },
  { id: "google", label: "Google Gemini" },
  { id: "anthropic", label: "Anthropic Claude" },
  { id: "openai", label: "OpenAI" },
  { id: "deepseek", label: "DeepSeek" },
  { id: "groq", label: "Groq" },
  { id: "opencode", label: "OpenCode Zen" },
  { id: "nous", label: "Nous Portal" },
];

type FilterChip = "all" | "free" | "reasoning" | "long";

export interface ProviderModelPickerProps {
  provider: string;
  model: string;
  onChange: (next: { provider: string; model: string }) => void;
  showProvider?: boolean;
  disabled?: boolean;
  compact?: boolean;
  /** Status und Preis neben den Beschriftungen; aus, wenn die Ansicht eine eigene Infozeile hat. */
  showMeta?: boolean;
  providerId?: string;
  modelId?: string;
  placement?: "bottom" | "top";
  className?: string;
}

const catalogCache = new Map<string, ModelCatalogResponse>();
const catalogRequests = new Map<string, Promise<ModelCatalogResponse | null>>();

export function normalizeProvider(provider: string): string {
  return (provider || "omniroute").toLowerCase().trim();
}

/** Lädt den Modellkatalog eines Providers; gleichzeitige Aufrufer teilen sich eine Anfrage. */
function fetchCatalog(provider: string): Promise<ModelCatalogResponse | null> {
  const running = catalogRequests.get(provider);
  if (running) return running;
  const request = apiFetch<ModelCatalogResponse>(
    `/api/v1/models/catalog?provider=${encodeURIComponent(provider)}`,
    { timeoutMs: 8000 },
  )
    .then((res) => {
      if (!res || !Array.isArray(res.models)) return null;
      catalogCache.set(provider, res);
      return res;
    })
    .catch(() => null)
    .finally(() => catalogRequests.delete(provider));
  catalogRequests.set(provider, request);
  return request;
}

/** Modellkatalog zum Provider — dieselbe Quelle für Picker und Infozeilen. */
export function useModelCatalog(provider: string): { catalog: ModelCatalogResponse | null; loading: boolean } {
  const key = normalizeProvider(provider);
  const [catalog, setCatalog] = useState<ModelCatalogResponse | null>(() => catalogCache.get(key) ?? null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let alive = true;
    const cached = catalogCache.get(key) ?? null;
    setCatalog(cached);
    setLoading(!cached);
    void fetchCatalog(key).then((res) => {
      if (!alive) return;
      if (res) setCatalog(res);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [key]);

  return { catalog, loading };
}

/**
 * Läuft das Modell nachweislich auf dem eigenen Rechner? Ollama reicht Modelle
 * mit der Endung „cloud“ an seinen Cloud-Dienst weiter, die zählen nicht.
 */
export function runsLocally(provider: string, model: string): boolean {
  return normalizeProvider(provider) === "ollama" && !/[:-]cloud$/i.test(model.trim());
}

export function formatContext(ctx: number): string {
  if (!ctx || ctx <= 0) return "";
  if (ctx >= 1_000_000) return `${(ctx / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (ctx >= 1_000) return `${Math.round(ctx / 1_000)}k`;
  return String(ctx);
}

function formatPrice(m: CatalogModelEntry): string {
  if (m.free || (m.input_per_1m === 0 && m.output_per_1m === 0)) return "Free";
  if (typeof m.input_per_1m === "number" && typeof m.output_per_1m === "number") {
    return `$${m.input_per_1m.toFixed(2)} / $${m.output_per_1m.toFixed(2)}`;
  }
  return "—";
}

/** Kurzer Hinweis neben „Provider“: lokal, Vermittler oder Key-Status. */
function ProviderHint({ provider, model, configured }: { provider: string; model: string; configured: boolean }) {
  let label = configured ? "Key OK" : "Kein Key";
  let tone = configured
    ? "bg-[var(--ds-bg-subtle)] text-[var(--ds-text-secondary)] dark:text-[var(--ds-text-secondary)]"
    : "bg-[var(--ds-bg-subtle)] text-[var(--ds-warning)] dark:text-[var(--ds-warning)]";
  if (provider === "omniroute" || provider === "ollama") {
    const local = runsLocally(provider, model);
    label = local ? "Lokal" : provider === "omniroute" ? "Vermittler" : "Cloud-Modell";
    tone = local
      ? "bg-[var(--ds-bg-subtle)] text-[var(--ds-success)] dark:text-[var(--ds-success)]"
      : "bg-[var(--ds-bg-subtle)] text-[var(--ds-text-muted)]";
  }
  return (
    <span className={cn("inline-flex items-center rounded-full px-1.5 py-0.2 font-mono text-xs font-semibold", tone)}>
      {label}
    </span>
  );
}

/**
 * Hermes-Desktop-inspirierter Provider- & Modell-Picker mit Live-Katalog pro Provider,
 * Suche, Capability-Filtern (Free, Reasoning, 128k+) und Preisanzeige.
 */
export function ProviderModelPicker({
  provider,
  model,
  onChange,
  showProvider = true,
  disabled = false,
  compact = false,
  showMeta = true,
  providerId,
  modelId,
  placement = "bottom",
  className,
}: ProviderModelPickerProps) {
  const normProvider = normalizeProvider(provider);
  const { catalog, loading } = useModelCatalog(normProvider);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [chip, setChip] = useState<FilterChip>("all");
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (ev: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("keydown", onKey);
    window.setTimeout(() => searchRef.current?.focus(), 20);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const models = catalog?.models ?? [];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return models.filter((m) => {
      if (chip === "free" && !m.free) return false;
      if (chip === "reasoning" && !m.reasoning) return false;
      if (chip === "long" && m.context_length < 128_000) return false;
      if (!q) return true;
      return m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q);
    });
  }, [models, query, chip]);

  const selectedMeta = useMemo(
    () => models.find((m) => m.id === model) ?? null,
    [models, model],
  );

  const handleProviderChange = (nextProv: string) => {
    const cached = catalogCache.get(nextProv);
    const firstModel = cached?.models[0]?.id ?? "";
    // Wenn das aktuelle Modell nicht im neuen Provider existiert, sauber auf erstes Modell wechseln (oder leer lassen bis geladen)
    const keepCurrent = Boolean(cached?.models.some((m) => m.id === model));
    onChange({
      provider: nextProv,
      model: keepCurrent ? model : firstModel || model,
    });
    setQuery("");
  };

  const labelClass = cn(
    "uppercase",
    showMeta
      ? "font-mono text-xs font-bold tracking-wider text-[var(--ds-text-muted)]"
      : "text-xs font-semibold tracking-wide text-[var(--text-muted)] light:text-[var(--ds-label)]",
  );
  const customQuery = query.trim();
  const hasExact = customQuery && models.some((m) => m.id.toLowerCase() === customQuery.toLowerCase());

  return (
    <div
      ref={wrapRef}
      className={cn(
        "relative grid gap-2",
        showProvider ? (compact ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 sm:grid-cols-2") : "grid-cols-1",
        className,
      )}
    >
      {showProvider && (
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-1.5">
            <label
              htmlFor={providerId}
              className={labelClass}
            >
              Provider
            </label>
            {showMeta && catalog && <ProviderHint provider={normProvider} model={model} configured={catalog.configured} />}
          </div>
          <select
            id={providerId}
            value={normProvider}
            disabled={disabled}
            onChange={(e) => handleProviderChange(e.target.value)}
            className={cn(
              "os-input w-full border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 text-xs text-[var(--ds-text-primary)] outline-none focus:border-[var(--ds-accent)] focus-visible:ring-2 focus-visible:ring-[var(--ds-ring)] rounded-[10px] shadow-[var(--ds-shadow-inset)]",
              compact ? "h-8" : "h-9",
            )}
          >
            {ALL_PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
            {normProvider && !ALL_PROVIDERS.some((p) => p.id === normProvider) && (
              <option value={normProvider}>{normProvider}</option>
            )}
          </select>
        </div>
      )}

      <div className="relative flex flex-col gap-1">
        <div className="flex items-center justify-between gap-1.5">
          <label
            htmlFor={modelId}
            className={labelClass}
          >
            Modell
          </label>
          {showMeta && selectedMeta && (
            <span className="font-mono text-xs text-[var(--ds-text-muted)]">
              {formatPrice(selectedMeta)}
              {selectedMeta.context_length > 0 && ` · ${formatContext(selectedMeta.context_length)}`}
            </span>
          )}
        </div>
        <button
          id={modelId}
          type="button"
          disabled={disabled}
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className={cn(
            "os-input flex w-full items-center justify-between gap-2 border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 text-left text-xs text-[var(--ds-text-primary)] transition hover:border-[var(--ds-border-strong)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ds-ring)] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer rounded-[10px] shadow-[var(--ds-shadow-inset)]",
            compact ? "h-8" : "h-9",
          )}
        >
          <span className="flex min-w-0 items-center gap-1.5 truncate">
            <Cpu className="h-3.5 w-3.5 shrink-0 text-[var(--ds-text-muted)]" />
            <span className="truncate font-mono text-xs">
              {model || (loading ? "Lade Modelle…" : "Modell wählen…")}
            </span>
          </span>
          <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 text-[var(--ds-text-muted)] transition-transform", open && "rotate-180")} />
        </button>

        {open && (
          <div
            className={cn(
              "absolute left-0 right-0 z-50 flex max-h-80 w-full min-w-[290px] flex-col overflow-hidden rounded-[var(--ds-radius-lg)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] shadow-[var(--ds-shadow-lg)]",
              placement === "top" ? "bottom-full mb-1" : "top-full mt-1",
            )}
          >
            <div className="flex items-center gap-1.5 border-b border-[var(--ds-border)] px-2.5 py-2">
              <Search className="h-3.5 w-3.5 shrink-0 text-[var(--ds-text-muted)]" />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`${normProvider}-Modelle suchen oder ID eingeben…`}
                className="w-full bg-transparent text-xs text-[var(--ds-text-primary)] placeholder:text-[var(--ds-text-muted)] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 border-b border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2 py-1.5">
              {(
                [
                  ["all", `Alle (${models.length})`],
                  ["free", "Kostenlos"],
                  ["reasoning", "Reasoning"],
                  ["long", "128k+"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setChip(id)}
                  className={cn(
                    "cursor-pointer rounded-full px-2 py-0.5 font-mono text-xs font-semibold transition",
                    chip === id
                      ? "bg-[var(--ds-accent)] text-white"
                      : "bg-[var(--ds-bg-surface)] text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-1">
              {filtered.slice(0, 120).map((entry) => {
                const active = entry.id === model;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => {
                      onChange({ provider: normProvider, model: entry.id });
                      setOpen(false);
                    }}
                    className={cn(
                      "flex w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--ds-radius-md)] px-2 py-1.5 text-left transition",
                      active
                        ? "bg-[var(--ds-accent)]/12 text-[var(--ds-text-primary)]"
                        : "hover:bg-[var(--ds-bg-subtle)]",
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {active && <Check className="h-3 w-3 shrink-0 text-[var(--ds-accent)]" />}
                        <span className="truncate font-mono text-xs font-semibold text-[var(--ds-text-primary)]">
                          {entry.id}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1">
                        {entry.free && (
                          <span className="rounded bg-[var(--ds-bg-subtle)] px-1 py-0.2 font-mono text-xs font-bold text-[var(--ds-success)] dark:text-[var(--ds-success)]">
                            FREE
                          </span>
                        )}
                        {entry.reasoning && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-[var(--ds-bg-subtle)] px-1 py-0.2 font-mono text-xs font-bold text-[var(--ds-text-secondary)] dark:text-[var(--ds-text-secondary)]">
                            <Sparkles className="h-2.5 w-2.5" /> REASONING
                          </span>
                        )}
                        {entry.context_length > 0 && (
                          <span className="rounded bg-[var(--ds-bg-subtle)] px-1 py-0.2 font-mono text-xs text-[var(--ds-text-muted)]">
                            {formatContext(entry.context_length)}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-xs text-[var(--ds-text-muted)]">
                      {formatPrice(entry)}
                    </span>
                  </button>
                );
              })}

              {customQuery && !hasExact && (
                <button
                  type="button"
                  onClick={() => {
                    onChange({ provider: normProvider, model: customQuery });
                    setOpen(false);
                  }}
                  className="mt-1 flex w-full cursor-pointer items-center justify-between rounded-[var(--ds-radius-md)] border border-dashed border-[var(--ds-border)] px-2 py-1.5 text-left text-xs text-[var(--ds-accent)] hover:bg-[var(--ds-bg-subtle)]"
                >
                  <span className="font-mono">Übernehmen: &quot;{customQuery}&quot;</span>
                  <span className="font-mono text-xs">Benutzerdefiniert</span>
                </button>
              )}

              {filtered.length === 0 && !customQuery && (
                <p className="px-2 py-3 text-center text-xs text-[var(--ds-text-muted)]">
                  {loading ? "Lade Modellkatalog…" : "Keine passenden Modelle gefunden."}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
