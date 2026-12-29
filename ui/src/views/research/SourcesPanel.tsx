import { useState } from "react";
import { Chip, Dot, Pane, PaneHead, PillFilter } from "@/components/ui/Flat";
import type { ResearchProvider, ResearchSource, ResearchTrustTier } from "@/lib/api";
import { safeExternalUrl } from "@/views/research/format";
import { SOURCE_CATEGORIES } from "@/views/research/shared";

export interface SourcesPanelProps {
  providers: ResearchProvider[];
  sources: ResearchSource[];
  trustTiers: Record<string, ResearchTrustTier>;
}

export function SourcesPanel({ providers, sources, trustTiers }: SourcesPanelProps) {
  const [category, setCategory] = useState("all");
  const shown = category === "all" ? sources : sources.filter((s) => s.category === category);
  const tiers = Object.values(trustTiers).sort((a, b) => a.level - b.level);
  return (
    <div className="h-full min-h-0 space-y-4 overflow-y-auto px-5 pt-1 pb-3">
      <Pane className="space-y-3 p-4">
        <PaneHead title="Suchmaschinen" />
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {providers.map((provider) => (
            <div key={provider.id} className="rounded-[10px] border border-[var(--ds-border)] px-3 py-2">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <Dot tone={provider.is_configured === false ? "warn" : "ok"} />
                {provider.name}
                <span className="ml-auto text-xs font-normal text-[var(--ds-text-muted)]">{provider.is_configured === false ? "Schlüssel fehlt" : "bereit"}</span>
              </p>
              <p className="text-xs text-[var(--ds-text-muted)]">{provider.description}</p>
              {provider.endpoint_url ? <p className="truncate text-xs text-[var(--ds-text-muted)]">{provider.endpoint_url}</p> : null}
            </div>
          ))}
        </div>
        {providers.length === 0 ? <p className="text-sm text-[var(--ds-text-muted)]">Der Stand der Suchmaschinen ist gerade nicht abrufbar.</p> : null}
      </Pane>
      <Pane className="space-y-3 p-4">
        <PaneHead title="Geprüfte Quellen" hint={`${shown.length} von ${sources.length}`} />
        <PillFilter items={SOURCE_CATEGORIES.map((c) => ({ id: c.id, label: c.labelFallback }))} value={category} onChange={setCategory} />
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((source) => {
            const href = safeExternalUrl(source.homepage);
            return (
              <div key={source.id} className="space-y-1 rounded-[10px] border border-[var(--ds-border)] px-3 py-2">
                <p className="flex items-center gap-2 text-sm font-semibold">
                  <span className="min-w-0 flex-1 truncate">{source.name}</span>
                  <Chip>
                    Stufe {source.tier_level ?? "?"} {(source.tier_name ?? "").split(" ")[0]}
                  </Chip>
                </p>
                <p className="line-clamp-2 text-xs text-[var(--ds-text-muted)]">{source.description}</p>
                <p className="flex gap-2 text-xs text-[var(--ds-text-muted)]">
                  <span className="min-w-0 flex-1 truncate">
                    {source.source_type === "rss" ? "Feed" : "Nachrichtensuche"} · {source.domain}
                  </span>
                  {href ? (
                    <a href={href} target="_blank" rel="noopener noreferrer" className="hover:underline">
                      Webseite ↗
                    </a>
                  ) : null}
                </p>
              </div>
            );
          })}
        </div>
        {shown.length === 0 ? <p className="text-sm text-[var(--ds-text-muted)]">Keine Quellen in dieser Kategorie.</p> : null}
        {tiers.length ? (
          <div className="flex flex-wrap gap-2 border-t border-[var(--ds-border)] pt-3">
            <span className="text-xs text-[var(--ds-text-muted)]">Einstufung:</span>
            {tiers.map((tier) => (
              <span key={tier.level} title={tier.description}>
                <Chip>
                  {tier.level} · {tier.name}
                </Chip>
              </span>
            ))}
          </div>
        ) : null}
      </Pane>
    </div>
  );
}
