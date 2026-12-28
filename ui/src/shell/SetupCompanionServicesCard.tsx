import { useCallback, useEffect, useState } from "react";
import { Badge, Button } from "@/components/ui";

interface CompanionService {
  id: string;
  name: string;
  license: string;
  optional: boolean;
  installed: boolean;
  running: boolean;
  binary: string;
  download_url: string;
}

interface InstallFeedback {
  status: "idle" | "installing" | "ok" | "manual" | "error";
  message?: string;
  url?: string;
}

/**
 * M127 Desktop-Begleitdienste: zeigt echten Status für Ollama, Hermes und
 * optional OmniRoute und lädt sie per 1-Klick über /api/onboarding/services-install nach.
 */
export function SetupCompanionServicesCard({ lang }: { lang: "de" | "en" }) {
  const [services, setServices] = useState<CompanionService[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<Record<string, InstallFeedback>>({});

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/onboarding/services-status", { headers: { Accept: "application/json" } });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data?.services)) setServices(data.services);
    } catch {
      // Offline / nicht berechtigt: ruhig leer lassen
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const installService = async (svc: CompanionService) => {
    setFeedback((prev) => ({
      ...prev,
      [svc.id]: { status: "installing", message: lang === "de" ? "Installiere …" : "Installing…" },
    }));
    try {
      const res = await fetch("/api/onboarding/services-install", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ service: svc.id }),
      });
      const data = await res.json();
      if (data?.status === "installed" || data?.status === "already_installed") {
        setFeedback((prev) => ({
          ...prev,
          [svc.id]: { status: "ok", message: lang === "de" ? "Installiert" : "Installed" },
        }));
        await loadStatus();
      } else if (data?.status === "manual_download") {
        setFeedback((prev) => ({
          ...prev,
          [svc.id]: {
            status: "manual",
            message: String(data?.message || "Manueller Download erforderlich"),
            url: String(data?.download_url || svc.download_url),
          },
        }));
      } else {
        setFeedback((prev) => ({
          ...prev,
          [svc.id]: { status: "error", message: String(data?.error || data?.detail || "Installation fehlgeschlagen") },
        }));
      }
    } catch {
      setFeedback((prev) => ({
        ...prev,
        [svc.id]: { status: "error", message: lang === "de" ? "Netzwerkfehler" : "Network error" },
      }));
    }
  };

  if (!loading && services.length === 0) return null;

  return (
    <div
      data-testid="setup.companion-services"
      className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold text-[var(--text-primary)]">
            {lang === "de" ? "Lokale Begleitdienste nachladen (Desktop)" : "Install Local Companion Services"}
          </h4>
          <p className="text-[11px] text-[var(--text-muted)]">
            {lang === "de"
              ? "Ollama für lokale Modelle, Hermes Agent für autonome Aufgaben und optional OmniRoute."
              : "Ollama for local models, Hermes Agent for autonomous tasks, and optional OmniRoute."}
          </p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={() => void loadStatus()} disabled={loading}>
          {lang === "de" ? "Aktualisieren" : "Refresh"}
        </Button>
      </div>

      <div className="space-y-2">
        {services.map((svc) => {
          const fb = feedback[svc.id];
          const tone = svc.running ? "success" : svc.installed ? "info" : "neutral";
          const statusLabel = svc.running
            ? lang === "de" ? "Läuft" : "Running"
            : svc.installed
              ? lang === "de" ? "Installiert" : "Installed"
              : lang === "de" ? "Fehlt" : "Not installed";

          return (
            <div
              key={svc.id}
              data-testid={`setup.service.${svc.id}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] px-2.5 py-2"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">{svc.name}</span>
                  <Badge tone={tone}>{statusLabel}</Badge>
                  <Badge tone="neutral">{svc.license}</Badge>
                  {svc.optional && <Badge tone="neutral">Optional</Badge>}
                </div>
                {fb?.message && (
                  <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    {fb.message}{" "}
                    {fb.url && (
                      <a href={fb.url} target="_blank" rel="noreferrer" className="underline">
                        Download
                      </a>
                    )}
                  </p>
                )}
              </div>
              {!svc.installed && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={fb?.status === "installing"}
                  onClick={() => void installService(svc)}
                >
                  {fb?.status === "installing"
                    ? lang === "de" ? "Lädt …" : "Installing…"
                    : lang === "de" ? "Nachladen" : "Install"}
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
