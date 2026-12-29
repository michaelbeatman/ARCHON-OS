import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, RefreshCw, Search } from "lucide-react";
import { Button, EmptyState, Input, Skeleton, Switch } from "@/components/ui";
import { Hint, Pane, TextLink } from "@/components/ui/Flat";
import {
  fetchYouTubeChannels,
  fetchYouTubeSettings,
  fetchYouTubeTrends,
  saveYouTubeAutoScan,
  scanYouTube,
  searchYouTube,
  type YouTubeChannel,
  type YouTubeSettings,
  type YouTubeVideo,
} from "@/lib/api/youtube";
import { by, useSorted, type SortOption } from "@/views/watchdog/sorting";
import { YouTubeChannelList } from "@/views/watchdog/YouTubeChannelList";
import { VideoDetail, VideoRow, useFavorites } from "@/views/watchdog/YouTubeDetail";
import { hasWord, wordCounts } from "@/views/watchdog/youtubeWords";

const FIELD = "h-10 rounded-[10px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-3 text-sm";

const REGIONS: ReadonlyArray<[string, string]> = [
  ["DE", "Deutschland"],
  ["AT", "Österreich"],
  ["CH", "Schweiz"],
  ["US", "USA"],
  ["GB", "Großbritannien"],
  ["FR", "Frankreich"],
  ["ES", "Spanien"],
  ["IT", "Italien"],
];
const PERIODS: ReadonlyArray<[number, string]> = [
  [7, "Letzte 7 Tage"],
  [30, "Letzte 30 Tage"],
  [365, "Letztes Jahr"],
  [0, "Jederzeit"],
];
const SMALL_CHANNEL = 100_000;
const PAGE = 60;

const SORTS: ReadonlyArray<SortOption<YouTubeVideo>> = [
  { id: "views", label: "Meiste Aufrufe", compare: by((v) => v.views, "ab") },
  { id: "date", label: "Neueste zuerst", compare: by((v) => Date.parse(v.published_at), "ab") },
  { id: "speed", label: "Aufrufe pro Stunde", compare: by((v) => v.views_per_hour, "ab") },
  { id: "reach", label: "Stärkster Ausreißer", compare: by((v) => v.reach, "ab") },
  { id: "growth", label: "Zuwachs seit dem Vortag", compare: by((v) => (v.is_new ? null : v.views_delta), "ab") },
  { id: "engagement", label: "Meiste Reaktionen (%)", compare: by((v) => v.engagement, "ab") },
  { id: "likes", label: "Meiste Likes", compare: by((v) => v.likes || null, "ab") },
  { id: "comments", label: "Meiste Kommentare", compare: by((v) => v.comments || null, "ab") },
  { id: "small", label: "Kleinste Kanäle", compare: by((v) => v.subs || null) },
  { id: "title", label: "Titel A–Z", compare: by((v) => v.title) },
];

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);
const germanDate = (iso: string) => iso.split("-").reverse().join(".");

