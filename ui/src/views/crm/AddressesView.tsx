/* Adressen & CRM — native Ansicht (P3, 14.12.2026).
 *
 * Ersetzt AddressesView (Capture) + 11 Substate-Kopien. Vertrag:
 * static/js/crm_studio.js + backend/crm_service.py:
 * GET /api/crm/contacts?search&status&role&region&sort_by=updated&sort_order=desc&page&limit=50
 * GET /api/crm/messages?search&channel&direction&sort&page=1&limit=40
 * GET /api/crm/calendar, GET /api/crm/report
 * POST /api/crm/contacts {name,status:'Vernetzt',rating:1} (Neuer Kontakt)
 *
 * Kunden/Lieferanten rendern dieselbe Tabelle mit role-Filter (customers/
 * suppliers) statt der Banner-only-Captures der Classic-Ansicht; der
 * Kontakt-Drawer ist eine eigene Komponente (ContactDrawer.tsx).
 */

import { LineIcon } from "@/components/ui/LineIcon";
import { useCallback, useEffect, useMemo, useState } from "react";
import { openContextHelp } from "@/shell/ContextHelpDialog";
import { Button, PageHeader, PageShell, Tabs, type TabItem } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Banner, ErrorBanner, LoadingBlock } from "../settings/SettingsKit";
import { toSettingsError, type SettingsError } from "../settings/shared";
import { ContactDrawer } from "./ContactDrawer";
import { asRec, dateShort, initialsOf, ratingStars, sNum, sStr, statusPillClass, type Rec } from "./shared";

type SubTab = "kontakte" | "kunden" | "lieferanten" | "nachrichten" | "kalender" | "bericht";

const SUBTABS: Array<{
  id: SubTab;
  icon: string;
  label: string;
  title: string;
  subtitle: string;
}> = [
  {
    id: "kontakte",
    icon: "/static/img/cadre_icons/overview.png",
    label: "Kontakte",
    title: "Kontakte — CRM Adressstamm",
    subtitle: "Vollständige Kontakt- & Netzwerk-Tabelle (PocketBase Port 8090 / SQLite synchron)",
  },
  {
    id: "kunden",
    icon: "/static/img/cadre_icons/organisation.png",
    label: "Kunden",
    title: "Kundenstamm — Debitoren (10000+)",
    subtitle: "Rechnungsempfänger, Auftragsgeber, Zahlungsziele & Skonto-Konditionen",
  },
  {
    id: "lieferanten",
    icon: "/static/img/cadre_icons/marketplace.png",
    label: "Lieferanten",
    title: "Lieferantenstamm — Kreditoren (70000+)",
    subtitle: "Dienstleister, Cloud-Provider & Lieferanten mit Aufwandskonten",
  },
  {
    id: "nachrichten",
    icon: "/static/img/cadre_icons/chat.png",
    label: "Nachrichten",
    title: "Alle Nachrichten — Multi-Channel Timeline",
    subtitle: "Chronologischer Interaktions-Feed über LinkedIn, E-Mail, Termine & Diktate",
  },
  {
    id: "kalender",
    icon: "/static/img/cadre_icons/operations.png",
    label: "Kalender",
    title: "Kalender & Wiedervorlagen",
    subtitle: "Termine, Interviews, Follow-ups und anstehende Fristen",
  },
  {
    id: "bericht",
    icon: "/static/img/cadre_icons/berichte.png",
    label: "Bericht",
    title: "Bericht — CRM Missionskontrolle",
    subtitle: "Netzwerk-Analytics, Rollen- & Status-Verteilung, Antwort-Raten & Handlungsbedarfe",
  },
];

const PAGE_SIZE = 50;
const STORAGE_KEY = "archon_crm_active_subtab";

const inputCls =
  "w-full rounded-xl border border-[var(--border)] bg-[var(--secondary)] px-3 py-1.5 text-xs text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-[var(--ds-accent)]";
const selectCls =
  "cursor-pointer rounded-xl border border-[var(--border)] bg-[var(--secondary)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] focus:outline-none";

function initialSubtab(): SubTab {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && SUBTABS.some((s) => s.id === saved)) return saved as SubTab;
  } catch {
    /* localStorage nicht verfügbar */
  }
  return "kontakte";
}

