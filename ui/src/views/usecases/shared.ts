import type { UsecaseEntry } from "@/lib/api";

export const USECASE_API = "/api/usecases";
export const PAGE_SIZE = 48;

export type CatalogTab = "shortlist" | "all" | "archive" | "sources";

export const SOURCE_KINDS = [
  { id: "manual", label: "Nur von Hand" },
  { id: "web", label: "Webseite" },
  { id: "reddit", label: "Reddit" },
  { id: "discourse_json", label: "Discourse-Forum" },
  { id: "official_json", label: "Offizielle Liste" },
];

/** Feld in der Sprache der Oberfläche, sonst Englisch, Deutsch oder roh. */
export function localizedField(entry: UsecaseEntry, field: "name" | "quote", lang: string): string {
  const short = (lang || "en").slice(0, 2).toLowerCase();
  for (const value of [entry[`${field}_${short}`], entry[`${field}_en`], entry[`${field}_de`], entry[field]]) {
    if (typeof value === "string" && value.trim()) return value;
  }
  return "";
}

/** Nur http(s)-Adressen werden verlinkt, wie beim Abruf im Server. */
export function safeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(String(raw).trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function clampRating(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(5, Math.round(n))) : 0;
}

/** Die Belegstufe in Worten. */
export function evidenceText(level: unknown): string {
  const n = Number(level ?? 0);
  if (n >= 3) return "Stufe B3: nachgewiesen";
  if (n === 2) return "Stufe B2: glaubhaft, nicht nachgeprüft";
  if (n === 1) return "Stufe B1: Behauptung aus einer Quelle";
  return "Ohne Beleg";
}

/** Das Freigabe-Risiko in Worten; leer, wenn keines vermerkt ist. */
export function riskText(value?: string): string {
  const risk = String(value ?? "").trim().toLowerCase();
  if (!risk || risk === "—") return "";
  if (risk === "zu prüfen") return "Freigaben sollten vorher geprüft werden";
  if (risk === "hoch") return "Hoch: braucht an mehreren Stellen deine Freigabe";
  if (risk === "mittel") return "Mittel: einzelne Schritte brauchen deine Freigabe";
  if (risk === "niedrig" || risk === "gering") return "Niedrig: läuft weitgehend ohne Freigaben";
  return value ?? "";
}

export function formatDate(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
