/**
 * Datenschutz in drei Stufen statt drei überschneidender Schalter.
 * Speichert über POST /api/llm-providers/privacy-routing; die Einzelschalter
 * bleiben im Datenschutz-Fenster erreichbar.
 */
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Circle, TriangleAlert } from "lucide-react";
import { Button, ConfirmDialog, Hint } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";
import { openDialog } from "@/lib/navigate";

interface PrivacyConfig {
  zero_egress_strict?: boolean;
  sensitive_local_routing?: boolean;
  hard_block_on_local_offline?: boolean;
  local_llm_url?: string;
  local_llm_model?: string;
  sensitive_categories?: string[];
}

type Level = 0 | 1 | 2;

const LEVELS: ReadonlyArray<{ title: string; hint: string; values: PrivacyConfig & Record<string, boolean> }> = [
  { title: "Offen", hint: "Alle Modelle dürfen alles sehen", values: { zero_egress_strict: false, sensitive_local_routing: false } },
  {
    title: "Sensibles bleibt hier",
    hint: "Finanzen, Verträge und Kunden nur mit lokalem Modell",
    values: { zero_egress_strict: false, sensitive_local_routing: true, hard_block_on_local_offline: true, block_crm_erp_prefetch_on_cloud: true },
  },
  {
    title: "Alles bleibt hier",
    hint: "Keine Verbindung zu Cloud-Modellen",
    values: { zero_egress_strict: true, sensitive_local_routing: true, hard_block_on_local_offline: true, block_crm_erp_prefetch_on_cloud: true },
  },
];

const levelOf = (config: PrivacyConfig): Level => (config.zero_egress_strict ? 2 : config.sensitive_local_routing !== false ? 1 : 0);

export function DataProtection() {
  const [config, setConfig] = useState<PrivacyConfig | null>(null);
  const [localReady, setLocalReady] = useState<boolean | null>(null);
  const [lower, setLower] = useState<Level | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await apiFetch<{ config?: PrivacyConfig }>("/api/llm-providers/privacy-status");
      const next = data.config ?? {};
      setConfig(next);
      setError("");
      const test = await apiFetch<{ result?: { available: boolean } }>("/api/llm-providers/test-connection", {
        method: "POST",
        body: { provider: "local", url: next.local_llm_url || "http://127.0.0.1:11434/v1", model: next.local_llm_model || undefined },
      });
      setLocalReady(Boolean(test.result?.available));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Datenschutz-Stand nicht lesbar");
    }
  }, []);
  useEffect(() => {
    void load();
    const onChange = () => void load();
    window.addEventListener("archon:privacy-updated", onChange);
    return () => window.removeEventListener("archon:privacy-updated", onChange);
  }, [load]);

  const current = config ? levelOf(config) : null;

  const save = async (level: Level) => {
    setLower(null);
    setSaving(true);
    try {
      await apiFetch("/api/llm-providers/privacy-routing", { method: "POST", body: LEVELS[level]!.values });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Speichern fehlgeschlagen");
    }
    setSaving(false);
  };

  return (
    <section className="space-y-3">
      <h3 className="text-[14px] font-semibold">Datenschutz</h3>
      <div className="grid gap-3 sm:grid-cols-3">
        {LEVELS.map((level, index) => {
          const active = current === index;
          const Icon = active ? CheckCircle2 : Circle;
          return (
            <button
              key={level.title}
              type="button"
              disabled={saving || current === null}
              onClick={() => (active ? undefined : current !== null && index < current ? setLower(index as Level) : void save(index as Level))}
              aria-pressed={active}
              className={cn(
                "cursor-pointer rounded-[12px] border bg-[var(--ds-bg-surface)] p-4 text-left",
                active ? "border-[var(--ds-text-primary)]" : "border-[var(--ds-border)]",
              )}
            >
              <span className="flex items-center gap-2 text-[13px] font-semibold">
                <Icon className="h-4 w-4" />
                {level.title}
              </span>
              <span className="mt-1 block text-xs text-[var(--ds-text-muted)]">{level.hint}</span>
            </button>
          );
        })}
      </div>
      {current !== null && current > 0 && localReady === false ? (
        <Hint tone="warn" icon={<TriangleAlert className="h-4 w-4" />}>
          Dafür fehlt noch ein erreichbares lokales Modell. Bis dahin halten Aufgaben mit sensiblen Daten an.
        </Hint>
      ) : null}
      {error ? <Hint tone="bad">{error}</Hint> : null}
      <div className="flex flex-wrap items-center gap-3 border-b border-[var(--ds-border)] py-3">
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-semibold">Geschützte Bereiche und lokales Modell</span>
          <span className="block truncate text-xs text-[var(--ds-text-muted)]">{config?.sensitive_categories?.join(", ") || "Finanzen, Verträge, Kunden"}</span>
        </span>
        <Button variant="secondary" onClick={() => openDialog("openPrivacySettingsModal")}>
          Bearbeiten
        </Button>
      </div>
      <ConfirmDialog
        open={lower !== null}
        onClose={() => setLower(null)}
        onConfirm={() => void save(lower ?? 1)}
        title="Schutz verringern?"
        description={lower === 0 ? "Danach dürfen auch Finanzen, Verträge und Kundendaten an Cloud-Modelle gehen." : "Danach dürfen Cloud-Modelle wieder genutzt werden. Sensibles bleibt lokal."}
        confirmLabel="Verringern"
        tone="danger"
      />
    </section>
  );
}
