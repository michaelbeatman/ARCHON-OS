/**
 * Element-Regeln des CSS-Live-Studios (V4): pro Selektor ein Satz
 * CSS-Deklarationen, live mit !important angewendet und in localStorage
 * persistiert (Boot-Apply in main.tsx wie bei den Token-Overrides).
 * Server-Sync (POST /api/theme/live-overrides) macht das Studio selbst.
 */

export type ElementRule = Record<string, string>;
export type ElementRules = Record<string, ElementRule>;

export const ELEMENT_RULES_KEY = "archon:css-studio-element-rules:v1";
const ELEMENT_STYLE_ID = "archon-css-studio-element-rules";

function cleanSelector(sel: string): string {
  return sel.trim();
}
function isSafeSelector(sel: string): boolean {
  return sel.length > 0 && !/[{};<>]/.test(sel) && !sel.includes("</");
}

export function loadElementRules(): ElementRules {
  try {
    const raw = window.localStorage.getItem(ELEMENT_RULES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: ElementRules = {};
    for (const [sel, props] of Object.entries(parsed as Record<string, unknown>)) {
      const cleanSel = cleanSelector(sel);
      if (!isSafeSelector(cleanSel)) continue;
      if (!props || typeof props !== "object" || Array.isArray(props)) continue;
      const rule: ElementRule = {};
      for (const [prop, value] of Object.entries(props as Record<string, unknown>)) {
        if (!/^[a-zA-Z-]{1,64}$/.test(prop)) continue;
        const v = String(value ?? "").trim();
        if (v) rule[prop] = v;
      }
      if (Object.keys(rule).length > 0) out[cleanSel] = rule;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveElementRules(rules: ElementRules): void {
  try {
    window.localStorage.setItem(ELEMENT_RULES_KEY, JSON.stringify(rules));
  } catch {
    /* optional */
  }
}

function cleanValue(v: string): string {
  return v.replace(/[{};]/g, "").replace(/!important/g, "").trim();
}

export function rulesToCssText(rules: ElementRules): string {
  return Object.entries(rules)
    .map(([sel, props]) => {
      const cleanSel = cleanSelector(sel);
      if (!isSafeSelector(cleanSel)) return "";
      const decls = Object.entries(props)
        .filter(([prop, v]) => /^[a-zA-Z-]{1,64}$/.test(prop) && cleanValue(v))
        .map(([prop, v]) => `${prop}: ${cleanValue(v)} !important;`)
        .join(" ");
      return decls ? `${cleanSel} { ${decls} }` : "";
    })
    .filter(Boolean)
    .join("\n");
}

export function applyElementRules(rules: ElementRules): void {
  let el = document.getElementById(ELEMENT_STYLE_ID) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = ELEMENT_STYLE_ID;
    document.head.appendChild(el);
  }
  el.textContent = rulesToCssText(rules);
}

/** Boot-Apply in main.tsx (vor dem ersten Render, wie Token-Overrides). */
export function applyStoredElementRules(): void {
  applyElementRules(loadElementRules());
}
