import { useCallback, useMemo, useState } from "react";
import {
  Check,
  Eye,
  EyeOff,
  Loader2,
  PlugZap,
  Save,
  ShieldOff,
  Trash2,
} from "lucide-react";
import { Badge, Button, Card, CardHeader, CardTitle, EmptyState, Input, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { OmniRouteScopeRequest, ProviderKeyEntry } from "@/lib/api";
import { ConfirmDialog } from "@/components/ui";
import { OmniRouteScopeCard } from "@/views/credentials/OmniRouteScopeCard";
import {
  classifyError,
  formatTimestamp,
  providerTone,
  type TFn,
} from "@/views/credentials/shared";

export interface ProviderKeysPanelProps {
  t: TFn;
  providers: ProviderKeyEntry[];
  loading: boolean;
  onSetKey: (provider: string, keyValue: string) => Promise<void>;
  onRevokeKey: (provider: string) => Promise<void>;
  onSaveScope: (payload: OmniRouteScopeRequest) => Promise<void>;
}

type RowBusy = "set" | "revoke" | null;

/**
 * Outgoing LLM provider keys.
 *
 * Security shape:
 * - the input is `type="password"` with `autoComplete="new-password"`, so the
 *   browser neither autofills nor offers to store the provider secret;
 * - the typed value lives only in the local draft map and is wiped the moment
 *   the server accepts it;
 * - the table can only ever render `key_masked` — `GET /api/provider-keys`
 *   never returns plaintext, so there is nothing else to show.
 */
export function ProviderKeysPanel({
  t,
  providers,
  loading,
  onSetKey,
  onRevokeKey,
  onSaveScope,
}: ProviderKeysPanelProps) {
  /** Per-provider draft. Cleared right after a successful write. */
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<Record<string, RowBusy>>({});
  const [feedback, setFeedback] = useState<{ tone: "success" | "danger"; message: string } | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<ProviderKeyEntry | null>(null);

  const omniroute = useMemo(() => providers.find((entry) => entry.provider === "omniroute"), [providers]);

  const setRowBusy = useCallback((provider: string, value: RowBusy) => {
    setBusy((current) => ({ ...current, [provider]: value }));
  }, []);

  const failWith = useCallback((err: unknown) => {
    const classified = classifyError(err);
    setFeedback({
      tone: "danger",
      message: classified.status ? `HTTP ${classified.status} · ${classified.message}` : classified.message,
    });
  }, []);

  const submitKey = useCallback(
    async (entry: ProviderKeyEntry) => {
      const value = (drafts[entry.provider] ?? "").trim();
      if (!value) {
        setFeedback({
          tone: "danger",
          message: t("view.api_credentials.err_key_empty", "Bitte zuerst einen Key eingeben."),
        });
        return;
      }
      setFeedback(null);
      setRowBusy(entry.provider, "set");
      try {
        await onSetKey(entry.provider, value);
        // Wipe the secret from local state as soon as the server accepted it.
        setDrafts((current) => ({ ...current, [entry.provider]: "" }));
        setRevealed((current) => ({ ...current, [entry.provider]: false }));
        setFeedback({
          tone: "success",
          message: t("view.api_credentials.key_saved", "Key für {provider} hinterlegt und verteilt.", {
            provider: entry.name || entry.provider,
          }),
        });
      } catch (err) {
        failWith(err);
      } finally {
        setRowBusy(entry.provider, null);
      }
    },
    [drafts, failWith, onSetKey, setRowBusy, t],
  );

  const confirmRevoke = useCallback(async () => {
    if (!revokeTarget) return;
    const target = revokeTarget;
    setFeedback(null);
    setRowBusy(target.provider, "revoke");
    try {
      await onRevokeKey(target.provider);
      setDrafts((current) => ({ ...current, [target.provider]: "" }));
      setRevokeTarget(null);
      setFeedback({
        tone: "success",
        message: t("view.api_credentials.key_revoked", "Key für {provider} entfernt.", {
          provider: target.name || target.provider,
        }),
      });
    } catch (err) {
      failWith(err);
    } finally {
      setRowBusy(target.provider, null);
    }
  }, [failWith, onRevokeKey, revokeTarget, setRowBusy, t]);

  const saveScope = useCallback(
    async (payload: OmniRouteScopeRequest) => {
      setFeedback(null);
      setRowBusy("omniroute", "set");
      try {
        await onSaveScope(payload);
        setFeedback({
          tone: "success",
          message: t("view.api_credentials.scope_saved", "OmniRoute-Scope gespeichert."),
        });
      } catch (err) {
        failWith(err);
      } finally {
        setRowBusy("omniroute", null);
      }
    },
    [failWith, onSaveScope, setRowBusy, t],
  );

  return (
    <div className="space-y-3">
      {feedback && (
        <div
          role={feedback.tone === "danger" ? "alert" : "status"}
          className={cn(
            "flex items-start gap-2 rounded-[var(--radius-md)] border px-3 py-2 select-text",
            feedback.tone === "success"
              ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success)]"
              : "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
          )}
        >
          {feedback.tone === "success" ? (
            <Check className="w-4 h-4 shrink-0" />
          ) : (
            <ShieldOff className="w-4 h-4 shrink-0" />
          )}
          <p className="text-xs font-mono font-sans! leading-snug break-words">{feedback.message}</p>
        </div>
      )}

      <Card className="overflow-hidden">
        <CardHeader className="flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <PlugZap className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
            <CardTitle>{t("view.api_credentials.providers_title", "Ausgehende Provider-Keys")}</CardTitle>
            <Badge tone="neutral">{providers.length}</Badge>
          </div>
          <span className="text-xs text-[var(--text-muted)]">
            {t("view.api_credentials.providers_hint", "Nur Maske — Setzen, Aktualisieren, Widerrufen")}
          </span>
        </CardHeader>

        {loading ? (
          <div className="p-4 space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-4/5" />
          </div>
        ) : providers.length === 0 ? (
          <EmptyState
            icon={<PlugZap className="w-5 h-5" />}
            title={t("view.api_credentials.providers_empty", "Keine Provider-Keys vorhanden")}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)]/40">
                  {[
                    t("view.api_credentials.th_provider", "Provider"),
                    t("view.api_credentials.th_key_masked", "Key (Maske)"),
                    t("view.api_credentials.th_source", "Quelle"),
                    t("view.api_credentials.th_actions", "Aktionen"),
                  ].map((label) => (
                    <th
                      key={label}
                      className="py-2 px-3 text-xs font-mono font-sans! font-bold uppercase tracking-wide text-[var(--text-muted)] whitespace-nowrap"
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {providers.map((entry) => {
                  const draft = drafts[entry.provider] ?? "";
                  const rowBusy = busy[entry.provider] ?? null;
                  const isRevealed = revealed[entry.provider] === true;
                  return (
                    <tr key={entry.provider} className="align-top hover:bg-[var(--surface-muted)]/30">
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Badge tone={providerTone(entry.provider)} className="text-xs select-text">
                            {entry.name || entry.provider}
                          </Badge>
                          {entry.is_active && (
                            <Badge tone="success" className="text-xs">
                              {t("view.api_credentials.provider_active", "aktiv")}
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs font-mono font-sans! text-[var(--text-muted)] mt-1 select-text">
                          {entry.provider}
                          {entry.key_env ? ` · ${entry.key_env}` : ""}
                        </p>
                        {entry.updated_at && (
                          <p className="text-xs text-[var(--text-muted)] mt-0.5">
                            {t("view.api_credentials.updated_at", "Stand: {time}", {
                              time: formatTimestamp(entry.updated_at, "—"),
                            })}
                          </p>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        {entry.has_key && entry.key_masked ? (
                          <span className="text-xs font-mono font-sans! text-[var(--text-secondary)] select-text">
                            {entry.key_masked}
                          </span>
                        ) : (
                          <Badge tone="warning" className="text-xs">
                            {t("view.api_credentials.key_missing", "fehlt")}
                          </Badge>
                        )}
                      </td>
                      <td className="py-2 px-3 text-xs font-mono font-sans! text-[var(--text-muted)] select-text">
                        {entry.source ?? "none"}
                      </td>
                      <td className="py-2 px-3">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap max-w-[26rem] ml-auto">
                          <div className="relative">
                            <Input
                              type={isRevealed ? "text" : "password"}
                              value={draft}
                              autoComplete="new-password"
                              spellCheck={false}
                              placeholder={t("view.api_credentials.ph_key", "Neuer Key")}
                              aria-label={t("view.api_credentials.ph_key", "Neuer Key")}
                              onChange={(event) =>
                                setDrafts((current) => ({
                                  ...current,
                                  [entry.provider]: event.target.value,
                                }))
                              }
                              onKeyDown={(event) => {
                                if (event.key === "Enter") void submitKey(entry);
                              }}
                              className="w-44 pr-7 font-mono font-sans!"
                            />
                            {draft.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setRevealed((current) => ({
                                    ...current,
                                    [entry.provider]: !isRevealed,
                                  }))
                                }
                                title={
                                  isRevealed
                                    ? t("view.api_credentials.hide_key", "Eingabe verbergen")
                                    : t("view.api_credentials.show_key", "Eingabe anzeigen")
                                }
                                aria-label={
                                  isRevealed
                                    ? t("view.api_credentials.hide_key", "Eingabe verbergen")
                                    : t("view.api_credentials.show_key", "Eingabe anzeigen")
                                }
                                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                              >
                                {isRevealed ? (
                                  <EyeOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                          </div>
                          <Button
                            size="xs"
                            variant="primary"
                            disabled={rowBusy !== null || draft.trim().length === 0}
                            onClick={() => void submitKey(entry)}
                          >
                            {rowBusy === "set" ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Save className="w-3 h-3" />
                            )}
                            {t("view.api_credentials.set_key", "Setzen")}
                          </Button>
                          <Button
                            size="xs"
                            variant="ghost"
                            disabled={rowBusy !== null || !entry.has_key}
                            onClick={() => setRevokeTarget(entry)}
                            className="text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                            title={t("view.api_credentials.revoke_provider_title", "Provider-Key entfernen")}
                          >
                            {rowBusy === "revoke" ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Trash2 className="w-3 h-3" />
                            )}
                            {t("ui.system_settings.state_revoke", "Widerrufen")}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {omniroute && (
        <OmniRouteScopeCard
          t={t}
          entry={omniroute}
          busy={busy.omniroute === "set"}
          onSave={saveScope}
        />
      )}

      {revokeTarget && (
        <ConfirmDialog
          open
          tone="danger"
          title={t("view.api_credentials.revoke_provider_confirm_title", "Provider-Key entfernen?")}
          description={t(
            "view.api_credentials.revoke_provider_confirm_body",
            'Der Key von "{provider}" wird aus dem Prozess-Env und allen Env-Dateien entfernt. Der Provider ist danach nicht mehr nutzbar, bis ein neuer Key gesetzt wird.',
            { provider: revokeTarget.name || revokeTarget.provider },
          )}
          confirmLabel={t("ui.system_settings.state_revoke", "Widerrufen")}
          loading={busy[revokeTarget.provider] === "revoke"}
          onClose={() => setRevokeTarget(null)}
          onConfirm={() => void confirmRevoke()}
        />
      )}
    </div>
  );
}
