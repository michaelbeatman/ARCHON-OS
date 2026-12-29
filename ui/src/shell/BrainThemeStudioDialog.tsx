/**
 * BrainThemeStudioDialog — natives Visual Studio (P5d): Galaxy-Parameter
 * und Quartz-Theme.
 *
 * Galaxy:The Einstellungen liegen als CSS-Variablen auf :root und werden
 * flach in localStorage (`archon_galaxy_settings`, gleiches Format wie der
 * bisherige Bus-Port `updateGalaxyVar`) persistiert — Presets und Defaults
 * sind die Originalwerte aus dem Classic (static/index.html).
 * Quartz: Load/Save über GET/POST /api/v1/brain/quartz-config; der rohe
 * Config-Baum wird erhalten und nur die bekannten Pfade überschrieben
 * (Seitentitel/-suffix, Typografie, beide Farbmodi) — wie Classic-Saver.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Code2, Feather, Globe, Layers, Palette, Save, SlidersHorizontal, Sparkles, Type, Zap } from "lucide-react";
import { Button, Input, Modal } from "@/components/ui";

const GALAXY_STORAGE_KEY = "archon_galaxy_settings";

type CategoryKey = "vault_note" | "agent" | "skill" | "personalakte" | "core";
type UiCategoryKey = Exclude<CategoryKey, "core">;

interface CategorySetting {
  visible: boolean;
  size: number;
  color: string;
}

interface GalaxySettings {
  preset: string;
  bgColor: string;
  textColor: string;
  tooltipBg: string;
  particles: number;
  speed: number;
  partWidth: number;
  linkWidth: number;
  rotateSpeed: number;
  categories: Record<CategoryKey, CategorySetting>;
}

const CATEGORY_META: Record<UiCategoryKey, { label: string; min: number; max: number; accent: string; text: string; border: string }> = {
  vault_note: { label: "📄 Wiki / Vault Docs Sphären", min: 0.5, max: 15, accent: "accent-sky-400", text: "text-[var(--ds-text-secondary)]", border: "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]" },
  agent: { label: "🤖 Agenten-Sphären", min: 1, max: 20, accent: "accent-emerald-400", text: "text-[var(--ds-success)]", border: "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]" },
  skill: { label: "⚡ Skill-Sphären", min: 0.5, max: 15, accent: "accent-[var(--ds-accent)]", text: "text-[var(--ds-accent)]", border: "border-[color-mix(in_srgb,var(--ds-accent)_35%,transparent)] bg-[var(--ds-accent)]/5" },
  personalakte: { label: "📋 Personalakten-Sphären", min: 0.5, max: 15, accent: "accent-amber-400", text: "text-[var(--ds-warning)]", border: "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]" },
};
const UI_CATEGORIES = Object.keys(CATEGORY_META) as UiCategoryKey[];

const DEFAULT_GALAXY: GalaxySettings = {
  preset: "deep_space",
  bgColor: "#030712",
  textColor: "#ffffff",
  tooltipBg: "#0f172a",
  particles: 2,
  speed: 0.006,
  partWidth: 1.8,
  linkWidth: 1.0,
  rotateSpeed: 0.6,
  categories: {
    vault_note: { visible: true, size: 3.5, color: "#06b6d4" },
    agent: { visible: true, size: 6.0, color: "#22c55e" },
    skill: { visible: true, size: 4.0, color: "#a855f7" },
    personalakte: { visible: true, size: 5.0, color: "#eab308" },
    core: { visible: true, size: 10.0, color: "#38bdf8" },
  },
};

interface GalaxyPreset extends Omit<GalaxySettings, "categories"> {
  colors: Record<CategoryKey, string>;
  sizes: Record<CategoryKey, number>;
}

const GALAXY_PRESETS: Record<string, GalaxyPreset> = {
  deep_space: {
    preset: "deep_space", bgColor: "#030712", textColor: "#ffffff", tooltipBg: "#0f172a",
    speed: 0.006, particles: 2, partWidth: 1.8, linkWidth: 1.0, rotateSpeed: 0.6,
    colors: { core: "#38bdf8", agent: "#22c55e", skill: "#a855f7", personalakte: "#eab308", vault_note: "#06b6d4" },
    sizes: { core: 10.0, agent: 6.0, skill: 4.0, personalakte: 5.0, vault_note: 3.5 },
  },
  cyberpunk: {
    preset: "cyberpunk", bgColor: "#090414", textColor: "#facc15", tooltipBg: "#1a0b2e",
    speed: 0.012, particles: 3, partWidth: 2.2, linkWidth: 1.2, rotateSpeed: 0.6,
    colors: { core: "#f43f5e", agent: "#06b6d4", skill: "#facc15", personalakte: "#e11d48", vault_note: "#ec4899" },
    sizes: { core: 10.0, agent: 7.0, skill: 4.5, personalakte: 5.5, vault_note: 3.0 },
  },
  matrix: {
    preset: "matrix", bgColor: "#000000", textColor: "#a7f3d0", tooltipBg: "#022c22",
    speed: 0.008, particles: 3, partWidth: 1.5, linkWidth: 1.0, rotateSpeed: 0.6,
    colors: { core: "#34d399", agent: "#10b981", skill: "#059669", personalakte: "#6ee7b7", vault_note: "#047857" },
    sizes: { core: 10.0, agent: 6.0, skill: 4.0, personalakte: 5.0, vault_note: 3.0 },
  },
  solar: {
    preset: "solar", bgColor: "#180b02", textColor: "#fef08a", tooltipBg: "#451a03",
    speed: 0.007, particles: 2, partWidth: 2.0, linkWidth: 1.2, rotateSpeed: 0.6,
    colors: { core: "#f59e0b", agent: "#ea580c", skill: "#fbbf24", personalakte: "#d97706", vault_note: "#f97316" },
    sizes: { core: 10.0, agent: 6.5, skill: 4.2, personalakte: 5.2, vault_note: 3.5 },
  },
  obsidian: {
    preset: "obsidian", bgColor: "#0f172a", textColor: "#f8fafc", tooltipBg: "#1e293b",
    speed: 0.004, particles: 1, partWidth: 1.2, linkWidth: 0.8, rotateSpeed: 0.6,
    colors: { core: "#cbd5e1", agent: "#94a3b8", skill: "#64748b", personalakte: "#e2e8f0", vault_note: "#94a3b8" },
    sizes: { core: 9.0, agent: 5.0, skill: 3.5, personalakte: 4.5, vault_note: 2.5 },
  },
  crimson: {
    preset: "crimson", bgColor: "#020202", textColor: "#ffffff", tooltipBg: "#1c0408",
    speed: 0.009, particles: 2, partWidth: 2.0, linkWidth: 1.2, rotateSpeed: 0.6,
    colors: { core: "#ef233c", agent: "#e11d48", skill: "#f43f5e", personalakte: "#fb7185", vault_note: "#ffffff" },
    sizes: { core: 10.0, agent: 6.0, skill: 4.0, personalakte: 5.0, vault_note: 3.0 },
  },
};

const GALAXY_PRESET_LABELS: Record<string, { name: string; desc: string; hover: string }> = {
  deep_space: { name: "🌌 Deep Space", desc: "Dunkler Kosmos & Leuchtfarben", hover: "hover:border-[var(--ds-border)]" },
  cyberpunk: { name: "🟣 Cyberpunk", desc: "Magenta, Electric Cyan & Gelb", hover: "hover:border-[var(--ds-border)]" },
  matrix: { name: "🟢 Matrix", desc: "Phosphor-Matrixgrün", hover: "hover:border-[var(--ds-border)]" },
  solar: { name: "☀️ Solar Gold", desc: "Gold & Sonnenflammen", hover: "hover:border-[var(--ds-border)]" },
  obsidian: { name: "🌑 Obsidian", desc: "Dezentes Graphit & Pastell", hover: "hover:border-slate-400" },
  crimson: { name: "🔴 Archon Crimson", desc: "Archon Rot & Polarweiß", hover: "hover:border-[var(--ds-border)]" },
};

function readStoredGalaxy(): Record<string, string> {
  try {
    const raw = localStorage.getItem(GALAXY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) if (typeof v === "string") out[k] = v;
    return out;
  } catch {
    return {};
  }
}

function galaxyFromStorage(): GalaxySettings {
  const flat = readStoredGalaxy();
  const num = (key: string, fallback: number): number => {
    const v = Number(flat[key]);
    return Number.isFinite(v) && flat[key] !== undefined ? v : fallback;
  };
  const str = (keys: string[], fallback: string): string => {
    for (const k of keys) if (flat[k]) return flat[k];
    return fallback;
  };
  const categories = {} as Record<CategoryKey, CategorySetting>;
  (Object.keys(DEFAULT_GALAXY.categories) as CategoryKey[]).forEach((cat) => {
    const d = DEFAULT_GALAXY.categories[cat];
    categories[cat] = {
      visible: flat[`galaxy-cat-${cat}-visible`] !== "0",
      size: num(`galaxy-cat-${cat}-size`, d.size),
      color: str([`galaxy-cat-${cat}-color`], d.color),
    };
  });
  return {
    preset: DEFAULT_GALAXY.preset,
    bgColor: str(["galaxy-bg", "bgColor"], DEFAULT_GALAXY.bgColor),
    textColor: str(["galaxy-text-color"], DEFAULT_GALAXY.textColor),
    tooltipBg: str(["galaxy-tooltip-bg"], DEFAULT_GALAXY.tooltipBg),
    particles: num("particles", DEFAULT_GALAXY.particles),
    speed: num("speed", DEFAULT_GALAXY.speed),
    partWidth: num("partWidth", DEFAULT_GALAXY.partWidth),
    linkWidth: num("linkWidth", DEFAULT_GALAXY.linkWidth),
    rotateSpeed: num("rotateSpeed", DEFAULT_GALAXY.rotateSpeed),
    categories,
  };
}

function galaxyToFlat(s: GalaxySettings): Record<string, string> {
  const flat: Record<string, string> = {
    "galaxy-bg": s.bgColor,
    bgColor: s.bgColor,
    "galaxy-text-color": s.textColor,
    "galaxy-tooltip-bg": s.tooltipBg,
    particles: String(s.particles),
    speed: String(s.speed),
    partWidth: String(s.partWidth),
    linkWidth: String(s.linkWidth),
    rotateSpeed: String(s.rotateSpeed),
    preset: s.preset,
  };
  (Object.keys(s.categories) as CategoryKey[]).forEach((cat) => {
    flat[`galaxy-cat-${cat}-visible`] = s.categories[cat].visible ? "1" : "0";
    flat[`galaxy-cat-${cat}-color`] = s.categories[cat].color;
    flat[`galaxy-cat-${cat}-size`] = String(s.categories[cat].size);
  });
  return flat;
}

function applyGalaxyVars(s: GalaxySettings): void {
  const root = document.documentElement;
  for (const [k, v] of Object.entries(galaxyToFlat(s))) root.style.setProperty(`--${k}`, v);
  try {
    const merged = { ...readStoredGalaxy(), ...galaxyToFlat(s) };
    localStorage.setItem(GALAXY_STORAGE_KEY, JSON.stringify(merged));
  } catch {
    /* optional */
  }
  window.dispatchEvent(new CustomEvent("archon:galaxy-settings-changed", { detail: { settings: s } }));
}

