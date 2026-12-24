import { useCallback, useState } from "react";
import {
  AlertTriangle,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  ShieldOff,
} from "lucide-react";
import { Badge, Button, Card, CardHeader, CardTitle, EmptyState, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { ApiKeyCreateRequest, ApiKeyRecord, ApiKeyScopeDef } from "@/lib/api";
import { ConfirmDialog } from "@/components/ui";
import { CreateKeyModal } from "@/views/credentials/CreateKeyModal";
import { OneTimeSecretPanel } from "@/views/credentials/OneTimeSecretPanel";
import { classifyError, scopeTone, shortKeyId, type TFn } from "@/views/credentials/shared";

export interface ScopedKeysPanelProps {
  t: TFn;
  keys: ApiKeyRecord[];
  scopes: ApiKeyScopeDef[];
  loading: boolean;
  onCreate: (payload: ApiKeyCreateRequest) => Promise<string | null>;
  onRotate: (keyId: string) => Promise<string | null>;
  onRevoke: (keyId: string) => Promise<void>;
}

/** Which row is waiting for a destructive confirmation. */
type PendingAction = { kind: "revoke"; key: ApiKeyRecord } | { kind: "rotate"; key: ApiKeyRecord };

/**
 * Incoming Archon tokens: scope badges, rate limits, status, rotate and revoke.
 *
 * The plaintext token from create/rotate is held in a *single* nullable state
 * slot and cleared on dismiss — it is never mirrored, logged or persisted.
 */
export function ScopedKeysPanel({
  t,
  keys,
  scopes,
  loading,
  onCreate,
  onRotate,
  onRevoke,
}: ScopedKeysPanelProps) {
  const [creating, setCreating] = useState<boolean>(false);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [secret, setSecret] = useState<{ token: string; context: string } | null>(null);
  const [actionError, setActionError] = useState<{ message: string; status?: number } | null>(null);

  const runCreate = useCallback(
    async (payload: ApiKeyCreateRequest) => {
      setActionError(null);
      try {
        const token = await onCreate(payload);
        setCreating(false);
        if (token) setSecret({ token, context: payload.name });
      } catch (err) {
        const classified = classifyError(err);
        setActionError({ message: classified.message, status: classified.status });
      }
    },
    [onCreate],
  );

  const runRotate = useCallback(
    async (key: ApiKeyRecord) => {
      setActionError(null);
      setBusyId(key.key_id);
      try {
        const token = await onRotate(key.key_id);
        setPending(null);
        if (token) {
          setSecret({
            token,
            context: t("view.api_credentials.rotated_context", "Rotation · {name}", { name: key.name }),
          });
        }
      } catch (err) {
        const classified = classifyError(err);
        setActionError({ message: classified.message, status: classified.status });
      } finally {
        setBusyId(null);
      }
    },
    [onRotate, t],
  );

  const runRevoke = useCallback(
    async (key: ApiKeyRecord) => {
      setActionError(null);
      setBusyId(key.key_id);
      try {
        await onRevoke(key.key_id);
        setPending(null);
      } catch (err) {
        const classified = classifyError(err);
        setActionError({ message: classified.message, status: classified.status });
      } finally {
        setBusyId(null);
      }
    },
    [onRevoke],
  );

  return (
    <div className="space-y-3">
      {secret && (
        <OneTimeSecretPanel
          t={t}
          token={secret.token}
          context={secret.context}
          onDismiss={() => setSecret(null)}
        />
      )}

      {actionError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 select-text"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 text-[var(--status-danger)]" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[var(--status-danger)]">
              {actionError.status
                ? t("view.api_credentials.err_with_status", "Fehler (HTTP {status})", {
                    status: actionError.status,
                  })
                : t("ui.system_settings.error_prefix", "Fehler:")}
            </p>
            <p className="text-xs font-mono font-sans! break-words text-[var(--status-danger)] opacity-90">
              {actionError.message}
            </p>
          </div>
        </div>
      )}

      <Card className="overflow-hidden">
        <CardHeader className="flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <KeyRound className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
            <CardTitle>{t("view.api_credentials.keys_title", "Eingehende Archon-Tokens")}</CardTitle>
            <Badge tone={keys.length > 0 ? "accent" : "neutral"}>{keys.length}</Badge>
          </div>
          <Button variant="primary" onClick={() => setCreating(true)} disabled={loading}>
            <Plus className="w-3.5 h-3.5" />
            {t("view.api_credentials.create_title", "Neuen Archon-Token erzeugen")}
          </Button>
        </CardHeader>

        {loading ? (
          <div className="p-4 space-y-2">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-5/6" />
          </div>
        ) : keys.length === 0 ? (
          <EmptyState
            icon={<KeyRound className="w-5 h-5" />}
            title={t("ui.system_settings.no_api_keys", "Noch keine API-Keys vorhanden")}
            description={t("ui.system_settings.api_keys_hint", "Erzeuge einen Token, um n8n oder Clients anzubinden.")}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)]/40">
                  {[
                    t("view.api_credentials.th_name", "Name"),
                    t("view.api_credentials.th_prefix", "Präfix (Maske)"),
                    t("view.api_credentials.th_scopes", "Scopes"),
                    t("view.api_credentials.th_rate", "Rate-Limit"),
                    t("view.api_credentials.th_last_used", "Letzte Nutzung"),
                    t("view.api_credentials.th_status", "Status"),
                  ].map((label) => (
                    <th
                      key={label}
                      className="py-2 px-3 text-xs font-mono font-sans! font-bold uppercase tracking-wide text-[var(--text-muted)] whitespace-nowrap"
                    >
                      {label}
                    </th>
                  ))}
                  <th className="py-2 px-3 text-xs font-mono font-sans! font-bold uppercase tracking-wide text-[var(--text-muted)] text-right">
                    {t("common.actions", "Aktionen")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {keys.map((key) => {
                  const busy = busyId === key.key_id;
                  return (
                    <tr
                      key={key.key_id}
                      className={cn(
                        "transition-colors hover:bg-[var(--surface-muted)]/30",
                        !key.is_active && "opacity-60",
                      )}
                    >
                      <td className="py-2 px-3">
                        <p className="text-xs font-semibold text-[var(--text-primary)] select-text">
                          {key.name}
                        </p>
                        <p
                          className="text-xs font-mono font-sans! text-[var(--text-muted)] select-text"
                          title={key.key_id}
                        >
                          {shortKeyId(key.key_id)}
                        </p>
                      </td>
                      <td className="py-2 px-3 text-xs font-mono font-sans! text-[var(--text-secondary)] select-text whitespace-nowrap">
                        {key.key_prefix}
                      </td>
                      <td className="py-2 px-3">
                        <div className="flex flex-wrap gap-1 max-w-[16rem]">
                          {(key.scopes ?? []).map((scope) => (
                            <Badge
                              key={scope}
                              tone={scopeTone(scope)}
                              className="text-xs select-text"
                            >
                              {scope}
                            </Badge>
                          ))}
                          {(key.scopes ?? []).length === 0 && (
                            <span className="text-xs text-[var(--text-muted)]">—</span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-xs font-mono font-sans! text-[var(--text-muted)] whitespace-nowrap">
                        {key.rate_limit_rpm || "∞"} / min
                        <br />
                        {key.rate_limit_rpd || "∞"} / d
                      </td>
                      <td className="py-2 px-3 text-xs font-mono font-sans! text-[var(--text-muted)] whitespace-nowrap">
                        {key.last_used_at
                          ? new Date(key.last_used_at).toLocaleString(undefined, {
                              dateStyle: "short",
                              timeStyle: "short",
                            })
                          : t("ui.system_settings.never", "Nie")}
                      </td>
                      <td className="py-2 px-3">
                        {key.is_active ? (
                          <Badge tone="success" className="text-xs">
                            {t("ui.system_settings.status_active_upper", "AKTIV")}
                          </Badge>
                        ) : (
                          <Badge tone="neutral" className="text-xs">
                            {t("view.api_credentials.status_revoked", "WIDERRUFEN")}
                          </Badge>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            size="xs"
                            variant="secondary"
                            disabled={!key.is_active || busy}
                            onClick={() => setPending({ kind: "rotate", key })}
                            title={t("view.api_credentials.rotate_title", "Neuen Token für diesen Key ausstellen")}
                          >
                            {busy ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <RefreshCw className="w-3 h-3" />
                            )}
                            {t("view.api_credentials.rotate", "Rotieren")}
                          </Button>
                          <Button
                            size="xs"
                            variant="ghost"
                            disabled={!key.is_active || busy}
                            onClick={() => setPending({ kind: "revoke", key })}
                            className="text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                            title={t("view.api_credentials.revoke_title", "Key unwiderruflich sperren")}
                          >
                            <ShieldOff className="w-3 h-3" />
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

        {scopes.length > 0 && (
          <div className="px-4 py-2 border-t border-[var(--border-subtle)] bg-[var(--surface-muted)]/20">
            <p className="text-xs font-mono font-sans! font-bold uppercase tracking-wide text-[var(--text-muted)] mb-1">
              {t("view.api_credentials.scope_catalog", "Scope-Katalog")}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-1 text-xs text-[var(--text-muted)] select-text">
              {scopes.map((entry) => (
                <div key={entry.scope} className="flex items-start gap-1.5">
                  <Badge tone={scopeTone(entry.scope)} className="text-xs shrink-0">
                    {entry.scope}
                  </Badge>
                  <span className="leading-snug">{entry.description}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      {pending && (
        <ConfirmDialog
          open
          tone={pending.kind === "revoke" ? "danger" : "default"}
          title={
            pending.kind === "revoke"
              ? t("view.api_credentials.revoke_confirm_title", "Token widerrufen?")
              : t("view.api_credentials.rotate_confirm_title", "Token rotieren?")
          }
          description={
            pending.kind === "revoke"
              ? t(
                  "ui.system_settings.revoke_confirm",
                  'Möchtest du den API-Key "{name}" wirklich unwiderruflich sperren? Bereits angebundene Dienste (n8n, Telegram) haben danach keinen Zugriff mehr.',
                  { name: pending.key.name },
                )
              : t(
                  "view.api_credentials.rotate_confirm_body",
                  'Der bisherige Token von "{name}" wird sofort ungültig. Angebundene Dienste müssen den neuen Token erhalten.',
                  { name: pending.key.name },
                )
          }
          confirmLabel={
            pending.kind === "revoke"
              ? t("ui.system_settings.state_revoke", "Widerrufen")
              : t("view.api_credentials.rotate", "Rotieren")
          }
          loading={busyId === pending.key.key_id}
          onClose={() => setPending(null)}
          onConfirm={() => {
            if (pending.kind === "revoke") void runRevoke(pending.key);
            else void runRotate(pending.key);
          }}
        />
      )}

      {creating && (
        <CreateKeyModal
          t={t}
          scopes={scopes}
          onSubmit={runCreate}
          onClose={() => setCreating(false)}
        />
      )}
    </div>
  );
}
