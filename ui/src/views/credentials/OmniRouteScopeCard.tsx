import { useState } from "react";
import { Loader2, Save, ShieldCheck } from "lucide-react";
import { Button, Card, CardHeader, CardTitle, Input } from "@/components/ui";
import type { OmniRouteScopeRequest, ProviderKeyEntry } from "@/lib/api";
import type { TFn } from "@/views/credentials/shared";

export interface OmniRouteScopeCardProps {
  t: TFn;
  entry: ProviderKeyEntry;
  busy: boolean;
  onSave: (payload: OmniRouteScopeRequest) => Promise<void>;
}

/**
 * OmniRoute routing profile (scope → model alias, base URL).
 *
 * This sub-form never touches key material — `POST /provider-keys/omniroute/scope`
 * only writes `OMNIROUTE_SCOPE`, the model block and the base URL.
 */
export function OmniRouteScopeCard({ t, entry, busy, onSave }: OmniRouteScopeCardProps) {
  const [draft, setDraft] = useState<{ scope: string; model: string; baseUrl: string }>({
    scope: entry.scope ?? "best_coding",
    model: entry.model ?? "",
    baseUrl: entry.base_url ?? "",
  });

  const save = async () => {
    await onSave({
      scope: draft.scope,
      model: draft.model.trim() ? draft.model.trim() : null,
      base_url: draft.baseUrl.trim() ? draft.baseUrl.trim() : null,
    });
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className="w-4 h-4 text-[var(--status-warning)] shrink-0" />
          <CardTitle>{t("view.api_credentials.omni_scope_title", "OmniRoute-Routing-Scope")}</CardTitle>
        </div>
        <span className="text-xs text-[var(--text-muted)]">
          {t("view.api_credentials.omni_scope_hint", "Kein Key-Material — nur Scope, Modell, Base-URL")}
        </span>
      </CardHeader>

      <div className="p-4 grid grid-cols-1 md:grid-cols-4 gap-2">
        <div className="space-y-1">
          <label htmlFor="omni-scope" className="text-xs font-semibold text-[var(--text-secondary)]">
            {t("view.api_credentials.omni_scope", "Scope")}
          </label>
          <select
            id="omni-scope"
            value={draft.scope}
            onChange={(event) => setDraft((current) => ({ ...current, scope: event.target.value }))}
            className="h-8 w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] px-2.5 text-xs font-mono font-sans! text-[var(--text-primary)] cursor-pointer hover:border-[var(--border-strong)] focus:border-[var(--accent-primary)] focus:outline-none"
          >
            {(entry.available_scopes ?? []).map((scope) => (
              <option key={scope} value={scope}>
                {scope}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor="omni-model" className="text-xs font-semibold text-[var(--text-secondary)]">
            {t("view.api_credentials.omni_model", "Modell")}
          </label>
          <Input
            id="omni-model"
            value={draft.model}
            placeholder={t("view.api_credentials.ph_optional", "optional")}
            className="font-mono font-sans!"
            onChange={(event) => setDraft((current) => ({ ...current, model: event.target.value }))}
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="omni-base-url" className="text-xs font-semibold text-[var(--text-secondary)]">
            {t("view.api_credentials.omni_base_url", "Base-URL")}
          </label>
          <Input
            id="omni-base-url"
            value={draft.baseUrl}
            placeholder="http(s)://…/v1"
            className="font-mono font-sans!"
            onChange={(event) => setDraft((current) => ({ ...current, baseUrl: event.target.value }))}
          />
        </div>

        <div className="flex items-end">
          <Button variant="primary" size="sm" className="w-full" disabled={busy} onClick={() => void save()}>
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            {t("view.api_credentials.omni_save", "Scope speichern")}
          </Button>
        </div>
      </div>
    </Card>
  );
}
