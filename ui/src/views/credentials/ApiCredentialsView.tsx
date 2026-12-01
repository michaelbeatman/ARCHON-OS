import { useMemo, useState } from "react";
import { KeyRound, PlugZap, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { Badge, Card, type TabItem, Tabs } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { ErrorBanner } from "@/views/credentials/Feedback";
import { ProviderKeysPanel } from "@/views/credentials/ProviderKeysPanel";
import { ScopedKeysPanel } from "@/views/credentials/ScopedKeysPanel";
import { useCredentials } from "@/views/credentials/useCredentials";
import type { CredentialsSection } from "@/views/credentials/shared";

/**
 * API credentials — incoming scoped Archon tokens and outgoing LLM provider keys.
 *
 * Both halves hit admin-only routers (`require_admin_or_503`), so a 503 means
 * "no verified admin session" rather than an outage; that distinction is
 * rendered by `ErrorBanner` instead of a generic red box.
 */
export function ApiCredentialsView() {
  const { t } = useI18n();
  const [section, setSection] = useState<CredentialsSection>("keys");
  const creds = useCredentials();

  const activeKeys = useMemo(
    () => creds.keys.filter((entry) => entry.is_active).length,
    [creds.keys],
  );
  const configuredProviders = useMemo(
    () => creds.providerKeys.filter((entry) => entry.has_key).length,
    [creds.providerKeys],
  );

  const tabs = useMemo<ReadonlyArray<TabItem<CredentialsSection>>>(
    () => [
      {
        id: "keys",
        label: t("view.api_credentials.tab_keys", "Archon-Tokens"),
        title: t("view.api_credentials.keys_title", "Eingehende Archon-Tokens"),
        icon: <KeyRound className="w-3.5 h-3.5" />,
        badge: creds.keys.length,
      },
      {
        id: "providers",
        label: t("view.api_credentials.tab_providers", "Provider-Keys"),
        title: t("view.api_credentials.providers_title", "Ausgehende Provider-Keys"),
        icon: <PlugZap className="w-3.5 h-3.5" />,
        badge: configuredProviders,
      },
    ],
    [configuredProviders, creds.keys.length, t],
  );

  const authBroken =
    creds.keysError?.kind === "session" ||
    creds.keysError?.kind === "forbidden" ||
    creds.providerError?.kind === "session" ||
    creds.providerError?.kind === "forbidden";

  return (
    <div className="flex flex-col h-full min-h-0 gap-3">
      <Card className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-base font-bold tracking-tight text-[var(--text-primary)]">
              {t("view.api_credentials.title", "API-Credentials & Scopes")}
            </h1>
            <Badge tone={authBroken ? "warning" : "success"} className="text-[9.5px]">
              {authBroken ? (
                <ShieldAlert className="w-2.5 h-2.5" />
              ) : (
                <ShieldCheck className="w-2.5 h-2.5" />
              )}
              {authBroken
                ? t("view.api_credentials.admin_required", "Admin-Session erforderlich")
                : t("view.api_credentials.admin_ok", "Admin-Rechte aktiv")}
            </Badge>
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            {t(
              "view.api_credentials.subtitle",
              "Eingehende Archon-Tokens und ausgehende Provider-Keys — Anzeige ausschließlich als Maske.",
            )}
          </p>
          <p className="text-[10.5px] font-mono text-[var(--text-muted)] mt-1 select-text">
            {t("view.api_credentials.summary", "{active} von {total} Tokens aktiv · {providers} Provider konfiguriert", {
              active: activeKeys,
              total: creds.keys.length,
              providers: configuredProviders,
            })}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Tabs items={tabs} value={section} onChange={setSection} />
          <button
            type="button"
            onClick={() => void creds.reload(true)}
            disabled={creds.refreshing}
            title={t("common.refresh", "Aktualisieren")}
            className={cn(
              "inline-flex items-center gap-1.5 h-8 px-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-card)] text-xs font-medium text-[var(--text-primary)] transition-colors cursor-pointer",
              "hover:bg-[var(--surface-muted)] disabled:opacity-50 disabled:pointer-events-none",
            )}
          >
            <RefreshCw className={cn("w-3.5 h-3.5", creds.refreshing && "animate-spin")} />
            {t("common.refresh", "Aktualisieren")}
          </button>
        </div>
      </Card>

      <div className="flex-1 min-h-0 archon-scroll overflow-y-auto pb-4 space-y-3">
        {/* The legacy view had one shared error box; keeping the sources apart
            makes it clear whether tokens, providers or auth is the problem. */}
        <ErrorBanner
          error={creds.keysError}
          t={t}
          title={t("view.api_credentials.err_keys_title", "Archon-Tokens nicht verfügbar")}
        />
        <ErrorBanner
          error={creds.providerError}
          t={t}
          title={t("view.api_credentials.err_providers_title", "Provider-Keys nicht verfügbar")}
        />

        {section === "keys" ? (
          <ScopedKeysPanel
            t={t}
            keys={creds.keys}
            scopes={creds.scopes}
            loading={creds.loading}
            onCreate={creds.createKey}
            onRotate={creds.rotateKey}
            onRevoke={creds.revokeKey}
          />
        ) : (
          <ProviderKeysPanel
            t={t}
            providers={creds.providerKeys}
            loading={creds.loading}
            onSetKey={creds.setProviderKey}
            onRevokeKey={creds.revokeProviderKey}
            onSaveScope={creds.setOmniRouteScope}
          />
        )}
      </div>
    </div>
  );
}