export function AddressesView() {
  const { t } = useI18n();
  const [subtab, setSubtab] = useState<SubTab>(initialSubtab);
  const [notice, setNotice] = useState<string | null>(null);

  // Kontakte
  const [contacts, setContacts] = useState<Rec[]>([]);
  const [contactsTotal, setContactsTotal] = useState(0);
  const [contactsLoading, setContactsLoading] = useState(true);
  const [contactsError, setContactsError] = useState<SettingsError | null>(null);
  const [statusOptions, setStatusOptions] = useState<Array<{ status: string; count: number }>>([]);
  const [regionOptions, setRegionOptions] = useState<Array<{ region: string; count: number }>>([]);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [regionFilter, setRegionFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [reloadTick, setReloadTick] = useState(0);

  // Neuer Kontakt (Inline-Formular statt Classic-prompt)
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [createBusy, setCreateBusy] = useState(false);

  // Nachrichten
  const [messages, setMessages] = useState<Rec[]>([]);
  const [channelCounts, setChannelCounts] = useState<Rec>({});
  const [directionCounts, setDirectionCounts] = useState<Rec>({});
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState<SettingsError | null>(null);
  const [msgSearch, setMsgSearch] = useState("");
  const [msgChannel, setMsgChannel] = useState("all");
  const [msgDirection, setMsgDirection] = useState("all");
  const [msgSort, setMsgSort] = useState("newest");
  const [expandedMsgs, setExpandedMsgs] = useState<string[]>([]);

  // Kalender + Bericht
  const [events, setEvents] = useState<Rec[]>([]);
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [calendarError, setCalendarError] = useState<SettingsError | null>(null);
  const [report, setReport] = useState<Rec | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState<SettingsError | null>(null);

  // Drawer
  const [drawerId, setDrawerId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<string>("uebersicht");

  const openDrawer = (id: string, tab = "uebersicht") => {
    setDrawerTab(tab);
    setDrawerId(id);
  };
  const closeDrawer = useCallback(() => setDrawerId(null), []);
  const reloadContacts = useCallback(() => setReloadTick((n) => n + 1), []);

  const switchSubtab = (id: SubTab) => {
    setSubtab(id);
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch {
      /* Persistenz optional */
    }
  };

  // Such-Debounce (250ms wie Classic)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const roleFilter = subtab === "kunden" ? "customers" : subtab === "lieferanten" ? "suppliers" : "all";
  const isContactsFamily = subtab === "kontakte" || subtab === "kunden" || subtab === "lieferanten";

  const loadContacts = useCallback(async () => {
    setContactsLoading(true);
    setContactsError(null);
    try {
      const params = new URLSearchParams({
        search: debouncedSearch,
        status: statusFilter,
        role: roleFilter,
        region: regionFilter,
        sort_by: "updated",
        sort_order: "desc",
        page: String(page),
        limit: String(PAGE_SIZE),
      });
      const data = await apiFetch<Rec>(`/api/crm/contacts?${params.toString()}`);
      setContacts(Array.isArray(data.items) ? (data.items as Rec[]) : []);
      setContactsTotal(typeof data.total === "number" ? data.total : 0);
      if (Array.isArray(data.statuses) && data.statuses.length) {
        setStatusOptions((prev) => (prev.length ? prev : (data.statuses as Array<{ status: string; count: number }>)));
      }
      if (Array.isArray(data.regions) && data.regions.length) {
        setRegionOptions((prev) => (prev.length ? prev : (data.regions as Array<{ region: string; count: number }>)));
      }
    } catch (err) {
      setContactsError(toSettingsError(err, t("view.crm.contacts_load_failed", "Kontakte konnten nicht geladen werden.")));
    } finally {
      setContactsLoading(false);
    }
  }, [debouncedSearch, statusFilter, regionFilter, roleFilter, page, t]);

  useEffect(() => {
    if (isContactsFamily) void loadContacts();
  }, [isContactsFamily, loadContacts, reloadTick]);

  const loadMessages = useCallback(async () => {
    setMessagesLoading(true);
    setMessagesError(null);
    try {
      const params = new URLSearchParams({
        search: msgSearch,
        channel: msgChannel,
        direction: msgDirection,
        sort: msgSort,
        page: "1",
        limit: "40",
      });
      const data = await apiFetch<Rec>(`/api/crm/messages?${params.toString()}`);
      setMessages(Array.isArray(data.messages) ? (data.messages as Rec[]) : []);
      setChannelCounts(asRec(data.channel_counts));
      setDirectionCounts(asRec(data.direction_counts));
    } catch (err) {
      setMessagesError(toSettingsError(err, t("view.crm.messages_load_failed", "Nachrichten konnten nicht geladen werden.")));
    } finally {
      setMessagesLoading(false);
    }
  }, [msgSearch, msgChannel, msgDirection, msgSort, t]);

  useEffect(() => {
    if (subtab === "nachrichten") void loadMessages();
  }, [subtab, loadMessages, reloadTick]);

  const loadCalendar = useCallback(async () => {
    setCalendarLoading(true);
    setCalendarError(null);
    try {
      const data = await apiFetch<Rec>("/api/crm/calendar");
      setEvents(Array.isArray(data.events) ? (data.events as Rec[]) : []);
    } catch (err) {
      setCalendarError(toSettingsError(err, t("view.crm.calendar_load_failed", "Kalender konnte nicht geladen werden.")));
    } finally {
      setCalendarLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (subtab === "kalender") void loadCalendar();
  }, [subtab, loadCalendar]);

  const loadReport = useCallback(async () => {
    setReportLoading(true);
    setReportError(null);
    try {
      setReport(await apiFetch<Rec>("/api/crm/report"));
    } catch (err) {
      setReportError(toSettingsError(err, t("view.crm.report_load_failed", "Bericht konnte nicht geladen werden.")));
    } finally {
      setReportLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (subtab === "bericht") void loadReport();
  }, [subtab, loadReport]);

  const syncCurrent = () => {
    if (isContactsFamily) reloadContacts();
    else if (subtab === "nachrichten") void loadMessages();
    else if (subtab === "kalender") void loadCalendar();
    else if (subtab === "bericht") void loadReport();
  };

  const resetFilters = () => {
    setSearchInput("");
    setStatusFilter("all");
    setRegionFilter("all");
    setPage(1);
  };

  const createContact = async () => {
    const n = newName.trim();
    if (!n) return;
    setCreateBusy(true);
    try {
      const r = await fetch("/api/crm/contacts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: n, status: "Vernetzt", rating: 1 }),
      });
      const data = (await r.json().catch(() => ({}))) as Rec;
      if (!r.ok || !sStr(data, "id")) throw new Error(typeof data.detail === "string" ? data.detail : `HTTP ${r.status}`);
      setCreating(false);
      setNewName("");
      reloadContacts();
      openDrawer(sStr(data, "id"));
      setNotice(t("view.crm.contact_created", "Kontakt angelegt."));
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setCreateBusy(false);
    }
  };

  const meta = SUBTABS.find((s) => s.id === subtab) ?? SUBTABS[0]!;

  // DS-2b: Subtabs als zentrale Tiles-Tabs im PageHeader.
  const tileItems = useMemo<TabItem<SubTab>[]>(
    () =>
      SUBTABS.map((tab) => ({
        id: tab.id,
        label: tab.label,
        title: tab.title,
        icon: <LineIcon src={tab.icon} alt="" className="h-10 w-10 object-contain" />,
      })),
    [],
  );
  const totalPages = Math.max(1, Math.ceil(contactsTotal / PAGE_SIZE));
  const toggleExpanded = (id: string) =>
    setExpandedMsgs((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const cnt = (rec: Rec, k: string): number => sNum(rec, k);

  const contactsTable = (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 shadow-xs">
      {subtab === "kunden" && (
        <div className="flex shrink-0 items-center justify-between rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2 font-mono font-sans! text-xs text-[var(--ds-text-secondary)] dark:text-[var(--ds-text-secondary)]">
          <span className="font-bold">{t("view.crm.kunden_banner", "Kundenstamm (Debitoren 10000+): Aktive Auftraggeber, Zahlungsziele & Rechnungsbelege")}</span>
          <span>{t("view.crm.gobd_badge", "GoBD & DATEV synchron")}</span>
        </div>
      )}
      {subtab === "lieferanten" && (
        <div className="flex shrink-0 items-center justify-between rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2 font-mono font-sans! text-xs text-[var(--ds-warning)] dark:text-[var(--ds-warning)]">
          <span className="font-bold">{t("view.crm.lieferanten_banner", "Lieferantenstamm (Kreditoren 70000+): Externe Partner, SaaS-Tools & Aufwandskonten")}</span>
          <span>{t("view.crm.eingangsrechnung_badge", "Eingangsrechnungs-Workflow")}</span>
        </div>
      )}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border)] pb-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <span className="shrink-0 rounded-xl bg-[var(--ds-bg-subtle)] px-2.5 py-1 font-mono font-sans! text-xs font-bold ">
            {t("view.crm.hits", "{count} Treffer", { count: contactsTotal })}
          </span>
          <div className="relative min-w-[220px] max-w-sm flex-1">
            <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-[var(--ds-text-muted)]">🔍</span>
            <input
              id="crm-search-input"
              type="text"
              value={searchInput}
              placeholder={t("view.crm.search_placeholder", "Suchbegriff oder filter...")}
              aria-label={t("view.crm.search_placeholder", "Suchbegriff oder filter...")}
              className={`${inputCls} pl-8`}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>
          <select
            id="crm-filter-status"
            aria-label={t("view.crm.status_filter_label", "Status filtern")}
            className={selectCls}
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">{t("view.crm.all_status", "Alle Status")}</option>
            {statusOptions.map((s) => (
              <option key={s.status} value={s.status}>
                {s.status} ({s.count})
              </option>
            ))}
          </select>
          <select
            id="crm-filter-region"
            aria-label={t("view.crm.region_filter_label", "Region filtern")}
            className={selectCls}
            value={regionFilter}
            onChange={(e) => {
              setRegionFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">{t("view.crm.all_regions", "Alle Regionen")}</option>
            {regionOptions.map((r) => (
              <option key={r.region} value={r.region}>
                {r.region} ({r.count})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={resetFilters}
            title={t("view.crm.reset_filters_title", "Filter zurücksetzen")}
            className="cursor-pointer rounded-xl bg-[var(--secondary)] p-1.5 text-xs transition hover:bg-[var(--ds-bg-subtle)] "
          >
            🔄
          </button>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--ds-text-primary)] px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-[var(--ds-text-primary)] dark:hover:bg-[var(--ds-bg-subtle)]"
          >
            <span>+</span>
            <span>{t("view.crm.new_contact", "Neuer Kontakt")}</span>
          </button>
        </div>
      </div>
      {creating && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/40 p-2">
          <input
            type="text"
            value={newName}
            placeholder={t("view.crm.new_contact_name_ph", "Name des neuen Kontakts")}
            aria-label={t("view.crm.new_contact_name_ph", "Name des neuen Kontakts")}
            className={`${inputCls} min-w-0 flex-1`}
            disabled={createBusy}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void createContact();
            }}
          />
          <Button size="sm" variant="primary" onClick={() => void createContact()} disabled={createBusy || !newName.trim()}>
            {t("view.crm.create_contact", "Anlegen")}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setCreating(false)}>
            {t("view.crm.cancel", "Abbrechen")}
          </Button>
        </div>
      )}
      {contactsError && <ErrorBanner error={contactsError} t={t} />}
      <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-[var(--border)]">
        <table className="w-full border-collapse text-left">
          <thead className="sticky top-0 z-10 border-b border-[var(--border)] bg-[var(--ds-bg-page)] text-xs font-bold tracking-wider text-[var(--ds-text-muted)] uppercase select-none ">
            <tr>
              <th className="w-8 p-2.5 text-center">
                <input type="checkbox" aria-label={t("view.crm.select_all", "Alle auswählen")} className="rounded border-[var(--ds-border)]" />
              </th>
              <th className="p-2.5 whitespace-nowrap text-[var(--ds-success)] dark:text-[var(--ds-success)]">T {t("view.crm.th_name", "NAME")} ↑</th>
              <th className="p-2.5 whitespace-nowrap">T {t("view.crm.th_company", "UNTERNEHMEN")}</th>
              <th className="p-2.5 whitespace-nowrap">T {t("view.crm.th_role", "ROLLE / POSITION")}</th>
              <th className="w-10 p-2.5 text-center">{t("view.crm.th_photo", "FOTO")}</th>
              <th className="p-2.5 text-center whitespace-nowrap"># {t("view.crm.th_rating", "BEWERTUNG")}</th>
              <th className="p-2.5 whitespace-nowrap">≡ {t("view.crm.th_status", "STATUS")}</th>
              <th className="p-2.5 text-center whitespace-nowrap">{"{}"} {t("view.crm.th_messages", "NACHRICHTEN")}</th>
              <th className="p-2.5 whitespace-nowrap">📅 {t("view.crm.th_connected", "VERNETZT")}</th>
              <th className="p-2.5 whitespace-nowrap">T {t("view.crm.th_next_step", "NÄCHSTER SCHRITT")}</th>
              <th className="p-2.5 text-right whitespace-nowrap">{t("view.crm.th_actions", "AKTIONEN")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)] bg-[var(--card)]">
            {contactsLoading ? (
              <tr>
                <td colSpan={11} className="py-8 text-center font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
                  {t("view.crm.contacts_loading", "Lade Kontakte...")}
                </td>
              </tr>
            ) : contacts.length === 0 ? (
              <tr>
                <td colSpan={11} className="py-8 text-center font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
                  {t("view.crm.contacts_empty", "Keine Kontakte gefunden.")}
                </td>
              </tr>
            ) : (
              contacts.map((k) => {
                const id = sStr(k, "id");
                const avatar = sStr(k, "avatar_url") || sStr(k, "profilbild");
                const msgCount = sNum(k, "nachrichten_count");
                return (
                  <tr
                    key={id}
                    onClick={() => openDrawer(id)}
                    className="group cursor-pointer border-b border-[var(--border)] text-xs transition-colors hover:bg-[var(--ds-bg-page)] /50"
                  >
                    <td className="p-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" aria-label={sStr(k, "name")} className="rounded border-[var(--ds-border)] text-[var(--ds-accent)] focus:ring-0" />
                    </td>
                    <td className="p-2.5 font-bold whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-xs font-bold text-[var(--ds-success)] dark:bg-[var(--ds-bg-subtle)] dark:text-[var(--ds-success)]">
                          {sStr(k, "initials") || initialsOf(sStr(k, "name"))}
                        </div>
                        <span className="max-w-[160px] truncate group-hover:text-[var(--ds-accent)] dark:group-hover:text-[var(--ds-accent)]">
                          {sStr(k, "name") || t("view.crm.no_name", "Ohne Name")}
                        </span>
                      </div>
                    </td>
                    <td className="max-w-[170px] truncate p-2.5 text-[var(--ds-text-muted)]">{sStr(k, "unternehmen") || "—"}</td>
                    <td className="max-w-[170px] truncate p-2.5">{sStr(k, "rolle") || "—"}</td>
                    <td className="p-2.5 text-center">
                      {avatar ? (
                        <img
                          src={avatar}
                          alt=""
                          className="mx-auto h-6 w-6 rounded-full border border-[var(--border)] object-cover"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).style.display = "none";
                          }}
                        />
                      ) : (
                        <span className="opacity-40">-</span>
                      )}
                    </td>
                    <td className="p-2.5 text-center whitespace-nowrap">
                      {sNum(k, "rating") > 0 ? (
                        <span className="text-xs tracking-tighter text-[var(--ds-warning)]" title={t("view.crm.rating_title", "Rating: {rating}/5", { rating: sNum(k, "rating") })}>
                          {ratingStars(sNum(k, "rating"))}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-300 dark:text-[var(--ds-text-secondary)]">—</span>
                      )}
                    </td>
                    <td className="p-2.5 whitespace-nowrap">
                      <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-semibold ${statusPillClass(sStr(k, "status"))}`}>
                        {sStr(k, "status") || "Vernetzt"}
                      </span>
                    </td>
                    <td className="p-2.5 text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => openDrawer(id, "nachrichten")}
                        title={t("view.crm.history_tooltip", "Nachrichtenverlauf ({count})", { count: msgCount })}
                        className="mx-auto flex cursor-pointer items-center gap-1 rounded-md border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2 py-0.5 font-mono font-sans! text-xs text-[var(--ds-success)] transition hover:bg-[var(--ds-bg-subtle)] dark:bg-[var(--ds-bg-subtle)] dark:text-[var(--ds-success)] dark:hover:bg-[var(--ds-bg-subtle)]"
                      >
                        <span>💬</span>
                        <span>{t("view.crm.history", "Verlauf")}</span>
                        {msgCount > 0 && <span className="text-xs font-bold">({msgCount})</span>}
                      </button>
                    </td>
                    <td className="p-2.5 font-mono font-sans! text-xs whitespace-nowrap text-[var(--ds-text-muted)]">{dateShort(k.vernetzt_am)}</td>
                    <td className="max-w-[140px] truncate p-2.5 text-xs text-[var(--ds-text-muted)]">{sStr(k, "naechster_schritt") || "—"}</td>
                    <td className="p-2.5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => openDrawer(id)}
                        className="inline-flex cursor-pointer items-center gap-0.5 font-bold text-[var(--ds-success)] hover:text-[var(--ds-success)] hover:underline dark:text-[var(--ds-success)]"
                      >
                        <span>{t("view.crm.edit", "Bearbeiten")}</span>
                        <span>↗</span>
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[var(--border)] pt-2">
        <div className="flex items-center gap-2 font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          <span>{t("view.crm.sqlite_hint", "SQLite WAL Engine · Direkter DB-Zugriff")}</span>
        </div>
        {totalPages <= 1 ? (
          <span className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
            {t("view.crm.pagination_range", "{from}–{to} von {total}", {
              from: contactsTotal === 0 ? 0 : (page - 1) * PAGE_SIZE + 1,
              to: Math.min(page * PAGE_SIZE, contactsTotal),
              total: contactsTotal,
            })}
          </span>
        ) : (
          <div className="flex items-center gap-2 font-mono font-sans! text-xs">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--secondary)] px-2.5 py-1 transition hover:bg-[var(--ds-bg-subtle)] disabled:cursor-not-allowed disabled:opacity-30 "
            >
              {t("view.crm.prev_page", "◀ Vorige")}
            </button>
            <span className="text-[var(--ds-text-muted)]">{t("view.crm.page_of", "Seite {page} von {total}", { page, total: totalPages })}</span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--secondary)] px-2.5 py-1 transition hover:bg-[var(--ds-bg-subtle)] disabled:cursor-not-allowed disabled:opacity-30 "
            >
              {t("view.crm.next_page", "Nächste ▶")}
            </button>
          </div>
        )}
      </div>
    </div>
  );

  const dirPill = (id: string, label: string, count: number) => (
    <button
      type="button"
      key={id}
      onClick={() => setMsgDirection(id)}
      className={`cursor-pointer rounded-lg px-3 py-1 transition ${
        msgDirection === id
          ? "bg-[var(--ds-text-primary)] text-white "
          : "text-[var(--foreground)] hover:bg-[var(--secondary)]"
      }`}
    >
      {label} ({count})
    </button>
  );
  const chPill = (id: string, label: string, count: number) => (
    <button
      type="button"
      key={id}
      onClick={() => setMsgChannel(id)}
      className={`cursor-pointer rounded-full px-3 py-1 transition ${
        msgChannel === id
          ? "border border-[var(--ds-text-primary)] bg-[var(--ds-text-primary)] font-bold text-[var(--ds-bg-page)]"
          : "border border-[var(--border)] bg-[var(--secondary)] font-medium hover:border-[var(--ds-accent)]"
      }`}
    >
      {label} ({count})
    </button>
  );

  let lastMsgDate = "";
  const messagesFeed = messagesLoading ? (
    <div className="p-8 text-center font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{t("view.crm.messages_loading", "Lade Nachrichten...")}</div>
  ) : messages.length === 0 ? (
    <div className="p-8 text-center font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{t("view.crm.messages_empty", "Keine Nachrichten für diesen Filter gefunden.")}</div>
  ) : (
    messages.map((m) => {
      const mid = sStr(m, "message_id") || `${sStr(m, "contact_id")}-${sStr(m, "date")}-${sStr(m, "text").slice(0, 24)}`;
      const msgDate = (sStr(m, "date") || sStr(m, "timestamp")).slice(0, 10);
      const showSep = msgDate !== "" && msgDate !== lastMsgDate;
      if (showSep) lastMsgDate = msgDate;
      const text = sStr(m, "text");
      const isLong = text.length > 280;
      const expanded = expandedMsgs.includes(mid);
      const channel = sStr(m, "channel") || sStr(m, "type");
      return (
        <div key={mid}>
          {showSep && (
            <div className="my-4 flex items-center">
              <div className="flex-grow border-t border-[var(--border)]" />
              <span className="mx-3 flex-shrink rounded-full border border-[var(--border)] bg-[var(--secondary)] px-3 py-1 font-mono font-sans! text-xs font-bold text-[var(--ds-text-muted)]">{msgDate}</span>
              <div className="flex-grow border-t border-[var(--border)]" />
            </div>
          )}
          <div className="mb-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs transition hover:border-[var(--ds-accent)] dark:hover:border-[var(--ds-text-primary)]">
            <div className="flex items-start gap-3">
              <button
                type="button"
                onClick={() => sStr(m, "contact_id") && openDrawer(sStr(m, "contact_id"))}
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--ds-text-primary)] text-xs font-bold text-white"
              >
                {initialsOf(sStr(m, "contact_name") || "??")}
              </button>
              <div className="min-w-0 flex-1">
                <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => sStr(m, "contact_id") && openDrawer(sStr(m, "contact_id"))}
                    className="cursor-pointer font-bold hover:text-[var(--ds-accent)] dark:hover:text-[var(--ds-accent)]"
                  >
                    {sStr(m, "contact_name")}
                  </button>
                  <span className="text-xs text-[var(--ds-text-muted)]">{sStr(m, "contact_company")}</span>
                  {channel === "linkedin" ? (
                    <span className="rounded-full border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2 py-0.5 font-mono font-sans! text-xs font-bold text-[var(--ds-text-secondary)] dark:bg-[var(--ds-bg-subtle)] dark:text-[var(--ds-text-secondary)]">LinkedIn</span>
                  ) : (
                    <span className="rounded-full border border-[var(--ds-border)]/40 bg-[var(--ds-bg-subtle)] px-2 py-0.5 font-mono font-sans! text-xs font-bold text-[var(--ds-text-secondary)] ">{channel}</span>
                  )}
                  <span className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{sStr(m, "date") || sStr(m, "timestamp")}</span>
                  <span className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">— {sStr(m, "sender")}</span>
                </div>
                <div className="mt-1.5 font-sans text-xs leading-relaxed whitespace-pre-line">{isLong && !expanded ? `${text.slice(0, 280)}...` : text}</div>
                {isLong && (
                  <button type="button" onClick={() => toggleExpanded(mid)} className="mt-1.5 flex cursor-pointer items-center gap-0.5 text-xs font-bold text-[var(--ds-accent)] hover:underline dark:text-[var(--ds-accent)]">
                    <span>{expanded ? t("view.crm.show_less", "▲ Weniger anzeigen") : t("view.crm.show_full", "▼ Vollständige Anzeige")}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      );
    })
  );

  const reportCards = useMemo(() => {
    if (!report) return [];
    return [
      { label: t("view.crm.kpi_active", "Aktive Kontakte"), icon: "👥", value: String(sNum(report, "active_contacts")) },
      { label: t("view.crm.kpi_reply_rate", "Antwortrate"), icon: "💬", value: `${sNum(report, "reply_rate")} %` },
      { label: t("view.crm.kpi_meeting_rate", "Meeting-Rate"), icon: "📅", value: `${sNum(report, "meeting_rate")} %` },
      { label: t("view.crm.kpi_exec_search", "Personalberater/Führ..."), icon: "🎯", value: String(sNum(report, "executive_search_count")) },
      { label: t("view.crm.kpi_stagnated", "Stagniert"), icon: "⏱️", value: String(sNum(report, "stagnated_count")) },
      { label: t("view.crm.kpi_next_appointments", "Nächste Termine"), icon: "📅", value: String(sNum(report, "next_termine_count")) },
    ];
  }, [report, t]);

  const barRow = (label: string, count: number, pct: number, barClass: string) => (
    <div key={label} className="mb-2.5 space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium">{label}</span>
        <span className="font-mono font-sans! font-bold text-[var(--ds-text-muted)]">
          {count}
          {pct !== undefined && pct !== null ? ` (${pct} %)` : ""}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--ds-bg-subtle)] ">
        <div className={`h-2 rounded-full transition-all duration-500 ${barClass}`} style={{ width: `${Math.min(Math.max(pct || 0, 0), 100)}%` }} />
      </div>
    </div>
  );

  const reportPersonRow = (c: Rec, initials: string, dark = false) => (
    <div
      key={sStr(c, "id")}
      onClick={() => openDrawer(sStr(c, "id"))}
      className="mb-1.5 flex cursor-pointer items-center justify-between rounded-xl border border-transparent p-2 transition hover:border-[var(--border)] hover:bg-[var(--ds-bg-page)] /60"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${dark ? "bg-[var(--ds-text-primary)]" : "bg-slate-700"}`}>{initials}</div>
        <div className="min-w-0">
          <div className="truncate text-xs font-bold">{sStr(c, "name")}</div>
          <div className="truncate text-xs text-[var(--ds-text-muted)]">{sStr(c, "company")}</div>
        </div>
      </div>
      <span className="ml-2 shrink-0 font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{sStr(c, "date")}</span>
    </div>
  );

  return (
    <PageShell
      id="view-addresses"
      noScroll
      padded={false}
      className="bg-[var(--ds-bg-page)] text-[var(--ds-text-primary)]"
      header={
        <PageHeader
          title={<span id="addresses-main-title">{meta.title}</span>}
          subtitle={<span id="addresses-main-subtitle">{meta.subtitle}</span>}
          onHelp={() => openContextHelp("crm")}
          helpTitle={t("view.crm.title_help", "Hilfe zu Adressen & CRM")}
          badge={
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="shrink-0 rounded-full border border-[color-mix(in_srgb,var(--ds-accent)_25%,transparent)] bg-[var(--ds-bg-subtle)] px-2 py-0.5 font-mono font-sans! text-xs font-bold text-[var(--ds-accent)] dark:text-[var(--ds-accent)]">
                {t("view.crm.tenant_badge", "Mandant: archon-systems")}
              </span>
              <span className="shrink-0 rounded-full border border-[var(--border)] bg-[var(--secondary)] px-2 py-0.5 font-mono font-sans! text-xs font-bold">
                {t("view.crm.contacts_count", "{count} Kontakte", { count: contactsTotal })}
              </span>
              <span className="flex shrink-0 items-center gap-1 rounded-full border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2 py-0.5 font-mono font-sans! text-xs font-bold text-[var(--ds-success)] dark:text-[var(--ds-success)]">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                <span>SQLite Engine (WAL)</span>
              </span>
            </span>
          }
          actions={
            <button
              type="button"
              onClick={syncCurrent}
              title={t("view.crm.sync_title", "Inhalte aktualisieren (Sync)")}
              aria-label="Sync"
              className="flex shrink-0 cursor-pointer flex-col items-center justify-center gap-0.5 border-0 bg-transparent px-1.5 py-1 hover:opacity-80"
            >
              <LineIcon src="/static/img/sync_icon.png" alt="Sync" className="h-10 w-10 object-contain" />
              <span className="text-xs font-bold tracking-wider text-[var(--ds-text-secondary)] uppercase">Sync</span>
            </button>
          }
          tabs={
            <Tabs
              variant="tiles"
              id="crm-tab"
              items={tileItems}
              value={subtab}
              onChange={(id) => switchSubtab(id)}
              aria-label={meta.title}
              className="pb-2.5"
            />
          }
        />
      }
    >

      {notice && <Banner tone="success" title={notice} onDismiss={() => setNotice(null)} />}

      <div className="flex min-h-0 w-full flex-1 flex-col gap-2 overflow-hidden p-2">
        {isContactsFamily && contactsTable}

        {subtab === "nachrichten" && (
          <div className="flex min-h-0 w-full flex-1 flex-col gap-2.5 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs">
            <div className="flex shrink-0 flex-col gap-2.5 border-b border-[var(--border)] pb-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative min-w-[260px] flex-1">
                  <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-[var(--ds-text-muted)]">🔍</span>
                  <input
                    type="text"
                    value={msgSearch}
                    placeholder={t("view.crm.msg_search_placeholder", "Nachrichten durchsuchen (Name, Text...)")}
                    aria-label={t("view.crm.msg_search_placeholder", "Nachrichten durchsuchen (Name, Text...)")}
                    className={`${inputCls} pl-8`}
                    onChange={(e) => setMsgSearch(e.target.value)}
                  />
                </div>
                <select aria-label={t("view.crm.msg_sort_label", "Sortierung")} className={selectCls} value={msgSort} onChange={(e) => setMsgSort(e.target.value)}>
                  <option value="newest">{t("view.crm.sort_newest", "Neueste zuerst")}</option>
                  <option value="oldest">{t("view.crm.sort_oldest", "Älteste zuerst")}</option>
                </select>
                <div className="flex items-center rounded-xl border border-[var(--border)] bg-[var(--secondary)] p-0.5 text-xs font-semibold">
                  {dirPill("all", t("view.crm.dir_all", "Alle"), cnt(directionCounts, "all"))}
                  {dirPill("received", t("view.crm.dir_received", "📥 Erhalten"), cnt(directionCounts, "received"))}
                  {dirPill("sent", t("view.crm.dir_sent", "📤 Gesendet"), cnt(directionCounts, "sent"))}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {chPill("all", t("view.crm.ch_all", "Alle"), cnt(channelCounts, "all"))}
                {chPill("linkedin", "🔗 LinkedIn", cnt(channelCounts, "linkedin"))}
                {chPill("email", "✉️ E-Mail", cnt(channelCounts, "email"))}
                {chPill("meeting", "👥 Treffen", cnt(channelCounts, "meeting"))}
                {chPill("audio", "🎙️ Audio-Diktat", cnt(channelCounts, "audio"))}
                {chPill("note", "📝 Notiz", cnt(channelCounts, "note"))}
              </div>
            </div>
            {messagesError && <ErrorBanner error={messagesError} t={t} />}
            <div id="crm-messages-feed" className="min-h-0 flex-1 overflow-y-auto pr-1">
              {messagesFeed}
            </div>
          </div>
        )}

        {subtab === "kalender" && (
          <div className="flex min-h-0 w-full flex-1 flex-col gap-3 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs">
            <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] pb-2">
              <div className="flex items-center gap-2 text-xs font-bold">
                <span>📅</span>
                <span>{t("view.crm.calendar_heading", "Terminübersicht, Google-Kalender Sync & Fristen")}</span>
              </div>
              <Button size="sm" variant="secondary" onClick={() => void loadCalendar()}>
                {t("view.crm.refresh", "Aktualisieren")}
              </Button>
            </div>
            {calendarError && <ErrorBanner error={calendarError} t={t} />}
            <div id="crm-calendar-container" className="min-h-0 flex-1 overflow-y-auto">
              {calendarLoading ? (
                <LoadingBlock t={t} label={t("view.crm.calendar_loading", "Lade Kalendertermine & Follow-ups...")} />
              ) : events.length === 0 ? (
                <div className="p-12 text-center">
                  <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--ds-bg-subtle)] text-xl text-[var(--ds-text-muted)] ">📅</div>
                  <div className="text-sm font-bold">{t("view.crm.calendar_empty_title", "Keine anstehenden Termine")}</div>
                  <div className="mt-1 text-xs text-[var(--ds-text-muted)]">
                    {t("view.crm.calendar_empty_hint", "Über den Datensatz-Drawer können Sie neue Google- und CRM-Termine anlegen.")}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {events.map((ev) => (
                    <div key={sStr(ev, "id")} className="flex items-start justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs">
                      <div className="flex items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl border border-[var(--ds-border)]/50 bg-[var(--ds-bg-subtle)] text-xs font-bold text-[var(--ds-accent)] dark:bg-[var(--ds-bg-subtle)] dark:text-[var(--ds-accent)]">
                          <span>📅</span>
                        </div>
                        <div>
                          <div className="text-xs font-bold">{sStr(ev, "title")}</div>
                          <div className="mt-0.5 font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
                            {sStr(ev, "start")}
                            {sStr(ev, "location") ? ` · 📍 ${sStr(ev, "location")}` : ""}
                          </div>
                          {sStr(ev, "notes") && <div className="mt-1 text-xs text-[var(--ds-text-muted)]">{sStr(ev, "notes")}</div>}
                        </div>
                      </div>
                      {sStr(ev, "contact_id") && (
                        <button
                          type="button"
                          onClick={() => openDrawer(sStr(ev, "contact_id"))}
                          className="shrink-0 cursor-pointer rounded-lg px-2.5 py-1 text-xs font-bold text-[var(--ds-accent)] transition hover:bg-[var(--ds-bg-subtle)] dark:hover:bg-[var(--ds-bg-subtle)]"
                        >
                          {t("view.crm.open_contact", "Kontakt öffnen ↗")}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {subtab === "bericht" && (
          <div className="min-h-0 w-full flex-1 overflow-y-auto p-1">
            {reportError ? (
              <ErrorBanner error={reportError} t={t} />
            ) : reportLoading || !report ? (
              <LoadingBlock t={t} label={t("view.crm.report_loading", "Berechne CRM-Missionskontrolle & Netzwerk-Analytics...")} />
            ) : (
              <div id="crm-bericht-container" className="space-y-4">
                <div className="mb-4 grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  {reportCards.map((c) => (
                    <div key={c.label} className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 shadow-xs">
                      <div className="mb-1 flex items-center justify-between text-xs font-bold tracking-wider text-[var(--ds-text-muted)] uppercase">
                        <span>{c.label}</span>
                        <span className="text-sm">{c.icon}</span>
                      </div>
                      <div className="text-2xl font-black tracking-tight">{c.value}</div>
                    </div>
                  ))}
                </div>
                <div className="grid min-h-0 grid-cols-1 gap-3 lg:grid-cols-12">
                  <div className="flex flex-col gap-3 lg:col-span-4">
                    <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs">
                      <h3 className="mb-3 flex items-center gap-1.5 text-xs font-bold">
                        <span className="text-[var(--ds-success)]">📊</span>
                        <span>{t("view.crm.chart_roles", "Rollen-Verteilung")}</span>
                      </h3>
                      {(Array.isArray(report.role_breakdown) ? (report.role_breakdown as Rec[]) : []).map((rb) =>
                        barRow(sStr(rb, "role"), sNum(rb, "count"), sNum(rb, "pct"), "bg-[var(--ds-text-primary)] dark:bg-[var(--ds-accent)]"),
                      )}
                    </div>
                    <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs">
                      <h3 className="mb-3 flex items-center gap-1.5 text-xs font-bold">
                        <span className="text-[var(--ds-success)]">≡</span>
                        <span>{t("view.crm.chart_status", "Status-Verteilung")}</span>
                      </h3>
                      {(Array.isArray(report.status_breakdown) ? (report.status_breakdown as Rec[]) : []).map((sb) => {
                        const count = sNum(sb, "count");
                        const totalAct = sNum(report, "active_contacts") || 1;
                        const pct = Math.min(Math.round((count / totalAct) * 100), 100);
                        return barRow(sStr(sb, "status"), count, pct, "bg-emerald-500");
                      })}
                    </div>
                  </div>
                  <div className="flex flex-col gap-3 lg:col-span-4">
                    <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs">
                      <h3 className="mb-3 flex items-center gap-1.5 text-xs font-bold">
                        <span className="text-[var(--ds-accent)]">👥</span>
                        <span>{t("view.crm.latest_contacts", "Letzte Kontakte")}</span>
                      </h3>
                      <div className="space-y-1">
                        {(Array.isArray(report.recent_contacts) ? (report.recent_contacts as Rec[]) : []).length === 0 ? (
                          <div className="text-xs text-[var(--ds-text-muted)]">{t("view.crm.latest_empty", "Keine Kontakte geladen.")}</div>
                        ) : (
                          (report.recent_contacts as Rec[]).map((rc) => reportPersonRow(rc, sStr(rc, "initials") || initialsOf(sStr(rc, "name"))))
                        )}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs">
                      <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold">
                        <span className="text-[var(--ds-warning)]">📅</span>
                        <span>{t("view.crm.next_appointments", "Nächste Termine & Interviews")}</span>
                      </h3>
                      <div className="py-2 text-xs text-[var(--ds-text-muted)] italic">
                        {t("view.crm.next_appointments_hint", "{count} anstehende Termine — Details im Kalender-Tab.", { count: sNum(report, "next_termine_count") })}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col gap-3 lg:col-span-4">
                    <div className="flex-1 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs">
                      <h3 className="mb-3 flex items-center justify-between text-xs font-bold">
                        <span className="flex items-center gap-1.5 text-[var(--ds-success)] dark:text-[var(--ds-success)]">
                          <span>⚡</span>
                          <span>{t("view.crm.todo_title", "Was heute tun?")}</span>
                        </span>
                      </h3>
                      <div className="mb-4">
                        <div className="mb-2 flex items-center justify-between text-xs font-bold">
                          <span className="flex items-center gap-1 text-[var(--ds-success)] dark:text-[var(--ds-success)]">
                            <span>⏱️</span>
                            <span>{t("view.crm.todo_check", "Aktive Kontakte prüfen")}</span>
                          </span>
                          <span className="font-mono font-sans! text-[var(--ds-text-muted)]">{sNum(report, "stagnated_count")}</span>
                        </div>
                        {(Array.isArray(report.action_items_check) ? (report.action_items_check as Rec[]) : []).map((ac) =>
                          reportPersonRow(ac, initialsOf(sStr(ac, "name")), true),
                        )}
                      </div>
                      <div>
                        <div className="mb-2 flex items-center justify-between text-xs font-bold">
                          <span className="flex items-center gap-1 text-[var(--ds-accent)] dark:text-[var(--ds-accent)]">
                            <span>🎯</span>
                            <span>{t("view.crm.todo_recruiters", "Recruiter / Executive-Search ansprechen")}</span>
                          </span>
                          <span className="font-mono font-sans! text-[var(--ds-text-muted)]">
                            {Array.isArray(report.action_items_recruiter) ? report.action_items_recruiter.length : 0}
                          </span>
                        </div>
                        {(Array.isArray(report.action_items_recruiter) ? (report.action_items_recruiter as Rec[]) : []).map((rc) =>
                          reportPersonRow(rc, initialsOf(sStr(rc, "name"))),
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {drawerId && (
        <ContactDrawer
          contactId={drawerId}
          initialTab={drawerTab}
          onClose={closeDrawer}
          onChanged={reloadContacts}
        />
      )}
    </PageShell>
  );
}

export default AddressesView;
