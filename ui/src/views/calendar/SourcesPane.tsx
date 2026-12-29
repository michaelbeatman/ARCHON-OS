/** Verbundene Kalender: Stand und Richtung, weitere verbinden, Kalenderdatei einlesen und sichern. */

import { useRef, useState, type ReactNode } from "react";
import { Calendar, Download, Link2, Mail, Plus, RefreshCw, Rss, Server, Upload } from "lucide-react";
import { Button, Chip, ConfirmDialog, EmptyState, IconTile, ListRow, Modal, Pane, Switch, Textarea, TextLink } from "@/components/ui";
import type { CalendarSource, CalendarSourcePayload } from "@/lib/api";
import { cn } from "@/lib/cn";
import { longWhen, toMillis } from "@/lib/messageTime";
import { TaskSelect } from "@/views/operations/NewTaskParts";
import { ConnectDialog, type ConnectKind } from "./ConnectDialog";
import { errorText } from "./errors";
import type { CalendarController } from "./useCalendar";

const OFFERS: ReadonlyArray<{ kind: ConnectKind; title: string; sub: string; icon: typeof Calendar }> = [
  { kind: "google", title: "Google", sub: "Mit Google-Konto anmelden", icon: Calendar },
  { kind: "outlook", title: "Microsoft 365", sub: "Outlook-Kalender anmelden", icon: Mail },
  { kind: "caldav", title: "CalDAV", sub: "Zum Beispiel Nextcloud oder iCloud", icon: Server },
  { kind: "ics_feed", title: "Kalender-Adresse", sub: "ICS-Link einfügen", icon: Link2 },
];
const MAX_BYTES = 5_000_000;

const canWrite = (s: CalendarSource) => s.provider !== "ics_feed" && s.provider !== "ics";
const iconOf = (s: CalendarSource) => (s.provider === "caldav" ? Server : s.provider === "outlook_oauth" ? Mail : canWrite(s) ? Calendar : Rss);

function statusOf(s: CalendarSource): { text: string; bad: boolean } {
  if (s.enabled === false) return { text: "Pausiert", bad: false };
  const last = String(s.last_status ?? "");
  if (last.includes("ICS_EMPTY_OR_INVALID")) return { text: "Unter der Adresse liegt kein Kalender", bad: true };
  if (last.startsWith("Fehler")) return { text: last.replace(/^Fehler:\s*/, ""), bad: true };
  return { text: s.last_sync ? "Verbunden" : "Noch nicht abgeglichen", bad: false };
}

