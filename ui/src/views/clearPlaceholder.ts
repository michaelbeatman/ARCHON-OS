
/** Entfernt Capture-Platzhalter aus dem Zielcontainer (Elemente und Textknoten). */
export function clearPlaceholder(container: HTMLElement): void {
  [...container.childNodes].forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      if ((node.textContent || "").trim()) node.textContent = "";
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      if (!el.hasAttribute("data-archon-datalist") && !el.hasAttribute("data-agent-profiles-data")) {
        el.style.setProperty("display", "none", "important");
        el.setAttribute("aria-hidden", "true");
      }
    }
  });
}

/**
 * Legt einen eigenen Host direkt neben dem Original-Container an und blendet
 * das Original aus.
 *
 * Grund: Der Original-Container gehört React (aus dem generierten View-JSX).
 * Ein Portal hinein wird beim nächsten Re-Render weggeräumt — die Zeilen
 * erscheinen dann nie. Ein Geschwister-Host gehört React nicht und bleibt.
 */
export function ensureHost(container: HTMLElement): HTMLElement {
  const hostId = container.id + "-host";
  let host = document.getElementById(hostId) as HTMLElement | null;
  if (!host) {
    host = document.createElement("div");
    host.id = hostId;
    // Kein className vom Container übernehmen: dort hängen Höhen-/Overflow-
    // Klassen (h-full, overflow-y-auto), die den Host als Geschwister auf
    // Höhe 0 kollabieren lassen. Der Host bekommt eigenes, fließendes Layout.
    host.style.display = "block";
    host.style.width = "100%";
    host.style.height = "auto";
    host.style.overflow = "visible";
    host.setAttribute("data-archon-host", container.id);
    container.parentElement?.insertBefore(host, container.nextSibling);
  }
  container.style.display = "none";
  return host;
}
