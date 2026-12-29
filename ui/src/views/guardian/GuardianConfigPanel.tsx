import { useCallback, useEffect, useMemo, useState } from "react";
import { Save, ShieldCheck, Undo2 } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Select, Skeleton } from "@/components/ui";
import { apiFetch, type GuardianConfig, type GuardianConfigSaveResponse } from "@/lib/api";
import { cn } from "@/lib/cn";
import { ErrorBanner, FeedbackBanner } from "@/views/guardian/Feedback";
import {
  GUARDIAN_API,
  LIMIT_FIELDS,
  buildLimitDraft,
  buildLimitPayload,
  classifyError,
  formatCost,
  limitFieldLabel,
  type GuardianError,
  type LimitDraft,
  type TFn,
} from "@/views/guardian/shared";

export interface GuardianConfigPanelProps {
  t: TFn;
  config: GuardianConfig | null;
  loading: boolean;
  /** Reloads stats+config after a successful write. */
  onSaved: () => void;
}

export function GuardianConfigPanel({ t, config, loading, onSaved }: GuardianConfigPanelProps) {
  const [draft, setDraft] = useState<LimitDraft>({});
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<GuardianError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [invalidField, setInvalidField] = useState<string | null>(null);

  const baseline = useMemo(
    () => buildLimitDraft(config?.limits, config?.budget),
    [config],
  );

  // Re-seed the form whenever the server payload changes (after save/reload).
  useEffect(() => {
    setDraft(baseline);
    setInvalidField(null);
  }, [baseline]);

  const setField = useCallback((key: string, value: string | boolean) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setNotice(null);
  }, []);

  const dirtyKeys = useMemo(
    () => LIMIT_FIELDS.filter((field) => draft[field.key] !== baseline[field.key]).map((f) => f.key),
    [draft, baseline],
  );
  const dirty = dirtyKeys.length > 0;

  const save = useCallback(async () => {
    const { payload, invalidField: bad, invalidReason } = buildLimitPayload(draft);
    if (bad) {
      setInvalidField(bad);
      setError({
        kind: "generic",
        message:
          invalidReason === "empty"
            ? t("view.guardian.err_field_empty", "Pflichtfeld darf nicht leer sein.")
            : invalidReason === "range"
              ? t("view.guardian.err_field_range", "Wert liegt außerhalb des erlaubten Bereichs.")
              : t("view.guardian.err_field_nan", "Bitte eine gültige Zahl eingeben."),
      });
      return;
    }
    setInvalidField(null);
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<GuardianConfigSaveResponse>(`${GUARDIAN_API}/config`, {
        method: "POST",
        body: payload,
      });
      setNotice(res?.message || t("ui.guardian.settings_saved", "Einstellungen erfolgreich gespeichert."));
      onSaved();
    } catch (err) {
      setError(classifyError(err));
    } finally {
      setSaving(false);
    }
  }, [draft, onSaved, t]);

  const reset = useCallback(() => {
    setDraft(baseline);
    setError(null);
    setNotice(null);
    setInvalidField(null);
  }, [baseline]);

  return (
    <Card>
      <CardHeader className="flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <CardTitle>{t("view.guardian.limits_title", "Schutz-Schranken & Budgets")}</CardTitle>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {dirty && (
            <Badge tone="warning" className="text-xs">
              {t("view.guardian.dirty_count", "{count} geändert", { count: dirtyKeys.length })}
            </Badge>
          )}
          <Button size="xs" variant="ghost" onClick={reset} disabled={!dirty || saving}>
            <Undo2 className="w-3 h-3" />
            {t("view.guardian.reset", "Zurücksetzen")}
          </Button>
          <Button size="xs" variant="primary" onClick={() => void save()} disabled={!dirty || saving}>
            <Save className="w-3 h-3" />
            {saving
              ? t("view.guardian.saving", "Speichere…")
              : t("view.guardian.apply_settings", "Einstellungen anwenden")}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-2.5">
        {error && <ErrorBanner error={error} t={t} />}
        {notice && (
          <FeedbackBanner
            tone="success"
            title={t("view.guardian.saved_title", "Konfiguration gespeichert")}
            message={notice}
          />
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {LIMIT_FIELDS.map((field) => {
            const value = draft[field.key];
            const isInvalid = invalidField === field.key;
            const changed = value !== baseline[field.key];
            return (
              <div
                key={field.key}
                className={cn(
                  "rounded-[var(--radius-md)] border p-2.5 space-y-1.5 transition-colors",
                  isInvalid
                    ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]"
                    : changed
                      ? "border-[var(--accent-primary)]/50 bg-[var(--accent-soft)]"
                      : "border-[var(--border-subtle)]",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <label
                      htmlFor={`guard-limit-${field.key}`}
                      className="text-xs font-semibold text-[var(--text-primary)] block truncate"
                    >
                      {limitFieldLabel(field, t)}
                    </label>
                    <p className="text-xs text-[var(--text-muted)] truncate">
                      {t(field.hintKey, field.hintFallback)}
                    </p>
                  </div>
                  {changed && (
                    <span className="text-xs font-mono font-sans! text-[var(--text-muted)] shrink-0">
                      {String(baseline[field.key])}
                    </span>
                  )}
                </div>

                {field.kind === "bool" ? (
                  <Select
                    id={`guard-limit-${field.key}`}
                    value={value === true ? "true" : "false"}
                    disabled={saving}
                    onChange={(event) => setField(field.key, event.target.value === "true")}
                    className="w-full"
                  >
                    <option value="true">{t("view.guardian.opt_enabled", "Aktiviert")}</option>
                    <option value="false">{t("view.guardian.opt_disabled", "Deaktiviert")}</option>
                  </Select>
                ) : (
                  <Input
                    id={`guard-limit-${field.key}`}
                    value={String(value ?? "")}
                    disabled={saving}
                    inputMode={field.kind === "money" ? "decimal" : "numeric"}
                    onChange={(event) => setField(field.key, event.target.value)}
                    placeholder={String(baseline[field.key] ?? "")}
                    className="w-full font-mono font-sans!"
                  />
                )}

                {field.kind === "money" && (
                  <p className="text-xs font-mono font-sans! text-[var(--text-muted)]">
                    {formatCost(Number.parseFloat(String(value ?? "0")) || 0, 2)}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {loading && !config && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        )}

        <p className="text-xs leading-snug text-[var(--text-muted)]">
          {t(
            "view.guardian.limits_footnote",
            "Speichern schreibt in guardian_limits.json und synchronisiert die Schleifen-Schutzwerte mit dem Circuit-Breaker (settings.json).",
          )}
        </p>
      </CardContent>
    </Card>
  );
}
