import { useMemo, type ReactNode } from "react";
import { GraduationCap, Loader2, Microscope, ShieldCheck, Sparkles, TrendingUp, Zap } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
import { EnginePicker } from "@/views/research/EnginePicker";
import type { ResearchProvider } from "@/lib/api";
import {
  DEFAULT_MODEL,
  DEFAULT_ROLE,
  DEPTH_MAX,
  DEPTH_MIN,
  PINNED_MODELS,
  PINNED_ROLES,
  PROFILES,
  type TFn,
} from "@/views/research/shared";

const PROFILE_ICONS: Record<string, ReactNode> = {
  deep: <ShieldCheck className="w-3.5 h-3.5" />,
  quick: <Zap className="w-3.5 h-3.5" />,
  academic: <GraduationCap className="w-3.5 h-3.5" />,
  market: <TrendingUp className="w-3.5 h-3.5" />,
};

export interface ResearchDraft {
  query: string;
  profile: string;
  depth: number;
  agentRole: string;
  model: string;
  engines: string[];
  reflect: boolean;
  adversarial: boolean;
  exportObsidian: boolean;
}

export interface ResearchFormPanelProps {
  t: TFn;
  draft: ResearchDraft;
  onChange: (patch: Partial<ResearchDraft>) => void;
  providers: ResearchProvider[];
  roles: string[];
  models: string[];
  running: boolean;
  onStart: () => void;
}

