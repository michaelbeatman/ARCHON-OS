/**
 * ProfileBotScreenTab — BotScreen + PbD im Agenten-Kader (Paket 5c).
 *
 * Ehrlich gegen die echten Backends (`/api/operations/bot-screen/*`):
 * Ohne CUA-Runtime meldet der Status immer `active:false` /
 * `computer_use_unavailable` — die Karte zeigt genau das, kein
 * Fake-Desktop und keine Cursor-Demo (`testCadreAgentCursor` wird nicht
 * nachgebaut). „Anweisung ausführen" erzeugt echt einen Task
 * (`POST /api/operations/tasks`, Erfolg nur mit `task_id`, Status
 * `review`). Interact antwortet `simulated` (als solche etikettiert) und
 * 409 nach Abbruch. Autorisierung/A11y sind lokale UI-Gates ohne
 * Backend-Toggle — als solche gekennzeichnet.
 */
import { useRef, useState } from "react";
import { Expand, OctagonX, Play, Send } from "lucide-react";
import { Badge, Button, Input, Select } from "@/components/ui";
import { Banner, ErrorBanner } from "@/views/profiles/Feedback";
import { ProfilePbDPanel } from "@/views/profiles/ProfilePbDPanel";
import { PRIORITY_OPTIONS } from "@/views/operations/shared";
import { useBotScreen } from "@/views/profiles/useBotScreen";
import type { TFn } from "@/views/profiles/shared";

