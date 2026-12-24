import { Banner } from "@/components/ui";

/**
 * AdminGateHint — DS-3: ehemals eigenes Panel, jetzt dünner Fach-Wrapper
 * über dem zentralen Banner (503-=Admin-Gate, 403=Viewer, 401=keine Session).
 * Generische Hinweis-Banner laufen direkt über `Banner` aus @/components/ui.
 */
export function AdminGateHint({ status, message }: { status: number; message: string }) {
  const reason =
    status === 503
      ? "Für diesen Bereich ist eine Admin-Session erforderlich (der Server antwortet ohne Admin-Rechte mit 503)."
      : status === 403
        ? "Diese Session hat nur Viewer-Rechte. Schreibende Aktionen und geschützte Dateien sind gesperrt."
        : "Für diesen Bereich fehlt eine gültige Anmeldung (401).";

  return (
    <Banner tone="warning" title={`Zugriff eingeschränkt (HTTP ${status})`} description={reason}>
      <p className="break-words font-mono font-sans! text-xs">{message}</p>
    </Banner>
  );
}
