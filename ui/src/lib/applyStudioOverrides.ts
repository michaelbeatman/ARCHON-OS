/**
 * Lädt gespeicherte CSS-Live-Studio-Overrides (/api/theme/live-overrides + localStorage)
 * direkt beim App-Start, sodass gespeicherte Design-Anpassungen nach F5 / Reload
 * sofort wieder aktiv sind (auch ohne dass das Studio-Panel geöffnet wird).
 */

import { applyElementRules, ELEMENT_RULES_KEY, studioRuleCss } from "@/lib/elementRules";
import { applyTextOverridesToDOM, loadTextOverrides, saveTextOverrides, TEXT_OVERRIDES_KEY, type TextOverrides } from "@/lib/textOverrides";

interface LiveOverridesPayload {
  rules?: Record<string, Record<string, string>>;
  textOverrides?: TextOverrides;
  rawCss?: string;
  raw_css?: string;
  customCss?: string;
  migration_version?: string;
  reset_all?: boolean;
}

const BP_MEDIA: Record<string, string> = {
  desktop: "(min-width: 1024px)",
  tablet: "(min-width: 640px) and (max-width: 1023px)",
  mobile: "(max-width: 639px)",
};

function buildCssFromRules(rules?: Record<string, Record<string, string>>): string {
  if (!rules || typeof rules !== "object") return "";
  const chunks: string[] = [];
  for (const [rawKey, props] of Object.entries(rules)) {
    if (!rawKey || !props || typeof props !== "object") continue;
    let bp = "";
    let selector = rawKey;
    const m = /^@(desktop|tablet|mobile)\|(.*)$/.exec(rawKey);
    if (m) {
      bp = m[1] ?? "";
      selector = m[2] ?? "";
    }
    if (!selector) continue;
    const decls: Array<[string, string]> = [];
    for (const [prop, val] of Object.entries(props)) {
      if (!prop || val == null || val === "") continue;
      const cleanVal = String(val).includes("!important") ? String(val) : `${val} !important`;
      decls.push([prop, cleanVal]);
    }
    if (decls.length > 0) {
      const ruleBlock = studioRuleCss(selector, decls);
      const media = bp ? BP_MEDIA[bp] : "";
      chunks.push(media ? `@media ${media} {\n${ruleBlock}\n}` : ruleBlock);
    }
  }
  return chunks.join("\n");
}

function injectStyleTag(id: string, css: string): void {
  let el = document.getElementById(id) as HTMLStyleElement | null;
  if (!css.trim()) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement("style");
    el.id = id;
    document.head.appendChild(el);
  }
  el.textContent = css;
}

const LIVE_RULE_STYLES = "#archon-studio-live-rules, #archon-css-studio-element-rules";

function ensureCustomStudioLink(version?: string): void {
  let link = document.getElementById("archon-custom-studio-css") as HTMLLinkElement | null;
  // s=4: Das Grunddesign steckt in den Bausteinen, die Datei trägt nur noch eigene Regeln.
  // Ohne neue Adresse nimmt der Browser noch die alte Fassung aus dem Zwischenspeicher.
  const href = `/static/css/custom_studio.css?s=4${version ? `&v=${encodeURIComponent(version)}` : ""}`;
  if (!link) {
    link = document.createElement("link");
    link.id = "archon-custom-studio-css";
    link.rel = "stylesheet";
    link.href = href;
    // Vor die Live-Regeln: bei gleichem Selektor gilt sonst nach dem Neuladen
    // wieder der ältere eingebrannte Wert.
    const live = document.head.querySelector(LIVE_RULE_STYLES);
    document.head.insertBefore(link, live);
  } else if (version) {
    link.href = href;
  }
}

export async function applySavedStudioOverrides(): Promise<void> {
  // Das Grunddesign gilt immer, auch auf einer frischen Installation ohne eigene Regeln.
  ensureCustomStudioLink();

  // 1. Sofort aus localStorage anwenden (kein Flash)
  let localRules: Record<string, Record<string, string>> = {};
  let localTexts: TextOverrides = loadTextOverrides();
  try {
    const raw = localStorage.getItem("archon_theme_live_overrides");
    if (raw) {
      const parsed = JSON.parse(raw) as LiveOverridesPayload;
      if (parsed?.rules) localRules = parsed.rules;
      if (parsed?.textOverrides) localTexts = { ...parsed.textOverrides, ...localTexts };
      const localRaw = parsed?.rawCss || parsed?.raw_css || parsed?.customCss || "";
      injectStyleTag("archon-studio-live-rules", [buildCssFromRules(localRules), localRaw].filter(Boolean).join("\n"));
    }
  } catch {
    /* ignore corrupt localStorage */
  }
  if (Object.keys(localTexts).length > 0) {
    applyTextOverridesToDOM(localTexts);
  }

  // 2. Server-Stand abgleichen (/api/theme/live-overrides)
  try {
    const res = await fetch("/api/theme/live-overrides", { headers: { Accept: "application/json" } });
    if (!res.ok) return;
    const data = (await res.json()) as LiveOverridesPayload;
    if (!data) return;

    if (data.migration_version) {
      ensureCustomStudioLink(data.migration_version);
    }

    const serverRules = data.rules && typeof data.rules === "object" ? data.rules : {};
    const serverRaw = data.rawCss || data.raw_css || data.customCss || "";
    const serverCount = Object.values(serverRules).reduce((acc, obj) => acc + Object.keys(obj || {}).length, 0);

    if (data.reset_all && serverCount === 0 && !serverRaw) {
      injectStyleTag("archon-studio-live-rules", "");
      applyElementRules({});
      try {
        localStorage.removeItem("archon_theme_live_overrides");
        localStorage.removeItem(ELEMENT_RULES_KEY);
        localStorage.removeItem(TEXT_OVERRIDES_KEY);
      } catch {
        /* ignore */
      }
      return;
    }

    const merged: Record<string, Record<string, string>> = { ...localRules };
    for (const [sel, props] of Object.entries(serverRules)) {
      merged[sel] = { ...(merged[sel] || {}), ...props };
    }
    const combinedCss = [buildCssFromRules(merged), serverRaw].filter(Boolean).join("\n");
    injectStyleTag("archon-studio-live-rules", combinedCss);

    if (data.textOverrides && typeof data.textOverrides === "object") {
      const mergedTexts: TextOverrides = { ...data.textOverrides, ...localTexts };
      saveTextOverrides(mergedTexts);
      applyTextOverridesToDOM(mergedTexts);
    }
  } catch {
    /* server offline — localStorage bleibt aktiv */
  }
}
