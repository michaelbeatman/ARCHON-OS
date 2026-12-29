import { useEffect, useState } from "react";
import { useTheme, type ThemeMode } from "@/lib/theme";
import type {
  JarvisConfigUpdate,
  JarvisStatusResponse,
  MobilPasskeyStatus,
  MobilPushCategories,
  MobilPushStatusResponse,
} from "@/lib/mobil/aktionen";

interface MehrScreenProps {
  offline: boolean;
  passkeyStatus: MobilPasskeyStatus;
  jarvisStatus: JarvisStatusResponse | null;
  pushStatus: MobilPushStatusResponse | null;
  canInstallPwa: boolean;
  logoutBusy: boolean;
  onSaveJarvisConfig: (update: JarvisConfigUpdate) => Promise<void>;
  onEnablePush: () => Promise<void>;
  onTogglePushEnabled: (enabled: boolean) => Promise<void>;
  onTogglePushCategory: (key: keyof MobilPushCategories, on: boolean) => Promise<void>;
  onSendPushTest: () => Promise<void>;
  onRemovePushDevice: (deviceId: string) => Promise<void>;
  onInstallPwa: () => void;
  onLogout: () => void;
}

function connectionWay(hostname: string): string {
  const host = hostname.toLowerCase();
  if (host.endsWith(".ts.net")) return "Privates Netz (Tailscale)";
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") return "Lokal (localhost)";
  return host || "Direkt";
}

function formatEurDe(val: number): string {
  return `${val.toFixed(2).replace(".", ",")} €`;
}

function formatJarvisSummary(jarvisStatus: JarvisStatusResponse | null): string {
  if (!jarvisStatus) return "nicht angegeben";
  if (jarvisStatus.zero_egress_strict) return "Aus (strenger Datenschutz)";
  const spent = formatEurDe(jarvisStatus.budget?.spent_eur ?? 0);
  const limit = formatEurDe(jarvisStatus.budget?.limit_eur ?? 0.5);
  if (jarvisStatus.budget?.exhausted) {
    return `Tageslimit erreicht (${spent} von ${limit})`;
  }
  return `Über OpenRouter, heute ${spent} von ${limit}`;
}

