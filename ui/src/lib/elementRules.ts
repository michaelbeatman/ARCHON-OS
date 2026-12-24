/**
 * Element-Regeln des CSS-Live-Studios (V4): pro Selektor ein Satz
 * CSS-Deklarationen, live mit !important angewendet und in localStorage
 * persistiert (Boot-Apply in main.tsx wie bei den Token-Overrides).
 * Server-Sync (POST /api/theme/live-overrides) macht das Studio selbst.
 */

export type ElementRule = Record<string, string>;
export type ElementRules = Record<string, ElementRule>;

export type BreakpointId = "all" | "desktop" | "tablet" | "mobile";
export type PseudoStateId = "" | ":hover" | ":focus" | ":focus-visible" | ":active" | ":disabled" | "::placeholder";

const MEDIA_QUERIES: Record<Exclude<BreakpointId, "all">, string> = {
  desktop: "@media (min-width: 1024px)",
  tablet: "@media (max-width: 1023px)",
  mobile: "@media (max-width: 767px)",
};

export function makeRuleKey(baseSelector: string, bp: BreakpointId, state: PseudoStateId): string {
  const cleanBase = baseSelector.trim();
  const sel = state ? `${cleanBase}${state}` : cleanBase;
  return bp === "all" ? sel : `@${bp}|${sel}`;
}

export function parseRuleKey(key: string): { bp: BreakpointId; selector: string; baseSelector: string; state: PseudoStateId } {
  let bp: BreakpointId = "all";
  let sel = key.trim();
  if (sel.startsWith("@desktop|")) { bp = "desktop"; sel = sel.slice(9); }
  else if (sel.startsWith("@tablet|")) { bp = "tablet"; sel = sel.slice(8); }
  else if (sel.startsWith("@mobile|")) { bp = "mobile"; sel = sel.slice(8); }
  let state: PseudoStateId = "";
  for (const s of [":focus-visible", "::placeholder", ":disabled", ":hover", ":focus", ":active"] as const) {
    if (sel.endsWith(s)) {
      state = s;
      sel = sel.slice(0, -s.length);
      break;
    }
  }
  return { bp, selector: state ? `${sel}${state}` : sel, baseSelector: sel, state };
}

export const ELEMENT_RULES_KEY = "archon:css-studio-element-rules:v1";
const ELEMENT_STYLE_ID = "archon-css-studio-element-rules";

function cleanSelector(sel: string): string {
  return sel.trim();
}
function isSafeSelector(sel: string): boolean {
  // Child-Kombinator `>` ist in CSS-Selektoren erlaubt; nur `{};<` und `</` bleiben gesperrt.
  return sel.length > 0 && !/[{};<]/.test(sel) && !sel.includes("</");
}

/** Nimmt das Studio-Fenster aus einem Selektor aus: Regeln wie `.os-btn { display: none }`
 *  gelten für die App, dürfen aber nie die Bedienung des Studios treffen. `:where` hält
 *  die Spezifität unverändert. */
const OUTSIDE_STUDIO = ":not(:where([data-studio-panel], [data-studio-panel] *))";

export function scopeOutsideStudio(selector: string): string {
  return selector
    .split(/,(?![^()]*\))/)
    .map((part) => part.trim().replace(/(::[a-zA-Z-]+)?$/, (pseudo) => `${OUTSIDE_STUDIO}${pseudo}`))
    .join(", ");
}

/** Grau, Weiß und Schwarz aus dem Studio sind Anpassungen der hellen Ansicht; im Dunkeln
 *  gelten dafür die Theme-Farben. Bunte Farben gelten in beiden Ansichten.
 *  (Gegenstück: _light_only_neutrals in archon/routers/theme.py.) */
const LIGHT_ONLY = ":where(:root:not(.dark), :root:not(.dark) *)";
const COLOR_PROP = /^(color|fill|stroke|background(-color|-image)?|(border|outline)(-(top|right|bottom|left))?(-color)?)$/;

function isNeutralColor(value: string): boolean {
  const colors = value.match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|\b(white|black)\b/gi);
  if (!colors) return false;
  return colors.every((c) => {
    const low = c.toLowerCase();
    if (low === "white" || low === "black") return true;
    let parts: number[];
    if (low.startsWith("#")) {
      const hex = low.length < 7 ? [...low.slice(1, 4)].map((x) => x + x) : (low.slice(1, 7).match(/../g) ?? []);
      parts = hex.map((x) => parseInt(x, 16));
    } else {
      const nums = (low.match(/[\d.]+/g) ?? []).map(Number);
      if (nums[3] === 0) return false;
      parts = nums.slice(0, 3);
    }
    return Math.max(...parts) - Math.min(...parts) <= 32;
  });
}

/** Baut die CSS-Blöcke einer Regel; `decls` sind Paare aus Eigenschaft und Wert. */
export function studioRuleCss(selector: string, decls: Array<[string, string]>): string {
  const scoped = scopeOutsideStudio(selector);
  const block = (sel: string, list: Array<[string, string]>) =>
    list.length ? `${sel} { ${list.map(([p, v]) => `${p}: ${v};`).join(" ")} }` : "";
  const light = decls.filter(([p, v]) => COLOR_PROP.test(p) && isNeutralColor(v));
  const lightSel = scoped
    .split(/,(?![^()]*\))/)
    .map((part) => part.trim().replace(/(::[a-zA-Z-]+)?$/, (pseudo) => `${LIGHT_ONLY}${pseudo}`))
    .join(", ");
  return [block(scoped, decls.filter((d) => !light.includes(d))), block(lightSel, light)].filter(Boolean).join("\n");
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

