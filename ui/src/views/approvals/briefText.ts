/** Auftragstext einer Aufgabe ohne die technischen Kopfzeilen, die Archon bei einer Weitergabe voranstellt. */
export function briefText(body: unknown): string {
  return typeof body === "string" ? body.replace(/^Delegation von @\S+ an @\S+:\s*/, "").replace(/^\[ISOLATION SCOPE[^\]]*\]\s*/, "").trim() : "";
}
