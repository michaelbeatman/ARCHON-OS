/**
 * Text-Overrides des CSS-Live-Studios: ersetzt direkte Text-Knoten im DOM
 * anhand von Original-Text -> Wunsch-Text, persistiert lokal + über
 * /api/theme/live-overrides (`textOverrides`).
 */

export type TextOverrides = Record<string, string>;

export const TEXT_OVERRIDES_KEY = "archon:css-studio-text-overrides:v1";
const TEXT_SELECTOR = "h1, h2, h3, h4, h5, h6, label, p, span, button, a, th, td, div";

let activeOverrides: TextOverrides = {};
let observer: MutationObserver | null = null;
let rafScheduled = false;

export function loadTextOverrides(): TextOverrides {
  try {
    const raw = window.localStorage.getItem(TEXT_OVERRIDES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const out: TextOverrides = {};
        for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
          const orig = k.trim();
          const next = String(v ?? "").trim();
          if (orig && next && orig !== next) out[orig] = next;
        }
        return out;
      }
    }
    const legacyRaw = window.localStorage.getItem("archon_theme_live_overrides");
    if (legacyRaw) {
      const parsed = JSON.parse(legacyRaw) as { textOverrides?: Record<string, unknown> };
      if (parsed?.textOverrides && typeof parsed.textOverrides === "object") {
        const out: TextOverrides = {};
        for (const [k, v] of Object.entries(parsed.textOverrides)) {
          const orig = k.trim();
          const next = String(v ?? "").trim();
          if (orig && next && orig !== next) out[orig] = next;
        }
        return out;
      }
    }
  } catch {
    /* ignore */
  }
  return {};
}

export function saveTextOverrides(overrides: TextOverrides): void {
  try {
    window.localStorage.setItem(TEXT_OVERRIDES_KEY, JSON.stringify(overrides));
  } catch {
    /* ignore */
  }
}

export function applyTextOverridesToDOM(overrides: TextOverrides): void {
  activeOverrides = overrides;
  const keys = Object.keys(overrides);
  if (keys.length === 0) return;

  document.querySelectorAll<HTMLElement>(TEXT_SELECTOR).forEach((el) => {
    if (el.closest("[data-css-studio='1']") || el.closest("#archon-css-studio") || el.closest("[contenteditable='true']")) return;
    Array.from(el.childNodes).forEach((node) => {
      if (node.nodeType !== Node.TEXT_NODE) return;
      const trimmed = (node.textContent ?? "").trim();
      if (!trimmed) return;
      const replacement = overrides[trimmed];
      if (replacement && trimmed !== replacement) {
        if (!el.dataset.archonOrigText) el.dataset.archonOrigText = trimmed;
        node.textContent = replacement;
      }
    });
  });

  ensureTextObserver();
}

export function restoreTextOverrideInDOM(orig: string, replacement: string): void {
  document.querySelectorAll<HTMLElement>(TEXT_SELECTOR).forEach((el) => {
    if (el.closest("[data-css-studio='1']") || el.closest("#archon-css-studio")) return;
    Array.from(el.childNodes).forEach((node) => {
      if (node.nodeType !== Node.TEXT_NODE) return;
      const trimmed = (node.textContent ?? "").trim();
      if (trimmed === replacement || el.dataset.archonOrigText === orig) {
        node.textContent = orig;
      }
    });
    if (el.dataset.archonOrigText === orig) {
      delete el.dataset.archonOrigText;
    }
  });
}

function ensureTextObserver(): void {
  if (observer || typeof MutationObserver === "undefined" || !document.body) return;
  observer = new MutationObserver((mutations) => {
    if (Object.keys(activeOverrides).length === 0) return;
    const touchesApp = mutations.some((m) => {
      const target = m.target instanceof HTMLElement ? m.target : m.target.parentElement;
      return target && !target.closest("[data-css-studio='1']") && !target.closest("#archon-css-studio");
    });
    if (!touchesApp || rafScheduled) return;
    rafScheduled = true;
    window.requestAnimationFrame(() => {
      rafScheduled = false;
      applyTextOverridesToDOM(activeOverrides);
    });
  });
  observer.observe(document.body, { childList: true, subtree: true });
}
