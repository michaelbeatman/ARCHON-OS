import type { RoleBudgetEntry } from "@/lib/api";
import { avatarOf } from "@/views/org/people";

/** Name und Bild zu einer Profil-Kennung; ohne Eintrag im Kader bleibt die Kennung lesbar. */
export function personOf(id: string, roles: ReadonlyArray<RoleBudgetEntry>): { name: string; src: string } {
  const role = roles.find((r) => r.agent_id === id);
  const fallback = id === "root" || id === "default" ? "Default" : id.replace(/[_-]+/g, " ").replace(/\b\p{Ll}/gu, (c) => c.toUpperCase());
  return { name: role?.person_name?.trim() || role?.role_name?.trim() || fallback, src: avatarOf({ id }) };
}

/** Kleine Beträge nicht als „0,00“ zeigen. */
export function money(value: number | undefined, unit = "$"): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n) || n === 0) return `0 ${unit}`;
  if (n < 0.01) return `unter 0,01 ${unit}`;
  return `${n.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${unit}`;
}

export const count = (value: number | undefined): string => Math.round(Number(value ?? 0)).toLocaleString("de-DE");
