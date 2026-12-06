// Automatisch konvertiert aus dem klassischen Markup (static/index.html).
// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.
// Die Preisliste wird jetzt echt aus /api/llm-providers/prices geladen;
// 「Verwenden」 setzt das Modell für die aktuelle Chat-Session.
import { useEffect, useState } from "react";

type PreisZeile = {
  id: string;
  name?: string;
  prompt_1m?: number;
  completion_1m?: number;
  context_length?: number;
};

export function LlmPriceCatalogModalView() {
  const [zeilen, setZeilen] = useState<PreisZeile[]>([]);
  const [suchbegriff, setSuchbegriff] = useState("");

  useEffect(() => {
    let alive = true;
    fetch("/api/llm-providers/prices")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d: { prices?: Record<string, PreisZeile> }) => {
        if (!alive) return;
        const rows = Object.entries(d.prices || {}).map(([id, v]) => ({ ...v, id }));
        rows.sort((a, b) => (a.prompt_1m ?? 0) - (b.prompt_1m ?? 0));
        setZeilen(rows);
      })
      .catch(() => { if (alive) setZeilen([]); });
    return () => { alive = false; };
  }, []);

  const sichtbar = zeilen
    .filter((z) => !suchbegriff || `${z.id} ${z.name || ""}`.toLowerCase().includes(suchbegriff.toLowerCase()))
    .slice(0, 400);

  const verwenden = (id: string) => {
    window.dispatchEvent(new CustomEvent("archon:model-selected", { detail: { model: id } }));
    window.dispatchEvent(new CustomEvent("archon:close-dialog"));
  };

  return (
    <>
<div id="llm-price-catalog-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="llm-price-catalog-modal-heading-jb797">
          <div className="w-full max-w-4xl h-[85vh] bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between p-4 border-b border-[var(--border)] bg-[var(--secondary)] shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-circle-dollar-sign w-5 h-5" data-lucide-rendered="circle-dollar-sign"><circle cx="12" cy="12" r="10" /><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8" /><path d="M12 18V6" /></svg>
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 data-i18n="ui.pricing.title" className="text-sm font-bold font-mono text-[var(--foreground)] uppercase tracking-wider" id="llm-price-catalog-modal-heading-jb797">Modell-Preise &amp; Katalog</h4>
                    <span data-i18n="ui.pricing.live_api" className="px-2 py-0.5 rounded-full text-[9.5px] font-mono font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">Live API</span>
                  </div>
                  <p data-i18n="ui.pricing.intro" className="text-[10.5px] text-[var(--muted-foreground)]">Offizielle Preise pro 1 Million Tokens (Input / Output) direkt via OpenRouter API</p>
                </div>
              </div>
              <button type="button" data-legacy-click="closePriceCatalogModal()" className="w-8 h-8 rounded-lg border border-[var(--border)] hover:bg-[var(--card)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] flex items-center justify-center cursor-pointer transition" aria-label="Close">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
              </button>
            </div>
            <div className="p-3 border-b border-[var(--border)] bg-[var(--card)] space-y-2 shrink-0">
              <div className="flex items-center gap-2 flex-wrap">
                <div className="relative flex-1 min-w-[200px]">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)] pointer-events-none" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
                  <input data-i18n-placeholder="ui.pricing.search_placeholder" type="text" id="llm-price-search" value={suchbegriff} onChange={(e) => setSuchbegriff(e.target.value)} placeholder="Modell durchsuchen (z.B. deepseek, claude, gpt-4o, flash, qwen)..." className="w-full bg-[var(--background)] border border-[var(--border)] rounded-xl pl-9 pr-8 py-1.5 text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100 font-medium shadow-2xs" />
                  <button data-i18n-title="ui.pricing.clear_search_title" type="button" data-legacy-click="document.getElementById('llm-price-search').value=''; filterPriceModalTable();" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)] hover:text-[var(--foreground)] text-xs cursor-pointer p-0.5" title="Suchfeld leeren">✕</button>
                </div>
                <div data-i18n-title="ui.pricing.provider_title" className="flex items-center gap-1.5 shrink-0" title="Routing-Provider / Gateway auswählen (z. B. OpenRouter oder OmniRoute)">
                  <span data-i18n="ui.pricing.provider" className="text-[10px] font-mono font-bold uppercase text-[var(--muted-foreground)]">Provider:</span>
                  <select id="llm-price-provider-select" data-legacy-change="onPriceModalProviderChange(this.value)" className="bg-[var(--background)] border border-[var(--border)] rounded-xl px-2.5 py-1.5 text-xs text-[var(--foreground)] font-mono font-bold cursor-pointer shadow-2xs focus:outline-none shrink-0">
                    <option value="openrouter" selected>OpenRouter</option>
                    <option value="omniroute">OmniRoute</option>
                    <option value="google">Google AI (Gemini)</option>
                    <option value="groq">Groq</option>
                    <option value="openai">OpenAI</option>
                    <option value="nvidia">NVIDIA NIM</option>
                  </select>
                </div>
                <select data-i18n-title="ui.pricing.vendor_title" id="llm-price-vendor-select" data-legacy-change="filterPriceModalTable()" className="bg-[var(--background)] border border-[var(--border)] rounded-xl px-2.5 py-1.5 text-xs text-[var(--foreground)] font-mono font-medium cursor-pointer shadow-2xs focus:outline-none shrink-0" title="Nach Sprachmodell-Hersteller filtern">
                  <option data-i18n="ui.pricing.vendor_all" value="" selected>Hersteller: Alle</option>
                </select>
                <select data-i18n-title="ui.pricing.sort_title" id="llm-price-sort" data-legacy-change="filterPriceModalTable()" className="bg-[var(--background)] border border-[var(--border)] rounded-xl px-2.5 py-1.5 text-xs text-[var(--foreground)] font-mono font-medium cursor-pointer shadow-2xs focus:outline-none shrink-0" title="Sortierung wählen">
                  <option data-i18n="ui.pricing.sort_cheapest" value="price_asc" selected>Sortierung: Günstigste zuerst</option>
                  <option data-i18n="ui.pricing.sort_priciest" value="price_desc">Sortierung: Teuerste zuerst</option>
                  <option data-i18n="ui.pricing.sort_alpha" value="alpha_asc">Sortierung: Alphabetisch (A - Z)</option>
                  <option data-i18n="ui.pricing.sort_context" value="context_desc">Sortierung: Größter Kontext</option>
                </select>
                <span id="llm-price-modal-count" className="text-xs font-mono text-[var(--muted-foreground)] shrink-0 font-medium">Lade Preise...</span>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 custom-scrollbar">
                <span data-i18n="ui.pricing.filter_label" className="text-[10px] font-mono text-[var(--muted-foreground)] font-bold uppercase shrink-0">Filter:</span>
                <button data-i18n="ui.pricing.filter_all" type="button" data-legacy-click="setPriceModalFilter('all')" className="px-2 py-0.5 rounded-md bg-[var(--secondary)] hover:bg-[var(--border)] text-[10.5px] font-mono font-medium transition cursor-pointer">Alle</button>
                <button data-i18n="ui.pricing.filter_free" type="button" data-legacy-click="setPriceModalFilter('free')" className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[10.5px] font-mono font-bold transition cursor-pointer">Kostenlos ($0)</button>
                <button type="button" data-legacy-click="setPriceModalFilter('deepseek')" className="px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20 text-[10.5px] font-mono font-bold transition cursor-pointer">DeepSeek</button>
                <button data-i18n="ui.pricing.filter_cheap" type="button" data-legacy-click="setPriceModalFilter('cheap')" className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 text-[10.5px] font-mono font-bold transition cursor-pointer">&lt; $0.50 / 1M</button>
                <button type="button" data-legacy-click="setPriceModalFilter('openai')" className="px-2 py-0.5 rounded-md bg-[var(--secondary)] hover:bg-[var(--border)] text-[10.5px] font-mono font-medium transition cursor-pointer">OpenAI</button>
                <button type="button" data-legacy-click="setPriceModalFilter('anthropic')" className="px-2 py-0.5 rounded-md bg-[var(--secondary)] hover:bg-[var(--border)] text-[10.5px] font-mono font-medium transition cursor-pointer">Anthropic</button>
                <button type="button" data-legacy-click="setPriceModalFilter('google')" className="px-2 py-0.5 rounded-md bg-[var(--secondary)] hover:bg-[var(--border)] text-[10.5px] font-mono font-medium transition cursor-pointer">Google</button>
                <button type="button" data-legacy-click="setPriceModalFilter('meta')" className="px-2 py-0.5 rounded-md bg-[var(--secondary)] hover:bg-[var(--border)] text-[10.5px] font-mono font-medium transition cursor-pointer">Llama</button>
              </div>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-2">
              <table className="w-full border-collapse text-left">
                <thead className="sticky top-0 bg-[var(--card)] z-10 border-b border-[var(--border)]">
                  <tr className="text-[10px] font-mono font-bold uppercase text-[var(--muted-foreground)]">
                    <th data-i18n="ui.pricing.col_model" className="py-2 px-3">Modell-Name &amp; ID</th>
                    <th data-i18n="ui.pricing.col_vendor" className="py-2 px-3">Anbieter</th>
                    <th data-i18n="ui.pricing.col_context" className="py-2 px-3">Kontext</th>
                    <th data-i18n="ui.pricing.col_input" className="py-2 px-3 text-right">Input / 1M Tokens</th>
                    <th data-i18n="ui.pricing.col_output" className="py-2 px-3 text-right">Output / 1M Tokens</th>
                    <th data-i18n="ui.pricing.col_action" className="py-2 px-3 text-right">Aktion</th>
                  </tr>
                </thead>
                <tbody id="llm-price-table-body" className="divide-y divide-[var(--border)]">
                  {sichtbar.map((z) => (
                    <tr key={z.id} className="text-[11px] text-[var(--foreground)]">
                      <td className="py-2 px-3"><div className="font-semibold">{z.name || z.id}</div><div className="font-mono text-[10px] text-[var(--muted-foreground)] select-all">{z.id}</div></td>
                      <td className="py-2 px-3 font-mono text-[10px]">{z.id.split("/")[0]}</td>
                      <td className="py-2 px-3 font-mono text-[10px]">{z.context_length ? `${Math.round(z.context_length / 1000)}k` : "–"}</td>
                      <td className="py-2 px-3 text-right font-mono text-[10px]">{typeof z.prompt_1m === "number" && z.prompt_1m >= 0 && z.prompt_1m <= 1000 ? `$${z.prompt_1m.toFixed(2)}` : "–"}</td>
                      <td className="py-2 px-3 text-right font-mono text-[10px]">{typeof z.completion_1m === "number" && z.completion_1m >= 0 && z.completion_1m <= 1000 ? `$${z.completion_1m.toFixed(2)}` : "–"}</td>
                      <td className="py-2 px-3 text-right">
                        <button type="button" onClick={() => verwenden(z.id)} className="px-2 py-1 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-[10px] font-bold hover:bg-emerald-500/25">Verwenden</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="p-3 border-t border-[var(--border)] bg-[var(--secondary)] flex items-center justify-between shrink-0">
              <span data-i18n="ui.pricing.cache_note" className="text-[10.5px] font-mono text-[var(--muted-foreground)]">Preise werden 1 Stunde im RAM gecacht und laufend von OpenRouter bezogen.</span>
              <button data-i18n="ui.common.close" type="button" data-legacy-click="closePriceCatalogModal()" className="px-4 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-mono font-bold cursor-pointer transition">Schließen</button>
            </div>
          </div>
        </div>
    </>
  );
}
