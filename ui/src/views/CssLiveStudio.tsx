/**
 * CSS-Live-Studio (DS-4/V1) — frei bewegliches Werkzeug-Fenster OHNE Backdrop.
 *
 * Die Seite dahinter bleibt scharf, sichtbar und klickbar. Das Panel kann
 * per Titelzeile verschoben, an der Ziehecke rechts unten in der Größe
 * verändert und eingeklappt werden (Position/Größe in localStorage).
 *
 * Tab „Baustein-Tokens": Regler/Farbpicker für die --ds-*-Tokens wirken
 * sofort live auf :root und werden beim Booten auto-applied.
 * Tab „Erweitertes CSS": Roh-CSS-Entwurf + Laden/Speichern über
 * GET /api/themes und POST /api/themes/{name} + Token-Export.
 * Element-Picker: Hover-Rahmen auf der Seite, Klick zeigt Selektor +
 * Computed Styles und fügt auf Wunsch eine Regel in den Editor ein.
 * Tab „Element-Editor“ (V4): visuelle Regler für Box-Model, Größe, Farben,
 * Rahmen, Typografie und Schatten des gewählten Elements — live angewendet
 * (lokal + /api/theme/live-overrides persistiert). 8-px-Raster-Overlay.
 *
 * Öffnen: Palette-Knopf im Sidebar-Footer oder Alt+S.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowUp, ChevronDown, ChevronUp, LayoutGrid, MousePointerClick, Redo2, RotateCcw, Save, Type, Undo2, X } from "lucide-react";
import { Button, FormField, Input, Select, Tabs, Textarea, type TabItem } from "@/components/ui";
import { confirmAction, promptAction } from "@/components/ui/confirm";
import {
  DS_TOKEN_DEFS,
  applyTokenOverrides,
  lengthToPx,
  loadTokenOverrides,
  overridesToRootBlock,
  readTokenValue,
  resetTokenOverrides,
  saveTokenOverrides,
  toHexColor,
  type DsTokenDef,
  type TokenOverrides,
} from "@/lib/tokenOverrides";
import { scheduleLookPush } from "@/lib/lookSync";
import {
  applyElementRules,
  loadElementRules,
  makeRuleKey,
  parseRuleKey,
  saveElementRules,
  type BreakpointId,
  type ElementRule,
  type ElementRules,
  type PseudoStateId,
} from "@/lib/elementRules";
import {
  applyTextOverridesToDOM,
  loadTextOverrides,
  restoreTextOverrideInDOM,
  saveTextOverrides,
  type TextOverrides,
} from "@/lib/textOverrides";

const DRAFT_KEY = "archon_css_studio_draft";
const STYLE_ID = "archon-css-studio-preview";
const POS_KEY = "archon:css-studio-pos:v1";

type Theme = { name: string; css?: string };
type StudioTab = "tokens" | "css" | "element" | "rules" | "texts";

type AccordionKey = "typo" | "bg" | "border" | "spacing" | "flex" | "pos" | "shadow" | "size";

const TRANSITION_PRESETS: ReadonlyArray<{ label: string; value: string }> = [
  { label: "Keine", value: "none" },
  { label: "Schnell (150ms)", value: "all 150ms ease" },
  { label: "Weich (300ms)", value: "all 300ms cubic-bezier(0.4, 0, 0.2, 1)" },
];

const SHADOW_PRESETS: ReadonlyArray<{ label: string; value: string }> = [
  { label: "Keiner", value: "none" },
  { label: "Dezent", value: "0 1px 3px rgba(15,23,42,0.08)" },
  { label: "Mittel", value: "0 6px 16px rgba(15,23,42,0.12)" },
  { label: "Stark", value: "0 16px 32px rgba(15,23,42,0.18)" },
  { label: "Mulde (leicht)", value: "inset 0 2px 4px rgba(15,23,42,0.10)" },
  { label: "Mulde (tief)", value: "inset 0 3px 8px rgba(15,23,42,0.18), inset 0 1px 2px rgba(15,23,42,0.12)" },
  { label: "Akzent-Glow", value: "0 0 0 3px rgba(239,35,60,0.22)" },
];

const GRID_KEY = "archon:css-studio-grid:v1";
const GRID_SIZE_KEY = "archon:css-studio-grid-size:v1";
const GRID_SNAP_KEY = "archon:css-studio-grid-snap:v1";
const GRID_SIZES = [4, 8, 12, 16, 24, 32] as const;

const GROUPS = [
  "G1 Cards & Kacheln",
  "G2 Navigation (Tabs & Filter)",
  "G3 Formulare (Buttons & Inputs)",
  "G4 Listen, Tabellen & Badges",
  "G5 Overlays (Modals & Drawer)",
  "Flächen",
  "Text & Akzent",
  "Layout & Radien",
] as const;

interface PanelPos {
  x: number;
  y: number;
  w: number;
  h: number;
}

function clampPos(p: PanelPos): PanelPos {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = Math.max(320, Math.min(p.w, vw - 16));
  const h = Math.max(240, Math.min(p.h, vh - 16));
  const x = Math.max(8, Math.min(p.x, Math.max(8, vw - w - 8)));
  const y = Math.max(8, Math.min(p.y, Math.max(8, vh - 56)));
  return { x, y, w, h };
}

function defaultPos(): PanelPos {
  const w = 420;
  const h = Math.min(620, window.innerHeight - 32);
  return clampPos({ x: window.innerWidth - w - 16, y: 16, w, h });
}

function loadPos(): PanelPos {
  try {
    const raw = window.localStorage.getItem(POS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<PanelPos>;
      if (typeof p.x === "number" && typeof p.y === "number" && typeof p.w === "number" && typeof p.h === "number") {
        return clampPos({ x: p.x, y: p.y, w: p.w, h: p.h });
      }
    }
  } catch {
    /* Fallback */
  }
  return defaultPos();
}

function savePos(p: PanelPos) {
  try {
    window.localStorage.setItem(POS_KEY, JSON.stringify(p));
  } catch {
    /* optional */
  }
}

function injectCss(css: string) {
  let el = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = STYLE_ID;
    document.head.appendChild(el);
  }
  el.textContent = css;
}

function readDefaults(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const def of DS_TOKEN_DEFS) out[def.name] = readTokenValue(def.name);
  return out;
}

/** Kompakter CSS-Selektor für ein Element (tag#id / tag.klasse, bis 4 Ebenen). */
function detectActiveSuffix(el: HTMLElement): string {
  if (el.classList.contains("is-active")) return ".is-active";
  if (el.getAttribute("aria-current") === "page") return '[aria-current="page"]';
  if (el.getAttribute("aria-selected") === "true") return '[aria-selected="true"]';
  return "";
}

function detectOsBausteinClass(el: HTMLElement): string {
  const cls = Array.from(el.classList).find((c) => /^os-[a-z0-9-]+$/.test(c));
  return cls ?? "";
}

function buildSelector(el: HTMLElement): string {
  // Semantische Archon-Klassen (os-*) direkt bevorzugen, damit CSS-Live-Studio
  // z. B. .os-chat-bubble-user / .os-chat-bubble-assistant / .os-btn sauber trifft.
  let probe: HTMLElement | null = el;
  for (let depth = 0; probe && depth < 3; depth++) {
    const osClasses = Array.from(probe.classList).filter(
      (c) => c.startsWith("os-") && c !== "os-markdown" && /^[a-zA-Z][a-zA-Z0-9_-]*$/.test(c),
    );
    const specific = osClasses.find((c) => c.startsWith("os-chat-bubble-")) || osClasses[osClasses.length - 1];
    if (specific) return `.${specific}`;
    probe = probe.parentElement;
  }
  const parts: string[] = [];
  let cur: HTMLElement | null = el;
  while (cur && parts.length < 4) {
    const tag = cur.tagName.toLowerCase();
    if (cur.id) {
      parts.unshift(`${tag}#${cur.id}`);
      break;
    }
    let part = tag;
    const classes = Array.from(cur.classList)
      .filter((c) => c !== "is-active" && /^[a-zA-Z][a-zA-Z0-9_-]*$/.test(c))
      .slice(0, 2);
    if (classes.length) {
      part += `.${classes.join(".")}`;
    } else if (cur.parentElement && tag !== "body" && tag !== "html") {
      const sameTag = Array.from(cur.parentElement.children).filter(
        (c) => c.tagName.toLowerCase() === tag,
      );
      if (sameTag.length > 1) {
        const idx = sameTag.indexOf(cur) + 1;
        if (idx > 0) part += `:nth-of-type(${idx})`;
      }
    }
    parts.unshift(part);
    cur = cur.parentElement;
  }
  return parts.join(" > ");
}

/** Selektor für genau dieses eine Element. In der Hauptfläche an die Seite gebunden,
 *  damit an gleicher Stelle anderer Seiten nichts verschwindet. "" = nicht eindeutig. */
function buildExactSelector(el: HTMLElement): string {
  let path = "";
  let cur: HTMLElement | null = el;
  while (cur && cur !== document.body && !cur.dataset.archonPath) {
    const parent: HTMLElement | null = cur.parentElement;
    if (!parent) return "";
    const tag = cur === el ? el.tagName.toLowerCase() : "";
    path = ` > ${tag}:nth-child(${Array.from(parent.children).indexOf(cur) + 1})${path}`;
    cur = parent;
  }
  if (!cur || !path) return "";
  const root = cur === document.body ? "body" : `main[data-archon-path="${CSS.escape(cur.dataset.archonPath ?? "")}"]`;
  const selector = root + path;
  // Der Server lehnt Schlüssel über 512 Zeichen ab.
  if (selector.length > 500) return "";
  const hits = document.querySelectorAll(selector);
  return hits.length === 1 && hits[0] === el ? selector : "";
}

type StyleScope = "element" | "page" | "all";

/** Bindet einen Selektor an die Seite, auf der das Element liegt. Außerhalb der
 *  Hauptfläche (Menü, Fenster) gibt es keine Seite, dort bleibt er unverändert. */
function pageScope(selector: string, el: HTMLElement | null): string {
  const path = el?.closest<HTMLElement>("main[data-archon-path]")?.dataset.archonPath;
  if (!path || selector.includes("data-archon-path")) return selector;
  const main = `main[data-archon-path="${CSS.escape(path)}"]`;
  // Führt der Selektor schon über <main>, ersetzt die gebundene Form alles bis dorthin.
  const viaMain = /^(?:.*?[\s>])?main(?![\w-])/;
  return viaMain.test(selector) ? selector.replace(viaMain, main) : `${main} ${selector}`;
}

/** Selektor für die gewählte Reichweite: nur dieses Element, alle dieser Art auf der
 *  Seite oder alle dieser Art in der ganzen App. */
function scopedSelector(scope: StyleScope, el: HTMLElement | null, base: string, osClass: string): string {
  const kind = osClass ? `.${osClass}` : base;
  if (scope === "all") return kind;
  if (scope === "page") return pageScope(kind, el);
  const target = (osClass && el?.closest<HTMLElement>(`.${osClass}`)) || el;
  return (target && buildExactSelector(target)) || pageScope(base, el);
}

interface PickedInfo {
  selector: string;
  color: string;
  backgroundColor: string;
  padding: string;
  borderRadius: string;
  fontSize: string;
  fontFamily: string;
  // V4 Element-Editor: Computed-Snapshot aller editierbaren Eigenschaften
  paddingTop: string;
  paddingRight: string;
  paddingBottom: string;
  paddingLeft: string;
  marginTop: string;
  marginRight: string;
  marginBottom: string;
  marginLeft: string;
  gap: string;
  width: string;
  maxWidth: string;
  height: string;
  minHeight: string;
  borderWidth: string;
  borderColor: string;
  fontWeight: string;
  lineHeight: string;
  boxShadow: string;
  display: string;
}

