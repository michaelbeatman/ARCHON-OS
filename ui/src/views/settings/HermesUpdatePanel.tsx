/* Hermes core updater card (tab 6, part 2a).
 *
 * `backend/hermes_updater.py` pulls a Docker image and recreates the container
 * atomically. `POST /api/v1/hermes/update/apply` checks `role != "admin"`
 * explicitly and answers **403** — not 503 like the rest of tab 6, because it
 * does not use `require_admin_or_503`. `check` is a plain GET behind
 * `forbid_viewer_writes`, so a viewer may read but not write.
 */

import { PackageCheck, RefreshCw } from "lucide-react";
import { Badge, Button, Select } from "@/components/ui";
import { Busy, InfoRow, Panel } from "./SettingsKit";
import type { UseBackupRestore } from "./useBackupRestore";
import { HERMES_CHANNELS } from "./s2-backup-contracts";
import type { TFn } from "./shared";

/* -------------------------------------------------------------------------- *
 * Hermes core
 * -------------------------------------------------------------------------- */

export function HermesUpdatePanel({
  state,
  t,
  onRequestApply,
  channelPicker,
}: {
  state: UseBackupRestore;
  t: TFn;
  onRequestApply: () => void;
  /** Rendered next to the apply button; the value stays with the caller. */
  channelPicker: React.ReactNode;
}) {
  const hermes = state.hermes;

  return (
    <Panel
      title={t("settings.backup.hermes_title", "Hermes Core")}
      description={t(
        "settings.backup.hermes_desc",
        "Zieht das Docker-Image von NousResearch/hermes-agent und erstellt den Core-Container atomar neu.",
      )}
      actions={
        <Button
          variant="secondary"
          size="xs"
          onClick={() => void state.loadHermes(true)}
          disabled={state.isHermesChecking}
        >
          {state.isHermesChecking ? (
            <RefreshCw className="w-3 h-3 animate-spin" />
          ) : (
            <RefreshCw className="w-3 h-3" />
          )}
          <span>{t("settings.backup.check", "Prüfen")}</span>
        </Button>
      }
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone="neutral">
          {t("settings.backup.hermes_installed", "Installiert")} {hermes?.installed_version ?? "…"}
        </Badge>
        {hermes?.update_available ? (
          <Badge tone="warning">
            {t("settings.backup.hermes_available", "Update verfügbar")}
          </Badge>
        ) : (
          hermes?.status === "success" && (
            <Badge tone="success">{t("settings.backup.hermes_latest", "Aktuell")}</Badge>
          )
        )}
        {hermes?.container_status && (
          <Badge tone="neutral">
            {t("settings.backup.hermes_container", "Container")} {hermes.container_status}
          </Badge>
        )}
      </div>

      <div className="grid gap-1.5 sm:grid-cols-2">
        <InfoRow
          label={t("settings.backup.hermes_release", "Letztes Release")}
          value={hermes?.latest_release_tag ?? "—"}
          mono
        />
        <InfoRow
          label={t("settings.backup.hermes_behind", "Commits hinter")}
          value={String(hermes?.commits_behind ?? 0)}
          mono
        />
      </div>

      {hermes?.release_notes && (
        <p className="max-h-24 overflow-y-auto whitespace-pre-line select-text break-words rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-sunken)] p-2 text-[10.5px] leading-snug text-[var(--text-muted)]">
          {hermes.release_notes}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-subtle)] pt-2.5">
        {channelPicker}
        <Button
          variant="primary"
          size="xs"
          onClick={onRequestApply}
          disabled={state.isHermesApplying}
        >
          <PackageCheck className="w-3 h-3" />
          <Busy pending={state.isHermesApplying}>
            {t("settings.backup.hermes_apply", "Hermes-Update anwenden")}
          </Busy>
        </Button>
        <span className="text-[10px] leading-snug text-[var(--text-muted)]">
          {t(
            "settings.backup.hermes_hint",
            "Nur für Admins: die Route prüft die Rolle explizit und antwortet sonst mit 403.",
          )}
        </span>
      </div>

      {state.hermesResult && (
        <div className="space-y-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-sunken)] p-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={state.hermesResult.status === "success" ? "success" : "danger"}>
              {state.hermesResult.status ?? "?"}
            </Badge>
            <Button variant="ghost" size="xs" onClick={state.dismissHermesResult}>
              {t("common.close", "Schließen")}
            </Button>
          </div>
          {state.hermesResult.message && (
            <p className="select-text break-words text-[11px] leading-snug text-[var(--text-secondary)]">
              {state.hermesResult.message}
            </p>
          )}
          {(state.hermesResult.logs?.length ?? 0) > 0 && (
            <ol className="max-h-32 space-y-0.5 overflow-y-auto font-mono text-[10px] leading-relaxed text-[var(--text-muted)]">
              {(state.hermesResult.logs ?? []).map((line, index) => (
                <li key={`${index}-${line}`} className="select-text break-words">
                  {line}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </Panel>
  );
}

/** Channel picker for the Hermes card — kept outside the dialog body. */
export function HermesChannelSelect({
  channel,
  onChange,
  t,
}: {
  channel: string;
  onChange: (next: string) => void;
  t: TFn;
}) {
  return (
    <Select
      value={channel}
      onChange={(e) => onChange(e.target.value)}
      aria-label={t("settings.backup.hermes_channel", "Kanal")}
      className="w-40"
    >
      {HERMES_CHANNELS.map((option) => (
        <option key={option.value} value={option.value}>
          {t(option.labelKey, option.fallback)}
        </option>
      ))}
    </Select>
  );
}
