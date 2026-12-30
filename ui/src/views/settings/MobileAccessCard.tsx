/* Wiederverwendbare Karte für den sicheren mobilen Zugang über Tailscale Serve.
 *
 * Wird sowohl in Einstellungen → Auth & Passkey als auch kompakt im Setup-Wizard
 * eingesetzt. Bezieht seinen Live-Status über GET/PUT /api/auth/passkey/mobile-access.
 * Keine Secrets oder .env-Inhalte werden gelesen oder geschrieben.
 */

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import {
  Badge,
  Banner,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  FormField,
  Input,
} from "@/components/ui";
import { apiFetch } from "@/lib/api";
import {
  PASSKEY_MOBILE_ACCESS_API,
  toSettingsError,
  type MobileAccessPayload,
  type MobileAccessStatus,
  type SettingsError,
} from "./shared";
import { AndroidApkSection } from "./AndroidApkSection";

const DOWNLOAD_LINKS = [
  { label: "Windows", href: "https://tailscale.com/download/windows" },
  { label: "macOS / Linux", href: "https://tailscale.com/download" },
  { label: "Android (Play Store)", href: "https://play.google.com/store/apps/details?id=com.tailscale.ipn" },
  { label: "iOS (App Store)", href: "https://apps.apple.com/app/tailscale/id1470499037" },
] as const;

const ADMIN_DNS_URL = "https://login.tailscale.com/admin/dns";

const COMMANDS = [
  {
    id: "serve",
    label: "Freigabe starten (macOS / Linux / PATH)",
    cmd: "tailscale serve --bg 8501",
  },
  {
    id: "serve-win",
    label: "Freigabe starten (Windows-Vollpfad)",
    cmd: '& "C:\\Program Files\\Tailscale\\tailscale.exe" serve --bg 8501',
  },
  {
    id: "status",
    label: "Aktuelle Freigabe prüfen",
    cmd: "tailscale serve status",
  },
] as const;

