/* Finanz- & Rechnungswesen nativ (P4, 14.12.2026) — ersetzt FinanceView
 * (Capture) + 4 Substates. Verträge: static/js/finance_controller.js +
 * static/js/treasury_studio.js (TreasuryStudio.tsx) + Backend-Router
 * /api/operations/receipts|dunning|esign, /api/v2/treasury.
 *
 *   Belege:    GET /api/operations/receipts?limit=100 → {receipts[]}
 *              PATCH /api/operations/receipts/{id} ← {status} | Edit-Felder
 *              POST /api/operations/receipts/upload (FormData file+sender)
 *              GET  /api/operations/receipts/{id}/image (Vorschau)
 *   Verträge:  GET /api/operations/esign/contracts?limit=50 → {contracts[]}
 *              (Signatur-Link nur für http(s)-URLs gerendert)
 *   Mahnwesen: GET|POST /api/operations/dunning/invoices
 *              POST /api/operations/dunning/draft {invoice_id, level} → {draft}
 *              POST /api/operations/dunning/approve {dunning_id} (Confirm)
 *              POST /api/operations/dunning/mark-paid {invoice_id} (Confirm)
 *
 * Monatliche Kategorie-/Status-Filter und Suche laufen clientseitig wie
 * im Classic. Speicher-/Freigabe-Aktionen melden Fehler ehrlich statt
 * per alert (lokale Fehleranzeige).
 */

import { menuTitle } from "@/nav/navigation";
import { LineIcon } from "@/components/ui/LineIcon";
import { useCallback, useEffect, useMemo, useState } from "react";
import { openContextHelp } from "@/shell/ContextHelpDialog";
import { PageHeader, PageShell, Tabs, type TabItem } from "@/components/ui";
import { confirmAction } from "@/components/ui/confirm";
import { Send, Upload } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Banner, Busy, ErrorBanner } from "../settings/SettingsKit";
import { toSettingsError, type SettingsError } from "../settings/shared";
import { TreasuryStudio } from "./TreasuryStudio";

type Rec = Record<string, unknown>;

const asRec = (v: unknown): Rec => (v !== null && typeof v === "object" ? (v as Rec) : {});
const sStr = (r: Rec, k: string): string => (typeof r[k] === "string" ? (r[k] as string) : r[k] == null ? "" : String(r[k]));
const sNum = (r: Rec, k: string): number => {
  const n = typeof r[k] === "number" ? (r[k] as number) : parseFloat(sStr(r, k));
  return Number.isFinite(n) ? n : 0;
};

type SubTab = "receipts" | "analytics" | "contracts" | "dunning" | "treasury";

const TILES: Array<{ id: SubTab; icon: string; label: string }> = [
  { id: "receipts", icon: "/static/img/cadre_icons/finance_receipts.png", label: "Belege" },
  { id: "analytics", icon: "/static/img/cadre_icons/finance_analytics.png", label: "Analytics" },
  { id: "contracts", icon: "/static/img/cadre_icons/finance_contracts.png", label: "Verträge" },
  { id: "dunning", icon: "/static/img/cadre_icons/finance_dunning.png", label: "Mahnwesen" },
  { id: "treasury", icon: "/static/img/cadre_icons/approvals.png?v=2026112047", label: "Treasury" },
];

const CATEGORIES = ["Bewirtung", "Tanken", "Reisekosten", "Software", "IT-Hardware", "Buero", "Sonstiges"];

const inputCls =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-sky-500";
const labelCls = "mt-0.5 block font-mono font-sans! text-xs font-bold text-[var(--text-muted)] uppercase";

function receiptStatusBadge(status: string): { text: string; cls: string } {
  if (status === "approved")
    return { text: "Freigegeben", cls: "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-success)]" };
  if (status === "rejected") return { text: "Abgelehnt", cls: "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-danger)]" };
  return { text: "Offen", cls: "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-warning)]" };
}

function dunningBadge(inv: Rec): { text: string; cls: string } {
  const status = sStr(inv, "status");
  if (status === "paid") return { text: "Bezahlt", cls: "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-success)]" };
  if (status === "dunning_1") return { text: "Erinnerung (1)", cls: "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-warning)]" };
  if (status === "dunning_2") return { text: "Mahnung (2)", cls: "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-warning)]" };
  if (status === "dunning_3") return { text: "Letzte Mahnung (3)", cls: "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-danger)]" };
  if (inv.is_overdue === true) return { text: `${sNum(inv, "overdue_days")}d Überfällig`, cls: "bg-[var(--ds-bg-subtle)] font-bold text-[var(--ds-warning)]" };
  return { text: "Offen", cls: "bg-slate-500/10 text-[var(--text-muted)]" };
}

