import { useEffect, useState } from "react";
import { DollarSign, PlugZap } from "lucide-react";
import { Button, Chip, Dot, formatContext, normalizeProvider, runsLocally, useModelCatalog } from "@/components/ui";
import type { CatalogModelEntry } from "@/components/ui";
import { openDialog } from "@/lib/navigate";

interface ProviderStatus {
  configured: boolean;
  is_local: boolean;
  default_base_url: string;
}

interface TestState {
  status: "idle" | "testing" | "ok" | "error";
  detail?: string;
}

function formatDollar(value: number): string {
  const digits = value > 0 && value < 0.01 ? 4 : 2;
  return `${value.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: digits })} $`;
}

function priceText(meta: CatalogModelEntry | undefined): string {
  if (!meta) return "Preis unbekannt";
  const { input_per_1m: input, output_per_1m: output } = meta;
  if (meta.free || (input === 0 && output === 0)) return "Kostenlos";
  if (typeof input !== "number" || typeof output !== "number") return "Preis unbekannt";
  return `Ein ${formatDollar(input)} · Aus ${formatDollar(output)} je 1 Mio.`;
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
    if (ok) return { status: "ok", detail: ms ? `Antwort nach ${ms} ms` : "Erreichbar" };
    return { status: "error", detail: String(data?.result?.error || data?.message || "Nicht erreichbar") };
  } catch {
    return { status: "error", detail: "Netzwerkfehler" };
  }
}

/**
 * Kasten unter Anbieter und Modell: Schlüssel, Preis, Kontextgröße und die beiden Aktionen. Preis und Kontext kommen aus demselben Katalog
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
  const context = entry && entry.context_length > 0 ? `Kontext ${formatContext(entry.context_length)} Tokens` : null;

  const badge = (() => {
    if (ollamaCloud) return { tone: "neutral" as const, label: "Cloud-Modell von Ollama" };
    if (runsLocally(providerKey, model) || ownStatus?.is_local) return { tone: "ok" as const, label: "Läuft auf diesem Rechner" };
    if (configured === undefined) return null;
    return configured
      ? { tone: "ok" as const, label: "Schlüssel aktiv" }
      : { tone: "warn" as const, label: "Schlüssel fehlt" };
  })();

  const runTest = async () => {
    setTest({ status: "testing" });
    setTest(await testConnection(providerKey, model, ownStatus));
  };

  return (
    <div data-testid="profiles.model-info" className="space-y-3 rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-page)] p-3.5 text-[13.5px]">
      <div className="flex items-center gap-2">
        <span className="flex min-w-0 flex-1 items-center gap-2" data-testid="profiles.m146.provider-status">
          {badge ? <Dot tone={badge.tone} /> : null}
          <span className="truncate" title={test.detail}>
            {test.status === "idle" || test.status === "testing" ? (badge?.label ?? "Schlüssel wird geprüft …") : test.detail}
          </span>
          {test.status === "ok" ? <Chip tone="ok">Erreichbar</Chip> : null}
          {test.status === "error" ? <Chip tone="bad">Fehler</Chip> : null}
        </span>
        <Button
          onClick={() => void runTest()}
          disabled={test.status === "testing"}
          data-testid="profiles.m146.test-connection"
          title="Verbindung zum gewählten Anbieter prüfen"
        >
          <PlugZap className="h-4 w-4" />
          {test.status === "testing" ? "Teste …" : "Testen"}
        </Button>
      </div>
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1" title="Preis für Eingabe und Ausgabe je 1 Million Tokens">
          {loading && !entry ? "Preis wird geladen …" : price}
        </span>
        <Button onClick={() => openDialog("openPriceCatalogForProfileEditor")} title="Preise aller Modelle ansehen">
          <DollarSign className="h-4 w-4" />
          Preiskatalog
        </Button>
      </div>
      {context ? <p className="text-[13px] text-[var(--ds-text-muted)]">{context}</p> : null}
    </div>
  );
}
