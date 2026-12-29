import { apiFetch } from "./client";

const BASE = "/api/v1/watchdog/youtube";

export interface YouTubeVideo {
  video_id: string;
  rank: number;
  title: string;
  channel: string;
  category: string;
  description: string;
  origin: "" | "kategorie" | "hitliste" | "kanal" | "suche";
  channel_id?: string;
  views: number;
  views_delta: number;
  is_new: boolean;
  likes: number;
  comments: number;
  /** 0 heißt: unbekannt oder vom Kanal verborgen. */
  subs: number;
  duration_sec: number;
  published_at: string;
  url: string;
  thumbnail: string;
  fetched_at: string;
  /** Aufrufe geteilt durch Abonnenten. */
  reach: number | null;
  /** Likes und Kommentare in Prozent der Aufrufe. */
  engagement: number | null;
  views_per_hour: number | null;
}

export interface YouTubeIdeas {
  summary: string;
  why: string;
  hooks: string[];
  title: string;
  audience: string;
  angle: string;
  outline: string[];
  post: string;
  niches: string[];
}

export interface YouTubeChannel {
  channel_id: string;
  name: string;
  category: string;
}

export interface YouTubeSettings {
  auto_scan: boolean;
  has_key: boolean;
  last_auto: string;
  last_error: string;
  last_note: string;
}

const videoBody = (video: YouTubeVideo) => ({
  video_id: video.video_id,
  title: video.title.slice(0, 300),
  channel: video.channel.slice(0, 120),
  category: video.category.slice(0, 60),
  description: video.description.slice(0, 600),
});

export const fetchYouTubeTrends = (region: string, date: string) =>
  apiFetch<{ items: YouTubeVideo[]; available_dates: string[]; snapshot_date: string }>(
    `${BASE}/trends?${new URLSearchParams({ region, limit: "600", ...(date ? { date } : {}) })}`,
  );

export const scanYouTube = (region: string) =>
  apiFetch<{ saved: number; warnings: string[] }>(`${BASE}/scan`, {
    method: "POST",
    body: { region, include_watched_channels: true },
    timeoutMs: 180_000,
  });

export const searchYouTube = (query: string, region: string, days: number) =>
  apiFetch<{ items: YouTubeVideo[] }>(`${BASE}/search`, { method: "POST", body: { query, region, days }, timeoutMs: 60_000 });

export const createYouTubeIdeas = (video: YouTubeVideo, fresh: boolean) =>
  apiFetch<{ ideas: YouTubeIdeas }>(`${BASE}/ideas`, { method: "POST", body: { ...videoBody(video), fresh }, timeoutMs: 90_000 });

export const startShortVideo = (video: YouTubeVideo) =>
  apiFetch<{ run_id: string }>(`${BASE}/short-video`, { method: "POST", body: videoBody(video), timeoutMs: 30_000 });

export const fetchYouTubeSettings = () => apiFetch<YouTubeSettings>(`${BASE}/settings`);

export const saveYouTubeAutoScan = (enabled: boolean) =>
  apiFetch<YouTubeSettings>(`${BASE}/settings`, { method: "POST", body: { enabled } });

export const fetchYouTubeChannels = () => apiFetch<{ channels: YouTubeChannel[] }>(`${BASE}/channels`);

export const addYouTubeChannel = (channel: YouTubeChannel) =>
  apiFetch(`${BASE}/channels`, { method: "POST", body: channel });

export const removeYouTubeChannel = (id: string) =>
  apiFetch(`${BASE}/channels/${encodeURIComponent(id)}`, { method: "DELETE" });

/** Legt eine Idee auf das Wartegleis der Themen unter „Für dich“. */
export const addTopicIdea = (topic: string, video: YouTubeVideo, focus: string) =>
  apiFetch<{ id: string }>("/api/needs-me/topics", {
    method: "POST",
    body: { topic: topic.slice(0, 100), trend: video.title.slice(0, 300), url: video.url, focus: focus.slice(0, 240) },
  });
