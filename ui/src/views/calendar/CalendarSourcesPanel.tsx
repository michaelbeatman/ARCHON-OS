/**
 * Untertab "Quellen & ICS".
 *
 * Zeigt die externen Kalenderquellen (`GET /sources` — Secrets sind
 * serverseitig bereits entfernt), ermoeglicht Anlegen/Loeschen/Sync und den
 * ICS-Import bzw. -Export.
 *
 * Schreibende Aufrufe erfordern Adminrechte; das Backend antwortet sonst mit
 * 503 (`require_admin_or_503`). Das wird im Banner als Hinweis gezeigt, nicht
 * als Fehler.
 */

import { useCallback, useState } from "react";
import { Download, Link2, Plus, RefreshCw, Trash2, Upload } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Input, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import type { CalendarSource, CalendarSourcePayload } from "@/lib/api";
import { ConfirmDelete } from "./Feedback";
import { SOURCE_PROVIDER_OPTIONS } from "./shared";

export interface CalendarSourcesPanelProps {
  sources: CalendarSource[];
  busy: string | null;
  onSave: (payload: CalendarSourcePayload) => void;
  onDelete: (sourceId: string) => void;
  onSync: (sourceId: string) => void;
  onImportIcs: (icsText: string) => void;
  onExportIcs: () => void;
}

const EMPTY_SOURCE: CalendarSourcePayload = {
  name: "",
  url: "",
  provider: "ics_feed",
  color: "#0ea5e9",
  enabled: true,
  two_way_sync: false,
};

function providerLabel(provider: string | undefined, t: (k: string, f?: string) => string): string {
  const found = SOURCE_PROVIDER_OPTIONS.find((opt) => opt.value === provider);
  return found ? t(found.labelKey, found.fallback) : (provider ?? "—");
}

