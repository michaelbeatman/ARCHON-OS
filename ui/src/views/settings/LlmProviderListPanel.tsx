/* Provider list + key management for tab 4.
 *
 * Split out of `LlmProvidersTab.tsx` to respect the file-size budget.
 *
 * Key hygiene: the plaintext key exists only in `keyDraft` (local to this
 * component). After a successful save the field is cleared and the UI renders
 * exclusively what the server reports — `has_key` plus `key_masked`
 * (`abcd...wxyz`) or `••••••••`. Nothing is written to storage.
 */

import { useState } from "react";
import { KeyRound, RefreshCw, Trash2 } from "lucide-react";
import { Badge, Button, Input, Select } from "@/components/ui";
import { ConfirmDialog } from "@/components/ui";
import { Busy, Field, Panel } from "./SettingsKit";
import type { UseLlmProviders } from "./useLlmProviders";
import {
  OMNIROUTE_SCOPES,
  DEFAULT_OMNIROUTE_BASE_URL,
  type LlmProvider,
  type ProviderKeyEntry,
} from "./s2-contracts";
import type { TFn } from "./shared";

function ProviderRow({
  provider,
  isActive,
  disabled,
  onSelect,
  t,
}: {
  provider: LlmProvider;
  isActive: boolean;
  disabled: boolean;
  onSelect: () => void;
  t: TFn;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      aria-pressed={isActive}
      className={
        "flex w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-md)] border px-2.5 py-1.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 " +
        (isActive
          ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
          : "border-[var(--border-subtle)] bg-[var(--surface-canvas)] hover:border-[var(--border-strong)]")
      }
    >
      <span className="min-w-0">
        <span className="block truncate text-xs font-semibold text-[var(--text-primary)]">
          {provider.name}
        </span>
        <span className="block truncate font-mono font-sans! text-xs text-[var(--text-muted)]">
          {provider.id} · {provider.model_count} Modelle
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1">
        {isActive && <Badge tone="accent">{t("view.settings.llm_active", "Aktiv")}</Badge>}
        <Badge tone={provider.has_key ? "success" : "neutral"}>
          {provider.has_key
            ? t("view.settings.llm_key_present", "Key")
            : t("view.settings.llm_key_missing", "Kein Key")}
        </Badge>
      </span>
    </button>
  );
}

