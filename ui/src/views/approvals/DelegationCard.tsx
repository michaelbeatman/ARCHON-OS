import { useCallback, useEffect, useState } from "react";
import { Plane, UserRoundCheck } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Select, Skeleton } from "@/components/ui";
import {
  apiFetch,
  type DelegationResponse,
  type DelegationSetResponse,
  type DelegationSettings,
} from "@/lib/api";
import { cn } from "@/lib/cn";
import {
  APPROVALS_API,
  DELEGATION_USER_ID,
  SUBSTITUTE_OPTIONS,
  classifyError,
  type ApprovalError,
  type TFn,
} from "@/views/approvals/shared";
import { ErrorBanner, FeedbackBanner } from "@/views/approvals/Feedback";

export interface DelegationCardProps {
  t: TFn;
  /** Called after a successful write so the audit chain can refresh. */
  onChanged: () => void;
}

function isActive(settings: DelegationSettings | null): boolean {
  const raw = settings?.is_active;
  return raw === true || raw === 1;
}

export function DelegationCard({ t, onChanged }: DelegationCardProps) {
  const [settings, setSettings] = useState<DelegationSettings | null>(null);
  const [actor, setActor] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<ApprovalError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [substituteId, setSubstituteId] = useState<string>(SUBSTITUTE_OPTIONS[0]?.id ?? "katharina");

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const data = await apiFetch<DelegationResponse>(
        `${APPROVALS_API}/delegation?user_id=${encodeURIComponent(DELEGATION_USER_ID)}`,
        { signal },
      );
      const next = data?.delegation ?? null;
      setSettings(next);
      setActor(data?.actor ?? null);
      if (next?.substitute_id) setSubstituteId(next.substitute_id);
      setError(null);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError(classifyError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const active = isActive(settings);
  const substituteName =
    SUBSTITUTE_OPTIONS.find((option) => option.id === substituteId)?.name ||
    settings?.substitute_name ||
    substituteId;

  const persist = useCallback(
    async (nextActive: boolean, nextSubstituteId: string) => {
      const option = SUBSTITUTE_OPTIONS.find((entry) => entry.id === nextSubstituteId);
      setSaving(true);
      setError(null);
      setNotice(null);
      try {
        const res = await apiFetch<DelegationSetResponse>(`${APPROVALS_API}/delegation`, {
          method: "POST",
          body: {
            user_id: DELEGATION_USER_ID,
            is_active: nextActive,
            substitute_id: nextSubstituteId,
            substitute_name: option?.name ?? nextSubstituteId,
          },
        });
        if (res?.result) setSettings(res.result);
        setNotice(
          nextActive
            ? t(
                "view.approval_policies.delegation_on",
                "Urlaubsmodus aktiv — Freigaben gehen an {name}.",
                { name: option?.name ?? nextSubstituteId },
              )
            : t("view.approval_policies.delegation_off", "Urlaubsmodus deaktiviert — Freigaben liegen wieder bei dir."),
        );
        await load();
        onChanged();
      } catch (err) {
        setError(classifyError(err));
      } finally {
        setSaving(false);
      }
    },
    [load, onChanged, t],
  );

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2 min-w-0">
          <Plane className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <CardTitle>{t("view.approval_policies.vacation_mode", "Urlaubsmodus")}</CardTitle>
        </div>
        <Badge tone={active ? "warning" : "neutral"} className="text-[9.5px] shrink-0">
          {active
            ? t("view.approval_policies.delegation_state_on", "Aktiv")
            : t("view.approval_policies.delegation_state_off", "Inaktiv")}
        </Badge>
      </CardHeader>

      <CardContent className="space-y-2.5">
        {error && <ErrorBanner error={error} t={t} />}
        {notice && (
          <FeedbackBanner
            tone={active ? "info" : "success"}
            title={t("view.approval_policies.delegation_notice_title", "Delegation aktualisiert")}
            message={notice}
          />
        )}

        {loading && !settings && (
          <div className="space-y-2">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        )}

        <p className="text-[10.5px] text-[var(--text-muted)] leading-snug">
          {t(
            "view.approval_policies.delegation_desc",
            "Bei aktiver Abwesenheit übernimmt die Vertretung alle offenen Freigaben samt 4-Augen-Prüfung.",
          )}
        </p>

        <div className="flex items-center gap-1.5">
          <Select
            value={substituteId}
            disabled={saving}
            onChange={(event) => setSubstituteId(event.target.value)}
            className="flex-1 min-w-0"
            aria-label={t("view.approval_policies.delegation_substitute", "Vertretung")}
          >
            {SUBSTITUTE_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {`i.V. ${option.name}`}
              </option>
            ))}
          </Select>
          <Button
            size="xs"
            variant={active ? "secondary" : "primary"}
            disabled={saving || loading}
            onClick={() => void persist(!active, substituteId)}
          >
            <UserRoundCheck className="w-3 h-3" />
            {saving
              ? t("view.approval_policies.saving", "Speichere…")
              : active
                ? t("view.approval_policies.delegation_disable", "Deaktivieren")
                : t("view.approval_policies.delegation_enable", "Aktivieren")}
          </Button>
        </div>

        <div
          className={cn(
            "rounded-[var(--radius-md)] border px-2.5 py-2 text-[10.5px] leading-snug select-text",
            active
              ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
              : "border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--text-muted)]",
          )}
        >
          {active
            ? t(
                "view.approval_policies.delegation_active_hint",
                "Vertretung aktiv: {name} · Konto {user}",
                { name: substituteName, user: settings?.user_id ?? DELEGATION_USER_ID },
              )
            : t(
                "view.approval_policies.delegation_inactive_hint",
                "Keine Vertretung aktiv · Konto {user}{actor}",
                {
                  user: settings?.user_id ?? DELEGATION_USER_ID,
                  actor: actor ? ` · Session ${actor}` : "",
                },
              )}
          {settings?.updated_at ? ` · ${settings.updated_at}` : ""}
        </div>
      </CardContent>
    </Card>
  );
}