export function SourcesPane({ head, state }: { head: ReactNode; state: CalendarController }) {
  const { data, actions, busy } = state;
  const [picked, setPicked] = useState<string | null>(null);
  const [connecting, setConnecting] = useState<ConnectKind | null>(null);
  const [removing, setRemoving] = useState<CalendarSource | null>(null);
  const [pasting, setPasting] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [fileProblem, setFileProblem] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const selected = data.sources.find((s) => s.id === picked) ?? data.sources[0];

  const importText = async (text: string) => {
    const done = await actions.importIcs(text, (count) => (count === 0 ? "Keine neuen Termine in der Datei." : count === 1 ? "1 Termin eingelesen." : `${count} Termine eingelesen.`));
    if (done) setPasting(null);
  };
  const readFile = async (picked: File | undefined) => {
    setFileProblem("");
    if (!picked) return;
    if (picked.size > MAX_BYTES) return setFileProblem("Die Datei ist größer als 5 MB.");
    const text = await picked.text();
    if (!text.toUpperCase().includes("BEGIN:VCALENDAR")) return setFileProblem("Das ist keine Kalenderdatei (.ics).");
    await importText(text);
  };
  const change = (s: CalendarSource, next: Partial<CalendarSourcePayload>, message: string) =>
    void actions.saveSource({ id: s.id, name: s.name, url: s.url ?? "", provider: s.provider, color: s.color, two_way_sync: s.two_way_sync === true, enabled: s.enabled !== false, ...next }, message);
  const added = (id: string) => {
    setConnecting(null);
    setPicked(id);
    if (id) void actions.syncSource(id);
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {head}
        <span className="ml-auto flex flex-wrap gap-2">
          <Button disabled={busy !== null} onClick={() => file.current?.click()}>
            <Upload className="h-4 w-4" />
            Datei einlesen
          </Button>
          <Button disabled={busy !== null} onClick={() => void actions.exportIcs("archon-kalender.ics", "Kalender als Datei gesichert.")}>
            <Download className="h-4 w-4" />
            Als Datei sichern
          </Button>
        </span>
        <input
          ref={file}
          type="file"
          accept=".ics,text/calendar"
          className="hidden"
          onChange={(e) => {
            void readFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_minmax(340px,400px)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
        <div className="min-h-0 space-y-5 lg:overflow-y-auto lg:pr-1">
          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-[var(--ds-text-muted)]">Verbunden</h3>
            {data.sources.map((s) => {
              const Icon = iconOf(s);
              const status = statusOf(s);
              return (
                <ListRow
                  key={s.id}
                  lead={<IconTile><Icon /></IconTile>}
                  title={s.name}
                  sub={status.bad || !s.last_sync || s.enabled === false ? status.text : `Zuletzt abgeglichen ${longWhen(toMillis(s.last_sync))}`}
                  trail={status.bad ? <Chip tone="bad">Fehler</Chip> : <Chip tone={s.two_way_sync ? "ok" : "neutral"}>{s.two_way_sync ? "beide Richtungen" : "nur lesen"}</Chip>}
                  selected={selected?.id === s.id}
                  onClick={() => setPicked(s.id)}
                />
              );
            })}
            {data.sources.length ? null : <p className="py-1 text-[13px] text-[var(--ds-text-muted)]">Noch kein Kalender verbunden.</p>}
          </section>
          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-[var(--ds-text-muted)]">Weitere verbinden</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {OFFERS.map(({ kind, title, sub, icon: Icon }) => (
                <ListRow
                  key={kind}
                  lead={<IconTile><Icon /></IconTile>}
                  title={title}
                  sub={sub}
                  trail={<Plus className="h-4 w-4 shrink-0" />}
                  onClick={() => {
                    state.clearError();
                    setConnecting(kind);
                  }}
                />
              ))}
            </div>
          </section>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              void readFile(e.dataTransfer.files[0]);
            }}
            className={cn("rounded-[12px] border-[1.5px] border-dashed p-6 text-center", over ? "border-[var(--ds-text-primary)] bg-[var(--ds-bg-subtle)]" : "border-[var(--ds-border-strong)]")}
          >
            <p className="text-[13px] font-semibold">Kalenderdatei hier ablegen</p>
            <p className="mt-1 text-xs text-[var(--ds-text-muted)]">
              ICS-Datei bis 5 MB. Bestehende Termine werden nicht überschrieben. <TextLink onClick={() => setPasting("")}>Text einfügen</TextLink>
            </p>
            {fileProblem ? <p className="mt-2 text-xs text-red-700 dark:text-red-300">{fileProblem}</p> : null}
          </div>
        </div>
        {selected ? (
          <SourceDetail key={selected.id} source={selected} busy={busy} onChange={change} onRemove={() => setRemoving(selected)} onSync={() => void actions.syncSource(selected.id)} />
        ) : (
          <Pane className="grid place-items-center p-6">
            <EmptyState icon={<Calendar className="h-4 w-4" />} title="Alles in einem Kalender" description="Verbinde deinen Kalender. Termine erscheinen dann hier, auf Wunsch auch umgekehrt." />
          </Pane>
        )}
      </div>
      {connecting ? (
        <ConnectDialog
          kind={connecting}
          busy={busy !== null}
          problem={state.error ? errorText(state.error) : ""}
          onClose={() => setConnecting(null)}
          onSave={(payload) => void actions.saveSource(payload, `„${payload.name}“ ist verbunden.`).then((saved) => saved && added(saved.id))}
          onConnected={added}
        />
      ) : null}
      {pasting !== null ? (
        <Modal
          open
          size="md"
          onClose={() => setPasting(null)}
          title="Kalendertext einfügen"
          footer={
            <Button variant="primary" disabled={busy !== null || !pasting.trim()} onClick={() => void importText(pasting)}>
              Einlesen
            </Button>
          }
        >
          <Textarea rows={10} value={pasting} onChange={(e) => setPasting(e.target.value)} placeholder="BEGIN:VCALENDAR …" aria-label="Inhalt der Kalenderdatei" />
        </Modal>
      ) : null}
      <ConfirmDialog
        open={removing !== null}
        tone="danger"
        title="Kalender trennen?"
        description={removing ? `Die Termine aus „${removing.name}“ verschwinden aus Archon. Im Kalender selbst bleibt alles, wie es ist.` : ""}
        confirmLabel="Trennen"
        loading={busy === "source-delete"}
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          if (removing && (await actions.deleteSource(removing.id, `„${removing.name}“ ist getrennt.`))) setRemoving(null);
        }}
      />
    </div>
  );
}

