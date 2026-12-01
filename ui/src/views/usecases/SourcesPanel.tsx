import { useCallback, useEffect, useState } from "react";
import { ExternalLink, Plus, Trash2, X } from "lucide-react";
import { Badge, Button, Input, Select, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  ApiError,
  apiFetch,
  type UsecaseSource,
  type UsecaseSourceResponse,
  type UsecaseSourcesResponse,
  type UsecaseUrlResponse,
} from "@/lib/api";
import {
  SOURCE_KINDS,
  USECASE_API,
  formatDateTime,
  safeExternalUrl,
  type TFn,
} from "@/views/usecases/shared";

/** Rating choices for the source default rating (0 = auto). */
const DEFAULT_RATING_CHOICES: ReadonlyArray<number> = [0, 1, 2, 3, 4, 5];

export interface SourcesPanelProps {
  t: TFn;
  lang: string;
  onClose: () => void;
  /** Called after any mutation so the catalog can reload entries. */
  onChanged: () => void;
  /** Called after a successful single-URL import. */
  onNotify: (message: string, tone: "success" | "danger") => void;
}

function errorText(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return `${fallback} HTTP ${err.status}: ${err.message}`;
  return fallback;
}

export function SourcesPanel({ t, lang, onClose, onChanged, onNotify }: SourcesPanelProps) {
  const [sources, setSources] = useState<UsecaseSource[]>([]);
  const [lastScout, setLastScout] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [newName, setNewName] = useState<string>("");
  const [newUrl, setNewUrl] = useState<string>("");
  const [newKind, setNewKind] = useState<string>("manual");
  const [adding, setAdding] = useState<boolean>(false);

  const [usecaseUrl, setUsecaseUrl] = useState<string>("");
  const [importing, setImporting] = useState<boolean>(false);

  const loadSources = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setPanelError(null);
    try {
      const data = await apiFetch<UsecaseSourcesResponse>(`${USECASE_API}/sources`, { signal });
      setSources(data?.sources ?? []);
      setLastScout(data?.last_scout ?? null);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setPanelError(errorText(err, "Quellen konnten nicht geladen werden."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadSources(controller.signal);
    return () => controller.abort();
  }, [loadSources]);

  const patchSource = useCallback(
    async (source: UsecaseSource, patch: { enabled?: boolean; default_rating?: number }) => {
      setBusyId(source.id);
      setPanelError(null);
      try {
        const res = await apiFetch<UsecaseSourceResponse>(
          `${USECASE_API}/sources/${encodeURIComponent(source.id)}`,
          { method: "PATCH", body: patch },
        );
        if (res?.source) {
          setSources((prev) => prev.map((s) => (s.id === res.source?.id ? (res.source as UsecaseSource) : s)));
        } else {
          await loadSources();
        }
        onChanged();
      } catch (err) {
        setPanelError(errorText(err, `Quelle "${source.name}" nicht aktualisiert.`));
      } finally {
        setBusyId(null);
      }
    },
    [loadSources, onChanged],
  );

  const deleteSource = useCallback(
    async (source: UsecaseSource) => {
      setBusyId(source.id);
      setPanelError(null);
      try {
        await apiFetch<UsecaseSourceResponse>(`${USECASE_API}/sources/${encodeURIComponent(source.id)}`, {
          method: "DELETE",
        });
        setSources((prev) => prev.filter((s) => s.id !== source.id));
        onChanged();
      } catch (err) {
        setPanelError(errorText(err, `Quelle "${source.name}" nicht entfernt.`));
      } finally {
        setBusyId(null);
      }
    },
    [onChanged],
  );

  const addSource = useCallback(async () => {
    const name = newName.trim();
    const url = newUrl.trim();
    if (!name || !url || adding) return;
    setAdding(true);
    setPanelError(null);
    try {
      await apiFetch<UsecaseSourceResponse>(`${USECASE_API}/sources`, {
        method: "POST",
        body: { name, url, kind: newKind || "manual" },
      });
      setNewName("");
      setNewUrl("");
      setNewKind("manual");
      await loadSources();
      onChanged();
    } catch (err) {
      setPanelError(errorText(err, "Quelle konnte nicht registriert werden."));
    } finally {
      setAdding(false);
    }
  }, [newName, newUrl, newKind, adding, loadSources, onChanged]);

  const submitUsecaseUrl = useCallback(async () => {
    const url = usecaseUrl.trim();
    if (!url || importing) return;
    setImporting(true);
    setPanelError(null);
    try {
      await apiFetch<UsecaseUrlResponse>(`${USECASE_API}/url`, { method: "POST", body: { url } });
      setUsecaseUrl("");
      await loadSources();
      onChanged();
      onNotify(t("view.usecase_catalog.url_added", "URL als Usecase aufgenommen und in 11 Sprachen übersetzt."), "success");
    } catch (err) {
      setPanelError(errorText(err, "URL konnte nicht aufgenommen werden."));
    } finally {
      setImporting(false);
    }
  }, [usecaseUrl, importing, loadSources, onChanged, onNotify, t]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[var(--text-primary)]/40"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-card)] shadow-[var(--shadow-lg)] flex flex-col">
        <div className="shrink-0 px-4 py-3 border-b border-[var(--border-subtle)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold tracking-tight text-[var(--text-primary)]">
              {t("view.usecase_catalog.sources_title", "20261129 · Registrierte Quellen")}
            </h3>
            <p className="text-[10.5px] text-[var(--text-muted)] mt-0.5">
              {lastScout
                ? `${t("view.usecase_catalog.action_scout", "Scout jetzt")}: ${formatDateTime(lastScout, lang)}`
                : t("view.usecase_catalog.sources_empty", "Keine Quellen registriert.")}
              {` · ${sources.length}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Schließen"
            className="shrink-0 text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 archon-scroll overflow-y-auto px-4 py-3 space-y-3">
          {loading && sources.length === 0 && (
            <div className="space-y-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          )}

          {!loading && sources.length === 0 && (
            <p className="text-[11px] text-[var(--text-muted)]">
              {t("view.usecase_catalog.sources_empty", "Keine Quellen registriert.")}
            </p>
          )}

          <div className="space-y-2">
            {sources.map((source) => {
              const href = safeExternalUrl(source.url);
              const isBusy = busyId === source.id;
              return (
                <div
                  key={source.id}
                  className={cn(
                    "rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-2 space-y-1.5 select-text",
                    isBusy && "opacity-60 pointer-events-none",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11.5px] font-semibold text-[var(--text-primary)] truncate">
                          {source.name}
                        </span>
                        <Badge tone={source.enabled ? "success" : "neutral"} className="text-[9px]">
                          {source.enabled
                            ? t("view.usecase_catalog.source_on", "an")
                            : t("view.usecase_catalog.source_off", "aus")}
                        </Badge>
                        <Badge tone="neutral" className="text-[9px]">
                          {source.kind || "manual"}
                        </Badge>
                      </div>
                      <div className="text-[10px] font-mono text-[var(--text-muted)] truncate mt-0.5">
                        {t("view.usecase_catalog.source_hits", "{count} Treffer", {
                          count: source.entry_count ?? 0,
                        })}
                        {source.last_scanned ? ` · ${formatDateTime(source.last_scanned, lang)}` : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Select
                        value={String(source.default_rating ?? 0)}
                        onChange={(event) =>
                          void patchSource(source, { default_rating: Number(event.target.value) })
                        }
                        title={t(
                          "view.usecase_catalog.source_rating_title",
                          "Vorab-Rating für neue Einträge",
                        )}
                        className="h-7 text-[10px] px-1.5"
                      >
                        {DEFAULT_RATING_CHOICES.map((value) => (
                          <option key={value} value={value}>
                            {value === 0 ? "auto" : "★".repeat(value)}
                          </option>
                        ))}
                      </Select>
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => void patchSource(source, { enabled: !source.enabled })}
                        title={t("view.usecase_catalog.source_on", "an")}
                      >
                        {source.enabled
                          ? t("view.usecase_catalog.source_off", "aus")
                          : t("view.usecase_catalog.source_on", "an")}
                      </Button>
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => void deleteSource(source)}
                        aria-label="Quelle entfernen"
                        className="px-1.5 text-[var(--text-muted)] hover:text-[var(--status-danger)]"
                      >
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                  </div>

                  {source.note && (
                    <p className="text-[10px] leading-relaxed text-[var(--text-muted)]">{source.note}</p>
                  )}

                  {href && (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[10px] font-mono text-[var(--status-info)] hover:underline break-all"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      {href}
                    </a>
                  )}
                </div>
              );
            })}
          </div>

          <div className="border-t border-[var(--border-subtle)] pt-3 space-y-2">
            <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
              {t(
                "view.usecase_catalog.sources_hint",
                "Neue Quelle registrieren. Manual-Quellen (Skool) werden nicht automatisch gescannt.",
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              <Input
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                placeholder={t("view.usecase_catalog.ph_source_name", "Name")}
                className="flex-1 min-w-[140px]"
              />
              <Select value={newKind} onChange={(event) => setNewKind(event.target.value)} className="w-32">
                {SOURCE_KINDS.map((kind) => (
                  <option key={kind.value} value={kind.value}>
                    {kind.fallback}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-wrap gap-2">
              <Input
                type="url"
                value={newUrl}
                onChange={(event) => setNewUrl(event.target.value)}
                placeholder={t("view.usecase_catalog.ph_url", "https://…")}
                className="flex-1 min-w-[180px]"
              />
              <Button
                size="sm"
                variant="primary"
                disabled={adding || !newName.trim() || !newUrl.trim()}
                onClick={() => void addSource()}
              >
                <Plus className="w-3.5 h-3.5" />
                {t("view.usecase_catalog.action_register", "Registrieren")}
              </Button>
            </div>
          </div>

          <div className="border-t border-[var(--border-subtle)] pt-3 space-y-2">
            <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
              {t(
                "view.usecase_catalog.url_hint",
                "Einzelne URL als Usecase aufnehmen (11 Sprachen, gedrosselt).",
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              <Input
                type="url"
                value={usecaseUrl}
                onChange={(event) => setUsecaseUrl(event.target.value)}
                placeholder={t("view.usecase_catalog.ph_url", "https://…")}
                className="flex-1 min-w-[180px]"
              />
              <Button
                size="sm"
                variant="secondary"
                disabled={importing || !usecaseUrl.trim()}
                onClick={() => void submitUsecaseUrl()}
              >
                {t("view.usecase_catalog.action_add_usecase", "Als Usecase")}
              </Button>
            </div>
          </div>

          {panelError && (
            <div
              role="alert"
              className="text-[11px] leading-relaxed px-2 py-1.5 rounded-[var(--radius-sm)] bg-[var(--status-danger-bg)] text-[var(--status-danger)] border border-[var(--status-danger-border)]"
            >
              {panelError}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
