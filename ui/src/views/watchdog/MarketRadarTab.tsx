import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, Plus, RefreshCw, Trash2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Button, EmptyState, Switch } from "@/components/ui";
import { Chip, Hint, TextLink, type Tone } from "@/components/ui/Flat";
import { by, useSorted, type SortOption } from "@/views/watchdog/sorting";

interface MarketSnapshot {
  symbol: string;
  name: string;
  asset_class: string;
  provider: string;
  alert_above: number | null;
  alert_below: number | null;
  alert_hit: string;
  price: number | null;
  currency: string;
  change_pct: number | null;
  sma20: number | null;
  sma50: number | null;
  rsi14: number | null;
  signal: string;
  source: string;
  source_url: string;
  fetched_at: string;
}

const FIELD = "h-10 rounded-[10px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-3 text-sm";
const SIGNALS: Record<string, string> = { bullish: "steigend", bearish: "fallend", neutral: "neutral", overbought: "überkauft", oversold: "überverkauft" };

function signalTone(sig: string): Tone {
  if (sig === "bullish") return "ok";
  if (sig === "bearish") return "bad";
  if (sig === "overbought" || sig === "oversold") return "warn";
  return "neutral";
}

const MARKET_SORTS: ReadonlyArray<SortOption<MarketSnapshot>> = [
  { id: "symbol", label: "Symbol A–Z", compare: by((s) => s.symbol) },
  { id: "name", label: "Name A–Z", compare: by((s) => s.name) },
  { id: "winners", label: "Größte Gewinner", compare: by((s) => s.change_pct, "ab") },
  { id: "losers", label: "Größte Verlierer", compare: by((s) => s.change_pct) },
  {
    id: "movement",
    label: "Stärkste Bewegung",
    compare: by((s) => (s.change_pct === null ? null : Math.abs(s.change_pct)), "ab"),
  },
  { id: "rsi", label: "RSI, höchster zuerst", compare: by((s) => s.rsi14, "ab") },
  { id: "signal", label: "Signal", compare: by((s) => s.signal) },
  { id: "date", label: "Zuletzt abgefragt", compare: by((s) => s.fetched_at, "ab") },
];

const SETTINGS_URL = "/api/v1/watchdog/market/settings";

