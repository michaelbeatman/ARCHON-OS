/** Einen weiteren Kalender verbinden: Google und Microsoft per Anmeldung, sonst über eine Adresse. */

import { useEffect, useState } from "react";
import { Copy } from "lucide-react";
import { Button, Hint, Input, Modal } from "@/components/ui";
import { apiFetch, type CalendarSourcePayload } from "@/lib/api";
import { FIELD_CLASS, TaskField, TaskSwitch } from "@/views/operations/NewTaskParts";
import { errorText, toCalendarError } from "./errors";
import { CALENDAR_API } from "./shared";

export type ConnectKind = "google" | "outlook" | "caldav" | "ics_feed";

const TITLES: Record<ConnectKind, string> = {
  google: "Google verbinden",
  outlook: "Microsoft 365 verbinden",
  caldav: "CalDAV-Kalender verbinden",
  ics_feed: "Kalender-Adresse abonnieren",
};

export interface ConnectDialogProps {
  kind: ConnectKind;
  busy: boolean;
  problem: string;
  onClose: () => void;
  onSave: (payload: CalendarSourcePayload) => void;
  onConnected: (sourceId: string) => void;
}

export function ConnectDialog(props: ConnectDialogProps) {
  return props.kind === "google" || props.kind === "outlook" ? <SignIn {...props} provider={props.kind} /> : <AddressForm {...props} />;
}

function AddressForm({ kind, busy, problem, onClose, onSave }: ConnectDialogProps) {
  const [form, setForm] = useState({ name: "", url: "", username: "", password: "", twoWay: false });
  const patch = (next: Partial<typeof form>) => setForm((f) => ({ ...f, ...next }));
  const caldav = kind === "caldav";
  const ready = form.name.trim() && /^(https?|webcal):\/\//.test(form.url.trim());
  return (
    <Modal
      open
      size="md"
      onClose={onClose}
      title={TITLES[kind]}
      footer={
        <Button
          variant="primary"
          disabled={busy || !ready}
          onClick={() =>
            onSave({
              name: form.name.trim(),
              url: form.url.trim().replace(/^webcal:/, "https:"),
              provider: kind,
              enabled: true,
              two_way_sync: caldav && form.twoWay,
              ...(caldav ? { username: form.username.trim(), password: form.password } : {}),
            })
          }
        >
          Verbinden
        </Button>
      }
    >
      <div className="space-y-4">
        {problem ? <Hint tone="bad">{problem}</Hint> : null}
        <TaskField label="Name" htmlFor="con-name">
          <Input id="con-name" autoFocus value={form.name} onChange={(e) => patch({ name: e.target.value })} className={FIELD_CLASS} />
        </TaskField>
        <TaskField label="Adresse" htmlFor="con-url" hint={caldav ? "Die Adresse des einzelnen Kalenders, zum Beispiel aus Nextcloud unter „Interner Link“." : "Der Link endet meist auf .ics."}>
          <Input id="con-url" value={form.url} placeholder="https://…" onChange={(e) => patch({ url: e.target.value })} className={FIELD_CLASS} />
        </TaskField>
        {caldav ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <TaskField label="Benutzername" htmlFor="con-user">
                <Input id="con-user" autoComplete="off" value={form.username} onChange={(e) => patch({ username: e.target.value })} className={FIELD_CLASS} />
              </TaskField>
              <TaskField label="App-Passwort" htmlFor="con-pass">
                <Input id="con-pass" type="password" autoComplete="new-password" value={form.password} onChange={(e) => patch({ password: e.target.value })} className={FIELD_CLASS} />
              </TaskField>
            </div>
            <TaskSwitch label="Beide Richtungen" description="Neue Termine aus Archon werden auch dort eingetragen." checked={form.twoWay} onChange={(twoWay) => patch({ twoWay })} />
          </>
        ) : null}
      </div>
    </Modal>
  );
}

