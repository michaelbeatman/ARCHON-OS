/**
 * Helpers for the plugin detail editor.
 *
 * Plugin configs are a free-form `extra="allow"` bag on the backend, so there is
 * no schema to render from — the widget is inferred from each value's type.
 */

export type ConfigValueKind = "boolean" | "number" | "text" | "list";

/** Booleans become toggles instead of the string "true". */
export function configValueKind(value: unknown): ConfigValueKind {
  if (typeof value === "boolean") return "boolean";
  if (typeof value === "number") return "number";
  if (Array.isArray(value)) return "list";
  return "text";
}

/** Sorted `[key, value]` pairs, skipping keys the server uses for flags. */
export function configEntries(
  config: Record<string, unknown> | undefined,
): Array<[string, unknown]> {
  if (!config) return [];
  return Object.entries(config)
    .filter(([key]) => !key.endsWith("_set"))
    .sort(([a], [b]) => a.localeCompare(b));
}

/** Display helper: lists join with ", ", booleans render as true/false. */
export function formatConfigValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (Array.isArray(value)) return value.map((entry) => String(entry)).join(", ") || "—";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

/**
 * Masks a secret the way the backend does. `••…` values are sent back unchanged
 * on save so the stored token is not overwritten by the mask.
 */
export function isMaskedSecret(value: unknown): boolean {
  return typeof value === "string" && value.includes("•");
}