export function FinanceView() {
  const { t } = useI18n();
  const [subtab, setSubtab] = useState<SubTab>("receipts");
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Belege
  const [receipts, setReceipts] = useState<Rec[]>([]);
  const [receiptsLoading, setReceiptsLoading] = useState(true);
  const [receiptsError, setReceiptsError] = useState<SettingsError | null>(null);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [selectedId, setSelectedId] = useState("");
  const [editMerchant, setEditMerchant] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editTax, setEditTax] = useState("");
  const [editCategory, setEditCategory] = useState("Sonstiges");
  const [editPayment, setEditPayment] = useState("");
  const [editDate, setEditDate] = useState("");
  const [receiptBusy, setReceiptBusy] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);

  // Verträge
  const [contracts, setContracts] = useState<Rec[]>([]);
  const [contractsLoading, setContractsLoading] = useState(false);
  const [contractsError, setContractsError] = useState<SettingsError | null>(null);

  // Mahnwesen
  const [invoices, setInvoices] = useState<Rec[]>([]);
  const [dunningLoading, setDunningLoading] = useState(false);
  const [dunningError, setDunningError] = useState<SettingsError | null>(null);
  const [dunningSearch, setDunningSearch] = useState("");
  const [dunningFilter, setDunningFilter] = useState("ALL");
  const [selectedInvoiceId, setSelectedInvoiceId] = useState("");
  const [draft, setDraft] = useState<Rec | null>(null);
  const [draftText, setDraftText] = useState("");
  const [draftBusy, setDraftBusy] = useState(false);
  const [dunningBusy, setDunningBusy] = useState(false);
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [invCustomer, setInvCustomer] = useState("");
  const [invEmail, setInvEmail] = useState("");
  const [invAmount, setInvAmount] = useState("");
  const [invDays, setInvDays] = useState("14");
  const [invBusy, setInvBusy] = useState(false);

  const loadReceipts = useCallback(async (): Promise<Rec[]> => {
    setReceiptsLoading(true);
    setReceiptsError(null);
    try {
      const data = await apiFetch<Rec>("/api/operations/receipts?limit=100");
      const list = Array.isArray(data.receipts) ? (data.receipts as Rec[]) : [];
      setReceipts(list);
      return list;
    } catch (err) {
      setReceiptsError(toSettingsError(err, t("view.finance.receipts_load_failed", "Belege konnten nicht geladen werden.")));
      return [];
    } finally {
      setReceiptsLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadReceipts();
  }, [loadReceipts]);

  const loadContracts = useCallback(async () => {
    setContractsLoading(true);
    setContractsError(null);
    try {
      const data = await apiFetch<Rec>("/api/operations/esign/contracts?limit=50");
      setContracts(Array.isArray(data.contracts) ? (data.contracts as Rec[]) : []);
    } catch (err) {
      setContractsError(toSettingsError(err, t("view.finance.contracts_load_failed", "Verträge konnten nicht geladen werden.")));
    } finally {
      setContractsLoading(false);
    }
  }, [t]);

  const loadDunning = useCallback(async () => {
    setDunningLoading(true);
    setDunningError(null);
    try {
      const data = await apiFetch<Rec>("/api/operations/dunning/invoices");
      setInvoices(Array.isArray(data.invoices) ? (data.invoices as Rec[]) : []);
    } catch (err) {
      setDunningError(toSettingsError(err, t("view.finance.dunning_load_failed", "Ausgangsrechnungen konnten nicht geladen werden.")));
    } finally {
      setDunningLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (subtab === "contracts") void loadContracts();
    if (subtab === "dunning") void loadDunning();
  }, [subtab, loadContracts, loadDunning]);

  const totalGross = useMemo(() => receipts.reduce((acc, r) => acc + sNum(r, "amount_gross"), 0), [receipts]);
  const approvedGross = useMemo(
    () => receipts.filter((r) => sStr(r, "status") === "approved").reduce((acc, r) => acc + sNum(r, "amount_gross"), 0),
    [receipts],
  );
  const pendingCount = useMemo(() => receipts.filter((r) => sStr(r, "status") === "pending_review").length, [receipts]);

  const filteredReceipts = useMemo(() => {
    const q = search.toLowerCase().trim();
    return receipts.filter((r) => {
      const matchesSearch =
        !q ||
        sStr(r, "merchant").toLowerCase().includes(q) ||
        sStr(r, "category").toLowerCase().includes(q) ||
        sStr(r, "receipt_id").toLowerCase().includes(q);
      const matchesCat = catFilter === "ALL" || sStr(r, "category") === catFilter;
      const matchesStatus = statusFilter === "ALL" || sStr(r, "status") === statusFilter;
      return matchesSearch && matchesCat && matchesStatus;
    });
  }, [receipts, search, catFilter, statusFilter]);

  const selectedReceipt = useMemo(
    () => receipts.find((r) => sStr(r, "receipt_id") === selectedId) ?? null,
    [receipts, selectedId],
  );

  const populateEdit = (r: Rec) => {
    setEditMerchant(sStr(r, "merchant"));
    setEditAmount(String(sNum(r, "amount_gross") || 0));
    setEditTax(String(sNum(r, "tax_amount") || 0));
    setEditCategory(sStr(r, "category") || "Sonstiges");
    setEditPayment(sStr(r, "payment_method") || "Unbekannt");
    setEditDate(sStr(r, "receipt_date"));
  };

  const selectReceipt = (r: Rec) => {
    setSelectedId(sStr(r, "receipt_id"));
    populateEdit(r);
  };

  const patchReceipt = async (updates: Rec) => {
    if (!selectedReceipt) return;
    setReceiptBusy(true);
    setActionError(null);
    const rid = sStr(selectedReceipt, "receipt_id");
    try {
      const res = await fetch(`/api/operations/receipts/${encodeURIComponent(rid)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const list = await loadReceipts();
      const fresh = list.find((x) => sStr(x, "receipt_id") === rid);
      if (fresh) {
        setSelectedId(rid);
        populateEdit(fresh);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setReceiptBusy(false);
    }
  };

  const saveReceiptEdits = () =>
    patchReceipt({
      merchant: editMerchant,
      amount_gross: parseFloat(editAmount) || 0,
      tax_amount: parseFloat(editTax) || 0,
      category: editCategory,
      payment_method: editPayment,
    });

  const onUploadFile = async (file: File | undefined) => {
    if (!file) return;
    setUploadBusy(true);
    setActionError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("sender", "Operator");
      const res = await fetch("/api/operations/receipts/upload", { method: "POST", body: formData });
      if (!res.ok) throw new Error(t("view.finance.upload_failed", "Upload fehlgeschlagen"));
      const data = (await res.json().catch(() => ({}))) as Rec;
      const list = await loadReceipts();
      const newId = sStr(asRec(data.receipt), "receipt_id");
      const fresh = list.find((x) => sStr(x, "receipt_id") === newId);
      if (fresh) selectReceipt(fresh);
      setNotice(t("view.finance.upload_done", "Beleg hochgeladen und erfasst."));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setUploadBusy(false);
    }
  };

  const filteredInvoices = useMemo(() => {
    const q = dunningSearch.toLowerCase().trim();
    return invoices.filter((inv) => {
      const matchesSearch =
        !q || sStr(inv, "invoice_id").toLowerCase().includes(q) || sStr(inv, "customer_name").toLowerCase().includes(q);
      if (dunningFilter === "ALL") return matchesSearch;
      if (dunningFilter === "overdue") return matchesSearch && inv.is_overdue === true;
      return matchesSearch && sStr(inv, "status") === dunningFilter;
    });
  }, [invoices, dunningSearch, dunningFilter]);

  const selectedInvoice = useMemo(
    () => invoices.find((i) => sStr(i, "invoice_id") === selectedInvoiceId) ?? null,
    [invoices, selectedInvoiceId],
  );

  const generateDraft = async (level: number, invoiceId?: string) => {
    const targetId = invoiceId ?? selectedInvoiceId;
    if (!targetId) return;
    setDraftBusy(true);
    setDraftText(t("view.finance.draft_generating", "Generiere Entwurf..."));
    try {
      const r = await fetch("/api/operations/dunning/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoice_id: targetId, level }),
      });
      const data = (await r.json().catch(() => ({}))) as Rec;
      if (!r.ok) throw new Error(typeof data.detail === "string" ? data.detail : t("view.finance.draft_failed", "Konnte Mahnentwurf nicht generieren."));
      const d = asRec(data.draft);
      setDraft(d);
      setDraftText(sStr(d, "body_text"));
    } catch (err) {
      setDraftText(`${t("view.finance.draft_error", "Fehler beim Generieren")}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setDraftBusy(false);
    }
  };

  const selectInvoice = (inv: Rec) => {
    setSelectedInvoiceId(sStr(inv, "invoice_id"));
    setDraft(null);
    setDraftText("");
    void generateDraft(sNum(inv, "recommended_level") || 1, sStr(inv, "invoice_id"));
  };

  const approveDraft = async () => {
    if (!draft || !sStr(draft, "dunning_id")) {
      setActionError(t("view.finance.dunning_stage_required", "Bitte wählen Sie zuerst eine Mahnstufe aus."));
      return;
    }
    const total = sNum(draft, "total_claim");
    const ok = await confirmAction({
      title: t("view.finance.dunning_approve_title", "Mahnung freigeben?"),
      description: t("view.finance.dunning_approve_confirm", "Mahnung '{id}' über {total} EUR verbindlich freigeben und versenden?", {
        id: sStr(draft, "dunning_id"),
        total: total.toFixed(2),
      }),
      confirmLabel: t("view.finance.dunning_approve_action", "Freigeben und versenden"),
    });
    if (!ok) return;
    setDunningBusy(true);
    setActionError(null);
    try {
      const r = await fetch("/api/operations/dunning/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dunning_id: sStr(draft, "dunning_id"),
          body_text: draftText.trim() || undefined,
        }),
      });
      if (!r.ok) throw new Error(t("view.finance.dunning_approve_failed", "Freigabe fehlgeschlagen"));
      setNotice(t("view.finance.dunning_approved", "Mahnung erfolgreich freigegeben und versandt!"));
      await loadDunning();
      if (selectedInvoiceId) {
        const inv = invoices.find((i) => sStr(i, "invoice_id") === selectedInvoiceId);
        if (inv) selectInvoice(inv);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setDunningBusy(false);
    }
  };

  const markPaid = async () => {
    if (!selectedInvoice) return;
    const ok = await confirmAction({
      title: t("view.finance.mark_paid_title", "Rechnung als bezahlt markieren?"),
      description: t("view.finance.mark_paid_confirm", "Rechnung {id} als vollständig bezahlt markieren?", { id: sStr(selectedInvoice, "invoice_id") }),
      confirmLabel: t("view.finance.mark_paid_action", "Als bezahlt markieren"),
    });
    if (!ok) return;
    setDunningBusy(true);
    setActionError(null);
    try {
      const r = await fetch("/api/operations/dunning/mark-paid", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoice_id: sStr(selectedInvoice, "invoice_id") }),
      });
      if (!r.ok) throw new Error(t("view.finance.mark_paid_failed", "Konnte Status nicht aktualisieren"));
      setNotice(t("view.finance.mark_paid_done", "Rechnung als bezahlt markiert."));
      await loadDunning();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setDunningBusy(false);
    }
  };

  const submitNewInvoice = async () => {
    const amount = parseFloat(invAmount) || 0;
    if (!invCustomer.trim() || amount <= 0) {
      setActionError(t("view.finance.invoice_invalid", "Bitte Kundenname und einen positiven Betrag eingeben."));
      return;
    }
    setInvBusy(true);
    setActionError(null);
    try {
      const r = await fetch("/api/operations/dunning/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer_name: invCustomer.trim(),
          customer_email: invEmail.trim(),
          amount_net: amount,
          due_days: parseInt(invDays, 10) || 14,
        }),
      });
      if (!r.ok) throw new Error(t("view.finance.invoice_create_failed", "Rechnung konnte nicht erstellt werden"));
      setInvoiceModalOpen(false);
      setInvCustomer("");
      setInvEmail("");
      setInvAmount("");
      setInvDays("14");
      setNotice(t("view.finance.invoice_created", "Rechnung angelegt."));
      void loadDunning();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setInvBusy(false);
    }
  };

  const syncCurrent = () => {
    if (subtab === "receipts") void loadReceipts();
    else if (subtab === "contracts") void loadContracts();
    else if (subtab === "dunning") void loadDunning();
  };

  const detailBadge = selectedReceipt ? receiptStatusBadge(sStr(selectedReceipt, "status")) : null;
  const detailBadgeText = !selectedReceipt
    ? t("view.finance.detail_badge_none", "Ausstehend")
    : sStr(selectedReceipt, "status") === "approved"
      ? t("view.finance.status_approved", "Freigegeben")
      : sStr(selectedReceipt, "status") === "rejected"
        ? t("view.finance.status_rejected", "Abgelehnt")
        : t("view.finance.status_pending", "Prüfung offen");

  // DS-2b: Subtabs als zentrale Tiles-Tabs im PageHeader.
  const tileItems = useMemo<TabItem<SubTab>[]>(
    () =>
      TILES.map((tile) => ({
        id: tile.id,
        label: tile.label,
        title: tile.label,
        icon: <LineIcon src={tile.icon} alt="" className="h-10 w-10 object-contain" />,
      })),
    [],
  );

  return (
    <PageShell
      id="view-finance"
      noScroll
      padded={false}
      className="bg-[var(--ds-bg-page)] text-[var(--ds-text-primary)]"
      header={
        <PageHeader
          title={menuTitle("/rechnungswesen")}
          subtitle={t("view.finance.subtitle", "Vision-OCR-Belegextraktion, Telegram-Postfach, Kostenkategorien & Buchhaltungs-Freigabe")}
          onHelp={() => openContextHelp("finance")}
          helpTitle={t("view.finance.title_help", "Hilfe zu Finanzen & Belegen")}
          badge={
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="shrink-0 rounded-full border border-[var(--border)] bg-[var(--secondary)] px-2 py-0.5 font-mono font-sans! text-xs font-bold">
                {t("view.finance.receipts_count_badge", "{count} Belege", { count: receipts.length })}
              </span>
              <span className="shrink-0 rounded-full border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2 py-0.5 font-mono font-sans! text-xs font-bold text-[var(--ds-success)] dark:text-[var(--ds-success)]">
                {totalGross.toFixed(2)} EUR
              </span>
            </span>
          }
          actions={
            <button
              type="button"
              onClick={syncCurrent}
              title={t("view.finance.sync_title", "Inhalte aktualisieren (Sync)")}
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
              id="finance-subtab"
              items={tileItems}
              value={subtab}
              onChange={setSubtab}
              aria-label={t("view.finance.title", "Rechnungswesen & Belege")}
              className="pb-2.5"
            />
          }
        />
      }
    >

      {notice && <Banner tone="success" title={notice} onDismiss={() => setNotice(null)} />}
      {actionError && <Banner tone="danger" title={actionError} onDismiss={() => setActionError(null)} />}

      <div className="flex min-h-0 w-full flex-1 flex-col gap-2 overflow-hidden p-2">
        {subtab === "receipts" && (
          <div id="finance-view-receipts" className="flex min-h-0 w-full flex-1 flex-col gap-2 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-2.5 text-xs shadow-xs">
              <div className="flex min-w-[260px] flex-1 items-center gap-2">
                <div className="relative flex-1">
                  <span className="absolute top-1/2 left-2.5 -translate-y-1/2 text-[var(--text-muted)]">🔍</span>
                  <input
                    type="text"
                    id="finance-search-input"
                    value={search}
                    placeholder={t("view.finance.ph_search", "Händler, Kategorie oder ID suchen...")}
                    aria-label={t("view.finance.ph_search", "Händler, Kategorie oder ID suchen...")}
                    className={`${inputCls} pl-8`}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <select id="finance-category-filter" aria-label={t("view.finance.category_filter_label", "Kategorie filtern")} className={`${inputCls} w-auto cursor-pointer`} value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
                  <option value="ALL">{t("view.finance.opt_all_categories", "Alle Kategorien")}</option>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c === "Buero" ? t("view.finance.opt_cat_office", "Büromaterial") : c}
                    </option>
                  ))}
                </select>
                <select id="finance-status-filter" aria-label={t("view.finance.status_filter_label", "Status filtern")} className={`${inputCls} w-auto cursor-pointer`} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                  <option value="ALL">{t("view.finance.opt_all_status", "Alle Status")}</option>
                  <option value="pending_review">{t("view.finance.opt_status_pending", "Prüfung offen")}</option>
                  <option value="approved">{t("view.finance.opt_status_approved", "Freigegeben")}</option>
                  <option value="rejected">{t("view.finance.opt_status_rejected", "Abgelehnt")}</option>
                </select>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <label className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-500">
                  <Upload className="h-3.5 w-3.5" />
                  <span>{uploadBusy ? t("view.finance.uploading", "Lädt hoch…") : t("view.finance.upload", "Beleg hochladen")}</span>
                  <input
                    type="file"
                    id="finance-file-upload-input"
                    accept="image/*,.pdf"
                    className="hidden"
                    disabled={uploadBusy}
                    onChange={(e) => {
                      void onUploadFile(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void loadReceipts()}
                  title={t("view.finance.reload", "Neu laden")}
                  aria-label={t("view.finance.reload", "Neu laden")}
                  className="cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--background)] p-1.5 transition hover:bg-[var(--secondary)]"
                >
                  🔄
                </button>
              </div>
            </div>

            <div className="flex min-h-0 w-full flex-1 flex-col gap-2 overflow-hidden md:flex-row">
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-xs">
                <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--secondary)]/40 px-3 py-2 text-xs font-bold text-[var(--text-muted)]">
                  <span>
                    {t("view.finance.receipts_count", "Erfasste Belege")} (<span id="finance-filtered-count">{filteredReceipts.length}</span>)
                  </span>
                  <span className="font-mono font-sans! text-xs text-[var(--text-muted)]">{t("view.finance.receipts_hint", "Klick auf Zeile öffnet Beleg-Inspektor")}</span>
                </div>
                {receiptsError && (
                  <div className="p-3">
                    <ErrorBanner error={receiptsError} t={t} />
                  </div>
                )}
                <div className="min-h-0 flex-1 overflow-y-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="sticky top-0 z-10 border-b border-[var(--border)] bg-[var(--card)] font-mono font-sans! text-xs tracking-wider text-[var(--text-muted)] uppercase">
                      <tr>
                        <th className="px-3 py-2">{t("view.finance.th_date", "Datum")}</th>
                        <th className="px-3 py-2">{t("view.finance.th_merchant", "Händler")}</th>
                        <th className="px-3 py-2">{t("view.finance.th_category", "Kategorie")}</th>
                        <th className="px-3 py-2 text-right">{t("view.finance.th_gross", "Brutto")}</th>
                        <th className="px-3 py-2">{t("view.finance.th_status", "Status")}</th>
                        <th className="px-3 py-2 text-center">{t("view.finance.th_source", "Quelle")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {receiptsLoading ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-xs text-[var(--text-muted)]">
                            {t("view.finance.loading_receipts", "Lade Belege...")}
                          </td>
                        </tr>
                      ) : filteredReceipts.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-xs text-[var(--text-muted)]">
                            {t("view.finance.receipts_empty", "Keine passenden Belege gefunden.")}
                          </td>
                        </tr>
                      ) : (
                        filteredReceipts.map((r) => {
                          const rid = sStr(r, "receipt_id");
                          const badge = receiptStatusBadge(sStr(r, "status"));
                          const badgeText =
                            sStr(r, "status") === "approved"
                              ? t("view.finance.status_approved", "Freigegeben")
                              : sStr(r, "status") === "rejected"
                                ? t("view.finance.status_rejected", "Abgelehnt")
                                : t("view.finance.status_open", "Offen");
                          const isSelected = selectedId === rid;
                          return (
                            <tr
                              key={rid}
                              onClick={() => selectReceipt(r)}
                              className={`cursor-pointer transition ${isSelected ? "bg-[var(--ds-bg-subtle)] font-medium" : "hover:bg-[var(--secondary)]/40"}`}
                            >
                              <td className="px-3 py-2.5 font-mono font-sans! text-xs whitespace-nowrap text-[var(--text-muted)]">{sStr(r, "receipt_date") || "-"}</td>
                              <td className="max-w-[160px] truncate px-3 py-2.5 font-semibold">{sStr(r, "merchant") || t("view.finance.unknown_merchant", "Unbekannter Händler")}</td>
                              <td className="px-3 py-2.5">
                                <span className="rounded bg-[var(--secondary)] px-2 py-0.5 text-xs font-medium">{sStr(r, "category") || "Sonstiges"}</span>
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono font-sans! font-bold whitespace-nowrap">
                                {sNum(r, "amount_gross").toFixed(2)} {sStr(r, "currency") || "EUR"}
                              </td>
                              <td className="px-3 py-2.5 whitespace-nowrap">
                                <span className={`rounded-full border px-2 py-0.5 font-mono font-sans! text-xs font-bold ${badge.cls}`}>{badgeText}</span>
                              </td>
                              <td className="px-3 py-2.5 text-center text-[var(--text-muted)]" title={`${t("view.finance.source_label", "Quelle:")} ${sStr(r, "source")}`}>
                                {sStr(r, "source") === "telegram" ? <Send className="mx-auto h-3.5 w-3.5" /> : <Upload className="mx-auto h-3.5 w-3.5" />}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div id="finance-detail-panel" className="flex w-full shrink-0 flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-xs md:w-[420px] lg:w-[460px]">
                <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--secondary)]/40 px-3 py-2">
                  <span className="text-xs font-bold">{t("view.finance.inspector", "Beleg-Inspektor")}</span>
                  <span className={`rounded-full border px-2 py-0.5 font-mono font-sans! text-xs font-bold ${detailBadge?.cls ?? "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-warning)]"}`}>
                    {detailBadgeText}
                  </span>
                </div>
                {!selectedReceipt ? (
                  <div id="finance-detail-empty" className="flex flex-1 flex-col items-center justify-center p-6 text-center text-xs text-[var(--text-muted)]">
                    <p className="text-[28px] opacity-40">🧾</p>
                    <p className="font-semibold text-[var(--foreground)]">{t("view.finance.no_receipt", "Kein Beleg ausgewählt")}</p>
                    <p className="mt-1 text-xs">{t("view.finance.no_receipt_hint", "Wählen Sie links eine Zeile aus, um die Belegvorschau und OCR-Daten zu prüfen.")}</p>
                  </div>
                ) : (
                  <div id="finance-detail-content" className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
                    <div className="group relative flex h-44 w-full items-center justify-center overflow-hidden rounded-xl border border-[var(--border)] bg-black/10 dark:bg-black/30">
                      <img
                        id="finance-detail-img"
                        src={`/api/operations/receipts/${encodeURIComponent(sStr(selectedReceipt, "receipt_id"))}/image`}
                        alt={t("view.finance.receipt_preview_alt", "Belegvorschau")}
                        className="h-full w-full object-contain"
                      />
                      <a
                        id="finance-detail-img-link"
                        href={`/api/operations/receipts/${encodeURIComponent(sStr(selectedReceipt, "receipt_id"))}/image`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="absolute right-2 bottom-2 flex items-center gap-1 rounded bg-black/70 px-2 py-1 font-mono font-sans! text-xs text-white opacity-0 transition group-hover:opacity-100"
                      >
                        <span>{t("view.finance.fullscreen", "Vollbild")}</span>
                      </a>
                    </div>
                    <div className="space-y-2 text-xs">
                      <div>
                        <label className={labelCls} htmlFor="finance-edit-merchant">{t("view.finance.field_merchant", "Händler / Aussteller")}</label>
                        <input id="finance-edit-merchant" type="text" className={inputCls} value={editMerchant} disabled={receiptBusy} onChange={(e) => setEditMerchant(e.target.value)} />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className={labelCls} htmlFor="finance-edit-amount">{t("view.finance.field_gross", "Brutto (EUR)")}</label>
                          <input id="finance-edit-amount" type="number" step="0.01" className={`${inputCls} font-mono font-sans! font-bold`} value={editAmount} disabled={receiptBusy} onChange={(e) => setEditAmount(e.target.value)} />
                        </div>
                        <div>
                          <label className={labelCls} htmlFor="finance-edit-tax">{t("view.finance.field_vat", "MwSt (EUR)")}</label>
                          <input id="finance-edit-tax" type="number" step="0.01" className={`${inputCls} font-mono font-sans!`} value={editTax} disabled={receiptBusy} onChange={(e) => setEditTax(e.target.value)} />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className={labelCls} htmlFor="finance-edit-category">{t("view.finance.field_category", "Kategorie")}</label>
                          <select id="finance-edit-category" className={`${inputCls} cursor-pointer`} value={editCategory} disabled={receiptBusy} onChange={(e) => setEditCategory(e.target.value)}>
                            {CATEGORIES.map((c) => (
                              <option key={c} value={c}>
                                {c === "Buero" ? t("view.finance.opt_cat_office", "Büromaterial") : c === "Tanken" ? "Tanken / KFZ" : c === "Software" ? "Software & Cloud" : c === "IT-Hardware" ? "IT & Hardware" : c}
                              </option>
                            ))}
                            {editCategory && !CATEGORIES.includes(editCategory) && <option value={editCategory}>{editCategory}</option>}
                          </select>
                        </div>
                        <div>
                          <label className={labelCls} htmlFor="finance-edit-payment">{t("view.finance.field_payment", "Zahlungsart")}</label>
                          <input id="finance-edit-payment" type="text" className={inputCls} value={editPayment} disabled={receiptBusy} onChange={(e) => setEditPayment(e.target.value)} />
                        </div>
                      </div>
                      <div>
                        <label className={labelCls} htmlFor="finance-edit-date">{t("view.finance.field_date", "Belegdatum")}</label>
                        <input id="finance-edit-date" type="text" className={`${inputCls} font-mono font-sans!`} value={editDate} disabled={receiptBusy} onChange={(e) => setEditDate(e.target.value)} />
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] pt-2">
                      <button
                        type="button"
                        onClick={() => void patchReceipt({ status: "approved" })}
                        disabled={receiptBusy}
                        className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-500 disabled:opacity-60"
                      >
                        <Busy pending={receiptBusy}>✓ {t("view.finance.approve", "Freigeben")}</Busy>
                      </button>
                      <button
                        type="button"
                        onClick={() => void saveReceiptEdits()}
                        disabled={receiptBusy}
                        className="cursor-pointer rounded-xl bg-[var(--secondary)] px-3 py-2 text-xs font-medium transition hover:bg-[var(--border)] disabled:opacity-60"
                      >
                        {t("view.finance.save", "Speichern")}
                      </button>
                      <button
                        type="button"
                        onClick={() => void patchReceipt({ status: "rejected" })}
                        disabled={receiptBusy}
                        className="cursor-pointer rounded-xl bg-[var(--ds-bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--ds-danger)] transition hover:bg-[var(--ds-bg-subtle)] disabled:opacity-60"
                      >
                        {t("view.finance.reject", "Ablehnen")}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {subtab === "analytics" && (
          <div id="finance-view-analytics" className="flex min-h-0 w-full flex-1 flex-col gap-3 overflow-y-auto p-1">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs">
                <span className="font-mono font-sans! text-xs font-bold text-[var(--text-muted)] uppercase">{t("view.finance.kpi_total", "Gesamtausgaben (Erfasst)")}</span>
                <div className="mt-1 text-2xl font-black">{totalGross.toFixed(2)} EUR</div>
                <span className="mt-1 flex items-center gap-1 text-xs font-medium text-[var(--ds-success)]">
                  <span>↗</span> <span>{t("view.finance.kpi_total_hint", "Alle erfassten Belege")}</span>
                </span>
              </div>
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs">
                <span className="font-mono font-sans! text-xs font-bold text-[var(--text-muted)] uppercase">{t("view.finance.kpi_approved", "Freigegebene Summe")}</span>
                <div className="mt-1 text-2xl font-black text-[var(--ds-success)] dark:text-[var(--ds-success)]">{approvedGross.toFixed(2)} EUR</div>
                <span className="mt-1 block text-xs text-[var(--text-muted)]">{t("view.finance.kpi_approved_hint", "Bereit für Buchhaltungsexport")}</span>
              </div>
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs">
                <span className="font-mono font-sans! text-xs font-bold text-[var(--text-muted)] uppercase">{t("view.finance.kpi_pending", "Offene Belege")}</span>
                <div className="mt-1 text-2xl font-black text-[var(--ds-warning)]">{pendingCount}</div>
                <span className="mt-1 block text-xs text-[var(--text-muted)]">{t("view.finance.kpi_pending_hint", "Warten auf Prüfung")}</span>
              </div>
            </div>
            <div className="flex items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--ds-bg-subtle)] text-[var(--ds-text-secondary)]">🥧</div>
                <div>
                  <h3 className="text-sm font-bold">{t("view.finance.metabase_title", "Erweiterte Metabase BI Berichte")}</h3>
                  <p className="text-xs text-[var(--text-muted)]">{t("view.finance.metabase_desc", "Vollständige Klick-Dashboards, monatliche Kostenkurven und Deckungsbeiträge.")}</p>
                </div>
              </div>
              <a href="http://localhost:3030" target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-sky-500">
                <span>{t("view.finance.metabase_open", "Metabase öffnen")}</span>
                <span>↗</span>
              </a>
            </div>
          </div>
        )}

        {subtab === "contracts" && (
          <div id="finance-view-contracts" className="flex min-h-0 w-full flex-1 flex-col gap-2 overflow-hidden">
            <div className="flex items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--card)] p-2.5 text-xs shadow-xs">
              <div className="flex items-center gap-2 font-bold">
                <span data-i18n="view.finance.contracts_count">{t("view.finance.contracts_count", "Verträge zur digitalen Signatur")}</span> (<span id="finance-contracts-count">{contracts.length}</span>)
              </div>
              <a href="http://localhost:3080" target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold transition hover:bg-[var(--secondary)]">
                <span>{t("view.finance.docuseal_console", "DocuSeal Konsole")}</span>
                <span>↗</span>
              </a>
            </div>
            {contractsError && <ErrorBanner error={contractsError} t={t} />}
            <div className="min-h-0 flex-1 overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-xs">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-[var(--border)] bg-[var(--card)] font-mono font-sans! text-xs tracking-wider text-[var(--text-muted)] uppercase">
                  <tr>
                    <th className="px-3 py-2.5">{t("view.finance.th_title", "Titel")}</th>
                    <th className="px-3 py-2.5">{t("view.finance.th_signer", "Unterzeichner")}</th>
                    <th className="px-3 py-2.5">{t("view.finance.th_email", "E-Mail")}</th>
                    <th className="px-3 py-2.5">{t("view.finance.th_status", "Status")}</th>
                    <th className="px-3 py-2.5">{t("view.finance.th_date", "Datum")}</th>
                    <th className="px-3 py-2.5 text-right">{t("view.finance.th_signature", "Signatur-Link")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {contractsLoading ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-xs text-[var(--text-muted)]">
                        {t("view.finance.loading_contracts", "Lade Verträge...")}
                      </td>
                    </tr>
                  ) : contracts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-xs text-[var(--text-muted)]">
                        {t("view.finance.contracts_empty", "Noch keine Verträge angelegt.")}
                      </td>
                    </tr>
                  ) : (
                    contracts.map((c, i) => {
                      const signUrl = sStr(c, "sign_url").trim();
                      const safe = /^https?:\/\//i.test(signUrl) ? signUrl : "";
                      const completed = sStr(c, "status") === "completed";
                      return (
                        <tr key={sStr(c, "id") || i} className="transition hover:bg-[var(--secondary)]/40">
                          <td className="px-3 py-2.5 font-semibold">{sStr(c, "title") || t("view.finance.contract_fallback", "Vertrag")}</td>
                          <td className="px-3 py-2.5">{sStr(c, "signer_name") || "-"}</td>
                          <td className="px-3 py-2.5 font-mono font-sans! text-xs text-[var(--text-muted)]">{sStr(c, "signer_email") || "-"}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {completed ? (
                              <span className="rounded-full border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2 py-0.5 font-mono font-sans! text-xs font-bold text-[var(--ds-success)]">
                                {t("view.finance.contract_completed", "Unterzeichnet")}
                              </span>
                            ) : (
                              <span className="rounded-full border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2 py-0.5 font-mono font-sans! text-xs font-bold text-[var(--ds-warning)]">
                                {t("view.finance.contract_pending", "Ausstehend")}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 font-mono font-sans! text-xs whitespace-nowrap text-[var(--text-muted)]">{sStr(c, "created_at") || "-"}</td>
                          <td className="px-3 py-2.5 text-right">
                            {safe ? (
                              <a href={safe} target="_blank" rel="noopener noreferrer" className="font-mono font-sans! text-xs text-[var(--ds-text-secondary)] hover:underline">
                                {t("view.finance.sign_link", "Signieren →")}
                              </a>
                            ) : (
                              "-"
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {subtab === "treasury" && (
          <div id="finance-view-treasury" className="min-h-0 w-full flex-1 overflow-y-auto p-2">
            <TreasuryStudio />
          </div>
        )}

        {subtab === "dunning" && (
          <div id="finance-view-dunning" className="flex min-h-0 w-full flex-1 flex-col gap-2 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-2.5 text-xs shadow-xs">
              <div className="flex min-w-[240px] flex-1 items-center gap-2">
                <div className="relative flex-1">
                  <span className="absolute top-1/2 left-2.5 -translate-y-1/2 text-[var(--text-muted)]">🔍</span>
                  <input
                    type="text"
                    id="finance-dunning-search"
                    value={dunningSearch}
                    placeholder={t("view.finance.ph_dunning_search", "Rechnung oder Kunde suchen...")}
                    aria-label={t("view.finance.ph_dunning_search", "Rechnung oder Kunde suchen...")}
                    className={`${inputCls} pl-8`}
                    onChange={(e) => setDunningSearch(e.target.value)}
                  />
                </div>
                <select id="finance-dunning-filter" aria-label={t("view.finance.dunning_filter_label", "Rechnungen filtern")} className={`${inputCls} w-auto cursor-pointer`} value={dunningFilter} onChange={(e) => setDunningFilter(e.target.value)}>
                  <option value="ALL">{t("view.finance.opt_all_invoices", "Alle Rechnungen")}</option>
                  <option value="overdue">{t("view.finance.opt_overdue_only", "Nur Überfällige")}</option>
                  <option value="dunning_1">{t("view.finance.opt_stage1", "Stufe 1 (Erinnerung)")}</option>
                  <option value="dunning_2">{t("view.finance.opt_stage2", "Stufe 2 (Mahnung)")}</option>
                  <option value="dunning_3">{t("view.finance.opt_stage3", "Stufe 3 (Letzte Mahnung)")}</option>
                  <option value="open">{t("view.finance.opt_open", "Offen (in Frist)")}</option>
                  <option value="paid">{t("view.finance.opt_paid", "Bezahlt")}</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setInvoiceModalOpen(true)}
                  className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-sky-500"
                >
                  <span>+</span>
                  <span>{t("view.finance.new_invoice", "Rechnung anlegen")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void loadDunning()}
                  title={t("view.finance.reload", "Neu laden")}
                  aria-label={t("view.finance.reload", "Neu laden")}
                  className="cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--background)] p-1.5 transition hover:bg-[var(--secondary)]"
                >
                  🔄
                </button>
              </div>
            </div>

            <div className="flex min-h-0 w-full flex-1 flex-col gap-2 overflow-hidden md:flex-row">
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-xs">
                <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--secondary)]/40 px-3 py-2 text-xs font-bold text-[var(--text-muted)]">
                  <span>
                    {t("view.finance.dunning_count", "Ausgangsrechnungen")} (<span id="finance-dunning-count">{filteredInvoices.length}</span>)
                  </span>
                  <span className="font-mono font-sans! text-xs text-[var(--text-muted)]">{t("view.finance.dunning_hint", "Klick zeigt Mahnentwurf")}</span>
                </div>
                {dunningError && (
                  <div className="p-3">
                    <ErrorBanner error={dunningError} t={t} />
                  </div>
                )}
                <div className="min-h-0 flex-1 overflow-y-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="sticky top-0 z-10 border-b border-[var(--border)] bg-[var(--card)] font-mono font-sans! text-xs tracking-wider text-[var(--text-muted)] uppercase">
                      <tr>
                        <th className="px-3 py-2">{t("view.finance.th_invoice", "Rechnung")}</th>
                        <th className="px-3 py-2">{t("view.finance.th_customer", "Kunde")}</th>
                        <th className="px-3 py-2">{t("view.finance.th_due", "Fälligkeit")}</th>
                        <th className="px-3 py-2 text-right">{t("view.finance.th_amount", "Betrag")}</th>
                        <th className="px-3 py-2">{t("view.finance.th_status_stage", "Status / Mahnstufe")}</th>
                        <th className="px-3 py-2 text-right">{t("view.finance.th_action", "Aktion")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {dunningLoading ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-xs text-[var(--text-muted)]">
                            {t("view.finance.loading_invoices", "Lade Rechnungsdaten...")}
                          </td>
                        </tr>
                      ) : filteredInvoices.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-xs text-[var(--text-muted)]">
                            {t("view.finance.dunning_empty_list", "Keine passenden Ausgangsrechnungen gefunden.")}
                          </td>
                        </tr>
                      ) : (
                        filteredInvoices.map((inv) => {
                          const invId = sStr(inv, "invoice_id");
                          const badge = dunningBadge(inv);
                          const badgeText =
                            sStr(inv, "status") === "paid"
                              ? t("view.finance.dunning_paid", "Bezahlt")
                              : sStr(inv, "status") === "dunning_1"
                                ? t("view.finance.dunning_stage1_badge", "Erinnerung (1)")
                                : sStr(inv, "status") === "dunning_2"
                                  ? t("view.finance.dunning_stage2_badge", "Mahnung (2)")
                                  : sStr(inv, "status") === "dunning_3"
                                    ? t("view.finance.dunning_stage3_badge", "Letzte Mahnung (3)")
                                    : inv.is_overdue === true
                                      ? t("view.finance.dunning_overdue_badge", "{days}d Überfällig", { days: sNum(inv, "overdue_days") })
                                      : t("view.finance.dunning_open_badge", "Offen");
                          return (
                            <tr
                              key={invId}
                              onClick={() => selectInvoice(inv)}
                              className={`cursor-pointer transition ${selectedInvoiceId === invId ? "bg-[var(--ds-bg-subtle)] font-medium" : "hover:bg-[var(--secondary)]/40"}`}
                            >
                              <td className="px-3 py-2.5 font-mono font-sans! font-bold whitespace-nowrap text-[var(--ds-text-secondary)]">{invId}</td>
                              <td className="max-w-[140px] truncate px-3 py-2.5 font-semibold">{sStr(inv, "customer_name")}</td>
                              <td className="px-3 py-2.5 font-mono font-sans! text-xs whitespace-nowrap text-[var(--text-muted)]">{sStr(inv, "due_date")}</td>
                              <td className="px-3 py-2.5 text-right font-mono font-sans! font-bold whitespace-nowrap">{sNum(inv, "amount_gross").toFixed(2)} EUR</td>
                              <td className="px-3 py-2.5 whitespace-nowrap">
                                <span className={`rounded-full px-2 py-0.5 font-mono font-sans! text-xs font-bold ${badge.cls.includes("border") ? `border ${badge.cls}` : badge.cls}`}>{badgeText}</span>
                              </td>
                              <td className="px-3 py-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    selectInvoice(inv);
                                  }}
                                  className="cursor-pointer rounded bg-[var(--secondary)] px-2 py-1 text-xs font-semibold transition hover:bg-[var(--border)]"
                                >
                                  {t("view.finance.dunning_action", "Mahnung →")}
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div id="finance-dunning-panel" className="flex w-full shrink-0 flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-xs md:w-[420px] lg:w-[460px]">
                <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--secondary)]/40 px-3 py-2">
                  <span className="truncate text-xs font-bold">{t("view.finance.dunning_panel", "Mahnungs-Entwurf & Freigabe")}</span>
                  <span className="rounded-full border border-[var(--border)] bg-slate-500/10 px-2 py-0.5 font-mono font-sans! text-xs font-bold text-[var(--text-muted)]">
                    {selectedInvoice ? t("view.finance.dunning_stage_badge", "Status: {status}", { status: sStr(selectedInvoice, "status") }) : t("view.finance.dunning_no_selection_badge", "Keine Auswahl")}
                  </span>
                </div>
                {!selectedInvoice ? (
                  <div id="finance-dunning-empty" className="flex flex-1 flex-col items-center justify-center p-6 text-center text-xs text-[var(--text-muted)]">
                    <p className="text-[28px] opacity-40">🕐</p>
                    <p className="font-semibold text-[var(--foreground)]">{t("view.finance.dunning_empty", "Keine Rechnung ausgewählt")}</p>
                    <p className="mt-1 text-xs">{t("view.finance.dunning_empty_hint", "Wählen Sie links eine überfällige Rechnung, um eine Zahlungserinnerung oder Mahnung zu generieren.")}</p>
                  </div>
                ) : (
                  <div id="finance-dunning-content" className="flex min-h-0 flex-1 flex-col space-y-3 overflow-y-auto p-3">
                    <div className="space-y-1 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 p-2.5 text-xs">
                      <div className="flex justify-between font-mono font-sans! text-xs">
                        <span className="text-[var(--text-muted)]">{t("view.finance.dunning_invoice_no", "Rechnungsnummer:")}</span>
                        <span id="dunning-detail-invid" className="font-bold">{sStr(selectedInvoice, "invoice_id")}</span>
                      </div>
                      <div className="flex justify-between font-mono font-sans! text-xs">
                        <span className="text-[var(--text-muted)]">{t("view.finance.dunning_customer", "Kunde:")}</span>
                        <span id="dunning-detail-cust" className="font-bold">
                          {sStr(selectedInvoice, "customer_name")} ({sStr(selectedInvoice, "customer_email")})
                        </span>
                      </div>
                      <div className="flex justify-between font-mono font-sans! text-xs">
                        <span className="text-[var(--text-muted)]">{t("view.finance.dunning_overdue", "Verzug:")}</span>
                        <span id="dunning-detail-overdue" className="font-bold text-[var(--ds-danger)]">
                          {selectedInvoice.is_overdue === true
                            ? t("view.finance.dunning_overdue_text", "{days} Tage über Fälligkeit", { days: sNum(selectedInvoice, "overdue_days") })
                            : t("view.finance.dunning_in_period", "In Zahlungsfrist")}
                        </span>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <span className={labelCls}>{t("view.finance.dunning_stage_label", "Mahnstufe wählen")}</span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {([1, 2, 3] as const).map((level) => (
                          <button
                            key={level}
                            type="button"
                            onClick={() => void generateDraft(level)}
                            disabled={draftBusy}
                            className={`cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--background)] p-2 text-center text-xs font-semibold transition disabled:opacity-60 ${
                              level === 1 ? "hover:border-[var(--ds-border)] hover:text-[var(--ds-warning)]" : level === 2 ? "hover:border-[var(--ds-border)] hover:text-[var(--ds-warning)]" : "hover:border-[var(--ds-border)] hover:text-[var(--ds-danger)]"
                            }`}
                          >
                            <span>
                              {level === 1 ? t("view.finance.stage1", "Stufe 1") : level === 2 ? t("view.finance.stage2", "Stufe 2") : t("view.finance.stage3", "Stufe 3")}
                            </span>
                            <br />
                            <span className="text-xs font-normal text-[var(--text-muted)]">
                              {level === 1
                                ? t("view.finance.stage1_hint", "Erinnerung (0€)")
                                : level === 2
                                  ? t("view.finance.stage2_hint", "Mahnung (+5€)")
                                  : t("view.finance.stage3_hint", "Letzte (+10€)")}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-1 flex-col space-y-1">
                      <label className={labelCls} htmlFor="dunning-draft-textarea">
                        {t("view.finance.draft_label", "Entwurfsschreiben (Vorschau)")}
                      </label>
                      <textarea
                        id="dunning-draft-textarea"
                        rows={9}
                        placeholder={t("view.finance.ph_draft", "Hier erscheint der generierte Mahnentwurf...")}
                        className="w-full flex-1 rounded-xl border border-[var(--border)] bg-[var(--background)] p-2.5 font-mono font-sans! text-xs leading-relaxed focus:outline-none"
                        value={draftText}
                        disabled={draftBusy}
                        onChange={(e) => setDraftText(e.target.value)}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] pt-2">
                      <button
                        type="button"
                        id="btn-approve-dunning"
                        onClick={() => void approveDraft()}
                        disabled={dunningBusy || draftBusy}
                        className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-3 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-amber-500 disabled:opacity-60"
                      >
                        <Busy pending={dunningBusy}>✉ {t("view.finance.dunning_approve", "Mahnung freigeben & versenden")}</Busy>
                      </button>
                      <button
                        type="button"
                        onClick={() => void markPaid()}
                        disabled={dunningBusy}
                        className="cursor-pointer rounded-xl bg-[var(--ds-bg-subtle)] px-3 py-2 text-xs font-bold text-[var(--ds-success)] transition hover:bg-[var(--ds-bg-subtle)] disabled:opacity-60"
                      >
                        {t("view.finance.mark_paid", "Als bezahlt markieren")}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {invoiceModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade" role="dialog" aria-modal="true" aria-labelledby="modal-create-invoice-heading">
            <div className="w-full max-w-md space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-xl">
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
                <h3 id="modal-create-invoice-heading" className="flex items-center gap-2 text-sm font-bold">
                  <span className="text-[var(--ds-text-secondary)]">🧾</span>
                  <span>{t("view.finance.modal_title", "Neue Ausgangsrechnung")}</span>
                </h3>
                <button type="button" onClick={() => setInvoiceModalOpen(false)} aria-label={t("view.crm.close", "Schließen")} className="cursor-pointer rounded-lg p-1 transition hover:bg-[var(--secondary)]">
                  ✕
                </button>
              </div>
              <div className="space-y-3 text-xs">
                <div>
                  <label className={labelCls} htmlFor="new-inv-customer">{t("view.finance.field_customer", "Kundenname / Firma")}</label>
                  <input id="new-inv-customer" type="text" placeholder="z. B. Musterfirma GmbH" className={inputCls} value={invCustomer} disabled={invBusy} onChange={(e) => setInvCustomer(e.target.value)} />
                </div>
                <div>
                  <label className={labelCls} htmlFor="new-inv-email">{t("view.finance.field_email", "E-Mail Adresse")}</label>
                  <input id="new-inv-email" type="email" placeholder="buchhaltung@musterfirma.de" className={inputCls} value={invEmail} disabled={invBusy} onChange={(e) => setInvEmail(e.target.value)} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={labelCls} htmlFor="new-inv-amount">{t("view.finance.field_net", "Nettobetrag (EUR)")}</label>
                    <input id="new-inv-amount" type="number" step="0.01" placeholder="1000.00" className={`${inputCls} font-mono font-sans! font-bold`} value={invAmount} disabled={invBusy} onChange={(e) => setInvAmount(e.target.value)} />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="new-inv-days">{t("view.finance.field_payment_terms", "Zahlungsziel (Tage)")}</label>
                    <input id="new-inv-days" type="number" className={`${inputCls} font-mono font-sans!`} value={invDays} disabled={invBusy} onChange={(e) => setInvDays(e.target.value)} />
                  </div>
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-3">
                <button type="button" onClick={() => setInvoiceModalOpen(false)} className="cursor-pointer rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-medium transition hover:bg-[var(--secondary)]">
                  {t("view.finance.cancel", "Abbrechen")}
                </button>
                <button
                  type="button"
                  onClick={() => void submitNewInvoice()}
                  disabled={invBusy}
                  className="cursor-pointer rounded-xl bg-sky-600 px-4 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-sky-500 disabled:opacity-60"
                >
                  <Busy pending={invBusy}>{t("view.finance.save_invoice", "Rechnung speichern")}</Busy>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </PageShell>
  );
}

export default FinanceView;
