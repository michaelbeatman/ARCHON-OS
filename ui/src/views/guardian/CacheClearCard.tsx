import { useCallback, useState } from "react";
import { AlertTriangle, Trash2, X } from "lucide-react";
import { Button, Card, CardContent, CardHeader, CardTitle } from "@/components/ui";
import { apiFetch, type GuardianCacheClearResponse } from "@/lib/api";
import { cn } from "@/lib/cn";
import { ErrorBanner, FeedbackBanner, type FeedbackTone } from "@/views/guardian/Feedback";
import { GUARDIAN_API, classifyError, type GuardianError, type TFn } from "@/views/guardian/shared";

export interface CacheClearCardProps {
  t: TFn;
  /** Reloads `/config`+`/stats` after a successful clear. */
  onCleared: () => void;
}

interface ClearOutcome {
  tone: FeedbackTone;
  title: string;
  message: string;
}

/**
 * `POST /cache/clear` is admin-only and answers HTTP 200 even when nothing was
 * deleted — it distinguishes `success`, `not_configured` and `error` in the body.
 * So we inspect `status`/`cleared` instead of trusting `res.ok`.
 */
export function CacheClearCard({ t, onCleared }: CacheClearCardProps) {
  const [confirming, setConfirming] = useState<boolean>(false);
  const [clearing, setClearing] = useState<boolean>(false);
  const [error, setError] = useState<GuardianError | null>(null);
  const [outcome, setOutcome] = useState<ClearOutcome | null>(null);

  const run = useCallback(async () => {
    setClearing(true);
    setError(null);
    setOutcome(null);
    try {
      const res = await apiFetch<GuardianCacheClearResponse>(`${GUARDIAN_API}/cache/clear`, {
        method: "POST",
        body: {},
      });
      const status = res?.status ?? "success";
      if (res?.cleared) {
        setOutcome({
          tone: "success",
          title: t("ui.guardian.cache_cleared", "Cache geleert"),
          message: `${res.message || "—"}${res.files?.length ? ` · ${res.files.length} Datei(en)` : ""}`,
        });
        onCleared();
      } else if (status === "not_configured") {
        setOutcome({
          tone: "info",
          title: t("view.guardian.cache_none_title", "Kein Cache konfiguriert"),
          message: res?.message || t("view.guardian.cache_none", "Es existiert keine Cache-Datei."),
        });
      } else {
        setOutcome({
          tone: "danger",
          title: t("view.guardian.cache_failed_title", "Cache konnte nicht geleert werden"),
          message: res?.errors?.join(" · ") || res?.message || "—",
        });
      }
      setConfirming(false);
    } catch (err) {
      setError(classifyError(err));
      setConfirming(false);
    } finally {
      setClearing(false);
    }
  }, [onCleared, t]);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2 min-w-0">
          <Trash2 className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <CardTitle>{t("view.guardian.cache_clear_title", "Cache leeren")}</CardTitle>
        </div>
      </CardHeader>

      <CardContent className="space-y-2.5">
        {error && <ErrorBanner error={error} t={t} />}
        {outcome && (
          <FeedbackBanner tone={outcome.tone} title={outcome.title} message={outcome.message} />
        )}

        <p className="text-[10.5px] text-[var(--text-muted)] leading-snug">
          {t(
            "view.guardian.cache_desc",
            "Leert den Delegations- und Prompt-Cache. Der nächste Lauf baut ihn neu auf — das kostet zusätzliche Tokens.",
          )}
        </p>

        {!confirming ? (
          <Button size="xs" variant="danger" onClick={() => setConfirming(true)} disabled={clearing}>
            <Trash2 className="w-3 h-3" />
            {t("ui.guardian.clear_confirm_short", "Cache leeren")}
          </Button>
        ) : (
          <div
            className={cn(
              "rounded-[var(--radius-md)] border p-2.5 space-y-2",
              "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]",
            )}
          >
            <div className="flex items-start gap-1.5 text-[var(--status-danger)]">
              <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <p className="text-[11px] font-semibold leading-snug">
                {t(
                  "ui.guardian.clear_confirm",
                  "Möchtest du den Delegations- und Prompt-Cache wirklich leeren?",
                )}
              </p>
            </div>
            <div className="flex items-center justify-end gap-1.5">
              <Button size="xs" variant="ghost" onClick={() => setConfirming(false)} disabled={clearing}>
                <X className="w-3 h-3" />
                {t("view.guardian.cancel", "Abbrechen")}
              </Button>
              <Button size="xs" variant="danger" onClick={() => void run()} disabled={clearing}>
                <Trash2 className="w-3 h-3" />
                {clearing
                  ? t("view.guardian.clearing", "Leere…")
                  : t("view.guardian.cache_confirm_btn", "Endgültig leeren")}
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
