import { useCallback, useState } from "react";
import { Check, Copy, EyeOff, KeyRound, X } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { copyToClipboard, type TFn } from "@/views/credentials/shared";

export interface OneTimeSecretPanelProps {
  t: TFn;
  /** Plaintext token. Rendered in a readonly input, never persisted anywhere. */
  token: string;
  /** Short hint about what was created, e.g. the key name or "Rotation". */
  context?: string | null;
  onDismiss: () => void;
}

/**
 * One-time display of a fresh `archon_live_…` token.
 *
 * Hard rules baked into this component:
 * - the value lives only in the `token` prop and in the DOM input;
 * - it is never written to `localStorage`/`sessionStorage`, never logged, and
 *   never copied into another state variable;
 * - `autoComplete="off"` + `spellCheck={false}` keep the browser from caching
 *   or spell-checking it;
 * - dismissing clears it from the parent state immediately.
 */
export function OneTimeSecretPanel({ t, token, context, onDismiss }: OneTimeSecretPanelProps) {
  const [copied, setCopied] = useState<boolean>(false);
  const [copyFailed, setCopyFailed] = useState<boolean>(false);

  const handleCopy = useCallback(async () => {
    const ok = await copyToClipboard(token);
    setCopied(ok);
    setCopyFailed(!ok);
    if (ok) {
      window.setTimeout(() => setCopied(false), 2000);
    }
  }, [token]);

  return (
    <Card className="border-[var(--status-success-border)] bg-[var(--status-success-bg)] overflow-hidden">
      <div className="px-4 py-3 border-b border-[var(--status-success-border)] flex items-start justify-between gap-3">
        <div className="flex items-start gap-2 min-w-0">
          <EyeOff className="w-4 h-4 shrink-0 mt-0.5 text-[var(--status-success)]" />
          <div className="min-w-0">
            <p className="text-xs font-bold text-[var(--status-success)]">
              {t(
                "view.api_credentials.one_time_title",
                "Einmalanzeige — jetzt kopieren",
              )}
            </p>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              {t(
                "view.api_credentials.one_time_hint",
                "Der Klartext-Token wird nur hier gezeigt, nicht im Frontend-State gespeichert und nie geloggt. Nach dem Schließen ist er unwiederbringlich weg.",
              )}
            </p>
            {context && (
              <p className="text-xs font-mono font-sans! text-[var(--text-muted)] mt-1 select-text">
                {context}
              </p>
            )}
          </div>
        </div>
        <Button
          size="icon"
          variant="ghost"
          onClick={onDismiss}
          title={t("view.api_credentials.one_time_close", "Schließen und Token verwerfen")}
          aria-label={t("view.api_credentials.one_time_close", "Schließen und Token verwerfen")}
        >
          <X className="w-4 h-4" />
        </Button>
      </div>

      <div className="p-3 space-y-2">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <KeyRound className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
            <input
              type="text"
              readOnly
              value={token}
              onFocus={(event) => event.currentTarget.select()}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              aria-label={t("view.api_credentials.one_time_label", "Neuer API-Token")}
              className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-card)] pl-8 pr-3 text-xs font-mono font-sans! text-[var(--text-primary)] select-all focus:border-[var(--status-success)] focus:outline-none"
            />
          </div>
          <Button
            variant={copied ? "success" : "primary"}
            size="md"
            onClick={() => void handleCopy()}
            className="shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied
              ? t("ui.system_settings.copied", "Kopiert!")
              : t("view.api_credentials.one_time_copy", "Kopieren")}
          </Button>
        </div>

        {copyFailed && (
          <p className="text-xs text-[var(--status-warning)] select-text">
            {t(
              "view.api_credentials.one_time_copy_manual",
              "Zwischenablage nicht verfügbar — Token bitte manuell markieren und kopieren (Strg+C).",
            )}
          </p>
        )}

        <p className="text-xs text-[var(--text-muted)]">
          {t(
            "view.api_credentials.one_time_warning",
            "Bewahre den Token in einem Passwort-Manager auf. Bei Verlust hilft nur Rotieren.",
          )}
        </p>
      </div>
    </Card>
  );
}