export function YouTubeRadarTab({ onSummary }: { onSummary: (text: string) => void }) {
  const [region, setRegion] = useState("DE");
  const [date, setDate] = useState("");
  const [dates, setDates] = useState<string[]>([]);
  const [trends, setTrends] = useState<YouTubeVideo[]>([]);
  const [results, setResults] = useState<{ query: string; items: YouTubeVideo[] } | null>(null);
  const [channels, setChannels] = useState<YouTubeChannel[]>([]);
  const [settings, setSettings] = useState<YouTubeSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"scan" | "search" | "">("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [query, setQuery] = useState("");
  const [days, setDays] = useState(30);
  const [category, setCategory] = useState("");
  const [word, setWord] = useState("");
  const [onlySmall, setOnlySmall] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [selectedId, setSelectedId] = useState("");
  const [favorites, toggleFavorite] = useFavorites();

  const loadTrends = useCallback(async (reg: string, day: string) => {
    setLoading(true);
    try {
      const data = await fetchYouTubeTrends(reg, day);
      setTrends(data.items);
      setDates(data.available_dates);
      setDate(data.snapshot_date);
    } catch (e) {
      setError(message(e, "Der YouTube-Radar konnte nicht geladen werden."));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadChannels = useCallback(async () => {
    setChannels((await fetchYouTubeChannels()).channels);
  }, []);

  useEffect(() => {
    void loadTrends(region, "");
  }, [region, loadTrends]);

  useEffect(() => {
    fetchYouTubeSettings()
      .then(setSettings)
      .catch((e) => setError(message(e, "Die Einstellungen konnten nicht geladen werden.")));
    loadChannels().catch((e) => setError(message(e, "Die Kanäle konnten nicht geladen werden.")));
  }, [loadChannels]);

  const videos = results?.items ?? trends;
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const video of videos) counts.set(video.category, (counts.get(video.category) ?? 0) + 1);
    return [...counts].sort((a, b) => a[0].localeCompare(b[0], "de"));
  }, [videos]);
  const filtered = useMemo(
    () =>
      videos.filter(
        (v) =>
          (!category || v.category === category) &&
          (!word || hasWord(v, word)) &&
          (!onlySmall || (v.subs > 0 && v.subs < SMALL_CHANNEL)),
      ),
    [videos, category, word, onlySmall],
  );
  const { sorted, control } = useSorted("youtube", filtered, SORTS);

  const counts = useMemo(() => wordCounts(videos), [videos]);
  const selected = sorted.find((v) => v.video_id === selectedId) ?? sorted[0] ?? null;

  useEffect(() => {
    onSummary(loading ? "Trends werden geladen" : `${trends.length} Videos in den Trends${date ? `, Stand ${germanDate(date)}` : ""}`);
  }, [loading, trends.length, date, onSummary]);

  const resetFilters = () => {
    setCategory("");
    setWord("");
    setShown(PAGE);
  };

  const scan = async () => {
    setBusy("scan");
    setError("");
    setNotice("");
    try {
      const res = await scanYouTube(region);
      setNotice([`${res.saved} Videos gefunden.`, ...res.warnings].join(" "));
      setResults(null);
      resetFilters();
      await loadTrends(region, "");
    } catch (e) {
      setError(message(e, "Die Suche ist fehlgeschlagen."));
    } finally {
      setBusy("");
    }
  };

  const search = async () => {
    const text = query.trim();
    if (!text) return;
    setBusy("search");
    setError("");
    setNotice("");
    try {
      setResults({ query: text, items: (await searchYouTube(text, region, days)).items });
      resetFilters();
    } catch (e) {
      setError(message(e, "Die Suche ist fehlgeschlagen."));
    } finally {
      setBusy("");
    }
  };

  const switchAuto = async (enabled: boolean) => {
    try {
      setSettings(await saveYouTubeAutoScan(enabled));
    } catch (e) {
      setError(message(e, "Der Schalter konnte nicht gespeichert werden."));
    }
  };

  const noKey = settings?.has_key === false;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 px-5 pt-1 pb-3">
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <form
          className="flex min-w-[240px] max-w-md flex-1 items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void search();
          }}
        >
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Auf YouTube suchen" aria-label="Auf YouTube suchen" maxLength={120} leadingIcon={<Search className="h-4 w-4" />} />
          <Button type="submit" disabled={!query.trim() || busy !== "" || noKey}>
            {busy === "search" ? "Sucht …" : "Suchen"}
          </Button>
        </form>
        <select className={FIELD} value={region} onChange={(e) => { setRegion(e.target.value); setResults(null); resetFilters(); }} aria-label="Land">
          {REGIONS.map(([id, name]) => (
            <option key={id} value={id}>{name}</option>
          ))}
        </select>
        <select className={FIELD} value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Zeitraum der Suche">
          {PERIODS.map(([value, name]) => (
            <option key={value} value={value}>{name}</option>
          ))}
        </select>
        {dates.length > 0 && !results ? (
          <select className={FIELD} value={date} onChange={(e) => { resetFilters(); void loadTrends(region, e.target.value); }} aria-label="Stand der Trends">
            {dates.map((d) => (
              <option key={d} value={d}>Stand {germanDate(d)}</option>
            ))}
          </select>
        ) : null}
        <select className={FIELD} value={category} onChange={(e) => { setCategory(e.target.value); setShown(PAGE); }} aria-label="Thema">
          <option value="">Thema: Alle</option>
          {categories.map(([name, count]) => (
            <option key={name} value={name}>{name} ({count})</option>
          ))}
        </select>
        <div className="ml-auto flex items-center gap-3">
          <Switch checked={settings?.auto_scan ?? false} disabled={!settings} onCheckedChange={(next) => void switchAuto(next)} label="Täglich" aria-label="Täglich automatisch suchen" title="Sucht jeden Morgen ab 6 Uhr die Trends für Deutschland. Gute Funde stehen dann auch in „Themen für heute“." />
          <Button variant="primary" onClick={() => void scan()} disabled={busy !== ""}>
            <RefreshCw className={busy === "scan" ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
            {busy === "scan" ? "Sucht …" : "Trends holen"}
          </Button>
        </div>
      </div>

      {noKey ? <Hint tone="warn">Es ist kein YouTube-Schlüssel hinterlegt. Trends und Suche brauchen YOUTUBE_API_KEY in der Datei .env; beobachtete Kanäle gehen auch ohne.</Hint> : null}
      {!noKey && settings?.auto_scan && settings.last_error ? <Hint tone="warn">Die letzte automatische Suche hat nicht geklappt: {settings.last_error}</Hint> : null}
      {error ? (
        <Hint tone="bad">
          {error} <TextLink onClick={() => setError("")}>OK</TextLink>
        </Hint>
      ) : null}
      {notice ? (
        <Hint tone="ok">
          {notice} <TextLink onClick={() => setNotice("")}>OK</TextLink>
        </Hint>
      ) : null}

      <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
        <div className="min-h-0 space-y-2 lg:overflow-y-auto">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            {results ? (
              <Button onClick={() => { setResults(null); resetFilters(); }}>
                <ArrowLeft className="h-4 w-4" /> Zurück zu den Trends
              </Button>
            ) : null}
            <label className="flex cursor-pointer items-center gap-2 text-[var(--ds-text-secondary)]">
              <input type="checkbox" checked={onlySmall} onChange={(e) => setOnlySmall(e.target.checked)} />
              Nur kleine Kanäle
            </label>
            <span className="text-xs text-[var(--ds-text-muted)]">
              {results ? `„${results.query}“: ` : ""}
              {filtered.length} Videos
            </span>
            {word ? <TextLink onClick={() => setWord("")}>Stichwort „{word}“ aufheben</TextLink> : null}
            <span className="ml-auto">{control}</span>
          </div>
          {loading && !results ? <Skeleton className="h-28 w-full" /> : null}
          {!loading && sorted.length === 0 ? (
            <EmptyState
              title={videos.length > 0 ? "Kein Video passt zu diesen Filtern" : results ? "Nichts gefunden" : "Noch keine Trends geholt"}
              description={videos.length > 0 || results ? "Nimm einen Filter heraus oder wähle einen anderen Begriff." : "„Trends holen“ durchsucht alle Kategorien nach den stärksten Videos der letzten drei Tage."}
            />
          ) : null}
          {sorted.slice(0, shown).map((video) => (
            <VideoRow key={video.video_id} video={video} selected={video === selected} onSelect={() => setSelectedId(video.video_id)} />
          ))}
          {sorted.length > shown ? (
            <Button onClick={() => setShown(shown + PAGE)}>Weitere {Math.min(PAGE, sorted.length - shown)} anzeigen</Button>
          ) : null}
          <YouTubeChannelList channels={channels} onChanged={loadChannels} onError={setError} />
        </div>
        {selected ? (
          <VideoDetail
            key={selected.video_id}
            video={selected}
            counts={counts}
            favorites={favorites}
            onToggleFavorite={toggleFavorite}
            word={word}
            onWord={(next) => { setWord(next); setShown(PAGE); }}
            watched={channels.some((c) => c.channel_id === selected.channel_id)}
            onChannelsChanged={loadChannels}
          />
        ) : (
          <Pane>
            <p className="p-4 text-sm text-[var(--ds-text-muted)]">Wähle links ein Video aus.</p>
          </Pane>
        )}
      </div>
    </div>
  );
}