export function CalendarSourcesPanel({
  sources,
  busy,
  onSave,
  onDelete,
  onSync,
  onImportIcs,
  onExportIcs,
}: CalendarSourcesPanelProps) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<CalendarSourcePayload>(EMPTY_SOURCE);
  const [formOpen, setFormOpen] = useState<boolean>(false);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [icsText, setIcsText] = useState<string>("");
  const [validationError, setValidationError] = useState<string | null>(null);

  const patch = useCallback((next: Partial<CalendarSourcePayload>) => {
    setDraft((current) => ({ ...current, ...next }));
  }, []);

  const submitSource = () => {
    if (!draft.name.trim() || !draft.url.trim()) {
      setValidationError(t("view.calendar.src_val_required", "Name und URL sind Pflichtfelder."));
      return;
    }
    setValidationError(null);
    onSave({ ...draft, name: draft.name.trim(), url: draft.url.trim() });
    setDraft(EMPTY_SOURCE);
    setFormOpen(false);
  };

  const submitIcs = () => {
    const text = icsText.trim();
    if (!text) {
      setValidationError(t("view.calendar.ics_val_required", "Bitte ICS-Inhalt einfügen."));
      return;
    }
    if (!text.toUpperCase().includes("BEGIN:VCALENDAR")) {
      setValidationError(t("view.calendar.ics_val_invalid", "Das sieht nicht nach einem ICS-Kalender aus (BEGIN:VCALENDAR fehlt)."));
      return;
    }
    setValidationError(null);
    onImportIcs(text);
    setIcsText("");
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="inline-flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5 text-[var(--status-info)]" />
            {t("view.calendar.sources_title", "Externe Kalenderquellen")}
          </CardTitle>
          <div className="flex items-center gap-1.5">
            <Badge tone="neutral">{sources.length}</Badge>
            <Button variant="secondary" size="xs" onClick={() => setFormOpen((v) => !v)} disabled={busy !== null}>
              <Plus className="w-3 h-3" />
              {t("view.calendar.sources_add", "Quelle")}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {formOpen && (
            <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-muted)] p-2.5 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <Input
                  value={draft.name}
                  onChange={(e) => patch({ name: e.target.value })}
                  placeholder={t("view.calendar.src_ph_name", "Anzeigename")}
                  aria-label={t("view.calendar.src_ph_name", "Anzeigename")}
                />
                <Select
                  value={draft.provider ?? "ics_feed"}
                  onChange={(e) => patch({ provider: e.target.value })}
                  aria-label={t("view.calendar.src_provider", "Anbieter")}
                >
                  {SOURCE_PROVIDER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {t(opt.labelKey, opt.fallback)}
                    </option>
                  ))}
                </Select>
              </div>
              <Input
                value={draft.url}
                onChange={(e) => patch({ url: e.target.value })}
                placeholder={t("view.calendar.src_ph_url", "https://…/calendar.ics")}
                aria-label={t("view.calendar.src_ph_url", "https://…/calendar.ics")}
              />
              <div className="grid grid-cols-2 gap-2">
                <Input
                  value={draft.username ?? ""}
                  onChange={(e) => patch({ username: e.target.value })}
                  placeholder={t("view.calendar.src_ph_user", "Benutzer (optional)")}
                  aria-label={t("view.calendar.src_ph_user", "Benutzer (optional)")}
                />
                <Input
                  type="password"
                  value={draft.password ?? ""}
                  onChange={(e) => patch({ password: e.target.value })}
                  placeholder={t("view.calendar.src_ph_pass", "Passwort (optional)")}
                  aria-label={t("view.calendar.src_ph_pass", "Passwort (optional)")}
                />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(draft.enabled)}
                    onChange={(e) => patch({ enabled: e.target.checked })}
                    className="w-3.5 h-3.5 accent-[var(--accent-primary)] cursor-pointer"
                  />
                  {t("view.calendar.src_enabled", "Aktiv")}
                </label>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(draft.two_way_sync)}
                    onChange={(e) => patch({ two_way_sync: e.target.checked })}
                    className="w-3.5 h-3.5 accent-[var(--accent-primary)] cursor-pointer"
                  />
                  {t("view.calendar.src_two_way", "Beidseitiger Sync")}
                </label>
                <Button variant="primary" size="xs" onClick={submitSource} disabled={busy !== null}>
                  {t("common.save", "Speichern")}
                </Button>
                <Button variant="ghost" size="xs" onClick={() => setFormOpen(false)}>
                  {t("common.cancel", "Abbrechen")}
                </Button>
              </div>
              {validationError && (
                <p className="text-[11px] text-[var(--status-danger)]">{validationError}</p>
              )}
            </div>
          )}

          {sources.length === 0 ? (
            <EmptyState
              icon={<Link2 className="w-7 h-7" />}
              title={t("view.calendar.sources_empty", "Noch keine Quellen verbunden")}
              description={t(
                "view.calendar.sources_empty_hint",
                "Verbinde einen ICS-Feed oder CalDAV-Account, um externe Termine einzublenden.",
              )}
            />
          ) : (
            <ul className="space-y-1.5">
              {sources.map((source) => {
                const syncing = busy === `sync:${source.id}`;
                return (
                  <li
                    key={source.id}
                    className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                          {source.name}
                        </div>
                        <div className="text-[10px] font-mono text-[var(--text-muted)] truncate">
                          {providerLabel(source.provider, t)}
                          {source.event_count !== undefined ? ` · ${source.event_count} Termine` : ""}
                        </div>
                        {source.last_sync && (
                          <div className="text-[10px] text-[var(--text-muted)]">
                            {t("view.calendar.src_last_sync", "Letzter Sync: {when}", { when: source.last_sync })}
                          </div>
                        )}
                        {source.last_status && source.last_status.startsWith("Fehler") && (
                          <div className="text-[10px] text-[var(--status-danger)]">{source.last_status}</div>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Badge tone={source.enabled === false ? "neutral" : "success"}>
                          {source.enabled === false
                            ? t("view.calendar.src_off", "Inaktiv")
                            : t("view.calendar.src_on", "Aktiv")}
                        </Badge>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => onSync(source.id)}
                          disabled={busy !== null}
                          title={t("view.operations.action_sync", "Sync")}
                        >
                          <RefreshCw className={cn("w-3.5 h-3.5", syncing && "animate-spin")} />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteTarget(source.id)}
                          disabled={busy !== null}
                          title={t("common.delete", "Löschen")}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>

                    {deleteTarget === source.id && (
                      <div className="mt-2">
                        <ConfirmDelete
                          subject={source.name}
                          detail={t("view.calendar.src_delete_hint", "Die bereits importierten Termine bleiben erhalten.")}
                          confirmLabel={t("common.delete", "Löschen")}
                          cancelLabel={t("common.cancel", "Abbrechen")}
                          busy={busy !== null}
                          onConfirm={() => {
                            onDelete(source.id);
                            setDeleteTarget(null);
                          }}
                          onCancel={() => setDeleteTarget(null)}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="inline-flex items-center gap-1.5">
            <Upload className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            {t("view.calendar.ics_title", "ICS-Import & Export")}
          </CardTitle>
          <Button variant="secondary" size="xs" onClick={onExportIcs} disabled={busy !== null}>
            <Download className="w-3 h-3" />
            {t("view.calendar.ics_export", "Export .ics")}
          </Button>
        </CardHeader>
        <CardContent className="space-y-2">
          <p className="text-[11px] text-[var(--text-muted)]">
            {t(
              "view.calendar.ics_hint",
              "ICS-Inhalt einfügen (z. B. aus Outlook oder Google Calendar kopiert). Der Import legt neue Termine an und überschreibt keine bestehenden.",
            )}
          </p>
          <textarea
            value={icsText}
            onChange={(e) => setIcsText(e.target.value)}
            rows={12}
            placeholder={"BEGIN:VCALENDAR\nVERSION:2.0\n…\nEND:VCALENDAR"}
            className="w-full rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--surface-canvas)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--ring-color)] select-text"
          />
          {validationError && <p className="text-[11px] text-[var(--status-danger)]">{validationError}</p>}
          <div className="flex items-center gap-2">
            <Button variant="primary" size="sm" onClick={submitIcs} disabled={busy !== null}>
              <Upload className="w-3.5 h-3.5" />
              {t("view.calendar.ics_import", "Importieren")}
            </Button>
            <span className="text-[10px] text-[var(--text-muted)] font-mono">
              {t("view.calendar.ics_max_hint", "Max. 5 MB pro Import")}
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
