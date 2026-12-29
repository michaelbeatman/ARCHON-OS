import { useMemo, useState } from "react";
import { Check, Search } from "lucide-react";
import { Hint, Input, ListRow, Select, Skeleton, Tabs, TextLink } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { AgentProfile } from "@/lib/api";
import { SkillDetail } from "@/views/profiles/SkillDetail";
import { TOOL_CATALOG } from "@/views/profiles/shared";
import { useSkillsCatalog, type SkillDef } from "@/views/profiles/useSkillsCatalog";

export interface ProfileSkillsTabProps {
  profile: AgentProfile | null;
  busy: boolean;
  onAssignSkill: (profileId: string, skillName: string) => void;
  onPatchToolsSkills: (profile: AgentProfile, patch: { tools?: string[]; skills?: string[] }) => void;
}

const PAGE = 60;

/** Reiter „Fähigkeiten“: Skills links, der gewählte Skill und die Tools rechts. */
export function ProfileSkillsTab({ profile, busy, onAssignSkill, onPatchToolsSkills }: ProfileSkillsTabProps) {
  const catalog = useSkillsCatalog();
  const [scope, setScope] = useState<"assigned" | "all">("assigned");
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [toolQuery, setToolQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const skills = useMemo(() => (Array.isArray(profile?.skills) ? profile.skills : []), [profile]);
  const tools = Array.isArray(profile?.tools) ? profile.tools : [];

  const { rows, categories, total } = useMemo(() => {
    const known = new Map(catalog.skills.map((skill) => [skill.id, skill]));
    // Zugewiesene Skills ohne Katalogeintrag bleiben sichtbar, damit man sie entfernen kann.
    const own: SkillDef[] = skills.map((id) => known.get(id) ?? { id });
    const source = scope === "assigned" ? own : catalog.skills;
    const q = query.trim().toLowerCase();
    return {
      total: catalog.skills.length,
      categories: [...new Set(source.map((skill) => skill.category ?? "").filter(Boolean))].sort((a, b) => a.localeCompare(b, "de")),
      rows: source.filter(
        (skill) =>
          (!category || skill.category === category) &&
          (!q || [skill.id, skill.name, skill.category, skill.description, ...(skill.tags ?? [])].join(" ").toLowerCase().includes(q)),
      ),
    };
  }, [catalog.skills, category, query, scope, skills]);

  if (!profile) return null;

  const pick = (id: string) => {
    setSelectedId(id);
    void catalog.loadDetail(id);
  };
  const visibleTools = TOOL_CATALOG.filter((tool) => tool.id.includes(toolQuery.trim().toLowerCase())).sort(
    (a, b) => Number(tools.includes(b.id)) - Number(tools.includes(a.id)),
  );

  return (
    <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
      <section className="flex min-h-[320px] flex-col gap-2.5" aria-label="Skills">
        <div className="flex items-center gap-2">
          <h2 className="text-[14px] font-semibold">Skills</h2>
          <Tabs
            className="ml-auto"
            aria-label="Welche Skills"
            items={[
              { id: "assigned", label: `Zugewiesen ${skills.length}` },
              { id: "all", label: `Alle ${total}` },
            ]}
            value={scope}
            onChange={(next) => {
              setScope(next);
              setCategory("");
              setLimit(PAGE);
            }}
          />
        </div>
        <div className="flex gap-2">
          <div className="min-w-0 flex-1">
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Skills suchen" aria-label="Skills suchen" leadingIcon={<Search className="h-4 w-4" />} />
          </div>
          <div className="w-44">
            <Select className="w-full" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Kategorie">
              <option value="">Alle Kategorien</option>
              {categories.map((entry) => (
                <option key={entry} value={entry}>
                  {entry}
                </option>
              ))}
            </Select>
          </div>
        </div>
        {catalog.error ? <Hint tone="bad">Der Skill-Katalog ist nicht erreichbar: {catalog.error.message}</Hint> : null}
        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1 pb-2">
          {catalog.loading && !catalog.skills.length ? <Skeleton className="h-24 w-full" /> : null}
          {!catalog.loading && !rows.length ? (
            <p className="py-8 text-center text-[13px] text-[var(--ds-text-muted)]">
              {scope === "assigned" && !skills.length ? "Noch keine Skills zugewiesen. Unter „Alle“ kannst du welche aussuchen." : "Kein Skill gefunden."}
            </p>
          ) : null}
          {rows.slice(0, limit).map((skill) => {
            const assigned = skills.includes(skill.id);
            return (
              <div key={skill.id} className="relative">
                <ListRow
                  selected={selectedId === skill.id}
                  onClick={() => pick(skill.id)}
                  title={skill.name || skill.id}
                  sub={[skill.category, skill.description].filter(Boolean).join(" · ") || "Nicht im Katalog"}
                  className="pr-24"
                />
                <TextLink
                  className="absolute top-1/2 right-3 -translate-y-1/2 disabled:opacity-50"
                  disabled={busy}
                  onClick={() =>
                    assigned
                      ? onPatchToolsSkills(profile, { skills: skills.filter((id) => id !== skill.id) })
                      : onAssignSkill(profile.id, skill.id)
                  }
                >
                  {assigned ? "Entfernen" : "Zuweisen"}
                </TextLink>
              </div>
            );
          })}
          {rows.length > limit ? (
            <TextLink className="w-full py-2" onClick={() => setLimit((n) => n + PAGE)}>
              Weitere {Math.min(PAGE, rows.length - limit)} von {rows.length} zeigen
            </TextLink>
          ) : null}
        </div>
      </section>

      <section className="min-h-0 space-y-4 lg:overflow-y-auto lg:pr-1" aria-label="Skill und Tools">
        <SkillDetail catalog={catalog} assigned={Boolean(selectedId && skills.includes(selectedId))} />
        <div className="space-y-2.5 pb-2">
          <div className="flex items-center gap-2">
            <h2 className="text-[14px] font-semibold">
              Tools{" "}
              <span className="font-normal text-[var(--ds-text-muted)]">
                {tools.length} von {TOOL_CATALOG.length}
              </span>
            </h2>
            <div className="ml-auto w-44">
              <Input value={toolQuery} onChange={(e) => setToolQuery(e.target.value)} placeholder="Tools suchen" aria-label="Tools suchen" leadingIcon={<Search className="h-4 w-4" />} />
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {visibleTools.map((tool) => {
              const has = tools.includes(tool.id);
              return (
                <button
                  key={tool.id}
                  type="button"
                  aria-pressed={has}
                  disabled={busy || (tool.unavailable && !has)}
                  title={tool.unavailable ? "Auf diesem Rechner nicht verfügbar" : has ? "Klicken zum Entfernen" : "Klicken zum Zuweisen"}
                  onClick={() => onPatchToolsSkills(profile, { tools: has ? tools.filter((id) => id !== tool.id) : [...tools, tool.id] })}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] px-2.5 py-1 text-[12.5px] disabled:cursor-not-allowed disabled:opacity-50",
                    has ? "bg-[var(--ds-text-primary)] font-medium text-[var(--ds-bg-page)]" : "bg-[var(--ds-bg-subtle)] text-[var(--ds-text-secondary)] hover:text-[var(--ds-text-primary)]",
                  )}
                >
                  {has ? <Check className="h-3.5 w-3.5" /> : null}
                  {tool.id}
                  {tool.unavailable ? " · nicht verfügbar" : null}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-[var(--ds-text-muted)]">Ein neues Tool braucht wie bisher deine Freigabe.</p>
        </div>
      </section>
    </div>
  );
}
