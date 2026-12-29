/** Funde für die Radar-Liste: Zeit lesen, Alarmwörter finden, fast Gleiches zusammenfassen. */

export interface FindingLike {
  id?: string;
  title?: string;
  target_id?: unknown;
  detected_at?: string;
  is_priority?: boolean;
}

export interface FindingGroup<T> {
  lead: T;
  all: T[];
}

/** „29.12.2026 15:24“ → Millisekunden; 0, wenn unlesbar. */
export function detectedMillis(value: string | undefined | null): number {
  const hit = /^(\d{2})\.(\d{2})\.(\d{4})(?: (\d{2}):(\d{2}))?/.exec(String(value ?? "").trim());
  if (!hit) return Date.parse(String(value ?? "")) || 0;
  return new Date(+hit[3]!, +hit[2]! - 1, +hit[1]!, +(hit[4] ?? 0), +(hit[5] ?? 0)).getTime();
}

const words = (title: string) =>
  new Set(
    title
      .toLowerCase()
      .replace(/\s+[-–|]\s+[^-–|]{2,40}$/, "")
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length > 2),
  );

/** Anteil gemeinsamer Wörter zweier Überschriften, 0 bis 1. */
export function similarity(a: string, b: string): number {
  const left = words(a);
  const right = words(b);
  if (left.size < 3 || right.size < 3) return 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  return shared / (left.size + right.size - shared);
}

export function groupFindings<T extends FindingLike>(findings: T[]): FindingGroup<T>[] {
  const groups: FindingGroup<T>[] = [];
  for (const finding of findings) {
    const match = groups.find((g) => similarity(g.lead.title ?? "", finding.title ?? "") >= 0.6);
    if (match) match.all.push(finding);
    else groups.push({ lead: finding, all: [finding] });
  }
  return groups;
}

export function isAlarm(finding: FindingLike, keywords: readonly string[]): boolean {
  if (finding.is_priority) return true;
  const title = (finding.title ?? "").toLowerCase();
  return keywords.some((k) => k.trim() !== "" && title.includes(k.trim().toLowerCase()));
}

export function dayLabel(millis: number, now: number = Date.now()): string {
  if (!millis) return "Ohne Datum";
  const day = (value: number) => new Date(new Date(value).toDateString()).getTime();
  const diff = Math.round((day(now) - day(millis)) / 86_400_000);
  if (diff <= 0) return "Heute";
  if (diff === 1) return "Gestern";
  return "Älter";
}
