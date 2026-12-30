/**
 * Abschnitt 5 in MobileAccessCard:
 * - Direkter Download der Android-APK (GitHub Releases) + SHA-256-Prüfsumme
 * - 100 % offline gerenderter Inline-SVG-QR-Code (umschaltbar: Android-APK vs. Web-App/PWA)
 * - Obtainium-Auto-Update-Konfiguration (1-Klick-Kopieren für Android-Updates ohne Play Store)
 */

import { useMemo, useState } from "react";
import { Check, Copy, Download, ExternalLink, QrCode, Smartphone } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { generateQrMatrix } from "@/lib/qrSvg";

export const ANDROID_APK_RELEASE_URL =
  "https://github.com/michaelbeatman/ARCHON-OS/releases/latest/download/archon-mobil.apk";
export const ANDROID_APK_SHA256_URL =
  "https://github.com/michaelbeatman/ARCHON-OS/releases/latest/download/archon-mobil.apk.sha256";
export const ANDROID_RELEASES_PAGE_URL =
  "https://github.com/michaelbeatman/ARCHON-OS/releases";
export const OBTAINIUM_URL = "https://obtainium.imranr.dev/";

const OBTAINIUM_IMPORT_JSON = JSON.stringify(
  {
    id: "de.archon.mobil",
    url: "https://github.com/michaelbeatman/ARCHON-OS",
    author: "michaelbeatman",
    name: "Archon Mobil",
    additionalSettings: JSON.stringify({
      apkFilterRegEx: "archon-mobil\\.apk$",
      includePrereleases: false,
    }),
  },
  null,
  2,
);

export interface AndroidApkSectionProps {
  /** Erste konfigurierte externe HTTPS-Origin (z. B. https://mein-pc.tail1234.ts.net). */
  mobileOrigin?: string | null;
  copiedId: string | null;
  onCopy: (id: string, value: string) => void;
}

function OfflineQrSvg({ value, label }: { value: string; label: string }) {
  const qr = useMemo(() => {
    try {
      return generateQrMatrix(value);
    } catch {
      return null;
    }
  }, [value]);

  if (!qr) return null;
  const quiet = 2;
  const total = qr.size + quiet * 2;

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${total} ${total}`}
      className="h-32 w-32 shrink-0 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-white p-1"
      shapeRendering="crispEdges"
    >
      <rect width={total} height={total} fill="#ffffff" />
      {qr.modules.map((row, r) =>
        row.map((dark, c) =>
          dark ? (
            <rect key={`${r}-${c}`} x={c + quiet} y={r + quiet} width={1} height={1} fill="#111827" />
          ) : null,
        ),
      )}
    </svg>
  );
}

export function AndroidApkSection({ mobileOrigin, copiedId, onCopy }: AndroidApkSectionProps) {
  const pwaUrl = mobileOrigin ? `${mobileOrigin.replace(/\/+$/, "")}/app/mobil` : "";
  const [qrMode, setQrMode] = useState<"apk" | "pwa">("apk");
  const activeMode = qrMode === "pwa" && !pwaUrl ? "apk" : qrMode;
  const qrTarget = activeMode === "pwa" ? pwaUrl : ANDROID_APK_RELEASE_URL;
  const isObtainiumCopied = copiedId === "obtainium-json";

  return (
    <section
      data-testid="android-apk-section"
      className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
          <QrCode className="h-3.5 w-3.5 shrink-0 text-[var(--ds-accent)]" />
          <span>5. Android-App (APK), QR-Code &amp; automatische Updates</span>
        </div>
        <Badge tone="neutral">Ohne Play Store</Badge>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <div className="flex flex-col items-center gap-1.5">
          <OfflineQrSvg
            value={qrTarget}
            label={
              activeMode === "pwa"
                ? `QR-Code für Archon Web-App (${pwaUrl})`
                : "QR-Code für den Download der Archon Android-APK"
            }
          />
          <div className="inline-flex rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setQrMode("apk")}
              className={`rounded px-2 py-0.5 font-medium transition cursor-pointer ${
                activeMode === "apk"
                  ? "bg-[var(--ds-accent)] text-white"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              APK
            </button>
            <button
              type="button"
              disabled={!pwaUrl}
              onClick={() => setQrMode("pwa")}
              title={pwaUrl ? `Web-App öffnen: ${pwaUrl}` : "Erst oben eine Tailscale-Adresse speichern"}
              className={`rounded px-2 py-0.5 font-medium transition ${
                !pwaUrl
                  ? "opacity-40 cursor-not-allowed text-[var(--text-muted)]"
                  : activeMode === "pwa"
                    ? "bg-[var(--ds-accent)] text-white cursor-pointer"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              }`}
            >
              Web-App
            </button>
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-2.5">
          <p className="text-xs leading-snug text-[var(--text-muted)]">
            QR-Code mit der Handy-Kamera scannen, um die Android-App direkt herunterzuladen — oder ohne APK direkt im
            Handy-Browser über deine Tailscale-Adresse (<code>/app/mobil</code>) als Web-App nutzen.
          </p>

          <div className="flex flex-wrap gap-1.5">
            <a
              href={ANDROID_APK_RELEASE_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--ds-accent)] px-2.5 py-1.5 text-xs font-semibold text-white transition hover:opacity-90"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span>Android-APK herunterladen</span>
            </a>
            <a
              href={ANDROID_APK_SHA256_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--ds-accent)]"
            >
              <span>SHA-256</span>
              <ExternalLink className="h-3 w-3 shrink-0 opacity-70" />
            </a>
            <a
              href={ANDROID_RELEASES_PAGE_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--ds-accent)]"
            >
              <span>Alle Releases</span>
              <ExternalLink className="h-3 w-3 shrink-0 opacity-70" />
            </a>
          </div>

          <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-2.5 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-primary)]">
                <Smartphone className="h-3.5 w-3.5 text-[var(--ds-accent)]" />
                <span>Automatische Updates mit Obtainium (0 €)</span>
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="xs"
                  variant="secondary"
                  onClick={() => onCopy("obtainium-json", OBTAINIUM_IMPORT_JSON)}
                  title="Obtainium-Import-JSON in die Zwischenablage kopieren"
                >
                  {isObtainiumCopied ? (
                    <Check className="h-3 w-3 text-[var(--status-success)]" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>{isObtainiumCopied ? "Kopiert" : "Obtainium-Import kopieren"}</span>
                </Button>
                <a
                  href={OBTAINIUM_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[var(--ds-accent)] underline"
                >
                  <span>Obtainium</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
            <p className="text-[11px] leading-snug text-[var(--text-muted)]">
              In Obtainium auf dem Handy <strong>Add App</strong> → <code>https://github.com/michaelbeatman/ARCHON-OS</code>{" "}
              (Filter <code>archon-mobil\.apk</code>) — neue Releases kommen dann automatisch aufs Handy.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