export function LlmProviderListPanel({ state, t }: { state: UseLlmProviders; t: TFn }) {
  const [keyDraft, setKeyDraft] = useState("");
  const [scope, setScope] = useState("");
  const [scopeUrl, setScopeUrl] = useState(DEFAULT_OMNIROUTE_BASE_URL);
  const [pendingRevoke, setPendingRevoke] = useState<ProviderKeyEntry | null>(null);

  const selected = state.draft.providerId;
  const entry = state.keyEntries.find((k) => k.provider === selected) ?? null;
  const omni = state.keyEntries.find((k) => k.provider === "omniroute") ?? null;
  const effectiveScope = scope || omni?.scope || "best_coding";
  const effectiveUrl = scopeUrl || omni?.base_url || DEFAULT_OMNIROUTE_BASE_URL;

  return (
    <Panel
      title={t("view.settings.llm_title", "LLM-Provider")}
      description={t(
        "view.settings.llm_desc",
        "Aktiven Provider wählen und ausgehende API-Keys verwalten. Keys werden maskiert angezeigt und nie im Klartext ausgeliefert.",
      )}
      actions={
        <Button size="xs" variant="ghost" onClick={() => void state.reload()} disabled={state.isLoading}>
          <RefreshCw className="w-3 h-3" />
          <span>{t("view.settings.reload", "Neu laden")}</span>
        </Button>
      }
    >
      <div className="grid gap-2 lg:grid-cols-2">
        <div className="space-y-1.5">
          {state.providers.map((provider) => (
            <ProviderRow
              key={provider.id}
              provider={provider}
              isActive={provider.id === state.activeProvider}
              disabled={state.isSaving}
              onSelect={() => state.selectProvider(provider)}
              t={t}
            />
          ))}
        </div>

        <div className="space-y-2">
          <Field
            label={t("view.settings.llm_model", "Modell")}
            htmlFor="llm-model"
            hint={
              state.modelsDegraded
                ? t(
                    "view.settings.llm_models_degraded",
                    "Modellliste nicht live verifiziert (static_fallback) — Auswahl funktioniert, die Liste ist aber möglicherweise unvollständig.",
                  )
                : undefined
            }
          >
            <div className="flex items-center gap-1">
              <Input
                id="llm-model"
                value={state.draft.model}
                list="llm-model-options"
                autoComplete="off"
                spellCheck={false}
                className="font-mono font-sans!"
                placeholder={t("view.settings.llm_model_ph", "z. B. auto/best-coding")}
                onChange={(e) => state.patchDraft({ model: e.target.value })}
              />
              <datalist id="llm-model-options">
                {state.models.map((model) => (
                  <option key={model} value={model} />
                ))}
              </datalist>
              <Button
                size="icon"
                variant="ghost"
                onClick={() => void state.loadModels(selected)}
                disabled={!selected || state.isLoadingModels}
                title={t("view.settings.llm_models_reload", "Modellliste laden")}
                aria-label={t("view.settings.llm_models_reload", "Modellliste laden")}
              >
                {state.isLoadingModels ? (
                  <RefreshCw className="w-3 h-3 animate-spin" />
                ) : (
                  <RefreshCw className="w-3 h-3" />
                )}
              </Button>
            </div>
          </Field>

          {selected === "omniroute" && (
            <>
              <Field label={t("view.settings.llm_base_url", "Base-URL")} htmlFor="llm-base-url">
                <Input
                  id="llm-base-url"
                  value={state.draft.baseUrl}
                  autoComplete="off"
                  spellCheck={false}
                  className="font-mono font-sans!"
                  onChange={(e) => state.patchDraft({ baseUrl: e.target.value })}
                />
              </Field>
              <Field label={t("view.settings.llm_scope", "OmniRoute-Scope")} htmlFor="llm-scope">
                <Select
                  id="llm-scope"
                  value={effectiveScope}
                  onChange={(e) => {
                    setScope(e.target.value);
                    setScopeUrl(effectiveUrl);
                  }}
                  className="w-full"
                >
                  {OMNIROUTE_SCOPES.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.id} → {option.model}
                    </option>
                  ))}
                </Select>
              </Field>
            </>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="primary"
              onClick={() => void state.applySelection()}
              disabled={state.isSaving || !selected || selected === state.activeProvider}
            >
              <Busy pending={state.isSaving}>
                {t("view.settings.llm_activate", "Provider aktivieren")}
              </Busy>
            </Button>
            {selected === "omniroute" && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void state.setOmniRouteScope(effectiveScope, effectiveUrl)}
                disabled={state.isSaving}
              >
                {t("view.settings.llm_scope_save", "Scope speichern")}
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="space-y-2 border-t border-[var(--border-subtle)] pt-2">
        <p className="text-xs font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-muted)]">
          {t("view.settings.llm_keys_label", "Ausgehende Keys")}
        </p>

        {state.keyEntries.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">
            {t(
              "view.settings.llm_keys_unavailable",
              "Key-Übersicht nicht verfügbar — sie ist Administratoren vorbehalten (503 ohne Admin-Session).",
            )}
          </p>
        ) : (
          <ul className="space-y-1">
            {state.keyEntries.map((key) => (
              <li
                key={key.provider}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] px-2 py-1"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">{key.name}</span>
                  <Badge tone={key.has_key ? "success" : "neutral"}>
                    {key.has_key
                      ? key.key_masked || t("view.settings.llm_key_present", "Key")
                      : t("view.settings.llm_key_missing", "Kein Key")}
                  </Badge>
                  {key.source === "process_env" && (
                    <Badge tone="info">{t("view.settings.llm_key_env", "Prozess-ENV")}</Badge>
                  )}
                </span>
                <Button
                  size="icon"
                  variant="ghost"
                  disabled={!key.has_key || state.isSaving}
                  onClick={() => setPendingRevoke(key)}
                  title={t("view.settings.llm_key_revoke", "Key widerrufen")}
                  aria-label={t("view.settings.llm_key_revoke", "Key widerrufen")}
                  className="text-[var(--status-danger)]"
                >
                  <Trash2 className="w-3 h-3" />
                </Button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-end gap-2">
          <Field
            label={t("view.settings.llm_key_new", "Neuer Key für {provider}", { provider: selected || "—" })}
            htmlFor="llm-key"
            hint={
              entry?.has_key
                ? t("view.settings.llm_key_rotate", "Ein Key ist hinterlegt — Speichern rotiert ihn.")
                : t("view.settings.llm_key_empty", "Noch kein Key hinterlegt.")
            }
          >
            <Input
              id="llm-key"
              type="password"
              value={keyDraft}
              autoComplete="new-password"
              leadingIcon={<KeyRound className="w-3 h-3" />}
              placeholder="sk-…"
              onChange={(e) => setKeyDraft(e.target.value)}
            />
          </Field>
          <Button
            size="sm"
            variant="secondary"
            disabled={!selected || keyDraft.trim().length === 0 || state.isSaving}
            onClick={async () => {
              const ok = await state.saveKey(selected, keyDraft);
              // Clear unconditionally on success: the server is now the only
              // source of truth for the stored secret.
              if (ok) setKeyDraft("");
            }}
          >
            {t("view.settings.llm_key_save", "Key speichern")}
          </Button>
        </div>
      </div>

      {pendingRevoke && (
        <ConfirmDialog
          open
          tone="danger"
          title={t("view.settings.llm_key_revoke", "Key widerrufen")}
          description={t(
            "view.settings.llm_key_revoke_confirm",
            "Key „{name}“ wird aus Prozess-Umgebung und allen Env-Dateien entfernt. Provider-Aufrufe schlagen danach fehl.",
            { name: pendingRevoke.name },
          )}
          confirmLabel={t("view.settings.llm_key_revoke", "Key widerrufen")}
          loading={state.isSaving}
          onClose={() => setPendingRevoke(null)}
          onConfirm={async () => {
            const ok = await state.revokeKey(pendingRevoke.provider);
            if (ok) setPendingRevoke(null);
          }}
        />
      )}
    </Panel>
  );
}