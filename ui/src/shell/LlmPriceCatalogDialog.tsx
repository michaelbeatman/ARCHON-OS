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
import { RefreshCw, Search, Star } from "lucide-react";
import { Button, Chip, Hint, Input, Modal, PillFilter, Select } from "@/components/ui";
import { apiFetch } from "@/lib/api";

interface PreisZeile {
  id: string;
  name?: string;
  prompt_1m?: number;
  completion_1m?: number;
  context_length?: number;
}

type SortKey = "price_asc" | "price_desc" | "alpha_asc" | "context_desc";
type QuickFilter = "all" | "favorites" | "free" | "cheap";

const FAVORITES_KEY = "archon:model-favorites";

function readFavorites(): string[] {
  try {
    const list = JSON.parse(window.localStorage.getItem(FAVORITES_KEY) || "[]") as unknown;
    return Array.isArray(list) ? list.map(String) : [];
  } catch {
    return [];
  }
}

const tokens = (value?: number) => (!value ? "–" : value >= 1_000_000 ? `${Math.round(value / 100_000) / 10} Mio.` : `${Math.round(value / 1000)} Tsd.`);

function closeDialog(): void {
  window.dispatchEvent(new CustomEvent("archon:close-dialog"));
}

function inferPrefix(id: string): string {
  const m = id.toLowerCase();
  if (m.startsWith("auto/") || m.startsWith("strict-free") || m.startsWith("free-tier")) return "omniroute";
  return id.split("/")[0]?.toLowerCase() || "omniroute";
}

