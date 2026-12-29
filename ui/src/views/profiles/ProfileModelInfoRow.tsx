import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, DollarSign, PlugZap } from "lucide-react";
import { Badge, formatContext, normalizeProvider, runsLocally, useModelCatalog } from "@/components/ui";
import type { CatalogModelEntry } from "@/components/ui";

interface ProviderStatus {
  configured: boolean;
  is_local: boolean;
  default_base_url: string;
}

interface TestState {
  status: "idle" | "testing" | "ok" | "error";
  detail?: string;
}

const LINK_CLASS =
  "inline-flex min-w-0 cursor-pointer items-center gap-1 text-xs font-medium text-[var(--ds-text-muted)] underline-offset-2 hover:text-[var(--ds-text-primary)] hover:underline disabled:opacity-50";

function formatDollar(value: number): string {
  const digits = value > 0 && value < 0.01 ? 4 : 2;
  return `${value.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: digits })} $`;
}

function priceText(meta: CatalogModelEntry | undefined): string {
  if (!meta) return "Preis unbekannt";
  const { input_per_1m: input, output_per_1m: output } = meta;
  if (meta.free || (input === 0 && output === 0)) return "Kostenlos";
  if (typeof input !== "number" || typeof output !== "number") return "Preis unbekannt";
  return `Ein ${formatDollar(input)} / Aus ${formatDollar(output)} je 1 Mio.`;
}

function useProviderStatus(profileId: string | undefined): Record<string, ProviderStatus> {
  const [status, setStatus] = useState<Record<string, ProviderStatus>>({});
  useEffect(() => {
    if (!profileId) return;
    let alive = true;
    fetch(`/api/llm-providers/profile-status/${encodeURIComponent(profileId)}`, {
      headers: { Accept: "application/json" },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (alive && d?.providers) setStatus(d.providers);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [profileId]);
  return status;
}

async function testConnection(provider: string, model: string, meta: ProviderStatus | undefined): Promise<TestState> {
  try {
    const res = await fetch("/api/llm-providers/test-connection", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        provider: meta?.is_local ? "local" : provider,
        url: meta?.default_base_url || "",
        model,
      }),
    });
    const data = await res.json();
    const ok = Boolean(data?.result?.available ?? (res.ok && data?.status === "ok"));
    const ms = data?.result?.latency_ms;
    if (ok) return { status: "ok", detail: ms ? `OK (${ms} ms)` : "Erreichbar" };
    return { status: "error", detail: String(data?.result?.error || data?.message || "Nicht erreichbar") };
  } catch {
    return { status: "error", detail: "Netzwerkfehler" };
  }
}

/**
 * Infozeile unter Provider und Modell: ein Key-Status, Preis, Kontextgröße und
 * die beiden kleinen Aktionen. Preis und Kontext kommen aus demselben Katalog
 * wie die Modellauswahl, damit sich beide nie widersprechen.
 */
export function ProfileModelInfoRow({
  profileId,
  provider,
  model,
}: {
  profileId?: string;
  provider: string;
  model: string;
}) {
  const providerKey = normalizeProvider(provider);
  const { catalog, loading } = useModelCatalog(providerKey);
  const ownStatus = useProviderStatus(profileId)[providerKey];
  const [test, setTest] = useState<TestState>({ status: "idle" });

  // Ein Testergebnis gilt nur für die Auswahl, mit der es entstanden ist.
  useEffect(() => setTest({ status: "idle" }), [providerKey, model]);

  const ollamaCloud = providerKey === "ollama" && !runsLocally(providerKey, model);
  const entry = catalog?.models.find((m) => m.id === model || m.id === model.replace(/^~[^/]+\//, ""));
  const configured = ownStatus?.configured ?? catalog?.configured;
  const price = ollamaCloud ? "Preis unbekannt" : priceText(entry);
  const context = entry && entry.context_length > 0 ? `Kontext ${formatContext(entry.context_length)}` : null;

  const badge = (() => {
    if (ollamaCloud) return { tone: "neutral" as const, label: "Cloud-Modell" };
    if (runsLocally(providerKey, model) || ownStatus?.is_local) return { tone: "info" as const, label: "Lokal" };
    if (configured === undefined) return null;
    return configured
      ? { tone: "neutral" as const, label: "Key aktiv" }
      : { tone: "warning" as const, label: "Key fehlt" };
  })();

  const runTest = async () => {
    setTest({ status: "testing" });
    setTest(await testConnection(providerKey, model, ownStatus));
  };

  return (
    <div
      data-testid="profiles.model-info"
      className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--ds-text-muted)]">
        {badge && (
          <Badge tone={badge.tone} data-testid="profiles.m146.provider-status">
            {badge.label === "Key fehlt" ? <AlertTriangle className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3 text-[var(--ds-success)]" />}
            {badge.label}
          </Badge>
        )}
        <span className="light:text-[var(--ds-label)]" title="Preis für Eingabe und Ausgabe je 1 Million Tokens">
          {loading && !entry ? "Preis wird geladen…" : price}
        </span>
        {context && <span>· {context}</span>}
      </div>
      <div className="ml-auto flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={() => void runTest()}
          disabled={test.status === "testing"}
          data-testid="profiles.m146.test-connection"
          className={LINK_CLASS}
          title={test.detail ?? "Live-Verbindung zum gewählten Provider prüfen"}
        >
          <PlugZap className="h-3 w-3 shrink-0" />
          <span className="max-w-40 truncate">
            {test.status === "testing" ? "Teste…" : test.detail ?? "Testen"}
          </span>
        </button>
        <button
          type="button"
          onClick={() =>
            window.dispatchEvent(
              new CustomEvent("archon:open-dialog", { detail: { name: "openPriceCatalogForProfileEditor" } }),
            )
          }
          className={LINK_CLASS}
          title="Preise aller Modelle ansehen"
        >
          <DollarSign className="h-3 w-3 shrink-0" />
          Preiskatalog
        </button>
      </div>
    </div>
  );
}
