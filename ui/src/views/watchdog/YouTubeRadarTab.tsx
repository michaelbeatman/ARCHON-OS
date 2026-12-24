import { useCallback, useEffect, useState } from "react";
import { Copy, ExternalLink, Flame, Plus, RefreshCw, Trash2, Youtube } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Select } from "@/components/ui";

interface YouTubeTrendItem {
  video_id: string;
  rank: number;
  title: string;
  channel: string;
  category: string;
  views: number;
  views_delta: number;
  is_new: boolean;
  url: string;
  thumbnail: string;
  published_text: string;
  fetched_at: string;
}

interface WatchedChannel {
  channel_id: string;
  name: string;
  category: string;
}

export function YouTubeRadarTab() {
  const [region, setRegion] = useState("DE");
  const [date, setDate] = useState("");
  const [availableDates, setAvailableDates] = useState<string[]>([]);
  const [items, setItems] = useState<YouTubeTrendItem[]>([]);
  const [channels, setChannels] = useState<WatchedChannel[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [newChannelId, setNewChannelId] = useState("");
  const [newChannelName, setNewChannelName] = useState("");
  const [newChannelCat, setNewChannelCat] = useState("KI & Tech");

  const loadAll = useCallback(async (reg: string, snapDate?: string) => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ region: reg });
      if (snapDate) qs.set("date", snapDate);
      const [tr, ch] = await Promise.all([
        apiFetch<{ items?: YouTubeTrendItem[]; available_dates?: string[]; snapshot_date?: string }>(
          `/api/v1/watchdog/youtube/trends?${qs.toString()}`,
        ),
        apiFetch<{ channels?: WatchedChannel[] }>("/api/v1/watchdog/youtube/channels"),
      ]);
      setItems(Array.isArray(tr?.items) ? tr.items : []);
      setAvailableDates(Array.isArray(tr?.available_dates) ? tr.available_dates : []);
      if (!snapDate && tr?.snapshot_date) setDate(tr.snapshot_date);
      setChannels(Array.isArray(ch?.channels) ? ch.channels : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "YouTube-Radar konnte nicht geladen werden.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll(region);
  }, [region, loadAll]);

  const handleScan = async () => {
    setScanning(true);
    setError(null);
    try {
      const res = await apiFetch<{ saved?: number }>("/api/v1/watchdog/youtube/scan", {
        method: "POST",
        body: JSON.stringify({ region, include_watched_channels: true }),
      });
      setNotice(`YouTube-Scan (${region}) abgeschlossen: ${res?.saved ?? 0} Videos erfasst.`);
      await loadAll(region);
    } catch (e) {
      setError(e instanceof Error ? e.message : "YouTube-Scan fehlgeschlagen.");
    } finally {
      setScanning(false);
    }
  };

  const handleAddChannel = async () => {
    if (!newChannelId.trim() || !newChannelName.trim()) return;
    try {
      await apiFetch("/api/v1/watchdog/youtube/channels", {
        method: "POST",
        body: JSON.stringify({
          channel_id: newChannelId.trim(),
          name: newChannelName.trim(),
          category: newChannelCat.trim() || "KI & Tech",
        }),
      });
      setNewChannelId("");
      setNewChannelName("");
      setNotice("Kanal zur RSS-Watchlist hinzugefügt.");
      await loadAll(region, date);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Kanal konnte nicht gespeichert werden.");
    }
  };

  const handleRemoveChannel = async (cid: string) => {
    try {
      await apiFetch(`/api/v1/watchdog/youtube/channels/${encodeURIComponent(cid)}`, { method: "DELETE" });
      await loadAll(region, date);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Entfernen fehlgeschlagen.");
    }
  };

  const handleCopyBrief = async (item: YouTubeTrendItem) => {
    try {
      const res = await apiFetch<{ brief: string }>("/api/v1/watchdog/youtube/brief", {
        method: "POST",
        body: JSON.stringify({
          title: item.title,
          channel: item.channel,
          category: item.category,
          url: item.url,
          views: item.views,
          views_delta: item.views_delta,
        }),
      });
      await navigator.clipboard.writeText(res.brief);
      setNotice(`Content-Brief für „${item.title.slice(0, 40)}…“ in die Zwischenablage kopiert.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Content-Brief konnte nicht erzeugt werden.");
    }
  };

  return (
    <div className="flex flex-col gap-3">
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

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-2.5">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
          <Youtube className="h-4 w-4 text-[var(--ds-danger)]" />
          <span>YouTube-Trend-Radar</span>
        </div>

        <Select value={region} onChange={(e) => setRegion(e.target.value)} className="h-8 w-24 text-xs" aria-label="Region">
          <option value="DE">DE</option>
          <option value="US">US</option>
          <option value="GB">GB</option>
          <option value="AT">AT</option>
          <option value="CH">CH</option>
        </Select>

        {availableDates.length > 0 && (
          <Select
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              void loadAll(region, e.target.value);
            }}
            className="h-8 w-36 text-xs"
            aria-label="Snapshot-Datum"
          >
            {availableDates.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </Select>
        )}

        <Badge tone="neutral">{items.length} Videos</Badge>

        <div className="ml-auto flex items-center gap-1.5">
          <Button variant="primary" size="xs" onClick={() => void handleScan()} disabled={scanning}>
            <RefreshCw className={`h-3.5 w-3.5 ${scanning ? "animate-spin" : ""}`} />
            {scanning ? "Scanne…" : "Jetzt scannen"}
          </Button>
        </div>
      </div>

      {/* RSS-Kanal-Watchlist */}
      <Card>
        <CardHeader className="py-2.5">
          <CardTitle className="text-xs">Feste YouTube-Kanal-Watchlist (Atom-RSS, key-frei)</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={newChannelId}
              onChange={(e) => setNewChannelId(e.target.value)}
              placeholder="Channel-ID (z. B. UC...)"
              className="h-8 w-52 text-xs"
            />
            <Input
              value={newChannelName}
              onChange={(e) => setNewChannelName(e.target.value)}
              placeholder="Kanalname"
              className="h-8 w-44 text-xs"
            />
            <Input
              value={newChannelCat}
              onChange={(e) => setNewChannelCat(e.target.value)}
              placeholder="Kategorie"
              className="h-8 w-36 text-xs"
            />
            <Button variant="secondary" size="xs" onClick={() => void handleAddChannel()} disabled={!newChannelId.trim() || !newChannelName.trim()}>
              <Plus className="h-3.5 w-3.5" />
              Kanal hinzufügen
            </Button>
          </div>
          {channels.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {channels.map((ch) => (
                <span
                  key={ch.channel_id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-0.5 text-xs"
                >
                  <strong>{ch.name}</strong>
                  <span className="text-[var(--text-muted)]">({ch.category})</span>
                  <button
                    type="button"
                    onClick={() => void handleRemoveChannel(ch.channel_id)}
                    className="text-[var(--text-muted)] hover:text-[var(--ds-danger)] cursor-pointer"
                    title="Entfernen"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Trend-Liste */}
      {!loading && items.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-xs text-[var(--text-muted)]">
            Noch kein YouTube-Snapshot für <strong>{region}</strong> vorhanden. Klicke oben auf <strong>Jetzt scannen</strong>.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <Card key={item.video_id} className="flex flex-col justify-between overflow-hidden">
              <div>
                {item.thumbnail && (
                  <img src={item.thumbnail} alt={item.title} className="h-36 w-full object-cover" loading="lazy" />
                )}
                <div className="flex flex-col gap-1.5 p-3">
                  <div className="flex items-center justify-between gap-1 text-xs">
                    <Badge tone="neutral">#{item.rank} · {item.category}</Badge>
                    <div className="flex items-center gap-1">
                      {item.is_new && <Badge tone="warning">NEU</Badge>}
                      {item.views_delta > 0 && (
                        <Badge tone="success">
                          <Flame className="mr-0.5 inline h-3 w-3" />
                          +{item.views_delta.toLocaleString("de-DE")}
                        </Badge>
                      )}
                    </div>
                  </div>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    className="line-clamp-2 text-xs font-semibold text-[var(--text-primary)] hover:underline"
                  >
                    {item.title}
                  </a>
                  <p className="text-xs text-[var(--text-muted)]">
                    {item.channel} · {item.views.toLocaleString("de-DE")} Views
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between gap-1.5 border-t border-[var(--border-subtle)] bg-[var(--surface-muted)]/50 px-3 py-2">
                <Button variant="secondary" size="xs" onClick={() => void handleCopyBrief(item)}>
                  <Copy className="h-3 w-3" />
                  Content-Brief
                </Button>
                <a
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ds-accent)] hover:underline"
                >
                  YouTube <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
