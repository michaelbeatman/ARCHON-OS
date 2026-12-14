/* Artikel & Leistungen — native Ansicht (P2, 12.12.2026).
 *
 * Ersetzt die generierte ItemsView + 4 Substate-Kopien + den ErpItemDrawer
 * (DialogHost) durch eine Komponente: Liste links, Editor rechts.
 * Die zwei Classic-Editor-Wege (Inline-Editor `erp-itm-*` und Drawer
 * `drw-itm-*`) sind zu einem Formular zusammengeführt (Union der Felder
 * aus saveCurrentErpItem + saveErpItemFromDrawer). Die Drawer-Tabs
 * Preise/Bestand sind Felder im selben Formular; die Verkaufshistorie
 * (Platzhalter ohne Datenanbindung) entfällt.
 *
 * Vertrag (`archon/routers/erp.py` via erp_studio.js-Originale):
 *   GET  /api/erp/items?company_id=&item_type=all  → {items:[...]}
 *   POST /api/erp/items                            → {status, result?}
 *   GET  /api/erp/entities?company_id=             → {entities|items}
 * Mandant standardmäßig "archon-systems" (Classic-Fallback); eine
 * Firmen-Auswahl existiert nur im Corporate-Tab (eigener Schritt).
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { openContextHelp } from "@/shell/ContextHelpDialog";
import { HelpCircle, Plus } from "lucide-react";
import { Button } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Banner, Busy, ErrorBanner, Field, LoadingBlock } from "../settings/SettingsKit";
import { toSettingsError, type SettingsError } from "../settings/shared";

type ItemRecord = Record<string, unknown>;

const COMPANY_ID = "archon-systems";

const TYPE_TABS = [
  { id: "all", labelKey: "view.items.tab_all", fallback: "Alle", icon: "/static/img/cadre_icons/overview.png" },
  { id: "service", labelKey: "view.items.tab_service", fallback: "Zeit/Service", icon: "/static/img/cadre_icons/skills.png" },
  { id: "saas", labelKey: "view.items.tab_saas", fallback: "SaaS/Abo", icon: "/static/img/cadre_icons/live.png" },
  { id: "product", labelKey: "view.items.tab_products", fallback: "Produkte", icon: "/static/img/cadre_icons/endprodukte.png" },
] as const;

type TypeFilter = (typeof TYPE_TABS)[number]["id"];

const TYPE_LABEL: Record<string, string> = {
  service: "Zeit/Service",
  flat_rate: "Pauschale",
  saas: "SaaS/Abo",
  product: "Produkt/HW",
};

const TYPE_BADGE: Record<string, string> = {
  service: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20",
  flat_rate: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20",
  saas: "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20",
  product: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20",
};

const str = (v: unknown): string => (v === undefined || v === null ? "" : String(v));
const num = (v: unknown): number => {
  const n = parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : 0;
};

const inputCls =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--secondary)] px-2.5 py-1.5 font-mono text-xs text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-indigo-500";
const selectCls =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--secondary)] px-2.5 py-1.5 text-xs text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-indigo-500";

interface FormState {
  item_no: string;
  item_type: string;
  title: string;
  description: string;
  category: string;
  unit: string;
  billing_interval: string;
  vk: string;
  ek: string;
  tax: string;
  supplier_entity_id: string;
  track_inventory: boolean;
  stock_qty: string;
  min_stock_qty: string;
  warehouse_bin: string;
  ean: string;
  account_no: string;
  seats_limit: string;
  cancel_period_months: string;
  seniority_level: string;
}

const EMPTY_FORM: FormState = {
  item_no: "",
  item_type: "service",
  title: "",
  description: "",
  category: "",
  unit: "Std.",
  billing_interval: "one_off",
  vk: "",
  ek: "",
  tax: "19.0",
  supplier_entity_id: "",
  track_inventory: false,
  stock_qty: "0",
  min_stock_qty: "5",
  warehouse_bin: "",
  ean: "",
  account_no: "",
  seats_limit: "",
  cancel_period_months: "3",
  seniority_level: "senior",
};

export function ItemsView() {
  const { t } = useI18n();
  const [items, setItems] = useState<ItemRecord[]>([]);
  const [entities, setEntities] = useState<ItemRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<SettingsError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<TypeFilter>("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const reload = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [itemsData, entitiesData] = await Promise.all([
        apiFetch<{ items?: ItemRecord[] }>(`/api/erp/items?company_id=${encodeURIComponent(COMPANY_ID)}&item_type=all`),
        apiFetch<{ entities?: ItemRecord[]; items?: ItemRecord[] }>(`/api/erp/entities?company_id=${encodeURIComponent(COMPANY_ID)}`).catch(() => null),
      ]);
      setItems(Array.isArray(itemsData?.items) ? itemsData.items : []);
      const entList = entitiesData && (Array.isArray(entitiesData.entities) ? entitiesData.entities : Array.isArray(entitiesData.items) ? entitiesData.items : []);
      setEntities(Array.isArray(entList) ? entList : []);
    } catch (err) {
      setError(toSettingsError(err, t("view.items.load_failed", "Artikel konnten nicht geladen werden.")));
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      const type = str(it.item_type);
      if (filter === "service" && type !== "service" && type !== "flat_rate") return false;
      if (filter === "saas" && type !== "saas") return false;
      if (filter === "product" && type !== "product") return false;
      if (q) {
        const hay = `${str(it.item_no)} ${str(it.title)} ${str(it.description)} ${str(it.category)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, filter, search]);

  const kpi = useMemo(() => {
    const volume = filtered.reduce((acc, it) => acc + num(it.sales_price_net), 0);
    const withMargin = filtered.filter((it) => num(it.sales_price_net) > 0);
    const avgMargin = withMargin.length
      ? withMargin.reduce((acc, it) => {
          const vk = num(it.sales_price_net);
          const ek = num(it.purchase_price_net);
          const pct = it.margin_pct !== undefined && it.margin_pct !== null ? num(it.margin_pct) : vk > 0 ? ((vk - ek) / vk) * 100 : 0;
          return acc + pct;
        }, 0) / withMargin.length
      : 0;
    return { volume, avgMargin };
  }, [filtered]);

  const modeLabel =
    filter === "all"
      ? t("view.items.mode_label", "Kategorie: Gesamtkatalog (Alle Typen)")
      : `${t("view.items.mode_label_prefix", "Kategorie:")} ${TYPE_TABS.find((x) => x.id === filter)?.fallback ?? filter}`;

  const selectItem = (it: ItemRecord) => {
    setSelectedId(str(it.id) || null);
    setForm({
      item_no: str(it.item_no),
      item_type: str(it.item_type) || "service",
      title: str(it.title),
      description: str(it.description),
      category: str(it.category),
      unit: str(it.unit) || "Std.",
      billing_interval: str(it.billing_interval) || "one_off",
      vk: str(it.sales_price_net ?? ""),
      ek: str(it.purchase_price_net ?? ""),
      tax: str(it.tax_rate_pct ?? "19.0"),
      supplier_entity_id: str(it.supplier_entity_id),
      track_inventory: Boolean(it.track_inventory),
      stock_qty: str(it.stock_qty ?? "0"),
      min_stock_qty: str(it.min_stock_qty ?? "5"),
      warehouse_bin: str(it.warehouse_bin),
      ean: str(it.ean),
      account_no: str(it.account_no),
      seats_limit: str(it.seats_limit ?? ""),
      cancel_period_months: str(it.cancel_period_months ?? "3"),
      seniority_level: str(it.seniority_level || "senior"),
    });
    setNotice(null);
    setError(null);
  };

  const newItem = () => {
    setSelectedId(null);
    setForm(EMPTY_FORM);
    setNotice(null);
    setError(null);
  };

  const set = (key: keyof FormState, value: string | boolean) => setForm((prev) => ({ ...prev, [key]: value }));

  const onTypeChange = (value: string) => {
    setForm((prev) => ({
      ...prev,
      item_type: value,
      unit: value === "product" ? "Stk." : value === "service" ? "Std." : prev.unit,
    }));
  };

  const vkNum = parseFloat(form.vk) || 0;
  const ekNum = parseFloat(form.ek) || 0;
  const marginEur = Number((vkNum - ekNum).toFixed(2));
  const marginPct = vkNum > 0 ? Number(((marginEur / vkNum) * 100).toFixed(1)) : 0;

  const save = async () => {
    if (!form.title.trim()) {
      setError(toSettingsError(new Error(t("view.items.title_required", "Bitte gib eine Bezeichnung/Titel an.")), ""));
      return;
    }
    setIsSaving(true);
    setError(null);
    setNotice(null);
    try {
      const itmId = selectedId || `itm-${Date.now()}`;
      let itemNo = form.item_no.trim();
      if (!itemNo) {
        const maxNo = items.reduce((m, i) => Math.max(m, parseInt(String(i.item_no || "").replace(/\D+/g, ""), 10) || 1000), 1000);
        itemNo = `ART-${maxNo + 1}`;
      }
      const suppId = form.supplier_entity_id || null;
      const suppEnt = entities.find((e) => str(e.id) === suppId);
      const payload = {
        company_id: COMPANY_ID,
        id: itmId,
        item_no: itemNo,
        item_type: form.item_type || "service",
        ean: form.ean,
        title: form.title.trim(),
        description: form.description,
        category: form.category || "Consulting",
        unit: form.unit || "Std.",
        billing_interval: form.billing_interval || "one_off",
        sales_price_net: vkNum,
        purchase_price_net: ekNum,
        margin_eur: marginEur,
        margin_pct: marginPct,
        tax_rate_pct: parseFloat(form.tax) || 19,
        account_no: form.account_no,
        supplier_entity_id: suppId,
        supplier_name: suppEnt ? str(suppEnt.display_name || suppEnt.name) : "",
        track_inventory: form.track_inventory ? 1 : 0,
        stock_qty: parseInt(form.stock_qty, 10) || 0,
        min_stock_qty: parseInt(form.min_stock_qty, 10) || 5,
        warehouse_bin: form.warehouse_bin,
        seats_limit: form.seats_limit,
        cancel_period_months: parseFloat(form.cancel_period_months) || 3,
        seniority_level: form.seniority_level || "senior",
      };
      const res = await fetch("/api/erp/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setNotice(`${t("view.items.saved_title", "Artikel gespeichert")}: ${payload.item_no} · ${payload.title}`);
      setSelectedId(itmId);
      void reload();
    } catch (err) {
      setError(toSettingsError(err, t("view.items.save_failed", "Artikel konnte nicht gespeichert werden.")));
    } finally {
      setIsSaving(false);
    }
  };

  const archiveSelected = async () => {
    if (!selectedId) return;
    const label = form.item_no || form.title || "aktuell";
    if (!window.confirm(`${t("view.items.archive_confirm", "Artikel wirklich löschen (archivieren)?")} (${label})`)) return;
    setIsDeleting(true);
    setError(null);
    try {
      const r = await fetch("/api/erp/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: selectedId, item_no: form.item_no, title: form.title, status: "archived" }),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setNotice(`${t("view.items.archived_title", "Artikel archiviert")}: ${label}`);
      setSelectedId(null);
      setForm(EMPTY_FORM);
      void reload();
    } catch (err) {
      setError(toSettingsError(err, t("view.items.archive_failed", "Artikel nicht gelöscht.")));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div
      id="view-items"
      className="flex h-full w-full max-w-full flex-col overflow-hidden bg-[var(--background)] text-[var(--foreground)]"
      style={{ minHeight: "0px", maxHeight: "none" }}
    >
      <header className="flex h-20 max-h-20 min-h-20 w-full shrink-0 items-center justify-between gap-3 overflow-visible border-b border-[var(--border)] bg-[var(--card)] px-5">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-[28px] leading-none font-medium tracking-tight" style={{ margin: 0 }}>
                {t("view.items.main_title", "Artikel & Leistungen — Gesamtkatalog")}
              </h2>
              <button
                type="button"
                onClick={() => openContextHelp("items")}
                title={t("view.items.title_help", "Hilfe zu Artikel & Leistungen")}
                className="flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center self-start rounded-full text-[var(--muted-foreground)] transition hover:bg-[var(--secondary)] hover:text-sky-500"
                style={{ marginTop: "-2px" }}
              >
                <HelpCircle className="h-4 w-4" />
              </button>
              <span className="shrink-0 rounded-full border border-[var(--border)] bg-[var(--secondary)] px-2 py-0.5 font-mono text-[10px] font-bold">
                {filtered.length} von {items.length} {t("view.items.count_suffix", "Artikeln")}
              </span>
            </div>
            <p className="mt-1 truncate text-xs font-semibold text-[var(--muted-foreground)]">
              {t("view.items.subtitle", "Dienstleistungen, Pauschalen, SaaS-Lizenzen & Produkte inkl. VK/EK-Margenkalkulation und Lieferantenzuordnung")}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {TYPE_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              id={`items-type-${tab.id}`}
              onClick={() => setFilter(tab.id)}
              className={`flex h-[72px] min-w-14 cursor-pointer flex-col items-center justify-between rounded-md py-1 transition-transform hover:scale-105 duration-150 sm:min-w-16 ${
                filter === tab.id ? "active-cadre-tab opacity-100" : "opacity-80 hover:opacity-100"
              }`}
            >
              <span className="flex h-11 w-11 items-center justify-center overflow-hidden sm:h-12 sm:w-12">
                <img src={tab.icon} alt={tab.fallback} className="h-full w-full object-contain" />
              </span>
              <span className={`font-mono text-[10px] leading-none font-bold tracking-tight whitespace-nowrap ${filter === tab.id ? "text-red-600" : "text-[var(--muted-foreground)]"}`}>
                {t(tab.labelKey, tab.fallback)}
              </span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => void reload()}
            disabled={isLoading}
            title={t("view.items.sync_title", "Inhalte aktualisieren (Sync)")}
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

      <div className="grid flex-1 grid-cols-1 gap-2 overflow-hidden p-2 lg:grid-cols-12">
        <div className="flex h-full min-h-0 flex-col gap-2.5 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 shadow-xs lg:col-span-7">
          <div className="flex shrink-0 items-center justify-between gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1.5 font-mono text-[11px]">
            <span className="font-bold text-emerald-700 dark:text-emerald-400">{modeLabel}</span>
            <span className="text-[var(--muted-foreground)]">
              {t("view.items.kpi", "{count} Positionen · Ø Marge {margin}% · Volumen {volume} €", {
                count: filtered.length,
                margin: kpi.avgMargin.toFixed(1),
                volume: kpi.volume.toFixed(2),
              })}
            </span>
          </div>
          <div className="flex shrink-0 items-center justify-between gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("view.items.ph_search", "Suche nach ART-1001, Bezeichnung, Kategorie...")}
              className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--secondary)] px-3 py-1.5 text-xs focus:ring-1 focus:ring-indigo-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={newItem}
              className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-500"
            >
              <Plus className="h-4 w-4" />
              <span>{t("view.items.new_item", "Neuer Artikel")}</span>
            </button>
          </div>
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
            {isLoading ? (
              <LoadingBlock t={t} label={t("view.items.loading", "Lade Artikel…")} />
            ) : filtered.length === 0 ? (
              <p className="py-8 text-center font-sans text-xs text-[var(--muted-foreground)]">
                {t("view.items.empty", "Keine Artikel für diese Auswahl vorhanden.")}
              </p>
            ) : (
              filtered.map((it) => {
                const id = str(it.id);
                const type = str(it.item_type);
                const vk = num(it.sales_price_net);
                const ek = num(it.purchase_price_net);
                const mEur = it.margin_eur !== undefined && it.margin_eur !== null ? num(it.margin_eur) : vk - ek;
                const mPct = it.margin_pct !== undefined && it.margin_pct !== null ? num(it.margin_pct) : vk > 0 ? ((vk - ek) / vk) * 100 : 0;
                const selected = id === selectedId;
                return (
                  <div
                    key={id || str(it.item_no)}
                    onClick={() => selectItem(it)}
                    className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 shadow-xs transition ${
                      selected
                        ? "border-emerald-500 bg-emerald-500/10"
                        : "border-[var(--border)] bg-[var(--secondary)]/30 hover:bg-[var(--secondary)]/60"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-[var(--card)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--foreground)] border border-[var(--border)]">
                          {str(it.item_no) || "—"}
                        </span>
                        <span className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] ${TYPE_BADGE[type] ?? "bg-zinc-500/10 text-zinc-500 border-zinc-500/20"}`}>
                          {TYPE_LABEL[type] ?? type}
                        </span>
                        <span className="truncate text-xs font-bold text-[var(--foreground)]">{str(it.title)}</span>
                        {str(it.unit) && <span className="text-[10px] text-[var(--muted-foreground)]">({str(it.unit)})</span>}
                      </div>
                      {str(it.description) && <div className="mt-0.5 truncate text-[11px] text-[var(--muted-foreground)]">{str(it.description)}</div>}
                      <div className="mt-0.5 flex flex-wrap items-center gap-3">
                        {str(it.supplier_name) && (
                          <span className="text-[10px] text-amber-600 dark:text-amber-400">
                            {t("view.items.supplier_prefix", "Lieferant:")} {str(it.supplier_name)}
                          </span>
                        )}
                        {Boolean(it.track_inventory) && (
                          <span className="text-[10px] text-sky-600 dark:text-sky-400">
                            {t("view.items.stock_prefix", "Lagerbestand:")} {num(it.stock_qty)} {str(it.unit) || ""}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-0.5 text-right">
                      <div className="text-xs font-mono font-black text-[var(--foreground)]">
                        {vk.toFixed(2)} EUR <span className="text-[10px] font-normal text-[var(--muted-foreground)]">netto</span>
                      </div>
                      <div className="text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {t("view.items.margin_prefix", "Marge:")} +{mEur.toFixed(2)} € ({mPct.toFixed(1)}%)
                      </div>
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
              <h3 className="text-sm font-black text-[var(--foreground)]">
                {selectedId ? t("view.items.editor_title", "Artikel-Details & Kalkulation") : t("view.items.editor_new_title", "Neuer Artikel")}
              </h3>
              <p className="text-[11px] text-[var(--muted-foreground)]">
                {t("view.items.editor_hint", "Texte & Preise werden direkt in Angebote/Rechnungen übernommen")}
              </p>
            </div>
            <Button size="sm" variant="primary" onClick={() => void save()} disabled={isSaving || isLoading}>
              <Busy pending={isSaving}>{t("view.items.save", "Speichern")}</Busy>
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <Field label={t("view.items.field_item_no", "Artikel-Nr.")} htmlFor="erp-itm-no">
              <input id="erp-itm-no" type="text" placeholder={t("view.items.ph_item_no", "Auto (ART-1001+)")} className={inputCls} value={form.item_no} disabled={isSaving} onChange={(e) => set("item_no", e.target.value)} />
            </Field>
            <Field label={t("view.items.field_item_type", "Artikel-Typ")} htmlFor="erp-itm-type">
              <select id="erp-itm-type" className={selectCls} value={form.item_type} disabled={isSaving} onChange={(e) => onTypeChange(e.target.value)}>
                <option value="service">{t("view.items.opt_type_service", "Dienstleistung / Zeitsatz")}</option>
                <option value="flat_rate">{t("view.items.opt_type_flat", "Pauschale / Werkvertrag")}</option>
                <option value="saas">{t("view.items.opt_type_saas", "SaaS / Wiederkehrendes Abo")}</option>
                <option value="product">{t("view.items.opt_type_product", "Physisches Produkt / Hardware")}</option>
              </select>
            </Field>
            <Field label={t("view.items.field_designation", "Bezeichnung / Titel *")} htmlFor="erp-itm-title" className="col-span-2">
              <input id="erp-itm-title" type="text" className={`${inputCls} font-semibold`} value={form.title} disabled={isSaving} onChange={(e) => set("title", e.target.value)} />
            </Field>
            <Field label={t("view.items.field_long_desc", "Langbeschreibung (für Angebot & Rechnung)")} htmlFor="erp-itm-desc" className="col-span-2">
              <textarea id="erp-itm-desc" rows={3} className={inputCls} value={form.description} disabled={isSaving} onChange={(e) => set("description", e.target.value)} />
            </Field>
            <Field label={t("view.items.field_category", "Kategorie")} htmlFor="erp-itm-category">
              <input id="erp-itm-category" type="text" placeholder={t("view.items.ph_category", "Consulting, SaaS, Hardware...")} className={inputCls} value={form.category} disabled={isSaving} onChange={(e) => set("category", e.target.value)} />
            </Field>
            <div>
              <span className="mb-1 block font-mono text-[10px] font-bold uppercase text-[var(--muted-foreground)]">
                {t("view.items.field_unit_interval", "Einheit & Intervall")}
              </span>
              <div className="flex gap-1.5">
                <select aria-label={t("view.items.unit_label", "Einheit")} className="w-1/2 rounded-lg border border-[var(--border)] bg-[var(--secondary)] px-2 py-1.5 text-xs" value={form.unit} disabled={isSaving} onChange={(e) => set("unit", e.target.value)}>
                  <option value="Std.">{t("view.items.unit_hours", "Std.")}</option>
                  <option value="Tag">{t("view.items.unit_day", "Tag")}</option>
                  <option value="Pauschal">{t("view.items.unit_flat", "Pauschal")}</option>
                  <option value="Monat">{t("view.items.unit_month", "Monat")}</option>
                  <option value="Stk.">{t("view.items.unit_pieces", "Stk.")}</option>
                </select>
                <select aria-label={t("view.items.interval_label", "Intervall")} className="w-1/2 rounded-lg border border-[var(--border)] bg-[var(--secondary)] px-2 py-1.5 text-xs" value={form.billing_interval} disabled={isSaving} onChange={(e) => set("billing_interval", e.target.value)}>
                  <option value="one_off">{t("view.items.interval_once", "Einmalig")}</option>
                  <option value="monthly">{t("view.items.interval_monthly", "Monatlich")}</option>
                  <option value="yearly">{t("view.items.interval_yearly", "Jährlich")}</option>
                </select>
              </div>
            </div>
            <Field label={t("view.items.field_sales_price", "VK-Preis Netto (EUR)")} htmlFor="erp-itm-vk">
              <input id="erp-itm-vk" type="number" step="0.01" className={`${inputCls} font-bold`} value={form.vk} disabled={isSaving} onChange={(e) => set("vk", e.target.value)} />
            </Field>
            <Field label={t("view.items.field_purchase_price", "EK-Preis Netto (EUR)")} htmlFor="erp-itm-ek">
              <input id="erp-itm-ek" type="number" step="0.01" className={inputCls} value={form.ek} disabled={isSaving} onChange={(e) => set("ek", e.target.value)} />
            </Field>
            <div className="col-span-2 flex items-center justify-between rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-2.5">
              <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                {t("view.items.margin_label", "Kalkulierter Deckungsbeitrag (Marge):")}
              </span>
              <span className="font-mono text-xs font-black text-emerald-600 dark:text-emerald-400">
                {marginEur.toFixed(2)} EUR ({marginPct.toFixed(1)}%)
              </span>
            </div>
            <Field label={t("view.items.field_vat_rate", "USt-Satz (%)")} htmlFor="erp-itm-tax">
              <select id="erp-itm-tax" className={selectCls} value={form.tax} disabled={isSaving} onChange={(e) => set("tax", e.target.value)}>
                <option value="19.0">{t("view.items.opt_tax_19", "19% Regelsteuersatz")}</option>
                <option value="7.0">{t("view.items.opt_tax_7", "7% Ermäßigt")}</option>
                <option value="0.0">{t("view.items.opt_tax_0", "0% Steuerfrei")}</option>
              </select>
            </Field>
            <Field label={t("view.items.field_supplier", "Hauptlieferant (Kreditor)")} htmlFor="erp-itm-supplier">
              <select id="erp-itm-supplier" className={selectCls} value={form.supplier_entity_id} disabled={isSaving} onChange={(e) => set("supplier_entity_id", e.target.value)}>
                <option value="">{t("view.items.supplier_none", "-- Eigenleistung / Kein Lieferant --")}</option>
                {entities.map((ent) => (
                  <option key={str(ent.id)} value={str(ent.id)}>
                    {str(ent.display_name || ent.name || ent.id)}
                  </option>
                ))}
              </select>
            </Field>
            <div className="col-span-2 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-2">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold">
                <input type="checkbox" className="rounded" checked={form.track_inventory} disabled={isSaving} onChange={(e) => set("track_inventory", e.target.checked)} />
                <span>{t("view.items.track_inventory", "Lagerbestand führen")}</span>
              </label>
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[10px] text-[var(--muted-foreground)]">{t("view.items.stock_label", "Bestand:")}</span>
                <input type="number" step="1" className="w-16 rounded-lg border border-[var(--border)] bg-[var(--secondary)] px-2 py-1 font-mono text-xs" value={form.stock_qty} disabled={isSaving} onChange={(e) => set("stock_qty", e.target.value)} />
              </div>
            </div>
            <Field label={t("view.items.field_ean", "EAN / GTIN")} htmlFor="erp-itm-ean">
              <input id="erp-itm-ean" type="text" className={inputCls} value={form.ean} disabled={isSaving} onChange={(e) => set("ean", e.target.value)} />
            </Field>
            <Field label={t("view.items.field_account_no", "Konto-Nr. (Sachkonto)")} htmlFor="erp-itm-account">
              <input id="erp-itm-account" type="text" className={inputCls} value={form.account_no} disabled={isSaving} onChange={(e) => set("account_no", e.target.value)} />
            </Field>
            <Field label={t("view.items.field_min_stock", "Mindestbestand")} htmlFor="erp-itm-min-stock">
              <input id="erp-itm-min-stock" type="number" step="1" className={inputCls} value={form.min_stock_qty} disabled={isSaving} onChange={(e) => set("min_stock_qty", e.target.value)} />
            </Field>
            <Field label={t("view.items.field_warehouse_bin", "Lagerplatz / Bin")} htmlFor="erp-itm-bin">
              <input id="erp-itm-bin" type="text" className={inputCls} value={form.warehouse_bin} disabled={isSaving} onChange={(e) => set("warehouse_bin", e.target.value)} />
            </Field>
            <Field label={t("view.items.field_seats", "Seats-Limit")} htmlFor="erp-itm-seats">
              <input id="erp-itm-seats" type="text" className={inputCls} value={form.seats_limit} disabled={isSaving} onChange={(e) => set("seats_limit", e.target.value)} />
            </Field>
            <Field label={t("view.items.field_cancel_months", "Kündigungsfrist (Monate)")} htmlFor="erp-itm-cancel-months">
              <input id="erp-itm-cancel-months" type="number" step="1" className={inputCls} value={form.cancel_period_months} disabled={isSaving} onChange={(e) => set("cancel_period_months", e.target.value)} />
            </Field>
            <Field label={t("view.items.field_seniority", "Seniorität")} htmlFor="erp-itm-seniority">
              <input id="erp-itm-seniority" type="text" className={inputCls} value={form.seniority_level} disabled={isSaving} onChange={(e) => set("seniority_level", e.target.value)} />
            </Field>
          </div>

          {selectedId && (
            <div className="flex items-center justify-end border-t border-[var(--border)] pt-3">
              <Button size="sm" variant="danger" onClick={() => void archiveSelected()} disabled={isDeleting || isSaving}>
                <Busy pending={isDeleting}>{t("view.items.archive_btn", "Archivieren (löschen)")}</Busy>
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default ItemsView;