function SignIn({ provider, onClose, onConnected }: ConnectDialogProps & { provider: "google" | "outlook" }) {
  const [known, setKnown] = useState<boolean | null>(null);
  const [editing, setEditing] = useState(false);
  const [id, setId] = useState("");
  const [secret, setSecret] = useState("");
  const [name, setName] = useState(provider === "google" ? "Google Kalender" : "Microsoft 365");
  const [waiting, setWaiting] = useState(false);
  const [problem, setProblem] = useState("");
  const company = provider === "google" ? "Google" : "Microsoft";
  const back = `${window.location.origin}/api/v1/calendar/oauth/${provider}/callback`;

  useEffect(() => {
    apiFetch<{ config?: Record<string, { client_id?: string }> }>(`${CALENDAR_API}/oauth/config`)
      .then((res) => {
        const client = res.config?.[provider]?.client_id ?? "";
        setId(client);
        setKnown(Boolean(client));
      })
      .catch((err: unknown) => {
        setKnown(false);
        setProblem(errorText(toCalendarError(err)));
      });
  }, [provider]);

  useEffect(() => {
    const done = (e: MessageEvent) => {
      const data = e.data as { type?: string; source_id?: string } | null;
      if (e.origin === window.location.origin && data?.type === "archon_cal_oauth_done") onConnected(String(data.source_id ?? ""));
    };
    window.addEventListener("message", done);
    return () => window.removeEventListener("message", done);
  }, [onConnected]);

  const signIn = async () => {
    setProblem("");
    // Das Fenster muss direkt beim Klick aufgehen, sonst blockiert es der Browser.
    const popup = window.open("about:blank", "archon-kalender", "width=560,height=720");
    try {
      if (!known || editing) {
        await apiFetch(`${CALENDAR_API}/oauth/config`, { method: "POST", body: { [provider]: { client_id: id.trim(), ...(secret ? { client_secret: secret } : {}) } } });
        setKnown(true);
        setEditing(false);
        setSecret("");
      }
      if (!popup) {
        setProblem("Der Browser hat das Anmeldefenster blockiert. Erlaube Pop-ups für Archon und versuche es noch einmal.");
        return;
      }
      popup.location.href = `${CALENDAR_API}/oauth/${provider}/start?source_name=${encodeURIComponent(name)}`;
      setWaiting(true);
    } catch (err) {
      popup?.close();
      setProblem(errorText(toCalendarError(err)));
    }
  };
  const asksKeys = known === false || editing;

  return (
    <Modal
      open
      size="md"
      onClose={onClose}
      title={TITLES[provider]}
      footer={
        <div className="flex w-full items-center gap-2">
          {known && !editing ? (
            <Button variant="ghost" onClick={() => setEditing(true)}>
              Zugang ändern
            </Button>
          ) : null}
          <span className="ml-auto">
            <Button variant="primary" disabled={known === null || !name.trim() || (asksKeys && (!id.trim() || (!known && !secret)))} onClick={() => void signIn()}>
              Bei {company} anmelden
            </Button>
          </span>
        </div>
      }
    >
      <div className="space-y-4">
        {problem ? <Hint tone="bad">{problem}</Hint> : null}
        {waiting ? <Hint>Melde dich im neuen Fenster an. Danach erscheint der Kalender hier von selbst.</Hint> : null}
        <TaskField label="Name in Archon" htmlFor="sig-name">
          <Input id="sig-name" value={name} onChange={(e) => setName(e.target.value)} className={FIELD_CLASS} />
        </TaskField>
        {asksKeys ? (
          <>
            <Hint>
              Einmalig nötig: {company} verlangt einen eigenen Zugang für Archon.{" "}
              {provider === "google" ? (
                <>Lege ihn in der <a className="font-semibold underline" href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">Google Cloud Console</a> als „OAuth-Client-ID, Webanwendung“ an und schalte dort die Calendar API ein.</>
              ) : (
                <>Lege ihn im <a className="font-semibold underline" href="https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps" target="_blank" rel="noreferrer">Microsoft Entra Admin Center</a> als App-Registrierung an, mit der Berechtigung Calendars.ReadWrite.</>
              )}
            </Hint>
            <TaskField label="Diese Rückadresse dort eintragen" htmlFor="sig-back">
              <div className="flex gap-2">
                <Input id="sig-back" readOnly value={back} onFocus={(e) => e.target.select()} className={FIELD_CLASS} />
                <Button onClick={() => void navigator.clipboard.writeText(back)} aria-label="Rückadresse kopieren">
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            </TaskField>
            <TaskField label="Client-ID" htmlFor="sig-id">
              <Input id="sig-id" autoComplete="off" value={id} onChange={(e) => setId(e.target.value)} className={FIELD_CLASS} />
            </TaskField>
            <TaskField label="Clientschlüssel" htmlFor="sig-secret" hint={known ? "Leer lassen, wenn er gleich bleibt." : undefined}>
              <Input id="sig-secret" type="password" autoComplete="new-password" value={secret} onChange={(e) => setSecret(e.target.value)} className={FIELD_CLASS} />
            </TaskField>
          </>
        ) : null}
      </div>
    </Modal>
  );
}