export function MarketRadarTab() {
  const [snapshots, setSnapshots] = useState<MarketSnapshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [autoScan, setAutoScan] = useState<boolean | null>(null);
  const { sorted, control: sortControl } = useSorted("market", snapshots, MARKET_SORTS);

  const [symbol, setSymbol] = useState("");
  const [name, setName] = useState("");
  const [assetClass, setAssetClass] = useState("equity");
  const [provider, setProvider] = useState("yahoo");

  const loadSnapshots = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{ snapshots?: MarketSnapshot[] }>("/api/v1/watchdog/market/snapshots");
      setSnapshots(Array.isArray(data?.snapshots) ? data.snapshots : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Marktdaten konnten nicht geladen werden.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSnapshots();
    apiFetch<{ auto_scan: boolean }>(SETTINGS_URL)
      .then((res) => setAutoScan(res.auto_scan))
      .catch(() => setError("Die Einstellung für die automatische Suche konnte nicht geladen werden."));
  }, [loadSnapshots]);

  const handleAutoScan = async (enabled: boolean) => {
    try {
      const res = await apiFetch<{ auto_scan: boolean }>(SETTINGS_URL, { method: "POST", body: { enabled } });
      setAutoScan(res.auto_scan);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Der Schalter konnte nicht gespeichert werden.");
    }
  };

  const handleAddSymbol = async () => {
    if (!symbol.trim()) return;
    setError(null);
    try {
      await apiFetch("/api/v1/watchdog/market/watchlist", {
        method: "POST",
        body: JSON.stringify({
          symbol: symbol.trim().toUpperCase(),
          name: name.trim() || symbol.trim().toUpperCase(),
          asset_class: assetClass,
          provider,
        }),
      });
      setSymbol("");
      setName("");
      setNotice("Symbol zur Read-Only-Watchlist hinzugefügt.");
      await loadSnapshots();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Symbol konnte nicht gespeichert werden.");
    }
  };

  const handleDelete = async (sym: string) => {
    try {
      await apiFetch(`/api/v1/watchdog/market/watchlist/${encodeURIComponent(sym)}`, { method: "DELETE" });
      await loadSnapshots();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Löschen fehlgeschlagen.");
    }
  };

  const handleScan = async () => {
    setScanning(true);
    setError(null);
    try {
      const res = await apiFetch<{ updated?: number; errors?: Array<{ symbol: string; error: string }> }>(
        "/api/v1/watchdog/market/scan",
        { method: "POST", body: JSON.stringify({}) },
      );
      const errCount = res?.errors?.length ?? 0;
      setNotice(
        `Markt-Scan abgeschlossen: ${res?.updated ?? 0} aktualisiert${errCount > 0 ? `, ${errCount} Fehler` : ""}.`,
      );
      await loadSnapshots();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Markt-Scan fehlgeschlagen.");
    } finally {
      setScanning(false);
    }
  };

  const handleSendToDesk = async (snap: MarketSnapshot) => {
    try {
      const res = await apiFetch<{ brief: string }>("/api/v1/watchdog/market/desk-brief", {
        method: "POST",
        body: JSON.stringify({ snapshot: snap }),
      });
      try {
        sessionStorage.setItem("archon_trading_desk_prefill", res.brief);
        await navigator.clipboard.writeText(res.brief);
      } catch {
        // ignore clipboard restrictions
      }
      setNotice(
        `Verifizierter Markt-Snapshot für ${snap.symbol} kopiert & für den AI-Boardroom Trading Desk vorgemerkt.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Desk-Briefing fehlgeschlagen.");
    }
  };

  const price = (value: number | null) => (value === null ? "—" : value.toLocaleString("de-DE", { maximumFractionDigits: 2 }));
  const change = (value: number | null) => (value === null ? "—" : `${value >= 0 ? "+" : ""}${price(value)} %`);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 px-5 pt-1 pb-3">
      <form
        className="flex shrink-0 flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void handleAddSymbol();
        }}
      >
        <input value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="Symbol, z. B. NVDA" aria-label="Symbol" className={`${FIELD} w-40`} />
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Bezeichnung (optional)" aria-label="Bezeichnung" className={`${FIELD} w-48`} />
        <select value={assetClass} onChange={(e) => setAssetClass(e.target.value)} className={FIELD} aria-label="Art">
          <option value="equity">Aktie</option>
          <option value="etf">ETF</option>
          <option value="crypto">Krypto</option>
          <option value="index">Index</option>
        </select>
        <select value={provider} onChange={(e) => setProvider(e.target.value)} className={FIELD} aria-label="Datenquelle">
          <option value="yahoo">Yahoo Finance</option>
          <option value="coingecko">CoinGecko</option>
        </select>
        <Button type="submit" disabled={!symbol.trim()}>
          <Plus className="h-4 w-4" /> Hinzufügen
        </Button>
        <div className="ml-auto flex items-center gap-3">
          {sortControl}
          <Switch checked={autoScan ?? false} disabled={autoScan === null} onCheckedChange={(next) => void handleAutoScan(next)} label="Stündlich" aria-label="Kurse stündlich holen" />
          <Button variant="primary" onClick={() => void handleScan()} disabled={scanning || snapshots.length === 0}>
            <RefreshCw className={scanning ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
            {scanning ? "Wird geholt" : "Kurse holen"}
          </Button>
        </div>
      </form>

      <Hint>Nur lesen: Archon hat keine Zugänge zu Depots oder Wallets und handelt nicht. Jeder Wert nennt Quelle und Zeitpunkt.</Hint>
      {error ? <Hint tone="bad">{error}</Hint> : null}
      {notice ? (
        <Hint tone="ok">
          {notice} <TextLink onClick={() => setNotice(null)}>OK</TextLink>
        </Hint>
      ) : null}

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
        {!loading && snapshots.length === 0 ? <EmptyState title="Noch keine Werte auf der Liste" description="Füge oben z. B. NVDA (Yahoo) oder BTC (CoinGecko) hinzu." /> : null}
        {sorted.map((s) => (
          <div key={s.symbol} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[10px] border-[1.5px] border-[var(--ds-border)] px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold">
                {s.symbol} <span className="font-normal text-[var(--ds-text-muted)]">{s.name}</span>
              </p>
              <p className="truncate text-[11.5px] text-[var(--ds-text-muted)]">
                {s.source || s.provider} · {s.fetched_at ? s.fetched_at.replace("T", " ").slice(0, 16) : "noch nicht geholt"}
              </p>
            </div>
            <span className="text-xs text-[var(--ds-text-muted)]">
              Ø 20/50 Tage: {price(s.sma20)} / {price(s.sma50)} · RSI {price(s.rsi14)}
            </span>
            {s.signal ? <Chip tone={signalTone(s.signal)}>{SIGNALS[s.signal] ?? s.signal}</Chip> : null}
            <span className="w-32 text-right text-sm font-semibold">
              {s.price === null ? "—" : `${price(s.price)} ${s.currency}`}
              <span className={`block text-xs font-normal ${(s.change_pct ?? 0) >= 0 ? "text-emerald-700 dark:text-emerald-300" : "text-[var(--ds-danger)]"}`}>{change(s.change_pct)}</span>
            </span>
            <Button onClick={() => void handleSendToDesk(s)} disabled={s.price === null} title="Stand kopieren und für den Trading Desk im Boardroom vormerken">
              Ans Desk <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" aria-label={`${s.symbol} entfernen`} onClick={() => void handleDelete(s.symbol)}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
