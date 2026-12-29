/**
 * ProfileMarketplaceTab — Marktplatz (Paket 5c): Templates + Skills aus den
 * echten `/api/marketplace/*`-Endpunkten (Suche mit 300-ms-Debounce),
 * Skill-Zuweisung über den 5a-Assign-Hook, Template-Recruit mit
 * ehrlicher 422-Grenze (`negative_scope_required` — Backend-Guard bleibt
 * unverändert; neue Profile sind damit aktuell nicht rekrutierbar).
 */
import { useEffect, useState } from "react";
import { Plus, Search, UserPlus } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Button, Chip, EmptyState, Hint, Input, ListRow, Pane, Select, Skeleton, Tabs } from "@/components/ui";
import { describeError } from "@/views/profiles/errors";
import { ErrorBanner } from "@/views/profiles/Feedback";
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
  agentName,
  profileSkills,
  busy,
  t,
  onAssignSkill,
  onRecruited,
}: {
  profileId: string | null;
  agentName: string;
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
          ? `„${newId}“ ist jetzt im Kader.`
          : "Der neue Agent ist jetzt im Kader.",
      );
      onRecruited();
    } catch (e) {
      const described = describeError(e);
      if (described.code === "negative_scope_required" || described.message.includes("negative_scope")) {
        setRecruitError(
          "Neue Agenten lassen sich gerade nicht einstellen: Der Server verlangt für jeden Agenten eine Zeile „Grenzen“ und kennt für diese Vorlage noch keine. Es wurde nichts angelegt.",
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

  const assigned = Boolean(selected && profileSkills.includes(selected.id));
  const preview = mode === "templates" ? selected?.systemPrompt : selected?.codePreview;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs
          aria-label={t("view.agent_profiles.mp_mode", "Marktplatz")}
          items={[
            { id: "templates", label: "Talent-Vorlagen" },
            { id: "skills", label: "Skills" },
          ]}
          value={mode}
          onChange={(next) => {
            setMode(next);
            setSelected(null);
          }}
        />
        <span className="w-56">
          <Select className="w-full" value={sourceValue} onChange={(e) => setSource(e.target.value)} aria-label={t("view.agent_profiles.mp_source", "Quelle")}>
            {sources.length === 0 && <option value={sourceValue}>{sourceValue}</option>}
            {sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name || s.id}
              </option>
            ))}
          </Select>
        </span>
        <div className="min-w-[180px] flex-1">
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Suchen" aria-label="Marktplatz durchsuchen" leadingIcon={<Search className="h-4 w-4" />} />
        </div>
      </div>

      {market.notConfigured ? <Hint tone="warn">Der Marktplatz ist auf diesem Server nicht eingerichtet.</Hint> : null}
      {market.error ? <ErrorBanner error={market.error} t={t} title="Der Marktplatz ist nicht erreichbar" onDismiss={market.clearError} /> : null}

      <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
        <div className="min-h-0 space-y-1.5 lg:overflow-y-auto lg:pr-1">
          {market.loading && list.length === 0 ? (
            <Skeleton className="h-32 w-full" />
          ) : list.length === 0 ? (
            <EmptyState title="Nichts gefunden" description="Wähle eine andere Quelle oder ändere die Suche." />
          ) : (
            list.map((item) => (
              <ListRow
                key={item.id}
                selected={selected?.id === item.id}
                onClick={() => void (mode === "templates" ? pickTemplate(item) : pickSkill(item))}
                title={item.name || item.id}
                sub={[item.category, item.description].filter(Boolean).join(" · ")}
                trail={mode === "skills" && profileSkills.includes(item.id) ? <Chip tone="ok">Zugewiesen</Chip> : null}
              />
            ))
          )}
        </div>

        <div className="min-h-0 lg:overflow-y-auto lg:pr-1">
          {!selected ? (
            <Pane className="p-4 text-[13px] text-[var(--ds-text-muted)]">Wähle links einen Eintrag, um ihn anzusehen.</Pane>
          ) : (
            <Pane className="space-y-3 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[15px] font-semibold">{selected.name || selected.id}</h2>
                {selected.category ? <Chip>{selected.category}</Chip> : null}
              </div>
              {selected.description ? <p className="text-[13.5px] leading-relaxed">{selected.description}</p> : null}
              {selected.skills?.length ? <p className="text-[13px] text-[var(--ds-text-muted)]">Bringt mit: {selected.skills.join(", ")}</p> : null}
              {preview ? (
                <pre className="max-h-64 overflow-auto rounded-[10px] bg-[var(--ds-bg-subtle)] p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap select-text">{preview}</pre>
              ) : null}
              <div className="space-y-2.5 border-t border-[var(--ds-border)] pt-3">
                <h3 className="text-[13px] font-semibold">Was möchtest du damit tun?</h3>
                {mode === "templates" ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="min-w-[180px] flex-1">
                        <Input
                          value={recruitName}
                          onChange={(e) => setRecruitName(e.target.value)}
                          placeholder={`Name, sonst „${selected.name || selected.id}“`}
                          aria-label="Name des neuen Agenten"
                          disabled={recruitBusy}
                        />
                      </div>
                      <Button variant="primary" disabled={recruitBusy} onClick={() => void recruit()}>
                        <UserPlus className="h-4 w-4" />
                        Als neuen Agenten einstellen
                      </Button>
                    </div>
                    <p className="text-xs text-[var(--ds-text-muted)]">Legt einen weiteren Agenten im Kader an. {agentName} bleibt unverändert.</p>
                  </>
                ) : (
                  <>
                    <Button variant="primary" disabled={busy || !profileId || assigned} onClick={() => profileId && onAssignSkill(profileId, selected.id)}>
                      <Plus className="h-4 w-4" />
                      {assigned ? `${agentName} hat diesen Skill` : `${agentName} zuweisen`}
                    </Button>
                    <p className="text-xs text-[var(--ds-text-muted)]">Der Skill steht danach im Reiter Fähigkeiten und lässt sich dort wieder entfernen.</p>
                  </>
                )}
                {recruitError ? <Hint tone="bad">{recruitError}</Hint> : null}
                {recruitNotice ? <Hint tone="ok">{recruitNotice}</Hint> : null}
              </div>
            </Pane>
          )}
        </div>
      </div>
    </div>
  );
}
