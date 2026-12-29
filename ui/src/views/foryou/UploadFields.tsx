import type { UploadMeta } from "@/lib/api/forYou";

const FIELD =
  "w-full rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-page)] px-3 py-2 text-sm font-normal text-[var(--ds-text-primary)] focus:outline-2 focus:outline-[var(--ds-text-primary)]";
const LABEL = "block space-y-1 text-sm font-semibold text-[var(--ds-text-primary)]";

/** Endabnahme: Titel, Beschreibung und Hashtags genau so, wie sie bei YouTube ankommen. */
export function UploadFields({ value, onChange }: { value: UploadMeta; onChange: (next: UploadMeta) => void }) {
  return (
    <section
      className="space-y-3 rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-4"
      data-testid="upload-fields"
    >
      <h3 className="text-[14px] font-semibold text-[var(--ds-text-primary)]">Angaben für YouTube</h3>
      <label className={LABEL}>
        <span className="flex justify-between gap-2">
          Titel
          <span className="font-normal text-[var(--ds-text-muted)]">{value.title.length} von 100</span>
        </span>
        <input className={FIELD} maxLength={100} value={value.title} onChange={(e) => onChange({ ...value, title: e.target.value })} />
      </label>
      <label className={LABEL}>
        <span>Beschreibung</span>
        <textarea
          className={FIELD}
          rows={5}
          maxLength={4500}
          value={value.description}
          onChange={(e) => onChange({ ...value, description: e.target.value })}
        />
      </label>
      <label className={LABEL}>
        <span>Hashtags</span>
        <input className={FIELD} maxLength={480} value={value.hashtags} onChange={(e) => onChange({ ...value, hashtags: e.target.value })} />
      </label>
      <label className="flex items-start gap-2 text-sm leading-relaxed text-[var(--ds-text-primary)]">
        <input
          type="checkbox"
          className="mt-1 h-4 w-4 shrink-0 accent-[var(--ds-text-primary)]"
          checked={value.enabled}
          onChange={(e) => onChange({ ...value, enabled: e.target.checked })}
        />
        <span>
          Nach der Abnahme privat auf YouTube hochladen
          <span className="block text-[var(--ds-text-secondary)]">Nur du siehst es dort. Veröffentlichen tust du selbst in YouTube Studio.</span>
        </span>
      </label>
    </section>
  );
}
