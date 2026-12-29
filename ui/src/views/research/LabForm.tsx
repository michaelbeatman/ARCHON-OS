import { GraduationCap, Play, ShieldCheck, TrendingUp, Zap } from "lucide-react";
import { Button, ProviderModelPicker, Switch } from "@/components/ui";
import { Fold, Pane } from "@/components/ui/Flat";
import type { ResearchProvider } from "@/lib/api";
import { FIELD_CLASS, TaskSelect } from "@/views/operations/NewTaskParts";
import { DEPTH_MAX, DEPTH_MIN, PINNED_ROLES, PROFILES } from "@/views/research/shared";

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

const KINDS: Record<string, { icon: React.ReactNode; name: string; hint: string }> = {
  quick: { icon: <Zap className="h-4 w-4" />, name: "Schnell", hint: "Überblick in einer Runde" },
  deep: { icon: <ShieldCheck className="h-4 w-4" />, name: "Gründlich", hint: "mindestens 3 unabhängige Quellen" },
  academic: { icon: <GraduationCap className="h-4 w-4" />, name: "Wissenschaft", hint: "Studien und Fachartikel" },
  market: { icon: <TrendingUp className="h-4 w-4" />, name: "Markt", hint: "Anbieter vergleichen" },
};

export interface LabFormProps {
  draft: ResearchDraft;
  onChange: (patch: Partial<ResearchDraft>) => void;
  providers: ResearchProvider[];
  roles: string[];
  running: boolean;
  onStart: () => void;
}

export function LabForm({ draft, onChange, providers, roles, running, onStart }: LabFormProps) {
  const toggle = (id: string) => onChange({ engines: draft.engines.includes(id) ? draft.engines.filter((e) => e !== id) : [...draft.engines, id] });
  const names = [...PINNED_ROLES.map((r) => r.value), ...roles.filter((n) => !PINNED_ROLES.some((r) => r.value === n))];
  const engines = providers.length ? providers : draft.engines.map((id) => ({ id, name: id }) as ResearchProvider);
  return (
    <Pane className="flex min-h-0 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <label className="block space-y-1.5">
          <span className="block text-sm font-semibold">Was willst du wissen?</span>
          <textarea className={FIELD_CLASS} rows={4} maxLength={4000} value={draft.query} onChange={(e) => onChange({ query: e.target.value })} placeholder="Welche Förderungen gibt es 2027 für modulare Neubauten in Hessen?" />
        </label>
        <div className="space-y-1.5">
          <span className="block text-sm font-semibold">Wie gründlich?</span>
          <div className="grid grid-cols-2 gap-2">
            {Object.keys(KINDS).map((id) => PROFILES.find((p) => p.id === id)!).map((profile) => (
              <button
                key={profile.id}
                type="button"
                aria-pressed={draft.profile === profile.id}
                onClick={() => onChange({ profile: profile.id, depth: profile.depth })}
                className={`cursor-pointer rounded-[10px] border-[1.5px] px-3 py-2 text-left ${draft.profile === profile.id ? "border-[var(--ds-text-primary)]" : "border-[var(--ds-border)]"}`}
              >
                <span className="flex items-center gap-1.5 text-sm font-semibold">
                  {KINDS[profile.id]?.icon}
                  {KINDS[profile.id]?.name ?? profile.labelFallback}
                </span>
                <span className="block text-xs text-[var(--ds-text-muted)]">{KINDS[profile.id]?.hint ?? profile.descFallback}</span>
              </button>
            ))}
          </div>
        </div>
        <TaskSelect id="research-role" label="Wer recherchiert?" value={draft.agentRole} options={names.map((n) => ({ id: n, label: n }))} onChange={(agentRole) => onChange({ agentRole })} />
        <ProviderModelPicker showProvider={false} provider="omniroute" model={draft.model} compact onChange={({ model }) => onChange({ model })} />
        <Fold label="Suchmaschinen" hint={`${draft.engines.length} gewählt`}>
          <div className="space-y-2">
            {engines.map((engine) => (
              <label key={engine.id} className="flex cursor-pointer items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={draft.engines.includes(engine.id)} onChange={() => toggle(engine.id)} />
                <span className="min-w-0">
                  {engine.name}
                  {engine.requires_key && engine.is_configured !== true ? <span className="text-xs text-[var(--ds-text-muted)]"> · Schlüssel fehlt</span> : null}
                  {engine.description ? <span className="block text-xs text-[var(--ds-text-muted)]">{engine.description}</span> : null}
                </span>
              </label>
            ))}
          </div>
        </Fold>
        <Fold label="Mehr Einstellungen">
          <div className="space-y-3">
            <label className="flex items-center gap-2 text-sm">
              Treffer je Suchmaschine
              <input type="number" min={DEPTH_MIN} max={DEPTH_MAX} className={`${FIELD_CLASS} w-20`} value={draft.depth} onChange={(e) => onChange({ depth: Number(e.target.value) })} />
            </label>
            <Switch checked={draft.adversarial} onCheckedChange={(adversarial) => onChange({ adversarial })} label="Gegenpositionen prüfen" aria-label="Gegenpositionen prüfen" />
            <Switch checked={draft.reflect} onCheckedChange={(reflect) => onChange({ reflect })} label="Nachfassen in mehreren Runden" aria-label="Nachfassen in mehreren Runden" />
          </div>
        </Fold>
        <Switch checked={draft.exportObsidian} onCheckedChange={(exportObsidian) => onChange({ exportObsidian })} label="Im Obsidian-Vault speichern" aria-label="Im Obsidian-Vault speichern" />
      </div>
      <div className="flex shrink-0 items-center gap-2 border-t border-[var(--ds-border)] px-4 py-3">
        <span className="text-xs text-[var(--ds-text-muted)]">Ergebnis erscheint rechts</span>
        <span className="ml-auto">
          <Button variant="primary" disabled={running || !draft.query.trim() || draft.engines.length === 0} onClick={onStart}>
            <Play className="h-4 w-4" /> Recherche starten
          </Button>
        </span>
      </div>
    </Pane>
  );
}
