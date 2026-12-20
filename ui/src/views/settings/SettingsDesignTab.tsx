/**
 * Design-Tab (Paket 6b) — zentrales Design-System & Theme-Studio:
 *   1. Theme-Modus Hell/Dunkel/System
 *   2. Brain-Theme-Studio & CSS-Live-Studio
 *   3. BAUSTEIN-DESIGN-SYSTEM: Live-Einzelbearbeitung aller 25 Bausteine + Live-Katalog
 */
import { lazy, Suspense, useState } from "react";
import { BookOpen, LayoutGrid, Monitor, Moon, SlidersHorizontal, Sun } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { useTheme, type ThemeMode } from "@/lib/theme";
import { BausteinStyleEditor } from "./BausteinStyleEditor";
import { Panel } from "./SettingsKit";

const DesignSystemCatalog = lazy(() =>
  import("./DesignSystemCatalog").then((m) => ({ default: m.DesignSystemCatalog })),
);

const MODES: Array<{ mode: ThemeMode; labelKey: string; fallback: string; icon: typeof Sun }> = [
  { mode: "light", labelKey: "settings.design.hell_mode", fallback: "Hell Mode", icon: Sun },
  { mode: "dark", labelKey: "settings.design.dunkel_mode", fallback: "Dunkel Mode", icon: Moon },
  { mode: "system", labelKey: "settings.design.system_mode", fallback: "System", icon: Monitor },
];

export function SettingsDesignTab() {
  const { t } = useI18n();
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [showCatalog, setShowCatalog] = useState(true);

  const openBrainStudio = () => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openBrainThemeStudioModal" } }));
  };

  return (
    <div className="h-full space-y-3 overflow-y-auto pr-1">
      <div>
        <h4 className="mb-1 flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
          <LayoutGrid className="h-4 w-4" aria-hidden />
          {t("settings.general.tab_design", "DESIGN")}
        </h4>
        <p className="text-[11px] leading-snug text-[var(--text-muted)]">
          {t(
            "settings.design.native_intro",
            "Erscheinungsbild, Theme-Studio und das zentrale Baustein-Design-System. Änderungen wirken sofort global.",
          )}
        </p>
      </div>

      <Panel
        title={t("settings.design.erscheinungsbild_theme", "ERSCHEINUNGSBILD / THEME")}
        description={t(
          "settings.design.theme_mode_desc",
          "Hell, Dunkel oder System (OS-Einstellung, reagiert live auf Wechsel). Aktuell aktiv:",
        )}
        actions={
          <span className="font-mono text-[10.5px] text-[var(--text-muted)]">
            {theme === "system"
              ? `${t("settings.design.system_mode", "System")} → ${resolvedTheme === "dark" ? t("settings.design.dunkel_mode", "Dunkel Mode") : t("settings.design.hell_mode", "Hell Mode")}`
              : resolvedTheme === "dark"
                ? t("settings.design.dunkel_mode", "Dunkel Mode")
                : t("settings.design.hell_mode", "Hell Mode")}
          </span>
        }
      >
        <div className="grid grid-cols-3 gap-2 p-3">
          {MODES.map(({ mode, labelKey, fallback, icon: Icon }) => {
            const active = theme === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => setTheme(mode)}
                aria-pressed={active}
                className={cn(
                  "flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold shadow-xs transition",
                  active
                    ? "border-[var(--border-strong)] bg-[var(--secondary)] text-[var(--foreground)]"
                    : "border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]",
                )}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden />
                {t(labelKey, fallback)}
              </button>
            );
          })}
        </div>
      </Panel>

      <Panel
        title={t("settings.design.bausteine_title", "BAUSTEIN-DESIGN-SYSTEM (25 EINZEL-BAUSTEINE)")}
        description={t(
          "settings.design.bausteine_desc",
          "Wähle einen beliebigen der 25 Bausteine und ändere Farben, Rahmen, Radius, Padding, Schriftgröße oder Schatten mit sofortiger Live-Wirkung in ganz Archon OS.",
        )}
        actions={
          <Button size="sm" variant={showCatalog ? "secondary" : "primary"} onClick={() => setShowCatalog((v) => !v)}>
            <BookOpen className="h-3.5 w-3.5" />
            {showCatalog
              ? t("settings.design.catalog_close", "Live-Katalog schließen")
              : t("settings.design.catalog_open", "Live-Katalog (25 Bausteine) anzeigen")}
          </Button>
        }
      >
        <BausteinStyleEditor />

        {showCatalog && (
          <div className="border-t border-[var(--ds-border)] p-3">
            <Suspense fallback={<p className="p-4 text-xs text-[var(--ds-text-muted)]">Katalog wird geladen …</p>}>
              <DesignSystemCatalog />
            </Suspense>
          </div>
        )}
      </Panel>

      <Panel
        title={t("settings.design.brain_studio_title", "BRAIN-THEME-STUDIO")}
        description={t(
          "settings.design.brain_studio_desc",
          "Galaxy-Farbwelt (CSS-Variablen) und Quartz-Konfiguration — das native Visual Studio aus dem Sidebar-Footer.",
        )}
        actions={
          <Button size="sm" variant="primary" onClick={openBrainStudio}>
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {t("settings.design.brain_studio_open", "Visual Studio öffnen")}
          </Button>
        }
      >
        <p className="p-3 text-[11px] leading-snug text-[var(--text-muted)]">
          {t(
            "settings.design.css_studio_hint",
            "CSS live schreiben und als Theme speichern: über den Palette-Knopf in der Sidebar oder mit Alt+S (CSS-Live-Studio). Für Telegram- & Report-Templates nutze den eigenen Tab „REPORT-DESIGNER“.",
          )}
        </p>
      </Panel>
    </div>
  );
}

export default SettingsDesignTab;
