/**
 * PluginsView — native Erweiterungen & Modul-Zentrale (Paket 3, Neubau).
 *
 * Quelle: GET /api/v1/plugins (nicht die tote /api/plugins-Route, nicht
 * die Guardian-Plugin-Domain). Mutationen nur über die echten
 * `/api/v1/plugins/{id}/|modules/{id}/`-Endpunkte; Tool-Ausführung wird
 * bewusst NICHT angeboten (HITL-Guard im Backend) — Tools werden nur
 * gelistet. Der frühere zweite Schreiber in DataLists (`view:"plugins"`)
 * ist mit dieser View entfallen.
 */
import { useMemo, useState } from "react";
import { Blocks, HelpCircle, Puzzle, RefreshCw, Search, Settings2 } from "lucide-react";
import { Badge, Button, Card, EmptyState, Input } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { PluginConfigDialog } from "./PluginConfigDialog";
import { usePlugins, type PluginSummary } from "./usePlugins";

export function PluginsView() {
  const { t } = useI18n();
  const ctrl = usePlugins();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("all");
  const [configFor, setConfigFor] = useState<PluginSummary | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of ctrl.plugins) if (p.category) set.add(p.category);
    return ["all", ...Array.from(set).sort()];
  }, [ctrl.plugins]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ctrl.plugins.filter((p) => {
      if (category !== "all" && (p.category ?? "") !== category) return false;
      if (!q) return true;
      const hay = [p.id, p.name, p.description, p.author, p.category, ...(p.permissions ?? []), ...(p.tools ?? []).map((tool) => tool.name ?? "")]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [ctrl.plugins, query, category]);

  const activeCount = ctrl.plugins.filter((p) => p.enabled).length;

  return (
    <div data-archon-datalist="1" className="flex h-full min-h-0 w-full flex-col overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface-card)] px-6 py-3.5 shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--surface-muted)] text-[var(--text-primary)]">
            <Puzzle className="h-5 w-5" aria-hidden />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-medium leading-none tracking-tight text-[var(--text-primary)]">
                {t("view.plugins.title", "Erweiterungen & Modul-Zentrale")}
              </h1>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openContextHelp" } }))}
                title={t("view.plugins.title_help", "Hilfe zu Erweiterungen & Plugins")}
                aria-label="Hilfe zu Erweiterungen & Plugins"
                className="inline-flex h-4 w-4 cursor-pointer items-center justify-center rounded-full text-[var(--text-muted)] transition hover:text-sky-500"
              >
                <HelpCircle className="h-3.5 w-3.5" />
              </button>
              <Badge tone="neutral" className="font-mono text-[10px]">
                {activeCount} aktiv
              </Badge>
            </div>
            <p className="mt-0.5 text-[11px] font-medium text-[var(--text-muted)]">
              {t("view.plugins.subtitle", "Hermes Spezial-Plugins nach Fachgebieten strukturiert und einzeln steuerbar")}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => void ctrl.discover()} disabled={ctrl.busyId === "__discover__" || ctrl.loading}>
            <Blocks className="h-3.5 w-3.5" aria-hidden />
            Discover
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void ctrl.reload()} disabled={ctrl.loading}>
            <RefreshCw className={cn("h-3.5 w-3.5", ctrl.loading && "animate-spin")} aria-hidden />
            Aktualisieren
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-6">
        {ctrl.adminRequired && (
          <div role="alert" className="rounded-[var(--radius-md)] border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] font-mono text-amber-700 dark:text-amber-300">
            Aktionen wie Toggle/Reload/Config/Discover sind Admin-Sache (HTTP 503) — du siehst die Plugins lesend.
          </div>
        )}
        {ctrl.loadError && (
          <div role="alert" className="rounded-[var(--radius-md)] border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] font-mono text-rose-600 dark:text-rose-400">
            Fehler beim Laden der Plugins: {ctrl.loadError}
          </div>
        )}
        {ctrl.notice && (
          <div className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-2 text-[11px]" role="status">
            <span>{ctrl.notice}</span>
            <button type="button" onClick={ctrl.clearNotice} className="cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-primary)]" aria-label="Hinweis schließen">
              ✕
            </button>
          </div>
        )}

        {/* Search + category pills */}
        <div className="space-y-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Plugins, Tools oder Beschreibungen durchsuchen …"
              aria-label="Plugins durchsuchen"
              className="pl-8"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Kategorien">
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                aria-pressed={category === c}
                className={cn(
                  "cursor-pointer rounded-full border px-2.5 py-1 text-[10px] font-bold transition",
                  category === c
                    ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                    : "border-[var(--border-default)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]",
                )}
              >
                {c === "all" ? "Alle" : c}
              </button>
            ))}
          </div>
        </div>

        {/* Plugin cards */}
        {ctrl.loading && ctrl.plugins.length === 0 ? (
          <p className="py-8 text-center font-mono text-[11px] text-[var(--text-muted)]">Lade Plugins …</p>
        ) : !ctrl.loadError && filtered.length === 0 ? (
          <EmptyState
            icon={<Puzzle className="h-6 w-6" />}
            title="Keine Plugins installiert"
            description={ctrl.plugins.length === 0 ? "Es wurden keine Plugins gefunden — Discover lädt die Registry neu." : "Kein Plugin passt zu Suche/Kategorie."}
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((p) => {
              const id = p.id;
              const busy = ctrl.busyId === id;
              return (
                <Card key={id} className="flex flex-col gap-2 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-[var(--text-primary)]">{p.name ?? id}</div>
                      <div className="truncate font-mono text-[10px] text-[var(--text-muted)]">
                        {id} · v{p.version ?? "?"} · {p.category ?? "—"}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void ctrl.togglePlugin(p)}
                      aria-label={`Plugin ${p.name ?? id} ${p.enabled ? "deaktivieren" : "aktivieren"}`}
                      aria-pressed={Boolean(p.enabled)}
                      className={cn(
                        "relative h-4 w-8 shrink-0 rounded-full transition-colors",
                        p.enabled ? "bg-emerald-600" : "bg-slate-300 dark:bg-slate-600",
                        busy ? "cursor-default opacity-50" : "cursor-pointer",
                      )}
                    >
                      <span
                        className={cn(
                          "absolute left-0.5 top-0.5 h-3 w-3 rounded-full bg-white transition-transform",
                          p.enabled ? "translate-x-4" : "translate-x-0",
                        )}
                      />
                    </button>
                  </div>
                  {p.description && <p className="line-clamp-3 text-[11px] leading-snug text-[var(--text-secondary)]">{p.description}</p>}
                  <div className="mt-auto space-y-1 text-[10px] text-[var(--text-muted)]">
                    <div className="truncate">
                      {p.author ?? "—"}
                      {p.permissions?.length ? ` · Rechte: ${p.permissions.join(", ")}` : ""}
                    </div>
                    {p.hooks?.length ? <div className="truncate">Hooks: {p.hooks.join(", ")}</div> : null}
                    <div className="flex items-center gap-2 pt-1">
                      <Badge tone={p.enabled ? "success" : "neutral"}>{p.enabled ? "aktiv" : "inaktiv"}</Badge>
                      <span className="ml-auto flex items-center gap-1.5">
                        {p.has_settings && (
                          <Button size="xs" variant="ghost" onClick={() => setConfigFor(p)} aria-label={`Konfiguration für ${p.name ?? id} öffnen`}>
                            <Settings2 className="h-3 w-3" aria-hidden />
                            Config
                          </Button>
                        )}
                        <Button size="xs" variant="ghost" disabled={busy} onClick={() => void ctrl.reloadPlugin(p)} aria-label={`Plugin ${p.name ?? id} neu laden`}>
                          <RefreshCw className={cn("h-3 w-3", busy && "animate-spin")} aria-hidden />
                          Reload
                        </Button>
                      </span>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}

        {/* Modules */}
        {ctrl.modules.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">Module (Core / Addon / Alpha)</h2>
            <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
              {ctrl.modules.map((mod) => {
                const id = String(mod.id);
                const busy = ctrl.busyId === `mod:${id}`;
                return (
                  <div key={id} className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3 py-2">
                    <div className="min-w-0">
                      <div className="truncate text-[11px] font-semibold text-[var(--text-primary)]">{String(mod.name ?? id)}</div>
                      <div className="truncate font-mono text-[10px] text-[var(--text-muted)]">
                        {id}
                        {mod.category ? ` · ${String(mod.category)}` : ""}
                        {mod.locked ? " · gesperrt" : ""}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy || Boolean(mod.locked)}
                      onClick={() => void ctrl.toggleModule(mod)}
                      aria-label={`Modul ${mod.name ?? id} umschalten`}
                      aria-pressed={Boolean(mod.enabled)}
                      className={cn(
                        "relative h-4 w-8 shrink-0 rounded-full transition-colors",
                        mod.enabled ? "bg-emerald-600" : "bg-slate-300 dark:bg-slate-600",
                        busy || mod.locked ? "cursor-default opacity-50" : "cursor-pointer",
                      )}
                    >
                      <span className={cn("absolute left-0.5 top-0.5 h-3 w-3 rounded-full bg-white transition-transform", mod.enabled ? "translate-x-4" : "translate-x-0")} />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Exported tools (read-only — Ausführung läuft über den HITL-Guard) */}
        {ctrl.tools.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              Exportierte Tools <span className="normal-case text-[var(--text-muted)]">(Ausführung nur über den HITL-Guard, nicht hier)</span>
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {ctrl.tools.map((tool, i) => (
                <span
                  key={`${String(tool.name ?? "tool")}-${i}`}
                  title={String(tool.description ?? "")}
                  className="rounded-full border border-[var(--border-default)] bg-[var(--surface-muted)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]"
                >
                  {String(tool.name ?? "tool")}
                </span>
              ))}
            </div>
          </section>
        )}
      </div>

      <PluginConfigDialog
        pluginId={configFor?.id ?? null}
        pluginName={configFor?.name}
        onClose={() => setConfigFor(null)}
        onSaved={() => void ctrl.reload()}
      />
    </div>
  );
}
