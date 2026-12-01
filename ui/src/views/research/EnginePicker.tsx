import { Badge, Card, CardContent, CardHeader, CardTitle } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { ResearchProvider } from "@/lib/api";
import type { TFn } from "@/views/research/shared";

export interface EnginePickerProps {
  t: TFn;
  providers: ResearchProvider[];
  selected: string[];
  onToggle: (id: string) => void;
}

/**
 * Engine selection with live `/providers` status. A provider that requires a
 * key but reports `is_configured: false` stays selectable — the backend simply
 * skips it — but is flagged so the user knows why results may be thin.
 */
export function EnginePicker({ t, providers, selected, onToggle }: EnginePickerProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("view.research.engines_title", "Suchtriebwerke")}</CardTitle>
        <Badge tone={selected.length ? "success" : "warning"}>
          {t("ui.research_lab.engines_active", "{count} aktiv", { count: selected.length })}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-2">
        {providers.length === 0 ? (
          <p className="text-[11px] text-[var(--text-muted)]">
            {t(
              "ui.research_lab.engines_unavailable",
              "Provider-Status nicht erreichbar — die Standard-Engines bleiben auswählbar.",
            )}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-1.5">
            {providers.map((provider) => {
              const checked = selected.includes(provider.id);
              const unavailable = provider.requires_key === true && provider.is_configured !== true;
              return (
                <label
                  key={provider.id}
                  className={cn(
                    "flex items-start gap-2 rounded-[var(--radius-sm)] border px-2 py-1.5 cursor-pointer transition-colors",
                    checked
                      ? "border-[var(--border-strong)] bg-[var(--surface-muted)]"
                      : "border-[var(--border-subtle)] hover:bg-[var(--surface-muted)]",
                  )}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggle(provider.id)}
                    className="mt-0.5 accent-[var(--accent-primary)] cursor-pointer"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      {provider.icon && (
                        <span aria-hidden="true" className="text-[12px] leading-none">
                          {provider.icon}
                        </span>
                      )}
                      <span className="text-[11.5px] font-semibold text-[var(--text-primary)] truncate">
                        {provider.name}
                      </span>
                      {unavailable && (
                        <Badge tone="warning" className="text-[9px]">
                          {t("ui.research_lab.engine_key_missing", "API-Key fehlt")}
                        </Badge>
                      )}
                    </span>
                    {provider.description && (
                      <span className="block text-[10px] text-[var(--text-muted)] leading-snug mt-0.5">
                        {provider.description}
                      </span>
                    )}
                    {provider.endpoint_url && (
                      <span className="block text-[10px] font-mono text-[var(--text-muted)] truncate mt-0.5">
                        {provider.endpoint_url}
                      </span>
                    )}
                  </span>
                </label>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
