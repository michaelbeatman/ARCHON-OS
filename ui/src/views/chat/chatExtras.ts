import { apiFetch } from "@/lib/api";
import { isAbort, toChatError, type ChatContext, type ChatMessage } from "@/components/chat";
import { openDialog } from "@/lib/navigate";

import { CHAT_COMPACT_API, CHAT_SESSIONS_API, MODELS_READ_TIMEOUT_MS, PRICES_API, chatContextApi } from "./shared";

/* Kontext, Preise und Chat-Verwaltung: gemeinsam für Master Chat und Kader-Chat. */

export type PriceEntry = { prompt_1m?: number; completion_1m?: number };

/** Preis-Eintrag auch bei OmniRoute-Präfixen finden; Sentinel-Werte verwerfen. */
export function lookupPrice(
  map: Record<string, PriceEntry>,
  model: string,
): { input?: number; output?: number } | undefined {
  if (!model) return undefined;
  const found =
    map[model] ??
    (() => {
      const bare = model.replace(/^[^/]+\//, "");
      return Object.entries(map).find(([k]) => k === bare || k.endsWith("/" + bare))?.[1];
    })();
  if (!found) return undefined;
  const clean = (v?: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1000 ? v : undefined);
  return { input: clean(found.prompt_1m), output: clean(found.completion_1m) };
}

const PRICE_TTL_MS = 30_000;
let cachedPrices: { ts: number; data: Record<string, PriceEntry> } | null = null;

/** Preisliste, 30 Sekunden zwischengespeichert; `null`, wenn sie nicht erreichbar ist. */
export async function fetchPrices(refresh = false): Promise<Record<string, PriceEntry> | null> {
  if (!refresh && cachedPrices && Date.now() - cachedPrices.ts < PRICE_TTL_MS) return cachedPrices.data;
  try {
    const data = await apiFetch<{ prices?: Record<string, PriceEntry> }>(refresh ? `${PRICES_API}?refresh=1` : PRICES_API, {
      timeoutMs: MODELS_READ_TIMEOUT_MS,
    });
    cachedPrices = { ts: Date.now(), data: data?.prices ?? {} };
    return cachedPrices.data;
  } catch {
    return null;
  }
}

/** Füllstand einer Sitzung; `null`, wenn die Anfrage abgebrochen wurde. */
export async function fetchContext(sessionId: string | null): Promise<ChatContext | null> {
  if (!sessionId) return { percent: 0, error: "Neuer Chat, noch leer" };
  try {
    const d = await apiFetch<{
      percent?: number;
      fill_pct?: number;
      usage_pct?: number;
      used_tokens?: number;
      max_tokens?: number;
      max_context_tokens?: number;
      message_count?: number;
      error?: string;
    }>(chatContextApi(sessionId), { timeoutMs: MODELS_READ_TIMEOUT_MS });
    const maxTokens = d?.max_context_tokens ?? d?.max_tokens ?? null;
    const measured =
      typeof d?.used_tokens === "number" && typeof maxTokens === "number" && maxTokens > 0
        ? Math.round((d.used_tokens / maxTokens) * 100)
        : null;
    return {
      percent: d?.fill_pct ?? d?.percent ?? d?.usage_pct ?? measured,
      usedTokens: d?.used_tokens ?? null,
      maxTokens,
      messageCount: d?.message_count ?? null,
      error: d?.error ? `Nicht verfügbar (${d.error})` : null,
    };
  } catch (error) {
    if (isAbort(error)) return null;
    return { percent: null, error: `Nicht verfügbar (${toChatError(error).message})` };
  }
}

/** Kürzt den Verlauf einer Sitzung; liefert den Satz für den Chat. */
export async function compactSession(sessionId: string | null): Promise<string> {
  if (!sessionId) return "In diesem Chat gibt es noch nichts zu komprimieren.";
  try {
    await apiFetch(CHAT_COMPACT_API, { method: "POST", body: { session_id: sessionId }, timeoutMs: MODELS_READ_TIMEOUT_MS });
    return "Der Kontext wird komprimiert.";
  } catch (error) {
    return `Komprimieren fehlgeschlagen: ${toChatError(error).message}`;
  }
}

const sessionApi = (sessionId: string) => `${CHAT_SESSIONS_API}/${encodeURIComponent(sessionId)}`;

export function archiveSession(sessionId: string, archived: boolean): Promise<unknown> {
  return apiFetch(`${sessionApi(sessionId)}/archive`, { method: "POST", body: { archived } });
}

export function deleteSession(sessionId: string): Promise<unknown> {
  return apiFetch(sessionApi(sessionId), { method: "DELETE" });
}

/** Öffnet „Neue Aufgabe“ mit der Antwort als Auftrag. */
export function createTaskFromAnswer(message: ChatMessage, assignee: string): void {
  const firstLine = message.content
    .split("\n")
    .map((line) => line.replace(/[#*_`>]/g, "").trim())
    .find(Boolean);
  const title = firstLine ? (firstLine.length > 80 ? `${firstLine.slice(0, 79)}…` : firstLine) : "Aufgabe aus dem Chat";
  openDialog("openNewTaskModal", { args: [title, message.content], assignee });
}