function parseListInput(raw: string): string[] {
  return raw
    .split(/[,\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function CopyButton({ value, id, copiedId, onCopy }: {
  value: string;
  id: string;
  copiedId: string | null;
  onCopy: (id: string, value: string) => void;
}) {
  const isCopied = copiedId === id;
  return (
    <Button
      type="button"
      size="xs"
      variant="ghost"
      onClick={() => onCopy(id, value)}
      title="In die Zwischenablage kopieren"
      className="shrink-0"
    >
      {isCopied ? <Check className="h-3 w-3 text-[var(--status-success)]" /> : <Copy className="h-3 w-3" />}
      <span>{isCopied ? "Kopiert" : "Kopieren"}</span>
    </Button>
  );
}

export function MobileAccessCard({ compact = false }: { compact?: boolean }) {
  const [status, setStatus] = useState<MobileAccessStatus | null>(null);
  const [originsInput, setOriginsInput] = useState("");
  const [proxiesInput, setProxiesInput] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<SettingsError | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const applyStatus = useCallback((data: MobileAccessStatus) => {
    setStatus(data);
    setOriginsInput((data.mobile_origins ?? []).join(", "));
    setProxiesInput((data.trusted_proxies ?? []).join(", "));
  }, []);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await apiFetch<MobileAccessStatus>(PASSKEY_MOBILE_ACCESS_API);
      applyStatus(data);
    } catch (err) {
      setError(toSettingsError(err, "Status für mobilen Zugang konnte nicht geladen werden."));
    } finally {
      setIsLoading(false);
    }
  }, [applyStatus]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCopy = (id: string, value: string) => {
    const clipboard = typeof navigator !== "undefined" ? navigator.clipboard : undefined;
    if (clipboard?.writeText) {
      void clipboard.writeText(value).then(() => {
        setCopiedId(id);
        window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
      });
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    setError(null);
    setSavedMessage(null);
    const payload: MobileAccessPayload = {
      mobile_origins: parseListInput(originsInput),
      trusted_proxies: parseListInput(proxiesInput),
    };
    try {
      const data = await apiFetch<MobileAccessStatus>(PASSKEY_MOBILE_ACCESS_API, {
        method: "PUT",
        body: payload,
      });
      applyStatus(data);
      setSavedMessage(
        data.auth_forced
          ? "Adresse gespeichert. Die Anmeldung wird ab sofort automatisch erzwungen."
          : "Einstellungen für den mobilen Zugang gespeichert.",
      );
    } catch (err) {
      setError(toSettingsError(err, "Mobile Zugangsdaten konnten nicht gespeichert werden."));
    } finally {
      setIsSaving(false);
    }
  };

  const tailscaleDetected = Boolean(status?.tailscale_installed);
  const allowedIdentities = status?.allowed_identities ?? [];
  const envSnippet =
    status?.env_snippet ||
    "ARCHON_BIND_IP=127.0.0.1\nARCHON_DOMAIN=\nARCHON_PASSKEY_ORIGINS=http://localhost:8501\nARCHON_TRUSTED_PROXIES=";
  const isReadDenied = error?.status === 401 || error?.status === 403;

  return (
    <Card
      id="settings-mobile-access"
      data-testid="mobile-access-card"
      className={compact ? "border-[var(--border-subtle)] bg-[var(--surface-subtle)]" : undefined}
    >
      <CardHeader className={compact ? "px-3.5 py-2.5" : undefined}>
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-1.5 text-xs ">
            <Smartphone className="h-3.5 w-3.5 shrink-0 text-[var(--ds-accent)]" />
            <span>Sicherer mobiler Zugang (Tailscale Serve)</span>
          </CardTitle>
          <CardDescription className="mt-0.5 max-w-2xl text-xs leading-snug">
            Greife verschlüsselt vom Handy auf Archon OS zu — ohne Portfreigabe im Router und mit Passkey-Schutz.
          </CardDescription>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {!isLoading && !isReadDenied && (
            <Badge tone={tailscaleDetected ? "success" : "warning"}>
              {tailscaleDetected ? "Tailscale erkannt" : "Tailscale nicht gefunden"}
            </Badge>
          )}
          <Button
            type="button"
            size="xs"
            variant="ghost"
            disabled={isLoading}
            onClick={() => void load()}
          >
            <RefreshCw className={`h-3 w-3 ${isLoading ? "animate-spin" : ""}`} />
            <span>Aktualisieren</span>
          </Button>
        </div>
      </CardHeader>

      <div className={compact ? "space-y-3 p-3.5" : "space-y-4 p-4"}>
        {/* 1. Software-Bezug */}
        <section className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3">
          <div className="text-xs font-bold  text-[var(--text-primary)]">
            1. Software beziehen &amp; HTTPS aktivieren
          </div>
          <p className="text-xs leading-snug text-[var(--text-muted)]">
            Installiere Tailscale auf diesem Rechner und auf deinem Handy. Melde beide Geräte im selben Tailscale-Konto an.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {DOWNLOAD_LINKS.map((link) => (
              <a
                key={link.label}
                href={link.href}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--ds-accent)] hover:text-[var(--ds-accent)]"
              >
                <span>{link.label}</span>
                <ExternalLink className="h-3 w-3 shrink-0 opacity-70" />
              </a>
            ))}
          </div>
          <p className="text-xs leading-snug text-[var(--text-muted)]">
            Aktiviere danach{" "}
            <a
              href={ADMIN_DNS_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 font-semibold text-[var(--ds-accent)] underline"
            >
              <span>MagicDNS &amp; HTTPS-Zertifikate</span>
              <ExternalLink className="h-3 w-3 shrink-0" />
            </a>{" "}
            in deiner Tailscale-Verwaltung (erforderlich für Handy-Passkeys).
          </p>
        </section>

        {/* 2. Freigabe-Befehl */}
        <section className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3">
          <div className="text-xs font-bold  text-[var(--text-primary)]">
            2. Privaten HTTPS-Zugang freigeben
          </div>
          <div className="space-y-1.5">
            {COMMANDS.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2.5 py-1.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] text-[var(--text-muted)]">{entry.label}</div>
                  <code className="block break-all font-mono text-xs text-[var(--text-primary)]">
                    {entry.cmd}
                  </code>
                </div>
                <CopyButton value={entry.cmd} id={entry.id} copiedId={copiedId} onCopy={handleCopy} />
              </div>
            ))}
          </div>
          <div className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-2.5 py-2 text-xs leading-snug text-[var(--status-warning)]">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              <strong>Niemals <code>tailscale funnel</code> verwenden.</strong> Funnel würde Archon öffentlich im Internet erreichbar machen. Nutze ausschließlich <code>tailscale serve</code> (nur in deinem privaten Tailnet).
            </span>
          </div>
        </section>

        {/* 3. Konfiguration in Archon */}
        <section className="space-y-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3">
          <div className="text-xs font-bold  text-[var(--text-primary)]">
            3. Private Adresse in Archon eintragen
          </div>

          {error && (
            <Banner
              tone={isReadDenied ? "warning" : "danger"}
              title={
                isReadDenied
                  ? "Admin-Berechtigung erforderlich"
                  : "Fehler bei der mobilen Zugangskonfiguration"
              }
            >
              <p className="text-xs leading-snug opacity-90">{error.message}</p>
            </Banner>
          )}

          {savedMessage && (
            <Banner tone="success" title={savedMessage} onDismiss={() => setSavedMessage(null)} />
          )}

          {!isReadDenied && (
            <>
              <div className={compact ? "grid gap-2.5 sm:grid-cols-2" : "space-y-2.5"}>
                <FormField
                  label="Private Tailscale-Adresse (HTTPS)"
                  htmlFor="mobile-access-origins"
                  hint="Beispiel: https://mein-pc.tail1234.ts.net (ohne Pfad am Ende)."
                >
                  <Input
                    id="mobile-access-origins"
                    value={originsInput}
                    disabled={isLoading || isSaving}
                    placeholder="https://mein-pc.tail1234.ts.net"
                    className=""
                    onChange={(e) => setOriginsInput(e.target.value)}
                  />
                </FormField>

                <FormField
                  label="Docker-Proxy-IPs (optional)"
                  htmlFor="mobile-access-proxies"
                  hint="Nur nötig im Docker-Betrieb, z. B. 172.17.0.1."
                >
                  <Input
                    id="mobile-access-proxies"
                    value={proxiesInput}
                    disabled={isLoading || isSaving}
                    placeholder="172.17.0.1"
                    className=""
                    onChange={(e) => setProxiesInput(e.target.value)}
                  />
                </FormField>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  disabled={isLoading || isSaving}
                  onClick={() => void handleSave()}
                >
                  {isSaving ? "Speichere…" : "Speichern"}
                </Button>
                <span className="text-[11px] text-[var(--text-muted)]">
                  Wird in <code>config/passkey_hitl.json</code> gespeichert (<code>.env</code> bleibt unverändert).
                </span>
              </div>

              <div className="space-y-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                    .env-Snippet für Docker-/Server-Betrieb
                  </span>
                  <CopyButton
                    value={envSnippet}
                    id="env-snippet"
                    copiedId={copiedId}
                    onCopy={handleCopy}
                  />
                </div>
                <pre className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-[var(--text-primary)]">
                  {envSnippet}
                </pre>
              </div>
            </>
          )}
        </section>

        {/* 4. Status */}
        {!isReadDenied && (
          <section className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold  text-[var(--text-primary)]">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--status-success)]" />
                <span>4. Aktueller Status</span>
              </div>
              <Badge tone={status?.auth_forced ? "warning" : "neutral"}>
                {status?.auth_forced ? "Anmeldung erzwungen" : "Nur lokal"}
              </Badge>
            </div>

            {allowedIdentities.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                {isLoading ? "Lade erlaubte Adressen…" : "Noch keine Passkey-Adressen geladen."}
              </p>
            ) : (
              <ul className="space-y-1">
                {allowedIdentities.map((entry) => (
                  <li
                    key={`${entry.rp_id}|${entry.origin}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-xs)] border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2.5 py-1 text-xs"
                  >
                    <code className="break-all font-mono text-[var(--text-primary)]">{entry.origin}</code>
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">
                      RP-ID: {entry.rp_id}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <p className="text-xs leading-snug text-[var(--text-muted)]">
              {status?.auth_forced
                ? "Weil mindestens eine Adresse außerhalb von localhost erlaubt ist, wird die Anmeldung automatisch erzwungen — auch wenn der Einzelplatz-Modus aktiv war."
                : "Sobald du eine Adresse außerhalb von localhost speicherst, erzwingt Archon OS automatisch die Anmeldung."}
            </p>
            {status?.env_origins_configured && (
              <p className="text-[11px] text-[var(--text-muted)]">
                Hinweis: Adressen aus der Umgebungsvariable <code>ARCHON_PASSKEY_ORIGINS</code> bleiben zusätzlich Teil der Allowlist.
              </p>
            )}
          </section>
        )}

        {/* 5. Android-App (APK), QR-Code & Obtainium */}
        <AndroidApkSection
          mobileOrigin={
            (status?.mobile_origins ?? []).find((o) => o.startsWith("https://")) ??
            allowedIdentities.find((e) => e.origin.startsWith("https://"))?.origin ??
            null
          }
          copiedId={copiedId}
          onCopy={handleCopy}
        />
      </div>
    </Card>
  );
}