export function MehrScreen({
  offline,
  passkeyStatus,
  jarvisStatus,
  pushStatus,
  canInstallPwa,
  logoutBusy,
  onSaveJarvisConfig,
  onEnablePush,
  onTogglePushEnabled,
  onTogglePushCategory,
  onSendPushTest,
  onRemovePushDevice,
  onInstallPwa,
  onLogout,
}: MehrScreenProps) {
  const { theme, setTheme } = useTheme();
  const hostname = typeof window !== "undefined" ? window.location.hostname : "";
  const host = typeof window !== "undefined" ? window.location.host : "";

  const [sttModel, setSttModel] = useState(jarvisStatus?.config?.stt_model || "openai/whisper-large-v3-turbo");
  const [chatModel, setChatModel] = useState(jarvisStatus?.config?.chat_model || "google/gemini-3.5-flash-lite");
  const [ttsModel, setTtsModel] = useState(jarvisStatus?.config?.tts_model || "google/gemini-3.8-flash-lite-tts");
  const [ttsEnabled, setTtsEnabled] = useState(jarvisStatus?.config?.tts_enabled ?? true);
  const [budgetEur, setBudgetEur] = useState(String(jarvisStatus?.config?.daily_budget_eur ?? 0.5));
  const [savingJarvis, setSavingJarvis] = useState(false);
  const [jarvisNotice, setJarvisNotice] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushNotice, setPushNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!jarvisStatus?.config) return;
    setSttModel(jarvisStatus.config.stt_model);
    setChatModel(jarvisStatus.config.chat_model);
    setTtsModel(jarvisStatus.config.tts_model);
    setTtsEnabled(jarvisStatus.config.tts_enabled);
    setBudgetEur(String(jarvisStatus.config.daily_budget_eur));
  }, [jarvisStatus]);

  const passkeyLabel = passkeyStatus.hasCredentials
    ? `Auf diesem Konto eingerichtet (${passkeyStatus.count})`
    : "Noch kein Passkey eingerichtet";

  const themeChoices: Array<{ id: ThemeMode; label: string }> = [
    { id: "light", label: "Hell" },
    { id: "dark", label: "Dunkel" },
    { id: "system", label: "System" },
  ];

  const handleSaveJarvis = async () => {
    setSavingJarvis(true);
    setJarvisNotice(null);
    try {
      const parsedBudget = Number(budgetEur.replace(",", "."));
      await onSaveJarvisConfig({
        stt_model: sttModel,
        chat_model: chatModel,
        tts_model: ttsModel,
        tts_enabled: ttsEnabled,
        daily_budget_eur: Number.isFinite(parsedBudget) ? parsedBudget : 0.5,
      });
      setJarvisNotice("Jarvis-Einstellungen gespeichert.");
    } catch (err) {
      setJarvisNotice(err instanceof Error ? err.message : "Speichern fehlgeschlagen.");
    } finally {
      setSavingJarvis(false);
    }
  };

  const sttChoices = jarvisStatus?.available_models?.stt || [
    { id: "openai/whisper-large-v3-turbo", label: "Whisper Large V3 Turbo", price_hint: "$0.00018/Min" },
  ];
  const chatChoices = jarvisStatus?.available_models?.chat || [
    { id: "google/gemini-3.5-flash-lite", label: "Gemini 3.5 Flash Lite", price_hint: "$0.30/$2.50 je 1M" },
  ];
  const ttsChoices = jarvisStatus?.available_models?.tts || [
    { id: "google/gemini-3.8-flash-lite-tts", label: "Gemini 3.8 Flash Lite TTS", price_hint: "$0.50/$6.00 je 1M" },
  ];

  const fieldStyle: React.CSSProperties = {
    height: 44,
    borderRadius: 12,
    border: "1px solid var(--mobil-line)",
    background: "var(--mobil-bg)",
    padding: "0 12px",
    fontSize: 14,
  };

  return (
    <main
      className="archon-mobil-scroll"
      style={{ padding: "28px 20px 20px", display: "flex", flexDirection: "column", gap: 26 }}
    >
      <header>
        <h1 style={{ margin: 0, fontSize: 32, lineHeight: 1.15, fontWeight: 700, letterSpacing: "-0.02em" }}>Mehr</h1>
        <p style={{ margin: 0, color: "var(--mobil-mute)", fontSize: 15 }}>
          {offline ? "Nicht verbunden" : "Verbunden"}. Jarvis: {formatJarvisSummary(jarvisStatus)}
        </p>
      </header>

      <div style={{ borderTop: "1px solid var(--mobil-line)" }}>
      <details className="archon-mobil-fach">
        <summary>
          <span style={{ display: "block", fontWeight: 600 }}>Jarvis</span>
          <span style={{ display: "block", fontSize: 14, color: "var(--mobil-mute)" }}>Stimme, Modelle, Tagesbudget</span>
        </summary>
        <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingBottom: 14 }}>

        <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 40 }}>
          <span>Sprachausgabe</span>
          <input
            type="checkbox"
            checked={ttsEnabled}
            onChange={(e) => setTtsEnabled(e.target.checked)}
            className="archon-mobil-schalter"
          />
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 14 }}>
          <span style={{ color: "var(--mobil-mute)" }}>Spracherkennung (STT)</span>
          <select value={sttModel} onChange={(e) => setSttModel(e.target.value)} style={fieldStyle}>
            {sttChoices.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} ({m.price_hint})
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 14 }}>
          <span style={{ color: "var(--mobil-mute)" }}>Modell mit Werkzeugen</span>
          <select value={chatModel} onChange={(e) => setChatModel(e.target.value)} style={fieldStyle}>
            {chatChoices.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} ({m.price_hint})
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 14 }}>
          <span style={{ color: "var(--mobil-mute)" }}>Stimme (TTS)</span>
          <select value={ttsModel} onChange={(e) => setTtsModel(e.target.value)} style={fieldStyle}>
            {ttsChoices.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} ({m.price_hint})
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 14 }}>
          <span style={{ color: "var(--mobil-mute)" }}>Tagesbudget (€/Tag)</span>
          <input
            type="number"
            min="0"
            max="50"
            step="0.10"
            value={budgetEur}
            onChange={(e) => setBudgetEur(e.target.value)}
            style={fieldStyle}
          />
        </label>

        <button
          type="button"
          disabled={offline || savingJarvis}
          onClick={() => void handleSaveJarvis()}
          style={{
            height: 44,
            borderRadius: 12,
            border: "1px solid var(--mobil-line)",
            background: "var(--mobil-soft)",
            fontSize: 15,
            fontWeight: 600,
          }}
        >
          {savingJarvis ? "Speichere …" : "Jarvis-Einstellungen speichern"}
        </button>

        {jarvisNotice && (
          <p style={{ margin: 0, fontSize: 13, color: "var(--mobil-mute)" }}>{jarvisNotice}</p>
        )}
        </div>
      </details>
      <details className="archon-mobil-fach">
        <summary>
          <span style={{ display: "block", fontWeight: 600 }}>Darstellung</span>
          <span style={{ display: "block", fontSize: 14, color: "var(--mobil-mute)" }}>{themeChoices.find((c) => c.id === theme)?.label}</span>
        </summary>
        <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingBottom: 14 }}>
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
      </details>
      <details className="archon-mobil-fach">
        <summary>
          <span style={{ display: "block", fontWeight: 600 }}>Geräte</span>
          <span style={{ display: "block", fontSize: 14, color: "var(--mobil-mute)" }}>{pushStatus?.devices?.length ? `${pushStatus.devices.length} für Meldungen` : "Noch keins für Meldungen"}</span>
        </summary>
        <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingBottom: 14 }}>
          {pushStatus?.devices && pushStatus.devices.length > 0 ? (
            <ul style={{ listStyle: "none", margin: 0, padding: 0, borderTop: "1px solid var(--mobil-line)" }}>
              {pushStatus.devices.map((dev) => (
                <li
                  key={dev.device_id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    padding: "12px 0",
                    borderBottom: "1px solid var(--mobil-line)",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 15, fontWeight: 500 }}>
                      {dev.device_label}
                      {dev.is_current ? " (dieses Gerät)" : ""}
                    </div>
                    <div style={{ fontSize: 12, color: "var(--mobil-mute)", overflowWrap: "anywhere" }}>
                      {dev.endpoint_host || "Web Push"}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={offline || pushBusy}
                    onClick={() => {
                      setPushBusy(true);
                      setPushNotice(null);
                      void onRemovePushDevice(dev.device_id)
                        .then(() => setPushNotice(`„${dev.device_label}“ wurde abgemeldet.`))
                        .catch((err) => setPushNotice(err instanceof Error ? err.message : "Abmelden fehlgeschlagen."))
                        .finally(() => setPushBusy(false));
                    }}
                    style={{
                      flex: "none",
                      height: 36,
                      padding: "0 12px",
                      borderRadius: 10,
                      border: "1px solid var(--mobil-line)",
                      background: "none",
                      fontSize: 13,
                      fontWeight: 500,
                      color: "var(--mobil-red)",
                    }}
                  >
                    Abmelden
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p style={{ margin: 0, fontSize: 13, color: "var(--mobil-mute)" }}>
              Noch kein Gerät für Push-Meldungen registriert.
            </p>
          )}
        </div>
      </details>
      <details className="archon-mobil-fach">
        <summary>
          <span style={{ display: "block", fontWeight: 600 }}>Verbindung</span>
          <span style={{ display: "block", fontSize: 14, color: "var(--mobil-mute)" }}>{connectionWay(hostname)}</span>
        </summary>
        <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingBottom: 14 }}>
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
          <dt style={{ color: "var(--mobil-mute)" }}>Jarvis</dt>
          <dd style={{ margin: 0, fontWeight: 500 }}>{formatJarvisSummary(jarvisStatus)}</dd>
        </div>
      </dl>
        </div>
      </details>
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
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Melden bei</h2>

        {pushStatus?.zero_egress_strict ? (
          <div
            role="status"
            style={{
              padding: "12px 14px",
              borderRadius: 12,
              background: "var(--mobil-warnbg)",
              color: "var(--mobil-warn)",
              fontSize: 14,
              fontWeight: 500,
            }}
          >
            {pushStatus.zero_egress_reason ||
              "Strenger Datenschutz (zero_egress_strict) ist aktiv. Push-Meldungen bleiben ausgeschaltet."}
          </div>
        ) : (
          <>
            <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 48 }}>
              <span>Push-Meldungen aktiv</span>
              <input
                type="checkbox"
                checked={Boolean(pushStatus?.user_enabled)}
                disabled={offline || pushBusy || !pushStatus}
                onChange={(e) => {
                  setPushBusy(true);
                  setPushNotice(null);
                  void onTogglePushEnabled(e.target.checked)
                    .catch((err) => setPushNotice(err instanceof Error ? err.message : "Speichern fehlgeschlagen."))
                    .finally(() => setPushBusy(false));
                }}
                className="archon-mobil-schalter"
              />
            </label>

            {(
              [
                { key: "approvals", label: "Freigaben, die auf mich warten" },
                { key: "videos", label: "Fertige Videos" },
                { key: "budget", label: "Budget fast aufgebraucht" },
                { key: "agent_blocked", label: "Agent kommt nicht weiter" },
              ] as Array<{ key: keyof MobilPushCategories; label: string }>
            ).map((entry) => (
              <label
                key={entry.key}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  minHeight: 48,
                }}
              >
                <span>{entry.label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(pushStatus?.categories?.[entry.key])}
                  disabled={offline || pushBusy || !pushStatus}
                  onChange={(e) => {
                    setPushBusy(true);
                    setPushNotice(null);
                    void onTogglePushCategory(entry.key, e.target.checked)
                      .catch((err) => setPushNotice(err instanceof Error ? err.message : "Speichern fehlgeschlagen."))
                      .finally(() => setPushBusy(false));
                  }}
                  className="archon-mobil-schalter"
                />
              </label>
            ))}

            {pushStatus?.quiet_hours_active && (
              <p style={{ margin: 0, fontSize: 13, color: "var(--mobil-mute)" }}>
                Ruhezeit ist gerade aktiv. Nicht-kritische Meldungen werden zurückgehalten.
              </p>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, marginTop: 4 }}>
              <button
                type="button"
                disabled={offline || pushBusy || !pushStatus?.public_key}
                onClick={() => {
                  setPushBusy(true);
                  setPushNotice(null);
                  void onEnablePush()
                    .then(() => setPushNotice("Dieses Gerät ist für Meldungen angemeldet."))
                    .catch((err) => setPushNotice(err instanceof Error ? err.message : "Aktivierung fehlgeschlagen."))
                    .finally(() => setPushBusy(false));
                }}
                style={{
                  height: 44,
                  borderRadius: 12,
                  border: "1px solid var(--mobil-line)",
                  background: "var(--mobil-soft)",
                  fontSize: 14,
                  fontWeight: 600,
                }}
              >
                Push aktivieren
              </button>

              <button
                type="button"
                disabled={offline || pushBusy || !pushStatus?.devices?.length}
                onClick={() => {
                  setPushBusy(true);
                  setPushNotice(null);
                  void onSendPushTest()
                    .then(() => setPushNotice("Testmeldung gesendet."))
                    .catch((err) => setPushNotice(err instanceof Error ? err.message : "Testmeldung fehlgeschlagen."))
                    .finally(() => setPushBusy(false));
                }}
                style={{
                  height: 44,
                  borderRadius: 12,
                  border: "1px solid var(--mobil-line)",
                  background: "none",
                  fontSize: 14,
                  fontWeight: 600,
                }}
              >
                Testmeldung senden
              </button>
            </div>
          </>
        )}

        {pushNotice && (
          <p style={{ margin: 0, fontSize: 13, color: "var(--mobil-mute)" }}>{pushNotice}</p>
        )}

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
