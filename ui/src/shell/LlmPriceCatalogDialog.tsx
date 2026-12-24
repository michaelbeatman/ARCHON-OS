/**
 * LlmPriceCatalogDialog — native Modell-Preisliste (Paket 6a).
 *
 * Live-Daten aus `GET /api/llm-providers/prices` (Refresh per GET
 * `?refresh=1`). Suche, Provider-/Hersteller-Filter, Sortierung und die
 * Schnellfilter laufen clientseitig über die geladene Liste — die
 * Capture-Steuerelemente waren im Bestand tote Legacy-Handler.
 * „Verwenden" dispatcht `archon:model-selected {model}` wie bisher.
 */
import { useEffect, useMemo, useState } from "react";
import { CircleDollarSign, RefreshCw, X } from "lucide-react";
import { Badge, Button, Input, Modal, Select } from "@/components/ui";
import { useI18n } from "@/lib/i18n";

interface PreisZeile {
  id: string;
  name?: string;
  prompt_1m?: number;
  completion_1m?: number;
  context_length?: number;
}

type SortKey = "price_asc" | "price_desc" | "alpha_asc" | "context_desc";
type QuickFilter = "all" | "free" | "deepseek" | "cheap" | "openai" | "anthropic" | "google" | "meta";

function closeDialog(): void {
  window.dispatchEvent(new CustomEvent("archon:close-dialog"));
}

function inferPrefix(id: string): string {
  const m = id.toLowerCase();
  if (m.startsWith("auto/") || m.startsWith("strict-free") || m.startsWith("free-tier")) return "omniroute";
  return id.split("/")[0]?.toLowerCase() || "omniroute";
}

