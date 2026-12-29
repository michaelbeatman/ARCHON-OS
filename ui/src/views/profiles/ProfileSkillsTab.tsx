/**
 * ProfileSkillsTab — Fähigkeiten (Paket 5a): zugewiesene Skills, Katalog +
 * Inspektor mit echtem Assign (`POST /api/marketplace/skills/assign`) und
 * Tools zuweisen/entziehen (Voll-Payload-Save mit Owner-Gate).
 *
 * Ehrlich per Spec §2.4/§3.7: Skill ohne `SKILL.md` → 404-Hinweis im
 * Inspektor statt erfundener Spezifikation; Assign-422
 * (`skills_unresolved`/`unknown_profile`) und 500 (evtl. bereits
 * persistiert) werden differenziert angezeigt (Hook `assignSkill`).
 */
import { useMemo, useState } from "react";
import { Ban, Check, Minus, Plus, Search, Sparkles, Wrench, X } from "lucide-react";
import { Badge, Button, EmptyState, Input, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { AgentProfile } from "@/lib/api";
import { TOOL_CATALOG, type TFn } from "@/views/profiles/shared";
import { useSkillsCatalog } from "@/views/profiles/useSkillsCatalog";

export interface ProfileSkillsTabProps {
  profile: AgentProfile | null;
  busy: boolean;
  t: TFn;
  onAssignSkill: (profileId: string, skillName: string) => void;
  onPatchToolsSkills: (
    profile: AgentProfile,
    patch: { tools?: string[]; skills?: string[] },
  ) => void;
}

export function ProfileSkillsTab({ profile, busy, t, onAssignSkill, onPatchToolsSkills }: ProfileSkillsTabProps) {
  const catalog = useSkillsCatalog();
  const [query, setQuery] = useState("");
  const [toolQuery, setToolQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const assignedSkills = useMemo(() => (profile && Array.isArray(profile.skills) ? profile.skills : []), [profile]);
  const assignedTools = useMemo(() => (profile && Array.isArray(profile.tools) ? profile.tools : []), [profile]);

  const visibleSkills = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalog.skills;
    return catalog.skills.filter((s) =>
      [s.id, s.name, s.category, s.description, ...(s.tags ?? [])].filter(Boolean).join(" ").toLowerCase().includes(q),
    );
  }, [catalog.skills, query]);

  const visibleTools = useMemo(() => {
    const q = toolQuery.trim().toLowerCase();
    if (!q) return TOOL_CATALOG;
    return TOOL_CATALOG.filter((tool) => tool.id.toLowerCase().includes(q));
  }, [toolQuery]);

  if (!profile) {
    return (
      <EmptyState
        icon={<Sparkles className="h-5 w-5" />}
        title={t("view.agent_profiles.skills_no_profile", "Kein Profil ausgewählt")}
        description={t("view.agent_profiles.skills_no_profile_hint", "Wähle links ein Profil, um Fähigkeiten zu sehen und zuzuweisen.")}
      />
    );
  }

  const pickSkill = (id: string) => {
    setSelectedId(id);
    void catalog.loadDetail(id);
  };

  const toggleTool = (toolId: string) => {
    const has = assignedTools.includes(toolId);
    onPatchToolsSkills(profile, {
      tools: has ? assignedTools.filter((x) => x !== toolId) : [...assignedTools, toolId],
    });
  };

  const removeSkill = (skillId: string) => {
    onPatchToolsSkills(profile, { skills: assignedSkills.filter((x) => x !== skillId) });
  };

  const detail = catalog.detail;

  return (
    <div className="flex min-h-0 flex-col gap-3 overflow-hidden p-3 mt-8 h-[792px]">
      {/* Zugewiesene Skills */}
      <section className="shrink-0 max-h-[88px] space-y-1.5 overflow-y-auto pr-1" aria-label={t("view.agent_profiles.skills_assigned", "Zugewiesene Skills")}>
        <h3 className="font-bold uppercase tracking-wide text-[var(--text-muted)] text-[16px]/[1.3333]">
          {t("view.agent_profiles.skills_assigned", "Zugewiesene Skills")} ({assignedSkills.length})
        </h3>
        {assignedSkills.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">{t("ui.agent_profiles.skills_none", "Keine Fach-Skills zugeteilt.")}</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {assignedSkills.map((skillId) => (
              <span
                key={skillId}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--accent-soft)] px-2 py-0.5 text-xs font-medium text-[var(--text-primary)]"
              >
                {skillId}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => removeSkill(skillId)}
                  aria-label={`${t("ui.agent_profiles.skills_remove", "Entfernen skill")}: ${skillId}`}
                  className="cursor-pointer text-[var(--text-muted)] transition hover:text-[var(--status-danger)] disabled:opacity-40"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </section>

      {/* Katalog + Inspektor */}
      <section className="grid min-h-0 flex-1 gap-3 overflow-hidden lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]" aria-label={t("view.agent_profiles.skills_catalog", "Skill-Katalog")}>
        <div className="flex h-full min-h-0 flex-col gap-1.5 overflow-hidden">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("view.agent_profiles.skills_search_ph", "Skills durchsuchen …")}
              aria-label={t("view.agent_profiles.skills_search_ph", "Skills durchsuchen …")}
              className="pl-8"
            />
          </div>
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
            {catalog.loading ? (
              <Skeleton className="h-24 w-full" />
            ) : catalog.error ? (
              <p className="font-mono font-sans! rounded-[var(--radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2.5 py-2 text-xs text-[var(--ds-danger)] dark:text-[var(--ds-danger)]" role="alert">
                {catalog.error.message}
              </p>
            ) : visibleSkills.length === 0 ? (
              <EmptyState
                icon={<Sparkles className="h-5 w-5" />}
                title={t("view.agent_profiles.skills_empty", "Keine Skills gefunden")}
                description={t("view.agent_profiles.skills_empty_hint", "Der Katalog ist leer oder kein Treffer für die Suche.")}
              />
            ) : (
              visibleSkills.map((skill) => {
                const assigned = assignedSkills.includes(skill.id);
                const active = selectedId === skill.id;
                return (
                  <button
                    key={skill.id}
                    type="button"
                    onClick={() => pickSkill(skill.id)}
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
                        <span className="truncate text-xs font-semibold text-[var(--text-primary)]">{skill.name || skill.id}</span>
                        {assigned && (
                          <Badge tone="success">
                            <Check className="mr-0.5 h-2.5 w-2.5" /> {t("view.agent_profiles.skills_assigned_badge", "zugewiesen")}
                          </Badge>
                        )}
                      </span>
                      <span className="font-mono font-sans! block truncate text-xs text-[var(--text-muted)]">{skill.id}{skill.category ? ` · ${skill.category}` : ""}</span>
                      {skill.description && <span className="mt-0.5 line-clamp-2 block text-xs text-[var(--text-secondary)]">{skill.description}</span>}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="min-h-0 overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3 h-[472px]">
          {catalog.detailLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : catalog.detailNotWired ? (
            <div className="space-y-1.5" role="alert">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--status-warning)]">
                <Ban className="h-3.5 w-3.5" />
                {t("view.agent_profiles.skill_not_wired", "Skill nicht verdrahtet (404)")}
              </p>
              <p className="text-xs leading-snug text-[var(--text-secondary)]">
                {t(
                  "view.agent_profiles.skill_not_wired_hint",
                  "Dieser Skill ist deklariert, hat aber keine SKILL.md — es wird keine Ersatz-Spezifikation erfunden. Zuweisung über den Assign-Endpunkt würde mit 422 skills_unresolved abgelehnt.",
                )}
              </p>
            </div>
          ) : catalog.detailError ? (
            <p className="font-mono font-sans! text-xs text-[var(--ds-danger)] dark:text-[var(--ds-danger)]" role="alert">
              {catalog.detailError.message}
            </p>
          ) : detail ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-bold text-[var(--text-primary)]">{detail.name || detail.id}</span>
                {detail.category && <Badge tone="neutral">{detail.category}</Badge>}
                {assignedSkills.includes(detail.id) && <Badge tone="success">{t("view.agent_profiles.skills_assigned_badge", "zugewiesen")}</Badge>}
              </div>
              <p className="font-mono font-sans!  text-xs text-[var(--text-muted)]">{detail.id}{detail.filePath ? ` · ${detail.filePath}` : ""}</p>
              {!!detail.tags?.length && (
                <div className="flex flex-wrap gap-1">
                  {detail.tags.map((tag) => (
                    <Badge key={tag} tone="neutral">{tag}</Badge>
                  ))}
                </div>
              )}
              {detail.description && <p className="text-xs leading-snug text-[var(--text-secondary)]">{detail.description}</p>}
              {detail.content && (
                <pre className="font-mono font-sans! max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-[var(--radius-sm)] bg-[var(--surface-muted)] p-2 text-xs leading-relaxed text-[var(--text-secondary)] select-text">
                  {detail.content}
                </pre>
              )}
              <Button
                size="sm"
                variant="primary"
                disabled={busy || assignedSkills.includes(detail.id)}
                onClick={() => onAssignSkill(profile.id, detail.id)}
                title={t("view.agent_profiles.skills_assign_hint", "Über POST /api/marketplace/skills/assign (Verdrahtungs-Check + Pin-Refresh serverseitig).")}
              >
                <Plus className="h-3.5 w-3.5" />
                {assignedSkills.includes(detail.id)
                  ? t("view.agent_profiles.skills_already", "Bereits zugewiesen")
                  : t("view.agent_profiles.skills_assign", "Skill zuweisen")}
              </Button>
            </div>
          ) : (
            <p className="text-xs text-[var(--text-muted)]">
              {t("view.agent_profiles.skills_inspector_hint", "Skill links anklicken, um Details und Zuweisung zu sehen.")}
            </p>
          )}
        </div>
      </section>

      {/* Tools */}
      <section className="flex min-h-[175px] max-h-[36%] shrink-0 flex-col gap-2 overflow-hidden border-t border-[var(--border-subtle)] pt-3 -mt-10" aria-label={t("view.agent_profiles.tools_title", "Tools")}>
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">
            <Wrench className="h-3 w-3" />
            {t("view.agent_profiles.tools_title", "Tools")} ({assignedTools.length}/{TOOL_CATALOG.length})
          </h3>
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden />
            <Input
              value={toolQuery}
              onChange={(e) => setToolQuery(e.target.value)}
              placeholder={t("view.agent_profiles.tools_search_ph", "Tools durchsuchen …")}
              aria-label={t("view.agent_profiles.tools_search_ph", "Tools durchsuchen …")}
              className="pl-8"
            />
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          <div className="flex flex-wrap gap-1.5">
          {visibleTools.map((tool) => {
            const has = assignedTools.includes(tool.id);
            return (
              <span
                key={tool.id}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium",
                  has
                    ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]"
                    : "border-[var(--border-default)] bg-[var(--surface-card)] text-[var(--text-secondary)]",
                  tool.unavailable && "opacity-55",
                )}
              >
                {has ? <Check className="h-3 w-3" aria-hidden /> : null}
                <span className="font-mono font-sans! ">{tool.id}</span>
                {tool.unavailable && <Badge tone="warning">{t("view.agent_profiles.tool_unavailable", "nicht verfügbar")}</Badge>}
                <button
                  type="button"
                  disabled={busy || tool.unavailable}
                  onClick={() => toggleTool(tool.id)}
                  aria-label={has ? `${t("ui.agent_profiles.tool_remove", "Tool entfernen")}: ${tool.id}` : `${t("ui.agent_profiles.tool_add", "Tool hinzufügen")}: ${tool.id}`}
                  className="cursor-pointer text-[var(--text-muted)] transition hover:text-[var(--accent-primary)] disabled:opacity-40"
                >
                  {has ? <Minus className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                </button>
              </span>
            );
          })}
          </div>
        </div>
        <p className="shrink-0 text-xs text-[var(--text-muted)]">
          {t("view.agent_profiles.tools_gate_hint", "Neue Tool-Zuweisung löst serverseitig das Owner-Gate aus (Banner statt stiller Erfolg).")}
        </p>
      </section>
    </div>
  );
}
