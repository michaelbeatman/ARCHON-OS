import { useCallback, useMemo, useState } from "react";
import { KeyRound, Loader2, X } from "lucide-react";
import { Badge, Button, Card, Input } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { ApiKeyCreateRequest, ApiKeyScopeDef } from "@/lib/api";
import {
  EMPTY_CREATE_DRAFT,
  SCOPE_ORDER,
  buildCreatePayload,
  scopeTone,
  validateCreateDraft,
  type CreateDraft,
  type CreateDraftProblem,
  type TFn,
} from "@/views/credentials/shared";

export interface CreateKeyModalProps {
  t: TFn;
  /** Live catalogue from `GET /keys/scopes`. */
  scopes: ApiKeyScopeDef[];
  onSubmit: (payload: ApiKeyCreateRequest) => Promise<void>;
  onClose: () => void;
}

const PROBLEM_KEYS: Record<Exclude<CreateDraftProblem, null>, { key: string; fallback: string }> = {
  name: { key: "ui.system_settings.name_required", fallback: "Bitte gib einen Namen oder Verwendungszweck an." },
  scopes: { key: "ui.system_settings.scope_required", fallback: "Bitte wähle mindestens eine Berechtigung (Scope) aus." },
  rpm: { key: "view.api_credentials.err_rpm", fallback: "Rate-Limit pro Minute muss zwischen 0 und 100000 liegen." },
  rpd: { key: "view.api_credentials.err_rpd", fallback: "Rate-Limit pro Tag muss zwischen 0 und 10000000 liegen." },
};

/** Create form for incoming Archon tokens — scope checkboxes, rate limits, name. */
export function CreateKeyModal({ t, scopes, onSubmit, onClose }: CreateKeyModalProps) {
  const [draft, setDraft] = useState<CreateDraft>(EMPTY_CREATE_DRAFT);
  const [problem, setProblem] = useState<CreateDraftProblem>(null);
  const [busy, setBusy] = useState<boolean>(false);

  /**
   * The live catalogue wins; while it is missing (or fails to load) the four
   * known scopes from `VALID_SCOPES` keep the form usable.
   */
  const options = useMemo<ApiKeyScopeDef[]>(() => {
    if (scopes.length > 0) return scopes;
    return SCOPE_ORDER.map((scope) => ({ scope, description: "" }));
  }, [scopes]);

  const toggleScope = useCallback((scope: string) => {
    setDraft((current) => {
      const next = current.scopes.includes(scope)
        ? current.scopes.filter((entry) => entry !== scope)
        : [...current.scopes, scope];
      return { ...current, scopes: next };
    });
    setProblem(null);
  }, []);

  const submit = useCallback(async () => {
    const invalid = validateCreateDraft(draft);
    if (invalid) {
      setProblem(invalid);
      return;
    }
    setBusy(true);
    try {
      await onSubmit(buildCreatePayload(draft));
      // The parent closes this modal on success (it swaps in the one-time panel).
    } catch {
      // Errors are surfaced by the caller via the shared ErrorBanner.
    } finally {
      setBusy(false);
    }
  }, [draft, onSubmit]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-key-title"
      className="fixed inset-0 z-50 flex items-start justify-center p-4 sm:p-8 overflow-y-auto bg-[var(--surface-canvas)]/80 backdrop-blur-sm"
    >
      <Card className="w-full max-w-xl my-auto shadow-[var(--shadow-lg)]">
        <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <KeyRound className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
            <h2
              id="create-key-title"
              className="text-sm font-semibold text-[var(--text-primary)] truncate"
            >
              {t("view.api_credentials.create_title", "Neuen Archon-Token erzeugen")}
            </h2>
          </div>
          <Button size="icon" variant="ghost" onClick={onClose} disabled={busy} aria-label={t("common.close", "Schließen")}>
            <X className="w-4 h-4" />
          </Button>
        </div>

        <div className="p-4 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="create-key-name"
              className="text-[11px] font-semibold text-[var(--text-secondary)]"
            >
              {t("view.api_credentials.field_name", "Name / Verwendungszweck")}
            </label>
            <Input
              id="create-key-name"
              value={draft.name}
              maxLength={120}
              autoFocus
              placeholder={t("view.api_credentials.ph_name", "z. B. n8n Automation")}
              onChange={(event) => {
                setDraft((current) => ({ ...current, name: event.target.value }));
                setProblem(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") void submit();
              }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="create-key-rpm"
                className="text-[11px] font-semibold text-[var(--text-secondary)]"
              >
                {t("view.api_credentials.field_rpm", "Rate-Limit / Minute")}
              </label>
              <Input
                id="create-key-rpm"
                type="number"
                min={0}
                max={100000}
                value={draft.rpm}
                onChange={(event) => {
                  setDraft((current) => ({ ...current, rpm: event.target.value }));
                  setProblem(null);
                }}
              />
              <p className="text-[10.5px] text-[var(--text-muted)]">
                {t("view.api_credentials.field_rpm_hint", "0 = unbegrenzt (∞)")}
              </p>
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="create-key-rpd"
                className="text-[11px] font-semibold text-[var(--text-secondary)]"
              >
                {t("view.api_credentials.field_rpd", "Rate-Limit / Tag")}
              </label>
              <Input
                id="create-key-rpd"
                type="number"
                min={0}
                max={10000000}
                value={draft.rpd}
                onChange={(event) => {
                  setDraft((current) => ({ ...current, rpd: event.target.value }));
                  setProblem(null);
                }}
              />
              <p className="text-[10.5px] text-[var(--text-muted)]">
                {t("view.api_credentials.field_rpd_hint", "0 = unbegrenzt (∞)")}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                {t("view.api_credentials.field_scopes", "Berechtigungen (Scopes)")}
              </span>
              <Badge tone={draft.scopes.length > 0 ? "accent" : "neutral"}>
                {draft.scopes.length}
              </Badge>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {options.map((option) => {
                const checked = draft.scopes.includes(option.scope);
                return (
                  <label
                    key={option.scope}
                    className={cn(
                      "flex items-start gap-2 p-2 rounded-[var(--radius-md)] border cursor-pointer transition-colors",
                      checked
                        ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
                        : "border-[var(--border-subtle)] bg-[var(--surface-muted)] hover:border-[var(--border-strong)]",
                    )}
                  >
                    <input
                      type="checkbox"
                      className="mt-0.5 accent-[var(--accent-primary)]"
                      checked={checked}
                      onChange={() => toggleScope(option.scope)}
                    />
                    <span className="min-w-0">
                      <Badge tone={scopeTone(option.scope)} className="text-[10px] select-text">
                        {option.scope}
                      </Badge>
                      {option.description && (
                        <span className="block text-[10.5px] text-[var(--text-muted)] mt-1 leading-snug">
                          {option.description}
                        </span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {problem && (
            <p role="alert" className="text-[11px] font-medium text-[var(--status-danger)]">
              {t(PROBLEM_KEYS[problem].key, PROBLEM_KEYS[problem].fallback)}
            </p>
          )}
        </div>

        <div className="px-4 py-3 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {t("common.cancel", "Abbrechen")}
          </Button>
          <Button variant="primary" onClick={() => void submit()} disabled={busy}>
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
            {t("view.api_credentials.create_submit", "Token erzeugen")}
          </Button>
        </div>
      </Card>
    </div>
  );
}
