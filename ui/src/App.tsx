import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { appHref, BASE_PATH, DASHBOARD, NAV_ITEMS, NAV_PILLARS } from "@/nav/navigation";
import { useModuleStates } from "@/lib/modules";
import {
  markOnboardingAutoOpened,
  readOnboardingAutoOpened,
  shouldAutoOpenOnboarding,
} from "@/lib/onboarding";
import { Sidebar } from "@/shell/Sidebar";
import { ErrorBoundary } from "@/shell/ErrorBoundary";
import { ROUTE_VIEWS } from "@/views/routes";
import { DialogHost } from "@/shell/DialogHost";
import { CalendarReminders } from "@/shell/CalendarReminders";
import { GlobalApprovalOverlay } from "@/shell/GlobalApprovalOverlay";
import { LoginDialog } from "@/shell/LoginDialog";
import { ConfirmHost } from "@/components/ui/confirm";
import { I18nProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/lib/theme";

const ExtensionSurfaceView = lazy(() =>
  import("@/views/plugins/ExtensionSurfaceView").then((m) => ({ default: m.ExtensionSurfaceView })),
);
const MobilShell = lazy(() =>
  import("@/views/mobil/MobilShell").then((m) => ({ default: m.MobilShell })),
);

function currentPath(): string {
  const raw = window.location.pathname;
  if (!raw.startsWith(BASE_PATH)) return DASHBOARD.path;
  const stripped = raw.slice(BASE_PATH.length);
  return stripped === "" || stripped === "/" ? DASHBOARD.path : stripped.replace(/\/+$/, "");
}

/** Sicherer `?next=`-Zielpfad: nur relative /app-Pfade (kein Open Redirect). */
function isSafeAppNext(next: string): boolean {
  return (next === "/app" || next.startsWith("/app/")) && !next.startsWith("//") && !next.includes("://");
}

function pathFromAppUrl(url: string): string {
  const pathname = url.split(/[?#]/)[0] ?? url;
  const stripped = pathname.startsWith(BASE_PATH) ? pathname.slice(BASE_PATH.length) : pathname;
  return stripped === "" || stripped === "/" ? DASHBOARD.path : stripped.replace(/\/+$/, "");
}

type AuthState = "checking" | "authenticated" | "unauthenticated";

function AppShell() {
  const [path, setPath] = useState<string>(currentPath);
  const [authState, setAuthState] = useState<AuthState>("checking");
  const [showLogin, setShowLogin] = useState(false);
  // Auth-Epoche: nach erfolgreichem Login wird die aktive View remountet,
  // damit sie ihre Live-Daten mit der neuen Session frisch zieht.
  const [authEpoch, setAuthEpoch] = useState(0);

  // Zentrale Auth-Prüfung vor dem Mounten der Datenschicht:
  // Verhindert 401/429-Request-Stürme bei abgelaufener oder fehlender Session.
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    fetch("/api/auth/me", { credentials: "include", signal: controller.signal })
      .then((res) => {
        if (!active) return;
        if (res.status === 401 || res.status === 403) {
          setAuthState("unauthenticated");
        } else {
          setAuthState("authenticated");
        }
      })
      .catch(() => {
        if (active) setAuthState("authenticated");
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  // Erststart: nach erfolgreicher Authentifizierung einmalig prüfen, ob der
  // Setup-Wizard automatisch aufgehen soll (nicht abgeschlossen, nicht übersprungen,
  // in dieser Browser-Sitzung noch nicht gezeigt).
  const onboardingChecked = useRef(false);
  useEffect(() => {
    if (authState !== "authenticated" || onboardingChecked.current) return;
    onboardingChecked.current = true;
    fetch("/api/onboarding/status", { credentials: "include", headers: { Accept: "application/json" } })
      .then((res) => (res.ok ? res.json() : null))
      .then((status: unknown) => {
        if (!shouldAutoOpenOnboarding(status, readOnboardingAutoOpened(window.sessionStorage))) return;
        markOnboardingAutoOpened(window.sessionStorage);
        window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "setupwizard" } }));
      })
      .catch(() => {
        /* Status nicht erreichbar: Wizard bleibt geschlossen, manuell weiterhin öffnbar */
      });
  }, [authState]);

  // Master Chat, Workflow-Engine und Automation sind Tabs der Operations-
  // Shell (Paket 4a), keine eigenen Menüpunkte. Alte Links mit ?tab= dorthin.
  useEffect(() => {
    const tabRedirect: Record<string, string> = {
      "/master-chat": "chat",
      "/workflow-engine": "workflows",
      "/automation": "automation",
    };
    const tab = tabRedirect[path];
    if (tab) {
      window.history.replaceState(null, "", `${BASE_PATH}/operations?tab=${tab}`);
      setPath("/operations");
    }
  }, [path]);

  // Usecases sind ein eigener Menüpunkt; alte Reiter-Adressen führen dorthin.
  useEffect(() => {
    if (path === "/operations" && new URLSearchParams(window.location.search).get("tab") === "usecase") {
      window.history.replaceState(null, "", `${BASE_PATH}/usecases`);
      setPath("/usecases");
    }
  }, [path]);

  useEffect(() => {
    const onPop = () => setPath(currentPath());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Login-Modal gehört zum React-Frontend (Hotfix): kein Sprung auf /login
  // mehr. Automatisch öffnen, wenn ohne Session ein ?next=-Ziel anliegt
  // (z. B. Rückkehr vom Backend-Redirect) oder wenn die Sidebar es anfordert.
  useEffect(() => {
    if (authState !== "unauthenticated") return;
    if (new URLSearchParams(window.location.search).has("next")) {
      setShowLogin(true);
    }
  }, [authState]);

  useEffect(() => {
    const onOpenLogin = () => setShowLogin(true);
    window.addEventListener("archon:open-login", onOpenLogin as EventListener);
    return () => window.removeEventListener("archon:open-login", onOpenLogin as EventListener);
  }, []);

  /**
   * Session nach POST /api/auth/login bestätigen (Cookie wird vom Backend
   * gesetzt), Auth-State flips, View remountet mit frischen Daten und ein
   * sicherer ?next=-Zielpfad wird aufgelöst. Gibt false zurück, wenn die
   * Bestätigung fehlschlägt — dann bleibt das Modal mit Fehler offen.
   */
  const handleLoginSuccess = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch("/api/auth/me", {
        credentials: "include",
        headers: { Accept: "application/json" },
      });
      if (!res.ok) return false;
    } catch {
      return false;
    }
    setAuthState("authenticated");
    setAuthEpoch((e) => e + 1);
    setShowLogin(false);
    window.dispatchEvent(new CustomEvent("archon:auth-changed"));
    const next = new URLSearchParams(window.location.search).get("next");
    if (next && isSafeAppNext(next)) {
      window.history.pushState(null, "", next);
      setPath(pathFromAppUrl(next));
    }
    return true;
  }, []);

  const navigate = useCallback((next: string) => {
    const normalized = next.startsWith("/") ? next : `/${next}`;
    window.history.pushState(null, "", appHref(normalized));
    setPath(normalized);
  }, []);

  const isMobil = path === "/mobil" || path.startsWith("/mobil/");
  const isDashboard = path === DASHBOARD.path || path === "/";
  const extSurfaceId = path.startsWith("/ext/") ? path.slice("/ext/".length).split("/")[0] || "" : "";
  const navItem = NAV_ITEMS.find((i) => i.path === path);
  // Die Einstellungen haben keinen Menüpunkt, man kommt über das Zahnrad hin.
  const key = isDashboard ? "dashboard" : path === "/settings" ? "settings" : extSurfaceId ? `ext:${extSurfaceId}` : navItem?.id ?? "";
  const View = ROUTE_VIEWS[key];
  const moduleStates = useModuleStates();
  const moduleId = NAV_PILLARS.find((p) => p.items.some((i) => i.id === key))?.moduleId;
  const moduleOff = moduleId !== undefined && moduleStates?.get(moduleId) !== true;

  if (isMobil) {
    return (
      <div
        style={{
          height: "100%",
          overflow: "hidden",
          background: "var(--background, #ffffff)",
          fontFamily: "var(--ds-font-sans)",
        }}
      >
        <ErrorBoundary resetKey={`mobil:${authEpoch}`}>
          <Suspense fallback={<div style={{ padding: 24, fontSize: 15, color: "var(--text-muted)" }}>Archon wird geladen …</div>}>
            <MobilShell
              key={authEpoch}
              authState={authState}
              onOpenLogin={() => setShowLogin(true)}
              onLoggedOut={() => setAuthState("unauthenticated")}
            />
          </Suspense>
        </ErrorBoundary>
        <CalendarReminders enabled={authState === "authenticated"} />
      <LoginDialog open={showLogin} onClose={() => setShowLogin(false)} onSuccess={handleLoginSuccess} />
      </div>
    );
  }

  return (
    <div
      style={{
        display: "flex",
        height: "100%",
        overflow: "hidden",
        background: "var(--page-bg, #f8fafc)",
        fontFamily: "var(--ds-font-sans)",
      }}
    >
      <Sidebar activePath={isDashboard ? DASHBOARD.path : path} onNavigate={navigate} />

      <main data-archon-path={path} style={{ flex: 1, minWidth: 0, height: "100%", overflow: "hidden", display: "flex", flexDirection: "column" }}>
        {authState === "unauthenticated" && (
          <div
            role="alert"
            style={{
              padding: "10px 18px",
              background: "rgba(245, 158, 11, 0.14)",
              borderBottom: "1px solid rgba(245, 158, 11, 0.35)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              fontSize: 13,
              color: "var(--foreground, #0f172a)",
            }}
          >
            <span>
              <strong>Anmeldung erforderlich:</strong> Keine aktive Session — Live-Daten sind pausiert.
            </span>
            <button
              type="button"
              onClick={() => setShowLogin(true)}
              style={{
                padding: "5px 12px",
                borderRadius: 8,
                border: "none",
                background: "#ef233c",
                color: "#ffffff",
                fontWeight: 600,
                fontSize: 12,
                fontFamily: "inherit",
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              Jetzt anmelden
            </button>
          </div>
        )}
        {extSurfaceId ? (
          <ErrorBoundary resetKey={`${key}:${authEpoch}`}>
            <Suspense fallback={<div style={{ padding: 24, fontSize: 13, color: "#94a3b8" }}>ARCX-Ansicht wird geladen …</div>}>
              <ExtensionSurfaceView
                key={`${extSurfaceId}:${authEpoch}`}
                extensionId={extSurfaceId}
                onOpenPlugins={() => navigate("/plugins")}
              />
            </Suspense>
          </ErrorBoundary>
        ) : moduleOff ? (
          <div style={{ padding: 24, fontSize: 13, color: "#94a3b8" }}>
            {moduleStates === null
              ? "Ansicht wird geladen …"
              : "Dieser Bereich ist ausgeblendet. Einblenden: unten in der Seitenleiste auf „Sektionen“ klicken."}
          </div>
        ) : View ? (
          <ErrorBoundary resetKey={`${key}:${authEpoch}`}>
            <Suspense fallback={<div style={{ padding: 24, fontSize: 13, color: "#94a3b8" }}>Ansicht wird geladen …</div>}>
              <View key={authEpoch} />
            </Suspense>
          </ErrorBoundary>
        ) : (
          <div style={{ padding: 24, fontSize: 13, color: "#94a3b8" }}>
            Für <code>{path}</code> liegt noch keine Ansicht vor.
          </div>
        )}
      </main>

      {/* Einmal für die ganze Shell: Dialoge öffnen auch auf Routen ohne eigene View. */}
      <DialogHost />
      <GlobalApprovalOverlay
        enabled={authState === "authenticated"}
        onOpenApprovals={() => navigate("/autonomie")}
      />
      <CalendarReminders enabled={authState === "authenticated"} />
      <LoginDialog open={showLogin} onClose={() => setShowLogin(false)} onSuccess={handleLoginSuccess} />
    </div>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <AppShell />
        {/* Zentraler Bestätigungs-/Eingabe-Dialog für confirmAction()/promptAction(). */}
        <ConfirmHost />
      </I18nProvider>
    </ThemeProvider>
  );
}