const STATE_PRIORITY: Record<PseudoStateId, number> = {
  "": 0,
  "::placeholder": 1,
  ":focus": 2,
  ":focus-visible": 3,
  ":hover": 4,
  ":active": 5,
  ":disabled": 6,
};

export function rulesToCssText(rules: ElementRules): string {
  const ordered = Object.entries(rules).sort(([a], [b]) => {
    const pa = STATE_PRIORITY[parseRuleKey(a).state] ?? 0;
    const pb = STATE_PRIORITY[parseRuleKey(b).state] ?? 0;
    return pa - pb;
  });
  const body = ordered
    .map(([rawKey, props]) => {
      const cleanKey = cleanSelector(rawKey);
      if (!isSafeSelector(cleanKey)) return "";
      const { bp, selector } = parseRuleKey(cleanKey);
      if (!isSafeSelector(selector)) return "";
      const decls = Object.entries(props)
        .filter(([prop, v]) => /^[a-zA-Z-]{1,64}$/.test(prop) && cleanValue(v))
        .map(([prop, v]): [string, string] => [prop, `${cleanValue(v)} !important`]);
      const block = studioRuleCss(selector, decls);
      if (!block) return "";
      return bp === "all" ? block : `${MEDIA_QUERIES[bp]} { ${block} }`;
    })
    .filter(Boolean)
    .join("\n");
  const kf: string[] = [];
  if (body.includes("archon-pulse")) {
    kf.push("@keyframes archon-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.55; } }");
  }
  if (body.includes("archon-float")) {
    kf.push("@keyframes archon-float { 0%, 100% { transform: translateY(0px); } 50% { transform: translateY(-6px); } }");
  }
  return kf.length > 0 ? `${kf.join("\n")}\n${body}` : body;
}

export function applyElementRules(rules: ElementRules): void {
  let el = document.getElementById(ELEMENT_STYLE_ID) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = ELEMENT_STYLE_ID;
    document.head.appendChild(el);
  } else if (el.nextElementSibling) {
    // Immer am Ende von <head> halten, damit Live-Regeln über Boot-/Server-Styles gewinnen.
    document.head.appendChild(el);
  }
  el.textContent = rulesToCssText(rules);
}

/** Boot-Apply in main.tsx (vor dem ersten Render, wie Token-Overrides). */
/* Einmalige Bereinigung (24.12.2026): Zwei Höhen aus dem Studio haben Inhalte verdeckt.
   Jede Karte war so hoch wie ihre Spalte, und im Agentenkader füllte das Suchfeld die
   Liste aus. Nur diese Höhen fallen weg, der alte Stand bleibt als Sicherung liegen.
   Gegenstück für den Server: _drop_hiding_heights in archon/routers/theme.py. */
const HIDING_HEIGHTS = [
  ".os-card",
  "div.flex.min-h-0 > div.flex-1.min-h-0 > div.min-h-0.flex-1 > div.min-w-0",
];
const HEIGHT_FIX_DONE = "archon:studio-fix-hoehen";
const HEIGHT_FIX_BACKUP = "archon:studio-sicherung-hoehen";

export function dropHidingHeights(rules: Record<string, Record<string, string>>): boolean {
  let changed = false;
  for (const [key, props] of Object.entries(rules)) {
    if (!HIDING_HEIGHTS.includes(parseRuleKey(key).selector) || !props || !("height" in props)) continue;
    delete props.height;
    if (Object.keys(props).length === 0) delete rules[key];
    changed = true;
  }
  return changed;
}

export function cleanStoredHeights(): void {
  cleanStoredRules(dropHidingHeights, HEIGHT_FIX_DONE, HEIGHT_FIX_BACKUP);
}

function cleanStoredRules(
  drop: (rules: Record<string, Record<string, string>>) => boolean,
  doneKey: string,
  backupKey: string,
): void {
  try {
    const store = window.localStorage;
    if (store.getItem(doneKey)) return;
    const backup: Record<string, string> = {};
    for (const key of [ELEMENT_RULES_KEY, "archon_theme_live_overrides"]) {
      const raw = store.getItem(key);
      if (!raw) continue;
      try {
        const data = JSON.parse(raw);
        const rules = key === ELEMENT_RULES_KEY ? data : data?.rules;
        if (!rules || !drop(rules)) continue;
        backup[key] = raw;
        store.setItem(backupKey, JSON.stringify(backup));
        store.setItem(key, JSON.stringify(data));
      } catch {
        /* unlesbarer Eintrag bleibt, wie er ist */
      }
    }
    store.setItem(doneKey, "1");
  } catch {
    /* ohne localStorage gibt es nichts zu bereinigen */
  }
}

/* Zweite einmalige Bereinigung (24.12.2026, von Michael bestätigt): 30 % Breite auf
   jeder Karte haben Ansichten zusammengedrückt. Andere Breiten bleiben. */
const WIDTH_FIX_DONE = "archon:studio-fix-kartenbreite";
const WIDTH_FIX_BACKUP = "archon:studio-sicherung-kartenbreite";

export function dropCardWidth(rules: Record<string, Record<string, string>>): boolean {
  let changed = false;
  for (const [key, props] of Object.entries(rules)) {
    if (parseRuleKey(key).selector !== ".os-card" || !String(props?.width ?? "").startsWith("30%")) continue;
    delete props.width;
    if (Object.keys(props).length === 0) delete rules[key];
    changed = true;
  }
  return changed;
}

export function applyStoredElementRules(): void {
  cleanStoredHeights();
  cleanStoredRules(dropCardWidth, WIDTH_FIX_DONE, WIDTH_FIX_BACKUP);
  applyElementRules(loadElementRules());
}