/** <input type=color> braucht #rrggbb — 8-stellige Hexwerte werden gekürzt. */
function colorValue(v: string): string {
  return /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(v) ? v.slice(0, 7) : "#ffffff";
}

function asRecord(v: unknown): Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function asString(v: unknown, fallback: string): string {
  return typeof v === "string" && v ? v : fallback;
}

/* ---------------- Quartz ---------------- */

interface QuartzColors {
  bg: string;
  text: string;
  dark: string;
  gray: string;
  border: string;
  accent: string;
  tertiary: string;
  highlight: string;
}

const QUARTZ_PRESETS: Record<string, QuartzColors> = {
  light: { bg: "#ffffff", text: "#1e293b", dark: "#0f172a", gray: "#64748b", border: "#e2e8f0", accent: "#2563eb", tertiary: "#0284c7", highlight: "#fef08a" },
  dark: { bg: "#0f172a", text: "#cbd5e1", dark: "#f8fafc", gray: "#64748b", border: "#334155", accent: "#38bdf8", tertiary: "#818cf8", highlight: "#b3aa0288" },
  oled: { bg: "#000000", text: "#e5e5e5", dark: "#ffffff", gray: "#737373", border: "#262626", accent: "#38bdf8", tertiary: "#a855f7", highlight: "#eab30888" },
  sepia: { bg: "#fefae0", text: "#283618", dark: "#1b2610", gray: "#606c38", border: "#dda15e", accent: "#bc6c25", tertiary: "#d4a373", highlight: "#fde047" },
};

