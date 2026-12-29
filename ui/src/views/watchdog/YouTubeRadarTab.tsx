import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, RefreshCw, Search, Youtube } from "lucide-react";
import { Banner, Button, Card, EmptyState, Input, Select, Skeleton } from "@/components/ui";
import {
  fetchYouTubeChannels,
  fetchYouTubeSettings,
  fetchYouTubeTrends,
  saveYouTubeAutoScan,
  scanYouTube,
  searchYouTube,
  startShortVideo,
  type YouTubeChannel,
  type YouTubeSettings,
  type YouTubeVideo,
} from "@/lib/api/youtube";
import { CheckboxRow, FilterChip } from "@/views/watchdog/shared";
import { AutoScanSwitch, by, useSorted, type SortOption } from "@/views/watchdog/sorting";
import { YouTubeChannelList } from "@/views/watchdog/YouTubeChannelList";
import { YouTubeIdeasDrawer } from "@/views/watchdog/YouTubeIdeasDrawer";
import { YouTubeKeywords, hasWord } from "@/views/watchdog/YouTubeKeywords";
import { YouTubeVideoCard } from "@/views/watchdog/YouTubeVideoCard";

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
  { id: "reach", label: "Stärker als die Kanalgröße", compare: by((v) => v.reach, "ab") },
  { id: "growth", label: "Zuwachs seit dem Vortag", compare: by((v) => (v.is_new ? null : v.views_delta), "ab") },
  { id: "engagement", label: "Meiste Reaktionen (%)", compare: by((v) => v.engagement, "ab") },
  { id: "likes", label: "Meiste Likes", compare: by((v) => v.likes || null, "ab") },
  { id: "comments", label: "Meiste Kommentare", compare: by((v) => v.comments || null, "ab") },
  { id: "small", label: "Kleinste Kanäle", compare: by((v) => v.subs || null) },
  { id: "title", label: "Titel A–Z", compare: by((v) => v.title) },
];

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);
const germanDate = (iso: string) => iso.split("-").reverse().join(".");

