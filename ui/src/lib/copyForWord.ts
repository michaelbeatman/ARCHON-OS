/** Kopiert einen dargestellten Bereich mit Überschriften, Listen und Tabellen, damit Word sie übernimmt. */
export async function copyForWord(element: HTMLElement | null): Promise<boolean> {
  if (!element) return false;
  const clone = element.cloneNode(true) as HTMLElement;
  for (const node of [clone, ...clone.querySelectorAll<HTMLElement>("*")]) {
    node.removeAttribute("class");
    node.removeAttribute("style");
    if (node.tagName === "TABLE") node.setAttribute("border", "1");
  }
  clone.querySelectorAll("button, svg").forEach((node) => node.remove());
  const html = `<html><body style="font-family:Calibri,Arial,sans-serif;font-size:11pt">${clone.innerHTML}</body></html>`;
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob([element.innerText], { type: "text/plain" }),
      }),
    ]);
    return true;
  } catch {
    return false;
  }
}