export function ProfileBotScreenTab({ profileId, t }: { profileId: string | null; t: TFn }) {
  const bot = useBotScreen();
  const [reason, setReason] = useState("");
  const [url, setUrl] = useState("");
  const [instruction, setInstruction] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [priority, setPriority] = useState("2");
  const [keyText, setKeyText] = useState("");
  const [authorized, setAuthorized] = useState(true);
  const [a11yFlag, setA11yFlag] = useState(false);
  const surfaceRef = useRef<HTMLDivElement | null>(null);

  const state = bot.state;
  const unavailable = !state || state.active !== true;
  const aborted = state?.aborted === true;

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await surfaceRef.current?.requestFullscreen();
    } catch {
      /* Fullscreen ist Komfort — Fehler sichtbar ignorieren */
    }
  };

  const doInteract = async (parts: { action: string; x?: number; y?: number; text?: string }) => {
    if (!authorized) {
      bot.clearError();
      return;
    }
    await bot.interact(parts.action, parts.x, parts.y, parts.text);
  };

  return (
    <div className="flex min-h-0 flex-col gap-3 overflow-y-auto p-3 mt-8 h-[792px]">
      {/* Statuskarte */}
      <section className="space-y-2 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3" aria-label="BotScreen-Status">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-bold text-[var(--text-primary)]">
            {t("view.agent_profiles.bs_title", "BotScreen (virtueller Desktop)")}
          </span>
          {unavailable ? (
            <Badge tone="warning">{t("view.agent_profiles.bs_unavailable", "Status nicht verfügbar")}</Badge>
          ) : (
            <Badge tone="success">{t("view.agent_profiles.bs_active", "Aktiv")}</Badge>
          )}
          {state?.simulated && <Badge tone="neutral">simulated</Badge>}
          {state?.takeoverRequested && <Badge tone="accent">{t("view.agent_profiles.bs_takeover_active", "Übernahme angefordert")}</Badge>}
          {aborted && <Badge tone="danger">{t("view.agent_profiles.bs_aborted", "Notfall-Abbruch aktiv")}</Badge>}
          <Button size="xs" variant="ghost" className="ml-auto" disabled={bot.loading} onClick={() => void bot.load()}>
            {t("ui.common.refresh_title", "Aktualisieren")}
          </Button>
        </div>
        {state ? (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-3">
            <div>
              <dt className="text-xs uppercase tracking-wide text-[var(--text-muted)]">{t("view.agent_profiles.bs_reason", "Grund")}</dt>
              <dd className="font-mono font-sans!  text-[var(--text-secondary)]">{state.reason ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-[var(--text-muted)]">{t("view.agent_profiles.bs_agent", "Agent")}</dt>
              <dd className="truncate text-[var(--text-secondary)]">{state.agentName ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-[var(--text-muted)]">{t("view.agent_profiles.bs_url", "URL")}</dt>
              <dd className="font-mono font-sans! truncate text-[var(--text-secondary)]">{state.currentUrl ?? "—"}</dd>
            </div>
            <div className="col-span-full">
              <dt className="text-xs uppercase tracking-wide text-[var(--text-muted)]">{t("view.agent_profiles.bs_reason_detail", "Detail")}</dt>
              <dd className="text-[var(--text-secondary)]">{state.reasonDetail ?? t("view.agent_profiles.bs_no_runtime", "Keine CUA-Runtime angebunden — der Desktop ist nicht verfügbar.")}</dd>
            </div>
            {state.takeoverReason && (
              <div className="col-span-full">
                <dt className="text-xs uppercase tracking-wide text-[var(--text-muted)]">{t("view.agent_profiles.bs_takeover_reason", "Übernahme-Grund")}</dt>
                <dd className="text-[var(--text-secondary)]">{state.takeoverReason}</dd>
              </div>
            )}
          </dl>
        ) : bot.loading ? (
          <p className="font-mono font-sans!  text-xs text-[var(--text-muted)]">…</p>
        ) : null}
        {bot.error && (
          <ErrorBanner error={bot.error} t={t} title={t("view.agent_profiles.bs_error", "BotScreen-Aktion fehlgeschlagen")} onDismiss={bot.clearError} />
        )}
        {bot.notice && <Banner tone="info" title={bot.notice} onDismiss={bot.clearNotice} />}
      </section>

      {/* Simulierte Fläche + lokale Gates */}
      <section className="space-y-2" aria-label={t("view.agent_profiles.bs_surface", "Simulierte Fläche")}>
        <div
          ref={surfaceRef}
          className="relative flex min-h-[140px] items-center justify-center rounded-[var(--radius-lg)] border border-dashed border-[var(--border-strong)] bg-[var(--surface-muted)]"
        >
          <button
            type="button"
            disabled={bot.busy || !authorized}
            onClick={() => void doInteract({ action: "click", x: 400, y: 300 })}
            className="cursor-pointer px-3 py-2 text-center disabled:opacity-50"
            title={t("view.agent_profiles.bs_surface_hint", "Klick wird als simulierte Interaktion an das Backend geschickt")}
          >
            <span className="block text-xs font-bold text-[var(--text-primary)]">
              {t("view.agent_profiles.bs_surface_title", "Simulierte Fläche")}
            </span>
            <span className="mt-0.5 block text-xs text-[var(--text-muted)]">
              {authorized
                ? t("view.agent_profiles.bs_surface_hint2", "Klick senden — Antwort kommt als 'simulated' zurück (keine echte Steuerung).")
                : t("view.agent_profiles.bs_local_blocked", "Lokal blockiert: Autorisierung ist aus (nur UI-Gate, kein Backend-Toggle).")}
            </span>
          </button>
          <Button size="xs" variant="secondary" className="absolute right-2 top-2" onClick={() => void toggleFullscreen()}>
            <Expand className="h-3 w-3" />
            Fullscreen
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
          <label className="flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={authorized}
              onChange={(e) => setAuthorized(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-[var(--accent-primary)]"
            />
            {t("view.agent_profiles.bs_authorized", "Agent-Autorisierung (lokales UI-Gate)")}
          </label>
          <label className="flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={a11yFlag}
              onChange={(e) => setA11yFlag(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-[var(--accent-primary)]"
            />
            {t("view.agent_profiles.bs_a11y_flag", "A11y-Observation (lokales Flag — keine CUA-Observation)")}
          </label>
          <span className="inline-flex items-center gap-1.5">
            <Input
              value={keyText}
              onChange={(e) => setKeyText(e.target.value)}
              placeholder={t("view.agent_profiles.bs_key_ph", "Taste/Text …")}
              aria-label={t("view.agent_profiles.bs_key_ph", "Taste/Text …")}
              className="h-7 w-40 text-xs"
              disabled={!authorized}
            />
            <Button size="xs" variant="secondary" disabled={!authorized || bot.busy || !keyText.trim()} onClick={() => void doInteract({ action: "key", text: keyText.trim() })}>
              {t("view.agent_profiles.bs_key_send", "Senden")}
            </Button>
          </span>
        </div>
      </section>

      {/* Takeover / Resume / Abort */}
      <section className="space-y-2 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3 -mt-10" aria-label={t("view.agent_profiles.bs_takeover_title", "Übernahme")}>
        <div className="flex flex-wrap items-end gap-1.5">
          <label className="min-w-[180px] flex-1">
            <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">
              {t("view.agent_profiles.bs_takeover_reason_label", "Grund (Pflicht)")}
            </span>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("view.agent_profiles.bs_takeover_reason_ph", "z. B. Captcha erkannt")} disabled={bot.busy} />
          </label>
          <label className="min-w-[160px] flex-1">
            <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">URL (optional)</span>
            <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" disabled={bot.busy} />
          </label>
          <Button
            size="sm"
            variant="primary"
            disabled={bot.busy || !reason.trim()}
            onClick={() => void bot.requestTakeover(reason, url, profileId ?? undefined)}
          >
            {t("view.agent_profiles.bs_takeover_btn", "Übernahme anfordern")}
          </Button>
          <Button size="sm" variant="secondary" disabled={bot.busy || !state?.takeoverRequested} onClick={() => void bot.resume()}>
            <Play className="h-3.5 w-3.5" />
            {t("view.agent_profiles.bs_resume", "Agent fortsetzen")}
          </Button>
          <Button size="sm" variant="danger" disabled={bot.busy} onClick={() => void bot.abort()}>
            <OctagonX className="h-3.5 w-3.5" />
            {t("view.agent_profiles.bs_abort", "Notfall-Abbruch")}
          </Button>
        </div>
      </section>

      {/* Anweisung als Task */}
      <section className="space-y-2 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3" aria-label={t("view.agent_profiles.bs_instruction_title", "Anweisung ausführen")}>
        <p className="text-xs font-bold text-[var(--text-primary)]">
          {t("view.agent_profiles.bs_instruction_title", "Anweisung ausführen")}
          <span className="ml-2 font-normal text-[var(--text-muted)]">
            {t("view.agent_profiles.bs_instruction_hint", "Erzeugt einen echten Task (Status 'review' — Freigabe im Operations-Kanban nötig).")}
          </span>
        </p>
        {bot.taskError && (
          <p className="font-mono font-sans! rounded-[var(--radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2.5 py-1.5 text-xs text-[var(--ds-danger)] dark:text-[var(--ds-danger)]" role="alert">
            {bot.taskError}
          </p>
        )}
        {bot.taskNotice && (
          <p className="rounded-[var(--radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2.5 py-1.5 text-xs text-[var(--ds-success)] dark:text-[var(--ds-success)]" role="status">
            {bot.taskNotice}
          </p>
        )}
        <textarea
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          rows={3}
          aria-label={t("view.agent_profiles.bs_instruction_label", "Anweisung")}
          placeholder={t("view.agent_profiles.bs_instruction_ph", "Anweisung an den Agenten …")}
          disabled={bot.busy}
          className="w-full resize-y rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] p-2 text-xs leading-relaxed text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none disabled:opacity-60"
        />
        <div className="flex flex-wrap items-end gap-1.5">
          <label className="min-w-[180px] flex-1">
            <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">{t("view.agent_profiles.bs_task_title", "Titel (optional)")}</span>
            <Input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} disabled={bot.busy} />
          </label>
          <label>
            <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">{t("view.agent_profiles.bs_priority", "Priorität")}</span>
            <Select value={priority} onChange={(e) => setPriority(e.target.value)} disabled={bot.busy} className="w-36">
              {PRIORITY_OPTIONS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.fallback}
                </option>
              ))}
            </Select>
          </label>
          <Button
            size="sm"
            variant="primary"
            disabled={bot.busy || !instruction.trim() || !profileId}
            onClick={() =>
              void bot.sendInstruction(profileId ?? "", instruction, taskTitle || undefined, Number(priority)).then((ok) => {
                if (ok) setInstruction("");
              })
            }
          >
            <Send className="h-3.5 w-3.5" />
            {t("view.agent_profiles.bs_instruction_btn", "Anweisung senden")}
          </Button>
          {!profileId && <span className="text-xs text-[var(--text-muted)]">{t("view.agent_profiles.bs_no_profile", "Kein Profil gewählt.")}</span>}
        </div>
      </section>

      <ProfilePbDPanel profileId={profileId} t={t} />
    </div>
  );
}
