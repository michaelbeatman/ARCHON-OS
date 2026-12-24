import { useMemo, useState } from "react";
import { ExternalLink, Globe } from "lucide-react";
import { Badge, Card, CardHeader, CardTitle, EmptyState, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { ResearchProvider, ResearchSource, ResearchTrustTier } from "@/lib/api";
import { safeExternalUrl } from "@/views/research/format";
import { SOURCE_CATEGORIES, type TFn } from "@/views/research/shared";

export interface SourcesPanelProps {
  t: TFn;
  providers: ResearchProvider[];
  sources: ResearchSource[];
  trustTiers: Record<string, ResearchTrustTier>;
  loading: boolean;
}

const TIER_TONES: Record<number, "success" | "info" | "accent" | "warning" | "neutral"> = {
  1: "success",
  2: "info",
  3: "accent",
  4: "warning",
  5: "neutral",
};

export function SourcesPanel({ t, providers, sources, trustTiers, loading }: SourcesPanelProps) {
  const [category, setCategory] = useState<string>("all");

  const filtered = useMemo(
    () => (category === "all" ? sources : sources.filter((source) => source.category === category)),
    [sources, category],
  );

  const configuredCount = providers.filter((provider) => provider.is_configured !== false).length;
  const tierList = useMemo(
    () => Object.values(trustTiers).sort((a, b) => a.level - b.level),
    [trustTiers],
  );

  return (
    <div className="space-y-3 min-w-0">
      <Card>
        <CardHeader>
          <CardTitle>{t("view.research.engines_title", "AKTIVE SUCHEMPFEHLUNGEN & SCHNITTSTELLEN")}</CardTitle>
          <Badge tone={configuredCount ? "success" : "warning"}>
            {t("ui.research_lab.engines_active", "{count} aktiv", { count: configuredCount })}
          </Badge>
        </CardHeader>
        <div className="p-3">
          {loading && providers.length === 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : providers.length === 0 ? (
            <EmptyState
              icon={<Globe className="w-5 h-5" />}
              title={t("ui.research_lab.providers_empty", "Keine Provider gemeldet")}
              description={t(
                "ui.research_lab.providers_empty_hint",
                "GET /api/v1/research/providers lieferte keine Einträge. Prüfe die Backend-Konfiguration.",
              )}
              className="py-6"
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {providers.map((provider) => {
                const configured = provider.is_configured !== false;
                return (
                  <div
                    key={provider.id}
                    className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-2.5 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="flex items-center gap-1.5 min-w-0">
                        {provider.icon && (
                          <span aria-hidden="true" className="text-sm leading-none">
                            {provider.icon}
                          </span>
                        )}
                        <span className="text-xs font-semibold font-mono font-sans! text-[var(--text-primary)] truncate">
                          {provider.name}
                        </span>
                      </span>
                      <Badge
                        tone={configured ? TIER_TONES[1] : "warning"}
                        className="text-xs shrink-0"
                      >
                        {configured
                          ? t("ui.research_lab.provider_ready", "bereit")
                          : t("ui.research_lab.provider_key_missing", "Key fehlt")}
                      </Badge>
                    </div>
                    {provider.description && (
                      <p className="text-xs text-[var(--text-muted)] leading-snug line-clamp-2">
                        {provider.description}
                      </p>
                    )}
                    <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-[var(--border-subtle)]">
                      <span className="text-xs font-mono font-sans! text-[var(--text-muted)] truncate">
                        {provider.type ?? "—"}
                      </span>
                      {provider.requires_key && (
                        <span className="text-xs font-mono font-sans! text-[var(--text-muted)] shrink-0">
                          {t("ui.research_lab.requires_key", "API-Key")}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("view.research.sources_title", "VERIFIZIERTE QUELLEN-STRATEGIE & TRUST-TIERS")}</CardTitle>
          <Badge tone="info">
            {t("ui.research_lab.source_count", "{shown} / {total} Quellen", {
              shown: filtered.length,
              total: sources.length,
            })}
          </Badge>
        </CardHeader>

        <div className="px-3 pt-2 flex items-center gap-1.5 flex-wrap">
          {SOURCE_CATEGORIES.map((entry) => {
            const active = category === entry.id;
            const count =
              entry.id === "all"
                ? sources.length
                : sources.filter((source) => source.category === entry.id).length;
            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => setCategory(entry.id)}
                aria-pressed={active}
                className={cn(
                  "px-2.5 py-1 rounded-[var(--radius-md)] text-xs font-semibold transition-colors cursor-pointer border",
                  active
                    ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] border-transparent"
                    : "border-[var(--border-default)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)]",
                )}
              >
                {t(entry.labelKey, entry.labelFallback)}
                {sources.length > 0 && ` (${count})`}
              </button>
            );
          })}
        </div>

        <div className="p-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
          {filtered.length === 0 ? (
            <div className="col-span-full">
              <EmptyState
                icon={<Globe className="w-5 h-5" />}
                title={t("ui.research_lab.sources_empty", "Keine Quellen für diesen Filter vorhanden.")}
                className="py-6"
              />
            </div>
          ) : (
            filtered.map((source) => <SourceCard key={source.id} t={t} source={source} />)
          )}
        </div>

        {tierList.length > 0 && (
          <div className="px-3 pb-3 pt-1 border-t border-[var(--border-subtle)] space-y-1">
            <p className="text-xs font-mono font-sans! font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {t("ui.research_lab.trust_tiers_title", "Trust-Tiers")}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {tierList.map((tier) => (
                <span
                  key={tier.level}
                  title={tier.description}
                  className="text-xs font-mono font-sans! text-[var(--text-muted)]"
                >
                  <Badge tone={TIER_TONES[tier.level] ?? "neutral"} className="text-xs">
                    {tier.level} · {tier.name}
                  </Badge>
                </span>
              ))}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

function SourceCard({ t, source }: { t: TFn; source: ResearchSource }) {
  const href = safeExternalUrl(source.homepage);
  const tierTone = TIER_TONES[source.tier_level ?? 5] ?? "neutral";
  const typeLabel =
    source.source_type === "rss"
      ? "RSS Feed"
      : t("ui.research_lab.search_feed", "Search Feed");

  return (
    <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-2.5 flex flex-col justify-between gap-2">
      <div className="space-y-1 min-w-0">
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-xs font-bold font-mono font-sans! text-[var(--text-primary)] truncate">
            {source.name}
          </span>
          <Badge tone={tierTone} className="text-xs shrink-0">
            {t("ui.research_lab.level_badge", "Lvl {level} · {tier}", {
              level: source.tier_level ?? "—",
              tier: (source.tier_name ?? "").split(" ")[0] || "—",
            })}
          </Badge>
        </div>
        {source.description && (
          <p className="text-xs text-[var(--text-muted)] leading-snug line-clamp-2">
            {source.description}
          </p>
        )}
      </div>
      <div className="pt-1.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
        <span className="text-xs font-mono font-sans! text-[var(--text-muted)] truncate">
          {typeLabel} · {source.domain}
        </span>
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-0.5 text-xs font-mono font-sans! text-[var(--accent-primary)] hover:underline shrink-0"
          >
            {t("ui.research_lab.website", "Webseite")}
            <ExternalLink className="w-2.5 h-2.5" />
          </a>
        ) : (
          <span className="text-xs font-mono font-sans! text-[var(--text-muted)] shrink-0">
            {t("ui.research_lab.no_website", "kein Link")}
          </span>
        )}
      </div>
    </div>
  );
}
