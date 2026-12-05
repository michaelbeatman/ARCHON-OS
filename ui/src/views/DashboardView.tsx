/**
 * Dashboard — 1:1-Kopie des klassischen Markups.
 *
 * Das HTML stammt unverändert aus `#view-mission-control` der klassischen UI
 * (extrahiert am 03.12.2026) und wird mit denselben Klassen gerendert. Die
 * klassischen Stylesheets (tailwind.generated, custom, design_system_v2,
 * themes) sind in `ui/index.html` eingebunden — dadurch ergibt sich identische
 * Optik ohne Nachbau.
 *
 * Interaktion/Telemetrie wird in einem eigenen Schritt angebunden; hier geht es
 * ausschließlich um deckungsgleiche Darstellung.
 */
import dashboardHtml from "./classic/dashboard.html?raw";

export function DashboardView() {
  // Root-Klasse "hidden" darf nicht mitkommen, sonst bleibt die Ansicht unsichtbar.
  const html = dashboardHtml
    .replace(/^<div id="view-mission-control"[^>]*>/, (m) => m.replace(/\bhidden\b/g, ""))
    .replace(/class="([^"]*)\bhidden\b([^"]*)"/, 'class="$1$2"');

  return (
    <div
      style={{ height: "100%", minHeight: 0, overflow: "hidden", display: "flex", flexDirection: "column" }}
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
