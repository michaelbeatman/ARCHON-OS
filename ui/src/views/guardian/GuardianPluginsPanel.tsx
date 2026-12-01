import { useCallback, useMemo, useState } from "react";
import { Puzzle, Search, Settings2 } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Input, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  apiFetch,
  type GuardianPlugin,
  type GuardianPluginToggleResponse,
} from "@/lib/api";
import { ErrorBanner, FeedbackBanner } from "@/views/guardian/Feedback";
import {
  CATEGORY_ALL,
  GUARDIAN_API,
  classifyError,
  pluginCategories,
  pluginTone,
  type GuardianError,
  type TFn,
} from "@/views/guardian/shared";
import { PluginConfigModal } from "@/views/guardian/PluginConfigModal";

export interface GuardianPluginsPanelProps {
  t: TFn;
  plugins: GuardianPlugin[];
  loading: boolean;
  /** Reloads `/config` after a toggle so the enabled flags stay truthful. */
  onChanged: () => void;
}

export function GuardianPluginsPanel({ t, plugins, loading, onChanged }: GuardianPluginsPanelProps) {
  const [category, setCategory] = useState<string>(CATEGORY_ALL);
  const [query, setQuery] = useState<string>("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<GuardianError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<GuardianPlugin | null>(null);

  const categories = useMemo(() => pluginCategories(plugins), [plugins]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return plugins.filter((plugin) => {
      if (category !== CATEGORY_ALL && plugin.category !== category) return false;
      if (!needle) return true;
      return (
        plugin.id.toLowerCase().includes(needle) ||
        (plugin.name ?? "").toLowerCase().includes(needle) ||
        (plugin.desc ?? "").toLowerCase().includes(needle)
      );
    });
  }, [plugins, category, query]);

  const toggle = useCallback(
    async (plugin: GuardianPlugin, enable: boolean) => {
      setBusyId(plugin.id);
      setError(null);
      setNotice(null);
      try {
        const res = await apiFetch<GuardianPluginToggleResponse>(`${GUARDIAN_API}/plugins/toggle`, {
          method: "POST",
          body: { plugin_id: plugin.id, enable },
        });
        if (res?.status && res.status !== "success") {
          // The router answers 200 with `status: "error"` on manager failures.
          setError({
            kind: "generic",
            message: res.message || t("view.guardian.toggle_failed", "Umschalten fehlgeschlagen."),
          });
          return;
        }
        setNotice(
          enable
            ? t("view.guardian.toggle_on", "Modul „{id}“ aktiviert.", { id: plugin.id })
            : t("view.guardian.toggle_off", "Modul „{id}“ deaktiviert.", { id: plugin.id }),
        );
        onChanged();
      } catch (err) {
        setError(classifyError(err));
      } finally {
        setBusyId(null);
      }
    },
    [onChanged, t],
  );

  const activeCount = plugins.filter((plugin) => plugin.enabled).length;

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2 min-w-0">
            <Puzzle className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            <CardTitle>{t("view.guardian.plugins_title", "Erweiterungen & Module")}</CardTitle>
            <Badge tone="accent" className="text-[9.5px]">
              {activeCount} / {plugins.length}
            </Badge>
          </div>
          <span className="text-[10px] font-mono text-[var(--text-muted)] shrink-0">
            {t("view.guardian.label_loaded", "geladen")}
          </span>
        </CardHeader>

        <CardContent className="space-y-2.5">
          {error && <ErrorBanner error={error} t={t} />}
          {notice && (
            <FeedbackBanner
              tone="success"
              title={t("view.guardian.toggle_title", "Modul-Status geändert")}
              message={notice}
            />
          )}

          <p className="text-[10.5px] text-[var(--text-muted)] leading-snug">
            {t(
              "view.guardian.plugins_desc",
              "Alle 34 Spezial-Plugins nach Fachbereichen und Reitern steuern.",
            )}
          </p>

          <div className="flex flex-wrap items-center gap-1.5">
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("view.guardian.plugins_search", "Modul, Name oder Beschreibung suchen…")}
              leadingIcon={<Search className="w-3.5 h-3.5" />}
              className="w-full sm:w-64"
            />
            <div className="flex flex-wrap items-center gap-1">
              <Button
                size="xs"
                variant={category === CATEGORY_ALL ? "primary" : "ghost"}
                onClick={() => setCategory(CATEGORY_ALL)}
              >
                {t("view.guardian.cat_all", "Alle")}
                <span className="font-mono opacity-70">{plugins.length}</span>
              </Button>
              {categories.map((entry) => (
                <Button
                  key={entry}
                  size="xs"
                  variant={category === entry ? "primary" : "ghost"}
                  onClick={() => setCategory(entry)}
                  title={entry}
                  className="max-w-[190px] truncate"
                >
                  {entry}
                </Button>
              ))}
            </div>
          </div>

          {loading && plugins.length === 0 && (
            <div className="space-y-1.5">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          )}

          {!loading && visible.length === 0 && (
            <EmptyState
              icon={<Puzzle className="w-5 h-5" />}
              title={t("view.guardian.plugins_empty", "Keine Module gefunden")}
              description={t(
                "view.guardian.plugins_empty_desc",
                "Für diesen Filter sind keine Erweiterungen registriert.",
              )}
            />
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
            {visible.map((plugin) => {
              const busy = busyId === plugin.id;
              return (
                <div
                  key={plugin.id}
                  className={cn(
                    "rounded-[var(--radius-md)] border p-2.5 space-y-1.5 transition-colors",
                    plugin.enabled ? "border-[var(--border-subtle)]" : "border-[var(--border-subtle)] bg-[var(--surface-muted)]",
                    busy && "opacity-60",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11.5px] font-semibold text-[var(--text-primary)] truncate">
                          {plugin.name || plugin.id}
                        </span>
                        <Badge tone={pluginTone(plugin.enabled)} className="text-[9px]">
                          {plugin.enabled
                            ? t("view.guardian.opt_enabled", "Aktiviert")
                            : t("view.guardian.opt_disabled", "Deaktiviert")}
                        </Badge>
                      </div>
                      <div className="text-[9.5px] font-mono text-[var(--text-muted)] truncate mt-0.5 select-text">
                        {plugin.id}
                        {plugin.category ? ` · ${plugin.category}` : ""}
                      </div>
                    </div>
                    <span className="text-[9px] font-mono text-[var(--text-muted)] shrink-0">
                      v{plugin.version || "—"}
                    </span>
                  </div>

                  {plugin.desc && (
                    <p className="text-[10.5px] text-[var(--text-secondary)] leading-snug line-clamp-3">
                      {plugin.desc}
                    </p>
                  )}

                  {plugin.tools && plugin.tools.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {plugin.tools.slice(0, 4).map((tool) => (
                        <Badge key={tool} tone="neutral" className="text-[8.5px]">
                          {tool}
                        </Badge>
                      ))}
                      {plugin.tools.length > 4 && (
                        <Badge tone="neutral" className="text-[8.5px]">
                          +{plugin.tools.length - 4}
                        </Badge>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-1.5 pt-0.5">
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => setEditing(plugin)}
                      disabled={busy}
                      title={t("view.guardian.plugin_config_title", "Modul-Einstellungen anpassen")}
                    >
                      <Settings2 className="w-3 h-3" />
                      {t("view.guardian.open", "Öffnen")}
                    </Button>
                    <Button
                      size="xs"
                      variant={plugin.enabled ? "secondary" : "primary"}
                      onClick={() => void toggle(plugin, !plugin.enabled)}
                      disabled={busy}
                    >
                      {busy
                        ? t("view.guardian.saving", "Speichere…")
                        : plugin.enabled
                          ? t("view.guardian.opt_disabled", "Deaktiviert")
                          : t("view.guardian.opt_enabled", "Aktiviert")}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {editing && (
        <PluginConfigModal
          t={t}
          plugin={editing}
          onClose={() => setEditing(null)}
          onSaved={onChanged}
        />
      )}
    </>
  );
}