export function LlmPriceCatalogDialog() {
  const [zeilen, setZeilen] = useState<PreisZeile[]>([]);
  const [suchbegriff, setSuchbegriff] = useState("");
  const [provider, setProvider] = useState("openrouter");
  const [vendor, setVendor] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("price_asc");
  const [quick, setQuick] = useState<QuickFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [zeroEgressBlocked, setZeroEgressBlocked] = useState(false);
  const [favorites, setFavorites] = useState<string[]>(readFavorites);
  const [activeModel, setActiveModel] = useState("");

  useEffect(() => {
    void apiFetch<{ settings?: { model_default?: string } }>("/api/hermes/settings")
      .then((d) => setActiveModel(String(d.settings?.model_default || "")))
      .catch(() => setActiveModel(""));
  }, []);

  const toggleFavorite = (id: string) => {
    const next = favorites.includes(id) ? favorites.filter((f) => f !== id) : [...favorites, id];
    setFavorites(next);
    try {
      window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
    } catch {
      /* Merkliste gilt dann nur bis zum Schließen */
    }
  };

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
      switch (quick) {
        case "favorites":
          return favorites.includes(z.id);
        case "free":
          return z.prompt_1m === 0;
        case "cheap":
          return typeof z.prompt_1m === "number" && z.prompt_1m > 0 && z.prompt_1m < 0.5;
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
  }, [zeilen, suchbegriff, provider, vendor, sortKey, quick, favorites]);

  const verwenden = (id: string) => {
    window.dispatchEvent(new CustomEvent("archon:model-selected", { detail: { model: id } }));
    closeDialog();
  };

  const fmtPrice = (v?: number) => (v === 0 ? "kostenlos" : typeof v === "number" && v > 0 && v <= 1000 ? `${v.toFixed(2).replace(".", ",")} $` : "–");

  return (
    <Modal
      open
      onClose={closeDialog}
      size="2xl"
      title="Modelle und Preise"
      subtitle={loading ? "Preise werden geladen …" : `${zeilen.length} Modelle über OpenRouter`}
      footer={
        <>
          <span className="mr-auto text-xs text-[var(--ds-text-muted)]">Preise je 1 Million Tokens. „Verwenden“ gilt für den offenen Chat.</span>
          <Button variant="secondary" onClick={closeDialog}>
            Schließen
          </Button>
        </>
      }
    >
      <div className="flex h-full min-h-[50vh] flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="min-w-[200px] flex-1">
            <Input value={suchbegriff} onChange={(e) => setSuchbegriff(e.target.value)} placeholder="Modell suchen" aria-label="Modell suchen" leadingIcon={<Search className="h-3.5 w-3.5" />} />
          </span>
          <Select value={provider} onChange={(e) => setProvider(e.target.value)} aria-label="Anbieter">
            <option value="openrouter">OpenRouter</option>
            <option value="omniroute">OmniRoute</option>
            <option value="google">Google AI (Gemini)</option>
            <option value="groq">Groq</option>
            <option value="openai">OpenAI</option>
            <option value="nvidia">NVIDIA NIM</option>
          </Select>
          <Select value={vendor} onChange={(e) => setVendor(e.target.value)} aria-label="Hersteller">
            <option value="">Alle Hersteller</option>
            {vendors.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </Select>
          <Select value={sortKey} onChange={(e) => setSortKey(e.target.value as SortKey)} aria-label="Sortierung">
            <option value="price_asc">Günstigste zuerst</option>
            <option value="price_desc">Teuerste zuerst</option>
            <option value="alpha_asc">Nach Name</option>
            <option value="context_desc">Merkt sich am meisten</option>
          </Select>
          <Button variant="secondary" disabled={loading} onClick={() => void load(true)}>
            <RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
            Aktualisieren
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PillFilter<QuickFilter>
            items={[
              { id: "all", label: "Alle" },
              { id: "favorites", label: "Merkliste", count: favorites.length },
              { id: "free", label: "Kostenlos" },
              { id: "cheap", label: "Unter 0,50 $" },
            ]}
            value={quick}
            onChange={setQuick}
            aria-label="Schnellfilter"
          />
          <span className="ml-auto text-xs text-[var(--ds-text-muted)]">
            {sichtbar.length} von {zeilen.length} gezeigt
          </span>
        </div>

        {error ? <Hint tone="bad">Die Preise konnten nicht geladen werden: {error}</Hint> : null}
        {zeroEgressBlocked && zeilen.length === 0 ? (
          <Hint tone="warn">Unter Einstellungen, Sicherheit steht „Alles bleibt hier“. Deshalb werden keine Preise aus dem Internet geholt.</Hint>
        ) : null}

        <div className="min-h-0 flex-1 overflow-y-auto">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[var(--ds-border)] text-xs text-[var(--ds-text-muted)]">
                <th className="w-8" />
                <th className="px-3 py-2 font-normal">Modell</th>
                <th className="px-3 py-2 font-normal">Hersteller</th>
                <th className="px-3 py-2 font-normal">Merkt sich</th>
                <th className="px-3 py-2 font-normal">Lesen</th>
                <th className="px-3 py-2 font-normal">Schreiben</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {sichtbar.map((z) => (
                <tr key={z.id} className="border-b border-[var(--ds-border)]">
                  <td>
                    <button
                      type="button"
                      onClick={() => toggleFavorite(z.id)}
                      aria-pressed={favorites.includes(z.id)}
                      aria-label={`${z.name || z.id} merken`}
                      className="cursor-pointer p-1"
                    >
                      <Star className={favorites.includes(z.id) ? "h-4 w-4 fill-current" : "h-4 w-4"} />
                    </button>
                  </td>
                  <td className="px-3 py-2" title={z.id}>
                    <span className="mr-2 font-semibold">{z.name || z.id}</span>
                    {z.id === activeModel ? <Chip tone="ok">aktiv</Chip> : null}
                  </td>
                  <td className="px-3 py-2 text-[var(--ds-text-muted)]">{z.id.split("/")[0]}</td>
                  <td className="px-3 py-2 text-[var(--ds-text-muted)]">{tokens(z.context_length)}</td>
                  <td className="px-3 py-2 font-semibold tabular-nums">{fmtPrice(z.prompt_1m)}</td>
                  <td className="px-3 py-2 font-semibold tabular-nums">{fmtPrice(z.completion_1m)}</td>
                  <td className="px-3 py-2 text-right">
                    <Button variant="secondary" size="sm" onClick={() => verwenden(z.id)}>
                      Verwenden
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && sichtbar.length === 0 && !error ? (
            <p className="py-8 text-center text-[13px] text-[var(--ds-text-muted)]">
              {quick === "favorites" ? "Noch nichts gemerkt. Der Stern vor einem Modell merkt es." : "Kein Modell passt zum Filter."}
            </p>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}