const QUARTZ_DEFAULT_COLORS: QuartzColors = {
  bg: "#0f172a", text: "#cbd5e1", dark: "#f8fafc", gray: "#64748b",
  border: "#1e293b", accent: "#38bdf8", tertiary: "#22c55e", highlight: "#facc15",
};

const FONT_OPTIONS = ["Outfit", "Cinzel", "Schibsted Grotesk", "Montserrat", "Plus Jakarta Sans", "Inter", "Playfair Display", "Source Sans Pro"];
const MONO_OPTIONS = ["JetBrains Mono", "IBM Plex Mono", "Fira Code"];
const CODE_DARK_OPTIONS = ["github-dark", "dracula", "tokyo-night", "nord", "catppuccin-macchiato", "monokai", "solarized-dark"];
const CODE_LIGHT_OPTIONS = ["github-light", "nord", "solarized-light"];

function closeDialog(): void {
  window.dispatchEvent(new CustomEvent("archon:close-dialog"));
}

export function BrainThemeStudioDialog() {
  const [tab, setTab] = useState<"galaxy" | "quartz">("galaxy");
  const [galaxy, setGalaxy] = useState<GalaxySettings>(() => galaxyFromStorage());
  const firstGalaxyApply = useRef(true);

  // Quartz-State
  const [quartzLoadedAt, setQuartzLoadedAt] = useState<string | null>(null);
  const [quartzLoadHint, setQuartzLoadHint] = useState<string | null>(null);
  const [pageTitle, setPageTitle] = useState("Archon OS - Digital Knowledge Vault");
  const [pageTitleSuffix, setPageTitleSuffix] = useState(" | Archon OS");
  const [fontHeader, setFontHeader] = useState("Outfit");
  const [fontBody, setFontBody] = useState("Outfit");
  const [fontCode, setFontCode] = useState("JetBrains Mono");
  const [codeDark, setCodeDark] = useState("github-dark");
  const [codeLight, setCodeLight] = useState("github-light");
  const [colors, setColors] = useState<QuartzColors>(QUARTZ_DEFAULT_COLORS);
  const [quartzStatus, setQuartzStatus] = useState("");
  const [quartzSaving, setQuartzSaving] = useState(false);
  const rawQuartzRef = useRef<Record<string, unknown> | null>(null);

  useEffect(() => {
    applyGalaxyVars(galaxy);
    if (firstGalaxyApply.current) {
      firstGalaxyApply.current = false;
      return;
    }
  }, [galaxy]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await fetch("/api/v1/brain/quartz-config", { credentials: "same-origin" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json().catch(() => ({}))) as { config?: Record<string, unknown> };
        if (!alive) return;
        const raw = data.config && typeof data.config === "object" ? data.config : {};
        rawQuartzRef.current = raw;
        const cfg = asRecord(raw.configuration);
        const theme = asRecord(cfg.theme);
        const typo = asRecord(theme.typography);
        const modeColors = asRecord(asRecord(theme.colors).darkMode).light
          ? asRecord(asRecord(theme.colors).darkMode)
          : asRecord(asRecord(theme.colors).lightMode);
        if (typeof cfg.pageTitle === "string" && cfg.pageTitle) setPageTitle(cfg.pageTitle);
        if (typeof cfg.pageTitleSuffix === "string") setPageTitleSuffix(cfg.pageTitleSuffix);
        if (typeof typo.header === "string" && typo.header) setFontHeader(typo.header);
        if (typeof typo.body === "string" && typo.body) setFontBody(typo.body);
        if (typeof typo.code === "string" && typo.code) setFontCode(typo.code);
        const codeHighlight = asRecord(theme.codeHighlight);
        if (typeof codeHighlight.dark === "string" && codeHighlight.dark) setCodeDark(codeHighlight.dark);
        if (typeof codeHighlight.light === "string" && codeHighlight.light) setCodeLight(codeHighlight.light);
        setColors((prev) => ({
          bg: asString(modeColors.light, prev.bg),
          text: asString(modeColors.darkgray, prev.text),
          dark: asString(modeColors.dark, prev.dark),
          gray: asString(modeColors.gray, prev.gray),
          border: asString(modeColors.lightgray, prev.border),
          accent: asString(modeColors.secondary, prev.accent),
          tertiary: asString(modeColors.tertiary, prev.tertiary),
          highlight: asString(modeColors.textHighlight, prev.highlight),
        }));
        setQuartzLoadedAt(new Date().toLocaleTimeString("de-DE"));
      } catch (e) {
        if (alive) {
          setQuartzLoadHint(
            `Quartz-Konfiguration konnte nicht geladen werden (${e instanceof Error ? e.message : "Fehler"}) — es werden die Standardwerte verwendet.`,
          );
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const setCategory = useCallback((cat: CategoryKey, patch: Partial<CategorySetting>) => {
    setGalaxy((g) => ({ ...g, categories: { ...g.categories, [cat]: { ...g.categories[cat], ...patch } } }));
  }, []);

  const applyPreset = useCallback((key: string) => {
    const p = GALAXY_PRESETS[key];
    if (!p) return;
    setGalaxy((g) => {
      const categories = { ...g.categories };
      (Object.keys(p.colors) as CategoryKey[]).forEach((cat) => {
        categories[cat] = { ...categories[cat], color: p.colors[cat], size: p.sizes[cat] };
      });
      return { ...g, ...p, categories };
    });
  }, []);

  const resetGalaxy = useCallback(() => {
    setGalaxy({ ...DEFAULT_GALAXY, categories: JSON.parse(JSON.stringify(DEFAULT_GALAXY.categories)) as GalaxySettings["categories"] });
  }, []);

  const applyQuartzPreset = useCallback((key: string) => {
    const p = QUARTZ_PRESETS[key];
    if (!p) return;
    setColors((c) => ({ ...c, ...p }));
    setQuartzStatus(`Preset „${key}“ aktiviert — zum Übernehmen „Speichern“ klicken.`);
  }, []);

  async function saveQuartz(): Promise<void> {
    setQuartzSaving(true);
    setQuartzStatus("⚙️ Speichere Farbschema & baue Quartz neu …");
    try {
      const base = rawQuartzRef.current && typeof rawQuartzRef.current === "object" ? rawQuartzRef.current : {};
      const raw = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
      const configuration = asRecord(raw.configuration);
      const theme = asRecord(configuration.theme);
      const typography = asRecord(theme.typography);
      typography.header = fontHeader;
      typography.body = fontBody;
      typography.code = fontCode;
      theme.typography = typography;
      theme.codeHighlight = { dark: codeDark, light: codeLight };
      const mode = {
        light: colors.bg,
        lightgray: colors.border,
        gray: colors.gray,
        darkgray: colors.text,
        dark: colors.dark,
        secondary: colors.accent,
        tertiary: colors.tertiary,
        highlight: "rgba(143, 159, 169, 0.15)",
        textHighlight: colors.highlight,
      };
      theme.colors = { darkMode: mode, lightMode: { ...mode } };
      configuration.pageTitle = pageTitle;
      configuration.pageTitleSuffix = pageTitleSuffix;
      configuration.theme = theme;
      raw.configuration = configuration;

      const res = await fetch("/api/v1/brain/quartz-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ config: raw }),
      });
      const data = (await res.json().catch(() => ({}))) as { detail?: unknown; message?: string };
      if (!res.ok) {
        const detail = typeof data.detail === "string" ? data.detail : data.message || `HTTP ${res.status}`;
        throw new Error(detail);
      }
      rawQuartzRef.current = raw;
      setQuartzStatus("✓ Farbschema gespeichert! Quartz wird aktualisiert …");
      const iframe = document.getElementById("quartz-garden-iframe") as HTMLIFrameElement | null;
      if (iframe?.src) {
        const baseSrc = iframe.src.split("?")[0];
        window.setTimeout(() => {
          iframe.src = `${baseSrc}?t=${Date.now()}`;
        }, 2500);
      }
    } catch (e) {
      setQuartzStatus(`✗ Fehler beim Speichern: ${e instanceof Error ? e.message : "Fehler"}`);
    } finally {
      setQuartzSaving(false);
    }
  }

  const colorPair = (
    label: string,
    value: string,
    onChange: (v: string) => void,
    labelClass = "text-[var(--muted-foreground)]",
  ) => (
    <div className="p-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] space-y-1.5">
      <span className={`text-xs font-mono font-bold block ${labelClass}`}>{label}</span>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={colorValue(value)}
          onChange={(e) => onChange(e.target.value)}
          className="w-7 h-7 rounded border border-[var(--border)] cursor-pointer p-0"
          aria-label={label}
        />
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-24 font-mono bg-[var(--page-bg)]"
          aria-label={`${label} (Hex)`}
        />
      </div>
    </div>
  );

  const slider = (
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    display: string,
    onChange: (v: number) => void,
    accent = "accent-cyan-400",
    valueClass = "text-[var(--ds-text-secondary)]",
  ) => (
    <div>
      <div className="flex justify-between text-xs mb-1">
        <span className="text-[var(--muted-foreground)]">{label}</span>
        <span className={`font-mono font-bold ${valueClass}`}>{display}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className={`w-full cursor-pointer ${accent}`}
        aria-label={label}
      />
    </div>
  );

  const presetDots = useMemo(
    () => (key: string) => {
      const p = GALAXY_PRESETS[key];
      if (!p) return null;
      return [p.colors.core, p.colors.agent, p.colors.skill].map((c) => (
        <span key={c} className="w-2 h-2 rounded-full" style={{ backgroundColor: c }} />
      ));
    },
    [],
  );

  const selectClass =
    "w-full bg-[var(--background)] border border-[var(--border)] rounded-lg py-2 px-3 text-xs text-[var(--foreground)] focus:outline-none cursor-pointer";

  return (
    <Modal
      open
      onClose={closeDialog}
      size="xl"
      title={
        <span className="inline-flex items-center gap-2 uppercase">
          <SlidersHorizontal className="w-4 h-4 text-[var(--ds-text-secondary)]" aria-hidden />
          Visual Studio &amp; Parameter Control
        </span>
      }
      subtitle="Passe Sphären-Größen, Wiki-Sichtbarkeit, 3D-Textfarben, Dynamik und das Quartz Obsidian Theme live an."
      footer={
        <>
          <Button variant="secondary" onClick={closeDialog}>
            Schließen
          </Button>
          <span className="text-xs font-mono text-[var(--ds-text-secondary)]">✨ Live Parameter Synchronisation aktiv</span>
        </>
      }
    >
      <div id="brain-theme-studio-modal" className="space-y-4 text-xs">
        <div className="flex border-b border-[var(--border)] gap-2 shrink-0 select-none" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "galaxy"}
            onClick={() => setTab("galaxy")}
            className={`py-2 px-4 text-xs font-bold border-b-2 rounded-t-lg transition flex items-center gap-2 cursor-pointer ${
              tab === "galaxy" ? "border-[var(--ds-border)] text-[var(--ds-text-secondary)] bg-[var(--ds-bg-subtle)]" : "border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] font-medium"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden />
            🌌 3D Sphären, Wiki &amp; Kosmos Parameter
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "quartz"}
            onClick={() => setTab("quartz")}
            className={`py-2 px-4 text-xs border-b-2 rounded-t-lg transition flex items-center gap-2 cursor-pointer ${
              tab === "quartz" ? "border-[var(--ds-border)] text-[var(--ds-warning)] bg-[var(--ds-bg-subtle)] font-bold" : "border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] font-medium"
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" aria-hidden />
            📚 Quartz Obsidian Garden Theme &amp; Textfarben
          </button>
        </div>

        {tab === "galaxy" ? (
          <div className="space-y-5">
            <div className="space-y-2">
              <label className="block font-bold text-[var(--foreground)] uppercase tracking-wider text-xs">Farb- &amp; Theme Presets</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {Object.keys(GALAXY_PRESETS).map((key) => {
                  const meta = GALAXY_PRESET_LABELS[key] ?? { name: key, desc: "", hover: "hover:border-[var(--ds-border)]" };
                  const active = galaxy.preset === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => applyPreset(key)}
                      aria-pressed={active}
                      className={`p-2.5 rounded-xl border bg-slate-950/40 text-left transition flex flex-col gap-1 cursor-pointer ${meta.hover} ${active ? "border-[var(--ds-border)] ring-1 ring-cyan-400/40" : "border-[var(--border)]"}`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[var(--ds-text-secondary)]">{meta.name}</span>
                        <div className="flex gap-1">{presetDots(key)}</div>
                      </div>
                      <span className="text-xs text-[var(--muted-foreground)]">{meta.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--page-bg)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-bold text-[var(--foreground)] flex items-center gap-1.5 text-xs">
                  <Layers className="w-4 h-4 text-[var(--ds-text-secondary)]" aria-hidden />
                  Sphären-Kategorien &amp; Wiki-Kontrolle (Größe, Farbe &amp; An/Aus)
                </h4>
                <span className="text-xs text-[var(--muted-foreground)]">Schalte Wiki-Sphären aus oder passe Kugelgrößen individuell an</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {UI_CATEGORIES.map((cat) => {
                  const meta = CATEGORY_META[cat];
                  const setting = galaxy.categories[cat];
                  return (
                    <div key={cat} className={`p-3 rounded-xl border space-y-2 ${meta.border}`}>
                      <div className="flex items-center justify-between">
                        <label className={`flex items-center gap-2 cursor-pointer font-bold text-xs ${meta.text}`}>
                          <input
                            type="checkbox"
                            checked={setting.visible}
                            onChange={(e) => setCategory(cat, { visible: e.target.checked })}
                            className={`w-4 h-4 rounded cursor-pointer ${meta.accent}`}
                          />
                          {meta.label}
                        </label>
                        <input
                          type="color"
                          value={colorValue(setting.color)}
                          onChange={(e) => setCategory(cat, { color: e.target.value })}
                          className="w-6 h-6 rounded border border-[var(--border)] cursor-pointer p-0"
                          aria-label={`Farbe ${meta.label}`}
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-xs">
                          <span className="text-[var(--muted-foreground)]">Größe:</span>
                          <span className={`font-mono font-bold ${meta.text}`}>{setting.size.toFixed(1)}</span>
                        </div>
                        <input
                          type="range"
                          min={meta.min}
                          max={meta.max}
                          step={0.5}
                          value={setting.size}
                          onChange={(e) => setCategory(cat, { size: Number(e.target.value) })}
                          className={`w-full cursor-pointer ${meta.accent}`}
                          aria-label={`Größe ${meta.label}`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--page-bg)] space-y-3">
              <h4 className="font-bold text-[var(--foreground)] flex items-center gap-1.5 text-xs">
                <Type className="w-4 h-4 text-[var(--ds-text-secondary)]" aria-hidden /> 3D Textfarben &amp; Beschriftung
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {colorPair("Tooltip Textfarbe", galaxy.textColor, (v) => setGalaxy((g) => ({ ...g, textColor: v })))}
                {colorPair("Tooltip Hintergrund", galaxy.tooltipBg, (v) => setGalaxy((g) => ({ ...g, tooltipBg: v })))}
                {colorPair("Canvas Hintergrund", galaxy.bgColor, (v) => setGalaxy((g) => ({ ...g, bgColor: v })))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--page-bg)] space-y-3">
                <h4 className="font-bold text-[var(--foreground)] flex items-center gap-1.5 text-xs">
                  <Zap className="w-4 h-4 text-[var(--ds-warning)]" aria-hidden /> Partikel &amp; Datenfluss
                </h4>
                {slider("Partikel-Dichte (Anzahl / Link)", galaxy.particles, 0, 6, 1, String(galaxy.particles), (v) => setGalaxy((g) => ({ ...g, particles: v })))}
                {slider("Partikel-Geschwindigkeit", galaxy.speed, 0.001, 0.03, 0.001, String(Number(galaxy.speed.toFixed(3))), (v) => setGalaxy((g) => ({ ...g, speed: v })))}
                {slider("Partikel-Breite", galaxy.partWidth, 0.5, 5, 0.1, String(Number(galaxy.partWidth.toFixed(1))), (v) => setGalaxy((g) => ({ ...g, partWidth: v })))}

              </div>
              <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--page-bg)] space-y-3">
                <h4 className="font-bold text-[var(--foreground)] flex items-center gap-1.5 text-xs">
                  <Globe className="w-4 h-4 text-[var(--ds-text-secondary)]" aria-hidden /> Kanten, Kamera &amp; Dynamik
                </h4>
                {slider("Kanten-Breite (Linienstärke)", galaxy.linkWidth, 0.5, 4, 0.5, String(Number(galaxy.linkWidth.toFixed(1))), (v) => setGalaxy((g) => ({ ...g, linkWidth: v })))}
                {slider("Auto-Rotations-Geschwindigkeit", galaxy.rotateSpeed, 0, 3, 0.1, String(Number(galaxy.rotateSpeed.toFixed(1))), (v) => setGalaxy((g) => ({ ...g, rotateSpeed: v })))}
              </div>
            </div>

            <div className="flex items-center justify-end pt-1">
              <button type="button" onClick={resetGalaxy} className="text-xs text-[var(--muted-foreground)] hover:text-[var(--ds-danger)] underline cursor-pointer">
                Standardwerte wiederherstellen
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <p className="text-[var(--muted-foreground)] text-xs">
              Konfiguriere hier alle visuellen Parameter, Textfarben und Schriftarten der Quartz Obsidian Digital Garden Engine (quartz.config.default.yaml).
              {quartzLoadedAt ? ` Zuletzt geladen: ${quartzLoadedAt}.` : ""}
            </p>
            {quartzLoadHint && (
              <div role="alert" className="rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2 text-xs text-[var(--ds-warning)] dark:text-[var(--ds-warning)]">
                {quartzLoadHint}
              </div>
            )}

            <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--page-bg)] space-y-3">
              <h4 className="font-bold text-[var(--foreground)] flex items-center gap-1.5 text-xs">
                <Type className="w-4 h-4 text-[var(--ds-warning)]" aria-hidden /> Allgemeine Einstellungen
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs uppercase font-bold text-[var(--muted-foreground)] mb-1 font-mono" htmlFor="quartz-page-title">Seitentitel (Page Title)</label>
                  <Input id="quartz-page-title" value={pageTitle} onChange={(e) => setPageTitle(e.target.value)} className="bg-[var(--background)]" />
                </div>
                <div>
                  <label className="block text-xs uppercase font-bold text-[var(--muted-foreground)] mb-1 font-mono" htmlFor="quartz-page-suffix">Titel-Suffix (Page Title Suffix)</label>
                  <Input id="quartz-page-suffix" value={pageTitleSuffix} onChange={(e) => setPageTitleSuffix(e.target.value)} placeholder=" | Archon OS" className="bg-[var(--background)]" />
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--page-bg)] space-y-3">
              <h4 className="font-bold text-[var(--foreground)] flex items-center gap-1.5 text-xs">
                <Feather className="w-4 h-4 text-[var(--ds-accent)]" aria-hidden /> Typografie (Google Fonts)
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs uppercase font-bold text-[var(--muted-foreground)] mb-1 font-mono" htmlFor="quartz-font-header">Überschriften Font</label>
                  <select id="quartz-font-header" value={fontHeader} onChange={(e) => setFontHeader(e.target.value)} className={selectClass}>
                    {FONT_OPTIONS.map((f) => (
                      <option key={f} value={f}>{f}{f === "Cinzel" ? " (Archon OS)" : ""}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs uppercase font-bold text-[var(--muted-foreground)] mb-1 font-mono" htmlFor="quartz-font-body">Fließtext Font</label>
                  <select id="quartz-font-body" value={fontBody} onChange={(e) => setFontBody(e.target.value)} className={selectClass}>
                    {FONT_OPTIONS.map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs uppercase font-bold text-[var(--muted-foreground)] mb-1 font-mono" htmlFor="quartz-font-code">Code / Monospace Font</label>
                  <select id="quartz-font-code" value={fontCode} onChange={(e) => setFontCode(e.target.value)} className={selectClass}>
                    {MONO_OPTIONS.map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--page-bg)] space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-[var(--foreground)] flex items-center gap-1.5 text-xs">
                  <Sparkles className="w-4 h-4 text-[var(--ds-warning)]" aria-hidden /> Quartz 1-Click Farbschemas
                </h4>
                <span className="text-xs text-[var(--muted-foreground)] font-mono">Schnellvorlagen</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button type="button" onClick={() => applyQuartzPreset("light")} className="p-2.5 rounded-lg border border-slate-300 bg-white hover:border-[var(--ds-border)] transition text-left cursor-pointer shadow-sm group">
                  <div className="flex items-center gap-1.5 font-bold text-slate-900 text-xs">☀️ Heller Modus</div>
                  <div className="text-xs text-slate-500 mt-1">Klares Weiß &amp; dunkler Text</div>
                </button>
                <button type="button" onClick={() => applyQuartzPreset("dark")} className="p-2.5 rounded-lg border border-[var(--border)] bg-slate-900 hover:border-[var(--ds-border)] transition text-left cursor-pointer shadow-sm group">
                  <div className="flex items-center gap-1.5 font-bold text-slate-100 text-xs">🌙 Dunkler Kosmos</div>
                  <div className="text-xs text-slate-400 mt-1">Dark Slate &amp; Cyan Akzent</div>
                </button>
                <button type="button" onClick={() => applyQuartzPreset("oled")} className="p-2.5 rounded-lg border border-neutral-800 bg-black hover:border-[var(--ds-border)] transition text-left cursor-pointer shadow-sm group">
                  <div className="flex items-center gap-1.5 font-bold text-neutral-100 text-xs">🖤 OLED Deep Black</div>
                  <div className="text-xs text-neutral-400 mt-1">Tiefschwarz &amp; Weißer Text</div>
                </button>
                <button type="button" onClick={() => applyQuartzPreset("sepia")} className="p-2.5 rounded-lg border border-[var(--ds-border)] bg-[#fefae0] hover:border-[var(--ds-border)] transition text-left cursor-pointer shadow-sm group">
                  <div className="flex items-center gap-1.5 font-bold text-[#283618] text-xs">📜 Warmes Papier</div>
                  <div className="text-xs text-[#606c38] mt-1">Sanftes Sepia &amp; Oliv</div>
                </button>
              </div>
            </div>

            <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--page-bg)] space-y-3">
              <h4 className="font-bold text-[var(--foreground)] flex items-center gap-1.5 text-xs">
                <Palette className="w-4 h-4 text-[var(--ds-success)]" aria-hidden /> Quartz Farbpalette &amp; Textfarben
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                {colorPair("✍️ Fließtext-Farbe (darkgray)", colors.text, (v) => setColors((c) => ({ ...c, text: v })), "text-[var(--ds-success)]")}
                {colorPair("🏷️ Titel & Headings (dark)", colors.dark, (v) => setColors((c) => ({ ...c, dark: v })), "text-[var(--ds-success)]")}
                {colorPair("📅 Subtext & Datum (gray)", colors.gray, (v) => setColors((c) => ({ ...c, gray: v })), "text-[var(--ds-success)]")}
                {colorPair("✨ Text-Marker Highlight", colors.highlight, (v) => setColors((c) => ({ ...c, highlight: v })), "text-[var(--ds-warning)]")}
                {colorPair("Hintergrund (light)", colors.bg, (v) => setColors((c) => ({ ...c, bg: v })))}
                {colorPair("Rahmen / Border (lightgray)", colors.border, (v) => setColors((c) => ({ ...c, border: v })))}
                {colorPair("🔗 Links & Akzente (secondary)", colors.accent, (v) => setColors((c) => ({ ...c, accent: v })), "text-[var(--ds-text-secondary)]")}
                {colorPair("Hover & Tags (tertiary)", colors.tertiary, (v) => setColors((c) => ({ ...c, tertiary: v })), "text-[var(--ds-text-secondary)]")}
              </div>
            </div>

            <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--page-bg)] space-y-3">
              <h4 className="font-bold text-[var(--foreground)] flex items-center gap-1.5 text-xs">
                <Code2 className="w-4 h-4 text-[var(--ds-text-secondary)]" aria-hidden /> Code Syntax-Highlighting Theme
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs uppercase font-bold text-[var(--muted-foreground)] mb-1 font-mono" htmlFor="quartz-code-dark">Dark Mode Theme</label>
                  <select id="quartz-code-dark" value={codeDark} onChange={(e) => setCodeDark(e.target.value)} className={selectClass}>
                    {CODE_DARK_OPTIONS.map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs uppercase font-bold text-[var(--muted-foreground)] mb-1 font-mono" htmlFor="quartz-code-light">Light Mode Theme</label>
                  <select id="quartz-code-light" value={codeLight} onChange={(e) => setCodeLight(e.target.value)} className={selectClass}>
                    {CODE_LIGHT_OPTIONS.map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
              <span className="text-xs font-mono text-[var(--muted-foreground)]" role="status">{quartzStatus}</span>
              <Button variant="primary" size="sm" onClick={() => void saveQuartz()} disabled={quartzSaving}>
                <Save className="w-3.5 h-3.5" aria-hidden />
                {quartzSaving ? "Speichere …" : "In Quartz speichern & neu bauen"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
