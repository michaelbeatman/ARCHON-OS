import { useTheme, type ThemeMode } from "@/lib/theme";
import type { MobilPasskeyStatus } from "@/lib/mobil/aktionen";

interface MehrScreenProps {
  offline: boolean;
  passkeyStatus: MobilPasskeyStatus;
  canInstallPwa: boolean;
  logoutBusy: boolean;
  onInstallPwa: () => void;
  onLogout: () => void;
}

function connectionWay(hostname: string): string {
  const host = hostname.toLowerCase();
  if (host.endsWith(".ts.net")) return "Privates Netz (Tailscale)";
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") return "Lokal (localhost)";
  return host || "Direkt";
}

export function MehrScreen({
  offline,
  passkeyStatus,
  canInstallPwa,
  logoutBusy,
  onInstallPwa,
  onLogout,
}: MehrScreenProps) {
  const { theme, setTheme } = useTheme();
  const hostname = typeof window !== "undefined" ? window.location.hostname : "";
  const host = typeof window !== "undefined" ? window.location.host : "";

  const passkeyLabel = passkeyStatus.hasCredentials
    ? `Auf diesem Konto eingerichtet (${passkeyStatus.count})`
    : "Noch kein Passkey eingerichtet";

  const themeChoices: Array<{ id: ThemeMode; label: string }> = [
    { id: "light", label: "Hell" },
    { id: "dark", label: "Dunkel" },
    { id: "system", label: "System" },
  ];

  return (
    <main
      className="archon-mobil-scroll"
      style={{ padding: "28px 20px 20px", display: "flex", flexDirection: "column", gap: 26 }}
    >
      <h1 style={{ margin: 0, fontSize: 32, lineHeight: 1.15, fontWeight: 700, letterSpacing: "-0.02em" }}>
        Verbindung
      </h1>

      <dl style={{ margin: 0, borderTop: "1px solid var(--mobil-line)" }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "112px minmax(0, 1fr)",
            gap: 12,
            padding: "13px 0",
            borderBottom: "1px solid var(--mobil-line)",
            fontSize: 15,
          }}
        >
          <dt style={{ color: "var(--mobil-mute)" }}>Status</dt>
          <dd style={{ margin: 0, fontWeight: 500, color: offline ? "var(--mobil-warn)" : "var(--mobil-ok)" }}>
            {offline ? "Nicht verbunden" : "Verbunden"}
          </dd>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "112px minmax(0, 1fr)",
            gap: 12,
            padding: "13px 0",
            borderBottom: "1px solid var(--mobil-line)",
            fontSize: 15,
          }}
        >
          <dt style={{ color: "var(--mobil-mute)" }}>Weg</dt>
          <dd style={{ margin: 0, fontWeight: 500 }}>{connectionWay(hostname)}</dd>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "112px minmax(0, 1fr)",
            gap: 12,
            padding: "13px 0",
            borderBottom: "1px solid var(--mobil-line)",
            fontSize: 15,
          }}
        >
          <dt style={{ color: "var(--mobil-mute)" }}>Adresse</dt>
          <dd style={{ margin: 0, fontWeight: 500, overflowWrap: "anywhere" }}>{host || "nicht angegeben"}</dd>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "112px minmax(0, 1fr)",
            gap: 12,
            padding: "13px 0",
            borderBottom: "1px solid var(--mobil-line)",
            fontSize: 15,
          }}
        >
          <dt style={{ color: "var(--mobil-mute)" }}>Passkey</dt>
          <dd style={{ margin: 0, fontWeight: 500 }}>{passkeyLabel}</dd>
        </div>
      </dl>

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Darstellung</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
          {themeChoices.map((choice) => {
            const active = theme === choice.id;
            return (
              <button
                key={choice.id}
                type="button"
                aria-pressed={active}
                onClick={() => setTheme(choice.id)}
                style={{
                  height: 44,
                  borderRadius: 12,
                  border: active ? "1px solid var(--mobil-btn)" : "1px solid var(--mobil-line)",
                  background: active ? "var(--mobil-btn)" : "none",
                  color: active ? "var(--mobil-btnfg)" : "var(--mobil-ink)",
                  fontSize: 15,
                  fontWeight: 500,
                }}
              >
                {choice.label}
              </button>
            );
          })}
        </div>
      </div>

      {canInstallPwa && (
        <button
          type="button"
          onClick={onInstallPwa}
          style={{
            height: 48,
            borderRadius: 14,
            border: "1px solid var(--mobil-line)",
            background: "var(--mobil-soft)",
            fontSize: 16,
            fontWeight: 600,
          }}
        >
          Als App auf dem Startbildschirm installieren
        </button>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Meldungen</h2>
        <p style={{ margin: 0, color: "var(--mobil-mute)", fontSize: 14 }}>
          Push-Meldungen und Geräteverwaltung kommen mit dem nächsten Paket.
        </p>
      </div>

      <button
        type="button"
        disabled={offline || logoutBusy}
        onClick={onLogout}
        style={{
          flex: "none",
          height: 48,
          border: "1px solid var(--mobil-line)",
          borderRadius: 14,
          background: "none",
          fontSize: 16,
          fontWeight: 500,
          color: "var(--mobil-red)",
        }}
      >
        {logoutBusy ? "Melde ab …" : "Dieses Handy abmelden"}
      </button>
    </main>
  );
}