export function YouTubeRadarTab() {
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
  const [ideasFor, setIdeasFor] = useState<YouTubeVideo | null>(null);
  const [startingId, setStartingId] = useState("");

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

  const start = async (video: YouTubeVideo) => {
    setStartingId(video.video_id);
    setError("");
    try {
      await startShortVideo(video);
      setIdeasFor(null);
      setNotice("Der Kurzvideo-Ablauf ist angelegt. Unter „Für dich“ wartet gleich der Plan auf deine Freigabe.");
    } catch (e) {
      setIdeasFor(null);
      setError(message(e, "Der Kurzvideo-Ablauf konnte nicht gestartet werden."));
    } finally {
      setStartingId("");
    }
  };

  const noKey = settings?.has_key === false;

  return (
    <div className="flex flex-col gap-3 pb-4">
      {noKey && (
        <Banner
          tone="warning"
          title="Es ist kein YouTube-Schlüssel hinterlegt"
          description="Trends und Suche brauchen die Einstellung YOUTUBE_API_KEY in der Datei .env von Archon. Deine beobachteten Kanäle funktionieren auch ohne."
        />
      )}
      {!noKey && settings?.auto_scan && settings.last_error && (
        <Banner tone="warning" title="Die letzte automatische Suche hat nicht geklappt" description={settings.last_error} />
      )}
      {!noKey && settings?.auto_scan && !settings.last_error && settings.last_note && (
        <p className="px-1 text-xs text-[var(--text-secondary)]">Letzte automatische Suche: {settings.last_note}</p>
      )}
      {error && <Banner tone="danger" description={error} onDismiss={() => setError("")} />}
      {notice && <Banner tone="success" description={notice} onDismiss={() => setNotice("")} />}

      <Card className="flex shrink-0 flex-col gap-2.5 p-2.5">
        <div className="flex flex-wrap items-center gap-2 w-[996px]">
          <Select value={region} onChange={(e) => { setRegion(e.target.value); setResults(null); resetFilters(); }} aria-label="Land">
            {REGIONS.map(([id, name]) => (
              <option key={id} value={id}>{name}</option>
            ))}
          </Select>
          {dates.length > 0 && !results && (
            <Select value={date} onChange={(e) => { resetFilters(); void loadTrends(region, e.target.value); }} aria-label="Tag">
              {dates.map((d) => (
                <option key={d} value={d}>{germanDate(d)}</option>
              ))}
            </Select>
          )}
          <form
            className="flex min-w-[240px] flex-1 flex-wrap items-center gap-2"
            onSubmit={(e) => { e.preventDefault(); void search(); }}
          >
            <div className="min-w-[140px] max-w-md flex-1">
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Auf YouTube suchen"
                maxLength={120}
                leadingIcon={<Search className="h-3.5 w-3.5" />}
              />
            </div>
            <Select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Zeitraum der Suche">
              {PERIODS.map(([value, name]) => (
                <option key={value} value={value}>{name}</option>
              ))}
            </Select>
            <Button type="submit" disabled={!query.trim() || busy !== "" || noKey}>
              {busy === "search" ? "Sucht…" : "Suchen"}
            </Button>
          </form>
          <AutoScanSwitch
            checked={settings?.auto_scan ?? false}
            disabled={!settings}
            hint="Sucht jeden Morgen ab 6 Uhr die Trends für Deutschland. Gute Funde stehen dann auch in „Themen für heute“."
            onChange={(next) => void switchAuto(next)}
          />
          <Button variant="primary" onClick={() => void scan()} disabled={busy !== ""}>
            <RefreshCw className={`h-3.5 w-3.5 ${busy === "scan" ? "animate-spin" : ""}`} />
            {busy === "scan" ? "Sucht…" : "Trends holen"}
          </Button>
        </div>
        {videos.length > 0 && (
          <>
            <div className="flex flex-wrap items-center gap-1">
              <FilterChip active={!category} onClick={() => setCategory("")}>Alle {videos.length}</FilterChip>
              {categories.map(([name, count]) => (
                <FilterChip key={name} active={category === name} onClick={() => { setCategory(name); setShown(PAGE); }}>
                  {name} {count}
                </FilterChip>
              ))}
            </div>
            <YouTubeKeywords videos={videos} active={word} onChange={(next) => { setWord(next); setShown(PAGE); }} />
          </>
        )}
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
          {results && (
            <Button size="xs" onClick={() => { setResults(null); resetFilters(); }}>
              <ArrowLeft className="h-3.5 w-3.5" />
              Zurück zu den Trends
            </Button>
          )}
          {results ? `„${results.query}“: ` : ""}
          {filtered.length} Videos
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <CheckboxRow checked={onlySmall} onChange={setOnlySmall} label="Nur kleine Kanäle (unter 100.000)" />
          {control}
        </div>
      </div>

      {loading && !results ? (
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((n) => (
            <Skeleton key={n} className="h-72 w-full" />
          ))}
        </div>
      ) : sorted.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            icon={<Youtube className="h-4 w-4" />}
            title={videos.length > 0 ? "Kein Video passt zu diesen Filtern" : results ? "Nichts gefunden" : "Noch keine Trends geholt"}
            description={
              videos.length > 0 || results
                ? "Nimm einen Filter heraus oder wähle einen anderen Begriff oder Zeitraum."
                : "„Trends holen“ durchsucht alle YouTube-Kategorien nach den stärksten Videos der letzten drei Tage."
            }
          />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-4">
            {sorted.slice(0, shown).map((video) => (
              <YouTubeVideoCard
                key={video.video_id}
                video={video}
                starting={startingId === video.video_id}
                onIdeas={() => setIdeasFor(video)}
                onStart={() => void start(video)}
              />
            ))}
          </div>
          {sorted.length > shown && (
            <Button className="self-center" onClick={() => setShown(shown + PAGE)}>
              Weitere {Math.min(PAGE, sorted.length - shown)} anzeigen
            </Button>
          )}
        </>
      )}

      <YouTubeChannelList channels={channels} onChanged={loadChannels} onError={setError} />

      {ideasFor && (
        <YouTubeIdeasDrawer
          key={ideasFor.video_id}
          video={ideasFor}
          starting={startingId === ideasFor.video_id}
          onStart={() => void start(ideasFor)}
          onClose={() => setIdeasFor(null)}
        />
      )}
    </div>
  );
}
