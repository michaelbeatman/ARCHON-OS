/* Vorgänge & Verträge — native Ansicht (P2b, 13.12.2026).
 *
 * Ersetzt die generierte OperationsErpView + 3 Substate-Kopien + das
 * ErpBankImportModal (DialogHost). Verträge trägt das Backend nicht als
 * eigene Liste — die Panel-Karten sind der statische Capture-Inhalt
 * (dokumentiert im Legacy-Backlog). Mandant fest "archon-systems"
 * (Classic-Fallback der getActiveCompanyId).
 *
 * Vertrag (erp_studio.js-Originale):
 *   GET  /api/erp/documents?company_id=        → {items:[...]}
 *   POST /api/erp/documents                     ← {company_id, doc_type, status, entity_id, notes, lines}
 *   POST /api/erp/documents/{id}/convert        ← {company_id, target_doc_type:"invoice"}
 *   GET  /api/erp/documents/{id}/xrechnung.xml | zugferd.pdf (Download)
 *   GET  /api/erp/export/datev.csv?company_id=
 *   GET  /api/erp/bank/transactions?company_id=
 *   POST /api/erp/bank/import                   ← {company_id, content, format:"auto", auto_mark_paid}
 *   GET  /api/erp/items?company_id=&item_type=all (Builder-Auswahl)
 *   GET  /api/erp/entities?company_id=          (Builder + Pipeline)
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { openContextHelp } from "@/shell/ContextHelpDialog";
import { FileSpreadsheet, HelpCircle, Landmark, Plus, Upload, X } from "lucide-react";
import { Button } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Banner, Busy, ErrorBanner, Field, LoadingBlock } from "../settings/SettingsKit";
import { toSettingsError, type SettingsError } from "../settings/shared";

type DocRecord = Record<string, unknown>;
type EntRecord = Record<string, unknown>;
type ItemRecord = Record<string, unknown>;
type TxRecord = Record<string, unknown>;

const COMPANY_ID = "archon-systems";

const str = (v: unknown): string => (v === undefined || v === null ? "" : String(v));
const num = (v: unknown): number => {
  const n = parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : 0;
};

const SUBTABS = [
  { id: "offers", icon: "/static/img/cadre_icons/berichte.png", labelKey: "view.operations_erp.tab_offers", fallback: "Angebote/AB" },
  { id: "pipeline", icon: "/static/img/cadre_icons/kanban.png", labelKey: "view.operations_erp.tab_pipeline", fallback: "Pipeline" },
  { id: "contracts", icon: "/static/img/cadre_icons/finance_contracts.png", labelKey: "view.operations_erp.tab_contracts", fallback: "Verträge" },
] as const;
type SubTab = (typeof SUBTABS)[number]["id"];

const DOC_BADGE: Record<string, string> = {
  offer: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20",
  order: "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20",
  invoice: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
};

function renderStars(rating: unknown): string {
  const r = Math.max(0, Math.min(5, parseInt(String(rating || 0), 10) || 0));
  return "★".repeat(r) + "☆".repeat(5 - r);
}

function fmtDate(v: unknown): string {
  const s = str(v);
  if (!s) return "—";
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString();
}

const inputCls =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--secondary)] px-2.5 py-1.5 text-xs text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-indigo-500";
const selectCls =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--secondary)] px-2.5 py-1.5 text-xs font-semibold text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-indigo-500";

interface BuilderLine {
  itemId: string;
  qty: string;
}

export function OperationsErpView() {
  const { t } = useI18n();
  const [subtab, setSubtab] = useState<SubTab>("offers");
  const [documents, setDocuments] = useState<DocRecord[]>([]);
  const [entities, setEntities] = useState<EntRecord[]>([]);
  const [items, setItems] = useState<ItemRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<SettingsError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [convertingId, setConvertingId] = useState<string | null>(null);

  // Doc-Builder
  const [docType, setDocType] = useState("offer");
  const [entityId, setEntityId] = useState("");
  const [lines, setLines] = useState<BuilderLine[]>([{ itemId: "", qty: "1" }]);
  const [notes, setNotes] = useState("");
  const [builderStatus, setBuilderStatus] = useState<string | null>(null);
  const [isSavingDoc, setIsSavingDoc] = useState(false);

  // Bank-Import
  const [bankOpen, setBankOpen] = useState(false);
  const [bankRaw, setBankRaw] = useState("");
  const [bankAutoPaid, setBankAutoPaid] = useState(false);
  const [bankSummary, setBankSummary] = useState<string | null>(null);
  const [bankBusy, setBankBusy] = useState(false);
  const [txs, setTxs] = useState<TxRecord[]>([]);

  const loadDocuments = useCallback(async () => {
    const data = await apiFetch<{ items?: DocRecord[] }>(`/api/erp/documents?company_id=${encodeURIComponent(COMPANY_ID)}`);
    setDocuments(Array.isArray(data?.items) ? data.items : []);
  }, []);

  const reload = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [docs, ents, its] = await Promise.all([
        apiFetch<{ items?: DocRecord[] }>(`/api/erp/documents?company_id=${encodeURIComponent(COMPANY_ID)}`),
        apiFetch<{ entities?: EntRecord[]; items?: EntRecord[] }>(`/api/erp/entities?company_id=${encodeURIComponent(COMPANY_ID)}`).catch(() => null),
        apiFetch<{ items?: ItemRecord[] }>(`/api/erp/items?company_id=${encodeURIComponent(COMPANY_ID)}&item_type=all`).catch(() => null),
      ]);
      setDocuments(Array.isArray(docs?.items) ? docs.items : []);
      const entList = ents && (Array.isArray(ents.entities) ? ents.entities : Array.isArray(ents.items) ? ents.items : []);
      setEntities(Array.isArray(entList) ? entList : []);
      setItems(Array.isArray(its?.items) ? its.items : []);
    } catch (err) {
      setError(toSettingsError(err, t("view.operations_erp.load_failed", "Vorgänge konnten nicht geladen werden.")));
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const loadTxs = useCallback(async () => {
    try {
      const data = await apiFetch<{ items?: TxRecord[] }>(`/api/erp/bank/transactions?company_id=${encodeURIComponent(COMPANY_ID)}`);
      setTxs(Array.isArray(data?.items) ? data.items : []);
    } catch {
      setTxs([]);
    }
  }, []);

  useEffect(() => {
    if (bankOpen) void loadTxs();
  }, [bankOpen, loadTxs]);

  // Builder-Defaults, sobald Stammdaten da sind (Classic: populateOfferBuilderSelects)
  useEffect(() => {
    if (!entityId && entities.length) setEntityId(str(entities[0]?.id));
    if (items.length && lines.every((l) => !l.itemId)) {
      setLines((prev) => prev.map((l, i) => (i === 0 ? { ...l, itemId: str(items[0]?.id) } : l)));
    }
    // nur bei Erstbefüllung
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entities, items]);

  const offersVolume = useMemo(
    () =>
      documents
        .filter((d) => str(d.doc_type) === "offer" && str(d.status) !== "cancelled")
        .reduce((acc, d) => acc + num(d.amount_net), 0),
    [documents],
  );
  const offersCount = useMemo(() => documents.filter((d) => str(d.doc_type) === "offer").length, [documents]);
  const wonVolume = useMemo(
    () => documents.filter((d) => str(d.doc_type) === "invoice").reduce((acc, d) => acc + num(d.amount_gross), 0),
    [documents],
  );

  const entityName = (id: unknown): string => {
    const ent = entities.find((e) => str(e.id) === str(id));
    return ent ? str(ent.display_name || ent.name || ent.id) : str(id);
  };

  const convertToInvoice = async (doc: DocRecord) => {
    const docId = str(doc.id);
    if (!docId || convertingId) return;
    setConvertingId(docId);
    setError(null);
    try {
      const r = await fetch(`/api/erp/documents/${encodeURIComponent(docId)}/convert`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company_id: COMPANY_ID, target_doc_type: "invoice" }),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setNotice(t("view.operations_erp.converted_notice", "Angebot in Rechnung umgewandelt."));
      void loadDocuments();
    } catch (err) {
      setError(toSettingsError(err, t("view.operations_erp.convert_failed", "Umwandlung in Rechnung fehlgeschlagen — es wurde nichts gebucht.")));
    } finally {
      setConvertingId(null);
    }
  };

  const resetBuilder = () => {
    setDocType("offer");
    setEntityId(entities.length ? str(entities[0]?.id) : "");
    setLines([{ itemId: items.length ? str(items[0]?.id) : "", qty: "1" }]);
    setNotes("");
    setBuilderStatus(null);
  };

  const submitDocument = async () => {
    if (!entityId) {
      setBuilderStatus(t("view.operations_erp.entity_required", "Bitte zuerst einen Kunden/Geschäftspartner auswählen."));
      return;
    }
    const payloadLines = lines
      .map((l) => {
        const itm = items.find((i) => str(i.id) === l.itemId);
        return itm ? { item_id: l.itemId, title: str(itm.title), quantity: parseFloat(l.qty) || 1 } : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    setIsSavingDoc(true);
    setBuilderStatus(null);
    try {
      const res = await fetch("/api/erp/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company_id: COMPANY_ID,
          doc_type: docType,
          status: docType === "invoice" ? "booked" : "sent",
          entity_id: entityId,
          notes,
          lines: payloadLines,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { detail?: string };
      if (!res.ok) {
        setBuilderStatus(`${t("view.operations_erp.error_prefix", "Fehler: ")}${data.detail || res.status} — ${t("view.operations_erp.nothing_booked", "es wurde nichts gebucht.")}`);
        return;
      }
      setBuilderStatus(`${t("view.operations_erp.saved", "Gespeichert")} ${new Date().toLocaleTimeString()}`);
      void loadDocuments();
    } catch {
      setBuilderStatus(t("view.operations_erp.offline", "Beleg konnte nicht angelegt werden — der Server war nicht erreichbar."));
    } finally {
      setIsSavingDoc(false);
    }
  };

  const submitBankImport = async () => {
    const content = bankRaw.trim();
    if (!content) return;
    setBankBusy(true);
    setBankSummary(null);
    try {
      const resp = await fetch("/api/erp/bank/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company_id: COMPANY_ID, content, format: "auto", auto_mark_paid: bankAutoPaid }),
      });
      const res = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resp.ok) {
        setBankSummary(str(res.detail) || `HTTP ${resp.status}`);
        return;
      }
      setBankSummary(
        t("view.operations_erp.bank_import_summary", "Import: {imported} neu ({dups} Duplikate übersprungen) · OPOS-Treffer: {matched} · Auto-bezahlt: {paid}", {
          imported: num(res.imported),
          dups: num(res.duplicates_skipped),
          matched: num(res.matched),
          paid: num(res.auto_paid),
        }),
      );
      void loadTxs();
      void loadDocuments();
    } catch {
      setBankSummary(t("view.operations_erp.bank_import_network", "Import fehlgeschlagen (Server nicht erreichbar)."));
    } finally {
      setBankBusy(false);
    }
  };

  const onBankFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      setBankRaw(await file.text());
    } catch {
      /* Text bleibt unverändert */
    }
  };

  const meta =
    subtab === "pipeline"
      ? {
          title: t("ui.erp_studio.ops_tab_pipeline_title", "Vorgänge & Verträge — Deal-Pipeline & Umsatz-Forecast"),
          subtitle: t("ui.erp_studio.ops_tab_pipeline_subtitle", "Qualifizierte LinkedIn-Leads, offene Angebote und realisiertes Rechnungsvolumen im Phasen-Überblick"),
        }
      : subtab === "contracts"
        ? {
            title: t("ui.erp_studio.ops_tab_contracts_title", "Vorgänge & Verträge — Vertrags- & Fristenradar"),
            subtitle: t("ui.erp_studio.ops_tab_contracts_subtitle", "Aktive SLA-Rahmenverträge, Lieferanten-Kontrakte, Kündigungsfristen und Vorlagen-Studio-Anbindung"),
          }
        : {
            title: t("ui.erp_studio.ops_tab_offers_title", "Vorgänge & Verträge — Angebote (ANG) & Aufträge (AB)"),
            subtitle: t("ui.erp_studio.ops_tab_offers_subtitle", "Nuclos-Belegfluss: Angebot kalkulieren -> Auftrag bestätigen -> 1-Klick-Wandlung in GoBD-Rechnung (RE)"),
          };

  const txBadge = (status: unknown): string => {
    const s = str(status);
    if (s === "paid_applied") return "bg-emerald-500/15 text-emerald-600";
    if (s === "matched") return "bg-amber-500/15 text-amber-600";
    return "bg-slate-500/15 text-[var(--muted-foreground)]";
  };

  return (
    <div id="view-operations-erp" className="flex h-full w-full max-w-full flex-col overflow-hidden bg-[var(--background)] text-[var(--foreground)]" style={{ minHeight: "0px" }}>
      <header className="flex h-20 max-h-20 min-h-20 w-full shrink-0 items-center justify-between gap-3 overflow-visible border-b border-[var(--border)] bg-[var(--card)] px-5">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-[28px] leading-none font-medium tracking-tight" style={{ margin: 0 }}>
                {meta.title}
              </h2>
              <button
                type="button"
                onClick={() => openContextHelp("operations_erp")}
                title={t("view.operations_erp.title_help", "Hilfe zu Vorgänge & Verträge")}
                className="flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center self-start rounded-full text-[var(--muted-foreground)] transition hover:bg-[var(--secondary)] hover:text-sky-500"
                style={{ marginTop: "-2px" }}
              >
                <HelpCircle className="h-4 w-4" />
              </button>
              <span className="shrink-0 rounded-full border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-600 dark:text-amber-400">
                {t("view.operations_erp.volume_badge", "Angebotsvolumen: {vol} EUR netto", { vol: offersVolume.toFixed(2) })}
              </span>
            </div>
            <p className="mt-1 truncate text-xs font-semibold text-[var(--muted-foreground)]">{meta.subtitle}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {SUBTABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              id={`ops-erp-tab-${tab.id}`}
              onClick={() => setSubtab(tab.id)}
              className={`flex h-[72px] min-w-14 cursor-pointer flex-col items-center justify-between rounded-md py-1 transition-transform hover:scale-105 duration-150 sm:min-w-16 ${
                subtab === tab.id ? "active-cadre-tab opacity-100" : "opacity-80 hover:opacity-100"
              }`}
            >
              <span className={`flex h-11 w-11 items-center justify-center overflow-hidden sm:h-12 sm:w-12 ${subtab === tab.id ? "active-tile" : ""}`}>
                <img src={tab.icon} alt={tab.fallback} className="h-full w-full object-contain" />
              </span>
              <span className={`font-mono text-[10px] leading-none font-bold tracking-tight whitespace-nowrap ${subtab === tab.id ? "text-red-600" : "text-[var(--muted-foreground)]"}`}>
                {t(tab.labelKey, tab.fallback)}
              </span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => void reload()}
            disabled={isLoading}
            title={t("view.operations_erp.sync_title", "Inhalte aktualisieren (Sync)")}
            aria-label="Sync"
            className="flex shrink-0 cursor-pointer flex-col items-center justify-center gap-0.5 border-0 bg-transparent px-1.5 py-1 hover:opacity-80"
          >
            <img src="/static/img/sync_icon.png" alt="Sync" className="h-7 w-7 object-contain" />
            <span className="text-[9px] font-bold tracking-wider uppercase" style={{ color: "#DE2A34" }}>
              Sync
            </span>
          </button>
        </div>
      </header>

      {error && <ErrorBanner error={error} t={t} />}
      {notice && <Banner tone="success" title={notice} onDismiss={() => setNotice(null)} />}

      <div className="flex min-h-0 w-full flex-1 flex-col gap-2 overflow-hidden p-2">
        {subtab === "offers" && (
          <div className="grid min-h-0 w-full flex-1 grid-cols-1 gap-2 overflow-hidden lg:grid-cols-12">
            <div className="flex h-full min-h-0 flex-col gap-2.5 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 shadow-xs lg:col-span-7">
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--foreground)]">
                  {t("view.operations_erp.list_title", "Aktuelle Angebote (ANG) & Aufträge (AB)")}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBankOpen(true)}
                    className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--secondary)] px-3 py-1.5 text-xs font-bold text-[var(--foreground)] transition hover:bg-[var(--card)]"
                  >
                    <Landmark className="h-4 w-4 text-sky-500" />
                    <span>{t("view.operations_erp.action_bank_import", "Bank-Import & OPOS")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.open(`/api/erp/export/datev.csv?company_id=${encodeURIComponent(COMPANY_ID)}`, "_blank", "noopener,noreferrer")}
                    className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--secondary)] px-3 py-1.5 text-xs font-bold text-[var(--foreground)] transition hover:bg-[var(--card)]"
                  >
                    <FileSpreadsheet className="h-4 w-4 text-emerald-500" />
                    <span>{t("view.operations_erp.action_export_datev", "DATEV EXTF")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={resetBuilder}
                    className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-500"
                  >
                    <Plus className="h-4 w-4" />
                    <span>{t("view.operations_erp.action_new_offer", "Neues Angebot")}</span>
                  </button>
                </div>
              </div>
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                {isLoading ? (
                  <LoadingBlock t={t} label={t("view.operations_erp.loading_docs", "Lade Vorgänge…")} />
                ) : documents.length === 0 ? (
                  <p className="py-8 text-center font-sans text-xs text-[var(--muted-foreground)]">
                    {t("view.operations_erp.no_docs", "Noch keine Angebote oder Aufträge vorhanden.")}
                  </p>
                ) : (
                  documents.map((d) => {
                    const docId = str(d.id);
                    const dtype = str(d.doc_type);
                    const isInvoice = dtype === "invoice";
                    const lineCount = Array.isArray(d.lines) ? d.lines.length : num(d.line_count) || 0;
                    return (
                      <div key={docId || str(d.doc_number)} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 p-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`rounded border px-2 py-0.5 font-mono text-[10px] font-bold ${DOC_BADGE[dtype] ?? "bg-zinc-500/10 text-zinc-500 border-zinc-500/20"}`}>
                              {str(d.doc_number) || "—"}
                            </span>
                            <span className="text-xs font-bold text-[var(--foreground)]">{entityName(d.entity_id)}</span>
                            <span className="rounded border border-[var(--border)] bg-[var(--card)] px-1.5 py-0.5 font-mono text-[10px] uppercase">{str(d.status)}</span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
                            {t("view.operations_erp.doc_meta", "Datum: {date} · {count} Position(en) · Netto: {net} €", {
                              date: fmtDate(d.created_at || d.date),
                              count: lineCount,
                              net: num(d.amount_net).toFixed(2),
                            })}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <div className="text-right">
                            <div className="font-mono text-xs font-black text-[var(--foreground)]">{num(d.amount_gross).toFixed(2)} EUR</div>
                            <div className="text-[10px] text-[var(--muted-foreground)]">{t("view.operations_erp.incl_vat", "inkl. USt.")}</div>
                          </div>
                          {!isInvoice && (
                            <button
                              type="button"
                              disabled={convertingId === docId}
                              onClick={() => void convertToInvoice(d)}
                              className="cursor-pointer rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-xs transition hover:bg-emerald-500 disabled:opacity-60"
                            >
                              {convertingId === docId ? t("view.operations_erp.converting", "Wird umgewandelt…") : t("view.operations_erp.convert_btn", "1-Klick → Rechnung")}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => window.open(`/api/erp/documents/${encodeURIComponent(docId)}/zugferd.pdf?company_id=${encodeURIComponent(COMPANY_ID)}`, "_blank", "noopener,noreferrer")}
                            className="cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-[11px] font-semibold"
                          >
                            {t("view.operations_erp.preview_btn", "Beleg-PDF / Druck")}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              try {
                                sessionStorage.setItem("archon:pending-template-doc", docId);
                                sessionStorage.setItem("archon:settings-intent-tab", "corporate");
                              } catch {
                                /* Intent ist optional — Modal öffnet trotzdem */
                              }
                              window.dispatchEvent(
                                new CustomEvent("archon:open-dialog", {
                                  detail: { name: "openSystemSettingsModal", args: ["corporate"] },
                                }),
                              );
                            }}
                            className="cursor-pointer rounded-lg border border-violet-500/30 bg-violet-600/15 px-2.5 py-1.5 text-[11px] font-bold text-violet-600 transition hover:bg-violet-600/25 dark:text-violet-400"
                          >
                            {t("view.operations_erp.editor_btn", "Beleg-Editor")}
                          </button>
                          <button
                            type="button"
                            onClick={() => window.open(`/api/erp/documents/${encodeURIComponent(docId)}/xrechnung.xml?company_id=${encodeURIComponent(COMPANY_ID)}`, "_blank", "noopener,noreferrer")}
                            className="cursor-pointer rounded-lg bg-sky-600/15 px-2.5 py-1.5 text-[11px] font-bold text-sky-600 transition hover:bg-sky-600/25 dark:text-sky-400"
                          >
                            {t("view.operations_erp.xrechnung_btn", "XRechnung XML")}
                          </button>
                          <button
                            type="button"
                            onClick={() => window.open(`/api/erp/documents/${encodeURIComponent(docId)}/zugferd.pdf?company_id=${encodeURIComponent(COMPANY_ID)}`, "_blank", "noopener,noreferrer")}
                            className="cursor-pointer rounded-lg bg-indigo-600/15 px-2.5 py-1.5 text-[11px] font-bold text-indigo-600 transition hover:bg-indigo-600/25 dark:text-indigo-400"
                          >
                            {t("view.operations_erp.zugferd_btn", "ZUGFeRD PDF")}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs lg:col-span-5">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-2.5">
                <div>
                  <h3 className="text-sm font-black text-[var(--foreground)]">{t("view.operations_erp.builder_title", "Vorgang / Angebot erstellen")}</h3>
                  <p className="text-[11px] text-[var(--muted-foreground)]">{t("view.operations_erp.builder_sub", "Kunde & Artikel aus dem Stamm wählen")}</p>
                </div>
                <Button size="sm" variant="primary" onClick={() => void submitDocument()} disabled={isSavingDoc}>
                  <Busy pending={isSavingDoc}>{t("view.operations_erp.action_save_doc", "Beleg speichern")}</Busy>
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <Field label={t("view.operations_erp.label_doc_type", "Belegtyp")} htmlFor="erp-doc-type">
                  <select id="erp-doc-type" className={selectCls} value={docType} disabled={isSavingDoc} onChange={(e) => setDocType(e.target.value)}>
                    <option value="offer">{t("view.operations_erp.opt_offer", "Angebot (ANG)")}</option>
                    <option value="order">{t("view.operations_erp.opt_order", "Auftragsbestätigung (AB)")}</option>
                    <option value="invoice">{t("view.operations_erp.opt_invoice", "Direkt-Rechnung (RE)")}</option>
                  </select>
                </Field>
                <Field label={t("view.operations_erp.label_recipient", "Empfänger / Adresse *")} htmlFor="erp-doc-entity-select">
                  <select id="erp-doc-entity-select" className={selectCls} value={entityId} disabled={isSavingDoc} onChange={(e) => setEntityId(e.target.value)}>
                    {entities.length === 0 && <option value="">{t("view.operations_erp.no_entities", "Keine Adressen vorhanden")}</option>}
                    {entities.map((e) => (
                      <option key={str(e.id)} value={str(e.id)}>
                        {str(e.display_name || e.name || e.id)} ({e.debtor_no ? t("view.operations_erp.debtor_badge", "Debitor {no}", { no: str(e.debtor_no) }) : t("view.operations_erp.lead_short", "Lead")})
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="col-span-2 border-t border-[var(--border)] pt-2">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="font-mono text-[10px] font-bold uppercase text-[var(--foreground)]">
                      {t("view.operations_erp.label_positions", "Belegpositionen (aus Artikelstamm)")}
                    </span>
                    <button
                      type="button"
                      className="cursor-pointer rounded bg-indigo-500/10 px-2 py-0.5 text-[11px] font-bold text-indigo-600 dark:text-indigo-400"
                      onClick={() => setLines((prev) => [...prev, { itemId: items.length ? str(items[0]?.id) : "", qty: "1" }])}
                    >
                      {t("view.operations_erp.action_add_position", "+ Position")}
                    </button>
                  </div>
                  <div className="space-y-2">
                    {lines.map((line, i) => (
                      <div key={i} className="grid grid-cols-12 items-center gap-1.5">
                        <select
                          aria-label={t("view.operations_erp.line_item_label", "Artikel")}
                          className="col-span-7 rounded-lg border border-[var(--border)] bg-[var(--secondary)] px-2 py-1 text-xs"
                          value={line.itemId}
                          disabled={isSavingDoc}
                          onChange={(e) => setLines((prev) => prev.map((l, j) => (j === i ? { ...l, itemId: e.target.value } : l)))}
                        >
                          {items.length === 0 && <option value="">{t("view.operations_erp.no_items", "Keine Artikel vorhanden")}</option>}
                          {items.map((it) => (
                            <option key={str(it.id)} value={str(it.id)}>
                              {str(it.item_no)} · {str(it.title)} ({num(it.sales_price_net)} €)
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          step="1"
                          min="0"
                          value={line.qty}
                          disabled={isSavingDoc}
                          placeholder={t("view.operations_erp.qty_placeholder", "Menge")}
                          aria-label={t("view.operations_erp.qty_placeholder", "Menge")}
                          className="col-span-3 rounded-lg border border-[var(--border)] bg-[var(--secondary)] px-2 py-1 font-mono text-xs"
                          onChange={(e) => setLines((prev) => prev.map((l, j) => (j === i ? { ...l, qty: e.target.value } : l)))}
                        />
                        <button
                          type="button"
                          className="col-span-2 cursor-pointer rounded-lg bg-rose-500/10 px-2 py-1 text-xs font-bold text-rose-600"
                          title={t("view.operations_erp.remove", "Entfernen")}
                          onClick={() => setLines((prev) => prev.filter((_, j) => j !== i))}
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
                <Field label={t("view.operations_erp.label_notes", "Beleg-Notiz / Konditionen")} htmlFor="erp-doc-notes" className="col-span-2">
                  <textarea
                    id="erp-doc-notes"
                    rows={2}
                    placeholder={t("view.operations_erp.ph_notes", "Angebot gültig für 30 Tage...")}
                    className={inputCls}
                    value={notes}
                    disabled={isSavingDoc}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </Field>
              </div>
              {builderStatus && <p className="text-[11px] text-[var(--muted-foreground)]">{builderStatus}</p>}
            </div>
          </div>
        )}

        {subtab === "pipeline" && (
          <div className="flex min-h-0 w-full flex-1 flex-col gap-3 overflow-y-auto p-1">
            <div className="grid shrink-0 grid-cols-1 gap-3 md:grid-cols-4">
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3.5 shadow-xs">
                <div className="font-mono text-[10px] uppercase text-[var(--muted-foreground)]">{t("view.operations_erp.pipe_lead_title", "Lead & Discovery (10–25%)")}</div>
                <div className="mt-1 text-lg font-black text-[var(--foreground)]">{t("view.operations_erp.pipe_lead_value", "Qualifizierung")}</div>
                <div className="mt-0.5 text-xs text-[var(--muted-foreground)]">{t("view.operations_erp.pipe_lead_sub", "LinkedIn-Leads & Erstgespräche")}</div>
              </div>
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3.5 shadow-xs">
                <div className="font-mono text-[10px] uppercase text-[var(--muted-foreground)]">{t("view.operations_erp.pipe_proposal_title", "Proposal / Angebot (50%)")}</div>
                <div className="mt-1 text-lg font-black text-indigo-600 dark:text-indigo-400">
                  {t("view.operations_erp.pipe_offers_count", "{count} aktive Angebote", { count: offersCount })}
                </div>
                <div className="mt-0.5 text-xs text-[var(--muted-foreground)]">{t("view.operations_erp.pipe_proposal_sub", "Automatisch aus ANG-Belegen")}</div>
              </div>
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3.5 shadow-xs">
                <div className="font-mono text-[10px] uppercase text-[var(--muted-foreground)]">{t("view.operations_erp.pipe_won_title", "Closed Won / Gebucht (100%)")}</div>
                <div className="mt-1 text-lg font-black text-emerald-600 dark:text-emerald-400">{wonVolume.toFixed(2)} EUR brutto</div>
                <div className="mt-0.5 text-xs text-[var(--muted-foreground)]">{t("view.operations_erp.pipe_won_sub", "Realisierter Rechnungsumsatz")}</div>
              </div>
              <div className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3.5 shadow-xs">
                <div className="font-mono text-[10px] uppercase text-[var(--muted-foreground)]">{t("view.operations_erp.pipe_quick_title", "Schnell-Aktion")}</div>
                <button
                  type="button"
                  onClick={() => setSubtab("offers")}
                  className="mt-2 cursor-pointer rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white"
                >
                  {t("view.operations_erp.action_calc_offer", "Angebot kalkulieren →")}
                </button>
              </div>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
              {isLoading ? (
                <LoadingBlock t={t} label={t("view.operations_erp.loading_leads", "Lade Pipeline…")} />
              ) : entities.length === 0 ? (
                <p className="py-8 text-center text-xs text-[var(--muted-foreground)]">
                  {t("view.operations_erp.no_leads", "Keine Adressen für die Pipeline vorhanden.")}
                </p>
              ) : (
                entities.map((ent) => {
                  const entDocs = documents.filter((d) => str(d.entity_id) === str(ent.id));
                  const totalGross = entDocs.reduce((acc, d) => acc + num(d.amount_gross), 0);
                  const stage = ent.is_customer
                    ? t("ui.erp_studio.stage_customer", "Bestandskunde / Won (100%)")
                    : ent.is_supplier
                      ? t("ui.erp_studio.stage_supplier", "Infrastruktur-Partner")
                      : t("ui.erp_studio.stage_lead", "LinkedIn Lead / Discovery (25%)");
                  return (
                    <div key={str(ent.id)} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 p-3 text-xs">
                      <div>
                        <div className="font-bold text-[var(--foreground)]">
                          {str(ent.display_name || ent.name || ent.id)}{" "}
                          <span className="font-mono text-[10px] text-amber-500">{renderStars(ent.rating)}</span>
                        </div>
                        <div className="text-[11px] text-[var(--muted-foreground)]">
                          {stage} · {str(ent.city) || "DE"} · {t("ui.erp_studio.docs_count_label", "{count} Beleg(e)", { count: entDocs.length })}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-[var(--foreground)]">{totalGross.toFixed(2)} EUR</span>
                        <button
                          type="button"
                          onClick={() => {
                            setEntityId(str(ent.id));
                            setSubtab("offers");
                          }}
                          className="cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1 text-[11px] font-semibold"
                        >
                          {t("ui.erp_studio.open_record_btn", "Akte öffnen")}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {subtab === "contracts" && (
          <div className="flex min-h-0 w-full flex-1 flex-col gap-3 overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-2.5">
              <div>
                <h3 className="text-sm font-black text-[var(--foreground)]">
                  {t("view.operations_erp.contracts_title", "Vertrags- & Fristenmanagement (SLA / Abo / NDA)")}
                </h3>
                <p className="text-xs text-[var(--muted-foreground)]">
                  {t("view.operations_erp.contracts_sub", "Kündigungsfristen-Überwachung und direkte Dokumentenerstellung mit Adressen aus dem Stamm")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  try {
                    sessionStorage.removeItem("archon:pending-template-doc");
                    sessionStorage.setItem("archon:pending-template-subtab", "templates");
                    sessionStorage.setItem("archon:settings-intent-tab", "corporate");
                  } catch {
                    /* Intent ist optional — Modal öffnet trotzdem */
                  }
                  window.dispatchEvent(
                    new CustomEvent("archon:open-dialog", {
                      detail: { name: "openSystemSettingsModal", args: ["corporate"] },
                    }),
                  );
                }}
                className="cursor-pointer rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-indigo-500"
              >
                {t("view.operations_erp.action_new_contract", "NDA / Vertrag im Studio erstellen")}
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="space-y-1 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[var(--foreground)]">
                    {t("view.operations_erp.contract_1_title", "Archon Enterprise Rahmenvertrag (SLA)")}
                  </span>
                  <span className="rounded bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-600">
                    {t("view.operations_erp.contract_status_active", "AKTIV")}
                  </span>
                </div>
                <div className="text-xs text-[var(--muted-foreground)]">
                  {t("view.operations_erp.contract_1_meta", "Partner: Nordstern Digital AG (Debitor 10001) · Laufzeit: 12 Monate · Kündigungsfrist: 30 Tage")}
                </div>
              </div>
              <div className="space-y-1 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[var(--foreground)]">
                    {t("view.operations_erp.contract_2_title", "Dedicated Server & GPU Cluster Hosting")}
                  </span>
                  <span className="rounded bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-600">
                    {t("view.operations_erp.contract_supplier", "LIEFERANT")}
                  </span>
                </div>
                <div className="text-xs text-[var(--muted-foreground)]">
                  {t("view.operations_erp.contract_2_meta", "Partner: Hetzner Cloud Infrastructure GmbH (Kreditor 70001) · Abrechnung: Monatlich")}
                </div>
              </div>
            </div>
            <p className="text-[11px] text-[var(--muted-foreground)] italic">
              {t("view.operations_erp.contracts_static_hint", "Hinweis: Vertragsinhalte sind derzeit statische Informationen ohne Backend-Anbindung (Backlog).")}
            </p>
          </div>
        )}
      </div>

      {bankOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade" role="dialog" aria-modal="true" aria-labelledby="erp-bank-import-modal-heading">
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Landmark className="h-4 w-4 text-sky-500" />
                <h3 id="erp-bank-import-modal-heading" className="text-sm font-bold text-[var(--foreground)]">
                  {t("view.operations_erp.bank_modal_title", "Bankkonten-Import & OPOS-Zahlungsabgleich")}
                </h3>
              </div>
              <button type="button" onClick={() => setBankOpen(false)} className="cursor-pointer rounded-lg p-1 text-[var(--muted-foreground)] hover:bg-[var(--secondary)]" aria-label="Close">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-[var(--muted-foreground)]">
                  {t("view.operations_erp.bank_modal_desc", "Importiert ISO 20022 CAMT.053 (.xml), SWIFT MT940 (.sta) oder Bank-CSV und gleicht automatisch mit offenen Ausgangsrechnungen ab.")}
                </p>
                <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)] px-3 py-1.5 text-xs font-bold hover:bg-[var(--card)]">
                  <Upload className="h-4 w-4 text-sky-500" />
                  <span>{t("view.operations_erp.bank_select_file", "Datei laden (.xml / .sta / .csv)")}</span>
                  <input
                    type="file"
                    accept=".xml,.sta,.txt,.csv"
                    className="hidden"
                    onChange={(e) => void onBankFile(e.target.files?.[0])}
                  />
                </label>
              </div>
              <textarea
                rows={5}
                placeholder={t("view.operations_erp.bank_ph_content", "CAMT.053 XML, MT940 (:61:/:86:) oder CSV-Umsätze hier einfügen...")}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] p-2.5 font-mono text-[11px] text-[var(--foreground)]"
                value={bankRaw}
                onChange={(e) => setBankRaw(e.target.value)}
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex cursor-pointer items-center gap-2">
                  <input type="checkbox" checked={bankAutoPaid} onChange={(e) => setBankAutoPaid(e.target.checked)} />
                  <span>{t("view.operations_erp.bank_auto_paid", "Sichere Treffer (Konfidenz ≥ 90 %) automatisch als bezahlt verbuchen")}</span>
                </label>
                <Button size="sm" variant="primary" onClick={() => void submitBankImport()} disabled={bankBusy}>
                  <Busy pending={bankBusy}>{t("view.operations_erp.bank_run_import", "Umsätze importieren & abgleichen")}</Busy>
                </Button>
              </div>
              {bankSummary && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5 font-mono text-[11px]">{bankSummary}</div>
              )}
              <div className="border-t border-[var(--border)] pt-3">
                <div className="mb-2 font-mono text-[11px] font-bold uppercase text-[var(--muted-foreground)]">
                  {t("view.operations_erp.bank_tx_heading", "Importierte Bankumsätze & OPOS-Zuordnung")}
                </div>
                <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                  {txs.length === 0 ? (
                    <p className="py-3 text-center text-[11px] text-[var(--muted-foreground)]">
                      {t("view.operations_erp.bank_no_tx", "Noch keine Bankumsätze importiert.")}
                    </p>
                  ) : (
                    txs.map((tx, i) => (
                      <div key={str(tx.id) || i} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 p-2.5">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold">{str(tx.booking_date)}</span>
                            <span className="truncate font-bold">{str(tx.counterparty_name) || "-"}</span>
                            <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${txBadge(tx.match_status)}`}>
                              {str(tx.match_status)}
                              {str(tx.matched_doc_number) ? ` · ${str(tx.matched_doc_number)}` : ""}
                            </span>
                          </div>
                          <div className="truncate text-[10.5px] text-[var(--muted-foreground)]">{str(tx.remittance_info)}</div>
                        </div>
                        <div className="shrink-0 font-mono font-black">
                          {num(tx.amount).toFixed(2)} {str(tx.currency) || "EUR"}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default OperationsErpView;
