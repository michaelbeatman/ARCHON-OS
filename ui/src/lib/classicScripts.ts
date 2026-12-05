/**
 * Lädt ein Classic-Modul on-demand in /app.
 *
 * WICHTIG: Nicht per <script src>! Im React-Build feuern dynamisch injizierte
 * Script-Elemente weder onload noch onerror und starten sichtbar keinen
 * Netzwerk-Request (das Element lebt aber im Dokument; fetch() derselben URL
 * funktioniert). Ursache ungeklärt — deshalb: Code per fetch holen und im
 * globalen Scope auswerten ((0, eval) ⇒ keine Closure-Verschmutzung).
 * Idempotent über ein Set der bereits geladenen URLs.
 */
const geladen = new Set<string>();

export async function scriptLaden(src: string): Promise<void> {
  const url = new URL(src, window.location.href).href;
  if (geladen.has(url)) return;
  geladen.add(url);
  const code = await (await fetch(src)).text();
  (0, eval)(code);
}
