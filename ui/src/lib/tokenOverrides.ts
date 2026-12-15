/**
 * DS-4: Live-Token-Overrides des Token-Studios (CssLiveStudio).
 *
 * Gespeicherte Werte (--ds-*-Variablen) werden als Inline-Styles auf
 * :root angewendet und schlagen damit die Stylesheet-Werte in Hell wie
 * Dunkel. Beim App-Start (main.tsx) werden sie automatisch wieder
 * angewendet, bis der Nutzer sie im Studio zurücksetzt.
 */

export interface DsTokenDef {
  /** CSS-Variablenname, z. B. "--ds-bg-page". */
  name: string;
  label: string;
  group: "Flächen" | "Text & Akzent" | "Layout & Radien";
  kind: "color" | "length";
  /** Für Längen-Regler (px). */
  min?: number;
  max?: number;
}

export const DS_TOKEN_DEFS: ReadonlyArray<DsTokenDef> = [
  { name: "--ds-bg-page", label: "Fläche Seite", group: "Flächen", kind: "color" },
  { name: "--ds-bg-surface", label: "Fläche Oberfläche", group: "Flächen", kind: "color" },
  { name: "--ds-bg-subtle", label: "Fläche dezent", group: "Flächen", kind: "color" },
  { name: "--ds-text-primary", label: "Text primär", group: "Text & Akzent", kind: "color" },
  { name: "--ds-text-muted", label: "Text gedämpft", group: "Text & Akzent", kind: "color" },
  { name: "--ds-accent", label: "Akzent", group: "Text & Akzent", kind: "color" },
  { name: "--ds-border", label: "Rahmen", group: "Text & Akzent", kind: "color" },
  { name: "--ds-header-height", label: "Kopfhöhe", group: "Layout & Radien", kind: "length", min: 48, max: 140 },
  { name: "--ds-header-px", label: "Kopf-Abstand", group: "Layout & Radien", kind: "length", min: 0, max: 48 },
  { name: "--ds-page-px", label: "Seiten-Abstand", group: "Layout & Radien", kind: "length", min: 0, max: 64 },
  { name: "--ds-radius-sm", label: "Radius klein", group: "Layout & Radien", kind: "length", min: 0, max: 16 },
  { name: "--ds-radius-md", label: "Radius mittel", group: "Layout & Radien", kind: "length", min: 0, max: 24 },
  { name: "--ds-radius-lg", label: "Radius groß", group: "Layout & Radien", kind: "length", min: 0, max: 32 },
];

export const TOKEN_OVERRIDES_KEY = "archon:ds-token-overrides:v1";

export type TokenOverrides = Record<string, string>;

export function loadTokenOverrides(): TokenOverrides {
  try {
    const raw = window.localStorage.getItem(TOKEN_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: TokenOverrides = {};
    for (const def of DS_TOKEN_DEFS) {
      const v = (parsed as Record<string, unknown>)[def.name];
      if (typeof v === "string" && v.trim()) out[def.name] = v.trim();
    }
    return out;
  } catch {
    return {};
  }
}

export function saveTokenOverrides(overrides: TokenOverrides): void {
  try {
    if (Object.keys(overrides).length === 0) window.localStorage.removeItem(TOKEN_OVERRIDES_KEY);
    else window.localStorage.setItem(TOKEN_OVERRIDES_KEY, JSON.stringify(overrides));
  } catch {
    /* Storage optional */
  }
}

/** Setzt für jeden definierten Token den Inline-Wert (oder entfernt ihn). */
export function applyTokenOverrides(overrides: TokenOverrides): void {
  const root = document.documentElement;
  for (const def of DS_TOKEN_DEFS) {
    const v = overrides[def.name];
    if (v) root.style.setProperty(def.name, v);
    else root.style.removeProperty(def.name);
  }
}

/** Beim App-Start gespeicherte Overrides wieder anwenden (main.tsx). */
export function applyStoredTokenOverrides(): void {
  applyTokenOverrides(loadTokenOverrides());
}

export function resetTokenOverrides(): void {
  saveTokenOverrides({});
  applyTokenOverrides({});
}

/** Aktueller (aufgelöster) Wert eines Tokens aus dem Stylesheet. */
export function readTokenValue(name: string): string {
  return window.getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Beliebige CSS-Farbe → "#rrggbb" für <input type="color"> (oder null). */
export function toHexColor(value: string): string | null {
  const v = value.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(v);
  if (hex) {
    const h = hex[1] ?? "";
    if (h.length === 3) return `#${h.split("").map((c) => c + c).join("")}`;
    return `#${h}`;
  }
  if (v === "transparent") return null;
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([0-9.]+))?\s*\)/.exec(v);
  if (rgb) {
    if (rgb[4] !== undefined && Number(rgb[4]) === 0) return null;
    const part = (n: string) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, "0");
    return `#${part(rgb[1] ?? "0")}${part(rgb[2] ?? "0")}${part(rgb[3] ?? "0")}`;
  }
  return null;
}

/** Zahlenanteil aus Längenwerten wie "80px" / "0.5rem" (rem wird in px umgerechnet). */
export function lengthToPx(value: string): number | null {
  const m = /^(-?\d+(?:\.\d+)?)(px|rem)?$/.exec(value.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return m[2] === "rem" ? n * 16 : n;
}

/** Exportierbarer :root-Block aller aktiven Overrides (für den CSS-Tab). */
export function overridesToRootBlock(overrides: TokenOverrides): string {
  const lines = DS_TOKEN_DEFS.filter((d) => overrides[d.name]).map((d) => `  ${d.name}: ${overrides[d.name]};`);
  if (lines.length === 0) return "";
  return `:root {\n${lines.join("\n")}\n}`;
}
