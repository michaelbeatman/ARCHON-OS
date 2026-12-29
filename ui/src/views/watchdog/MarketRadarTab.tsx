import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, Plus, RefreshCw, ShieldCheck, Trash2, TrendingUp } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Select } from "@/components/ui";
import { AutoScanSwitch, by, useSorted, type SortOption } from "@/views/watchdog/sorting";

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

function signalTone(sig: string): "success" | "danger" | "warning" | "neutral" {
  if (sig === "bullish") return "success";
  if (sig === "bearish") return "danger";
  if (sig === "overbought" || sig === "oversold") return "warning";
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

  return (
    <div className="flex flex-col gap-3">
      {/* Read-Only Governance-Hinweis */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2 text-xs text-[var(--ds-success)] w-[356px]">
        <span className="flex items-center gap-1.5 font-semibold">
          <ShieldCheck className="h-4 w-4 text-[var(--ds-success)]" />
          M143 Markt-Radar — Strikt Read-Only (0 Broker-/Wallet-Keys, Zitationspflicht pro Datenpunkt)
        </span>
        <Badge tone="success">Paper-Only Kontext</Badge>
      </div>

      {error && (
        <div className="rounded-[var(--radius-sm)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2 text-xs text-[var(--ds-danger)]">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center justify-between rounded-[var(--radius-sm)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-1.5 text-xs text-[var(--ds-success)]">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-xs font-semibold underline cursor-pointer">
            OK
          </button>
        </div>
      )}

      {/* Watchlist hinzufügen + Scan */}
      <Card>
        <CardHeader className="flex w-[996px] flex-row flex-wrap items-center justify-between gap-2 py-2.5">
          <CardTitle className="flex items-center gap-1.5 text-xs">
            <TrendingUp className="h-4 w-4 text-[var(--ds-accent)]" />
            Read-Only Watchlist (Yahoo Finance / CoinGecko — ohne API-Key)
          </CardTitle>
          <div className="flex flex-wrap items-center gap-3">
          {sortControl}
          <AutoScanSwitch
            checked={autoScan ?? false}
            disabled={autoScan === null}
            hint="Holt die Kurse deiner Watchlist einmal pro Stunde."
            onChange={(next) => void handleAutoScan(next)}
          />
          <Button variant="primary" size="xs" onClick={() => void handleScan()} disabled={scanning || snapshots.length === 0}>
            <RefreshCw className={`h-3.5 w-3.5 ${scanning ? "animate-spin" : ""}`} />
            {scanning ? "Scanne…" : "Kurse & Indikatoren scannen"}
          </Button>
          </div>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          <Input
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            placeholder="Symbol (z. B. NVDA, AAPL, BTC)"
            className="h-8 w-44 text-xs"
          />
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Bezeichnung (optional)"
            className="h-8 w-44 text-xs"
          />
          <Select value={assetClass} onChange={(e) => setAssetClass(e.target.value)} className="h-8 w-32 text-xs" aria-label="Asset-Klasse">
            <option value="equity">Aktie</option>
            <option value="etf">ETF</option>
            <option value="crypto">Krypto</option>
            <option value="index">Index</option>
          </Select>
          <Select value={provider} onChange={(e) => setProvider(e.target.value)} className="h-8 w-36 text-xs" aria-label="Datenquelle">
            <option value="yahoo">Yahoo Finance</option>
            <option value="coingecko">CoinGecko</option>
          </Select>
          <Button variant="secondary" size="xs" onClick={() => void handleAddSymbol()} disabled={!symbol.trim()}>
            <Plus className="h-3.5 w-3.5" />
            Hinzufügen
          </Button>
        </CardContent>
      </Card>

      {/* Snapshot-Tabelle */}
      <Card>
        <CardContent className="overflow-x-auto p-0">
          {!loading && snapshots.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--text-muted)]">
              Noch keine Symbole auf der Markt-Watchlist. Füge z. B. <code>NVDA</code> (Yahoo) oder <code>BTC</code> (CoinGecko) hinzu.
            </p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] text-xs uppercase text-[var(--text-muted)]">
                <tr>
                  <th className="px-3 py-2">Symbol</th>
                  <th className="px-3 py-2">Kurs</th>
                  <th className="px-3 py-2">Δ %</th>
                  <th className="px-3 py-2">SMA 20 / 50</th>
                  <th className="px-3 py-2">RSI-14</th>
                  <th className="px-3 py-2">Signal</th>
                  <th className="px-3 py-2">Quelle &amp; Zeitstempel</th>
                  <th className="px-3 py-2 text-right">Aktionen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {sorted.map((s) => (
                  <tr key={s.symbol} className="hover:bg-[var(--surface-muted)]/40">
                    <td className="px-3 py-2 font-mono font-sans! font-bold text-[var(--text-primary)]">
                      {s.symbol}
                      <div className="font-sans text-xs font-normal text-[var(--text-muted)]">
                        {s.name} · {s.asset_class}
                      </div>
                    </td>
                    <td className="px-3 py-2 font-mono font-sans!">
                      {s.price !== null ? `${s.price} ${s.currency}` : "—"}
                    </td>
                    <td className={`px-3 py-2 font-mono font-sans! font-semibold ${(s.change_pct ?? 0) >= 0 ? "text-[var(--ds-success)]" : "text-[var(--ds-danger)]"}`}>
                      {s.change_pct !== null ? `${s.change_pct >= 0 ? "+" : ""}${s.change_pct}%` : "—"}
                    </td>
                    <td className="px-3 py-2 font-mono font-sans! text-xs text-[var(--text-secondary)]">
                      {s.sma20 ?? "—"} / {s.sma50 ?? "—"}
                    </td>
                    <td className="px-3 py-2 font-mono font-sans!">{s.rsi14 ?? "—"}</td>
                    <td className="px-3 py-2">
                      <Badge tone={signalTone(s.signal)}>{s.signal}</Badge>
                    </td>
                    <td className="px-3 py-2 text-xs text-[var(--text-muted)]">
                      <div>{s.source || s.provider}</div>
                      <div className="font-mono font-sans!">{s.fetched_at ? s.fetched_at.replace("T", " ").slice(0, 19) : "Noch nicht gescannt"}</div>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => void handleSendToDesk(s)}
                          disabled={s.price === null}
                          title="Verifizierten Markt-Kontext an Boardroom Trading Desk übergeben"
                        >
                          Trading Desk <ArrowUpRight className="h-3 w-3" />
                        </Button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(s.symbol)}
                          className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--ds-danger)] cursor-pointer"
                          title="Entfernen"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