export function LlmPriceCatalogDialog() {
  const { t } = useI18n();
  const [zeilen, setZeilen] = useState<PreisZeile[]>([]);
  const [suchbegriff, setSuchbegriff] = useState("");
  const [provider, setProvider] = useState("openrouter");
  const [vendor, setVendor] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("price_asc");
  const [quick, setQuick] = useState<QuickFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [zeroEgressBlocked, setZeroEgressBlocked] = useState(false);

  const load = async (refresh: boolean) => {
    setLoading(true);
    setError(null);
    setZeroEgressBlocked(false);
    try {
      const res = await fetch(`/api/llm-providers/prices${refresh ? "?refresh=1" : ""}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const d = (await res.json()) as {
        prices?: Record<string, PreisZeile>;
        zero_egress_skipped?: boolean;
      };
      if (d.zero_egress_skipped) setZeroEgressBlocked(true);
      const rows = Object.entries(d.prices || {}).map(([id, v]) => ({ ...v, id }));
      setZeilen(rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fehler");
      setZeilen([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(false);
  }, []);

  const vendors = useMemo(() => {
    const set = new Set<string>();
    for (const z of zeilen) set.add(z.id.split("/")[0] ?? z.id);
    return Array.from(set).sort();
  }, [zeilen]);

  const sichtbar = useMemo(() => {
    const q = suchbegriff.trim().toLowerCase();
    let rows = zeilen.filter((z) => {
      const prov = provider.toLowerCase();
      if (prov && prov !== "openrouter" && prov !== "all") {
        if (inferPrefix(z.id) !== prov) return false;
      }
      if (vendor && (z.id.split("/")[0] ?? "") !== vendor) return false;
      if (q && !`${z.id} ${z.name || ""}`.toLowerCase().includes(q)) return false;
      const idl = z.id.toLowerCase();
      switch (quick) {
        case "free":
          return z.prompt_1m === 0;
        case "deepseek":
          return idl.includes("deepseek");
        case "cheap":
          return typeof z.prompt_1m === "number" && z.prompt_1m > 0 && z.prompt_1m < 0.5;
        case "openai":
          return idl.includes("openai") || idl.includes("gpt");
        case "anthropic":
          return idl.includes("anthropic") || idl.includes("claude");
        case "google":
          return idl.includes("google") || idl.includes("gemini");
        case "meta":
          return idl.includes("meta") || idl.includes("llama");
        default:
          return true;
      }
    });
    rows = [...rows].sort((a, b) => {
      switch (sortKey) {
        case "price_desc":
          return (b.prompt_1m ?? 0) - (a.prompt_1m ?? 0);
        case "alpha_asc":
          return a.id.localeCompare(b.id);
        case "context_desc":
          return (b.context_length ?? 0) - (a.context_length ?? 0);
        default:
          return (a.prompt_1m ?? 0) - (b.prompt_1m ?? 0);
      }
    });
    return rows.slice(0, 400);
  }, [zeilen, suchbegriff, provider, vendor, sortKey, quick]);

  const verwenden = (id: string) => {
    window.dispatchEvent(new CustomEvent("archon:model-selected", { detail: { model: id } }));
    closeDialog();
  };

  const quickChips: Array<{ id: QuickFilter; label: string }> = [
    { id: "all", label: t("ui.pricing.filter_all", "Alle") },
    { id: "free", label: t("ui.pricing.filter_free", "Kostenlos ($0)") },
    { id: "deepseek", label: "DeepSeek" },
    { id: "cheap", label: t("ui.pricing.filter_cheap", "< $0.50 / 1M") },
    { id: "openai", label: "OpenAI" },
    { id: "anthropic", label: "Anthropic" },
    { id: "google", label: "Google" },
    { id: "meta", label: "Llama" },
  ];

  const fmtPrice = (v?: number) => (typeof v === "number" && v >= 0 && v <= 1000 ? `$${v.toFixed(2)}` : "–");

  return (
    <Modal
      open
      onClose={closeDialog}
      size="2xl"
      title={
        <span className="inline-flex items-center gap-2">
          <CircleDollarSign className="h-4 w-4 text-[var(--ds-success)]" aria-hidden />
          {t("ui.pricing.title", "Modell-Preise & Katalog")}
          <Badge tone="success">{t("ui.pricing.live_api", "Live API")}</Badge>
        </span>
      }
      subtitle={t("ui.pricing.intro", "Offizielle Preise pro 1 Million Tokens (Input / Output) direkt via OpenRouter API")}
      footer={
        <>
          <span className="mr-auto text-xs font-mono font-sans! text-[var(--text-muted)]">
            {t("ui.pricing.cache_note", "Preise werden 1 Stunde im RAM gecacht und laufend von OpenRouter bezogen.")}
          </span>
          <Button variant="secondary" size="sm" onClick={closeDialog}>
            {t("ui.common.close", "Schließen")}
          </Button>
        </>
      }
    >
      <div className="flex h-full min-h-[50vh] flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Input
              value={suchbegriff}
              onChange={(e) => setSuchbegriff(e.target.value)}
              placeholder={t("ui.pricing.search_placeholder", "Modell durchsuchen (z.B. deepseek, claude, gpt-4o, flash, qwen)…")}
              aria-label={t("ui.pricing.search_placeholder", "Modell durchsuchen")}
              className="pr-8"
            />
            {suchbegriff && (
              <button
                type="button"
                onClick={() => setSuchbegriff("")}
                title={t("ui.pricing.clear_search_title", "Suchfeld leeren")}
                aria-label={t("ui.pricing.clear_search_title", "Suchfeld leeren")}
                className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <label className="flex items-center gap-1.5">
            <span className="font-mono font-sans! text-xs font-bold uppercase text-[var(--text-muted)]">{t("ui.pricing.provider", "Provider")}:</span>
            <Select value={provider} onChange={(e) => setProvider(e.target.value)} className="font-mono font-sans!" aria-label={t("ui.pricing.provider", "Provider")}>
              <option value="openrouter">OpenRouter</option>
              <option value="omniroute">OmniRoute</option>
              <option value="google">Google AI (Gemini)</option>
              <option value="groq">Groq</option>
              <option value="openai">OpenAI</option>
              <option value="nvidia">NVIDIA NIM</option>
            </Select>
          </label>
          <Select value={vendor} onChange={(e) => setVendor(e.target.value)} aria-label={t("ui.pricing.vendor_title", "Hersteller")} title={t("ui.pricing.vendor_title", "Nach Sprachmodell-Hersteller filtern")}>
            <option value="">{t("ui.pricing.vendor_all", "Hersteller: Alle")}</option>
            {vendors.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </Select>
          <Select value={sortKey} onChange={(e) => setSortKey(e.target.value as SortKey)} aria-label={t("ui.pricing.sort_title", "Sortierung wählen")} title={t("ui.pricing.sort_title", "Sortierung wählen")}>
            <option value="price_asc">{t("ui.pricing.sort_cheapest", "Sortierung: Günstigste zuerst")}</option>
            <option value="price_desc">{t("ui.pricing.sort_priciest", "Sortierung: Teuerste zuerst")}</option>
            <option value="alpha_asc">{t("ui.pricing.sort_alpha", "Sortierung: Alphabetisch (A - Z)")}</option>
            <option value="context_desc">{t("ui.pricing.sort_context", "Sortierung: Größter Kontext")}</option>
          </Select>
          <Button variant="secondary" size="sm" disabled={loading} onClick={() => void load(true)}>
            <RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
            {t("ui.pricing.refresh", "Preise aktualisieren")}
          </Button>
          <span className="font-mono font-sans! text-xs text-[var(--text-muted)]">
            {loading ? t("ui.pricing.loading", "Lade Preise…") : `${sichtbar.length} / ${zeilen.length}`}
          </span>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
          <span className="shrink-0 font-mono font-sans! text-xs font-bold uppercase text-[var(--text-muted)]">{t("ui.pricing.filter_label", "Filter")}:</span>
          {quickChips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              aria-pressed={quick === chip.id}
              onClick={() => setQuick(chip.id)}
              className={
                quick === chip.id
                  ? "shrink-0 cursor-pointer rounded-md bg-[var(--accent-primary)] px-2 py-0.5 font-mono font-sans! text-xs font-bold text-white transition"
                  : "shrink-0 cursor-pointer rounded-md bg-[var(--surface-muted)] px-2 py-0.5 font-mono font-sans! text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--border)]"
              }
            >
              {chip.label}
            </button>
          ))}
        </div>

        {error && (
          <p className="font-mono font-sans! text-xs text-[var(--ds-danger)]" role="alert">
            Fehler beim Laden der Preise: {error}
          </p>
        )}
        {zeroEgressBlocked && zeilen.length === 0 && (
          <div
            role="status"
            className="rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2 text-xs text-[var(--ds-warning)] dark:text-[var(--ds-warning)]"
          >
            <strong>Zero-Egress-Modus (Strikt) ist aktiv:</strong> Externe Live-Abrufe von{" "}
            <code className="font-mono font-sans!">openrouter.ai</code> werden blockiert. Um OpenRouter-Modelle
            zu laden, deaktiviere unten links im Datenschutz-Dialog den strikten Zero-Egress-Modus.
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-[var(--border)] font-mono font-sans! text-xs font-bold uppercase text-[var(--muted-foreground)]">
                <th className="px-3 py-2">{t("ui.pricing.col_model", "Modell-Name & ID")}</th>
                <th className="px-3 py-2">{t("ui.pricing.col_vendor", "Anbieter")}</th>
                <th className="px-3 py-2">{t("ui.pricing.col_context", "Kontext")}</th>
                <th className="px-3 py-2 text-right">{t("ui.pricing.col_input", "Input / 1M Tokens")}</th>
                <th className="px-3 py-2 text-right">{t("ui.pricing.col_output", "Output / 1M Tokens")}</th>
                <th className="px-3 py-2 text-right">{t("ui.pricing.col_action", "Aktion")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {sichtbar.map((z) => (
                <tr key={z.id} className="text-xs text-[var(--foreground)]">
                  <td className="px-3 py-2">
                    <div className="font-semibold">{z.name || z.id}</div>
                    <div className="select-all font-mono font-sans! text-xs text-[var(--muted-foreground)]">{z.id}</div>
                  </td>
                  <td className="px-3 py-2 font-mono font-sans! text-xs">{z.id.split("/")[0]}</td>
                  <td className="px-3 py-2 font-mono font-sans! text-xs">{z.context_length ? `${Math.round(z.context_length / 1000)}k` : "–"}</td>
                  <td className="px-3 py-2 text-right font-mono font-sans! text-xs">{fmtPrice(z.prompt_1m)}</td>
                  <td className="px-3 py-2 text-right font-mono font-sans! text-xs">{fmtPrice(z.completion_1m)}</td>
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => verwenden(z.id)}
                      className="cursor-pointer rounded-md border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2 py-1 text-xs font-bold text-[var(--ds-success)] transition hover:bg-[var(--ds-bg-subtle)] dark:text-[var(--ds-success)]"
                    >
                      {t("ui.pricing.use_btn", "Verwenden")}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && sichtbar.length === 0 && !error && (
            <p className="py-8 text-center font-mono font-sans! text-xs text-[var(--text-muted)]">
              {t("ui.pricing.empty", "Keine Modelle für diese Filterkombination.")}
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
}