function pxNum(v: string): number {
  const n = parseFloat(v);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

export function CssLiveStudio({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<StudioTab>("element");
  const [openAcc, setOpenAcc] = useState<Record<AccordionKey, boolean>>({
    typo: true,
    bg: false,
    border: true,
    spacing: true,
    flex: false,
    pos: false,
    shadow: false,
    size: false,
  });
  const [overrides, setOverrides] = useState<TokenOverrides>(() => loadTokenOverrides());
  const [defaults, setDefaults] = useState<Record<string, string>>(readDefaults);

  const [css, setCss] = useState("");
  const [themes, setThemes] = useState<Theme[]>([]);
  const [name, setName] = useState("archon-live");
  const [status, setStatus] = useState<string | null>(null);
  const [gespeichert, setGespeichert] = useState<string | null>(null);

  const [pos, setPos] = useState<PanelPos>(loadPos);
  const [collapsed, setCollapsed] = useState(false);
  const [picker, setPicker] = useState(false);
  const [picked, setPicked] = useState<PickedInfo | null>(null);
  const [elementRules, setElementRules] = useState<ElementRules>(() => loadElementRules());
  const [elProps, setElProps] = useState<ElementRule>({});
  const [breakpoint, setBreakpoint] = useState<BreakpointId>("all");
  const [pseudoState, setPseudoState] = useState<PseudoStateId>("");
  const [historyPast, setHistoryPast] = useState<ElementRules[]>([]);
  const [historyFuture, setHistoryFuture] = useState<ElementRules[]>([]);
  const [ancestors, setAncestors] = useState<Array<{ label: string; el: HTMLElement }>>([]);
  const [pickedBaseSel, setPickedBaseSel] = useState("");
  const [pickedActiveSuffix, setPickedActiveSuffix] = useState("");
  const [onlyActive, setOnlyActive] = useState(false);
  const [pickedOsClass, setPickedOsClass] = useState("");
  const [styleScope, setStyleScope] = useState<StyleScope>("element");
  const [gradC1, setGradC1] = useState("#ef233c");
  const [gradC2, setGradC2] = useState("#09090b");
  const [gradDeg, setGradDeg] = useState(135);
  const [tfScale, setTfScale] = useState(1);
  const [tfRotate, setTfRotate] = useState(0);
  const [tfY, setTfY] = useState(0);
  const [textMode, setTextMode] = useState(false);
  const [textOverrides, setTextOverrides] = useState<TextOverrides>(() => loadTextOverrides());
  const [manualOrigText, setManualOrigText] = useState("");
  const [manualNewText, setManualNewText] = useState("");
  const [gridOn, setGridOn] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(GRID_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [gridSize, setGridSize] = useState<number>(() => {
    try {
      const n = Number(window.localStorage.getItem(GRID_SIZE_KEY));
      return GRID_SIZES.includes(n as (typeof GRID_SIZES)[number]) ? n : 8;
    } catch {
      return 8;
    }
  });
  const [snapToGrid, setSnapToGrid] = useState<boolean>(() => {
    try {
      const raw = window.localStorage.getItem(GRID_SNAP_KEY);
      return raw === null ? true : raw === "1";
    } catch {
      return true;
    }
  });
  const postTimerRef = useRef<number | null>(null);
  const postNotedRef = useRef(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const highlightRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const frameLabelRef = useRef<HTMLSpanElement | null>(null);
  const pickedElRef = useRef<HTMLElement | null>(null);
  const posRef = useRef(pos);
  posRef.current = pos;

  // Entwurf wiederherstellen und laufend anwenden (wie bisher)
  useEffect(() => {
    const draft = localStorage.getItem(DRAFT_KEY) || "";
    setCss(draft);
    if (draft) injectCss(draft);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    injectCss(css);
    localStorage.setItem(DRAFT_KEY, css);
  }, [css]);

  // V4 Element-Regeln: live anwenden + lokal persistieren (Boot-Apply in main.tsx)
  useEffect(() => {
    applyElementRules(elementRules);
    saveElementRules(elementRules);
  }, [elementRules]);

  // Text-Overrides: lokal persistieren + auf DOM anwenden
  useEffect(() => {
    saveTextOverrides(textOverrides);
    applyTextOverridesToDOM(textOverrides);
  }, [textOverrides]);

  // Inline-Text-Modus: macht Textelemente außerhalb des Studios direkt editierbar (inkl. div/button/a per Capture-Click)
  useEffect(() => {
    if (!textMode) return;
    const selector = "h1, h2, h3, h4, h5, h6, label, p, span, button, a, th, td, div";
    const bound: Array<{ el: HTMLElement; onInput: () => void; onClick: (e: Event) => void; prevOutline: string; prevCursor: string }> = [];

    const readDirectText = (el: HTMLElement) =>
      Array.from(el.childNodes)
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => (n.textContent ?? "").trim())
        .filter((txt) => txt.length > 0)
        .join(" ");

    const commitText = (el: HTMLElement, nextText: string) => {
      const orig = el.dataset.archonOrigText || "";
      if (!orig) return;
      Array.from(el.childNodes).forEach((n) => {
        if (n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim()) {
          n.textContent = nextText || orig;
        }
      });
      setTextOverrides((prev) => {
        const next = { ...prev };
        if (nextText && nextText !== orig) next[orig] = nextText;
        else delete next[orig];
        return next;
      });
    };

    document.querySelectorAll<HTMLElement>(selector).forEach((el) => {
      if (
        el.closest("[data-css-studio='1']") ||
        el.closest("#archon-css-studio") ||
        el.closest("script") ||
        el.closest("style") ||
        el.closest("input") ||
        el.closest("textarea")
      ) {
        return;
      }
      const directText = readDirectText(el);
      if (!directText) return;

      if (!el.dataset.archonOrigText) el.dataset.archonOrigText = directText;
      const prevOutline = el.style.outline;
      const prevCursor = el.style.cursor;
      const isInteractive = el.tagName === "BUTTON" || el.tagName === "A";
      if (!isInteractive) {
        el.setAttribute("contenteditable", "true");
        el.setAttribute("spellcheck", "false");
      }
      el.style.outline = "1px dashed #f59e0b";
      el.style.cursor = "text";

      const onInput = () => {
        const current = readDirectText(el);
        const orig = el.dataset.archonOrigText || "";
        if (!orig) return;
        setTextOverrides((prev) => {
          const next = { ...prev };
          if (current && current !== orig) next[orig] = current;
          else delete next[orig];
          return next;
        });
      };
      const onClick = async (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
        if (isInteractive) {
          const cur = readDirectText(el) || el.dataset.archonOrigText || "";
          const edited = await promptAction({
            title: "Text ändern",
            defaultValue: cur,
            confirmLabel: "Übernehmen",
          });
          if (edited !== null) commitText(el, edited.trim());
        } else {
          el.focus();
        }
      };
      el.addEventListener("input", onInput);
      el.addEventListener("click", onClick, true);
      bound.push({ el, onInput, onClick, prevOutline, prevCursor });
    });

    return () => {
      bound.forEach(({ el, onInput, onClick, prevOutline, prevCursor }) => {
        el.removeEventListener("input", onInput);
        el.removeEventListener("click", onClick, true);
        el.removeAttribute("contenteditable");
        el.removeAttribute("spellcheck");
        el.style.outline = prevOutline;
        el.style.cursor = prevCursor;
      });
    };
  }, [textMode]);

  // Server-Stand einlesen und mergen (Server gewinnt je Selektor)
  useEffect(() => {
    let alive = true;
    fetch("/api/theme/live-overrides", { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !d || typeof d !== "object") return;
        const serverRules = (d as { rules?: unknown }).rules;
        if (!serverRules || typeof serverRules !== "object" || Array.isArray(serverRules)) return;
        const clean: ElementRules = {};
        for (const [sel, props] of Object.entries(serverRules as Record<string, unknown>)) {
          if (!props || typeof props !== "object" || Array.isArray(props)) continue;
          const rule: ElementRule = {};
          for (const [prop, value] of Object.entries(props as Record<string, unknown>)) {
            const v = String(value ?? "").trim();
            if (v) rule[prop] = v;
          }
          if (Object.keys(rule).length > 0) clean[sel] = rule;
        }
        if (Object.keys(clean).length > 0) setElementRules((prev) => ({ ...prev, ...clean }));
        const serverTexts = (d as { textOverrides?: unknown }).textOverrides;
        if (serverTexts && typeof serverTexts === "object" && !Array.isArray(serverTexts)) {
          const cleanTexts: TextOverrides = {};
          for (const [k, v] of Object.entries(serverTexts as Record<string, unknown>)) {
            const orig = k.trim();
            const val = String(v ?? "").trim();
            if (orig && val && orig !== val) cleanTexts[orig] = val;
          }
          if (Object.keys(cleanTexts).length > 0) setTextOverrides((prev) => ({ ...cleanTexts, ...prev }));
        }
      })
      .catch(() => {});
  return () => {
      alive = false;
    };
  }, []);

  // V4: debounced Server-Persistenz (Merge-Endpoint; ohne Admin-Session nur lokal)
  useEffect(() => {
    if (postTimerRef.current) window.clearTimeout(postTimerRef.current);
    postTimerRef.current = window.setTimeout(() => {
      fetch("/api/theme/live-overrides", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rules: elementRules, textOverrides }),
      })
        .then((r) => {
          if (r.ok) {
            postNotedRef.current = false;
          } else if (!postNotedRef.current) {
            postNotedRef.current = true;
            setStatus("Element-Regeln lokal gespeichert (Server braucht Admin-Session).");
          }
        })
        .catch(() => {
          if (!postNotedRef.current) {
            postNotedRef.current = true;
            setStatus("Element-Regeln lokal gespeichert (Server nicht erreichbar).");
          }
        });
    }, 700);
  return () => {
      if (postTimerRef.current) window.clearTimeout(postTimerRef.current);
    };
  }, [elementRules, textOverrides]);

  // Theme-Liste
  useEffect(() => {
    fetch("/api/themes", { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) =>
        setThemes(
          Array.isArray(d?.themes)
            ? d.themes.map((t: unknown) => (typeof t === "string" ? { name: t } : (t as Theme)))
            : [],
        ),
      )
      .catch(() => setThemes([]));
  }, []);

  // Fenster im Viewport halten (Resize/Kleinbildschirm)
  useEffect(() => {
    const onResize = () => setPos((p) => clampPos(p));
    window.addEventListener("resize", onResize);
  return () => window.removeEventListener("resize", onResize);
  }, []);

  // Escape: zuerst Picker abbrechen, sonst Studio schließen
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (picker) setPicker(false);
      else onClose();
    };
    window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);
  }, [picker, onClose]);

  const startDrag = (e: React.PointerEvent) => {
    if (picker) return;
    if ((e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const orig = posRef.current;
    const onMove = (ev: PointerEvent) => {
      setPos(clampPos({ ...orig, x: orig.x + ev.clientX - startX, y: orig.y + ev.clientY - startY }));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      savePos(posRef.current);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const startResize = (e: React.PointerEvent) => {
    if (picker) return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const orig = posRef.current;
    const onMove = (ev: PointerEvent) => {
      setPos(clampPos({ ...orig, w: orig.w + ev.clientX - startX, h: orig.h + ev.clientY - startY }));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      savePos(posRef.current);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const pickElement = (el: HTMLElement) => {
    pickedElRef.current = el;
    const cs = window.getComputedStyle(el);
    const baseSel = buildSelector(el);
    const suffix = detectActiveSuffix(el);
    const osClass = detectOsBausteinClass(el);
    setPickedBaseSel(baseSel);
    setPickedActiveSuffix(suffix);
    setOnlyActive(Boolean(suffix));
    setPickedOsClass(osClass);
    // Voreinstellung ist immer nur das angeklickte Element; weiter wirkt eine Regel
    // erst, wenn man Seite oder alle Seiten bewusst wählt.
    setStyleScope("element");
    const rootSel = scopedSelector("element", el, baseSel, osClass);
    const info: PickedInfo = {
      selector: suffix ? `${rootSel}${suffix}` : rootSel,
      color: cs.color,
      backgroundColor: cs.backgroundColor,
      padding: cs.padding,
      borderRadius: cs.borderRadius,
      fontSize: cs.fontSize,
      fontFamily: cs.fontFamily,
      paddingTop: cs.paddingTop,
      paddingRight: cs.paddingRight,
      paddingBottom: cs.paddingBottom,
      paddingLeft: cs.paddingLeft,
      marginTop: cs.marginTop,
      marginRight: cs.marginRight,
      marginBottom: cs.marginBottom,
      marginLeft: cs.marginLeft,
      gap: cs.gap,
      width: cs.width,
      maxWidth: cs.maxWidth,
      height: cs.height,
      minHeight: cs.minHeight,
      borderWidth: cs.borderTopWidth,
      borderColor: cs.borderTopColor,
      fontWeight: cs.fontWeight,
      lineHeight: cs.lineHeight,
      boxShadow: cs.boxShadow,
      display: cs.display,
    };
    setPicked(info);
    const chain: Array<{ label: string; el: HTMLElement }> = [];
    let cur: HTMLElement | null = el;
    while (cur && chain.length < 5) {
      const tag = cur.tagName.toLowerCase();
      const idPart = cur.id ? `#${cur.id}` : "";
      const clsPart = !cur.id && cur.classList.length ? `.${cur.classList[0]}` : "";
      chain.unshift({ label: `${tag}${idPart}${clsPart}`, el: cur });
      if (tag === "body") break;
      cur = cur.parentElement;
    }
    setAncestors(chain);
    const ruleKey = makeRuleKey(info.selector, breakpoint, pseudoState);
    const stored = elementRules[ruleKey];
    setElProps(stored ? { ...stored } : {});
    setTab("element");
  };

  const quickPick = (sel: string) => {
    const parsed = parseRuleKey(sel);
    if (parsed.bp !== breakpoint) setBreakpoint(parsed.bp);
    if (parsed.state !== pseudoState) setPseudoState(parsed.state);
    const el = document.querySelector(parsed.baseSelector) as HTMLElement | null;
    if (!el) {
      setStatus(`Element nicht gefunden: ${parsed.baseSelector}`);
      return;
    }
    pickElement(el);
  };

  // Beim Wechsel von Breakpoint oder Pseudo-Zustand (:hover/:focus/:active) Props neu laden
  useEffect(() => {
    if (!picked) return;
    const ruleKey = makeRuleKey(picked.selector, breakpoint, pseudoState);
    const stored = elementRules[ruleKey];
    setElProps(stored ? { ...stored } : {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [breakpoint, pseudoState]);

  // Element-Picker: Hover-Rahmen + Klick fängt Selektor & Computed Styles
  useEffect(() => {
    if (!picker) return;
    const hl = highlightRef.current;
    const inPanel = (el: EventTarget | null) =>
      el instanceof Node && panelRef.current?.contains(el);
    const onMove = (e: MouseEvent) => {
      if (!hl) return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (!el || inPanel(el)) {
        hl.style.opacity = "0";
        return;
      }
      const r = el.getBoundingClientRect();
      hl.style.left = `${r.left}px`;
      hl.style.top = `${r.top}px`;
      hl.style.width = `${r.width}px`;
      hl.style.height = `${r.height}px`;
      hl.style.opacity = "1";
    };
    const onClick = (e: MouseEvent) => {
      if (inPanel(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (!el) return;
      pickElement(el);
      setPicker(false);
      if (hl) hl.style.opacity = "0";
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("click", onClick, true);
  return () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("click", onClick, true);
      if (hl) hl.style.opacity = "0";
    };
  }, [picker]);

  // V5 Transform-Gizmo: Rahmen folgt dem gewählten Element live (rAF-Loop, direkte DOM-Schreibzugriffe)
  useEffect(() => {
    if (!picked) return;
    let raf = 0;
    const tick = () => {
      const el = pickedElRef.current;
      const frame = frameRef.current;
      if (el && frame && el.isConnected) {
        const r = el.getBoundingClientRect();
        frame.style.display = "block";
        frame.style.left = `${r.left}px`;
        frame.style.top = `${r.top}px`;
        frame.style.width = `${r.width}px`;
        frame.style.height = `${r.height}px`;
        if (frameLabelRef.current) frameLabelRef.current.textContent = `${Math.round(r.width)} × ${Math.round(r.height)}`;
      } else if (frame) {
        frame.style.display = "none";
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
  }, [picked]);

  const insertPickedRule = useCallback(() => {
    if (!picked) return;
    const rule = `${picked.selector} {\n  color: ${picked.color};\n  background-color: ${picked.backgroundColor};\n}`;
    setCss((prev) => (prev.trim() ? `${prev.trimEnd()}\n\n${rule}\n` : `${rule}\n`));
    setTab("css");
    setStatus("Regel aus dem Element-Picker in den CSS-Editor eingefügt — anpassen und speichern.");
  }, [picked]);

  const setToken = useCallback((tokenName: string, value: string) => {
    setOverrides((prev) => {
      const next = { ...prev, [tokenName]: value };
      applyTokenOverrides(next);
      saveTokenOverrides(next);
      scheduleLookPush();
      return next;
    });
  }, []);

  const resetTokens = useCallback(() => {
    resetTokenOverrides();
    scheduleLookPush();
    setOverrides({});
    setDefaults(readDefaults());
    setStatus("Token-Overrides zurückgesetzt — Standardwerte aktiv");
  }, []);

  const exportTokensToCss = useCallback(() => {
    const block = overridesToRootBlock(loadTokenOverrides());
    if (!block) {
      setStatus("Keine aktiven Token-Overrides zum Exportieren.");
      return;
    }
    setCss((prev) => (prev.trim() ? `${prev.trimEnd()}\n\n/* Token-Overrides aus dem Baustein-Studio */\n${block}\n` : `${block}\n`));
    setStatus("Token-Block in den CSS-Entwurf übernommen.");
  }, []);

  const themeLaden = useCallback(async (wert: string) => {
    if (!wert) return;
    setName(wert);
    try {
      const r = await fetch(`/api/themes/${encodeURIComponent(wert)}`, { headers: { Accept: "application/json" } });
      if (!r.ok) {
        setStatus(`Theme nicht ladbar (${r.status})`);
        return;
      }
      const d = await r.json();
      setCss(d?.css || d?.content || "");
      setStatus(`Theme „${wert}" geladen`);
    } catch {
      setStatus("Theme: Netzwerkfehler");
    }
  }, []);

  const speichern = useCallback(async () => {
    setStatus("speichere …");
    try {
      const r = await fetch(`/api/themes/${encodeURIComponent(name)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ css }),
      });
      const text = r.ok ? `gespeichert als „${name}"` : `Fehler ${r.status}`;
      setStatus(text);
      if (r.ok) setGespeichert(name);
    } catch {
      setStatus("Speichern: Netzwerkfehler");
    }
  }, [css, name]);

  const saveAllNow = useCallback(async () => {
    saveTokenOverrides(overrides);
    scheduleLookPush();
    saveElementRules(elementRules);
    saveTextOverrides(textOverrides);
    applyTokenOverrides(overrides);
    applyElementRules(elementRules);
    applyTextOverridesToDOM(textOverrides);
    setStatus("Speichere …");
    try {
      const r = await fetch("/api/theme/live-overrides", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rules: elementRules, textOverrides }),
      });
      if (r.ok) {
        setStatus(`Gespeichert (${Object.keys(elementRules).length} Regeln · ${Object.keys(textOverrides).length} Texte + Tokens)`);
      } else {
        setStatus(`Lokal gespeichert (Server HTTP ${r.status})`);
      }
    } catch {
      setStatus("Lokal gespeichert (Server nicht erreichbar)");
    }
  }, [elementRules, overrides, textOverrides]);

  const zuruecksetzen = useCallback(() => {
    setCss("");
    localStorage.removeItem(DRAFT_KEY);
    injectCss("");
    setStatus("CSS-Entwurf zurückgesetzt — Vorschau entfernt");
  }, []);

  const commitRules = useCallback((updater: (prev: ElementRules) => ElementRules) => {
    setElementRules((prev) => {
      const next = updater(prev);
      if (next !== prev) {
        setHistoryPast((h) => [...h.slice(-29), prev]);
        setHistoryFuture([]);
      }
      return next;
    });
  }, []);

  const undo = useCallback(() => {
    if (historyPast.length === 0) return;
    const previous = historyPast[historyPast.length - 1];
    if (!previous) return;
    setHistoryPast((h) => h.slice(0, -1));
    setHistoryFuture((f) => [elementRules, ...f.slice(0, 29)]);
    setElementRules(previous);
    if (picked) {
      const rk = makeRuleKey(picked.selector, breakpoint, pseudoState);
      setElProps(previous[rk] ? { ...previous[rk] } : {});
    }
    setStatus("Rückgängig gemacht");
  }, [breakpoint, elementRules, historyPast, picked, pseudoState]);

  const redo = useCallback(() => {
    if (historyFuture.length === 0) return;
    const nextState = historyFuture[0];
    if (!nextState) return;
    setHistoryFuture((f) => f.slice(1));
    setHistoryPast((h) => [...h.slice(-29), elementRules]);
    setElementRules(nextState);
    if (picked) {
      const rk = makeRuleKey(picked.selector, breakpoint, pseudoState);
      setElProps(nextState[rk] ? { ...nextState[rk] } : {});
    }
    setStatus("Wiederhergestellt");
  }, [breakpoint, elementRules, historyFuture, picked, pseudoState]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") || ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "z")) {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  const activeRuleKey = picked ? makeRuleKey(picked.selector, breakpoint, pseudoState) : "";

  const setElProp = (prop: string, value: string) => {
    if (!picked || !activeRuleKey) return;
    const next: ElementRule = { ...elProps };
    if (value === "") delete next[prop];
    else next[prop] = value;
    setElProps(next);
    commitRules((rules) => ({ ...rules, [activeRuleKey]: next }));
  };

  // Ausblenden trifft nur das gewählte Element, nie den ganzen Baustein-Typ (.os-btn usw.).
  // Bei Klick auf Text oder Symbol in einem Knopf ist der Knopf gemeint.
  const hideEl = pickedElRef.current?.closest<HTMLElement>("button, a, [role='button']") ?? pickedElRef.current;
  const hideKey = picked && hideEl?.isConnected ? buildExactSelector(hideEl) : "";
  const isHidden = elProps.display === "none" || (hideKey !== "" && elementRules[hideKey]?.display === "none");

  const setHidden = (hide: boolean) => {
    if (hide) {
      if (!hideKey) {
        setStatus("Dieses Element lässt sich nicht einzeln ausblenden. Bitte ein anderes Element wählen.");
        return;
      }
      commitRules((rules) => ({ ...rules, [hideKey]: { ...rules[hideKey], display: "none" } }));
      setStatus("Nur dieses Element ist ausgeblendet. Zurückholen: hier „Einblenden“ oder unter „Aktive Regeln“ löschen.");
      return;
    }
    if (elProps.display === "none") setElProp("display", "");
    if (hideKey && elementRules[hideKey]) {
      commitRules((rules) => {
        const next = { ...rules };
        delete next[hideKey];
        return next;
      });
      // Server-Merge kennt kein Einzel-Löschen: leere Regel senden.
      void fetch("/api/theme/live-overrides", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rules: { [hideKey]: {} } }),
      }).catch(() => {});
    }
    setStatus("Element wieder eingeblendet");
  };

  const setAllSides = (prefix: "padding" | "margin", value: string) => {
    if (!picked || !activeRuleKey) return;
    const next: ElementRule = { ...elProps };
    (["top", "right", "bottom", "left"] as const).forEach((side) => {
      const key = `${prefix}-${side}`;
      if (value === "") delete next[key];
      else next[key] = value;
    });
    setElProps(next);
    commitRules((rules) => ({ ...rules, [activeRuleKey]: next }));
  };

  const applyQuickPreset = (patch: Record<string, string>) => {
    if (!picked || !activeRuleKey) return;
    const next: ElementRule = { ...elProps };
    for (const [k, v] of Object.entries(patch)) {
      if (v === "") delete next[k];
      else next[k] = v;
    }
    setElProps(next);
    commitRules((rules) => ({ ...rules, [activeRuleKey]: next }));
  };

  const resetElementRule = () => {
    if (!picked || !activeRuleKey) return;
    commitRules((prev) => {
      const next = { ...prev };
      delete next[activeRuleKey];
      return next;
    });
    // Server-Merge kennt kein Einzel-Löschen → leere Regel senden (Bake überspringt sie)
    void fetch("/api/theme/live-overrides", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rules: { [activeRuleKey]: {} } }),
    }).catch(() => {});
    setElProps({});
    setStatus(`Regeln für ${activeRuleKey} zurückgesetzt`);
  };

  const resetAllRules = async () => {
    const first = await confirmAction({
      title: "Alle Regeln zurücksetzen?",
      description:
        "Alle CSS-Live-Studio-Regeln auf Server und Browser wirklich zurücksetzen? Ungesicherte Design-Änderungen gehen verloren.",
      confirmLabel: "Weiter",
      tone: "danger",
    });
    if (!first) return;
    const second = await confirmAction({
      title: "Letzte Sicherheitsabfrage",
      description: "Sollen wirklich ALLE gespeicherten Element-Regeln unwiderruflich gelöscht werden?",
      confirmLabel: "Ja, alles löschen",
      tone: "danger",
    });
    if (!second) return;
    commitRules(() => ({}));
    saveElementRules({});
    applyElementRules({});
    try {
      window.localStorage.removeItem("archon_theme_live_overrides");
    } catch {
      /* ignore */
    }
    document.getElementById("archon-studio-live-rules")?.remove();
    void fetch("/api/theme/live-overrides", { method: "DELETE" }).catch(() => {});
    if (picked) setElProps({});
    setStatus("Alle Element-Regeln zurückgesetzt (inkl. Server)");
  };

  const bakeIntoMainDesign = async (grunddesign = false) => {
    const ok = await confirmAction({
      title: grunddesign ? "Ins Grunddesign übernehmen?" : "Regeln einbrennen?",
      description: grunddesign
        ? "Alle Studio-Regeln ins Grunddesign von Archon übernehmen? Sie stehen danach in config/grunddesign.css und gelten nach dem Hochladen auf GitHub für jede Installation."
        : "Alle aktuellen Studio-Regeln in dieser Installation einbrennen? Andere Installationen bleiben unverändert.",
      confirmLabel: grunddesign ? "Ins Grunddesign übernehmen" : "Einbrennen",
    });
    if (!ok) return;
    setStatus(grunddesign ? "Übernehme Regeln ins Grunddesign …" : "Brenne Regeln ein …");
    try {
      const r = await fetch("/api/theme/bake-into-main-design", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rules: elementRules, textOverrides, grunddesign }),
      });
      if (!r.ok) {
        setStatus(`Einbrennen fehlgeschlagen (HTTP ${r.status})`);
        return;
      }
      const ver = `baked_${Date.now()}`;
      let link = document.getElementById("archon-custom-studio-css") as HTMLLinkElement | null;
      if (!link) {
        link = document.createElement("link");
        link.id = "archon-custom-studio-css";
        link.rel = "stylesheet";
        document.head.appendChild(link);
      }
      link.href = `/static/css/custom_studio.css?v=${ver}`;
      setElementRules({});
      saveElementRules({});
      applyElementRules({});
      try {
        window.localStorage.removeItem("archon_theme_live_overrides");
      } catch {
        /* ignore */
      }
      document.getElementById("archon-studio-live-rules")?.remove();
      if (picked) setElProps({});
      setStatus(grunddesign ? "Ins Grunddesign übernommen (config/grunddesign.css)" : "In dieser Installation eingebrannt");
    } catch {
      setStatus("Einbrennen: Server nicht erreichbar");
    }
  };

  const toggleAcc = (key: AccordionKey) => setOpenAcc((prev) => ({ ...prev, [key]: !prev[key] }));

  // Auto-Start-Ziel wählen, damit beim Öffnen sofort alle WYSIWYG-Regler sichtbar sind
  useEffect(() => {
    if (picked) return;
    const target =
      (document.querySelector(".os-card") as HTMLElement | null) ||
      (document.querySelector("main") as HTMLElement | null);
    if (target && !target.closest("[data-css-studio='1']")) {
      pickElement(target);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setElPropsMulti = (updates: ElementRule) => {
    if (!picked || !activeRuleKey) return;
    const next: ElementRule = { ...elProps, ...updates };
    setElProps(next);
    commitRules((rules) => ({ ...rules, [activeRuleKey]: next }));
  };

  const snapPx = useCallback(
    (v: number) => (snapToGrid ? Math.round(v / gridSize) * gridSize : Math.round(v)),
    [gridSize, snapToGrid],
  );

  const startGizmoDrag = (e: React.PointerEvent, mode: "width" | "height" | "radius" | "offset") => {
    e.preventDefault();
    e.stopPropagation();
    const el = pickedElRef.current;
    if (!el || !picked) return;
    const rect = el.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const startW = rect.width;
    const startH = rect.height;
    const startR = parseFloat(elProps["border-radius"] ?? "") || pxNum(picked.borderRadius);
    const startML = parseFloat(elProps["margin-left"] ?? "") || pxNum(picked.marginLeft);
    const startMT = parseFloat(elProps["margin-top"] ?? "") || pxNum(picked.marginTop);
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (mode === "width") setElProp("width", `${Math.max(10, snapPx(startW + dx))}px`);
      else if (mode === "height") setElProp("height", `${Math.max(10, snapPx(startH + dy))}px`);
      else if (mode === "radius")
        setElProp("border-radius", `${Math.max(0, Math.min(200, snapPx(startR + (dx + dy) / 2)))}px`);
      else
        setElPropsMulti({
          "margin-left": `${snapPx(startML + dx)}px`,
          "margin-top": `${snapPx(startMT + dy)}px`,
        });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const toggleGrid = () => {
    const next = !gridOn;
    setGridOn(next);
    try {
      window.localStorage.setItem(GRID_KEY, next ? "1" : "0");
    } catch {
      /* optional */
    }
  };

  const changeGridSize = (nextSize: number) => {
    setGridSize(nextSize);
    try {
      window.localStorage.setItem(GRID_SIZE_KEY, String(nextSize));
    } catch {
      /* optional */
    }
  };

  const toggleSnapToGrid = () => {
    const next = !snapToGrid;
    setSnapToGrid(next);
    try {
      window.localStorage.setItem(GRID_SNAP_KEY, next ? "1" : "0");
    } catch {
      /* optional */
    }
  };

  // Pfeiltasten verschieben das aktuell gewählte Element (Shift = doppelter Schritt / 10px)
  useEffect(() => {
    if (!picked || textMode) return;
    const onArrowKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
      e.preventDefault();
      const step = e.shiftKey ? (snapToGrid ? gridSize * 2 : 10) : (snapToGrid ? gridSize : 1);
      const curML = parseFloat(elProps["margin-left"] ?? "") || pxNum(picked.marginLeft);
      const curMT = parseFloat(elProps["margin-top"] ?? "") || pxNum(picked.marginTop);
      let nextML = curML;
      let nextMT = curMT;
      if (e.key === "ArrowLeft") nextML = snapPx(curML - step);
      else if (e.key === "ArrowRight") nextML = snapPx(curML + step);
      else if (e.key === "ArrowUp") nextMT = snapPx(curMT - step);
      else if (e.key === "ArrowDown") nextMT = snapPx(curMT + step);
      setElPropsMulti({
        "margin-left": `${nextML}px`,
        "margin-top": `${nextMT}px`,
      });
      setStatus(`Verschoben: margin-left ${nextML}px, margin-top ${nextMT}px (Pfeiltasten)`);
    };
    window.addEventListener("keydown", onArrowKey);
    return () => window.removeEventListener("keydown", onArrowKey);
  }, [picked, textMode, elProps, gridSize, snapToGrid, snapPx]);

  const parseLengthToken = (raw: string | undefined, fallbackSeed: number): { num: number; unit: "px" | "%" | "auto" | "none" | "other"; display: string } => {
    const s = (raw ?? "").trim();
    if (!s) return { num: fallbackSeed, unit: "px", display: "" };
    if (s.toLowerCase() === "auto") return { num: 0, unit: "auto", display: "auto" };
    if (s.toLowerCase() === "none") return { num: 0, unit: "none", display: "none" };
    if (s.endsWith("%")) {
      const n = parseFloat(s);
      return { num: Number.isFinite(n) ? Math.round(n) : 0, unit: "%", display: String(Number.isFinite(n) ? Math.round(n) : 0) };
    }
    if (s.endsWith("px") || /^-?\d+(\.\d+)?$/.test(s)) {
      const n = parseFloat(s);
      return { num: Number.isFinite(n) ? Math.round(n) : fallbackSeed, unit: "px", display: String(Number.isFinite(n) ? Math.round(n) : fallbackSeed) };
    }
    return { num: parseFloat(s) || fallbackSeed, unit: "other", display: s };
  };

  const renderPxRow = (label: string, prop: string, seed: number, min: number, max: number) => {
    const parsed = parseLengthToken(elProps[prop], seed);
    const isKeyword = parsed.unit === "auto" || parsed.unit === "none";
    const isMaxProp = prop.startsWith("max-");
    const sliderMin = parsed.unit === "%" ? 0 : min;
    const sliderMax = parsed.unit === "%" ? 100 : max;
    const sliderVal = isKeyword ? 0 : Math.min(sliderMax, Math.max(sliderMin, parsed.num));
    const unitSuffix = parsed.unit === "%" ? "%" : "px";
    return (
      <FormField key={prop} label={label}>
        <div className="flex items-center gap-2">
          <input
            type="range"
            min={sliderMin}
            max={sliderMax}
            step={snapToGrid && unitSuffix === "px" ? gridSize : 1}
            disabled={isKeyword}
            value={sliderVal}
            aria-label={`${label} (Regler)`}
            onChange={(e) => {
              const rawVal = Number(e.target.value);
              const val = snapToGrid && unitSuffix === "px" ? Math.round(rawVal / gridSize) * gridSize : rawVal;
              setElProp(prop, `${val}${unitSuffix}`);
            }}
            className="min-w-0 flex-1 accent-[var(--ds-accent)]"
          />
          <div className="flex w-32 shrink-0 items-center gap-1">
            <Input
              type="text"
              value={parsed.display}
              placeholder={String(seed)}
              aria-label={`${label} (Wert)`}
              onChange={(e) => {
                const v = e.target.value.trim();
                if (v === "") {
                  setElProp(prop, "");
                } else if (/^-?\d+(\.\d+)?$/.test(v)) {
                  setElProp(prop, `${Math.round(Number(v))}${unitSuffix}`);
                } else {
                  setElProp(prop, v);
                }
              }}
              className="text-right font-mono"
            />
            <select
              aria-label={`${label} (Einheit)`}
              value={parsed.unit === "other" ? "px" : parsed.unit}
              onChange={(e) => {
                const nextUnit = e.target.value as "px" | "%" | "auto" | "none";
                if (nextUnit === "auto" || nextUnit === "none") {
                  setElProp(prop, nextUnit);
                } else if (nextUnit === "%") {
                  const base = isKeyword ? 100 : Math.min(100, Math.max(0, parsed.num));
                  setElProp(prop, `${base}%`);
                } else {
                  const base = isKeyword ? seed : parsed.num;
                  setElProp(prop, `${base}px`);
                }
              }}
              className="h-7 rounded border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-1 text-xs text-[var(--ds-text-primary)]"
            >
              <option value="px">px</option>
              <option value="%">%</option>
              <option value={isMaxProp ? "none" : "auto"}>{isMaxProp ? "none" : "auto"}</option>
            </select>
          </div>
        </div>
      </FormField>
    );
  };

  const renderAllSidesRow = (label: string, prefix: "padding" | "margin", seed: number, min: number, max: number) => {
    const parsed = parseLengthToken(elProps[`${prefix}-top`], seed);
    const sliderMin = parsed.unit === "%" ? 0 : min;
    const sliderMax = parsed.unit === "%" ? 100 : max;
    const sliderVal = parsed.unit === "auto" ? 0 : Math.min(sliderMax, Math.max(sliderMin, parsed.num));
    const unitSuffix = parsed.unit === "%" ? "%" : "px";
    return (
      <FormField label={label}>
        <div className="flex items-center gap-2">
          <input
            type="range"
            min={sliderMin}
            max={sliderMax}
            step={1}
            disabled={parsed.unit === "auto"}
            value={sliderVal}
            aria-label={`${label} (Regler)`}
            onChange={(e) => setAllSides(prefix, `${e.target.value}${unitSuffix}`)}
            className="min-w-0 flex-1 accent-[var(--ds-accent)]"
          />
          <div className="flex w-32 shrink-0 items-center gap-1">
            <Input
              type="text"
              value={elProps[`${prefix}-top`] ? parsed.display : ""}
              placeholder={String(seed)}
              aria-label={`${label} (Wert)`}
              onChange={(e) => {
                const v = e.target.value.trim();
                if (v === "") {
                  setAllSides(prefix, "");
                } else if (v.toLowerCase() === "auto") {
                  setAllSides(prefix, "auto");
                } else if (/^-?\d+(\.\d+)?$/.test(v)) {
                  setAllSides(prefix, `${Math.round(Number(v))}${unitSuffix}`);
                } else {
                  setAllSides(prefix, v);
                }
              }}
              className="text-right font-mono"
            />
            <select
              aria-label={`${label} (Einheit)`}
              value={parsed.unit === "other" ? "px" : parsed.unit}
              onChange={(e) => {
                const nextUnit = e.target.value as "px" | "%" | "auto";
                if (nextUnit === "auto") {
                  setAllSides(prefix, "auto");
                } else if (nextUnit === "%") {
                  const base = parsed.unit === "auto" ? 10 : Math.min(100, Math.max(0, parsed.num));
                  setAllSides(prefix, `${base}%`);
                } else {
                  const base = parsed.unit === "auto" ? seed : parsed.num;
                  setAllSides(prefix, `${base}px`);
                }
              }}
              className="h-7 rounded border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-1 text-xs text-[var(--ds-text-primary)]"
            >
              <option value="px">px</option>
              <option value="%">%</option>
              <option value="auto">auto</option>
            </select>
          </div>
        </div>
      </FormField>
    );
  };

  const renderSides = (prefix: "padding" | "margin", seeds: Record<string, number>) => (
    <div className="grid grid-cols-4 gap-1.5">
      {(["top", "right", "bottom", "left"] as const).map((side) => {
        const prop = `${prefix}-${side}`;
        const label = { top: "oben", right: "rechts", bottom: "unten", left: "links" }[side];
        const seed = seeds[side] ?? 0;
        const raw = elProps[prop] ?? "";
        return (
          <FormField key={prop} label={label}>
            <Input
              type="text"
              value={raw}
              placeholder={String(seed)}
              aria-label={`${prop} (px, %, auto)`}
              onChange={(e) => setElProp(prop, e.target.value.trim())}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (/^-?\d+(\.\d+)?$/.test(v)) {
                  setElProp(prop, `${Math.round(Number(v))}px`);
                }
              }}
              className="text-right font-mono"
            />
          </FormField>
        );
      })}
    </div>
  );

  const renderColorRow = (label: string, prop: string, seedCss: string) => {
    const cleanSeed = toHexColor(seedCss) ?? (seedCss === "rgba(0, 0, 0, 0)" ? "transparent" : seedCss);
    const effective = elProps[prop] ?? cleanSeed;
    const hex = toHexColor(effective) ?? (prop === "background-color" ? "#ffffff" : "#000000");
  return (
      <FormField key={prop} label={label}>
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={hex}
            aria-label={`${label} (Farbwähler)`}
            onChange={(e) => setElProp(prop, e.target.value)}
            className="h-8 w-10 shrink-0 cursor-pointer rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-transparent p-0.5"
          />
          <Input
            value={effective}
            aria-label={`${label} (CSS-Wert)`}
            onChange={(e) => setElProp(prop, e.target.value)}
            className="font-mono"
          />
        </div>
      </FormField>
    );
  };

  const groupedDefs = useMemo(
    () => GROUPS.map((group) => ({ group, defs: DS_TOKEN_DEFS.filter((d) => d.group === group) })),
    [],
  );

  const modifiedCount = Object.keys(overrides).length;
  const statusIsError = status !== null && /Fehler|fehl|nicht/i.test(status);

  const renderColorControl = (def: DsTokenDef) => {
    const effective = overrides[def.name] ?? defaults[def.name] ?? "";
    const hex = toHexColor(effective) ?? "#000000";
    const modified = def.name in overrides;
  return (
      <FormField
        key={def.name}
        label={
          <span className="inline-flex items-center gap-1.5">
            {def.label}
            {modified && <span className="h-1.5 w-1.5 rounded-full bg-[var(--ds-accent)]" title="Überschrieben" aria-label="Überschrieben" />}
          </span>
        }
      >
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={hex}
            aria-label={`${def.label} (Farbwähler)`}
            onChange={(e) => setToken(def.name, e.target.value)}
            className="h-8 w-10 shrink-0 cursor-pointer rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-transparent p-0.5"
          />
          <Input
            value={effective}
            aria-label={`${def.label} (CSS-Wert)`}
            onChange={(e) => setToken(def.name, e.target.value)}
            className="font-mono"
          />
        </div>
      </FormField>
    );
  };

  const renderLengthControl = (def: DsTokenDef) => {
    const effective = overrides[def.name] ?? defaults[def.name] ?? "";
    const px = lengthToPx(effective) ?? def.min ?? 0;
    const modified = def.name in overrides;
  return (
      <FormField
        key={def.name}
        label={
          <span className="inline-flex items-center gap-1.5">
            {def.label}
            {modified && <span className="h-1.5 w-1.5 rounded-full bg-[var(--ds-accent)]" title="Überschrieben" aria-label="Überschrieben" />}
          </span>
        }
      >
        <div className="flex items-center gap-2">
          <input
            type="range"
            min={def.min ?? 0}
            max={def.max ?? 100}
            step={1}
            value={Math.round(px)}
            aria-label={`${def.label} (Regler)`}
            onChange={(e) => setToken(def.name, `${e.target.value}px`)}
            className="min-w-0 flex-1 accent-[var(--ds-accent)]"
          />
          <div className="flex w-24 shrink-0 items-center gap-1">
            <Input
              type="number"
              value={Math.round(px)}
              min={def.min ?? 0}
              max={def.max ?? 100}
              aria-label={`${def.label} (Zahl, px)`}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n)) setToken(def.name, `${Math.round(n)}px`);
              }}
              className="text-right font-mono"
            />
            <span className="text-xs text-[var(--ds-text-muted)]">px</span>
          </div>
        </div>
      </FormField>
    );
  };

  const studioTabs = useMemo<TabItem<StudioTab>[]>(
    () => [
      { id: "element", label: "Visual (WYSIWYG)" },
      { id: "tokens", label: "Baustein-Tokens" },
      { id: "texts", label: `Texte (${Object.keys(textOverrides).length})` },
      { id: "rules", label: "Aktive Regeln" },
      { id: "css", label: "Erweitertes CSS" },
    ],
    [textOverrides],
  );

  // Direkt an <body>: Das Studio lag im Menü und verschwand mit, sobald das Menü ausgeblendet wurde.
  return createPortal(
    <>
      {gridOn && (
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 z-[118]"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(239,35,60,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(239,35,60,0.16) 1px, transparent 1px)",
            backgroundSize: `${gridSize}px ${gridSize}px`,
          }}
        />
      )}
      <div
        ref={panelRef}
        data-studio-panel
        data-css-studio="1"
        role="dialog"
        aria-label="CSS-Live-Studio"
        className="fixed flex flex-col overflow-hidden rounded-[var(--ds-radius-lg)] border border-[var(--ds-border)] bg-[var(--ds-bg-elevated)] text-[var(--ds-text-primary)] shadow-2xl"
        style={{
          left: pos.x,
          top: pos.y,
          width: pos.w,
          height: collapsed ? undefined : pos.h,
          zIndex: 120,
        }}
      >
        <div
          onPointerDown={startDrag}
          className="flex shrink-0 cursor-move touch-none select-none items-center gap-2 border-b border-[var(--ds-border)] px-3 py-2"
        >
          <strong className="text-xs font-bold uppercase tracking-wider">CSS-Live-Studio</strong>
          <span className="hidden font-mono text-xs text-[var(--ds-text-muted)] sm:inline">Alt+S</span>
          <span className="flex-1" />
          <button
            type="button"
            onClick={() => setPicker((v) => !v)}
            aria-pressed={picker}
            title="Element wählen: Hover-Rahmen auf der Seite, Klick übernimmt Selektor + Styles"
            aria-label="Element wählen"
            className={`cursor-pointer rounded-md p-1.5 transition ${
              picker
                ? "bg-[var(--ds-accent)] text-[var(--ds-on-accent)]"
                : "text-[var(--ds-text-muted)] hover:bg-[var(--ds-bg-subtle)] hover:text-[var(--ds-text-primary)]"
            }`}
          >
            <MousePointerClick className="h-4 w-4" aria-hidden />
          </button>
          <button
            type="button"
            onClick={toggleGrid}
            aria-pressed={gridOn}
            title="8-px-Raster zur Ausrichtungsprüfung ein-/ausblenden"
            aria-label="8-px-Raster ein-/ausblenden"
            className={`cursor-pointer rounded-md p-1.5 transition ${
              gridOn
                ? "bg-[var(--ds-accent)] text-[var(--ds-on-accent)]"
                : "text-[var(--ds-text-muted)] hover:bg-[var(--ds-bg-subtle)] hover:text-[var(--ds-text-primary)]"
            }`}
          >
            <LayoutGrid className="h-4 w-4" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            title={collapsed ? "Studio ausklappen" : "Studio minimieren"}
            aria-label={collapsed ? "Studio ausklappen" : "Studio minimieren"}
            className="cursor-pointer rounded-md p-1.5 text-[var(--ds-text-muted)] transition hover:bg-[var(--ds-bg-subtle)] hover:text-[var(--ds-text-primary)]"
          >
            {collapsed ? <ChevronUp className="h-4 w-4" aria-hidden /> : <ChevronDown className="h-4 w-4" aria-hidden />}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Studio schließen"
            className="cursor-pointer rounded-md p-1.5 text-[var(--ds-text-muted)] transition hover:bg-[var(--ds-bg-subtle)] hover:text-[var(--ds-text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        {!collapsed && (
          <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden p-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                variant={picker ? "primary" : "secondary"}
                size="xs"
                onClick={() => {
                  setTextMode(false);
                  setPicker((v) => !v);
                }}
              >
                <MousePointerClick className="h-3.5 w-3.5" />
                {picker ? "Auswahl aktiv (Esc)" : "Element wählen"}
              </Button>
              <Button
                variant={textMode ? "primary" : "secondary"}
                size="xs"
                onClick={() => {
                  setPicker(false);
                  setTextMode((v) => !v);
                }}
              >
                <Type className="h-3.5 w-3.5" />
                {textMode ? "Text-Modus aktiv" : "Text ändern"}
              </Button>
              <Button
                variant={gridOn ? "primary" : "secondary"}
                size="xs"
                onClick={toggleGrid}
                title="Raster-Overlay ein-/ausblenden"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                {gridSize}-px-Raster
              </Button>
              <select
                value={gridSize}
                onChange={(e) => changeGridSize(Number(e.target.value))}
                aria-label="Rastergröße"
                title="Rastergröße in Pixeln"
                className="h-6 rounded-[var(--ds-radius-sm)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-1.5 font-mono text-xs text-[var(--ds-text-primary)]"
              >
                {GRID_SIZES.map((sz) => (
                  <option key={sz} value={sz}>
                    {sz}px
                  </option>
                ))}
              </select>
              <Button
                variant={snapToGrid ? "primary" : "secondary"}
                size="xs"
                onClick={toggleSnapToGrid}
                title="Elemente beim Ziehen, Schieben und mit Pfeiltasten am Raster einrasten"
              >
                {snapToGrid ? "Einrasten: An" : "Einrasten: Aus"}
              </Button>
              <Button
                variant="secondary"
                size="xs"
                onClick={undo}
                disabled={historyPast.length === 0}
                title="Rückgängig (Strg+Z)"
                aria-label="Rückgängig"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="secondary"
                size="xs"
                onClick={redo}
                disabled={historyFuture.length === 0}
                title="Wiederherstellen (Strg+Y)"
                aria-label="Wiederherstellen"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </Button>
              {Object.keys(elementRules).length > 0 && (
                <Button variant="ghost" size="xs" onClick={resetAllRules}>
                  <RotateCcw className="h-3 w-3" />
                  Alles Reset ({Object.keys(elementRules).length})
                </Button>
              )}
            </div>

            <Tabs items={studioTabs} value={tab} onChange={setTab} aria-label="Studio-Bereiche" />

            {textMode && (
              <p role="status" className="rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2 text-xs text-[var(--ds-text-primary)]">
                Text-Modus aktiv: Klicke direkt auf einen Text auf der Seite und tippe die Änderung ein. Klicke oben erneut auf „Text-Modus aktiv“, um zu beenden.
              </p>
            )}

            {picker && (
              <p role="status" className="rounded-[var(--ds-radius-md)] border border-[color-mix(in_srgb,var(--ds-accent)_45%,transparent)] bg-[var(--ds-accent-soft,rgba(239,35,60,0.10))] px-3 py-2 text-xs text-[var(--ds-text-secondary)]">
                Element auswählen: über die Seite fahren und klicken (Esc = Abbrechen).
              </p>
            )}

            {picked && tab !== "element" && (
              <div className="shrink-0 space-y-1.5 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <code className="min-w-0 truncate font-mono text-xs font-semibold text-[var(--ds-text-primary)]">{picked.selector}</code>
                  <button
                    type="button"
                    onClick={() => setPicked(null)}
                    aria-label="Element-Auswahl schließen"
                    className="cursor-pointer rounded p-0.5 text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </div>
                <Button size="xs" variant="primary" onClick={insertPickedRule}>
                  Regel in CSS-Editor einfügen
                </Button>
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              {tab === "tokens" && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs leading-snug text-[var(--ds-text-muted)]">
                      Zentrale --ds-*-Tokens ({modifiedCount} überschrieben). Änderungen gelten sofort für alle
                      Bausteine und Views, werden lokal gespeichert und beim nächsten Start angewendet — bis zum
                      Zurücksetzen.
                    </p>
                    <Button variant="secondary" size="sm" onClick={resetTokens} disabled={modifiedCount === 0}>
                      <RotateCcw className="h-3.5 w-3.5" />
                      Auf Standard zurücksetzen
                    </Button>
                  </div>
                  {groupedDefs.map(({ group, defs }) => (
                    <div key={group}>
                      <h4 className="mb-2 font-mono text-xs font-bold uppercase tracking-wider text-[var(--ds-text-muted)]">
                        {group}
                      </h4>
                      <div className="grid gap-3 md:grid-cols-2">
                        {defs.map((def) => (def.kind === "color" ? renderColorControl(def) : renderLengthControl(def)))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {tab === "css" && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      value=""
                      onChange={(e) => void themeLaden(e.target.value)}
                      aria-label="Theme laden"
                      className="min-w-[170px]"
                    >
                      <option value="">Theme laden …</option>
                      {themes.map((t) => (
                        <option key={t.name} value={t.name}>
                          {t.name}
                        </option>
                      ))}
                    </Select>
                    <Input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Theme-Name"
                      aria-label="Theme-Name"
                      className="w-40"
                    />
                    <Button variant="primary" size="sm" onClick={() => void speichern()}>
                      <Save className="h-3.5 w-3.5" />
                      Speichern
                    </Button>
                    <Button variant="secondary" size="sm" onClick={exportTokensToCss} disabled={modifiedCount === 0}>
                      Tokens als :root-Block exportieren
                    </Button>
                    <Button variant="ghost" size="sm" onClick={zuruecksetzen}>
                      CSS-Entwurf zurücksetzen
                    </Button>
                  </div>
                  <Textarea
                    mono
                    value={css}
                    rows={12}
                    onChange={(e) => setCss(e.target.value)}
                    spellCheck={false}
                    placeholder={`/* Live-CSS — gilt sofort, z. B. */\n:root { --accent: #ef233c; }\n#view-artikel .chip { border-radius: 3px; }`}
                    aria-label="Erweitertes CSS (Live-Entwurf)"
                    className="min-h-[240px] resize-y"
                  />
                  <p className="text-xs text-[var(--ds-text-muted)]">
                    Vorschau wird sofort angewendet (Entwurf bleibt lokal gespeichert).
                    {gespeichert && <span className="ml-2">Zuletzt gespeichert: {gespeichert}</span>}
                  </p>
                </div>
              )}

              {tab === "element" && (
                <div className="mb-2 space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-[var(--ds-text-muted)]">Schnellwahl:</span>
                    {[
                      { sel: "body", label: "body" },
                      { sel: ".os-btn", label: ".os-btn" },
                      { sel: ".os-page-header", label: ".os-page-header" },
                      { sel: ".os-card", label: ".os-card" },
                      { sel: "main", label: "main" },
                    ].map((q) => (
                      <Button key={q.sel} variant="secondary" size="xs" onClick={() => quickPick(q.sel)} className="font-mono">
                        {q.label}
                      </Button>
                    ))}
                  </div>

                  {/* DOM-Ebenen-Navigator (Eltern/Kind) */}
                  {ancestors.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2 py-1">
                      {ancestors.length > 1 && (
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => {
                            const parent = ancestors[ancestors.length - 2];
                            if (parent) pickElement(parent.el);
                          }}
                          title="1 Ebene höher"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </Button>
                      )}
                      {ancestors.map((a, idx) => (
                        <button
                          key={`${a.label}-${idx}`}
                          type="button"
                          onClick={() => pickElement(a.el)}
                          className={`cursor-pointer rounded px-1.5 py-0.5 font-mono text-xs transition ${
                            idx === ancestors.length - 1
                              ? "bg-[var(--ds-accent)] font-semibold text-[var(--ds-on-accent)]"
                              : "text-[var(--ds-text-muted)] hover:bg-[var(--ds-bg-surface)] hover:text-[var(--ds-text-primary)]"
                          }`}
                        >
                          {a.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Zustände (Normal/Inaktiv, :hover, :active, :focus, :disabled) + Responsive Breakpoints */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Element-Zustand">
                      {(
                        [
                          { id: "", label: "Normal / Inaktiv" },
                          { id: ":hover", label: ":hover" },
                          { id: ":active", label: ":active" },
                          { id: ":focus", label: ":focus" },
                          { id: ":focus-visible", label: ":focus-visible" },
                          { id: ":disabled", label: ":disabled" },
                          { id: "::placeholder", label: "::placeholder" },
                        ] as const
                      ).map((st) => (
                        <Button
                          key={st.label}
                          variant={pseudoState === st.id ? "primary" : "secondary"}
                          size="xs"
                          onClick={() => setPseudoState(st.id)}
                          className="font-mono"
                        >
                          {st.label}
                        </Button>
                      ))}
                    </div>
                    <Select
                      value={breakpoint}
                      onChange={(e) => setBreakpoint(e.target.value as BreakpointId)}
                      aria-label="Responsive Breakpoint"
                      className="w-36 text-xs"
                    >
                      <option value="all">Alle Größen</option>
                      <option value="desktop">Desktop (≥1024px)</option>
                      <option value="tablet">Tablet (≤1023px)</option>
                      <option value="mobile">Mobil (≤767px)</option>
                    </Select>
                  </div>
                </div>
              )}

              {tab === "texts" && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-[var(--ds-text-muted)]">
                      Texte direkt auf der Seite anklicken („Text ändern“) oder hier als Ersetzung anlegen.
                    </p>
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant={textMode ? "primary" : "secondary"}
                        size="xs"
                        onClick={() => {
                          setPicker(false);
                          setTextMode((v) => !v);
                        }}
                      >
                        <Type className="h-3.5 w-3.5" />
                        {textMode ? "Text-Modus beenden" : "Text-Modus starten"}
                      </Button>
                      {Object.keys(textOverrides).length > 0 && (
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => {
                            Object.entries(textOverrides).forEach(([orig, rep]) => restoreTextOverrideInDOM(orig, rep));
                            setTextOverrides({});
                            setStatus("Alle Text-Änderungen zurückgesetzt");
                          }}
                        >
                          <RotateCcw className="h-3 w-3" />
                          Alle zurücksetzen
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-1.5 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-2.5 sm:grid-cols-[1fr_1fr_auto]">
                    <Input
                      value={manualOrigText}
                      onChange={(e) => setManualOrigText(e.target.value)}
                      placeholder="Original-Text (z. B. Agentenkader)"
                      aria-label="Original-Text"
                    />
                    <Input
                      value={manualNewText}
                      onChange={(e) => setManualNewText(e.target.value)}
                      placeholder="Neuer Text"
                      aria-label="Neuer Text"
                    />
                    <Button
                      variant="primary"
                      size="xs"
                      disabled={!manualOrigText.trim() || !manualNewText.trim() || manualOrigText.trim() === manualNewText.trim()}
                      onClick={() => {
                        const orig = manualOrigText.trim();
                        const nextVal = manualNewText.trim();
                        if (!orig || !nextVal || orig === nextVal) return;
                        setTextOverrides((prev) => ({ ...prev, [orig]: nextVal }));
                        setManualOrigText("");
                        setManualNewText("");
                        setStatus(`Text „${orig}“ → „${nextVal}“ ersetzt`);
                      }}
                    >
                      Ersetzen
                    </Button>
                  </div>

                  {Object.keys(textOverrides).length === 0 ? (
                    <div className="rounded-[var(--ds-radius-md)] border border-dashed border-[var(--ds-border)] p-4 text-center text-xs text-[var(--ds-text-muted)]">
                      Noch keine Texte geändert. Aktiviere oben „Text ändern“ und klicke auf einen beliebigen Text auf der Seite.
                    </div>
                  ) : (
                    Object.entries(textOverrides).map(([orig, val]) => (
                      <div
                        key={orig}
                        className="flex items-center justify-between gap-2 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-2.5"
                      >
                        <div className="min-w-0 flex-1 font-mono text-xs">
                          <span className="block truncate text-[var(--ds-text-muted)] line-through">{orig}</span>
                          <span className="block truncate font-semibold text-[var(--ds-success)] dark:text-[var(--ds-success)]">
                            → {val}
                          </span>
                        </div>
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => {
                            restoreTextOverrideInDOM(orig, val);
                            setTextOverrides((prev) => {
                              const next = { ...prev };
                              delete next[orig];
                              return next;
                            });
                            setStatus(`Text „${orig}“ zurückgesetzt`);
                          }}
                        >
                          <RotateCcw className="h-3 w-3" />
                          Reset
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === "rules" && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-[var(--ds-text-muted)]">
                      Alle gespeicherten Element-Regeln ({Object.keys(elementRules).length}). Klicke „Bearbeiten“ zum direkten Weiterstylen.
                    </p>
                    {Object.keys(elementRules).length > 0 && (
                      <Button variant="secondary" size="xs" onClick={resetAllRules}>
                        <RotateCcw className="h-3 w-3" />
                        Alle löschen
                      </Button>
                    )}
                  </div>
                  {Object.keys(elementRules).length === 0 ? (
                    <div className="rounded-[var(--ds-radius-md)] border border-dashed border-[var(--ds-border)] p-4 text-center text-xs text-[var(--ds-text-muted)]">
                      Noch keine eigenen Element-Regeln gespeichert.
                    </div>
                  ) : (
                    Object.entries(elementRules).map(([sel, props]) => {
                      const entries = Object.entries(props).filter(([, v]) => v !== "");
                      const parsed = parseRuleKey(sel);
  return (
                        <div key={sel} className="space-y-1.5 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <code className="min-w-0 truncate font-mono text-xs font-semibold text-[var(--ds-text-primary)]">
                              {parsed.bp !== "all" ? `[${parsed.bp}] ` : ""}{parsed.selector}
                            </code>
                            <div className="flex shrink-0 items-center gap-1">
                              <Button
                                variant="secondary"
                                size="xs"
                                onClick={() => quickPick(sel)}
                              >
                                Bearbeiten
                              </Button>
                              <Button
                                variant="ghost"
                                size="xs"
                                onClick={() => {
                                  commitRules((prev) => {
                                    const next = { ...prev };
                                    delete next[sel];
                                    return next;
                                  });
                                  void fetch("/api/theme/live-overrides", {
                                    method: "POST",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({ rules: { [sel]: {} } }),
                                  }).catch(() => {});
                                  setStatus(`Regel ${sel} gelöscht`);
                                }}
                              >
                                <X className="h-3 w-3" />
                              </Button>
                            </div>
                          </div>
                          <div className="font-mono text-xs text-[var(--ds-text-muted)]">
                            {entries.map(([k, v]) => `${k}: ${v}`).join("; ")}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {tab === "element" && (
                picked ? (
                  <div className="space-y-2.5">
                    <div className="space-y-1.5 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2.5 py-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <code className="min-w-0 truncate font-mono text-xs font-semibold text-[var(--ds-text-primary)]">
                          {picked.selector}
                          {pseudoState && (
                            <span className="ml-0.5 rounded bg-[var(--ds-accent)] px-1 py-0.5 text-xs text-[var(--ds-on-accent)]">
                              {pseudoState}
                            </span>
                          )}
                        </code>
                        <div className="flex shrink-0 items-center gap-1">
                          {pickedElRef.current?.parentElement && pickedElRef.current.parentElement !== document.documentElement && (
                            <Button
                              variant="ghost"
                              size="xs"
                              title="Eltern-Container auswählen"
                              onClick={() => {
                                const parent = pickedElRef.current?.parentElement;
                                if (parent) pickElement(parent);
                              }}
                            >
                              ↑ Eltern
                            </Button>
                          )}
                          <Button variant="ghost" size="xs" onClick={resetElementRule}>
                            <RotateCcw className="h-3 w-3" />
                            Reset
                          </Button>
                        </div>
                      </div>
                      {pickedActiveSuffix && pickedBaseSel && (
                        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--ds-text-primary)]">
                          <input
                            type="checkbox"
                            checked={onlyActive}
                            onChange={(e) => {
                              const nextOnly = e.target.checked;
                              setOnlyActive(nextOnly);
                              const rootSel = scopedSelector(styleScope, pickedElRef.current, pickedBaseSel, pickedOsClass);
                              const nextSel = nextOnly ? `${rootSel}${pickedActiveSuffix}` : rootSel;
                              setPicked({ ...picked, selector: nextSel });
                              const rk = makeRuleKey(nextSel, breakpoint, pseudoState);
                              setElProps(elementRules[rk] ? { ...elementRules[rk] } : {});
                            }}
                            className="accent-[var(--ds-accent)]"
                          />
                          <span>Nur aktiver Zustand ({pickedActiveSuffix}) — schützt inaktive Elemente</span>
                        </label>
                      )}
                      {pickedBaseSel && (
                        <label className="flex items-center gap-1.5 text-xs text-[var(--ds-text-primary)]">
                          <span className="shrink-0">Gilt für</span>
                          <select
                            aria-label="Gilt für"
                            value={styleScope}
                            onChange={(e) => {
                              const next = e.target.value as StyleScope;
                              setStyleScope(next);
                              const rootSel = scopedSelector(next, pickedElRef.current, pickedBaseSel, pickedOsClass);
                              const nextSel = onlyActive && pickedActiveSuffix ? `${rootSel}${pickedActiveSuffix}` : rootSel;
                              setPicked({ ...picked, selector: nextSel });
                              const rk = makeRuleKey(nextSel, breakpoint, pseudoState);
                              setElProps(elementRules[rk] ? { ...elementRules[rk] } : {});
                            }}
                            className="min-w-0 flex-1 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-1.5 py-1"
                          >
                            <option value="element">Nur dieses Element</option>
                            <option value="page">Alle dieser Art auf dieser Seite</option>
                            <option value="all">Alle dieser Art auf allen Seiten</option>
                          </select>
                        </label>
                      )}
                    </div>

                    {/* 1-Klick-Presets (ohne Zahlenmatrix) */}
                    <div className="space-y-1.5 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-2.5">
                      <div className="text-xs font-bold uppercase tracking-wider text-[var(--ds-text-muted)]">
                        Schnell-Stile (1 Klick)
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="w-14 text-xs text-[var(--ds-text-muted)]">Breite:</span>
                        <Button size="xs" variant="secondary" onClick={() => applyQuickPreset({ width: "100%", "max-width": "none", "flex-grow": "1" })}>Voll (100%)</Button>
                        <Button size="xs" variant="secondary" onClick={() => applyQuickPreset({ width: "auto", "max-width": "", "flex-grow": "" })}>Auto</Button>
                        <Button size="xs" variant="secondary" onClick={() => applyQuickPreset({ width: "fit-content", "max-width": "100%", "flex-grow": "0" })}>Kompakt</Button>
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="w-14 text-xs text-[var(--ds-text-muted)]">Abstand:</span>
                        <Button size="xs" variant="secondary" onClick={() => applyQuickPreset({ "padding-top": "6px", "padding-right": "10px", "padding-bottom": "6px", "padding-left": "10px" })}>Eng</Button>
                        <Button size="xs" variant="secondary" onClick={() => applyQuickPreset({ "padding-top": "12px", "padding-right": "16px", "padding-bottom": "12px", "padding-left": "16px" })}>Normal</Button>
                        <Button size="xs" variant="secondary" onClick={() => applyQuickPreset({ "padding-top": "20px", "padding-right": "24px", "padding-bottom": "20px", "padding-left": "24px" })}>Luftig</Button>
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="w-14 text-xs text-[var(--ds-text-muted)]">Optik:</span>
                        <Button size="xs" variant="secondary" onClick={() => applyQuickPreset({ "border-width": "0px", "box-shadow": "none", "border-radius": "6px" })}>Flach</Button>
                        <Button size="xs" variant="secondary" onClick={() => applyQuickPreset({ "border-width": "1px", "border-style": "solid", "border-color": "var(--ds-border)", "border-radius": "10px", "box-shadow": "0 1px 3px rgba(15,23,42,0.08)" })}>Karte</Button>
                        <Button size="xs" variant="secondary" onClick={() => applyQuickPreset({ "box-shadow": "0 10px 24px rgba(15,23,42,0.14)", "border-radius": "12px" })}>Schatten</Button>
                        <Button size="xs" variant="secondary" onClick={() => applyQuickPreset({ "box-shadow": "inset 0 2px 6px rgba(15,23,42,0.14)", "border-radius": "10px" })}>Mulde</Button>
                        <Button size="xs" variant="secondary" onClick={() => applyQuickPreset({ "border-width": "2px", "border-style": "solid", "border-color": "#ef233c", "border-radius": "10px" })}>Akzent-Rahmen</Button>
                        <Button
                          size="xs"
                          variant={isHidden ? "primary" : "secondary"}
                          onClick={() => setHidden(!isHidden)}
                        >
                          {isHidden ? "Einblenden" : "Ausblenden"}
                        </Button>
                      </div>
                    </div>

                    {/* 1. Typografie & Schrift */}
                    <div className="rounded-[var(--ds-radius-md)] border border-[var(--ds-border)]">
                      <button
                        type="button"
                        onClick={() => toggleAcc("typo")}
                        className="flex w-full cursor-pointer items-center justify-between px-3 py-2 text-left text-xs font-bold uppercase tracking-wider text-[var(--ds-text-primary)]"
                      >
                        <span>Typografie &amp; Schrift</span>
                        {openAcc.typo ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>
                      {openAcc.typo && (
                        <div className="space-y-2.5 border-t border-[var(--ds-border)] p-3">
                          {renderColorRow("Schriftfarbe (color)", "color", picked.color)}
                          {renderPxRow("Schriftgröße (font-size)", "font-size", pxNum(picked.fontSize), 8, 72)}
                          <div className="grid grid-cols-2 gap-2">
                            <FormField label="Schriftstärke">
                              <Select
                                value={elProps["font-weight"] ?? ""}
                                onChange={(e) => setElProp("font-weight", e.target.value)}
                                aria-label="Schriftstärke (font-weight)"
                              >
                                <option value="">— unverändert —</option>
                                {[300, 400, 500, 600, 700, 800, 900].map((w) => (
                                  <option key={w} value={String(w)}>{w}</option>
                                ))}
                              </Select>
                            </FormField>
                            <FormField label="Ausrichtung">
                              <Select
                                value={elProps["text-align"] ?? ""}
                                onChange={(e) => setElProp("text-align", e.target.value)}
                                aria-label="Text-Ausrichtung"
                              >
                                <option value="">— unverändert —</option>
                                <option value="left">Links</option>
                                <option value="center">Zentriert</option>
                                <option value="right">Rechts</option>
                              </Select>
                            </FormField>
                          </div>
                          <FormField label="Zeilenhöhe (line-height)">
                            <div className="flex items-center gap-2">
                              <input
                                type="range"
                                min={80}
                                max={300}
                                step={5}
                                value={Math.round((parseFloat(elProps["line-height"] ?? "") || 1.2) * 100)}
                                aria-label="Zeilenhöhe (Regler)"
                                onChange={(e) => setElProp("line-height", String(Number(e.target.value) / 100))}
                                className="min-w-0 flex-1 accent-[var(--ds-accent)]"
                              />
                              <Input
                                type="text"
                                value={elProps["line-height"] ?? ""}
                                placeholder="1.2"
                                aria-label="Zeilenhöhe (Zahl)"
                                onChange={(e) => {
                                  const v = e.target.value.trim();
                                  setElProp("line-height", v);
                                }}
                                className="w-20 text-right font-mono"
                              />
                            </div>
                          </FormField>
                          {renderPxRow("Buchstabenabstand (letter-spacing)", "letter-spacing", 0, -4, 16)}
                          <div className="grid grid-cols-2 gap-2">
                            <FormField label="Schreibweise (text-transform)">
                              <Select
                                value={elProps["text-transform"] ?? ""}
                                onChange={(e) => setElProp("text-transform", e.target.value)}
                                aria-label="text-transform"
                              >
                                <option value="">— unverändert —</option>
                                <option value="none">Normal (none)</option>
                                <option value="uppercase">GROSSBUCHSTABEN</option>
                                <option value="lowercase">kleinbuchstaben</option>
                                <option value="capitalize">Wortanfang Groß</option>
                              </Select>
                            </FormField>
                            <FormField label="Dekoration (text-decoration)">
                              <Select
                                value={elProps["text-decoration"] ?? ""}
                                onChange={(e) => setElProp("text-decoration", e.target.value)}
                                aria-label="text-decoration"
                              >
                                <option value="">— unverändert —</option>
                                <option value="none">Keine (none)</option>
                                <option value="underline">Unterstrichen</option>
                                <option value="line-through">Durchgestrichen</option>
                              </Select>
                            </FormField>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <FormField label="Umbruch (white-space)">
                              <Select
                                value={elProps["white-space"] ?? ""}
                                onChange={(e) => setElProp("white-space", e.target.value)}
                                aria-label="white-space"
                              >
                                <option value="">— unverändert —</option>
                                <option value="normal">normal</option>
                                <option value="nowrap">Einzeilig (nowrap)</option>
                                <option value="pre-wrap">pre-wrap</option>
                              </Select>
                            </FormField>
                            <FormField label="Text-Überlauf (text-overflow)">
                              <Select
                                value={elProps["text-overflow"] ?? ""}
                                onChange={(e) => setElProp("text-overflow", e.target.value)}
                                aria-label="text-overflow"
                              >
                                <option value="">— unverändert —</option>
                                <option value="clip">clip</option>
                                <option value="ellipsis">Punkte (ellipsis)</option>
                              </Select>
                            </FormField>
                          </div>
                          <FormField label="Text-Schatten (text-shadow)">
                            <div className="flex flex-wrap gap-1">
                              {[
                                { label: "Keiner", value: "none" },
                                { label: "Dezent", value: "0 1px 2px rgba(15,23,42,0.2)" },
                                { label: "Hart", value: "0 2px 4px rgba(15,23,42,0.45)" },
                                { label: "Glow", value: "0 0 8px rgba(239,35,60,0.55)" },
                              ].map((ts) => (
                                <Button
                                  key={ts.label}
                                  variant={elProps["text-shadow"] === ts.value ? "primary" : "secondary"}
                                  size="xs"
                                  onClick={() => setElProp("text-shadow", ts.value)}
                                >
                                  {ts.label}
                                </Button>
                              ))}
                            </div>
                          </FormField>
                        </div>
                      )}
                    </div>

                    {/* 2. Hintergrund & Deckkraft */}
                    <div className="rounded-[var(--ds-radius-md)] border border-[var(--ds-border)]">
                      <button
                        type="button"
                        onClick={() => toggleAcc("bg")}
                        className="flex w-full cursor-pointer items-center justify-between px-3 py-2 text-left text-xs font-bold uppercase tracking-wider text-[var(--ds-text-primary)]"
                      >
                        <span>Hintergrund &amp; Deckkraft</span>
                        {openAcc.bg ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>
                      {openAcc.bg && (
                        <div className="space-y-2.5 border-t border-[var(--ds-border)] p-3">
                          {renderColorRow("Hintergrund (background-color)", "background-color", picked.backgroundColor)}
                          <FormField label="Hintergrund-Transparenz (Alpha / ohne Text)">
                            <div className="flex items-center gap-2">
                              <input
                                type="range"
                                min={0}
                                max={100}
                                step={5}
                                value={(() => {
                                  const cur = elProps["background-color"] ?? "";
                                  if (cur === "transparent") return 0;
                                  const m = cur.match(/rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)/i);
                                  return m ? Math.round(Number(m[1]) * 100) : 100;
                                })()}
                                aria-label="Hintergrund-Transparenz (%)"
                                onChange={(e) => {
                                  const alpha = Number(e.target.value) / 100;
                                  if (alpha <= 0) {
                                    setElProp("background-color", "transparent");
                                    return;
                                  }
                                  const hex = toHexColor(elProps["background-color"] ?? picked.backgroundColor) ?? "#ffffff";
                                  const r = parseInt(hex.slice(1, 3), 16) || 255;
                                  const g = parseInt(hex.slice(3, 5), 16) || 255;
                                  const b = parseInt(hex.slice(5, 7), 16) || 255;
                                  setElProp("background-color", alpha >= 1 ? hex : `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})`);
                                }}
                                className="min-w-0 flex-1 accent-[var(--ds-accent)]"
                              />
                              <Button
                                size="xs"
                                variant={elProps["background-color"] === "transparent" ? "primary" : "secondary"}
                                onClick={() => setElProp("background-color", "transparent")}
                              >
                                Transparent
                              </Button>
                            </div>
                          </FormField>
                          <FormField label="Deckkraft gesamt (opacity)">
                            <div className="flex items-center gap-2">
                              <input
                                type="range"
                                min={0}
                                max={100}
                                step={5}
                                value={Math.round((parseFloat(elProps.opacity ?? "1") || 1) * 100)}
                                aria-label="Deckkraft (%)"
                                onChange={(e) => setElProp("opacity", String(Number(e.target.value) / 100))}
                                className="min-w-0 flex-1 accent-[var(--ds-accent)]"
                              />
                              <span className="w-12 text-right font-mono text-xs">
                                {Math.round((parseFloat(elProps.opacity ?? "1") || 1) * 100)}%
                              </span>
                            </div>
                          </FormField>
                          <div className="space-y-1.5 border-t border-[var(--ds-border)] pt-2">
                            <span className="block text-xs font-semibold text-[var(--ds-text-secondary)]">Linearer Verlauf (Gradient)</span>
                            <div className="flex flex-wrap items-center gap-2">
                              <input type="color" value={gradC1} onChange={(e) => setGradC1(e.target.value)} aria-label="Verlauf Farbe 1" className="h-7 w-9 cursor-pointer rounded border border-[var(--ds-border)]" />
                              <input type="color" value={gradC2} onChange={(e) => setGradC2(e.target.value)} aria-label="Verlauf Farbe 2" className="h-7 w-9 cursor-pointer rounded border border-[var(--ds-border)]" />
                              <Input
                                type="number"
                                min={0}
                                max={360}
                                value={gradDeg}
                                onChange={(e) => setGradDeg(Number(e.target.value) || 0)}
                                aria-label="Winkel (deg)"
                                className="w-16 text-right font-mono"
                              />
                              <span className="text-xs text-[var(--ds-text-muted)]">°</span>
                              <Button
                                variant="secondary"
                                size="xs"
                                onClick={() => setElProp("background-image", `linear-gradient(${gradDeg}deg, ${gradC1}, ${gradC2})`)}
                              >
                                Linear
                              </Button>
                              <Button
                                variant="secondary"
                                size="xs"
                                onClick={() => setElProp("background-image", `radial-gradient(circle, ${gradC1}, ${gradC2})`)}
                              >
                                Radial
                              </Button>
                              {elProps["background-image"] && (
                                <Button variant="ghost" size="xs" onClick={() => setElProp("background-image", "")}>
                                  Entfernen
                                </Button>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* 3. Rahmen & Ecken */}
                    <div className="rounded-[var(--ds-radius-md)] border border-[var(--ds-border)]">
                      <button
                        type="button"
                        onClick={() => toggleAcc("border")}
                        className="flex w-full cursor-pointer items-center justify-between px-3 py-2 text-left text-xs font-bold uppercase tracking-wider text-[var(--ds-text-primary)]"
                      >
                        <span>Rahmen &amp; Ecken (Border)</span>
                        {openAcc.border ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>
                      {openAcc.border && (
                        <div className="space-y-2.5 border-t border-[var(--ds-border)] p-3">
                          {renderPxRow("Rahmenstärke (border-width)", "border-width", pxNum(picked.borderWidth), 0, 12)}
                          <FormField label="Rahmenstil (border-style)">
                            <Select
                              value={elProps["border-style"] ?? ""}
                              onChange={(e) => setElProp("border-style", e.target.value)}
                              aria-label="Rahmenstil"
                            >
                              <option value="">— unverändert —</option>
                              <option value="solid">Durchgezogen (solid)</option>
                              <option value="dashed">Gestrichelt (dashed)</option>
                              <option value="dotted">Gepunktet (dotted)</option>
                              <option value="none">Kein Rahmen (none)</option>
                            </Select>
                          </FormField>
                          {renderColorRow("Rahmenfarbe (border-color)", "border-color", picked.borderColor)}
                          {renderPxRow("Eckenradius (border-radius)", "border-radius", pxNum(picked.borderRadius), 0, 64)}
                          <div className="grid grid-cols-2 gap-1.5 border-t border-[var(--ds-border)] pt-2">
                            {renderPxRow("Ecke oben-links", "border-top-left-radius", pxNum(picked.borderRadius), 0, 64)}
                            {renderPxRow("Ecke oben-rechts", "border-top-right-radius", pxNum(picked.borderRadius), 0, 64)}
                            {renderPxRow("Ecke unten-links", "border-bottom-left-radius", pxNum(picked.borderRadius), 0, 64)}
                            {renderPxRow("Ecke unten-rechts", "border-bottom-right-radius", pxNum(picked.borderRadius), 0, 64)}
                          </div>
                          <div className="grid grid-cols-2 gap-1.5 border-t border-[var(--ds-border)] pt-2">
                            {renderPxRow("Rahmen oben", "border-top-width", pxNum(picked.borderWidth), 0, 12)}
                            {renderPxRow("Rahmen rechts", "border-right-width", pxNum(picked.borderWidth), 0, 12)}
                            {renderPxRow("Rahmen unten", "border-bottom-width", pxNum(picked.borderWidth), 0, 12)}
                            {renderPxRow("Rahmen links", "border-left-width", pxNum(picked.borderWidth), 0, 12)}
                          </div>
                          <FormField label="Außenkontur / Fokus-Ring (outline)">
                            <div className="flex flex-wrap gap-1">
                              {[
                                { label: "Aus", value: "none" },
                                { label: "1px Akzent", value: "1px solid #ef233c" },
                                { label: "2px Akzent", value: "2px solid #ef233c" },
                                { label: "2px Dezent", value: "2px solid rgba(15,23,42,0.2)" },
                              ].map((ol) => (
                                <Button
                                  key={ol.label}
                                  variant={elProps.outline === ol.value ? "primary" : "secondary"}
                                  size="xs"
                                  onClick={() => setElProp("outline", ol.value)}
                                >
                                  {ol.label}
                                </Button>
                              ))}
                            </div>
                          </FormField>
                          {renderPxRow("Kontur-Abstand (outline-offset)", "outline-offset", 0, -4, 16)}
                        </div>
                      )}
                    </div>

                    {/* 4. Abstände (Innen & Außen) */}
                    <div className="rounded-[var(--ds-radius-md)] border border-[var(--ds-border)]">
                      <button
                        type="button"
                        onClick={() => toggleAcc("spacing")}
                        className="flex w-full cursor-pointer items-center justify-between px-3 py-2 text-left text-xs font-bold uppercase tracking-wider text-[var(--ds-text-primary)]"
                      >
                        <span>Abstände (Innen &amp; Außen)</span>
                        {openAcc.spacing ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>
                      {openAcc.spacing && (
                        <div className="space-y-2.5 border-t border-[var(--ds-border)] p-3">
                          {renderAllSidesRow("Innenabstand gesamt (padding)", "padding", pxNum(picked.paddingTop), 0, 64)}
                          {renderSides("padding", {
                            top: pxNum(picked.paddingTop),
                            right: pxNum(picked.paddingRight),
                            bottom: pxNum(picked.paddingBottom),
                            left: pxNum(picked.paddingLeft),
                          })}
                          {renderAllSidesRow("Außenabstand gesamt (margin)", "margin", pxNum(picked.marginTop), -32, 64)}
                          {renderSides("margin", {
                            top: pxNum(picked.marginTop),
                            right: pxNum(picked.marginRight),
                            bottom: pxNum(picked.marginBottom),
                            left: pxNum(picked.marginLeft),
                          })}
                          {renderPxRow("Lücke zwischen Elementen (gap)", "gap", pxNum(picked.gap), 0, 48)}
                        </div>
                      )}
                    </div>

                    {/* 5. Schatten & Effekte */}
                    <div className="rounded-[var(--ds-radius-md)] border border-[var(--ds-border)]">
                      <button
                        type="button"
                        onClick={() => toggleAcc("shadow")}
                        className="flex w-full cursor-pointer items-center justify-between px-3 py-2 text-left text-xs font-bold uppercase tracking-wider text-[var(--ds-text-primary)]"
                      >
                        <span>Schatten &amp; Effekte</span>
                        {openAcc.shadow ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>
                      {openAcc.shadow && (
                        <div className="space-y-2.5 border-t border-[var(--ds-border)] p-3">
                          <div className="flex flex-wrap gap-1">
                            {SHADOW_PRESETS.map((sp) => (
                              <Button
                                key={sp.label}
                                variant={elProps["box-shadow"] === sp.value ? "primary" : "secondary"}
                                size="xs"
                                onClick={() => setElProp("box-shadow", sp.value)}
                              >
                                {sp.label}
                              </Button>
                            ))}
                          </div>
                          <FormField label="Schatten (box-shadow)">
                            <Input
                              value={elProps["box-shadow"] ?? ""}
                              placeholder="none — z. B. 0 2px 8px rgba(0,0,0,.2)"
                              aria-label="Schatten (box-shadow)"
                              onChange={(e) => setElProp("box-shadow", e.target.value)}
                              className="font-mono"
                            />
                          </FormField>
                          <FormField label="Milchglas-Blur (backdrop-filter)">
                            <div className="flex items-center gap-2">
                              <input
                                type="range"
                                min={0}
                                max={24}
                                step={1}
                                value={(() => {
                                  const m = (elProps["backdrop-filter"] ?? "").match(/blur\((\d+)/);
                                  return m ? Number(m[1]) : 0;
                                })()}
                                aria-label="Milchglas-Blur (px)"
                                onChange={(e) => {
                                  const v = Number(e.target.value);
                                  setElProp("backdrop-filter", v <= 0 ? "" : `blur(${v}px)`);
                                }}
                                className="min-w-0 flex-1 accent-[var(--ds-accent)]"
                              />
                              <span className="w-12 text-right font-mono text-xs">
                                {(() => {
                                  const m = (elProps["backdrop-filter"] ?? "").match(/blur\((\d+)/);
                                  return m ? `${m[1]}px` : "0px";
                                })()}
                              </span>
                            </div>
                          </FormField>
                          <FormField label="Übergang (transition)">
                            <div className="flex flex-wrap gap-1">
                              {TRANSITION_PRESETS.map((tp) => (
                                <Button
                                  key={tp.label}
                                  variant={elProps.transition === tp.value ? "primary" : "secondary"}
                                  size="xs"
                                  onClick={() => setElProp("transition", tp.value)}
                                >
                                  {tp.label}
                                </Button>
                              ))}
                            </div>
                          </FormField>
                          <div className="space-y-2 border-t border-[var(--ds-border)] pt-2">
                            <span className="block text-xs font-semibold text-[var(--ds-text-secondary)]">Transform (Skalieren / Drehen / Versatz)</span>
                            <div className="grid grid-cols-3 gap-1.5">
                              <FormField label="Scale">
                                <Input
                                  type="number"
                                  step={0.05}
                                  min={0.5}
                                  max={2}
                                  value={tfScale}
                                  onChange={(e) => {
                                    const s = Number(e.target.value) || 1;
                                    setTfScale(s);
                                    setElProp("transform", `translateY(${tfY}px) scale(${s}) rotate(${tfRotate}deg)`);
                                  }}
                                  className="font-mono"
                                />
                              </FormField>
                              <FormField label="Rotate (°)">
                                <Input
                                  type="number"
                                  step={1}
                                  min={-180}
                                  max={180}
                                  value={tfRotate}
                                  onChange={(e) => {
                                    const r = Number(e.target.value) || 0;
                                    setTfRotate(r);
                                    setElProp("transform", `translateY(${tfY}px) scale(${tfScale}) rotate(${r}deg)`);
                                  }}
                                  className="font-mono"
                                />
                              </FormField>
                              <FormField label="Hover-Y (px)">
                                <Input
                                  type="number"
                                  step={1}
                                  min={-40}
                                  max={40}
                                  value={tfY}
                                  onChange={(e) => {
                                    const y = Number(e.target.value) || 0;
                                    setTfY(y);
                                    setElProp("transform", `translateY(${y}px) scale(${tfScale}) rotate(${tfRotate}deg)`);
                                  }}
                                  className="font-mono"
                                />
                              </FormField>
                            </div>
                            {elProps.transform && (
                              <Button
                                variant="ghost"
                                size="xs"
                                onClick={() => {
                                  setTfScale(1);
                                  setTfRotate(0);
                                  setTfY(0);
                                  setElProp("transform", "");
                                }}
                              >
                                Transform zurücksetzen
                              </Button>
                            )}
                          </div>
                          <div className="space-y-2 border-t border-[var(--ds-border)] pt-2">
                            <FormField label="Element-Filter (filter)">
                              <div className="flex flex-wrap gap-1">
                                {[
                                  { label: "Normal", value: "none" },
                                  { label: "Graustufen", value: "grayscale(100%)" },
                                  { label: "Heller", value: "brightness(1.12)" },
                                  { label: "Kontrast+", value: "contrast(1.2)" },
                                  { label: "Satt", value: "saturate(1.5)" },
                                  { label: "Weich", value: "blur(2px)" },
                                ].map((fl) => (
                                  <Button
                                    key={fl.label}
                                    variant={elProps.filter === fl.value ? "primary" : "secondary"}
                                    size="xs"
                                    onClick={() => setElProp("filter", fl.value)}
                                  >
                                    {fl.label}
                                  </Button>
                                ))}
                              </div>
                            </FormField>
                            <div className="grid grid-cols-2 gap-2">
                              <FormField label="Mischmodus (mix-blend-mode)">
                                <Select
                                  value={elProps["mix-blend-mode"] ?? ""}
                                  onChange={(e) => setElProp("mix-blend-mode", e.target.value)}
                                  aria-label="mix-blend-mode"
                                >
                                  <option value="">— unverändert —</option>
                                  <option value="normal">normal</option>
                                  <option value="multiply">multiply</option>
                                  <option value="screen">screen</option>
                                  <option value="overlay">overlay</option>
                                </Select>
                              </FormField>
                              <FormField label="Schnittmaske (clip-path)">
                                <Select
                                  value={elProps["clip-path"] ?? ""}
                                  onChange={(e) => setElProp("clip-path", e.target.value)}
                                  aria-label="clip-path"
                                >
                                  <option value="">— unverändert —</option>
                                  <option value="none">Keine (none)</option>
                                  <option value="circle(50%)">Kreis (circle)</option>
                                  <option value="inset(0 round 16px)">Abgerundet</option>
                                  <option value="polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)">Raute</option>
                                </Select>
                              </FormField>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <FormField label="Mauszeiger (cursor)">
                                <Select
                                  value={elProps.cursor ?? ""}
                                  onChange={(e) => setElProp("cursor", e.target.value)}
                                  aria-label="cursor"
                                >
                                  <option value="">— unverändert —</option>
                                  <option value="auto">auto</option>
                                  <option value="pointer">Hand (pointer)</option>
                                  <option value="default">Pfeil (default)</option>
                                  <option value="grab">Greifen (grab)</option>
                                  <option value="not-allowed">Gesperrt (not-allowed)</option>
                                  <option value="text">Text</option>
                                </Select>
                              </FormField>
                              <FormField label="Textauswahl (user-select)">
                                <Select
                                  value={elProps["user-select"] ?? ""}
                                  onChange={(e) => setElProp("user-select", e.target.value)}
                                  aria-label="user-select"
                                >
                                  <option value="">— unverändert —</option>
                                  <option value="auto">auto</option>
                                  <option value="none">Gesperrt (none)</option>
                                  <option value="text">Text (text)</option>
                                  <option value="all">Alles (all)</option>
                                </Select>
                              </FormField>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <FormField label="Klicks (pointer-events)">
                                <Select
                                  value={elProps["pointer-events"] ?? ""}
                                  onChange={(e) => setElProp("pointer-events", e.target.value)}
                                  aria-label="pointer-events"
                                >
                                  <option value="">— unverändert —</option>
                                  <option value="auto">Aktiv (auto)</option>
                                  <option value="none">Durchlässig (none)</option>
                                </Select>
                              </FormField>
                              <FormField label="Endlos-Animation">
                                <Select
                                  value={elProps.animation ?? ""}
                                  onChange={(e) => setElProp("animation", e.target.value)}
                                  aria-label="animation"
                                >
                                  <option value="">— keine —</option>
                                  <option value="none">Aus (none)</option>
                                  <option value="archon-pulse 2s infinite">Pulsieren</option>
                                  <option value="archon-float 3s ease-in-out infinite">Schweben</option>
                                </Select>
                              </FormField>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* 6. Flexbox & Grid (Anordnung) */}
                    <div className="rounded-[var(--ds-radius-md)] border border-[var(--ds-border)]">
                      <button
                        type="button"
                        onClick={() => toggleAcc("flex")}
                        className="flex w-full cursor-pointer items-center justify-between px-3 py-2 text-left text-xs font-bold uppercase tracking-wider text-[var(--ds-text-primary)]"
                      >
                        <span>Flexbox &amp; Grid (Anordnung)</span>
                        {openAcc.flex ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>
                      {openAcc.flex && (
                        <div className="space-y-2.5 border-t border-[var(--ds-border)] p-3">
                          <div className="grid grid-cols-2 gap-2">
                            <FormField label="Display">
                              <Select
                                value={isHidden ? "none" : (elProps.display ?? "")}
                                onChange={(e) => {
                                  if (e.target.value === "none") return setHidden(true);
                                  if (isHidden) setHidden(false);
                                  setElProp("display", e.target.value);
                                }}
                                aria-label="Display"
                              >
                                <option value="">— unverändert —</option>
                                <option value="block">block</option>
                                <option value="flex">flex</option>
                                <option value="inline-flex">inline-flex</option>
                                <option value="grid">grid</option>
                                <option value="none">none (ausblenden)</option>
                              </Select>
                            </FormField>
                            <FormField label="Richtung (flex-direction)">
                              <Select
                                value={elProps["flex-direction"] ?? ""}
                                onChange={(e) => setElProp("flex-direction", e.target.value)}
                                aria-label="flex-direction"
                              >
                                <option value="">— unverändert —</option>
                                <option value="row">Nebeneinander (row)</option>
                                <option value="column">Untereinander (column)</option>
                                <option value="row-reverse">row-reverse</option>
                                <option value="column-reverse">column-reverse</option>
                              </Select>
                            </FormField>
                            <FormField label="Hauptachse (justify-content)">
                              <Select
                                value={elProps["justify-content"] ?? ""}
                                onChange={(e) => setElProp("justify-content", e.target.value)}
                                aria-label="justify-content"
                              >
                                <option value="">— unverändert —</option>
                                <option value="flex-start">Start</option>
                                <option value="center">Zentriert</option>
                                <option value="flex-end">Ende</option>
                                <option value="space-between">Verteilt (space-between)</option>
                                <option value="space-around">space-around</option>
                              </Select>
                            </FormField>
                            <FormField label="Querachse (align-items)">
                              <Select
                                value={elProps["align-items"] ?? ""}
                                onChange={(e) => setElProp("align-items", e.target.value)}
                                aria-label="align-items"
                              >
                                <option value="">— unverändert —</option>
                                <option value="stretch">Strecken (stretch)</option>
                                <option value="flex-start">Oben (flex-start)</option>
                                <option value="center">Mittig (center)</option>
                                <option value="flex-end">Unten (flex-end)</option>
                                <option value="baseline">Grundlinie (baseline)</option>
                              </Select>
                            </FormField>
                          </div>
                          <FormField label="Umbruch (flex-wrap)">
                            <Select
                              value={elProps["flex-wrap"] ?? ""}
                              onChange={(e) => setElProp("flex-wrap", e.target.value)}
                              aria-label="flex-wrap"
                            >
                              <option value="">— unverändert —</option>
                              <option value="nowrap">Kein Umbruch (nowrap)</option>
                              <option value="wrap">Umbrechen (wrap)</option>
                            </Select>
                          </FormField>
                          <FormField label="Grid-Spalten (grid-template-columns)">
                            <div className="space-y-1.5">
                              <div className="flex flex-wrap gap-1">
                                {[
                                  { label: "1 Spalte", value: "1fr" },
                                  { label: "2 Spalten", value: "repeat(2, minmax(0, 1fr))" },
                                  { label: "3 Spalten", value: "repeat(3, minmax(0, 1fr))" },
                                ].map((gp) => (
                                  <Button
                                    key={gp.label}
                                    variant={elProps["grid-template-columns"] === gp.value ? "primary" : "secondary"}
                                    size="xs"
                                    onClick={() => setElProp("grid-template-columns", gp.value)}
                                  >
                                    {gp.label}
                                  </Button>
                                ))}
                              </div>
                              <Input
                                value={elProps["grid-template-columns"] ?? ""}
                                placeholder="z. B. repeat(2, minmax(0, 1fr))"
                                aria-label="grid-template-columns"
                                onChange={(e) => setElProp("grid-template-columns", e.target.value)}
                                className="font-mono"
                              />
                            </div>
                          </FormField>
                          <FormField label="Scroll-Einrasten (scroll-snap-type)">
                            <Select
                              value={elProps["scroll-snap-type"] ?? ""}
                              onChange={(e) => setElProp("scroll-snap-type", e.target.value)}
                              aria-label="scroll-snap-type"
                            >
                              <option value="">— unverändert —</option>
                              <option value="none">Aus (none)</option>
                              <option value="y mandatory">Vertikal (y mandatory)</option>
                              <option value="x mandatory">Horizontal (x mandatory)</option>
                            </Select>
                          </FormField>
                        </div>
                      )}
                    </div>

                    {/* 7. Position & Überlauf */}
                    <div className="rounded-[var(--ds-radius-md)] border border-[var(--ds-border)]">
                      <button
                        type="button"
                        onClick={() => toggleAcc("pos")}
                        className="flex w-full cursor-pointer items-center justify-between px-3 py-2 text-left text-xs font-bold uppercase tracking-wider text-[var(--ds-text-primary)]"
                      >
                        <span>Position &amp; Überlauf</span>
                        {openAcc.pos ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>
                      {openAcc.pos && (
                        <div className="space-y-2.5 border-t border-[var(--ds-border)] p-3">
                          <div className="grid grid-cols-2 gap-2">
                            <FormField label="Position">
                              <Select
                                value={elProps.position ?? ""}
                                onChange={(e) => setElProp("position", e.target.value)}
                                aria-label="position"
                              >
                                <option value="">— unverändert —</option>
                                <option value="static">static</option>
                                <option value="relative">relative</option>
                                <option value="sticky">sticky</option>
                                <option value="absolute">absolute</option>
                                <option value="fixed">fixed</option>
                              </Select>
                            </FormField>
                            <FormField label="Überlauf (overflow)">
                              <Select
                                value={elProps.overflow ?? ""}
                                onChange={(e) => setElProp("overflow", e.target.value)}
                                aria-label="overflow"
                              >
                                <option value="">— unverändert —</option>
                                <option value="visible">visible</option>
                                <option value="hidden">hidden</option>
                                <option value="auto">auto (Scroll)</option>
                                <option value="scroll">scroll</option>
                              </Select>
                            </FormField>
                          </div>
                          <FormField label="Ebene (z-index)">
                            <Input
                              type="number"
                              value={elProps["z-index"] ?? ""}
                              placeholder="auto — z. B. 10"
                              aria-label="z-index"
                              onChange={(e) => setElProp("z-index", e.target.value.trim())}
                              className="font-mono"
                            />
                          </FormField>
                          <div className="grid grid-cols-2 gap-1.5 border-t border-[var(--ds-border)] pt-2">
                            {renderPxRow("Oben (top)", "top", 0, -200, 400)}
                            {renderPxRow("Rechts (right)", "right", 0, -200, 400)}
                            {renderPxRow("Unten (bottom)", "bottom", 0, -200, 400)}
                            {renderPxRow("Links (left)", "left", 0, -200, 400)}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* 6. Größe & Layout */}
                    <div className="rounded-[var(--ds-radius-md)] border border-[var(--ds-border)]">
                      <button
                        type="button"
                        onClick={() => toggleAcc("size")}
                        className="flex w-full cursor-pointer items-center justify-between px-3 py-2 text-left text-xs font-bold uppercase tracking-wider text-[var(--ds-text-primary)]"
                      >
                        <span>Größe &amp; Layout</span>
                        {openAcc.size ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>
                      {openAcc.size && (
                        <div className="space-y-2.5 border-t border-[var(--ds-border)] p-3">
                          <div className="flex flex-wrap gap-1.5">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                if (!picked || !activeRuleKey) return;
                                const next: ElementRule = {
                                  ...elProps,
                                  width: "100%",
                                  "max-width": "none",
                                  "flex-grow": "1",
                                };
                                setElProps(next);
                                commitRules((rules) => ({ ...rules, [activeRuleKey]: next }));
                              }}
                            >
                              Breite voll ausfüllen (100% + max: none)
                            </Button>
                          </div>
                          {renderPxRow("Breite (width)", "width", pxNum(picked.width), 0, 1200)}
                          {renderPxRow("Mindestbreite (min-width)", "min-width", 0, 0, 1200)}
                          {renderPxRow(
                            "Max. Breite (max-width)",
                            "max-width",
                            picked.maxWidth.trim() === "none" ? 0 : pxNum(picked.maxWidth),
                            0,
                            1600,
                          )}
                          {renderPxRow("Höhe (height)", "height", pxNum(picked.height), 0, 900)}
                          {renderPxRow("Mindesthöhe (min-height)", "min-height", pxNum(picked.minHeight), 0, 900)}
                          <div className="grid grid-cols-2 gap-2">
                            <FormField label="Seitenverhältnis (aspect-ratio)">
                              <Select
                                value={elProps["aspect-ratio"] ?? ""}
                                onChange={(e) => setElProp("aspect-ratio", e.target.value)}
                                aria-label="aspect-ratio"
                              >
                                <option value="">— unverändert —</option>
                                <option value="auto">auto</option>
                                <option value="1 / 1">1 : 1 (Quadrat)</option>
                                <option value="16 / 9">16 : 9 (Breitbild)</option>
                                <option value="4 / 3">4 : 3</option>
                              </Select>
                            </FormField>
                            <FormField label="Box-Modell (box-sizing)">
                              <Select
                                value={elProps["box-sizing"] ?? ""}
                                onChange={(e) => setElProp("box-sizing", e.target.value)}
                                aria-label="box-sizing"
                              >
                                <option value="">— unverändert —</option>
                                <option value="border-box">border-box</option>
                                <option value="content-box">content-box</option>
                              </Select>
                            </FormField>
                          </div>
                          <label className="flex cursor-pointer items-center gap-2 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2">
                            <input
                              type="checkbox"
                              checked={elProps["flex-grow"] === "1"}
                              onChange={(e) => setElProp("flex-grow", e.target.checked ? "1" : "")}
                              className="accent-[var(--ds-accent)]"
                              aria-label="Flex-Raum ausfüllen"
                            />
                            <span className="text-xs font-semibold text-[var(--ds-text-primary)]">Flex-Raum ausfüllen</span>
                            <span className="font-mono text-xs text-[var(--ds-text-muted)]">flex-grow: 1</span>
                          </label>
                          <label className="flex cursor-pointer items-center gap-2 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2">
                            <input
                              type="checkbox"
                              checked={isHidden}
                              onChange={(e) => setHidden(e.target.checked)}
                              className="accent-[var(--ds-accent)]"
                              aria-label="Element ausblenden"
                            />
                            <span className="text-xs font-semibold text-[var(--ds-text-primary)]">Element ausblenden</span>
                            <span className="font-mono text-xs text-[var(--ds-text-muted)]">display: none</span>
                          </label>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 rounded-[var(--ds-radius-md)] border border-dashed border-[var(--ds-border)] p-4 text-center">
                    <p className="text-xs leading-snug text-[var(--ds-text-muted)]">
                      Klicke auf „Element wählen“ und dann auf ein beliebiges Element auf der Seite (oder nutze oben eine Schnellwahl).
                    </p>
                  </div>
                )
              )}
            </div>

            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[var(--ds-border)] pt-2">
              <span
                role="status"
                className={`min-w-0 basis-full truncate font-mono text-xs ${statusIsError ? "text-[var(--ds-danger)]" : "text-[var(--ds-text-muted)]"}`}
              >
                {status ?? "ziehen zum Verschieben · Ecke zum Größenändern"}
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => void bakeIntoMainDesign()}
                  title="Alle Live-Regeln dauerhaft einbrennen, nur in dieser Installation"
                  className="shrink-0"
                >
                  Einbrennen
                </Button>
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => void bakeIntoMainDesign(true)}
                  title="Alle Regeln ins Grunddesign von Archon übernehmen (config/grunddesign.css, kommt über GitHub überall an)"
                  className="shrink-0"
                >
                  Ins Grunddesign
                </Button>
                <Button variant="primary" size="xs" onClick={() => void saveAllNow()} className="shrink-0">
                  <Save className="h-3.5 w-3.5" />
                  Speichern
                </Button>
              </div>
            </div>
          </div>
        )}

        {!collapsed && (
          <div
            onPointerDown={startResize}
            aria-hidden
            className="absolute right-0 bottom-0 h-4 w-4 cursor-nwse-resize touch-none opacity-60 hover:opacity-100"
            style={{ clipPath: "polygon(100% 0, 100% 100%, 0 100%)", background: "var(--ds-text-muted)" }}
          />
        )}
      </div>

      <div
        ref={highlightRef}
        aria-hidden
        className="pointer-events-none fixed z-[119] rounded-[2px] border-2 border-[var(--ds-accent)] bg-[rgba(239,35,60,0.08)] opacity-0 transition-[opacity] duration-75"
      />

      {picked && (
        <div
          ref={frameRef}
          className="pointer-events-none fixed z-[119] hidden rounded-[2px] border-2 border-dashed border-[var(--ds-accent)]"
        >
          <span
            ref={frameLabelRef}
            aria-hidden
            className="absolute -bottom-6 left-0 rounded bg-[var(--ds-accent)] px-1.5 py-0.5 font-mono text-xs font-bold whitespace-nowrap text-white shadow"
          />
          <button
            type="button"
            aria-label="Versatz ziehen (margin)"
            title="Versatz: margin ziehen"
            onPointerDown={(e) => startGizmoDrag(e, "offset")}
            className="pointer-events-auto absolute -top-[7px] -left-[7px] h-3.5 w-3.5 cursor-move rounded-full border-2 border-[var(--ds-accent)] bg-white shadow"
          />
          <button
            type="button"
            aria-label="Breite ziehen (width)"
            title="Breite (width) ziehen"
            onPointerDown={(e) => startGizmoDrag(e, "width")}
            className="pointer-events-auto absolute top-1/2 -right-[7px] h-3.5 w-2.5 -translate-y-1/2 cursor-ew-resize rounded-[2px] border border-[var(--ds-accent)] bg-white shadow"
          />
          <button
            type="button"
            aria-label="Höhe ziehen (height)"
            title="Höhe (height) ziehen"
            onPointerDown={(e) => startGizmoDrag(e, "height")}
            className="pointer-events-auto absolute -bottom-[7px] left-1/2 h-2.5 w-3.5 -translate-x-1/2 cursor-ns-resize rounded-[2px] border border-[var(--ds-accent)] bg-white shadow"
          />
          <button
            type="button"
            aria-label="Radius ziehen (border-radius)"
            title="Radius (border-radius) ziehen"
            onPointerDown={(e) => startGizmoDrag(e, "radius")}
            className="pointer-events-auto absolute -right-[7px] -bottom-[7px] h-3.5 w-3.5 cursor-nwse-resize rounded-full border-2 border-[var(--ds-accent)] bg-white shadow"
          />
        </div>
      )}
    </>,
    document.body,
  );
}
