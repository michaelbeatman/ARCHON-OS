import { Suspense, useCallback, useEffect, useState } from "react";
import { ArrowLeft, Globe, Layers, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/cn";
import { I18nProvider, SUPPORTED_LOCALES, useI18n, type LocaleCode } from "@/lib/i18n";
import { ThemeProvider, useTheme } from "@/lib/theme";
import { Badge, Button, Select, Skeleton } from "@/components/ui";
import { APP_ROUTES, DEFAULT_ROUTE_PATH } from "@/views/registry";

const BASE_PATH = "/app";

function getRelativePath(): string {
  const raw = window.location.pathname;
  if (raw.startsWith(BASE_PATH)) {
    const stripped = raw.slice(BASE_PATH.length) || "/";
    return stripped === "/" ? DEFAULT_ROUTE_PATH : stripped.replace(/\/+$/, "");
  }
  return DEFAULT_ROUTE_PATH;
}

function AppShell() {
  const { theme, toggleTheme } = useTheme();
  const { lang, setLang, t } = useI18n();
  const [routePath, setRoutePath] = useState<string>(getRelativePath);

  const navigate = useCallback((nextPath: string) => {
    const normalized = nextPath.startsWith("/") ? nextPath : `/${nextPath}`;
    const targetUrl = `${BASE_PATH}${normalized}`;
    if (window.location.pathname !== targetUrl) {
      window.history.pushState(null, "", targetUrl);
    }
    setRoutePath(normalized);
  }, []);

  useEffect(() => {
    // Normalize /app or /app/ to /app/logs on initial mount
    const current = window.location.pathname;
    if (current === BASE_PATH || current === `${BASE_PATH}/`) {
      window.history.replaceState(null, "", `${BASE_PATH}${DEFAULT_ROUTE_PATH}`);
      setRoutePath(DEFAULT_ROUTE_PATH);
    }
    const onPopState = () => setRoutePath(getRelativePath());
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const activeRoute =
    APP_ROUTES.find((r) => r.path === routePath) ?? APP_ROUTES[0];
  const ActiveView = activeRoute?.component;

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[var(--surface-canvas)] text-[var(--text-primary)]">
      {/* Topbar */}
      <header className="h-[var(--topbar-height)] shrink-0 px-4 bg-[var(--surface-card)] border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-[var(--radius-md)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] flex items-center justify-center shrink-0 shadow-[var(--shadow-xs)]">
            <Layers className="w-4 h-4" />
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-sm font-bold tracking-tight truncate">Archon OS</span>
            <Badge tone="accent">Next UI</Badge>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-[var(--text-muted)] hidden sm:block" />
            <Select
              aria-label="Sprache wählen"
              value={lang}
              onChange={(e) => setLang(e.target.value as LocaleCode)}
              className="font-mono"
            >
              {SUPPORTED_LOCALES.map((loc) => (
                <option key={loc.code} value={loc.code}>
                  {loc.code.toUpperCase()} — {loc.label}
                </option>
              ))}
            </Select>
          </div>

          <Button
            size="icon"
            variant="secondary"
            onClick={toggleTheme}
            title={theme === "dark" ? "Light Mode aktivieren" : "Dark Mode aktivieren"}
            aria-label="Theme umschalten"
          >
            {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </Button>

          <a
            href="/"
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-card)] hover:bg-[var(--surface-muted)] text-xs font-medium text-[var(--text-primary)] transition-colors no-underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Zurück zum klassischen UI</span>
            <span className="sm:hidden">Klassisch</span>
          </a>
        </div>
      </header>

      {/* Body: Sidebar + Main Viewport */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <aside className="w-52 lg:w-[var(--sidebar-width)] shrink-0 bg-[var(--surface-card)] border-r border-[var(--border-subtle)] p-2.5 flex flex-col min-h-0 overflow-hidden">
          <nav aria-label="Navigation" className="flex-1 min-h-0 overflow-y-auto archon-scroll space-y-1 pr-0.5">
            <div className="px-2.5 py-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Migrierte Views
            </div>
            {APP_ROUTES.map((route) => {
              const active = activeRoute?.id === route.id;
              return (
                <button
                  key={route.id}
                  type="button"
                  onClick={() => navigate(route.path)}
                  className={cn(
                    "w-full flex items-center gap-2.5 px-3 py-2 rounded-[var(--radius-md)] text-xs font-medium transition-colors cursor-pointer",
                    active
                      ? "bg-[var(--accent-soft)] text-[var(--accent-primary)] font-semibold border border-[var(--accent-primary)]/30"
                      : "text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] border border-transparent",
                  )}
                >
                  {route.icon}
                  <span className="truncate">{t(route.labelKey, route.fallbackLabel)}</span>
                </button>
              );
            })}
          </nav>

          <div className="shrink-0 mt-2 p-2.5 rounded-[var(--radius-md)] bg-[var(--surface-canvas)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)] space-y-1">
            <div className="font-mono font-semibold text-[var(--text-primary)]">
              Strangler-Fig Mode
            </div>
            <p className="leading-snug m-0">
              Parallelbetrieb zu <code className="font-mono">/</code>. Weitere Views folgen schrittweise.
            </p>
          </div>
        </aside>

        <main className="flex-1 min-w-0 min-h-0 p-3 overflow-hidden">
          {ActiveView && (
            <Suspense
              fallback={
                <div className="space-y-3 p-2">
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-64 w-full" />
                </div>
              }
            >
              <ActiveView />
            </Suspense>
          )}
        </main>
      </div>
    </div>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <AppShell />
      </I18nProvider>
    </ThemeProvider>
  );
}
