import { useCallback, useMemo, useState } from "react";
import { Puzzle, Search, Settings2 } from "lucide-react";
import { Button, EmptyState, Hint, IconTile, Input, Pane, PillFilter, Skeleton, Switch } from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  apiFetch,
  type GuardianPlugin,
  type GuardianPluginToggleResponse,
} from "@/lib/api";
import { ErrorBanner } from "@/views/guardian/Feedback";
import {
  CATEGORY_ALL,
  GUARDIAN_API,
  classifyError,
  pluginCategories,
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

  return (
    <div className="h-full min-h-0 space-y-3 overflow-y-auto">
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-[260px]">
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Modul suchen"
            aria-label="Modul suchen"
            leadingIcon={<Search className="h-3.5 w-3.5" />}
          />
        </span>
        {categories.length > 1 ? (
          <PillFilter<string>
            items={[{ id: CATEGORY_ALL, label: "Alle", count: plugins.length }, ...categories.map((c) => ({ id: c, label: c }))]}
            value={category}
            onChange={setCategory}
            aria-label="Bereich"
          />
        ) : null}
        <span className="ml-auto text-xs text-[var(--ds-text-muted)]">
          {plugins.filter((p) => p.enabled).length} von {plugins.length} an
        </span>
      </div>

      {error && <ErrorBanner error={error} t={t} />}
      {notice ? <Hint tone="ok">{notice}</Hint> : null}

      {loading && plugins.length === 0 ? <Skeleton className="h-20 rounded-[12px]" /> : null}
      {!loading && visible.length === 0 ? (
        <EmptyState icon={<Puzzle className="h-4 w-4" />} title="Keine Module gefunden" description="Ändere Suche oder Bereich." />
      ) : null}

      {visible.map((plugin) => {
        const name = plugin.name || plugin.id;
        return (
          <Pane key={plugin.id} className={cn("flex items-start gap-4 px-4 py-3", busyId === plugin.id && "opacity-60")}>
            <IconTile>
              <Puzzle className="h-4 w-4" />
            </IconTile>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold">{name}</p>
              {plugin.desc ? <p className="text-xs leading-snug text-[var(--ds-text-muted)]">{plugin.desc}</p> : null}
              <p className="mt-1 text-[11.5px] text-[var(--ds-text-muted)] select-text">
                {[plugin.id, plugin.category, plugin.version ? `Version ${plugin.version}` : ""].filter(Boolean).join(" · ")}
                {plugin.tools?.length ? ` · Werkzeuge: ${plugin.tools.join(", ")}` : ""}
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setEditing(plugin)} disabled={busyId === plugin.id}>
              <Settings2 className="h-3.5 w-3.5" />
              Einstellungen
            </Button>
            <Switch
              checked={Boolean(plugin.enabled)}
              onCheckedChange={(on) => void toggle(plugin, on)}
              disabled={busyId === plugin.id}
              aria-label={`${name} ein- oder ausschalten`}
              className="mt-1 shrink-0 [&_button[aria-checked=true]]:bg-[var(--ds-text-primary)]"
            />
          </Pane>
        );
      })}

      {editing && <PluginConfigModal t={t} plugin={editing} onClose={() => setEditing(null)} onSaved={onChanged} />}
    </div>
  );
}
