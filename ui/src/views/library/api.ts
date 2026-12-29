import { apiFetch } from "@/lib/api";

export interface FoundNote {
  path: string;
  title: string;
  area: string;
  mtime: number;
  snippet?: string;
  n?: number;
}

export interface Answer {
  answer: string;
  sources: FoundNote[];
  model: string;
  local: boolean;
}

export interface ReadingModel {
  model: string;
  local: boolean;
  hint: string;
}

const BASE = "/api/views/library";

export const libraryApi = {
  search: (q: string, signal?: AbortSignal) => apiFetch<{ results: FoundNote[] }>(`${BASE}/search?q=${encodeURIComponent(q)}`, { signal, timeoutMs: 45_000 }),
  recent: (signal?: AbortSignal) => apiFetch<{ results: FoundNote[] }>(`${BASE}/recent`, { signal, timeoutMs: 45_000 }),
  links: (path: string, signal?: AbortSignal) =>
    apiFetch<{ targets: Record<string, string>; backlinks: FoundNote[] }>(`${BASE}/links?path=${encodeURIComponent(path)}`, { signal, timeoutMs: 45_000 }),
  askModel: (signal?: AbortSignal) => apiFetch<ReadingModel>(`${BASE}/ask-model`, { signal }),
  ask: (question: string, scope: string) => apiFetch<Answer>(`${BASE}/ask`, { method: "POST", body: { question, scope }, timeoutMs: 120_000 }),
};
