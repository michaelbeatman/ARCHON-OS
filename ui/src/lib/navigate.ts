/** Springt innerhalb der Oberfläche auf eine Adresse wie "/app/operations?tab=kanban". */
export function goTo(url: string): void {
  window.history.pushState(null, "", url);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

/** Öffnet einen Dialog der Shell (siehe DialogHost). */
export function openDialog(name: string, detail: Record<string, unknown> = {}): void {
  window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name, ...detail } }));
}