interface SourceDetailProps {
  source: CalendarSource;
  busy: string | null;
  onChange: (source: CalendarSource, next: Partial<CalendarSourcePayload>, message: string) => void;
  onRemove: () => void;
  onSync: () => void;
}

function SourceDetail({ source, busy, onChange, onRemove, onSync }: SourceDetailProps) {
  const Icon = iconOf(source);
  const status = statusOf(source);
  const syncing = busy === `sync:${source.id}`;
  const facts = [
    ["Letzter Abgleich", source.last_sync ? longWhen(toMillis(source.last_sync)) : "noch keiner"],
    ["Termine", source.last_sync ? `${source.event_count ?? 0} übernommen` : "–"],
  ];
  return (
    <Pane className="flex min-h-0 flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <div className="flex items-center gap-3">
          <IconTile><Icon /></IconTile>
          <h2 className="min-w-0 flex-1 truncate text-[16px] font-semibold">{source.name}</h2>
          <Switch checked={source.enabled !== false} disabled={busy !== null} aria-label="Abgleich ein- oder ausschalten" onCheckedChange={(enabled) => onChange(source, { enabled }, enabled ? "Abgleich läuft wieder." : "Abgleich ist pausiert.")} />
        </div>
        <dl className="grid grid-cols-[120px_minmax(0,1fr)] gap-y-2 text-[13px]">
          <dt className="text-[var(--ds-text-muted)]">Status</dt>
          <dd className={cn("break-words", status.bad && "text-red-700 dark:text-red-300")}>{status.text}</dd>
          {facts.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-[var(--ds-text-muted)]">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {canWrite(source) ? (
          <TaskSelect
            id="src-direction"
            label="Richtung"
            value={source.two_way_sync ? "both" : "read"}
            options={[
              { id: "both", label: "Beide Richtungen" },
              { id: "read", label: "Nur lesen" },
            ]}
            hint={source.two_way_sync ? "Neue Termine aus Archon erscheinen auch dort, und umgekehrt." : "Archon zeigt die Termine, trägt dort aber nichts ein."}
            onChange={(v) => onChange(source, { two_way_sync: v === "both" }, "Richtung gespeichert.")}
          />
        ) : (
          <p className="text-xs text-[var(--ds-text-muted)]">Abonnierte Kalender lassen sich nur lesen.</p>
        )}
        <p className="text-xs text-[var(--ds-text-muted)]">Archon gleicht von selbst etwa alle 15 Minuten ab, solange es läuft.</p>
      </div>
      <div className="flex shrink-0 items-center border-t border-[var(--ds-border)] px-4 py-3">
        <Button variant="ghost" disabled={busy !== null} onClick={onRemove}>
          Trennen
        </Button>
        <span className="ml-auto">
          <Button variant="primary" disabled={busy !== null || source.enabled === false} onClick={onSync}>
            <RefreshCw className={cn("h-4 w-4", syncing && "animate-spin")} />
            {syncing ? "Gleicht ab …" : "Jetzt abgleichen"}
          </Button>
        </span>
      </div>
    </Pane>
  );
}