export function ResearchFormPanel({
  t,
  draft,
  onChange,
  providers,
  roles,
  models,
  running,
  onStart,
}: ResearchFormPanelProps) {
  const toggleEngine = (id: string) => {
    const next = draft.engines.includes(id)
      ? draft.engines.filter((engine) => engine !== id)
      : [...draft.engines, id];
    onChange({ engines: next });
  };

  /**
   * Pinned roles first, then the live cadre — de-duplicated so a role that
   * happens to be named like a pinned one is not listed twice.
   */
  const roleOptions = useMemo(() => {
    const pinnedValues = new Set(PINNED_ROLES.map((role) => role.value));
    const extra = roles.filter((name) => name.length > 0 && !pinnedValues.has(name));
    return { extra };
  }, [roles]);

  const modelOptions = useMemo(() => {
    const pinnedValues = new Set(PINNED_MODELS.map((entry) => entry.value));
    const extra = models.filter((id) => !pinnedValues.has(id));
    return { extra };
  }, [models]);

  const queryEmpty = draft.query.trim().length === 0;
  const blocked = running || queryEmpty || draft.engines.length === 0;

  return (
    <div className="space-y-3 min-w-0">
      <Card>
        <CardHeader>
          <CardTitle>{t("view.research.card_query", "Forschungsfrage oder Hypothese")}</CardTitle>
          <Badge tone="neutral">{t("view.research.tag_input", "Eingabe")}</Badge>
        </CardHeader>
        <CardContent className="space-y-2">
          <textarea
            value={draft.query}
            onChange={(event) => onChange({ query: event.target.value })}
            rows={3}
            maxLength={4000}
            placeholder={t(
              "view.research.ph_query",
              "z. B. 'Aktueller Entwicklungsstand und Adoption des Model Context Protocols (MCP) bei KI-Agenten 2025/2026'...",
            )}
            className={cn(
              "w-full resize-none rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] px-3 py-2",
              "font-mono text-xs leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)]",
              "hover:border-[var(--border-strong)] focus:border-[var(--accent-primary)] focus:outline-none select-text",
            )}
          />
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10.5px] text-[var(--text-muted)]">
              {t(
                "ui.research_lab.query_hint",
                "Maximal 4000 Zeichen — eine leere Frage wird vom Server mit 400 abgelehnt.",
              )}
            </p>
            <span className="text-[10px] font-mono text-[var(--text-muted)] tabular-nums">
              {draft.query.length}/4000
            </span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("view.research.card_agent", "Lead Researcher & KI-Modell")}</CardTitle>
          <Badge tone="neutral">{t("view.research.tag_disposition", "Disposition")}</Badge>
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
          <label className="block min-w-0 space-y-1">
            <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {t("view.research.field_agent", "Recherche-Agent / Rolle")}
            </span>
            <Select
              value={draft.agentRole}
              onChange={(event) => onChange({ agentRole: event.target.value })}
              className="w-full"
            >
              {PINNED_ROLES.map((role) => (
                <option key={role.value} value={role.value}>
                  {t(role.labelKey, role.labelFallback)}
                </option>
              ))}
              {roleOptions.extra.length > 0 && (
                <optgroup
                  label={t("ui.research_lab.optgroup_cadre", "Archon Agenten-Kader ({count})", {
                    count: roleOptions.extra.length,
                  })}
                >
                  {roleOptions.extra.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </optgroup>
              )}
            </Select>
          </label>

          <label className="block min-w-0 space-y-1">
            <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {t("view.research.field_model", "Sprachmodell (LLM)")}
            </span>
            <Select
              value={draft.model}
              onChange={(event) => onChange({ model: event.target.value })}
              className="w-full"
            >
              {!PINNED_MODELS.some((entry) => entry.value === DEFAULT_MODEL) &&
                !modelOptions.extra.includes(DEFAULT_MODEL) && (
                  <option value={DEFAULT_MODEL}>{DEFAULT_MODEL}</option>
                )}
              {PINNED_MODELS.map((entry) => (
                <option key={entry.value} value={entry.value}>
                  {t(entry.labelKey, entry.labelFallback)}
                </option>
              ))}
              {modelOptions.extra.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </Select>
          </label>
          </div>
          <p className="text-[10px] text-[var(--text-muted)]">
            {t(
              "ui.research_lab.roles_hint",
              "Rollen kommen aus /api/roles, Modelle aus /api/models. Ohne Admin-Session bleibt der eingebaute Katalog wählbar.",
            )}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("view.research.card_profile", "Recherche-Profil")}</CardTitle>
          <Badge tone="neutral">{t("view.research.tag_method", "Methodik")}</Badge>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-2">
            {PROFILES.map((profile) => {
              const active = draft.profile === profile.id;
              return (
                <button
                  key={profile.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChange({ profile: profile.id, depth: profile.depth })}
                  className={cn(
                    "rounded-[var(--radius-md)] border px-2 py-1.5 text-left transition-colors cursor-pointer",
                    active
                      ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
                      : "border-[var(--border-subtle)] bg-[var(--surface-card)] hover:bg-[var(--surface-muted)]",
                  )}
                >
                  <span className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        active ? "text-[var(--accent-primary)]" : "text-[var(--text-muted)]",
                        "shrink-0",
                      )}
                    >
                      {PROFILE_ICONS[profile.id]}
                    </span>
                    <span className="text-[11.5px] font-semibold text-[var(--text-primary)] truncate">
                      {t(profile.labelKey, profile.labelFallback)}
                    </span>
                  </span>
                  <span className="block text-[10px] text-[var(--text-muted)] mt-0.5 leading-snug">
                    {t(profile.descKey, profile.descFallback)}
                  </span>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <EnginePicker t={t} providers={providers} selected={draft.engines} onToggle={toggleEngine} />

      <Card>
        <CardHeader>
          <CardTitle>{t("view.research.card_rules", "Regeln & Zielablage")}</CardTitle>
          <label className="flex items-center gap-1 text-[10.5px] font-mono text-[var(--text-muted)]">
            {t("view.research.field_sources_per_engine", "Quellen/Engine:")}
            <Input
              type="number"
              min={DEPTH_MIN}
              max={DEPTH_MAX}
              value={draft.depth}
              onChange={(event) => onChange({ depth: Number(event.target.value) })}
              className="h-6 w-14 text-center font-mono font-bold tabular-nums"
            />
          </label>
        </CardHeader>
        <CardContent className="space-y-1.5">
          <CheckRow
            checked={draft.reflect}
            onToggle={() => onChange({ reflect: !draft.reflect })}
            label={t(
              "view.research.check_reflect",
              "Tiefen-Reflexion & Web-Scraping (Autonome Suchschleife)",
            )}
            icon={<Sparkles className="w-3.5 h-3.5 text-[var(--status-warning)]" />}
          />
          <CheckRow
            checked={draft.adversarial}
            onToggle={() => onChange({ adversarial: !draft.adversarial })}
            label={t(
              "view.research.check_adversarial",
              "Gegenpositionen & Risiken erzwingen (Adversarial Pass)",
            )}
          />
          <CheckRow
            checked={draft.exportObsidian}
            onToggle={() => onChange({ exportObsidian: !draft.exportObsidian })}
            label={t("view.research.check_obsidian", "Direkt in Obsidian Vault speichern (memories/research/)")}
          />
          <p className="text-[10px] text-[var(--text-muted)] leading-snug pt-1">
            {t(
              "ui.research_lab.depth_hint",
              "Quellen pro Engine (Tiefe 1–10). Die Reflexion kombiniert die Runden mit einem Volltext-Scraper und braucht deutlich länger.",
            )}
          </p>
        </CardContent>
      </Card>

      <Button
        variant="primary"
        size="md"
        onClick={onStart}
        disabled={blocked}
        className="w-full uppercase tracking-wider font-mono"
        title={
          queryEmpty
            ? t("ui.research_lab.alert_query_required", "Bitte gib eine Forschungsfrage oder ein Thema ein.")
            : draft.engines.length === 0
              ? t("ui.research_lab.alert_engine_required", "Bitte wähle mindestens eine Suchmaschine aus.")
              : undefined
        }
      >
        {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Microscope className="w-4 h-4" />}
        {running
          ? t("ui.research_lab.start_running", "Recherche läuft…")
          : t("view.research.start", "Recherche starten")}
      </Button>

      {running && (
        <p className="text-[10.5px] font-mono text-[var(--text-muted)] text-center leading-snug">
          {draft.reflect
            ? t(
                "ui.research_lab.status_reflect",
                "Autonome Tiefen-Recherche mit Reflexionsschleife & Volltext-Scraper über {engines} mit {agent} ({model})...",
                { engines: draft.engines.join(", "), agent: draft.agentRole, model: draft.model },
              )
            : t(
                "ui.research_lab.status_standard",
                "Recherchiere über {engines} mit {agent} ({model})... Triangulation läuft.",
                { engines: draft.engines.join(", "), agent: draft.agentRole, model: draft.model },
              )}
        </p>
      )}

      {!running && draft.agentRole !== DEFAULT_ROLE && (
        <p className="text-[10px] text-[var(--text-muted)] text-center">
          {t("ui.research_lab.role_active", "Aktive Rolle: {role}", { role: draft.agentRole })}
        </p>
      )}
    </div>
  );
}

function CheckRow({
  checked,
  onToggle,
  label,
  icon,
}: {
  checked: boolean;
  onToggle: () => void;
  label: string;
  icon?: ReactNode;
}) {
  return (
    <label className="flex items-start gap-2 cursor-pointer text-[11.5px] text-[var(--text-primary)]">
      <input
        type="checkbox"
        checked={checked}
        onChange={onToggle}
        className="mt-0.5 accent-[var(--accent-primary)] cursor-pointer"
      />
      <span className="flex items-start gap-1.5 leading-snug">
        {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
        {label}
      </span>
    </label>
  );
}
