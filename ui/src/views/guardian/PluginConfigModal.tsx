import { useCallback, useEffect, useState } from "react";
import { Loader2, Save, X } from "lucide-react";
import { Badge, Button, Input, Select, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  apiFetch,
  type GuardianPlugin,
  type GuardianPluginConfig,
  type GuardianPluginConfigResponse,
} from "@/lib/api";
import { ErrorBanner, FeedbackBanner } from "@/views/guardian/Feedback";
import {
  configEntries,
  configValueKind,
  formatConfigValue,
  isMaskedSecret,
} from "@/views/guardian/pluginConfig";
import {
  GUARDIAN_API,
  classifyError,
  type GuardianError,
  type TFn,
} from "@/views/guardian/shared";

export interface PluginConfigModalProps {
  t: TFn;
  plugin: GuardianPlugin;
  onClose: () => void;
  /** Fired after a successful save so the parent can refresh the plugin list. */
  onSaved: () => void;
}

type ConfigDraft = Record<string, string | boolean>;

function seedDraft(config: GuardianPluginConfig | undefined): ConfigDraft {
  const draft: ConfigDraft = {};
  for (const [key, value] of configEntries(config as Record<string, unknown> | undefined)) {
    const kind = configValueKind(value);
    if (kind === "boolean") draft[key] = value === true;
    else draft[key] = formatConfigValue(value);
  }
  return draft;
}

/**
 * Plugin configs are a free-form key/value bag (`extra="allow"` on the server),
 * so fields are rendered from whatever `/plugins/{id}/config` returns instead of
 * a hardcoded per-plugin form. Booleans become selects, everything else text.
 */
export function PluginConfigModal({ t, plugin, onClose, onSaved }: PluginConfigModalProps) {
  const [config, setConfig] = useState<GuardianPluginConfig | null>(null);
  const [draft, setDraft] = useState<ConfigDraft>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<GuardianError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      try {
        const res = await apiFetch<GuardianPluginConfigResponse>(
          `${GUARDIAN_API}/plugins/${encodeURIComponent(plugin.id)}/config`,
          { signal },
        );
        setConfig(res?.config ?? {});
        setDraft(seedDraft(res?.config));
        setError(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(classifyError(err));
      } finally {
        setLoading(false);
      }
    },
    [plugin.id],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const save = useCallback(async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const payload: Record<string, string | boolean> = { ...draft };
      await apiFetch<GuardianPluginConfigResponse>(
        `${GUARDIAN_API}/plugins/${encodeURIComponent(plugin.id)}/config`,
        { method: "POST", body: { config: payload } },
      );
      setNotice(t("view.guardian.plugin_saved", "Konfiguration für „{id}“ gespeichert.", { id: plugin.id }));
      onSaved();
      await load();
    } catch (err) {
      setError(classifyError(err));
    } finally {
      setSaving(false);
    }
  }, [draft, plugin.id, onSaved, load, t]);

  const entries = configEntries(config as Record<string, unknown> | undefined);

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
            <h3 className="text-sm font-bold tracking-tight text-[var(--text-primary)] truncate">
              {plugin.name || plugin.id}
            </h3>
            <p className="text-xs font-mono font-sans! text-[var(--text-muted)] mt-0.5 truncate">
              {plugin.id}
              {plugin.version ? ` · v${plugin.version}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("view.guardian.close", "Schließen")}
            className="shrink-0 text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 archon-scroll overflow-y-auto px-4 py-3 space-y-2.5">
          {plugin.desc && (
            <p className="text-xs text-[var(--text-secondary)] leading-snug">{plugin.desc}</p>
          )}
          {plugin.when_to_disable && (
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-2">
              <span className="text-xs uppercase tracking-wide font-semibold text-[var(--text-muted)]">
                {t("view.guardian.when_to_disable", "Wann deaktivieren")}
              </span>
              <p className="text-xs text-[var(--text-secondary)] leading-snug mt-0.5">
                {plugin.when_to_disable}
              </p>
            </div>
          )}

          {error && <ErrorBanner error={error} t={t} />}
          {notice && (
            <FeedbackBanner
              tone="success"
              title={t("view.guardian.plugin_saved_title", "Modul gespeichert")}
              message={notice}
            />
          )}

          {loading && entries.length === 0 && (
            <div className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          )}

          {!loading && entries.length === 0 && (
            <p className="text-xs text-[var(--text-muted)] py-4 text-center">
              {t("view.guardian.plugin_no_config", "Dieses Modul hat keine konfigurierbaren Parameter.")}
            </p>
          )}

          <div className="space-y-2">
            {entries.map(([key, value]) => {
              const kind = configValueKind(value);
              const masked = isMaskedSecret(value);
              return (
                <div
                  key={key}
                  className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold font-mono font-sans! text-[var(--text-primary)] truncate">
                      {key}
                    </span>
                    {masked && (
                      <Badge tone="warning" className="text-xs shrink-0">
                        {t("view.guardian.secret_masked", "maskiert")}
                      </Badge>
                    )}
                  </div>
                  {kind === "boolean" ? (
                    <Select
                      value={draft[key] === true ? "true" : "false"}
                      disabled={saving}
                      onChange={(event) =>
                        setDraft((prev) => ({ ...prev, [key]: event.target.value === "true" }))
                      }
                      className="w-full"
                      aria-label={key}
                    >
                      <option value="true">{t("view.guardian.opt_enabled", "Aktiviert")}</option>
                      <option value="false">{t("view.guardian.opt_disabled", "Deaktiviert")}</option>
                    </Select>
                  ) : (
                    <Input
                      value={String(draft[key] ?? "")}
                      disabled={saving}
                      inputMode={kind === "number" ? "decimal" : "text"}
                      onChange={(event) => setDraft((prev) => ({ ...prev, [key]: event.target.value }))}
                      className="w-full font-mono font-sans!"
                      aria-label={key}
                    />
                  )}
                  {kind === "list" && (
                    <p className="text-xs font-mono font-sans! text-[var(--text-muted)] break-words select-text">
                      {t("view.guardian.list_hint", "Kommagetrennte Liste")}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {!loading && entries.length > 0 && (
            <details className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-2">
              <summary className="text-xs font-semibold text-[var(--text-secondary)] cursor-pointer">
                {t("view.guardian.raw_json", "Rohdaten (select-text)")}
              </summary>
              <pre className="mt-1.5 text-xs font-mono font-sans! text-[var(--text-muted)] whitespace-pre-wrap break-all select-text">
                {JSON.stringify(config ?? {}, null, 2)}
              </pre>
            </details>
          )}
        </div>

        <div className="shrink-0 px-4 py-2.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
          <span className="text-xs font-mono font-sans! text-[var(--text-muted)] truncate">
            {loading ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              t("view.guardian.field_count", "{count} Parameter", { count: entries.length })
            )}
          </span>
          <div className="flex items-center gap-1.5">
            <Button size="xs" variant="ghost" onClick={onClose} disabled={saving}>
              {t("view.guardian.close", "Schließen")}
            </Button>
            <Button
              size="xs"
              variant="primary"
              onClick={() => void save()}
              disabled={saving || loading || entries.length === 0}
              className={cn(saving && "pointer-events-none")}
            >
              <Save className="w-3 h-3" />
              {saving ? t("view.guardian.saving", "Speichere…") : t("ui.guardian.settings_saved", "Speichern")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
