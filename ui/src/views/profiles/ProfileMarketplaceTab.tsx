/**
 * ProfileMarketplaceTab — Marktplatz (Paket 5c): Templates + Skills aus den
 * echten `/api/marketplace/*`-Endpunkten (Suche mit 300-ms-Debounce),
 * Skill-Zuweisung über den 5a-Assign-Hook, Template-Recruit mit
 * ehrlicher 422-Grenze (`negative_scope_required` — Backend-Guard bleibt
 * unverändert; neue Profile sind damit aktuell nicht rekrutierbar).
 */
import { useEffect, useState } from "react";
import { Check, Plus, Search, Sparkles, UserPlus } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Badge, Button, EmptyState, Input, Select, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { describeError } from "@/views/profiles/errors";
import { Banner, ErrorBanner } from "@/views/profiles/Feedback";
import type { TFn } from "@/views/profiles/shared";
import { useMarketplace, type MarketItem } from "@/views/profiles/useMarketplace";

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const to = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(to);
  }, [value, ms]);
  return debounced;
}

export function ProfileMarketplaceTab({
  profileId,
  profileSkills,
  busy,
  t,
  onAssignSkill,
  onRecruited,
}: {
  profileId: string | null;
  profileSkills: readonly string[];
  busy: boolean;
  t: TFn;
  onAssignSkill: (profileId: string, skillName: string) => void;
  onRecruited: () => void;
}) {
  const market = useMarketplace();
  const [mode, setMode] = useState<"templates" | "skills">("templates");
  const [templateSource, setTemplateSource] = useState("fabric");
  const [skillSource, setSkillSource] = useState("realestate");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search, 300);
  const [selected, setSelected] = useState<MarketItem | null>(null);
  const [recruitName, setRecruitName] = useState("");
  const [recruitBusy, setRecruitBusy] = useState(false);
  const [recruitError, setRecruitError] = useState<string | null>(null);
  const [recruitNotice, setRecruitNotice] = useState<string | null>(null);

  useEffect(() => {
    if (market.templateSources.length && !market.templateSources.some((s) => s.id === templateSource)) {
      setTemplateSource(market.templateSources[0]?.id ?? templateSource);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [market.templateSources]);

  useEffect(() => {
    if (market.skillSources.length && !market.skillSources.some((s) => s.id === skillSource)) {
      setSkillSource(market.skillSources[0]?.id ?? skillSource);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [market.skillSources]);

  useEffect(() => {
    if (mode === "templates") void market.loadTemplates(templateSource, debouncedSearch);
    else void market.loadSkills(skillSource, debouncedSearch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, templateSource, skillSource, debouncedSearch]);

  const pickTemplate = async (item: MarketItem) => {
    setSelected(item);
    const detail = await market.loadTemplateDetail(templateSource, item.id);
    if (detail) setSelected(detail);
  };

  const pickSkill = async (item: MarketItem) => {
    setSelected(item);
    const detail = await market.loadSkillDetail(skillSource, item.id);
    if (detail) setSelected(detail);
  };

  const recruit = async () => {
    if (!selected || recruitBusy) return;
    setRecruitBusy(true);
    setRecruitError(null);
    setRecruitNotice(null);
    try {
      const res = await apiFetch<{ status?: string; profile?: { id?: string } }>("/api/marketplace/recruit", {
        method: "POST",
        body: {
          source: templateSource,
          template_id: selected.id,
          ...(recruitName.trim() ? { name: recruitName.trim() } : {}),
        },
        timeoutMs: 60_000,
      });
      const newId = res?.profile?.id;
      setRecruitNotice(
        newId
          ? `Profil „${newId}“ rekrutiert — Kaderliste wurde neu geladen.`
          : "Rekrutierung vom Server bestätigt — Kaderliste wurde neu geladen.",
      );
      onRecruited();
    } catch (e) {
      const described = describeError(e);
      if (described.code === "negative_scope_required" || described.message.includes("negative_scope")) {
        setRecruitError(
          "422 negative_scope_required: Neue Profile können aktuell nicht rekrutiert werden — der Backend-Guard verlangt ein bereits existierendes Zielprofil mit Negative-Scope. Das ist eine bewusste Backend-Grenze (kein UI-Fehler).",
        );
      } else {
        setRecruitError(described.message);
      }
    } finally {
      setRecruitBusy(false);
    }
  };

  const list = mode === "templates" ? market.templates : market.skills;
  const sources = mode === "templates" ? market.templateSources : market.skillSources;
  const sourceValue = mode === "templates" ? templateSource : skillSource;
  const setSource = mode === "templates" ? setTemplateSource : setSkillSource;

  return (
    <div className="flex min-h-0 flex-col gap-3 overflow-y-auto p-3 mt-8 h-[792px]">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1" role="group" aria-label={t("view.agent_profiles.mp_mode", "Marktplatz-Modus")}>
          {(["templates", "skills"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => {
                setMode(m);
                setSelected(null);
              }}
              className={cn(
                "cursor-pointer rounded-[var(--radius-md)] border px-2.5 py-1 text-xs font-semibold transition",
                mode === m
                  ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                  : "border-[var(--border-default)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]",
              )}
            >
              {m === "templates" ? t("view.agent_profiles.mp_templates", "Talent-Vorlagen") : t("view.agent_profiles.mp_skills", "Skills")}
            </button>
          ))}
        </span>
        <Select value={sourceValue} onChange={(e) => setSource(e.target.value)} aria-label={t("view.agent_profiles.mp_source", "Quelle")} className="max-w-[240px]">
          {sources.length === 0 && <option value={sourceValue}>{sourceValue}</option>}
          {sources.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name || s.id}
            </option>
          ))}
        </Select>
        <div className="relative min-w-[180px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("view.agent_profiles.mp_search_ph", "Suchen …")}
            aria-label={t("view.agent_profiles.mp_search_ph", "Suchen …")}
            className="pl-8"
          />
        </div>
      </div>

      {market.notConfigured && (
        <div role="alert" className="font-mono font-sans! rounded-[var(--radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2 text-xs text-[var(--ds-warning)] dark:text-[var(--ds-warning)]">
          {t("view.agent_profiles.mp_not_configured", "Marktplatz-Backend nicht konfiguriert (503 not_configured) — repo_sync/skill_marketplace nicht importierbar.")}
        </div>
      )}
      {market.error && (
        <ErrorBanner error={market.error} t={t} title={t("view.agent_profiles.mp_error", "Marktplatz nicht erreichbar")} onDismiss={market.clearError} />
      )}
      {recruitError && (
        <p className="font-mono font-sans! rounded-[var(--radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2 text-xs text-[var(--ds-danger)] dark:text-[var(--ds-danger)]" role="alert">
          {recruitError}
        </p>
      )}
      {recruitNotice && <Banner tone="success" title={recruitNotice} onDismiss={() => setRecruitNotice(null)} />}

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-2">
        <div className="min-h-0 space-y-1 overflow-y-auto pr-1">
          {market.loading && list.length === 0 ? (
            <Skeleton className="h-32 w-full" />
          ) : list.length === 0 ? (
            <EmptyState
              icon={mode === "templates" ? <UserPlus className="h-5 w-5" /> : <Sparkles className="h-5 w-5" />}
              title={t("view.agent_profiles.mp_empty", "Keine Einträge gefunden")}
              description={t("view.agent_profiles.mp_empty_hint", "Quelle wechseln oder Suche anpassen.")}
            />
          ) : (
            list.map((item) => {
              const assigned = mode === "skills" && profileSkills.includes(item.id);
              const active = selected?.id === item.id && (mode === "templates" ? true : true);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void (mode === "templates" ? pickTemplate(item) : pickSkill(item))}
                  aria-pressed={active}
                  className={cn(
                    "flex w-full cursor-pointer items-start justify-between gap-2 rounded-[var(--radius-md)] border px-2.5 py-2 text-left transition",
                    active
                      ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
                      : "border-[var(--border-subtle)] bg-[var(--surface-card)] hover:border-[var(--border-strong)]",
                  )}
                >
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-[var(--text-primary)]">{item.name || item.id}</span>
                      {assigned && (
                        <Badge tone="success">
                          <Check className="mr-0.5 h-2.5 w-2.5" />
                          {t("view.agent_profiles.skills_assigned_badge", "zugewiesen")}
                        </Badge>
                      )}
                    </span>
                    <span className="font-mono font-sans! block truncate text-xs text-[var(--text-muted)]">
                      {item.id}
                      {item.category ? ` · ${item.category}` : ""}
                    </span>
                    {item.description && <span className="mt-0.5 line-clamp-2 block text-xs text-[var(--text-secondary)]">{item.description}</span>}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="min-h-0 overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3">
          {!selected ? (
            <p className="text-xs text-[var(--text-muted)]">
              {t("view.agent_profiles.mp_detail_hint", "Eintrag links anklicken, um Details zu sehen.")}
            </p>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-bold text-[var(--text-primary)]">{selected.name || selected.id}</span>
                {selected.category && <Badge tone="neutral">{selected.category}</Badge>}
              </div>
              <p className="font-mono font-sans!  text-xs text-[var(--text-muted)]">{selected.id}</p>
              {selected.description && <p className="text-xs leading-snug text-[var(--text-secondary)]">{selected.description}</p>}
              {mode === "templates" && selected.systemPrompt && (
                <pre className="font-mono font-sans! max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-[var(--radius-sm)] bg-[var(--surface-muted)] p-2 text-xs leading-relaxed text-[var(--text-secondary)] select-text">
                  {selected.systemPrompt}
                </pre>
              )}
              {mode === "skills" && selected.codePreview && (
                <pre className="font-mono font-sans! max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-[var(--radius-sm)] bg-[var(--surface-muted)] p-2 text-xs leading-relaxed text-[var(--text-secondary)] select-text">
                  {selected.codePreview}
                </pre>
              )}
              {mode === "templates" ? (
                <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2">
                  <label className="block text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">
                    {t("view.agent_profiles.mp_recruit_name", "Profilname (optional)")}
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Input value={recruitName} onChange={(e) => setRecruitName(e.target.value)} placeholder={selected.name || selected.id} className="max-w-[240px]" disabled={recruitBusy} />
                    <Button size="sm" variant="primary" disabled={recruitBusy} onClick={() => void recruit()}>
                      <UserPlus className="h-3.5 w-3.5" />
                      {t("view.agent_profiles.mp_recruit_btn", "Profil rekrutieren")}
                    </Button>
                  </div>
                  <p className="text-xs leading-snug text-[var(--text-muted)]">
                    {t(
                      "view.agent_profiles.mp_recruit_hint",
                      "Backend-Guard: neue Profile scheitern aktuell an negative_scope_required (422) — Rekrutieren gelingt nur auf Bestandsprofile. Der Guard bleibt unverändert.",
                    )}
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2">
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={busy || !profileId || profileSkills.includes(selected.id)}
                    onClick={() => profileId && onAssignSkill(profileId, selected.id)}
                    title={t("view.agent_profiles.mp_assign_hint", "POST /api/marketplace/skills/assign {profile_id, skill_name}")}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {profileSkills.includes(selected.id)
                      ? t("view.agent_profiles.skills_already", "Bereits zugewiesen")
                      : t("view.agent_profiles.mp_assign_btn", "Diesem Agenten zuweisen")}
                  </Button>
                  {!profileId && (
                    <p className="text-xs text-[var(--text-muted)]">{t("view.agent_profiles.mp_assign_blocked", "Kein Profil gewählt — Zuweisung blockiert.")}</p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
